import type { Browser } from "wxt/browser"
import { supabase } from "./supabase"
import { loadUnlockedKey } from "./vault"
import { E2E, E2E_USER } from "./e2e"
import { addPasskey, listPasskeys, mightHavePasskey, removePasskey, touchPasskey, type Passkey } from "./passkeys"
import { createPasskey, rpIdAllowed, signInWithPasskey } from "./webauthn"
import type { CreatePayload, GetPayload, MenuPasskey, PasskeyCandidate, PasskeyInfo, PasskeySummary, ToContent } from "./messages"

/**
 * The background's passkey logic.
 *
 *   page asks (create / get) ─▶ checks ─▶ an RJ Passwords window asks the user ─▶ answer to the page
 *
 * Checks before anything is shown or signed:
 *   - top frame only; the origin is the browser's record of the frame (sender.url)
 *   - the site's rpId must be that origin's host or a parent of it (WebAuthn's own rule)
 *   - a passkey is only ever used for the rpId it was created for
 * Requests wait in storage.session, not in memory, so a background restart does not lose them.
 */

type Sender = Browser.runtime.MessageSender

type Request = {
  kind: "create" | "get"
  tabId: number
  origin: string
  rpId: string
  payload: CreatePayload | GetPayload
  windowId: number | null
  at: number
}

type Conditional = { requestId: string; origin: string; rpId: string; payload: GetPayload; at: number }

const REQ = (id: string) => `pk:${id}`
const COND = (tabId: number) => `pkc:${tabId}`
const REQUEST_MS = 5 * 60 * 1000

const fallback = { fallback: true, reason: "chosen in RJ Passwords: use another option" }
const handBack = (reason: string) => ({ fallback: true, reason })
const notAllowed = { error: "NotAllowedError", message: "The operation either timed out or was not allowed." }

// ---------- the unlocked vault ----------

export async function currentUser(): Promise<string | null> {
  if (E2E) return E2E_USER
  const { data } = await supabase.auth.getSession()
  return data.session?.user.id ?? null
}

async function unlocked(): Promise<{ userId: string; key: CryptoKey } | null> {
  const userId = await currentUser()
  if (!userId) return null
  const key = await loadUnlockedKey(userId)
  return key ? { userId, key } : null
}

const forRp = (all: Passkey[], rpId: string, allow: { id: string }[] = []) =>
  all.filter((p) => p.rpId === rpId && (allow.length === 0 || allow.some((a) => a.id === p.credentialId)))

// ---------- requests from pages ----------

function topFrameOrigin(s: Sender): string | null {
  if ((s.frameId ?? 0) !== 0 || !s.url || !s.tab?.id) return null
  try {
    return new URL(s.url).origin
  } catch {
    return null
  }
}

export async function onCreate(s: Sender, requestId: string, payload: CreatePayload) {
  const origin = topFrameOrigin(s)
  if (!origin || typeof requestId !== "string" || !payload?.challenge) return handBack("not the page's main frame")
  const rpId = (payload.rp?.id || new URL(origin).hostname).toLowerCase()
  if (!rpIdAllowed(origin, rpId)) return { error: "SecurityError", message: "This site may not create a passkey for that domain." }
  // only ES256 here; anything else goes to the browser's own passkeys
  if (!payload.pubKeyCredParams?.some((p) => p.type === "public-key" && p.alg === -7)) return handBack("the site does not accept ES256 keys")

  await openWindow({ kind: "create", tabId: s.tab!.id!, origin, rpId, payload, windowId: null, at: Date.now() }, requestId)
  return { pending: true }
}

export async function onGet(s: Sender, requestId: string, payload: GetPayload) {
  const origin = topFrameOrigin(s)
  if (!origin || typeof requestId !== "string" || !payload?.challenge) return handBack("not the page's main frame")
  const rpId = (payload.rpId || new URL(origin).hostname).toLowerCase()
  if (!rpIdAllowed(origin, rpId)) return { error: "SecurityError", message: "This site may not use passkeys for that domain." }

  // Passkey autofill: wait quietly; the user picks a passkey from the field menu (or never does).
  if (payload.mediation === "conditional") {
    const c: Conditional = { requestId, origin, rpId, payload, at: Date.now() }
    await browser.storage.session.set({ [COND(s.tab!.id!)]: c })
    return { pending: true }
  }

  // A sign-in button: ask only if there is, or may be, a passkey for this site here.
  const v = await unlocked()
  if (v) {
    if (forRp(await listPasskeys(v.userId, v.key), rpId, payload.allowCredentials).length === 0) return handBack("no RJ Passwords passkey for this site")
  } else if (!(await currentUser())) {
    return handBack("not signed in to RJ Passwords")
  } else if (!(await mightHavePasskey(rpId))) {
    return handBack("vault locked and no RJ Passwords passkey known for this site")
  }
  await openWindow({ kind: "get", tabId: s.tab!.id!, origin, rpId, payload, windowId: null, at: Date.now() }, requestId)
  return { pending: true }
}

