/**
 * Runs in the PAGE's own JavaScript world (not the extension's), before the page's scripts, so it
 * can answer navigator.credentials.create/get for passkeys, the way Bitwarden does.
 *
 * It holds nothing secret and decides nothing: it turns the page's request into plain data, hands
 * it to the extension through the relay content script, and turns the answer back into the
 * objects the page expects. Anything it cannot handle goes to the browser's own passkey support.
 */
export default defineContentScript({
  matches: ["<all_urls>"],
  world: "MAIN",
  runAt: "document_start",
  allFrames: false,
  main() {
    const creds = navigator.credentials
    const PKC = window.PublicKeyCredential
    if (!creds || !PKC || !window.isSecureContext) return

    const log = (...a: unknown[]) => console.info("%c[RJ Passwords]", "color:#1c4fd8;font-weight:600", ...a)
    const nativeCreate = creds.create.bind(creds)
    const nativeGet = creds.get.bind(creds)
    const TAG = "__rjPasskeys"

    // ---- encoding, in the page's realm so the page gets its own ArrayBuffers ----
    const toBytes = (v: BufferSource): Uint8Array =>
      v instanceof ArrayBuffer ? new Uint8Array(v) : new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
    const b64u = (v: BufferSource) => {
      let s = ""
      for (const b of toBytes(v)) s += String.fromCharCode(b)
      return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
    }
    const buf = (s: string) => {
      const b64 = s.replace(/-/g, "+").replace(/_/g, "/")
      return Uint8Array.from(atob(b64 + "===".slice((b64.length + 3) % 4)), (c) => c.charCodeAt(0)).buffer
    }

    // ---- talking to the relay ----
    let seq = 0
    const waiting = new Map<string, (r: unknown) => void>()
    window.addEventListener("message", (e) => {
      if (e.source !== window || e.data?.[TAG] !== "response") return
      const done = waiting.get(e.data.id)
      if (done) {
        waiting.delete(e.data.id)
        done(e.data.result)
      }
    })

    function ask(kind: "create" | "get", payload: unknown, signal?: AbortSignal | null): Promise<any> {
      const id = `${Date.now().toString(36)}-${++seq}-${Math.random().toString(36).slice(2)}`
      return new Promise((resolve, reject) => {
        if (signal?.aborted) return reject(signal.reason ?? new DOMException("The operation was aborted.", "AbortError"))
        waiting.set(id, resolve)
        signal?.addEventListener("abort", () => {
          if (!waiting.delete(id)) return
          window.postMessage({ [TAG]: "abort", id }, location.origin)
          reject(signal.reason ?? new DOMException("The operation was aborted.", "AbortError"))
        })
        window.postMessage({ [TAG]: "request", id, kind, payload }, location.origin)
      })
    }

    const fail = (r: { error: string; message?: string }) => new DOMException(r.message ?? "The operation either timed out or was not allowed.", r.error)

    // An object the page treats as a real PublicKeyCredential: the real prototype, own values.
    function credential(r: any, response: object, kind: "create" | "get") {
      const cred = Object.create(PKC.prototype)
      const define = (o: object, k: string, v: unknown) => Object.defineProperty(o, k, { value: v, enumerable: true, configurable: true })
      define(cred, "id", r.id)
      define(cred, "rawId", buf(r.rawId))
      define(cred, "type", "public-key")
      define(cred, "authenticatorAttachment", "platform")
      define(cred, "response", response)
      const ext = kind === "create" && r.credProps ? { credProps: { rk: true } } : {}
      define(cred, "getClientExtensionResults", () => ext)
      define(cred, "toJSON", () => ({
        id: r.id,
        rawId: r.rawId,
        type: "public-key",
        authenticatorAttachment: "platform",
        clientExtensionResults: ext,
        response:
          kind === "create"
            ? {
                clientDataJSON: r.clientDataJSON,
                attestationObject: r.attestationObject,
                authenticatorData: r.authenticatorData,
                transports: r.transports,
                publicKey: r.publicKey,
                publicKeyAlgorithm: r.publicKeyAlgorithm,
              }
            : { clientDataJSON: r.clientDataJSON, authenticatorData: r.authenticatorData, signature: r.signature, userHandle: r.userHandle },
      }))
      return cred
    }

    function attestationResponse(r: any) {
      const res = Object.create(window.AuthenticatorAttestationResponse.prototype)
      const d = (k: string, v: unknown) => Object.defineProperty(res, k, { value: v, enumerable: true, configurable: true })
      d("clientDataJSON", buf(r.clientDataJSON))
      d("attestationObject", buf(r.attestationObject))
      d("getTransports", () => [...r.transports])
      d("getAuthenticatorData", () => buf(r.authenticatorData))
      d("getPublicKey", () => buf(r.publicKey))
      d("getPublicKeyAlgorithm", () => r.publicKeyAlgorithm)
      return res
    }

    function assertionResponse(r: any) {
      const res = Object.create(window.AuthenticatorAssertionResponse.prototype)
      const d = (k: string, v: unknown) => Object.defineProperty(res, k, { value: v, enumerable: true, configurable: true })
      d("clientDataJSON", buf(r.clientDataJSON))
      d("authenticatorData", buf(r.authenticatorData))
      d("signature", buf(r.signature))
      d("userHandle", r.userHandle ? buf(r.userHandle) : null)
      return res
    }

    // ---- navigator.credentials ----
    creds.create = async function (options?: CredentialCreationOptions) {
      const pk = options?.publicKey
      if (!pk) return nativeCreate(options)
      let payload
      try {
        payload = {
          rp: { id: pk.rp.id ?? null, name: pk.rp.name },
          user: { id: b64u(pk.user.id), name: pk.user.name, displayName: pk.user.displayName },
          challenge: b64u(pk.challenge),
          pubKeyCredParams: pk.pubKeyCredParams.map((p) => ({ type: p.type, alg: p.alg })),
          excludeCredentials: (pk.excludeCredentials ?? []).map((c) => ({ type: c.type, id: b64u(c.id) })),
          residentKey: pk.authenticatorSelection?.residentKey ?? null,
          userVerification: pk.authenticatorSelection?.userVerification ?? null,
          credProps: !!(pk.extensions as { credProps?: boolean } | undefined)?.credProps,
        }
      } catch {
        return nativeCreate(options)
      }
      log("passkey create request for", payload.rp.id ?? location.hostname)
      const r = await ask("create", payload, options?.signal)
      if (!r || r.fallback) {
        log("handing the request to the browser:", r?.reason ?? "no answer from the extension")
        return nativeCreate(options)
      }
      if (r.error) throw fail(r)
      return credential(r, attestationResponse(r), "create")
    }

    creds.get = async function (options?: CredentialRequestOptions) {
      const pk = options?.publicKey
      if (!pk) return nativeGet(options)
      let payload
      try {
        payload = {
          rpId: pk.rpId ?? null,
          challenge: b64u(pk.challenge),
          allowCredentials: (pk.allowCredentials ?? []).map((c) => ({ type: c.type, id: b64u(c.id) })),
          userVerification: pk.userVerification ?? null,
          mediation: options?.mediation ?? null,
        }
      } catch {
        return nativeGet(options)
      }
      if (payload.mediation !== "conditional") log("passkey sign-in request for", payload.rpId ?? location.hostname)
      const r = await ask("get", payload, options?.signal)
      if (!r || r.fallback) {
        log("handing the request to the browser:", r?.reason ?? "no answer from the extension")
        return nativeGet(options)
      }
      if (r.error) throw fail(r)
      return credential(r, assertionResponse(r), "get")
    }

    log("passkeys handled by RJ Passwords on this page")

    // Sites offer "create a passkey" and passkey autofill only when these say yes.
    const yes = async () => true
    try {
      Object.defineProperty(PKC, "isUserVerifyingPlatformAuthenticatorAvailable", { value: yes, configurable: true })
      Object.defineProperty(PKC, "isConditionalMediationAvailable", { value: yes, configurable: true })
    } catch {
      // read-only in this browser: the site may just not offer passkeys
    }
  },
})
