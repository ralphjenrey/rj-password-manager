import { NextResponse } from "next/server"
import { hasPinSession, pinRequired, requestUser, unauthorized } from "@/lib/server/request-user"
import { decryptField, encryptField } from "@/lib/server/vault-crypto"
import { parseVaultInput, toStoredRow } from "@/lib/server/vault-rows"

const SELECT = "*, groups ( id, name, description )"

// The vault, decrypted. Needs a signed-in user AND the PIN cookie for that user.
export async function GET(req: Request) {
  const auth = await requestUser(req)
  if (!auth) return unauthorized()
  if (!(await hasPinSession(auth.user.id))) return pinRequired()

  const { user, db } = auth
  const { data, error } = await db.from("passwords").select(SELECT).eq("user_id", user.id).order("title")
  if (error) {
    console.error("Loading passwords failed:", error.message)
    return NextResponse.json({ error: "load_failed" }, { status: 500 })
  }

  try {
    const rows = await Promise.all(
      (data ?? []).map(async (row) => {
        const password = decryptField(row.password, user.id)
        const notes = row.notes ? decryptField(row.notes, user.id) : null

        // rows saved before this change: re-save them with real encryption
        if (password.legacy || notes?.legacy) {
          const { error: migrateError } = await db
            .from("passwords")
            .update({
              password: encryptField(password.value, user.id),
              notes: notes ? encryptField(notes.value, user.id) : null,
            })
            .eq("id", row.id)
          if (migrateError) console.error(`Re-encrypting ${row.id} failed:`, migrateError.message)
        }

        return { ...row, password: password.value, notes: notes?.value ?? null }
      }),
    )
    return NextResponse.json(rows, { headers: { "Cache-Control": "no-store" } })
  } catch (e) {
    // a stored value that will not decrypt: the key changed, or the row was tampered with
    console.error("Decrypting the vault failed:", e)
    return NextResponse.json({ error: "decrypt_failed" }, { status: 500 })
  }
}

export async function POST(req: Request) {
  const auth = await requestUser(req)
  if (!auth) return unauthorized()
  if (!(await hasPinSession(auth.user.id))) return pinRequired()

  const input = parseVaultInput(await req.json().catch(() => null))
  if (!input) return NextResponse.json({ error: "A title and a password are required" }, { status: 400 })

  const { error } = await auth.db.from("passwords").insert({ ...toStoredRow(input, auth.user.id), user_id: auth.user.id })
  if (error) {
    console.error("Saving a password failed:", error.message)
    return NextResponse.json({ error: "save_failed" }, { status: 500 })
  }
  return NextResponse.json({ status: "ok" }, { status: 201 })
}
