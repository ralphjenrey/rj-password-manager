"use client"

import type React from "react"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { AuthShell } from "@/components/auth-shell"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { getCurrentUser, signIn } from "@/lib/auth"
import Link from "next/link"
import { GoogleSignIn } from "@/components/google-sign-in"
import { supabase } from "@/lib/supabase"


export default function LoginPage() {

  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const router = useRouter()

  // set by /auth/callback when Google sign-in did not finish
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("error") === "google") {
      setError("Google sign-in did not finish. Try again, or sign in with your email.")
    }
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError("")

    const { data, error: authError } = await signIn(email, password);



    if (authError) {
      setError(authError.message)
      setLoading(false)
      return
    }

    if (data.user) {
      router.push("/auth/pin-verify")
    }

    setLoading(false)
  }

  return (
    <AuthShell title="Sign in to your vault" description="Your 6-digit PIN comes next.">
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

            <Button type="submit" className="h-11 w-full" disabled={loading}>
              {loading ? "Signing in…" : "Sign in"}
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
            <GoogleSignIn mode="signin" className="mt-6" />
          </div>

          <p className="mt-8 text-sm text-muted-foreground">
            {"No account yet? "}
            <Link href="/auth/signup" className="font-medium text-primary underline-offset-4 hover:underline">
              Start your vault
            </Link>
          </p>
    </AuthShell>
  )
}
