/**
 * Which site does an address belong to? Logins match by site, not by exact address:
 * a login saved for gmail.com is offered on accounts.google.com, but never on gmail.com.evil.io.
 *
 * Without the full Public Suffix List this is an approximation: the last two labels of the host,
 * or three for common country second levels (co.uk, com.au, …), plus groups of domains that
 * share one sign-in (Google, Microsoft, Apple, Amazon).
 */

const TWO_LEVEL_SUFFIXES = new Set([
  "co.uk", "org.uk", "ac.uk", "gov.uk", "me.uk", "ltd.uk", "plc.uk",
  "com.au", "net.au", "org.au", "edu.au", "gov.au",
  "co.nz", "org.nz", "co.jp", "ne.jp", "or.jp", "ac.jp",
  "com.br", "com.mx", "com.ar", "com.co", "com.pe", "com.tr", "com.cn", "com.hk", "com.tw",
  "com.sg", "com.my", "com.ph", "com.vn", "com.pk", "com.ng", "com.eg", "com.sa",
  "co.in", "co.id", "co.il", "co.kr", "co.th", "co.za", "co.ke",
])

// One account, several domains.
const SAME_SIGN_IN = [
  ["google.com", "gmail.com", "youtube.com", "googlemail.com"],
  ["microsoft.com", "live.com", "outlook.com", "office.com", "microsoftonline.com", "hotmail.com", "xbox.com"],
  ["apple.com", "icloud.com"],
  ["amazon.com", "amazon.co.uk", "amazon.de", "amazon.ca", "amazon.com.au", "amazon.co.jp"],
]

/** Host of a saved web address or a page URL. Saved addresses may lack https://. */
export function hostOf(address: string | null | undefined): string | null {
  if (!address) return null
  const raw = address.trim()
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`)
    if (url.protocol !== "http:" && url.protocol !== "https:") return null
    return url.hostname.toLowerCase().replace(/\.$/, "") || null
  } catch {
    return null
  }
}

const isIp = (host: string) => /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":")

export function siteOf(host: string): string {
  const h = host.toLowerCase().replace(/\.$/, "")
  if (isIp(h) || !h.includes(".")) return h // localhost, an IP address
  const parts = h.split(".")
  const lastTwo = parts.slice(-2).join(".")
  if (parts.length >= 3 && TWO_LEVEL_SUFFIXES.has(lastTwo)) return parts.slice(-3).join(".")
  return lastTwo
}

/** True when two hosts belong to the same site (or the same sign-in group). */
export function sameSite(a: string, b: string): boolean {
  const sa = siteOf(a)
  const sb = siteOf(b)
  if (sa === sb) return true
  return SAME_SIGN_IN.some((group) => group.includes(sa) && group.includes(sb))
}

/** Pages where filling makes sense: https everywhere, plain http only on this computer. */
export function fillablePage(url: string | undefined): boolean {
  if (!url) return false
  try {
    const u = new URL(url)
    if (u.protocol === "https:") return true
    return u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1")
  } catch {
    return false
  }
}
