import type { FromExtensionPage, MenuList } from "@/lib/messages"

// The list under a sign-in field. Shown in the page as a frame of the extension, so the page
// cannot read it. Only titles and usernames are here; a password goes straight from the
// background to the field, after a click.

const token = location.hash.slice(1)
const app = document.getElementById("app")!
const send = <T>(m: FromExtensionPage) => browser.runtime.sendMessage(m) as Promise<T>

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]) => {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)
  return node
}

const header = (text: string) =>
  el("header", { className: "head" }, el("span", { className: "brand" }, mark(), "RJ Passwords"), el("span", { className: "muted small" }, text))

function mark() {
  const ns = "http://www.w3.org/2000/svg"
  const svg = document.createElementNS(ns, "svg")
  svg.setAttribute("viewBox", "0 0 24 24")
  svg.setAttribute("class", "mark")
  svg.setAttribute("aria-hidden", "true")
  for (const [cx, cy] of [[6.5, 6.5], [17.5, 6.5], [6.5, 17.5]]) {
    const c = document.createElementNS(ns, "circle")
    c.setAttribute("cx", String(cx))
    c.setAttribute("cy", String(cy))
    c.setAttribute("r", "4.5")
    svg.append(c)
  }
  const r = document.createElementNS(ns, "rect")
  for (const [k, v] of Object.entries({ x: "13", y: "13", width: "9", height: "9", rx: "1.5" })) r.setAttribute(k, v)
  svg.append(r)
  return svg
}

function message(title: string, body: string, action?: { label: string; run: () => void }) {
  app.replaceChildren(
    header(""),
    el("div", { className: "pad" }, el("p", { className: "strong" }, title), el("p", { className: "muted" }, body)),
  )
  if (action) {
    const b = el("button", { className: "primary", type: "button" }, action.label)
    b.addEventListener("click", action.run)
    app.querySelector(".pad")!.append(b)
  }
}

async function render() {
  const res = await send<MenuList>({ type: "menu-list", token }).catch(() => ({ state: "not-here" }) as MenuList)
  const unlockHint = "Click the RJ Passwords icon in the browser toolbar."

  if (res.state === "not-here") return message("Not available here", "RJ Passwords fills only secure (https) pages, in the site's own frames.")
  if (res.state === "signed-out")
    return message("Sign in first", unlockHint, { label: "Open RJ Passwords", run: () => openPopup(unlockHint) })
  if (res.state === "locked")
    return message("Your vault is locked", `Unlock it to fill this page. ${unlockHint}`, { label: "Unlock", run: () => openPopup(unlockHint) })

  if (res.state !== "ok") return
  if (res.items.length === 0 && res.passkeys.length === 0)
    return message(`No logins for ${res.host}`, "Add one in RJ Passwords with this web address, or sign in here and choose Save.")

  const list = el("ul", { className: "list" })
  for (const key of res.passkeys) {
    const b = el(
      "button",
      { type: "button", className: "row" },
      el("span", { className: "tile key" }, "🔑"),
      el("span", { className: "row-text" }, el("span", { className: "row-title" }, key.userName), el("span", { className: "row-sub" }, `Passkey · ${key.rpId}`)),
    )
    b.addEventListener("click", async () => {
      b.disabled = true
      const r = await send<{ ok: boolean; locked?: boolean }>({ type: "menu-passkey", token, passkeyId: key.id })
      if (!r?.ok) {
        b.disabled = false
        if (r?.locked) render()
      }
    })
    list.append(el("li", {}, b))
  }
  for (const item of res.items) {
    const b = el(
      "button",
      { type: "button", className: "row" },
      el("span", { className: "tile" }, initials(item.title)),
      el("span", { className: "row-text" }, el("span", { className: "row-title" }, item.title), el("span", { className: "row-sub" }, item.username || "No username")),
    )
    b.addEventListener("click", async () => {
      b.disabled = true
      const r = await send<{ ok: boolean; locked?: boolean }>({ type: "menu-fill", token, loginId: item.id })
      if (!r?.ok) {
        b.disabled = false
        if (r?.locked) render()
      }
    })
    list.append(el("li", {}, b))
  }
  app.replaceChildren(header(res.host), list)
  ;(list.querySelector("button") as HTMLButtonElement | null)?.focus()
}

async function openPopup(hint: string) {
  const r = await send<{ ok: boolean }>({ type: "open-popup" })
  if (!r?.ok) message("Open RJ Passwords", hint)
}

const initials = (title: string) =>
  title
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "•"

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") send({ type: "menu-close", token })
})

render()
