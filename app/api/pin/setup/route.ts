import { NextResponse } from "next/server"
import { requestUser, unauthorized } from "@/lib/server/request-user"
import { PIN_COOKIE, pinCookieOptions, signPinSession } from "@/lib/pin-session"

// Creates the first PIN (the database refuses if one exists) and opens the vault.
export async function POST(req: Request) {
  const auth = await requestUser(req)
  if (!auth) return unauthorized()

  const { pin } = await req.json().catch(() => ({ pin: null }))
  if (typeof pin !== "string" || !/^\d{6}$/.test(pin)) {
    return NextResponse.json({ error: "PIN must be 6 digits" }, { status: 400 })
  }

  const { error } = await auth.db.rpc("set_pin", { new_pin: pin })
  if (error) {
    const exists = error.code === "42501"
    if (!exists) console.error("set_pin failed:", error.message)
    return NextResponse.json(
      { error: exists ? "pin_exists" : "Could not save the PIN. Try again." },
      { status: exists ? 409 : 500 },
    )
  }

  const res = NextResponse.json({ status: "ok" })
  res.cookies.set(PIN_COOKIE, await signPinSession(auth.user.id), pinCookieOptions)
  return res
}
