"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { AuthShell } from "@/components/auth-shell"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp"
import { hasPinSetup, verifyPin } from "@/lib/auth"
import { supabase } from "@/lib/supabase"

export default function PinVerifyPage() {
  const [pin, setPin] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [user, setUser] = useState<any>(null)
  const router = useRouter()

  useEffect(() => {
    const checkUser = async () => {
      try {
        const {
          data: { user },
          error,
        } = await supabase.auth.getUser()

        if (error || !user) {
          router.push("/auth/login")
          return
        }

        const { hasPin } = await hasPinSetup()

        if (!hasPin) {
          router.push("/auth/pin-setup")
          return
        }

        setUser(user)
      } catch (error) {
        console.error("Error checking user:", error)
        router.push("/auth/login")
      }
    }
    checkUser()
  }, [router])

  const handleSubmit = async () => {
    if (pin.length !== 6) {
      setError("PIN must be 6 digits")
      return
    }

    setLoading(true)
    setError("")

    const result = await verifyPin(pin)

    if (result.status !== "ok") {
      if (result.status === "wrong") {
        setError(
          `That PIN does not match. ${result.attempts_left} ${result.attempts_left === 1 ? "try" : "tries"} left before the vault locks for 15 minutes.`,
        )
      } else if (result.status === "locked") {
        const minutes = Math.max(1, Math.ceil((new Date(result.locked_until).getTime() - Date.now()) / 60000))
        setError(`Too many wrong PINs. The vault is locked for ${minutes} more ${minutes === 1 ? "minute" : "minutes"}.`)
      } else if (result.status === "no_pin") {
        router.push("/auth/pin-setup")
        return
      } else {
        setError("Could not check the PIN. Try again.")
      }
      setPin("")
      setLoading(false)
      return
    }

    router.push("/auth/unlock")
    setLoading(false)
  }

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground" role="status">
        Opening your vault…
      </div>
    )
  }

  return (
    <AuthShell signedIn title="Enter your PIN" description="Type your 6-digit PIN to open the vault.">
        <div className="space-y-6">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="space-y-4">
            <div className="flex">
              <InputOTP maxLength={6} value={pin} onChange={setPin}>
                <InputOTPGroup>
                  <InputOTPSlot index={0} className="h-14 w-12 text-lg" />
                  <InputOTPSlot index={1} className="h-14 w-12 text-lg" />
                  <InputOTPSlot index={2} className="h-14 w-12 text-lg" />
                  <InputOTPSlot index={3} className="h-14 w-12 text-lg" />
                  <InputOTPSlot index={4} className="h-14 w-12 text-lg" />
                  <InputOTPSlot index={5} className="h-14 w-12 text-lg" />
                </InputOTPGroup>
              </InputOTP>
            </div>
            <Button onClick={handleSubmit} className="h-11 w-full" disabled={pin.length !== 6 || loading}>
              {loading ? "Checking…" : "Open vault"}
            </Button>
          </div>
        </div>
    </AuthShell>
  )
}
