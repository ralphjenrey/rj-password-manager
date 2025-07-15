import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"

export async function middleware(req: NextRequest) {
  // For auth callback, always allow through
  if (req.nextUrl.pathname === "/auth/callback") {
    return NextResponse.next()
  }

  // Only try to create Supabase client if environment variables are available
  try {
    // Import dynamically to avoid issues
    const { createMiddlewareClient } = await import("@supabase/auth-helpers-nextjs")
    const res = NextResponse.next()
    const supabase = createMiddlewareClient({ req, res })

    const {
      data: { session },
      error,
    } = await supabase.auth.getSession()

    // If there's an error getting session, let the client handle it
    if (error) {
      console.error("Middleware auth error:", error)
      return NextResponse.next()
    }

    // // If user is not signed in and the current path is not /auth, redirect to /auth/login
    // if (!session && !req.nextUrl.pathname.startsWith("/auth")) {
    //   return NextResponse.redirect(new URL("/auth/login", req.url))
    // }

    // // If user is signed in and the current path is /auth/login or /auth/signup, redirect to dashboard
    // if (session && (req.nextUrl.pathname === "/auth/login" || req.nextUrl.pathname === "/auth/signup")) {
    //   return NextResponse.redirect(new URL("/dashboard", req.url))
    // }

    return res
  } catch (error) {
    console.error("Middleware error:", error)
    // Don't redirect on middleware errors, let the client handle auth
    return NextResponse.next()
  }
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
}
