"use client"

import type React from "react"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { AuthShell } from "@/components/auth-shell"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { signUp } from "@/lib/auth"
import Link from "next/link"
import { GoogleSignIn } from "@/components/google-sign-in"

export default function SignUpPage() {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState(false)
  const router = useRouter()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError("")

    if (password !== confirmPassword) {
      setError("Passwords do not match")
      setLoading(false)
      return
    }

    const { data, error: authError } = await signUp(email, password)

    if (authError) {
      setError(authError.message)
      setLoading(false)
      return
    }

    if (data.user) {
      setSuccess(true)
      setTimeout(() => {
        router.push("/auth/login")
      }, 2000)
    }

    setLoading(false)
  }

  if (success) {
    return (
      <AuthShell
        title="Check your email"
        description="We sent you a link to confirm your address. Open it, then sign in and set your PIN. Taking you to sign-in now."
      >
        <Link href="/auth/login" className="text-sm font-medium text-primary underline-offset-4 hover:underline">
          Go to sign-in
        </Link>
      </AuthShell>
    )
  }

  return (
    <AuthShell
      step="Step 1 of 3"
      title="Start your vault"
      description="Sign up with email or Google. Then you set a 6-digit PIN and a master password."
    >
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirmPassword">Confirm Password</Label>
              <Input
                id="confirmPassword"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
            </div>

            <Button type="submit" className="h-11 w-full" disabled={loading}>
              {loading ? "Creating your account…" : "Sign up"}
            </Button>
          </form>

          <div className="mt-6">
            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t" />
              </div>
              <div className="relative flex justify-center text-[13px]">
                <span className="bg-background px-3 text-muted-foreground">or</span>
              </div>
            </div>
            <GoogleSignIn mode="signup" className="mt-6" />
          </div>

          <p className="mt-8 text-sm text-muted-foreground">
            {"Already have a vault? "}
            <Link href="/auth/login" className="font-medium text-primary underline-offset-4 hover:underline">
              Sign in
            </Link>
          </p>

          <p className="mt-4 text-[13px] leading-relaxed text-muted-foreground">
            {"By signing up you agree to the "}
            <Link href="/terms" className="underline underline-offset-4 hover:text-foreground">
              Terms of service
            </Link>
            {" and "}
            <Link href="/privacy" className="underline underline-offset-4 hover:text-foreground">
              Privacy policy
            </Link>
            .
          </p>
    </AuthShell>
  )
}
