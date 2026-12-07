import { APP_URL, supabase } from "@/lib/supabase"
import { type Login, addSaved, loadLogins, loadUnlockedKey, lockIfIdle, lockVault, probablySaved } from "@/lib/vault"
import { fillablePage, hostOf, sameSite, siteOf } from "@/lib/domains"
import type { FromContent, FromExtensionPage, MenuList, SaveInfo, ToContent } from "@/lib/messages"
import type { Browser } from "wxt/browser"
import { seal } from "../../lib/vault/crypto"
import * as passkeys from "@/lib/passkey-broker"

/**
 * The background is the only part that decrypts logins for filling. It decides from what the
 * BROWSER reports (sender.tab, sender.frameId, sender.url), never from what a page claims:
 *   - the field icon's menu lists only logins for the site of that frame AND of the tab
 *   - a password is sent only to that frame, only after a click in the extension's own menu
 */

type Sender = Browser.runtime.MessageSender

// computed on use, not at load: WXT loads this file in Node at build time to read its options
const extOrigin = () => new URL(browser.runtime.getURL("/")).origin
const fromExtensionPage = (s: Sender) => s.id === browser.runtime.id && !!s.url && new URL(s.url).origin === extOrigin()
const fromContentScript = (s: Sender) => s.id === browser.runtime.id && !!s.tab?.id && !!s.url && !fromExtensionPage(s)
const appOrigin = () => {
  try {
    return new URL(APP_URL).origin
  } catch {
    return ""
  }
}

export default defineBackground(() => {
  // ---------- auto-lock ----------
  browser.alarms.create("auto-lock", { periodInMinutes: 1 })
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === "auto-lock") lockIfIdle()
  })
  browser.idle.onStateChanged.addListener((state) => {
    if (state === "locked") lockVault()
  })
  browser.tabs.onRemoved.addListener((tabId) => {
    browser.storage.session.remove([`save:${tabId}`, `user:${tabId}`])
    passkeys.onTabClosed(tabId)
  })
  // a passkey window closed without a choice: tell the page "not allowed"
  browser.windows.onRemoved.addListener((windowId) => passkeys.onWindowClosed(windowId))

  // ---------- messages ----------
  // sendResponse + `return true` works in every browser (returning a Promise does not, everywhere)
  browser.runtime.onMessage.addListener((message: FromContent | FromExtensionPage, sender, sendResponse) => {
    const work = route(message, sender)
    if (!work) return false
    work.then(sendResponse, (e) => {
      console.error("RJ Passwords:", e)
      sendResponse({ error: "failed" })
    })
    return true
  })
})

function route(m: FromContent | FromExtensionPage, s: Sender): Promise<unknown> | null {
  if (!m || typeof m !== "object") return null
  if (fromContentScript(s)) {
    switch (m.type) {
      case "menu-token":
        return issueMenuToken(s)
      case "capture":
        return capture(s, m.username, m.password)
      case "capture-username":
        return rememberUsername(s, m.username)
      case "pending-save":
        return pendingSave(s)
      case "passkey-create":
        return passkeys.onCreate(s, m.requestId, m.payload)
      case "passkey-get":
        return passkeys.onGet(s, m.requestId, m.payload)
      case "passkey-abort":
        return passkeys.onAbort(s, m.requestId).then(() => ({ ok: true }))
    }
    return null
  }
  if (fromExtensionPage(s)) {
    switch (m.type) {
      case "google-sign-in":
        return googleSignIn()
      case "menu-list":
        return menuList(s, m.token)
      case "menu-fill":
        return menuFill(s, m.token, m.loginId)
      case "menu-close":
        return closeMenu(s, m.token)
      case "open-popup":
        return openPopup()
      case "fill-active-tab":
        return fillActiveTab(m.loginId)
      case "save-info":
        return saveInfo(s, m.token)
      case "save-confirm":
        return saveConfirm(s, m.token)
      case "save-dismiss":
        return saveDismiss(s, m.token, !!m.never)
      case "menu-passkey":
        return menuPasskey(s, m.token, m.passkeyId)
      case "passkey-info":
        return passkeys.onInfo(s, m.requestId)
      case "passkey-candidates":
        return passkeys.onCandidates(s, m.requestId)
      case "passkey-decide":
        return passkeys.onDecide(s, m.requestId, m.action, m.passkeyId)
      case "passkey-ping":
        return Promise.resolve({ ok: true })
      case "passkey-list":
        return passkeys.summaries()
      case "passkey-remove":
        return passkeys.remove(m.id)
    }
  }
  return null
}

