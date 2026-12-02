import { sameSite } from "@/lib/domains"
import type { FromContent, ToContent } from "@/lib/messages"

/**
 * Runs in every page (and frame). It never holds the vault:
 *   - shows a small icon on sign-in fields; a click opens the extension's own menu frame,
 *     which the page cannot read
 *   - fills only when the background sends a login for this frame's site
 *   - notices a sign-in being sent, so the background can offer to save it
 * Everything it draws lives in a closed shadow root.
 */
export default defineContentScript({
  matches: ["<all_urls>"],
  allFrames: true,
  runAt: "document_idle",
  main(ctx) {
    if (location.protocol !== "https:" && location.protocol !== "http:") return
    const ui = new PageUi()

    // ---- the field icon ----
    document.addEventListener(
      "focusin",
      (e) => {
        const el = e.target
        if (el instanceof HTMLInputElement && isLoginField(el) && isVisible(el)) ui.showIcon(el)
      },
      true,
    )
    document.addEventListener(
      "focusout",
      () => {
        // a moment, so a click on the icon still lands
        setTimeout(() => {
          if (!ui.menuOpen && !(document.activeElement instanceof HTMLInputElement && isLoginField(document.activeElement))) ui.hideIcon()
        }, 150)
      },
      true,
    )
    document.addEventListener("keydown", (e) => e.key === "Escape" && ui.closeMenu(), true)
    document.addEventListener("pointerdown", (e) => ui.menuOpen && !ui.contains(e) && ui.closeMenu(), true)
    const reposition = () => ui.reposition()
    window.addEventListener("scroll", reposition, true)
    window.addEventListener("resize", reposition)

    // ---- noticing a sign-in ----
    document.addEventListener("submit", (e) => e.target instanceof HTMLFormElement && captureFrom(e.target), true)
    document.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Enter" && e.target instanceof HTMLInputElement && isLoginField(e.target)) captureFrom(e.target.form ?? document)
      },
      true,
    )
    document.addEventListener(
      "click",
      (e) => {
        const button = (e.target as Element | null)?.closest?.("button, input[type=submit], [role=button]")
        if (button && e.isTrusted && looksLikeSubmit(button)) captureFrom((button as HTMLButtonElement).form ?? document)
      },
      true,
    )

    // ---- messages from the background ----
    browser.runtime.onMessage.addListener((m: ToContent) => {
      if (m?.type === "fill") ui.fill(m)
      else if (m?.type === "close-menu") ui.closeMenu()
      else if (m?.type === "check-save" && window === window.top) ui.checkSave()
      else if (m?.type === "close-save-bar") ui.closeSaveBar()
    })

    if (window === window.top) ui.checkSave()
    ctx.onInvalidated(() => ui.destroy())
  },
})

// ---------- fields ----------

const USERNAME_HINT = /user|e-?mail|login|identifier|account|phone|handle/i
const NOT_USERNAME = /search|query|captcha|otp|one-time|code|coupon|promo|zip|postal/i

function isLoginField(el: HTMLInputElement): boolean {
  if (el.disabled || el.readOnly) return false
  const type = (el.type || "text").toLowerCase()
  const ac = (el.autocomplete || "").toLowerCase()
  if (ac.includes("one-time-code")) return false
  if (type === "password") return true
  if (!["text", "email", "tel"].includes(type)) return false
  if (ac.includes("username") || ac.includes("email")) return true
  const hints = [el.name, el.id, el.getAttribute("aria-label"), el.placeholder].filter(Boolean).join(" ")
  return USERNAME_HINT.test(hints) && !NOT_USERNAME.test(hints)
}

function isVisible(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect()
  if (r.width < 30 || r.height < 12) return false
  const s = getComputedStyle(el)
  return s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.05
}

const inputsIn = (root: ParentNode) => [...root.querySelectorAll("input")].filter((i) => isVisible(i))

function passwordFields(root: ParentNode) {
  return inputsIn(root).filter((i) => i.type === "password" && !i.disabled && !i.readOnly)
}

/** The username field that belongs to a password field: the last one before it. */
function usernameFor(pw: HTMLInputElement | null, root: ParentNode): HTMLInputElement | null {
  const candidates = inputsIn(root).filter((i) => i.type !== "password" && isLoginField(i))
  if (!pw) return candidates[0] ?? null
  const before = candidates.filter((c) => c.compareDocumentPosition(pw) & Node.DOCUMENT_POSITION_FOLLOWING)
  return before.at(-1) ?? null
}

function setValue(el: HTMLInputElement, value: string) {
  el.focus()
  // the native setter, so frameworks that watch the value (React, Vue) see the change
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value)
  el.dispatchEvent(new Event("input", { bubbles: true }))
  el.dispatchEvent(new Event("change", { bubbles: true }))
}

const SUBMIT_WORDS = /log ?in|sign ?in|next|continue|submit|enter|weiter|suivant|siguiente|entrar|ログイン/i
function looksLikeSubmit(el: Element): boolean {
  if (el instanceof HTMLInputElement) return el.type === "submit"
  if (el instanceof HTMLButtonElement && el.type === "submit" && el.form) return true
  return SUBMIT_WORDS.test((el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 40))
}

