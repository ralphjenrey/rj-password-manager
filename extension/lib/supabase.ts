import { type SupabaseClient, createClient } from "@supabase/supabase-js"

/**
 * The Supabase client for the extension. The session (access + refresh token) is kept in
 * browser.storage.local so you stay signed in, like the web app keeps it in localStorage.
 * Nothing secret about the vault is stored here: the vault key lives in storage.session (memory).
 */

const url = import.meta.env.WXT_SUPABASE_URL as string
const anonKey = import.meta.env.WXT_SUPABASE_ANON_KEY as string
if (!url || !anonKey) throw new Error("Set WXT_SUPABASE_URL and WXT_SUPABASE_ANON_KEY in extension/.env")

const storage = {
  getItem: async (key: string) => ((await browser.storage.local.get(key))[key] as string | undefined) ?? null,
  setItem: (key: string, value: string) => browser.storage.local.set({ [key]: value }),
  removeItem: (key: string) => browser.storage.local.remove(key),
}

// Created on first use, not when the file loads: WXT loads the background in Node at build time,
// and a client created there opens a BroadcastChannel that keeps the build from ever exiting.
let client: SupabaseClient | null = null
function getClient(): SupabaseClient {
  client ??= createClient(url, anonKey, {
    auth: {
      storage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      // PKCE: Google returns a one-time code to the extension, exchanged here for the session
      flowType: "pkce",
    },
  })
  return client
}

export const supabase = new Proxy({} as SupabaseClient, {
  get(_, prop) {
    const c = getClient()
    const value = Reflect.get(c, prop, c)
    return typeof value === "function" ? value.bind(c) : value
  },
})

export const APP_URL = ((import.meta.env.WXT_APP_URL as string) || "http://localhost:3000").replace(/\/$/, "")