export async function onAbort(s: Sender, requestId: string) {
  const r = await request(requestId)
  if (r && r.tabId === s.tab?.id) {
    await browser.storage.session.remove(REQ(requestId))
    if (r.windowId !== null) browser.windows.remove(r.windowId).catch(() => {})
  }
  const tabId = s.tab?.id
  if (tabId) {
    const c = await conditional(tabId)
    if (c?.requestId === requestId) await browser.storage.session.remove(COND(tabId))
  }
}

// ---------- the decision window ----------

async function openWindow(r: Request, requestId: string) {
  await browser.storage.session.set({ [REQ(requestId)]: r })
  const win = await browser.windows.create({
    url: `${browser.runtime.getURL("/passkey.html")}#${requestId}`,
    type: "popup",
    width: 440,
    height: 560,
    focused: true,
  })
  await browser.storage.session.set({ [REQ(requestId)]: { ...r, windowId: win?.id ?? null } })
}

async function request(requestId: string): Promise<Request | null> {
  if (typeof requestId !== "string") return null
  const r = (await browser.storage.session.get(REQ(requestId)))[REQ(requestId)] as Request | undefined
  if (!r) return null
  if (Date.now() - r.at > REQUEST_MS) {
    await finish(requestId, r, notAllowed)
    return null
  }
  return r
}

async function conditional(tabId: number): Promise<Conditional | null> {
  return ((await browser.storage.session.get(COND(tabId)))[COND(tabId)] as Conditional | undefined) ?? null
}

/** Sends the answer to the page and closes the window. */
async function finish(requestId: string, r: Request, result: unknown) {
  await browser.storage.session.remove(REQ(requestId))
  const msg: ToContent = { type: "passkey-result", requestId, result }
  await browser.tabs.sendMessage(r.tabId, msg, { frameId: 0 }).catch(() => {})
  if (r.windowId !== null) browser.windows.remove(r.windowId).catch(() => {})
}

/** Only the window opened for this request may act on it. */
const fromItsWindow = (s: Sender, r: Request) => r.windowId === null || s.tab?.windowId === r.windowId

export async function onInfo(s: Sender, requestId: string): Promise<PasskeyInfo> {
  const r = await request(requestId)
  if (!r || !fromItsWindow(s, r)) return { state: "gone" }
  const create = r.kind === "create" ? (r.payload as CreatePayload) : null
  return {
    state: "ok",
    kind: r.kind,
    rpId: r.rpId,
    origin: r.origin,
    rpName: create?.rp.name ?? null,
    userName: create ? create.user.name || create.user.displayName : null,
  }
}

export async function onCandidates(s: Sender, requestId: string): Promise<PasskeyCandidate[] | { locked: true }> {
  const r = await request(requestId)
  if (!r || !fromItsWindow(s, r) || r.kind !== "get") return []
  const v = await unlocked()
  if (!v) return { locked: true }
  return forRp(await listPasskeys(v.userId, v.key), r.rpId, (r.payload as GetPayload).allowCredentials).map((p) => ({
    id: p.id,
    userName: p.userName,
    userDisplayName: p.userDisplayName,
  }))
}

