import "server-only"
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js"
import { cookies } from "next/headers"
import { NextResponse } from "next/server"
import { PIN_COOKIE, readPinSession } from "@/lib/pin-session"

/**
 * The signed-in user behind an API request. The browser keeps its Supabase session in
 * localStorage, so it sends the access token as `Authorization: Bearer <token>`.
 * The returned client acts as that user, so row-level security still applies.
 */
export async function requestUser(req: Request): Promise<{ user: User; db: SupabaseClient } | null> {
  const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1]
  if (!token) return null

  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await db.auth.getUser(token)
  if (error || !data.user) return null
  return { user: data.user, db }
}

/** True when this browser entered the right PIN for this user within the session window. */
export async function hasPinSession(userId: string): Promise<boolean> {
  const jar = await cookies()
  return (await readPinSession(jar.get(PIN_COOKIE)?.value)) === userId
}

export const unauthorized = () => NextResponse.json({ error: "not_signed_in" }, { status: 401 })
export const pinRequired = () => NextResponse.json({ error: "pin_required" }, { status: 403 })
