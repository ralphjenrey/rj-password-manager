import type { FromExtensionPage, SaveInfo } from "@/lib/messages"

// "Save this login?" after a sign-in. A frame of the extension: the page cannot read or press it.

const token = location.hash.slice(1)
const app = document.getElementById("app")!
const send = <T>(m: FromExtensionPage) => browser.runtime.sendMessage(m) as Promise<T>

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]) => {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)
  return node
}

function button(label: string, className: string, run: () => void) {
  const b = el("button", { type: "button", className }, label)
  b.addEventListener("click", run)
  return b
}

async function render(note = "") {
  const info = await send<SaveInfo>({ type: "save-info", token }).catch(() => ({ state: "gone" }) as SaveInfo)
  if (info.state === "gone") return send({ type: "save-dismiss", token })

  const title = info.update ? `Update the password for ${info.host}?` : `Save this login for ${info.host}?`
  const who = info.username ? `Username: ${info.username}` : "No username was found on the page."
  const into = info.account ? `Saves to the RJ Passwords vault of ${info.account}` : "Not signed in to RJ Passwords"
  const status =
    note ||
    (!info.account
      ? "Sign in from the RJ Passwords icon in the toolbar, then press Save."
      : info.locked
        ? "Your vault is locked. Unlock it from the RJ Passwords icon in the toolbar, then press Save."
        : "")

  app.replaceChildren(
    el(
      "div",
      { className: "pad" },
      el("p", { className: "strong" }, title),
      el("p", { className: "muted small wrap tight" }, who),
      el("p", { className: "muted small wrap" }, into),
      status ? el("p", { className: "note small", role: "status" }, status) : "",
      el(
        "div",
        { className: "actions" },
        button(info.update ? "Update" : "Save", "primary", save),
        button("Not now", "secondary", () => send({ type: "save-dismiss", token })),
        button("Never for this site", "link small", () => send({ type: "save-dismiss", token, never: true })),
      ),
    ),
  )
}

async function save() {
  const r = await send<{ ok: boolean; reason?: string }>({ type: "save-confirm", token })
  if (r?.ok || r?.reason === "gone") return // the background closes the bar
  if (r?.reason === "locked") return render("Still locked. Unlock RJ Passwords from the toolbar icon, then press Save again.")
  render("Could not save. Try again.")
}

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") send({ type: "save-dismiss", token })
})

render()
