"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { supabase } from "@/lib/supabase"

/**
 * Where Google sign-in returns. The session arrives in the URL (after # with the implicit
 * flow); supabase-js reads and stores it while initialising, which getSession() waits for.
 * Then the PIN: pin-verify sends anyone without one on to pin-setup.
 */
export default function AuthCallbackPage() {
  const router = useRouter()

  useEffect(() => {
    const finish = async () => {
      const params = new URLSearchParams(window.location.search + "&" + window.location.hash.slice(1))
      if (params.get("error")) {
        console.error("Google sign-in failed:", params.get("error_description") ?? params.get("error"))
        router.replace("/auth/login?error=google")
        return
      }

      const { data, error } = await supabase.auth.getSession()
      if (error || !data.session) {
        if (error) console.error("Google sign-in failed:", error.message)
        router.replace("/auth/login?error=google")
        return
      }

      router.replace("/auth/pin-verify")
    }
    finish()
  }, [router])

  return (
    <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground" role="status">
      Finishing sign-in…
    </div>
  )
}
