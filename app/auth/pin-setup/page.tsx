"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { AuthShell } from "@/components/auth-shell"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp"
import { hasPinSetup, setupPin } from "@/lib/auth"
import { supabase } from "@/lib/supabase"

export default function PinSetupPage() {
  const [pin, setPin] = useState("")
  const [confirmPin, setConfirmPin] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [step, setStep] = useState(1)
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

        // a PIN can only be created once; anyone who has one is sent to enter it
        const { hasPin } = await hasPinSetup()
        if (hasPin) {
          router.push("/auth/pin-verify")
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

  const handlePinSubmit = () => {
    if (pin.length !== 6) {
      setError("PIN must be 6 digits")
      return
    }
    setError("")
    setStep(2)
  }

  const handleConfirmSubmit = async () => {
    if (pin !== confirmPin) {
      setError("PINs do not match")
      return
    }

    setLoading(true)
    setError("")

    const { error: setupError, exists } = await setupPin(pin)

    if (exists) {
      router.push("/auth/pin-verify")
      return
    }

    if (setupError) {
      setError(setupError)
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
    <AuthShell
        signedIn
      step="Step 2 of 3"
      title={step === 1 ? "Create a 6-digit PIN" : "Type the PIN again"}
      description={step === 1 ? "You type it after every sign-in, before the vault opens. There is no reset yet, so keep it safe." : "This makes sure the PIN is the one you meant."}
    >
        <div className="space-y-6">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {step === 1 ? (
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
              <Button onClick={handlePinSubmit} className="h-11 w-full" disabled={pin.length !== 6}>
                Continue
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex">
                <InputOTP maxLength={6} value={confirmPin} onChange={setConfirmPin}>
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
              <div className="flex space-x-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    setStep(1)
                    setConfirmPin("")
                    setError("")
                  }}
                  className="flex-1"
                >
                  Back
                </Button>
                <Button onClick={handleConfirmSubmit} className="flex-1" disabled={confirmPin.length !== 6 || loading}>
                  {loading ? "Saving…" : "Save PIN"}
                </Button>
              </div>
            </div>
          )}
        </div>
    </AuthShell>
  )
}
