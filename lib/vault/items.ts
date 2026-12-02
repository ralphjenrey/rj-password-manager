"use client"

import { supabase } from "@/lib/supabase"
import { authHeaders } from "@/lib/auth"
import { isSealed, open, seal } from "@/lib/vault/crypto"

export type LoginFields = {
  title: string
  username: string | null
  password: string
  url: string | null
  notes: string | null
}

const FIELDS = ["title", "username", "password", "url", "notes"] as const

/** Every field of a login, encrypted for its row. */
export async function sealLogin(key: CryptoKey, userId: string, rowId: string, f: LoginFields) {
  const out: Record<string, string | null> = {}
  for (const field of FIELDS) {
    const v = f[field]
    out[field] = v === null || v === "" ? (field === "title" || field === "password" ? "" : null) : await seal(key, v, userId, rowId, field)
  }
  return out as Record<(typeof FIELDS)[number], string | null> & { title: string; password: string }
}

/** Decrypts a stored row. Throws if any sealed field does not decrypt (wrong key, or tampered). */
export async function openLogin<T extends { id: string } & Record<string, unknown>>(key: CryptoKey, userId: string, row: T) {
  const out = { ...row } as T & LoginFields
  for (const field of FIELDS) {
    const v = row[field]
    ;(out as Record<string, unknown>)[field] = typeof v === "string" && v !== "" ? await open(key, v, userId, row.id, field) : v ?? null
  }
  return out
}

/**
 * One-time move of logins saved before the master password: the server decrypts their password
 * and notes a last time (it still can, for these rows only), the browser re-encrypts every field
 * with the vault key and saves them. Returns how many logins were moved.
 */
export async function migrateLegacyLogins(key: CryptoKey, userId: string, onProgress?: (done: number, total: number) => void) {
  const { data: rows, error } = await supabase.from("passwords").select("id, title").eq("user_id", userId)
  if (error) throw new Error("load_failed")
  const pending = (rows ?? []).filter((r) => !isSealed(r.title))
  if (pending.length === 0) return 0

  const res = await fetch("/api/vault/legacy", { headers: await authHeaders(), cache: "no-store" })
  if (!res.ok) throw new Error(res.status === 403 ? "pin_required" : "legacy_load_failed")
  const legacy: (LoginFields & { id: string })[] = await res.json()

  let done = 0
  onProgress?.(done, legacy.length)
  for (const row of legacy) {
    const sealed = await sealLogin(key, userId, row.id, row)
    // only rows still in the old form, so a second tab cannot double-encrypt
    const { error: saveError } = await supabase
      .from("passwords")
      .update(sealed)
      .eq("id", row.id)
      .eq("user_id", userId)
      .not("title", "like", "zk1:%")
    if (saveError) throw new Error("save_failed")
    onProgress?.(++done, legacy.length)
  }
  return done
}
