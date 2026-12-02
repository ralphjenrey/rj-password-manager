import { NextResponse } from "next/server"
import { hasPinSession, pinRequired, requestUser, unauthorized } from "@/lib/server/request-user"
import { parseVaultInput, toStoredRow } from "@/lib/server/vault-rows"

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requestUser(req)
  if (!auth) return unauthorized()
  if (!(await hasPinSession(auth.user.id))) return pinRequired()

  const { id } = await params
  const input = parseVaultInput(await req.json().catch(() => null))
  if (!input) return NextResponse.json({ error: "A title and a password are required" }, { status: 400 })

  const { data, error } = await auth.db
    .from("passwords")
    .update(toStoredRow(input, auth.user.id))
    .eq("id", id)
    .eq("user_id", auth.user.id)
    .select("id")
  if (error) {
    console.error("Updating a password failed:", error.message)
    return NextResponse.json({ error: "save_failed" }, { status: 500 })
  }
  if (!data?.length) return NextResponse.json({ error: "not_found" }, { status: 404 })
  return NextResponse.json({ status: "ok" })
}