// ---------- the unlocked vault ----------

async function unlocked(): Promise<{ userId: string; key: CryptoKey } | null> {
  const userId = await passkeys.currentUser()
  if (!userId) return null
  const key = await loadUnlockedKey(userId)
  return key ? { userId, key } : null
}

let cache: { userId: string; at: number; logins: Login[] } | null = null
async function logins(userId: string, key: CryptoKey): Promise<Login[]> {
  if (cache && cache.userId === userId && Date.now() - cache.at < 60_000) return cache.logins
  const { logins } = await loadLogins(userId, key)
  cache = { userId, at: Date.now(), logins }
  return logins
}

const loginsFor = (all: Login[], host: string) =>
  all.filter((l) => {
    const h = hostOf(l.url)
    return !!h && sameSite(h, host)
  })

/** The host of a frame, if the frame and its tab are on the same site and the page is fillable. */
function frameHost(frameUrl: string | undefined, tabUrl: string | undefined): string | null {
  if (!fillablePage(frameUrl) || !fillablePage(tabUrl)) return null
  const fh = hostOf(frameUrl)
  const th = hostOf(tabUrl)
  if (!fh || !th || !sameSite(fh, th)) return null // never fill a frame from another site
  return fh
}

// ---------- the field menu ----------

type MenuTicket = { tabId: number; frameId: number; frameUrl: string; at: number }
const TICKET_MS = 5 * 60 * 1000

async function issueMenuToken(s: Sender) {
  const token = crypto.randomUUID()
  const ticket: MenuTicket = { tabId: s.tab!.id!, frameId: s.frameId ?? 0, frameUrl: s.url!, at: Date.now() }
  await browser.storage.session.set({ [`menu:${token}`]: ticket })
  return { token }
}

/** The ticket, if it exists, is fresh and belongs to the tab the menu frame is in. */
async function ticketFor(s: Sender, token: string): Promise<MenuTicket | null> {
  if (typeof token !== "string") return null
  const t = (await browser.storage.session.get(`menu:${token}`))[`menu:${token}`] as MenuTicket | undefined
  if (!t || Date.now() - t.at > TICKET_MS) return null
  if (s.tab?.id !== t.tabId) return null
  return t
}

async function menuList(s: Sender, token: string): Promise<MenuList> {
  const t = await ticketFor(s, token)
  const host = t && frameHost(t.frameUrl, s.tab?.url)
  if (!t || !host) return { state: "not-here" }
  if (!(await passkeys.currentUser())) return { state: "signed-out" }
  const v = await unlocked()
  if (!v) return { state: "locked" }
  const items = loginsFor(await logins(v.userId, v.key), host).map((l) => ({ id: l.id, title: l.title, username: l.username }))
  const keys = await passkeys.menuPasskeys(t.tabId, t.frameId, t.frameUrl)
  return { state: "ok", host, items, passkeys: keys }
}

async function menuFill(s: Sender, token: string, loginId: string) {
  const t = await ticketFor(s, token)
  const host = t && frameHost(t.frameUrl, s.tab?.url)
  if (!t || !host) return { ok: false }
  const v = await unlocked()
  if (!v) return { ok: false, locked: true }
  const login = loginsFor(await logins(v.userId, v.key), host).find((l) => l.id === loginId)
  if (!login) return { ok: false }
  await browser.storage.session.remove(`menu:${token}`)
  const msg: ToContent = { type: "fill", username: login.username, password: login.password, site: siteOf(host) }
  await browser.tabs.sendMessage(t.tabId, msg, { frameId: t.frameId })
  return { ok: true }
}

async function menuPasskey(s: Sender, token: string, passkeyId: string) {
  const t = await ticketFor(s, token)
  if (!t || typeof passkeyId !== "string") return { ok: false }
  const r = await passkeys.menuUsePasskey(t.tabId, t.frameId, t.frameUrl, passkeyId)
  if (r.ok) {
    await browser.storage.session.remove(`menu:${token}`)
    await browser.tabs.sendMessage(t.tabId, { type: "close-menu" } satisfies ToContent, { frameId: t.frameId }).catch(() => {})
  }
  return r
}

async function closeMenu(s: Sender, token: string) {
  const t = await ticketFor(s, token)
  if (!t) return { ok: false }
  await browser.storage.session.remove(`menu:${token}`)
  await browser.tabs.sendMessage(t.tabId, { type: "close-menu" } satisfies ToContent, { frameId: t.frameId }).catch(() => {})
  return { ok: true }
}