let lastCapture = ""
function captureFrom(root: ParentNode) {
  try {
    const pws = passwordFields(root).filter((p) => p.value)
    if (pws.length === 0) {
      // step 1 of a two-step sign-in: remember the username for the password step
      const user = usernameFor(null, root)
      if (user?.value) send({ type: "capture-username", username: user.value })
      return
    }
    // one password, or "new + confirm" (same value), or "old → new" (take the last)
    const values = [...new Set(pws.map((p) => p.value))]
    const password = values.length === 1 ? values[0]! : pws.at(-1)!.value
    const username = usernameFor(pws[0]!, root)?.value ?? null
    const key = `${username}\u0000${password}`
    if (key === lastCapture) return // the click and the submit of one sign-in
    lastCapture = key
    send({ type: "capture", username, password })
  } catch {
    // never break the page's own sign-in
  }
}

const send = <T = unknown>(m: FromContent) => browser.runtime.sendMessage(m) as Promise<T>

// ---------- what the extension draws in the page ----------

class PageUi {
  private host = document.createElement("rj-passwords-ui")
  private root = this.host.attachShadow({ mode: "closed" })
  private icon: HTMLButtonElement
  private menu: HTMLIFrameElement | null = null
  private bar: HTMLIFrameElement | null = null
  private field: HTMLInputElement | null = null
  menuOpen = false

  constructor() {
    this.host.style.cssText = "all: initial; position: fixed; inset: 0 auto auto 0; z-index: 2147483647; width: 0; height: 0;"
    const style = document.createElement("style")
    style.textContent = `
      .icon { position: fixed; width: 22px; height: 22px; padding: 3px; border: 0; border-radius: 6px; cursor: pointer;
              background: #fff; box-shadow: 0 0 0 1px rgb(0 0 0 / .08), 0 1px 3px rgb(0 0 0 / .15); display: none; }
      .icon:hover { background: #eaf0fd; }
      .icon svg { width: 16px; height: 16px; fill: #1c4fd8; display: block; }
      iframe { position: fixed; border: 0; border-radius: 12px; background: transparent; color-scheme: normal;
               box-shadow: 0 0 0 1px rgb(0 0 0 / .08), 0 16px 40px -12px rgb(0 0 0 / .35); }
    `
    this.icon = document.createElement("button")
    this.icon.className = "icon"
    this.icon.type = "button"
    this.icon.title = "RJ Passwords"
    this.icon.setAttribute("aria-label", "Fill from RJ Passwords")
    this.icon.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6.5" cy="6.5" r="4.5"/><circle cx="17.5" cy="6.5" r="4.5"/><circle cx="6.5" cy="17.5" r="4.5"/><rect x="13" y="13" width="9" height="9" rx="1.5"/></svg>'
    // keep the focus in the field
    this.icon.addEventListener("pointerdown", (e) => e.preventDefault())
    this.icon.addEventListener("click", (e) => {
      if (e.isTrusted) this.openMenu()
    })
    this.root.append(style, this.icon)
    document.documentElement.append(this.host)
  }

  contains(e: Event) {
    return e.composedPath().includes(this.host)
  }

  showIcon(field: HTMLInputElement) {
    if (this.field !== field) this.closeMenu()
    this.field = field
    this.icon.style.display = "block"
    this.reposition()
  }

  hideIcon() {
    this.icon.style.display = "none"
    this.field = null
  }

  reposition() {
    const f = this.field
    if (!f || !f.isConnected) return
    const r = f.getBoundingClientRect()
    this.icon.style.left = `${Math.round(r.right - 22 - 6)}px`
    this.icon.style.top = `${Math.round(r.top + (r.height - 22) / 2)}px`
    if (this.menu) {
      const width = Math.min(Math.max(r.width, 280), window.innerWidth - 16)
      this.menu.style.width = `${width}px`
      this.menu.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - width - 8))}px`
      const below = r.bottom + 6
      this.menu.style.top = `${below + 240 > window.innerHeight ? Math.max(8, r.top - 246) : below}px`
    }
  }

  async openMenu() {
    if (this.menuOpen) return this.closeMenu()
    const res = await send<{ token?: string }>({ type: "menu-token" }).catch(() => null)
    if (!res?.token || !this.field) return
    this.menu = document.createElement("iframe")
    this.menu.src = `${browser.runtime.getURL("/inline-menu.html")}#${res.token}`
    this.menu.title = "RJ Passwords"
    this.menu.style.height = "240px"
    this.root.append(this.menu)
    this.menuOpen = true
    this.reposition()
  }

  closeMenu() {
    this.menu?.remove()
    this.menu = null
    this.menuOpen = false
  }

  fill(m: Extract<ToContent, { type: "fill" }>) {
    // the background chose the login by this frame's site; check again in case the page moved on
    if (!sameSite(location.hostname, m.site)) return
    const target = this.field && this.field.isConnected ? this.field : null
    const root: ParentNode = target?.form ?? document
    const pw = target?.type === "password" ? target : passwordFields(root)[0] ?? null
    const user = target && target.type !== "password" ? target : usernameFor(pw, root)
    if (user && m.username) setValue(user, m.username)
    if (pw) setValue(pw, m.password)
    ;(pw ?? user)?.focus()
    this.closeMenu()
  }

  async checkSave() {
    if (this.bar) return
    const res = await send<{ token?: string | null }>({ type: "pending-save" }).catch(() => null)
    if (!res?.token) return
    this.bar = document.createElement("iframe")
    this.bar.src = `${browser.runtime.getURL("/save-bar.html")}#${res.token}`
    this.bar.title = "RJ Passwords: save this login?"
    this.bar.style.cssText = "top: 16px; right: 16px; width: 360px; max-width: calc(100vw - 32px); height: 172px;"
    this.root.append(this.bar)
  }

  closeSaveBar() {
    this.bar?.remove()
    this.bar = null
  }

  destroy() {
    this.host.remove()
  }
}
