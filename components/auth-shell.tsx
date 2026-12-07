import type { ReactNode } from "react"
import { BrandLogo } from "@/components/brand"
import { SignOutButton } from "@/components/sign-out-button"

/**
 * The frame every sign-in screen shares: the logo on the page's left line, then one
 * column of 400px with a left-aligned heading, a line under it and the form.
 */
export function AuthShell({
  title,
  description,
  step,
  signedIn,
  children,
}: {
  title: string
  description?: ReactNode
  step?: string
  /** a signed-in screen (PIN, master password): shows the account and Sign out */
  signedIn?: boolean
  children: ReactNode
}) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b">
        <div className="mx-auto flex h-[72px] w-full max-w-[1280px] items-center justify-between gap-4 px-6 lg:px-10">
          <BrandLogo />
          {signedIn && <SignOutButton />}
        </div>
      </header>
      <main className="flex flex-1 items-start justify-center px-6 pb-16 pt-[12vh]">
        <div className="w-full max-w-[400px]">
          {step && <p className="mb-3 text-[13px] font-medium text-muted-foreground">{step}</p>}
          <h1 className="text-[32px] font-medium leading-tight tracking-[-0.03em]">{title}</h1>
          {description && <p className="mt-2 text-base leading-relaxed text-muted-foreground">{description}</p>}
          <div className="mt-8">{children}</div>
        </div>
      </main>
    </div>
  )
}
