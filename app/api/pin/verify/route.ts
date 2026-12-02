import { NextResponse } from "next/server"
import { requestUser, unauthorized } from "@/lib/server/request-user"
import { PIN_COOKIE, pinCookieOptions, signPinSession } from "@/lib/pin-session"

// Checks the PIN in the database (attempt-limited there) and, if right, sets the PIN cookie.
export async function POST(req: Request) {
  const auth = await requestUser(req)
  if (!auth) return unauthorized()

  const { pin } = await req.json().catch(() => ({ pin: null }))
  if (typeof pin !== "string" || !/^\d{6}$/.test(pin)) {
    return NextResponse.json({ status: "invalid" }, { status: 400 })
  }

  const { data, error } = await auth.db.rpc("verify_pin", { pin })
  if (error) {
    console.error("verify_pin failed:", error.message)
    return NextResponse.json({ status: "error" }, { status: 500 })
  }

  const result = data as { status: string; attempts_left?: number; locked_until?: string }
  const res = NextResponse.json(result, { status: result.status === "ok" ? 200 : 403 })
  if (result.status === "ok") {
    res.cookies.set(PIN_COOKIE, await signPinSession(auth.user.id), pinCookieOptions)
  }
  return res
}
