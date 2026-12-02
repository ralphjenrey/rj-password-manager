import "server-only"
import { encryptField } from "@/lib/server/vault-crypto"

export type VaultInput = {
  title: string
  username: string | null
  password: string
  url: string | null
  notes: string | null
  group_id: string | null
}

const text = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v : null)

/** Validates a login sent by the browser. Returns null when the title or password is missing. */
export function parseVaultInput(body: unknown): VaultInput | null {
  if (!body || typeof body !== "object") return null
  const b = body as Record<string, unknown>
  const title = text(b.title)
  const password = typeof b.password === "string" && b.password !== "" ? b.password : null
  if (!title || !password) return null
  const groupId = text(b.group_id)
  return {
    title,
    username: text(b.username),
    password,
    url: text(b.url),
    notes: text(b.notes),
    group_id: groupId && groupId !== "none" ? groupId : null,
  }
}

/** The row as stored: password and notes encrypted. */
export function toStoredRow(input: VaultInput, userId: string) {
  return {
    ...input,
    password: encryptField(input.password, userId),
    notes: input.notes === null ? null : encryptField(input.notes, userId),
  }
}
