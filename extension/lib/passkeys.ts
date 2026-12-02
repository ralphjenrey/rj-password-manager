import { supabase } from "./supabase"
import { E2E } from "./e2e"
import type { StoredPasskey } from "./webauthn"
import { open, seal } from "../../lib/vault/crypto"

/**
 * Passkeys in the vault. One row each in `passkeys`; the whole passkey (site, account, credential
 * id, private key) is one sealed JSON value, bound to its row. Decrypted only in the extension.
 *
 * A small local index (SHA-256 of each site's rpId) lets the extension know, while the vault is
 * locked, whether a site might have a passkey here, so it only asks to unlock where it matters.
 */

export type Passkey = StoredPasskey & { id: string }

const memory = new Map<string, string>() // E2E builds only

async function rows(userId: string): Promise<{ id: string; data: string }[]> {
  if (E2E) return [...memory].map(([id, data]) => ({ id, data }))
  const { data, error } = await supabase.from("passkeys").select("id, data").eq("user_id", userId)
  if (error) throw new Error("load_failed")
  return data ?? []
}

export async function listPasskeys(userId: string, key: CryptoKey): Promise<Passkey[]> {
  const out: Passkey[] = []
  for (const row of await rows(userId)) {
    try {
      out.push({ ...(JSON.parse(await open(key, row.data, userId, row.id, "data")) as StoredPasskey), id: row.id })
    } catch {
      // unreadable rows are skipped
    }
  }
  await saveIndex(out.map((p) => p.rpId))
  return out
}

export async function addPasskey(userId: string, key: CryptoKey, passkey: StoredPasskey): Promise<string> {
  const id = crypto.randomUUID()
  const data = await seal(key, JSON.stringify(passkey), userId, id, "data")
  if (E2E) memory.set(id, data)
  else {
    const { error } = await supabase.from("passkeys").insert({ id, user_id: userId, data })
    if (error) throw new Error("save_failed")
  }
  await addToIndex(passkey.rpId)
  return id
}

export async function touchPasskey(id: string) {
  if (E2E) return
  await supabase.from("passkeys").update({ last_used_at: new Date().toISOString() }).eq("id", id)
}

export async function removePasskey(userId: string, id: string) {
  if (E2E) memory.delete(id)
  else {
    const { error } = await supabase.from("passkeys").delete().eq("id", id).eq("user_id", userId)
    if (error) throw new Error("delete_failed")
  }
}

// ---------- the local index ----------

const hashRp = async (rpId: string) => {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`rj-passkey-site|${rpId.toLowerCase()}`)))
  return [...d.slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("")
}

async function saveIndex(rpIds: string[]) {
  await browser.storage.local.set({ passkeySites: await Promise.all([...new Set(rpIds)].map(hashRp)) })
}

async function addToIndex(rpId: string) {
  const cur = ((await browser.storage.local.get("passkeySites")).passkeySites as string[] | undefined) ?? []
  const h = await hashRp(rpId)
  if (!cur.includes(h)) await browser.storage.local.set({ passkeySites: [...cur, h] })
}

export async function mightHavePasskey(rpId: string): Promise<boolean> {
  const cur = ((await browser.storage.local.get("passkeySites")).passkeySites as string[] | undefined) ?? []
  return cur.includes(await hashRp(rpId))
}