async function openPopup() {
  try {
    await browser.action.openPopup()
    return { ok: true }
  } catch {
    return { ok: false } // not allowed here: the menu tells the user to click the toolbar icon
  }
}

// ---------- fill from the popup ----------

async function fillActiveTab(loginId: string) {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true })
  const host = tab?.id ? frameHost(tab.url, tab.url) : null
  if (!tab?.id || !host) return { ok: false, reason: "not-here" }
  const v = await unlocked()
  if (!v) return { ok: false, reason: "locked" }
  const login = loginsFor(await logins(v.userId, v.key), host).find((l) => l.id === loginId)
  if (!login) return { ok: false, reason: "not-for-site" }
  const msg: ToContent = { type: "fill", username: login.username, password: login.password, site: siteOf(host) }
  try {
    await browser.tabs.sendMessage(tab.id, msg, { frameId: 0 })
    return { ok: true }
  } catch {
    return { ok: false, reason: "reload" } // the page was open before the extension was installed
  }
}

// ---------- offering to save ----------

type Pending = {
  host: string
  origin: string
  username: string | null
  password: string
  at: number
  shown: boolean
  token: string | null
}
const PENDING_MS = 5 * 60 * 1000

async function neverSites(): Promise<string[]> {
  return ((await browser.storage.local.get("neverSave")).neverSave as string[] | undefined) ?? []
}

async function rememberUsername(s: Sender, username: string) {
  const host = frameHost(s.url, s.tab?.url)
  if (!host || typeof username !== "string" || !username.trim()) return { ok: false }
  await browser.storage.session.set({ [`user:${s.tab!.id}`]: { username: username.trim(), host, at: Date.now() } })
  return { ok: true }
}

async function capture(s: Sender, username: string | null, password: string) {
  const host = frameHost(s.url, s.tab?.url)
  if (!host || typeof password !== "string" || !password) return { ok: false }
  const origin = new URL(s.url!).origin
  if (origin === appOrigin()) return { ok: false } // never offer to save RJ Passwords' own sign-in
  if ((await neverSites()).includes(siteOf(host))) return { ok: false }

  const tabId = s.tab!.id!
  let name = typeof username === "string" && username.trim() ? username.trim() : null
  if (!name) {
    // two-step sign-ins (Google): the username was typed on the step before
    const prev = (await browser.storage.session.get(`user:${tabId}`))[`user:${tabId}`] as
      | { username: string; host: string; at: number }
      | undefined
    if (prev && sameSite(prev.host, host) && Date.now() - prev.at < PENDING_MS) name = prev.username
  }

  // nothing to offer if the vault already has exactly this login
  const v = await unlocked()
  if (v) {
    const same = loginsFor(await logins(v.userId, v.key), host).find((l) => (l.username ?? null) === name && l.password === password)
    if (same) return { ok: true }
  } else if (await probablySaved(await passkeys.currentUser(), host, name)) {
    // locked: this login is already in the vault, so don't ask again (a changed password is
    // offered as an update next time the sign-in happens with the vault unlocked)
    return { ok: true }
  }

  const pending: Pending = { host, origin, username: name, password, at: Date.now(), shown: false, token: null }
  await browser.storage.session.set({ [`save:${tabId}`]: pending })
  // single-page sign-ins do not reload the page: ask the top frame to check in a moment
  setTimeout(() => {
    browser.tabs.sendMessage(tabId, { type: "check-save" } satisfies ToContent, { frameId: 0 }).catch(() => {})
  }, 2500)
  return { ok: true }
}

async function pendingSave(s: Sender) {
  if ((s.frameId ?? 0) !== 0) return { token: null }
  const tabId = s.tab!.id!
  const p = (await browser.storage.session.get(`save:${tabId}`))[`save:${tabId}`] as Pending | undefined
  const here = hostOf(s.tab?.url)
  if (!p || p.shown || Date.now() - p.at > PENDING_MS || !here || !sameSite(here, p.host)) return { token: null }
  const token = crypto.randomUUID()
  await browser.storage.session.set({ [`save:${tabId}`]: { ...p, shown: true, token } })
  return { token }
}

async function pendingFor(s: Sender, token: string): Promise<{ tabId: number; p: Pending } | null> {
  const tabId = s.tab?.id
  if (!tabId || typeof token !== "string") return null
  const p = (await browser.storage.session.get(`save:${tabId}`))[`save:${tabId}`] as Pending | undefined
  if (!p || p.token !== token || Date.now() - p.at > PENDING_MS) return null
  return { tabId, p }
}

