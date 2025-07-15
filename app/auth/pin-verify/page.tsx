"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp"
import { verifyPin } from "@/lib/auth"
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

        const { data: pinData } = await supabase.from("user_pins").select("id").eq("user_id", user.id).single()

        if (!pinData) {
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

    const { isValid, error: verifyError } = await verifyPin(user.id, pin)

    if (verifyError || !isValid) {
      setError("Invalid PIN. Please try again.")
      setPin("")
      setLoading(false)
      return
    }

    router.push("/dashboard")
    setLoading(false)
  }

  if (!user) {
    return <div>Loading...</div>
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-2xl text-center">Enter Your PIN</CardTitle>
          <CardDescription className="text-center">Please enter your 6-digit PIN to continue</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="space-y-4">
            <div className="flex justify-center">
              <InputOTP maxLength={6} value={pin} onChange={setPin}>
                <InputOTPGroup>
                  <InputOTPSlot index={0} />
                  <InputOTPSlot index={1} />
                  <InputOTPSlot index={2} />
                  <InputOTPSlot index={3} />
                  <InputOTPSlot index={4} />
                  <InputOTPSlot index={5} />
                </InputOTPGroup>
              </InputOTP>
            </div>
            <Button onClick={handleSubmit} className="w-full" disabled={pin.length !== 6 || loading}>
              {loading ? "Verifying..." : "Verify PIN"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
