import type React from "react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { APP_URL, supabase } from "@/lib/supabase"
import { fillablePage, hostOf, sameSite } from "@/lib/domains"
import type { PasskeySummary } from "@/lib/messages"
import {
  type Login,
  type VaultState,
  getVaultState,
  loadLogins,
  lockVault,
  touchActivity,
  unlock,
  verifyPin,
} from "@/lib/vault"

const openTab = (url: string) => browser.tabs.create({ url })

export function App() {
  const [state, setState] = useState<VaultState | null>(null)

  const refresh = useCallback(async () => setState(await getVaultState()), [])
  useEffect(() => {
    refresh()
  }, [refresh])

  // any key press or click in the popup counts as activity for the 15-minute auto-lock
  useEffect(() => {
    const onActivity = () => touchActivity()
    window.addEventListener("keydown", onActivity)
    window.addEventListener("pointerdown", onActivity)
    return () => {
      window.removeEventListener("keydown", onActivity)
      window.removeEventListener("pointerdown", onActivity)
    }
  }, [])

  const signOut = async () => {
    await lockVault()
    // local only: the web app stays signed in
    await supabase.auth.signOut({ scope: "local" })
    refresh()
  }

  if (!state) return <Shell><p className="muted center">Loading…</p></Shell>

  switch (state.step) {
    case "signed-out":
      return <SignIn onDone={refresh} />
    case "pin":
      return <Pin email={state.email} onDone={refresh} onSignOut={signOut} />
    case "no-vault":
      return (
        <Notice
          title="Finish setting up"
          body="Create your master password in the web app first. The extension unlocks with it."
          action="Open RJ Passwords"
          onAction={() => openTab(`${APP_URL}/auth/unlock`)}
          onSignOut={signOut}
        />
      )
    case "migrate":
      return (
        <Notice
          title="One more step in the web app"
          body="Some logins were saved before your master password. Unlock once in the web app to secure them, then come back."
          action="Open RJ Passwords"
          onAction={() => openTab(`${APP_URL}/auth/unlock`)}
          onSignOut={signOut}
        />
      )
    case "locked":
      return <Unlock state={state} onDone={refresh} onSignOut={signOut} />
    case "unlocked":
      return (
        <Vault
          userId={state.userId}
          vaultKey={state.key}
          onLock={async () => {
            await lockVault()
            refresh()
          }}
          onSignOut={signOut}
        />
      )
    case "error":
      return <Notice title="Something went wrong" body={state.message} action="Try again" onAction={refresh} />
  }
}

// ---------- frame ----------

function Mark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="mark">
      <circle cx="6.5" cy="6.5" r="4.5" />
      <circle cx="17.5" cy="6.5" r="4.5" />
      <circle cx="6.5" cy="17.5" r="4.5" />
      <rect x="13" y="13" width="9" height="9" rx="1.5" />
    </svg>
  )
}

function Shell({ children, actions }: { children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="shell">
      <header className="bar">
        <span className="brand">
          <Mark />
          RJ Passwords
        </span>
        <span className="bar-actions">{actions}</span>
      </header>
      <main className="body">{children}</main>
    </div>
  )
}

function ErrorLine({ text }: { text: string }) {
  return text ? (
    <p className="error" role="alert">
      {text}
    </p>
  ) : null
}

function SignOutLink({ onSignOut }: { onSignOut?: () => void }) {
  return onSignOut ? (
    <button type="button" className="link small" onClick={onSignOut}>
      Sign out
    </button>
  ) : null
}

function Notice(props: { title: string; body: string; action: string; onAction: () => void; onSignOut?: () => void }) {
  return (
    <Shell actions={<SignOutLink onSignOut={props.onSignOut} />}>
      <h1>{props.title}</h1>
      <p className="muted">{props.body}</p>
      <button type="button" className="primary" onClick={props.onAction}>
        {props.action}
      </button>
    </Shell>
  )
}

