import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { PIN_COOKIE, readPinSession } from "@/lib/pin-session"

export async function middleware(req: NextRequest) {
  // The landing page is a static file in public/ (built with taste-skill); serve it at the root.
  // Signed-in visitors are sent on to /dashboard by a script in the page itself, since the
  // Supabase session lives in localStorage and is not visible here.
  if (req.nextUrl.pathname === "/") {
    return NextResponse.rewrite(new URL("/home.html", req.url))
  }

  // The vault and the unlock page need the PIN cookie. The database checks the PIN again before
  // it hands out the wrapped vault key, and the master password is needed to decrypt anything.
  if (req.nextUrl.pathname.startsWith("/dashboard") || req.nextUrl.pathname === "/auth/unlock") {
    const userId = await readPinSession(req.cookies.get(PIN_COOKIE)?.value).catch(() => null)
    if (!userId) {
      return NextResponse.redirect(new URL("/auth/pin-verify", req.url))
    }
  }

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
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|favicon.svg|home.html|share.jpg|assets/).*)"],
}
