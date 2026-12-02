import type { FromExtensionPage, PasskeyCandidate, PasskeyInfo } from "@/lib/messages"
import { getVaultState, loadUnlockedKey, unlock, verifyPin, type VaultState } from "@/lib/vault"
import { E2E, E2E_USER } from "@/lib/e2e"

// The window a site's passkey request opens. Nothing happens without a click here.

const requestId = location.hash.slice(1)
const app = document.getElementById("app")!
const send = <T>(m: FromExtensionPage) => browser.runtime.sendMessage(m) as Promise<T>

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]) => {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)
  return node
}
const button = (label: string, className: string, run: () => void) => {
  const b = el("button", { type: "button", className }, label)
  b.addEventListener("click", run)
  return b
}

function mark() {
  const ns = "http://www.w3.org/2000/svg"
  const svg = document.createElementNS(ns, "svg")
  svg.setAttribute("viewBox", "0 0 24 24")
  svg.setAttribute("class", "mark")
  svg.innerHTML = '<circle cx="6.5" cy="6.5" r="4.5"/><circle cx="17.5" cy="6.5" r="4.5"/><circle cx="6.5" cy="17.5" r="4.5"/><rect x="13" y="13" width="9" height="9" rx="1.5"/>'
  return svg
}

function textInput(type: string, autocomplete: string): HTMLInputElement {
  const input = document.createElement("input")
  input.type = type
  input.required = true
  input.setAttribute("autocomplete", autocomplete)
  return input
}

let info: Extract<PasskeyInfo, { state: "ok" }>

function screen(title: string, ...body: (Node | string)[]) {
  app.replaceChildren(
    el("div", { className: "top" }, mark(), "RJ Passwords"),
    el("h1", {}, title),
    el("p", { className: "site", title: info.origin }, info.rpId),
    ...body,
  )
}

const otherWay = () => button("Use another option", "secondary", () => decide("fallback"))
const cancel = () => button("Cancel", "link small", () => decide("cancel"))
const errorLine = (text: string) => (text ? el("p", { className: "error", role: "alert" }, text) : "")

async function decide(action: "create" | "use" | "fallback" | "cancel", passkeyId?: string) {
  const r = await send<{ ok: boolean; reason?: string }>({ type: "passkey-decide", requestId, action, passkeyId })
  if (r?.ok || r?.reason === "gone") return window.close()
  if (r?.reason === "locked") return render("Your vault locked. Unlock it again.")
  render("That did not work. Try again.")
}

async function state(): Promise<VaultState> {
  if (E2E) {
    const key = await loadUnlockedKey(E2E_USER)
    return key ? { step: "unlocked", userId: E2E_USER, email: "e2e", key } : { step: "signed-out" }
  }
  return getVaultState()
}

async function render(error = "") {
  const r = await send<PasskeyInfo>({ type: "passkey-info", requestId }).catch(() => ({ state: "gone" }) as PasskeyInfo)
  if (r.state === "gone") return window.close()
  info = r
  const verb = info.kind === "create" ? "save a passkey" : "sign in with a passkey"

  const s = await state()
  if (s.step === "signed-out")
    return screen(`Sign in to ${verb}`, errorLine(error), el("p", { className: "muted" }, "Sign in to RJ Passwords from its icon in the browser toolbar, then try again on the site."), el("div", { className: "stack" }, otherWay(), cancel()))
  if (s.step === "no-vault" || s.step === "migrate")
    return screen("Finish setting up first", el("p", { className: "muted" }, "Create your master password in the RJ Passwords web app, then try again."), el("div", { className: "stack" }, otherWay(), cancel()))
  if (s.step === "error") return screen("Something went wrong", el("p", { className: "muted" }, s.message), el("div", { className: "stack" }, otherWay(), cancel()))

  if (s.step === "pin") {
    const input = textInput("text", "one-time-code")
    input.className = "pin"
    input.inputMode = "numeric"
    input.maxLength = 6
    input.addEventListener("input", () => (input.value = input.value.replace(/\D/g, "")))
    const form = el("form", {}, el("label", {}, "6-digit PIN", input), el("button", { type: "submit", className: "primary" }, "Continue"))
    form.addEventListener("submit", async (e) => {
      e.preventDefault()
      const res = await verifyPin(input.value)
      if (res.status === "ok") return render()
      render(res.status === "wrong" ? `That PIN does not match. ${res.attempts_left} left.` : res.status === "locked" ? "Too many wrong PINs. Try again later." : "Could not check the PIN.")
    })
    screen(`Enter your PIN to ${verb}`, errorLine(error), form, el("div", { className: "stack" }, otherWay(), cancel()))
    input.focus()
    return
  }

  if (s.step === "locked") {
    const input = textInput("password", "current-password")
    const submit = el("button", { type: "submit", className: "primary" }, "Unlock")
    const form = el("form", {}, el("label", {}, "Master password", input), submit)
    form.addEventListener("submit", async (e) => {
      e.preventDefault()
      submit.disabled = true
      submit.textContent = "Unlocking…"
      const ok = await unlock(s.userId, s.stored, input.value)
      input.value = ""
      render(ok ? "" : "That master password is wrong.")
    })
    screen(`Unlock to ${verb}`, errorLine(error), form, el("div", { className: "stack" }, otherWay(), cancel()))
    input.focus()
    return
  }

  // unlocked
  if (info.kind === "create") {
    const save = button("Save passkey", "primary", async () => {
      save.disabled = true
      save.textContent = "Saving…"
      await decide("create")
    })
    screen(
      "Save a passkey in RJ Passwords?",
      errorLine(error),
      el("div", { className: "account" }, el("span", { className: "row-title" }, info.userName || "This account"), el("span", { className: "row-sub" }, info.rpName || info.rpId)),
      el("div", { className: "stack" }, save, otherWay(), cancel()),
      el("p", { className: "fine" }, "The passkey is encrypted with your vault key and kept in your vault. The site only receives its public half."),
    )
    save.focus()
    return
  }

  const candidates = await send<PasskeyCandidate[] | { locked: true }>({ type: "passkey-candidates", requestId })
  if (!Array.isArray(candidates)) return render("Your vault locked. Unlock it again.")
  if (candidates.length === 0)
    return screen("No passkey for this site", el("p", { className: "muted" }, "RJ Passwords has no passkey for this account here."), el("div", { className: "stack" }, otherWay(), cancel()))
  const list = el("ul", { className: "choices" })
  for (const c of candidates) {
    const b = el(
      "button",
      { type: "button", className: "row" },
      el("span", { className: "tile key" }, "🔑"),
      el("span", { className: "row-text" }, el("span", { className: "row-title" }, c.userName), el("span", { className: "row-sub" }, c.userDisplayName)),
    )
    b.addEventListener("click", async () => {
      b.disabled = true
      await decide("use", c.id)
    })
    list.append(el("li", {}, b))
  }
  screen("Sign in with a passkey", errorLine(error), list, el("div", { className: "stack" }, otherWay(), cancel()))
  ;(list.querySelector("button") as HTMLButtonElement | null)?.focus()
}

// keep the background awake while this window is open (each message resets its idle timer)
setInterval(() => send({ type: "passkey-ping", requestId }).catch(() => {}), 20_000)
document.addEventListener("keydown", (e) => e.key === "Escape" && decide("cancel"))
render()
