import { NextResponse } from "next/server"
import { hasPinSession, pinRequired, requestUser, unauthorized } from "@/lib/server/request-user"
import { decryptField } from "@/lib/server/vault-crypto"

/**
 * One-time migration only. Returns, decrypted, the logins saved BEFORE the master password
 * (server-encrypted or older), so the browser can re-encrypt them with the vault key.
 * Logins already sealed by the browser ("zk1:") are never returned: the server cannot read them.
 * Once every account has unlocked once, this route and lib/server/vault-crypto.ts can be deleted.
 */
export async function GET(req: Request) {
  const auth = await requestUser(req)
  if (!auth) return unauthorized()
  if (!(await hasPinSession(auth.user.id))) return pinRequired()

  const { user, db } = auth
  const { data, error } = await db
    .from("passwords")
    .select("id, title, username, password, url, notes")
    .eq("user_id", user.id)
    .not("title", "like", "zk1:%")
  if (error) {
    console.error("Loading legacy logins failed:", error.message)
    return NextResponse.json({ error: "load_failed" }, { status: 500 })
  }

  try {
    const rows = (data ?? []).map((row) => ({
      ...row,
      password: decryptField(row.password, user.id).value,
      notes: row.notes ? decryptField(row.notes, user.id).value : null,
    }))
    return NextResponse.json(rows, { headers: { "Cache-Control": "no-store" } })
  } catch (e) {
    console.error("Decrypting legacy logins failed:", e)
    return NextResponse.json({ error: "decrypt_failed" }, { status: 500 })
  }
}