// ---------- sign-in ----------

function SignIn({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError("")
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setBusy(false)
    if (error) return setError(error.message)
    onDone()
  }

  const google = async () => {
    setError("")
    setBusy(true)
    // runs in the background: the Google window usually closes this popup
    const res = (await browser.runtime.sendMessage({ type: "google-sign-in" })) as { ok: boolean; error?: string } | undefined
    setBusy(false)
    if (res?.ok) onDone()
    else if (res?.error && res.error !== "cancelled") setError("Google sign-in did not finish. Try again.")
  }

  return (
    <Shell>
      <h1>Sign in to your vault</h1>
      <p className="muted">Your PIN and master password come next.</p>
      <ErrorLine text={error} />
      <form onSubmit={submit} className="stack">
        <label>
          Email
          <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        </label>
        <label>
          Password
          <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        <button type="submit" className="primary" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
      <div className="or">or</div>
      <button type="button" className="secondary" onClick={google} disabled={busy}>
        Sign in with Google
      </button>
      <p className="muted small">
        No account yet?{" "}
        <button type="button" className="link" onClick={() => openTab(`${APP_URL}/auth/signup`)}>
          Start your vault
        </button>
      </p>
    </Shell>
  )
}

// ---------- PIN ----------

function Pin({ email, onDone, onSignOut }: { email: string; onDone: () => void; onSignOut: () => void }) {
  const [pin, setPin] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError("")
    const r = await verifyPin(pin)
    setBusy(false)
    setPin("")
    if (r.status === "ok") return onDone()
    if (r.status === "wrong") setError(`That PIN does not match. ${r.attempts_left} ${r.attempts_left === 1 ? "try" : "tries"} left.`)
    else if (r.status === "locked") {
      const min = Math.max(1, Math.ceil((new Date(r.locked_until).getTime() - Date.now()) / 60000))
      setError(`Too many wrong PINs. Locked for ${min} more ${min === 1 ? "minute" : "minutes"}.`)
    } else if (r.status === "no_pin") openTab(`${APP_URL}/auth/pin-setup`)
    else setError("Could not check the PIN. Try again.")
  }

  return (
    <Shell actions={<SignOutLink onSignOut={onSignOut} />}>
      <h1>Enter your PIN</h1>
      <p className="muted">Signed in as {email}.</p>
      <ErrorLine text={error} />
      <form onSubmit={submit} className="stack">
        <label>
          6-digit PIN
          <input
            className="pin"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
            autoFocus
            required
          />
        </label>
        <button type="submit" className="primary" disabled={busy || pin.length !== 6}>
          {busy ? "Checking…" : "Continue"}
        </button>
      </form>
    </Shell>
  )
}

// ---------- master password ----------

function Unlock({ state, onDone, onSignOut }: { state: Extract<VaultState, { step: "locked" }>; onDone: () => void; onSignOut: () => void }) {
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError("")
    const ok = await unlock(state.userId, state.stored, password)
    setBusy(false)
    setPassword("")
    if (ok) onDone()
    else setError("That master password is wrong.")
  }

  return (
    <Shell actions={<SignOutLink onSignOut={onSignOut} />}>
      <h1>Unlock your vault</h1>
      <p className="muted">Type your master password. It never leaves this browser.</p>
      <ErrorLine text={error} />
      <form onSubmit={submit} className="stack">
        <label>
          Master password
          <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus required />
        </label>
        <button type="submit" className="primary" disabled={busy || !password}>
          {busy ? "Unlocking…" : "Unlock"}
        </button>
      </form>
      <p className="muted small">
        Forgot it?{" "}
        <button type="button" className="link" onClick={() => openTab(`${APP_URL}/auth/unlock`)}>
          Use your recovery key in the web app
        </button>
      </p>
    </Shell>
  )
}

// ---------- the vault ----------

