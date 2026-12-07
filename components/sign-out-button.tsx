"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { LogOut } from "lucide-react"
import { Button } from "@/components/ui/button"
import { signOutAndLock } from "@/lib/auth"
import { supabase } from "@/lib/supabase"

/**
 * "Signed in as … · Sign out" for the PIN and master password screens, so a locked vault never
 * traps you in one account.
 */
export function SignOutButton() {
  const router = useRouter()
  const [email, setEmail] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setEmail(data.session?.user.email ?? null))
  }, [])

  const signOut = async () => {
    setBusy(true)
    try {
      await signOutAndLock()
    } finally {
      router.replace("/auth/login")
    }
  }

  return (
    <div className="flex min-w-0 items-center gap-3">
      {email && <span className="hidden truncate text-sm text-muted-foreground sm:inline">Signed in as {email}</span>}
      <Button variant="outline" size="sm" className="h-9 shrink-0" onClick={signOut} disabled={busy}>
        <LogOut />
        {busy ? "Signing out…" : "Sign out"}
      </Button>
    </div>
  )
}
