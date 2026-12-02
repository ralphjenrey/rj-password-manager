"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Plus, Search, Eye, EyeOff, Copy, LogOut, Pencil, Trash2, MoreHorizontal, Check, ExternalLink, FolderInput } from "lucide-react"
import { signOutAndLock } from "@/lib/auth"
import { openLogin, sealLogin } from "@/lib/vault/items"
import { IDLE_LOCK_MS, getVaultKey, lockVaultKey } from "@/lib/vault/session"
import { supabase } from "@/lib/supabase"
import { BrandLogo } from "@/components/brand"
import { ExtensionButton } from "@/components/extension-button"
import { cn } from "@/lib/utils"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"

interface Group {
  id: string
  name: string
  description: string | null
}

interface Password {
  id: string
  title: string
  username: string | null
  password: string
  url: string | null
  notes: string | null
  group_id: string | null
  groups?: Group
}

const EMPTY_FORM = { title: "", username: "", password: "", url: "", notes: "", group_id: "" }


// soft tile colours for a login's initials, picked from its id so a login keeps its colour
const TONES = ["bg-[#f6d5c9]", "bg-[#d6e2fb]", "bg-[#d9efe0]", "bg-[#f3e3b5]", "bg-[#e3dcf0]"]
const toneFor = (id: string) => TONES[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % TONES.length]
const initialsOf = (title: string) =>
  title
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "•"

function InitialsTile({ p, large }: { p: Password; large?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center font-medium text-[#111]",
        toneFor(p.id),
        large ? "h-12 w-12 rounded-xl text-base" : "h-9 w-9 rounded-lg text-[13px]",
      )}
    >
      {initialsOf(p.title)}
    </span>
  )
}

function CopyButton({ copied, label, onCopy }: { copied: boolean; label: string; onCopy: () => void }) {
  return (
    <Button
      variant="ghost"
      size="sm"
      className={cn("h-9 gap-1.5 px-2.5 text-[13px]", copied && "text-[#167a3e] hover:text-[#167a3e]")}
      onClick={onCopy}
      aria-label={copied ? `${label} copied` : `Copy ${label.toLowerCase()}`}
    >
      {copied ? <Check /> : <Copy />}
      <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
    </Button>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5 border-b py-4 last:border-b-0 sm:grid-cols-[120px_minmax(0,1fr)] sm:items-center sm:gap-4">
      <dt className="text-[13px] font-medium text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 items-center gap-1">{children}</dd>
    </div>
  )
}

