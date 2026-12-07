/** Messages between the extension's parts. The background checks who sent each one. */

// content script → background
export type FromContent =
  | { type: "menu-token" } // the user clicked the field icon: may this frame open the menu?
  | { type: "capture"; username: string | null; password: string } // a sign-in form was sent
  | { type: "capture-username"; username: string } // step 1 of a two-step sign-in (e.g. Google)
  | { type: "pending-save" } // top frame, after loading: is there a login to offer saving?
  | { type: "passkey-create"; requestId: string; payload: CreatePayload } // navigator.credentials.create
  | { type: "passkey-get"; requestId: string; payload: GetPayload } // navigator.credentials.get
  | { type: "passkey-abort"; requestId: string } // the page gave up (AbortSignal)

// extension pages (popup, inline menu, save bar) → background
export type FromExtensionPage =
  | { type: "google-sign-in" }
  | { type: "menu-list"; token: string }
  | { type: "menu-fill"; token: string; loginId: string }
  | { type: "menu-close"; token: string }
  | { type: "open-popup" }
  | { type: "fill-active-tab"; loginId: string }
  | { type: "save-info"; token: string }
  | { type: "save-confirm"; token: string }
  | { type: "save-dismiss"; token: string; never?: boolean }
  | { type: "menu-passkey"; token: string; passkeyId: string } // passkey picked in the field menu
  | { type: "passkey-info"; requestId: string } // the passkey window asks what it is for
  | { type: "passkey-candidates"; requestId: string } // …and which passkeys fit (vault unlocked)
  | { type: "passkey-decide"; requestId: string; action: "create" | "use" | "fallback" | "cancel"; passkeyId?: string }
  | { type: "passkey-ping"; requestId: string } // keeps the background awake while the window is open
  | { type: "passkey-list" } // popup
  | { type: "passkey-remove"; id: string } // popup

// background → content script
export type ToContent =
  | { type: "fill"; username: string | null; password: string; site: string }
  | { type: "close-menu" }
  | { type: "check-save" }
  | { type: "close-save-bar" }
  | { type: "passkey-result"; requestId: string; result: unknown }

export type MenuItem = { id: string; title: string; username: string | null }
export type MenuPasskey = { id: string; userName: string; rpId: string }

export type MenuList =
  | { state: "signed-out" | "locked" | "not-here" }
  | { state: "ok"; host: string; items: MenuItem[]; passkeys: MenuPasskey[] }

export type SaveInfo =
  | { state: "gone" }
  | {
      state: "ok"
      host: string
      username: string | null
      update: boolean
      locked: boolean
      /** email of the RJ Passwords account the login would be saved to; null when signed out */
      account: string | null
    }

// ---------- passkeys ----------

export type CreatePayload = {
  rp: { id: string | null; name: string }
  user: { id: string; name: string; displayName: string }
  challenge: string
  pubKeyCredParams: { type: string; alg: number }[]
  excludeCredentials: { type: string; id: string }[]
  residentKey: string | null
  userVerification: string | null
  credProps: boolean
}

export type GetPayload = {
  rpId: string | null
  challenge: string
  allowCredentials: { type: string; id: string }[]
  userVerification: string | null
  mediation: string | null
}

export type PasskeyInfo =
  | { state: "gone" }
  | { state: "ok"; kind: "create" | "get"; rpId: string; origin: string; rpName: string | null; userName: string | null }

export type PasskeyCandidate = { id: string; userName: string; userDisplayName: string }
export type PasskeySummary = { id: string; rpId: string; userName: string; createdAt: string }
