"use client"

import type React from "react"
import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Check, Copy, Download } from "lucide-react"
import { AuthShell } from "@/components/auth-shell"
import { SignOutButton } from "@/components/sign-out-button"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { supabase } from "@/lib/supabase"
import {
  MIN_MASTER_PASSWORD,
  createVault,
  fromMasterPassword,
  fromRecoveryKey,
  importVaultKey,
  normaliseRecoveryKey,
  rewrapForNewPassword,
  unwrapVaultKey,
} from "@/lib/vault/crypto"
import { migrateLegacyLogins } from "@/lib/vault/items"
import { setVaultKey } from "@/lib/vault/session"

type StoredKey = {
  kdf: string
  kdf_iterations: number
  kdf_salt: string
  wrapped_key_password: string
  wrapped_key_recovery: string
}

type Mode = "loading" | "setup" | "show-recovery" | "unlock" | "recover" | "migrating"

export default function UnlockPage() {
  const router = useRouter()
  const [mode, setMode] = useState<Mode>("loading")
  const [userId, setUserId] = useState("")
  const [stored, setStored] = useState<StoredKey | null>(null)
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [recoveryInput, setRecoveryInput] = useState("")
  const [recoveryKey, setRecoveryKey] = useState("")
  const [pendingKey, setPendingKey] = useState<CryptoKey | null>(null)
  const [savedIt, setSavedIt] = useState(false)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [progress, setProgress] = useState("")

  useEffect(() => {
    const load = async () => {
      const { data: auth } = await supabase.auth.getUser()
      if (!auth.user) {
        router.replace("/auth/login")
        return
      }
      setUserId(auth.user.id)

      const { data, error } = await supabase.rpc("get_vault_key")
      if (error) {
        if (error.message.includes("pin_required")) router.replace("/auth/pin-verify")
        // PGRST202: the function does not exist, i.e. scripts/05-zero-knowledge-vault.sql was not run
        else if (error.code === "PGRST202") setError("The database is not updated yet: run scripts/05-zero-knowledge-vault.sql in Supabase.")
        else setError("Could not load your vault. Reload the page to try again.")
        return
      }
      setStored(data as StoredKey | null)
      setMode(data ? "unlock" : "setup")
    }
    load()
  }, [router])

  // after unlocking: move any logins saved before the master password, then open the vault
  const finish = async (key: CryptoKey) => {
    setVaultKey(userId, key)
    setMode("migrating")
    try {
      await migrateLegacyLogins(key, userId, (done, total) => setProgress(`Securing your logins: ${done} of ${total}`))
      router.replace("/dashboard")
    } catch (e) {
      if (e instanceof Error && e.message === "pin_required") {
        router.replace("/auth/pin-verify")
        return
      }
      setError("Some logins could not be secured. Reload the page and unlock again to retry.")
    }
  }

  const passwordProblem = () => {
    if (password.length < MIN_MASTER_PASSWORD) return `Use at least ${MIN_MASTER_PASSWORD} characters.`
    if (password !== confirm) return "The two passwords are different."
    return ""
  }

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault()
    const problem = passwordProblem()
    if (problem) return setError(problem)
    setBusy(true)
    setError("")
    try {
      const { record, recoveryKey: rk, key } = await createVault(userId, password)
      const { error } = await supabase.rpc("create_vault_key", { k: record })
      if (error) {
        setError(error.message.includes("pin_required") ? "Enter your PIN again first." : "Could not create your vault. Try again.")
        if (error.message.includes("pin_required")) router.replace("/auth/pin-verify")
        return
      }
      setPassword("")
      setConfirm("")
      setRecoveryKey(rk)
      setPendingKey(key)
      setMode("show-recovery")
    } finally {
      setBusy(false)
    }
  }

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!stored) return
    setBusy(true)
    setError("")
    try {
      const { wrapKey } = await fromMasterPassword(password, stored.kdf_salt, stored.kdf_iterations)
      const raw = await unwrapVaultKey(stored.wrapped_key_password, wrapKey, userId)
      if (!raw) {
        setError("That master password is wrong.")
        return
      }
      const key = await importVaultKey(raw)
      raw.fill(0)
      setPassword("")
      await finish(key)
    } finally {
      setBusy(false)
    }
  }

  const handleRecover = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!stored) return
    if (!normaliseRecoveryKey(recoveryInput)) return setError("A recovery key has 32 letters and digits, like ABCD-EFGH-….")
    const problem = passwordProblem()
    if (problem) return setError(problem)
    setBusy(true)
    setError("")
    try {
      const recovery = await fromRecoveryKey(recoveryInput)
      const raw = await unwrapVaultKey(stored.wrapped_key_recovery, recovery.wrapKey, userId)
      if (!raw) {
        setError("That recovery key does not match this vault.")
        return
      }
      const record = await rewrapForNewPassword(raw, userId, password)
      const { data: ok, error } = await supabase.rpc("rewrap_vault_key", { proof: recovery.proof, k: record })
      if (error || ok !== true) {
        raw.fill(0)
        setError("Could not save the new master password. Try again.")
        return
      }
      const key = await importVaultKey(raw)
      raw.fill(0)
      setPassword("")
      setConfirm("")
      setRecoveryInput("")
      await finish(key)
    } finally {
      setBusy(false)
    }
  }

  const copyRecovery = async () => {
    await navigator.clipboard.writeText(recoveryKey)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const downloadRecovery = () => {
    const text = `RJ Passwords recovery key\n\n${recoveryKey}\n\nThis key can unlock your vault and set a new master password.\nKeep it somewhere safe and offline. Anyone who has it and can sign in to your account can open your vault.\n`
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }))
    const a = Object.assign(document.createElement("a"), { href: url, download: "rj-passwords-recovery-key.txt" })
    a.click()
    URL.revokeObjectURL(url)
  }

  const errorBox = error && (
    <Alert variant="destructive" className="mb-4">
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  )

  const passwordPair = (
    <>
      <div className="space-y-2">
        <Label htmlFor="master">{mode === "recover" ? "New master password" : "Master password"}</Label>
        <Input
          id="master"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        <p className="text-[13px] text-muted-foreground">At least {MIN_MASTER_PASSWORD} characters. A short sentence is easy to remember.</p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="confirm">Type it again</Label>
        <Input id="confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
      </div>
    </>
  )

  if (mode === "loading" || mode === "migrating") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center text-sm text-muted-foreground" role="status">
        {error ? (
          <>
            <p className="max-w-sm text-destructive">{error}</p>
            <SignOutButton />
          </>
        ) : (
          <p>{mode === "migrating" ? progress || "Opening your vault…" : "Loading…"}</p>
        )}
      </div>
    )
  }

  if (mode === "setup") {
    return (
      <AuthShell
        signedIn
        step="Step 3 of 3"
        title="Create a master password"
        description="It encrypts your vault in this browser. We never see it and cannot reset it."
      >
        {errorBox}
        <form onSubmit={handleSetup} className="space-y-4">
          {passwordPair}
          <Button type="submit" className="h-11 w-full" disabled={busy}>
            {busy ? "Creating your vault…" : "Create vault"}
          </Button>
        </form>
      </AuthShell>
    )
  }

  if (mode === "show-recovery") {
    return (
      <AuthShell
        signedIn
        title="Save your recovery key"
        description="If you forget your master password, this key is the only way back into your vault. It is shown once."
      >
        <p className="select-all rounded-xl border bg-secondary px-4 py-4 text-center font-mono text-[15px] tracking-wide">{recoveryKey}</p>
        <div className="mt-3 flex gap-2">
          <Button type="button" variant="outline" className="flex-1" onClick={copyRecovery}>
            {copied ? <Check /> : <Copy />}
            {copied ? "Copied" : "Copy"}
          </Button>
          <Button type="button" variant="outline" className="flex-1" onClick={downloadRecovery}>
            <Download />
            Download
          </Button>
        </div>
        <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
          Print it or write it down, and keep it away from this computer. Do not save it inside the vault.
        </p>
        <label className="mt-6 flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[hsl(var(--primary))]" checked={savedIt} onChange={(e) => setSavedIt(e.target.checked)} />
          I have stored my recovery key somewhere safe.
        </label>
        <Button
          className="mt-6 h-11 w-full"
          disabled={!savedIt || !pendingKey}
          onClick={() => {
            setRecoveryKey("")
            if (pendingKey) finish(pendingKey)
          }}
        >
          Open my vault
        </Button>
      </AuthShell>
    )
  }

  if (mode === "recover") {
    return (
      <AuthShell signedIn title="Use your recovery key" description="Type the key you saved when you created the vault, then choose a new master password.">
        {errorBox}
        <form onSubmit={handleRecover} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="recovery">Recovery key</Label>
            <Input
              id="recovery"
              className="font-mono uppercase"
              autoComplete="off"
              spellCheck={false}
              placeholder="ABCD-EFGH-…"
              value={recoveryInput}
              onChange={(e) => setRecoveryInput(e.target.value)}
              required
            />
          </div>
          {passwordPair}
          <Button type="submit" className="h-11 w-full" disabled={busy}>
            {busy ? "Unlocking…" : "Unlock and save new password"}
          </Button>
        </form>
        <button
          type="button"
          className="mt-6 text-sm font-medium text-primary underline-offset-4 hover:underline"
          onClick={() => {
            setError("")
            setPassword("")
            setConfirm("")
            setMode("unlock")
          }}
        >
          Back to master password
        </button>
      </AuthShell>
    )
  }

  return (
    <AuthShell signedIn title="Unlock your vault" description="Type your master password. It never leaves this browser.">
      {errorBox}
      <form onSubmit={handleUnlock} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="master">Master password</Label>
          <Input
            id="master"
            type="password"
            autoComplete="current-password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>
        <Button type="submit" className="h-11 w-full" disabled={busy || !password}>
          {busy ? "Unlocking…" : "Unlock"}
        </Button>
      </form>
      <button
        type="button"
        className="mt-6 text-sm font-medium text-primary underline-offset-4 hover:underline"
        onClick={() => {
          setError("")
          setPassword("")
          setMode("recover")
        }}
      >
        Forgot it? Use your recovery key
      </button>
    </AuthShell>
  )
}