export default function DashboardPage() {
  const [user, setUser] = useState<any>(null)
  const [passwords, setPasswords] = useState<Password[]>([])
  const [groups, setGroups] = useState<Group[]>([])
  const [searchTerm, setSearchTerm] = useState("")
  const [selectedGroup, setSelectedGroup] = useState<string>("all")
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [showPasswords, setShowPasswords] = useState<{ [key: string]: boolean }>({})
  const [copiedFields, setCopiedFields] = useState<{ [key: string]: boolean }>({})
  const [isAddPasswordOpen, setIsAddPasswordOpen] = useState(false)
  const [isAddGroupOpen, setIsAddGroupOpen] = useState(false)
  const [isEditPasswordOpen, setIsEditPasswordOpen] = useState(false)
  const [editingPassword, setEditingPassword] = useState<Password | null>(null)
  const [deletePasswordId, setDeletePasswordId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const router = useRouter()

  // Form states
  const [passwordForm, setPasswordForm] = useState(EMPTY_FORM)
  const [groupForm, setGroupForm] = useState({
    name: "",
    description: "",
  })

  useEffect(() => {
    const checkUser = async () => {
      try {
        const {
          data: { user },
          error,
        } = await supabase.auth.getUser()

        if (error || !user) {
          router.push("/auth/login")
          return
        }

        setUser(user)
        if (await loadData(user.id)) setLoading(false)
      } catch (error) {
        console.error("Error checking user:", error)
        router.push("/auth/login")
      }
    }
    checkUser()
  }, [router])

  const [loadError, setLoadError] = useState("")

  // lock after 15 minutes without a key press, click or scroll
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const lock = () => {
      lockVaultKey()
      router.replace("/auth/unlock")
    }
    const reset = () => {
      clearTimeout(timer)
      timer = setTimeout(lock, IDLE_LOCK_MS)
    }
    const events = ["keydown", "pointerdown", "scroll", "visibilitychange"] as const
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }))
    reset()
    return () => {
      clearTimeout(timer)
      events.forEach((e) => window.removeEventListener(e, reset))
    }
  }, [router])

  // Logins are stored encrypted with the vault key and decrypted here, in the browser.
  // Returns false (and leaves the page) when the vault is locked.
  const loadData = async (userId: string) => {
    const key = getVaultKey(userId)
    if (!key) {
      router.replace("/auth/unlock")
      return false
    }

    const [{ data: groupsData }, { data: rows, error }] = await Promise.all([
      supabase.from("groups").select("*").eq("user_id", userId).order("name"),
      supabase.from("passwords").select("*, groups ( id, name, description )").eq("user_id", userId),
    ])
    setGroups(groupsData || [])
    if (error) {
      setLoadError("Your logins could not be loaded. Reload the page to try again.")
      return true
    }

    let unreadable = 0
    const opened = await Promise.all(
      (rows ?? []).map(async (row) => {
        try {
          return (await openLogin(key, userId, row)) as Password
        } catch {
          unreadable++
          return null
        }
      }),
    )
    setPasswords(opened.filter((p): p is Password => p !== null).sort((a, b) => a.title.localeCompare(b.title)))
    setLoadError(unreadable ? `${unreadable} ${unreadable === 1 ? "login" : "logins"} could not be decrypted and ${unreadable === 1 ? "is" : "are"} hidden.` : "")
    return true
  }

  // encrypts the form in the browser and saves it; returns false if it failed
  const saveLogin = async (rowId: string, isNew: boolean) => {
    const key = getVaultKey(user.id)
    if (!key) {
      router.replace("/auth/unlock")
      return false
    }
    const sealed = await sealLogin(key, user.id, rowId, {
      title: passwordForm.title,
      username: passwordForm.username || null,
      password: passwordForm.password,
      url: passwordForm.url || null,
      notes: passwordForm.notes || null,
    })
    const group_id = passwordForm.group_id && passwordForm.group_id !== "none" ? passwordForm.group_id : null
    const { error } = isNew
      ? await supabase.from("passwords").insert({ id: rowId, user_id: user.id, group_id, ...sealed })
      : await supabase.from("passwords").update({ group_id, ...sealed }).eq("id", rowId).eq("user_id", user.id)
    if (error) console.error("Saving a login failed:", error.message)
    return !error
  }

  const handleSignOut = async () => {
    await signOutAndLock()
    router.push("/auth/login")
  }

  const addPassword = async () => {
    if (!passwordForm.title || !passwordForm.password) return

    const ok = await saveLogin(crypto.randomUUID(), true)

    if (ok) {
      setIsAddPasswordOpen(false)
      setPasswordForm(EMPTY_FORM)
      await loadData(user.id)
    }
  }

  const addGroup = async () => {
    if (!groupForm.name) return

    const { error } = await supabase.from("groups").insert({
      ...groupForm,
      user_id: user.id,
    })

    if (!error) {
      setIsAddGroupOpen(false)
      setGroupForm({
        name: "",
        description: "",
      })
      await loadData(user.id)
    }
  }

  const openEditPassword = (password: Password) => {
    setEditingPassword(password)
    setPasswordForm({
      title: password.title,
      username: password.username || "",
      password: password.password,
      url: password.url || "",
      notes: password.notes || "",
      group_id: password.group_id || "",
    })
    setIsEditPasswordOpen(true)
  }

  const updatePassword = async () => {
    if (!editingPassword || !passwordForm.title || !passwordForm.password) return

    const ok = await saveLogin(editingPassword.id, false)

    if (ok) {
      setIsEditPasswordOpen(false)
      setEditingPassword(null)
      setPasswordForm(EMPTY_FORM)
      await loadData(user.id)
    }
  }

  const deletePassword = async (passwordId: string) => {
    const { error } = await supabase.from("passwords").delete().eq("id", passwordId)

    if (!error) {
      setDeletePasswordId(null)
      if (selectedId === passwordId) setSelectedId(null)
      await loadData(user.id)
    }
  }

  const movePasswordToGroup = async (passwordId: string, newGroupId: string | null) => {
    const { error } = await supabase
      .from("passwords")
      .update({ group_id: newGroupId })
      .eq("id", passwordId)

    if (!error) {
      await loadData(user.id)
    }
  }

  const togglePasswordVisibility = (id: string) => {
    setShowPasswords((prev) => ({
      ...prev,
      [id]: !prev[id],
    }))
  }

  const copyToClipboard = (text: string, fieldId: string) => {
    navigator.clipboard.writeText(text)
    setCopiedFields((prev) => ({ ...prev, [fieldId]: true }))
    setTimeout(() => {
      setCopiedFields((prev) => ({ ...prev, [fieldId]: false }))
    }, 2000)
  }

  const filteredPasswords = passwords.filter((password) => {
    const matchesSearch =
      password.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (password.username?.toLowerCase().includes(searchTerm.toLowerCase()) ?? false)
    const matchesGroup = selectedGroup === "all" || password.group_id === selectedGroup
    return matchesSearch && matchesGroup
  })

  // the wide screen always shows one login open: the one picked, else the first in the list
  const openPassword = filteredPasswords.find((p) => p.id === selectedId) ?? filteredPasswords[0] ?? null
  const countIn = (groupId: string) => passwords.filter((p) => p.group_id === groupId).length
  const deleting = passwords.find((p) => p.id === deletePasswordId)

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground" role="status">
        Opening your vault…
      </div>
    )
  }

  // ---------- pieces ----------

  const passwordFields = (prefix: string) => (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor={`${prefix}Title`}>Title</Label>
        <Input
          id={`${prefix}Title`}
          value={passwordForm.title}
          onChange={(e) => setPasswordForm((prev) => ({ ...prev, title: e.target.value }))}
          placeholder="e.g. Gmail, Bank login"
          required
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${prefix}Username`}>Username or email</Label>
        <Input
          id={`${prefix}Username`}
          value={passwordForm.username}
          onChange={(e) => setPasswordForm((prev) => ({ ...prev, username: e.target.value }))}
          autoComplete="off"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${prefix}Password`}>Password</Label>
        <Input
          id={`${prefix}Password`}
          type="password"
          className="font-mono"
          value={passwordForm.password}
          onChange={(e) => setPasswordForm((prev) => ({ ...prev, password: e.target.value }))}
          autoComplete="new-password"
          required
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${prefix}Url`}>Web address</Label>
        <Input
          id={`${prefix}Url`}
          value={passwordForm.url}
          onChange={(e) => setPasswordForm((prev) => ({ ...prev, url: e.target.value }))}
          placeholder="https://"
          inputMode="url"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${prefix}Group`}>Group</Label>
        <Select
          value={passwordForm.group_id}
          onValueChange={(value) => setPasswordForm((prev) => ({ ...prev, group_id: value }))}
        >
          <SelectTrigger id={`${prefix}Group`}>
            <SelectValue placeholder="No group" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">No group</SelectItem>
            {groups.map((group) => (
              <SelectItem key={group.id} value={group.id}>
                {group.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${prefix}Notes`}>Notes</Label>
        <Textarea
          id={`${prefix}Notes`}
          value={passwordForm.notes}
          onChange={(e) => setPasswordForm((prev) => ({ ...prev, notes: e.target.value }))}
        />
      </div>
    </div>
  )

  // a plain function, not a component, so its buttons keep focus when state changes
  const renderEntry = (p: Password) => {
    const shown = showPasswords[p.id]
    const copyButton = (value: string, field: string, label: string) => (
      <CopyButton copied={!!copiedFields[field]} label={label} onCopy={() => copyToClipboard(value, field)} />
    )
    return (
      <div className="p-5 sm:p-8">
        <div className="flex items-start gap-4">
          <InitialsTile p={p} large />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-xl font-medium">{p.title}</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">{p.groups ? p.groups.name : "No group"}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Button variant="outline" size="sm" className="h-9" onClick={() => openEditPassword(p)}>
              <Pencil />
              Edit
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-9 w-9" aria-label={`More for ${p.title}`}>
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                {groups.length > 0 && (
                  <>
                    <DropdownMenuLabel className="flex items-center gap-2 text-[13px] font-medium text-muted-foreground">
                      <FolderInput className="h-4 w-4" />
                      Move to
                    </DropdownMenuLabel>
                    <DropdownMenuItem disabled={!p.group_id} onClick={() => movePasswordToGroup(p.id, null)}>
                      No group
                    </DropdownMenuItem>
                    {groups.map((group) => (
                      <DropdownMenuItem
                        key={group.id}
                        disabled={p.group_id === group.id}
                        onClick={() => movePasswordToGroup(p.id, group.id)}
                      >
                        {group.name}
                      </DropdownMenuItem>
                    ))}
                    <DropdownMenuSeparator />
                  </>
                )}
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={() => setDeletePasswordId(p.id)}
                >
                  <Trash2 className="mr-2 h-4 w-4" />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <dl className="mt-6 rounded-xl border px-4 sm:px-5">
          {p.username && (
            <Field label="Username">
              <span className="min-w-0 flex-1 truncate font-mono text-[14px]">{p.username}</span>
              {copyButton(p.username, `username-${p.id}`, "Username")}
            </Field>
          )}
          <Field label="Password">
            <span className={cn("min-w-0 flex-1 truncate font-mono text-[14px]", !shown && "tracking-[0.2em]")}>
              {shown ? p.password : "••••••••••••"}
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9"
              onClick={() => togglePasswordVisibility(p.id)}
              aria-label={shown ? "Hide password" : "Show password"}
              aria-pressed={!!shown}
            >
              {shown ? <EyeOff /> : <Eye />}
            </Button>
            {copyButton(p.password, `password-${p.id}`, "Password")}
          </Field>
          {p.url && (
            <Field label="Web address">
              {/^https?:\/\//i.test(p.url) ? (
                <a
                  href={p.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-w-0 items-center gap-1.5 truncate text-[14px] text-primary underline-offset-4 hover:underline"
                >
                  <span className="truncate">{p.url.replace(/^https?:\/\//i, "")}</span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                </a>
              ) : (
                // not a web link (e.g. "javascript:"): shown as text, never clickable
                <span className="min-w-0 truncate text-[14px]">{p.url}</span>
              )}
            </Field>
          )}
          {p.notes && (
            <Field label="Notes">
              <p className="whitespace-pre-wrap text-[14px] leading-relaxed">{p.notes}</p>
            </Field>
          )}
        </dl>
      </div>
    )
  }

  const groupButton = (id: string, name: string, count: number) => {
    const on = selectedGroup === id
    return (
      <button
        key={id}
        type="button"
        onClick={() => {
          setSelectedGroup(id)
          setSelectedId(null)
        }}
        aria-current={on ? "true" : undefined}
        className={cn(
          "flex h-10 shrink-0 items-center gap-3 rounded-lg px-3 text-left text-[15px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          on ? "bg-accent font-medium text-accent-foreground" : "text-foreground hover:bg-secondary",
        )}
      >
        <span className="min-w-0 flex-1 truncate">{name}</span>
        <span className={cn("text-[13px] tabular-nums", on ? "text-accent-foreground" : "text-muted-foreground")}>{count}</span>
      </button>
    )
  }

  // ---------- page ----------

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-20 border-b bg-background">
        <div className="mx-auto flex h-[72px] w-full max-w-[1280px] items-center justify-between gap-4 px-6 lg:px-10">
          <BrandLogo href="/dashboard" />
          <div className="flex min-w-0 items-center gap-4">
            <span className="hidden truncate text-sm text-muted-foreground lg:inline">{user?.email}</span>
            <ExtensionButton />
            <Button variant="outline" onClick={handleSignOut}>
              <LogOut />
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1280px] px-6 pb-16 pt-10 lg:px-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[32px] font-medium leading-tight tracking-[-0.03em] sm:text-[40px]">Your vault</h1>
            <p className="mt-1 text-base text-muted-foreground">
              {passwords.length} {passwords.length === 1 ? "login" : "logins"} in {groups.length}{" "}
              {groups.length === 1 ? "group" : "groups"}
            </p>
          </div>
          <Dialog
            open={isAddPasswordOpen}
            onOpenChange={(open) => {
              setIsAddPasswordOpen(open)
              if (open) setPasswordForm(EMPTY_FORM)
            }}
          >
            <DialogTrigger asChild>
              <Button className="h-11 px-5">
                <Plus />
                Add a login
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle>Add a login</DialogTitle>
                <DialogDescription>A title and a password are all it needs.</DialogDescription>
              </DialogHeader>
              {passwordFields("add")}
              <Button onClick={addPassword} className="h-11 w-full" disabled={!passwordForm.title || !passwordForm.password}>
                Save login
              </Button>
            </DialogContent>
          </Dialog>
        </div>

        {loadError && (
          <p role="alert" className="mt-6 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
            {loadError}
          </p>
        )}

        <div className="mt-8 grid gap-6 lg:grid-cols-[232px_minmax(0,1fr)] lg:gap-8">
          {/* groups */}
          <nav aria-label="Groups" className="min-w-0">
            <p className="mb-2 hidden px-3 text-[13px] font-medium text-muted-foreground lg:block">Groups</p>
            <div className="-mx-6 flex gap-1 overflow-x-auto px-6 pb-1 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">
              {groupButton("all", "All logins", passwords.length)}
              {groups.map((g) => groupButton(g.id, g.name, countIn(g.id)))}
              <Dialog open={isAddGroupOpen} onOpenChange={setIsAddGroupOpen}>
                <DialogTrigger asChild>
                  <button
                    type="button"
                    className="flex h-10 shrink-0 items-center gap-2 rounded-lg px-3 text-[15px] text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:mt-2"
                  >
                    <Plus className="h-4 w-4" />
                    New group
                  </button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>New group</DialogTitle>
                    <DialogDescription>Groups keep logins apart: Work, Personal, Banking.</DialogDescription>
                  </DialogHeader>
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="groupName">Name</Label>
                      <Input
                        id="groupName"
                        value={groupForm.name}
                        onChange={(e) => setGroupForm((prev) => ({ ...prev, name: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="groupDescription">Description</Label>
                      <Textarea
                        id="groupDescription"
                        value={groupForm.description}
                        onChange={(e) => setGroupForm((prev) => ({ ...prev, description: e.target.value }))}
                      />
                    </div>
                    <Button onClick={addGroup} className="h-11 w-full" disabled={!groupForm.name}>
                      Create group
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>
            </div>
          </nav>

          {/* the vault window */}
          <section className="min-w-0 overflow-hidden rounded-2xl border bg-card shadow-[0_24px_60px_-40px_rgb(0_0_0/0.35)]">
            <div className="flex items-center gap-3 border-b px-4 py-3">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="search"
                  aria-label="Search by title or username"
                  placeholder="Search by title or username"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="h-10 border-0 bg-secondary pl-9 shadow-none focus-visible:ring-2"
                />
              </div>
            </div>

            {filteredPasswords.length === 0 ? (
              <div className="px-6 py-20 text-center">
                {passwords.length === 0 ? (
                  <>
                    <p className="text-lg font-medium">Your vault is empty</p>
                    <p className="mt-1 text-muted-foreground">Add your first login. A title and a password are all it needs.</p>
                  </>
                ) : searchTerm ? (
                  <>
                    <p className="text-lg font-medium">Nothing matches “{searchTerm}”</p>
                    <p className="mt-1 text-muted-foreground">Search looks at titles and usernames.</p>
                  </>
                ) : (
                  <>
                    <p className="text-lg font-medium">No logins in this group yet</p>
                    <p className="mt-1 text-muted-foreground">Open a login and use More, then Move to, to file it here.</p>
                  </>
                )}
              </div>
            ) : (
              <div className="grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
                <ul className="divide-y lg:max-h-[calc(100vh-260px)] lg:min-h-[480px] lg:overflow-y-auto" aria-label="Logins">
                  {filteredPasswords.map((p) => {
                    const isOpenWide = openPassword?.id === p.id
                    const isOpenNarrow = selectedId === p.id
                    return (
                      <li key={p.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedId(isOpenNarrow ? null : p.id)}
                          aria-expanded={isOpenNarrow}
                          className={cn(
                            "flex w-full items-center gap-3 px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                            isOpenWide ? "lg:bg-accent" : "lg:hover:bg-secondary",
                            isOpenNarrow ? "bg-accent lg:bg-accent" : "hover:bg-secondary",
                          )}
                        >
                          <InitialsTile p={p} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[15px] font-medium">{p.title}</span>
                            <span className="block truncate text-[13px] text-muted-foreground">
                              {p.username || "No username"}
                            </span>
                          </span>
                          {p.groups && (
                            <span className="hidden shrink-0 rounded-full border px-2.5 py-0.5 text-[13px] text-muted-foreground sm:inline">
                              {p.groups.name}
                            </span>
                          )}
                        </button>
                        {/* on a phone and a tablet the login opens under its row */}
                        {isOpenNarrow && (
                          <div className="border-t bg-background lg:hidden">
                            {renderEntry(p)}
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
                <div className="hidden border-l lg:block">{openPassword && renderEntry(openPassword)}</div>
              </div>
            )}
          </section>
        </div>
      </main>

      {/* Edit Password Dialog */}
      <Dialog open={isEditPasswordOpen} onOpenChange={setIsEditPasswordOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit {editingPassword?.title}</DialogTitle>
            <DialogDescription>Changes are saved to your vault when you press Save changes.</DialogDescription>
          </DialogHeader>
          {passwordFields("edit")}
          <Button onClick={updatePassword} className="h-11 w-full" disabled={!passwordForm.title || !passwordForm.password}>
            Save changes
          </Button>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={deletePasswordId !== null} onOpenChange={() => setDeletePasswordId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.title ?? "this login"}?</AlertDialogTitle>
            <AlertDialogDescription>
              It is removed from your vault for good. There is no undo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => deletePasswordId && deletePassword(deletePasswordId)}
            >
              Delete login
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
