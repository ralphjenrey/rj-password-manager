import { supabase } from "./supabase"
import bcrypt from "bcryptjs"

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

export async function setupPin(userId: string, pin: string) {
  const pinHash = await bcrypt.hash(pin, 10)

  const { data, error } = await supabase
    .from("user_pins")
    .upsert({
      user_id: userId,
      pin_hash: pinHash,
      is_verified: true,
    })
    .select()

  return { data, error }
}

export async function verifyPin(userId: string, pin: string) {
  const { data, error } = await supabase.from("user_pins").select("pin_hash").eq("user_id", userId).single()

  if (error || !data) return { isValid: false, error }

  const isValid = await bcrypt.compare(pin, data.pin_hash)
  return { isValid, error: null }
}

export async function hasPinSetup(userId: string) {
  const { data, error } = await supabase.from("user_pins").select("id").eq("user_id", userId).single()

  return { hasPin: !!data && !error, error }
}
