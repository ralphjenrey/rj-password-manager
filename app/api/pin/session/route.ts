import { NextResponse } from "next/server"
import { PIN_COOKIE } from "@/lib/pin-session"

// Locks the vault again: called on sign-out.
export async function DELETE() {
  const res = NextResponse.json({ status: "ok" })
  res.cookies.set(PIN_COOKIE, "", { path: "/", maxAge: 0 })
  return res
}
