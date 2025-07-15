"use client"

import type React from "react"

import { useAuth } from "@/hooks/use-auth"

interface AuthGuardProps {
  children: React.ReactNode
  redirectTo?: string
  fallback?: React.ReactNode
}

export function AuthGuard({ children, redirectTo = "/auth/login", fallback }: AuthGuardProps) {
  const { user, loading } = useAuth(redirectTo)

  if (loading) {
    return (
      fallback || (
        <div className="min-h-screen flex items-center justify-center">
          <div className="text-center">
            <h1 className="text-2xl font-bold mb-4">Password Manager</h1>
            <p>Loading...</p>
          </div>
        </div>
      )
    )
  }

  if (!user) {
    return null // Will redirect via useAuth hook
  }

  return <>{children}</>
}
