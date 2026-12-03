import type { ToContent } from "@/lib/messages"

/**
 * Passes passkey requests between the page-world script (webauthn.content.ts) and the background.
 * Top frame only. It accepts messages only from its own window, and the background takes the
 * site's origin from the browser (sender.url), never from the message.
 *
 * Requests that need a decision come back as "pending"; the answer arrives later as a
 * "passkey-result" message, so nothing has to wait inside the background meanwhile.
 */
export default defineContentScript({
  matches: ["<all_urls>"],
  runAt: "document_start",
  allFrames: false,
  main() {
    const TAG = "__rjPasskeys"
    const reply = (id: string, result: unknown) => window.postMessage({ [TAG]: "response", id, result }, location.origin)
    const pending = new Set<string>()

    window.addEventListener("message", async (e) => {
      if (e.source !== window || e.origin !== location.origin) return
      const m = e.data
      if (!m || typeof m !== "object" || typeof m.id !== "string") return

      if (m[TAG] === "abort") {
        pending.delete(m.id)
        browser.runtime.sendMessage({ type: "passkey-abort", requestId: m.id }).catch(() => {})
        return
      }
      if (m[TAG] !== "request" || (m.kind !== "create" && m.kind !== "get")) return

      let r: any
      try {
        r = await browser.runtime.sendMessage({ type: m.kind === "create" ? "passkey-create" : "passkey-get", requestId: m.id, payload: m.payload })
      } catch (e) {
        // the extension was reloaded since this tab opened, or is unavailable: let the browser handle it
        r = { fallback: true, reason: `extension not reachable (${e instanceof Error ? e.message : "error"}). Reload this page.` }
      }
      if (r?.pending) pending.add(m.id)
      else reply(m.id, r ?? { fallback: true, reason: "the extension sent no answer" })
    })

    browser.runtime.onMessage.addListener((m: ToContent) => {
      if (m?.type === "passkey-result" && pending.delete(m.requestId)) reply(m.requestId, m.result)
    })
  },
})
