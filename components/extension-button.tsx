"use client"

import { useEffect, useState } from "react"
import { Puzzle } from "lucide-react"
import { Button } from "@/components/ui/button"

/**
 * "Get the extension": links to the RJ Passwords extension's store page for this browser.
 * Chrome and Edge only install extensions from a store, so this is a link, not a download.
 * Firefox can install a Mozilla-signed add-on straight from your own site, so its URL may be
 * either the addons.mozilla.org page or a hosted .xpi file.
 *
 * Hidden until the store addresses are set (after publishing):
 *   NEXT_PUBLIC_EXTENSION_CHROME_URL   Chrome Web Store page (also used for Edge if no Edge URL)
 *   NEXT_PUBLIC_EXTENSION_EDGE_URL     Microsoft Edge Add-ons page (optional)
 *   NEXT_PUBLIC_EXTENSION_FIREFOX_URL  Firefox add-on page or signed .xpi
 */
const URLS = {
  chrome: process.env.NEXT_PUBLIC_EXTENSION_CHROME_URL || "",
  edge: process.env.NEXT_PUBLIC_EXTENSION_EDGE_URL || process.env.NEXT_PUBLIC_EXTENSION_CHROME_URL || "",
  firefox: process.env.NEXT_PUBLIC_EXTENSION_FIREFOX_URL || "",
}

type Target = { url: string; browser: string }

function pick(): Target | null {
  const ua = navigator.userAgent
  if (/Firefox\//.test(ua)) return URLS.firefox ? { url: URLS.firefox, browser: "Firefox" } : null
  if (/Edg\//.test(ua)) return URLS.edge ? { url: URLS.edge, browser: "Edge" } : null
  if (/Chrome\//.test(ua)) return URLS.chrome ? { url: URLS.chrome, browser: "Chrome" } : null
  return null // Safari and others: no extension yet
}

export function ExtensionButton({ className }: { className?: string }) {
  const [target, setTarget] = useState<Target | null>(null)
  useEffect(() => setTarget(pick()), [])
  if (!target) return null
  return (
    <Button variant="outline" asChild className={className}>
      <a href={target.url} target="_blank" rel="noopener noreferrer" title={`Get RJ Passwords for ${target.browser}`}>
        <Puzzle />
        <span className="hidden sm:inline">Get the extension</span>
        <span className="sm:hidden">Extension</span>
      </a>
    </Button>
  )
}