export async function onDecide(s: Sender, requestId: string, action: string, passkeyId?: string) {
  const r = await request(requestId)
  if (!r || !fromItsWindow(s, r)) return { ok: false, reason: "gone" }

  if (action === "cancel") return finish(requestId, r, notAllowed).then(() => ({ ok: true }))
  if (action === "fallback") return finish(requestId, r, fallback).then(() => ({ ok: true }))

  const v = await unlocked()
  if (!v) return { ok: false, reason: "locked" }
  const all = await listPasskeys(v.userId, v.key)

  if (action === "create" && r.kind === "create") {
    const p = r.payload as CreatePayload
    // the site already has one of this vault's passkeys for this account: say so, as browsers do
    if (p.excludeCredentials.some((c) => all.some((k) => k.rpId === r.rpId && k.credentialId === c.id))) {
      await finish(requestId, r, { error: "InvalidStateError", message: "A passkey for this account is already saved." })
      return { ok: true, already: true }
    }
    const made = await createPasskey({
      origin: r.origin,
      rpId: r.rpId,
      rpName: p.rp.name || r.rpId,
      userHandle: p.user.id,
      userName: p.user.name,
      userDisplayName: p.user.displayName,
      challenge: p.challenge,
    })
    await addPasskey(v.userId, v.key, made.stored)
    await finish(requestId, r, { ...made.result, credProps: p.credProps })
    return { ok: true }
  }

  if (action === "use" && r.kind === "get") {
    const p = r.payload as GetPayload
    const passkey = forRp(all, r.rpId, p.allowCredentials).find((k) => k.id === passkeyId)
    if (!passkey) return { ok: false, reason: "not-found" }
    const result = await signInWithPasskey({ origin: r.origin, challenge: p.challenge, passkey })
    await touchPasskey(passkey.id)
    await finish(requestId, r, result)
    return { ok: true }
  }
  return { ok: false, reason: "bad-action" }
}

/** The window was closed without a choice. */
export async function onWindowClosed(windowId: number) {
  const all = await browser.storage.session.get(null)
  for (const [k, v] of Object.entries(all)) {
    if (k.startsWith("pk:") && (v as Request).windowId === windowId) await finish(k.slice(3), v as Request, notAllowed)
  }
}

export async function onTabClosed(tabId: number) {
  await browser.storage.session.remove(COND(tabId))
}

// ---------- passkey autofill, through the field menu ----------

/** Passkeys to offer in the field menu: only for the top frame, with a waiting autofill request. */
export async function menuPasskeys(tabId: number, frameId: number, frameUrl: string): Promise<MenuPasskey[]> {
  if (frameId !== 0) return []
  const c = await conditional(tabId)
  if (!c || Date.now() - c.at > 30 * 60 * 1000) return []
  let origin: string
  try {
    origin = new URL(frameUrl).origin
  } catch {
    return []
  }
  if (origin !== c.origin || !rpIdAllowed(origin, c.rpId)) return []
  const v = await unlocked()
  if (!v) return []
  return forRp(await listPasskeys(v.userId, v.key), c.rpId, c.payload.allowCredentials).map((p) => ({ id: p.id, userName: p.userName, rpId: p.rpId }))
}

export async function menuUsePasskey(tabId: number, frameId: number, frameUrl: string, passkeyId: string) {
  if (frameId !== 0) return { ok: false }
  const c = await conditional(tabId)
  if (!c || new URL(frameUrl).origin !== c.origin) return { ok: false }
  const v = await unlocked()
  if (!v) return { ok: false, locked: true }
  const passkey = forRp(await listPasskeys(v.userId, v.key), c.rpId, c.payload.allowCredentials).find((p) => p.id === passkeyId)
  if (!passkey) return { ok: false }
  const result = await signInWithPasskey({ origin: c.origin, challenge: c.payload.challenge, passkey })
  await touchPasskey(passkey.id)
  await browser.storage.session.remove(COND(tabId))
  await browser.tabs.sendMessage(tabId, { type: "passkey-result", requestId: c.requestId, result } satisfies ToContent, { frameId: 0 }).catch(() => {})
  return { ok: true }
}

// ---------- the popup's list ----------

export async function summaries(): Promise<PasskeySummary[] | { locked: true }> {
  const v = await unlocked()
  if (!v) return { locked: true }
  return (await listPasskeys(v.userId, v.key))
    .map((p) => ({ id: p.id, rpId: p.rpId, userName: p.userName, createdAt: p.createdAt }))
    .sort((a, b) => a.rpId.localeCompare(b.rpId))
}

export async function remove(id: string) {
  const v = await unlocked()
  if (!v || typeof id !== "string") return { ok: false }
  await removePasskey(v.userId, id)
  return { ok: true }
}