async function existingLogin(userId: string, key: CryptoKey, p: Pending) {
  return loginsFor(await logins(userId, key), p.host).find((l) => (l.username ?? null) === p.username)
}

async function saveInfo(s: Sender, token: string): Promise<SaveInfo> {
  const found = await pendingFor(s, token)
  if (!found) return { state: "gone" }
  const { p } = found
  const v = await unlocked()
  const update = v ? !!(await existingLogin(v.userId, v.key, p)) : false
  // read from the stored session, no network: shows which vault the login goes into
  const { data } = await supabase.auth.getSession()
  const account = data.session?.user.email ?? null
  return { state: "ok", host: p.host, username: p.username, update, locked: !v, account }
}

async function saveConfirm(s: Sender, token: string) {
  const found = await pendingFor(s, token)
  if (!found) {
    // expired or replaced by a newer sign-in: nothing left to save, so just close the bar
    if (s.tab?.id) await closeSaveBar(s.tab.id)
    return { ok: false, reason: "gone" }
  }
  const { tabId, p } = found
  const v = await unlocked()
  if (!v) return { ok: false, reason: "locked" }

  const existing = await existingLogin(v.userId, v.key, p)
  if (existing) {
    const { error } = await supabase
      .from("passwords")
      .update({ password: await seal(v.key, p.password, v.userId, existing.id, "password") })
      .eq("id", existing.id)
      .eq("user_id", v.userId)
    if (error) return { ok: false, reason: "failed" }
  } else {
    const id = crypto.randomUUID()
    const fields = { title: siteOf(p.host), username: p.username, password: p.password, url: p.origin }
    const row: Record<string, string | null> = { id, user_id: v.userId, group_id: null, notes: null }
    for (const [field, value] of Object.entries(fields)) {
      row[field] = value === null ? null : await seal(v.key, value, v.userId, id, field)
    }
    const { error } = await supabase.from("passwords").insert(row)
    if (error) return { ok: false, reason: "failed" }
  }
  cache = null
  await addSaved(v.userId, p.host, p.username)
  await browser.storage.session.remove([`save:${tabId}`, `user:${tabId}`])
  await closeSaveBar(tabId)
  return { ok: true, updated: !!existing }
}

const closeSaveBar = (tabId: number) =>
  browser.tabs.sendMessage(tabId, { type: "close-save-bar" } satisfies ToContent, { frameId: 0 }).catch(() => {})

// Closing always works, even when the offer behind the bar has expired (5 minutes) or was replaced
// by a newer sign-in in the same tab: a bar must never get stuck on the page.
async function saveDismiss(s: Sender, token: string, never: boolean) {
  const found = await pendingFor(s, token)
  if (found) {
    if (never) {
      const list = await neverSites()
      const site = siteOf(found.p.host)
      if (!list.includes(site)) await browser.storage.local.set({ neverSave: [...list, site] })
    }
    await browser.storage.session.remove(`save:${found.tabId}`)
  } else if (never && s.tab?.url) {
    // the offer is gone, but "never" still applies to the site the bar is on
    const here = hostOf(s.tab.url)
    const list = await neverSites()
    if (here && !list.includes(siteOf(here))) await browser.storage.local.set({ neverSave: [...list, siteOf(here)] })
  }
  if (s.tab?.id) await closeSaveBar(s.tab.id)
  return { ok: true }
}

// ---------- Google sign-in for the extension itself ----------

async function googleSignIn(): Promise<{ ok: boolean; error?: string }> {
  try {
    // Chrome/Edge: https://<extension-id>.chromiumapp.org/  Firefox: https://<id>.extensions.allizom.org/
    // This address must be listed in Supabase → Authentication → URL Configuration → Redirect URLs.
    const redirectTo = browser.identity.getRedirectURL()
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo, skipBrowserRedirect: true },
    })
    if (error || !data.url) return { ok: false, error: error?.message ?? "no_url" }

    const result = await browser.identity.launchWebAuthFlow({ url: data.url, interactive: true })
    if (!result) return { ok: false, error: "cancelled" }

    const returned = new URL(result)
    const code = returned.searchParams.get("code")
    if (!code) return { ok: false, error: returned.searchParams.get("error_description") ?? "no_code" }

    const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code)
    return exchangeError ? { ok: false, error: exchangeError.message } : { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "failed" }
  }
}
