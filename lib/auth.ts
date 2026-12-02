import { supabase } from "./supabase"
import { lockVaultKey } from "./vault/session"

export async function signUp(email: string, password: string) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
  })
  return { data, error }
}

export async function signIn(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  })
  return { data, error }
}

export async function signOut() {
  const { error } = await supabase.auth.signOut()
  return { error }
}

export async function getCurrentUser() {
  try {
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser()

    if (error) {
      console.error("Error getting current user:", error)
      return null
    }

    return user
  } catch (error) {
    console.error("Error in getCurrentUser:", error)
    return null
  }
}

/** Headers that let the vault API know who is asking (the session lives in localStorage). */
export async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  return token ? { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } : { "Content-Type": "application/json" }
}

/** Creates the PIN. The database hashes it; the browser never sees a hash. */
export async function setupPin(pin: string): Promise<{ error: string | null; exists?: boolean }> {
  const res = await fetch("/api/pin/setup", { method: "POST", headers: await authHeaders(), body: JSON.stringify({ pin }) })
  if (res.ok) return { error: null }
  const body = await res.json().catch(() => ({}))
  return { error: body.error ?? "Could not save the PIN. Try again.", exists: body.error === "pin_exists" }
}

export type PinCheck =
  | { status: "ok" }
  | { status: "wrong"; attempts_left: number }
  | { status: "locked"; locked_until: string }
  | { status: "no_pin" | "invalid" | "error" }

/** Checks the PIN on the server (5 tries, then a 15-minute lock) and unlocks the vault if right. */
export async function verifyPin(pin: string): Promise<PinCheck> {
  const res = await fetch("/api/pin/verify", { method: "POST", headers: await authHeaders(), body: JSON.stringify({ pin }) })
  return (await res.json().catch(() => ({ status: "error" }))) as PinCheck
}

export async function hasPinSetup(): Promise<{ hasPin: boolean; error: unknown }> {
  const { data, error } = await supabase.rpc("has_pin")
  return { hasPin: data === true, error }
}

/** Signs out and locks the vault: forgets the vault key, asks for the PIN again, clears the PIN cookie. */
export async function signOutAndLock() {
  lockVaultKey()
  await supabase.rpc("lock_vault")
  await fetch("/api/pin/session", { method: "DELETE" }).catch(() => {})
  return signOut()
}