function Vault({ userId, vaultKey, onLock, onSignOut }: { userId: string; vaultKey: CryptoKey; onLock: () => void; onSignOut: () => void }) {
  const [logins, setLogins] = useState<Login[] | null>(null)
  const [unreadable, setUnreadable] = useState(0)
  const [error, setError] = useState("")
  const [query, setQuery] = useState("")
  const [openId, setOpenId] = useState<string | null>(null)
  const [tabHost, setTabHost] = useState<string | null>(null)
  const [fillNote, setFillNote] = useState("")
  const [keys, setKeys] = useState<PasskeySummary[]>([])

  const loadKeys = useCallback(async () => {
    const r = (await browser.runtime.sendMessage({ type: "passkey-list" })) as PasskeySummary[] | { locked: true }
    if (Array.isArray(r)) setKeys(r)
  }, [])
  useEffect(() => {
    loadKeys()
  }, [loadKeys])

  const removeKey = async (k: PasskeySummary) => {
    if (!window.confirm(`Remove the passkey for ${k.userName} on ${k.rpId}? You will need another way to sign in there.`)) return
    await browser.runtime.sendMessage({ type: "passkey-remove", id: k.id })
    loadKeys()
  }

  // the page in the current tab, for "This site"
  useEffect(() => {
    browser.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
      if (fillablePage(tab?.url)) setTabHost(hostOf(tab?.url))
    })
  }, [])

  useEffect(() => {
    loadLogins(userId, vaultKey)
      .then((r) => {
        setLogins(r.logins)
        setUnreadable(r.unreadable)
      })
      .catch(() => setError("Your logins could not be loaded. Close and reopen to try again."))
  }, [userId, vaultKey])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!logins) return []
    return q ? logins.filter((l) => l.title.toLowerCase().includes(q) || (l.username ?? "").toLowerCase().includes(q)) : logins
  }, [logins, query])

  const forSite = useMemo(() => {
    if (!logins || !tabHost) return []
    return logins.filter((l) => {
      const h = hostOf(l.url)
      return !!h && sameSite(h, tabHost)
    })
  }, [logins, tabHost])

  const fill = async (loginId: string) => {
    setFillNote("")
    const r = (await browser.runtime.sendMessage({ type: "fill-active-tab", loginId })) as { ok: boolean; reason?: string }
    if (r?.ok) return window.close()
    setFillNote(
      r?.reason === "reload"
        ? "Reload the page, then try again. (It was open before the extension was installed.)"
        : r?.reason === "locked"
          ? "The vault locked. Close and reopen this window to unlock."
          : "This page cannot be filled.",
    )
  }

  const actions = (
    <>
      <button type="button" className="link small" onClick={onLock}>
        Lock
      </button>
      <button type="button" className="link small" onClick={onSignOut}>
        Sign out
      </button>
    </>
  )

  const opened = logins?.find((l) => l.id === openId)
  if (opened)
    return (
      <Detail
        login={opened}
        onBack={() => setOpenId(null)}
        actions={actions}
        onFill={forSite.some((l) => l.id === opened.id) ? () => fill(opened.id) : undefined}
      />
    )

  return (
    <Shell actions={actions}>
      <input
        type="search"
        className="search"
        placeholder="Search by title or username"
        aria-label="Search by title or username"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        autoFocus
      />
      <ErrorLine text={error} />
      <ErrorLine text={fillNote} />
      {!query && forSite.length > 0 && (
        <section className="site" aria-label={`Logins for ${tabHost}`}>
          <h2 className="section">This site · {tabHost}</h2>
          <ul className="list">
            {forSite.map((l) => (
              <li key={l.id} className="site-row">
                <button type="button" className="row" onClick={() => setOpenId(l.id)}>
                  <span className="tile" aria-hidden="true">
                    {initials(l.title)}
                  </span>
                  <span className="row-text">
                    <span className="row-title">{l.title}</span>
                    <span className="row-sub">{l.username || "No username"}</span>
                  </span>
                </button>
                <button type="button" className="fill" onClick={() => fill(l.id)} aria-label={`Fill ${l.title}`}>
                  Fill
                </button>
              </li>
            ))}
          </ul>
          <h2 className="section">All logins</h2>
        </section>
      )}
      {unreadable > 0 && <p className="muted small">{unreadable} could not be decrypted and are hidden.</p>}
      {!logins && !error && <p className="muted center">Decrypting…</p>}
      {logins && shown.length === 0 && (
        <p className="muted center">{logins.length === 0 ? "Your vault is empty. Add logins in the web app." : `Nothing matches “${query}”.`}</p>
      )}
      <ul className="list">
        {shown.map((l) => (
          <li key={l.id}>
            <button type="button" className="row" onClick={() => setOpenId(l.id)}>
              <span className="tile" aria-hidden="true">
                {initials(l.title)}
              </span>
              <span className="row-text">
                <span className="row-title">{l.title}</span>
                <span className="row-sub">{l.username || "No username"}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {!query && keys.length > 0 && (
        <section aria-label="Passkeys">
          <h2 className="section">Passkeys</h2>
          <ul className="list">
            {keys.map((k) => (
              <li key={k.id} className="site-row">
                <span className="row">
                  <span className="tile" aria-hidden="true">
                    🔑
                  </span>
                  <span className="row-text">
                    <span className="row-title">{k.rpId}</span>
                    <span className="row-sub">{k.userName}</span>
                  </span>
                </span>
                <button type="button" className="ghost" onClick={() => removeKey(k)} aria-label={`Remove passkey for ${k.rpId}`}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Shell>
  )
}

function Detail({ login, onBack, actions, onFill }: { login: Login; onBack: () => void; actions: React.ReactNode; onFill?: () => void }) {
  const [shown, setShown] = useState(false)
  const isWebLink = !!login.url && /^https?:\/\//i.test(login.url)

  return (
    <Shell actions={actions}>
      <button type="button" className="link small back" onClick={onBack}>
        ← All logins
      </button>
      <h1 className="detail-title">{login.title}</h1>
      <p className="muted small">{login.group ?? "No group"}</p>
      {onFill && (
        <button type="button" className="primary fill-main" onClick={onFill}>
          Fill this page
        </button>
      )}
      <dl className="fields">
        {login.username && (
          <div className="field">
            <dt>Username</dt>
            <dd>
              <span className="value mono">{login.username}</span>
              <CopyButton value={login.username} label="username" />
            </dd>
          </div>
        )}
        <div className="field">
          <dt>Password</dt>
          <dd>
            <span className="value mono">{shown ? login.password : "••••••••••"}</span>
            <button type="button" className="ghost" onClick={() => setShown(!shown)} aria-pressed={shown}>
              {shown ? "Hide" : "Show"}
            </button>
            <CopyButton value={login.password} label="password" />
          </dd>
        </div>
        {login.url && (
          <div className="field">
            <dt>Web address</dt>
            <dd>
              {isWebLink ? (
                <button type="button" className="link value" onClick={() => openTab(login.url!)}>
                  {login.url.replace(/^https?:\/\//i, "")}
                </button>
              ) : (
                <span className="value">{login.url}</span>
              )}
            </dd>
          </div>
        )}
        {login.notes && (
          <div className="field">
            <dt>Notes</dt>
            <dd>
              <p className="notes">{login.notes}</p>
            </dd>
          </div>
        )}
      </dl>
    </Shell>
  )
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  return (
    <button
      type="button"
      className={copied ? "ghost done" : "ghost"}
      aria-label={copied ? `${label} copied` : `Copy ${label}`}
      onClick={async () => {
        await navigator.clipboard.writeText(value)
        setCopied(true)
        clearTimeout(timer.current)
        timer.current = setTimeout(() => setCopied(false), 2000)
      }}
    >
      <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
    </button>
  )
}

const initials = (title: string) =>
  title
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "•"
