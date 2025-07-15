import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get("code")
  const next = searchParams.get("next") ?? "/auth/pin-verify"

  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code)

    if (!error && data.user) {
      // Check if user has PIN setup
      const { data: pinData } = await supabase.from("user_pins").select("id").eq("user_id", data.user.id).single()

      // If no PIN setup, redirect to PIN setup page
      if (!pinData) {
        return NextResponse.redirect(`${origin}/auth/pin-setup`)
      }

      // If PIN exists, redirect to PIN verification
      return NextResponse.redirect(`${origin}/auth/pin-verify`)
    }
  }

  // Return the user to an error page with instructions
  return NextResponse.redirect(`${origin}/auth/login?error=auth_callback_error`)
}
