import type { ReactNode } from "react"
import Link from "next/link"
import { BrandLogo } from "@/components/brand"

/** The frame shared by the privacy policy and the terms: the header of the sign-in screens, one reading column. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b">
        <div className="mx-auto flex h-[72px] w-full max-w-[1280px] items-center px-6 lg:px-10">
          <BrandLogo />
        </div>
      </header>
      <main className="flex flex-1 justify-center px-6 pb-24 pt-16">
        <article className="w-full max-w-[680px]">
          <h1 className="text-[32px] font-medium leading-tight tracking-[-0.03em]">{title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">Last updated {updated}</p>
          <div className="mt-10 space-y-10 text-[15px] leading-relaxed text-foreground/90">{children}</div>
        </article>
      </main>
      <footer className="border-t">
        <div className="mx-auto flex w-full max-w-[1280px] flex-wrap items-center gap-x-6 gap-y-2 px-6 py-6 text-sm text-muted-foreground lg:px-10">
          <span>&copy; 2026 RJ Passwords</span>
          <Link href="/privacy" className="hover:text-foreground">Privacy</Link>
          <Link href="/terms" className="hover:text-foreground">Terms</Link>
        </div>
      </footer>
    </div>
  )
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-medium tracking-[-0.02em] text-foreground">{title}</h2>
      {children}
    </section>
  )
}

export function LegalList({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-2 pl-5 marker:text-muted-foreground">{children}</ul>
}

export const ISSUES_URL = "https://github.com/ralphjenrey/rj-password-manager/issues"
export const SECURITY_URL = "https://github.com/ralphjenrey/rj-password-manager/security/advisories/new"
