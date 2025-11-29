"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Plus, Search, Eye, EyeOff, Copy, LogOut, Edit, Trash2, MoreVertical, Check } from "lucide-react"
import { signOut } from "@/lib/auth"
import { supabase } from "@/lib/supabase"
import { encryptPassword, decryptPassword } from "@/lib/encryption"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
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

export default function DashboardPage() {
  const [user, setUser] = useState<any>(null)
  const [passwords, setPasswords] = useState<Password[]>([])
  const [groups, setGroups] = useState<Group[]>([])
  const [searchTerm, setSearchTerm] = useState("")
  const [selectedGroup, setSelectedGroup] = useState<string>("all")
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
  const [passwordForm, setPasswordForm] = useState({
    title: "",
    username: "",
    password: "",
    url: "",
    notes: "",
    group_id: "",
  })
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
        await loadData(user.id)
        setLoading(false)
      } catch (error) {
        console.error("Error checking user:", error)
        router.push("/auth/login")
      }
    }
    checkUser()
  }, [router])

  const loadData = async (userId: string) => {
    // Load groups
    const { data: groupsData } = await supabase.from("groups").select("*").eq("user_id", userId).order("name")

    // Load passwords with groups
    const { data: passwordsData } = await supabase
      .from("passwords")
      .select(`
        *,
        groups (
          id,
          name,
          description
        )
      `)
      .eq("user_id", userId)
      .order("title")

    setGroups(groupsData || [])
    
    // Decrypt passwords for display
    const decryptedPasswords = (passwordsData || []).map(pwd => ({
      ...pwd,
      password: decryptPassword(pwd.password)
    }))
    setPasswords(decryptedPasswords)
  }

  const handleSignOut = async () => {
    await signOut()
    router.push("/auth/login")
  }

  const addPassword = async () => {
    if (!passwordForm.title || !passwordForm.password) return

    // Encrypt password before saving
    const encryptedPassword = encryptPassword(passwordForm.password)

    const { error } = await supabase.from("passwords").insert({
      ...passwordForm,
      password: encryptedPassword,
      user_id: user.id,
      group_id: passwordForm.group_id || null,
    })

    if (!error) {
      setIsAddPasswordOpen(false)
      setPasswordForm({
        title: "",
        username: "",
        password: "",
        url: "",
        notes: "",
        group_id: "",
      })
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

    // Encrypt password before updating
    const encryptedPassword = encryptPassword(passwordForm.password)

    const { error } = await supabase
      .from("passwords")
      .update({
        title: passwordForm.title,
        username: passwordForm.username || null,
        password: encryptedPassword,
        url: passwordForm.url || null,
        notes: passwordForm.notes || null,
        group_id: passwordForm.group_id || null,
      })
      .eq("id", editingPassword.id)

    if (!error) {
      setIsEditPasswordOpen(false)
      setEditingPassword(null)
      setPasswordForm({
        title: "",
        username: "",
        password: "",
        url: "",
        notes: "",
        group_id: "",
      })
      await loadData(user.id)
    }
  }

  const deletePassword = async (passwordId: string) => {
    const { error } = await supabase.from("passwords").delete().eq("id", passwordId)

    if (!error) {
      setDeletePasswordId(null)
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

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center">Loading...</div>
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow-sm border-b">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center py-4">
            <h1 className="text-2xl font-bold text-gray-900">Password Manager</h1>
            <div className="flex items-center space-x-4">
              <span className="text-sm text-gray-600">{user?.email}</span>
              <Button variant="outline" onClick={handleSignOut}>
                <LogOut className="h-4 w-4 mr-2" />
                Sign Out
              </Button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col lg:flex-row gap-8">
          {/* Sidebar */}
          <div className="lg:w-64 space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Groups</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <Button
                  variant={selectedGroup === "all" ? "default" : "ghost"}
                  className="w-full justify-start"
                  onClick={() => setSelectedGroup("all")}
                >
                  All Passwords
                </Button>
                {groups.map((group) => (
                  <Button
                    key={group.id}
                    variant={selectedGroup === group.id ? "default" : "ghost"}
                    className="w-full justify-start"
                    onClick={() => setSelectedGroup(group.id)}
                  >
                    {group.name}
                  </Button>
                ))}
                <Dialog open={isAddGroupOpen} onOpenChange={setIsAddGroupOpen}>
                  <DialogTrigger asChild>
                    <Button variant="outline" className="w-full bg-transparent">
                      <Plus className="h-4 w-4 mr-2" />
                      Add Group
                    </Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>Add New Group</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4">
                      <div>
                        <Label htmlFor="groupName">Group Name</Label>
                        <Input
                          id="groupName"
                          value={groupForm.name}
                          onChange={(e) => setGroupForm((prev) => ({ ...prev, name: e.target.value }))}
                          placeholder="e.g., Work, Personal, Banking"
                        />
                      </div>
                      <div>
                        <Label htmlFor="groupDescription">Description (Optional)</Label>
                        <Textarea
                          id="groupDescription"
                          value={groupForm.description}
                          onChange={(e) => setGroupForm((prev) => ({ ...prev, description: e.target.value }))}
                          placeholder="Brief description of this group"
                        />
                      </div>
                      <Button onClick={addGroup} className="w-full">
                        Add Group
                      </Button>
                    </div>
                  </DialogContent>
                </Dialog>
              </CardContent>
            </Card>
          </div>

          {/* Main Content */}
          <div className="flex-1 space-y-6">
            {/* Search and Add */}
            <div className="flex flex-col sm:flex-row gap-4">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
                <Input
                  placeholder="Search passwords..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
              <Dialog open={isAddPasswordOpen} onOpenChange={setIsAddPasswordOpen}>
                <DialogTrigger asChild>
                  <Button>
                    <Plus className="h-4 w-4 mr-2" />
                    Add Password
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-w-md">
                  <DialogHeader>
                    <DialogTitle>Add New Password</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-4">
                    <div>
                      <Label htmlFor="title">Title *</Label>
                      <Input
                        id="title"
                        value={passwordForm.title}
                        onChange={(e) => setPasswordForm((prev) => ({ ...prev, title: e.target.value }))}
                        placeholder="e.g., Gmail, Facebook"
                      />
                    </div>
                    <div>
                      <Label htmlFor="username">Username/Email</Label>
                      <Input
                        id="username"
                        value={passwordForm.username}
                        onChange={(e) => setPasswordForm((prev) => ({ ...prev, username: e.target.value }))}
                        placeholder="username or email"
                      />
                    </div>
                    <div>
                      <Label htmlFor="password">Password *</Label>
                      <Input
                        id="password"
                        type="password"
                        value={passwordForm.password}
                        onChange={(e) => setPasswordForm((prev) => ({ ...prev, password: e.target.value }))}
                        placeholder="password"
                      />
                    </div>
                    <div>
                      <Label htmlFor="url">URL</Label>
                      <Input
                        id="url"
                        value={passwordForm.url}
                        onChange={(e) => setPasswordForm((prev) => ({ ...prev, url: e.target.value }))}
                        placeholder="https://example.com"
                      />
                    </div>
                    <div>
                      <Label htmlFor="group">Group</Label>
                      <Select
                        value={passwordForm.group_id}
                        onValueChange={(value) => setPasswordForm((prev) => ({ ...prev, group_id: value }))}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select a group" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">No Group</SelectItem>
                          {groups.map((group) => (
                            <SelectItem key={group.id} value={group.id}>
                              {group.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label htmlFor="notes">Notes</Label>
                      <Textarea
                        id="notes"
                        value={passwordForm.notes}
                        onChange={(e) => setPasswordForm((prev) => ({ ...prev, notes: e.target.value }))}
                        placeholder="Additional notes"
                      />
                    </div>
                    <Button onClick={addPassword} className="w-full">
                      Add Password
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>
            </div>

            {/* Password List */}
            <div className="grid gap-4">
              {filteredPasswords.length === 0 ? (
                <Card>
                  <CardContent className="py-8 text-center">
                    <p className="text-gray-500">No passwords found. Add your first password to get started.</p>
                  </CardContent>
                </Card>
              ) : (
                filteredPasswords.map((password) => (
                  <Card key={password.id}>
                    <CardContent className="p-6">
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-2">
                            <h3 className="font-semibold text-lg">{password.title}</h3>
                            {password.groups && <Badge variant="secondary">{password.groups.name}</Badge>}
                          </div>

                          {password.username && (
                            <div className="flex items-center gap-2 mb-2">
                              <span className="text-sm text-gray-600">Username:</span>
                              <span className="text-sm">{password.username}</span>
                              <Button variant="ghost" size="sm" onClick={() => copyToClipboard(password.username!, `username-${password.id}`)}>
                                {copiedFields[`username-${password.id}`] ? (
                                  <Check className="h-3 w-3 text-green-600" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                              </Button>
                            </div>
                          )}

                          <div className="flex items-center gap-2 mb-2">
                            <span className="text-sm text-gray-600">Password:</span>
                            <span className="text-sm font-mono">
                              {showPasswords[password.id] ? password.password : "••••••••"}
                            </span>
                            <Button variant="ghost" size="sm" onClick={() => togglePasswordVisibility(password.id)}>
                              {showPasswords[password.id] ? (
                                <EyeOff className="h-3 w-3" />
                              ) : (
                                <Eye className="h-3 w-3" />
                              )}
                            </Button>
                            <Button variant="ghost" size="sm" onClick={() => copyToClipboard(password.password, `password-${password.id}`)}>
                              {copiedFields[`password-${password.id}`] ? (
                                <Check className="h-3 w-3 text-green-600" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                            </Button>
                          </div>

                          {password.url && (
                            <div className="flex items-center gap-2 mb-2">
                              <span className="text-sm text-gray-600">URL:</span>
                              <a
                                href={password.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-sm text-blue-600 hover:underline"
                              >
                                {password.url}
                              </a>
                            </div>
                          )}

                          {password.notes && (
                            <div className="mt-2">
                              <span className="text-sm text-gray-600">Notes:</span>
                              <p className="text-sm mt-1">{password.notes}</p>
                            </div>
                          )}
                        </div>

                        {/* Actions Menu */}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="sm">
                              <MoreVertical className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => openEditPassword(password)}>
                              <Edit className="h-4 w-4 mr-2" />
                              Edit
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => setDeletePasswordId(password.id)}>
                              <Trash2 className="h-4 w-4 mr-2" />
                              Delete
                            </DropdownMenuItem>
                            {groups.length > 0 && (
                              <>
                                <DropdownMenuItem onClick={() => movePasswordToGroup(password.id, null)}>
                                  Move to: No Group
                                </DropdownMenuItem>
                                {groups.map((group) => (
                                  <DropdownMenuItem
                                    key={group.id}
                                    onClick={() => movePasswordToGroup(password.id, group.id)}
                                  >
                                    Move to: {group.name}
                                  </DropdownMenuItem>
                                ))}
                              </>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </CardContent>
                  </Card>
                ))
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Edit Password Dialog */}
      <Dialog open={isEditPasswordOpen} onOpenChange={setIsEditPasswordOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Password</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="editTitle">Title *</Label>
              <Input
                id="editTitle"
                value={passwordForm.title}
                onChange={(e) => setPasswordForm((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="e.g., Gmail, Facebook"
              />
            </div>
            <div>
              <Label htmlFor="editUsername">Username/Email</Label>
              <Input
                id="editUsername"
                value={passwordForm.username}
                onChange={(e) => setPasswordForm((prev) => ({ ...prev, username: e.target.value }))}
                placeholder="username or email"
              />
            </div>
            <div>
              <Label htmlFor="editPassword">Password *</Label>
              <Input
                id="editPassword"
                type="password"
                value={passwordForm.password}
                onChange={(e) => setPasswordForm((prev) => ({ ...prev, password: e.target.value }))}
                placeholder="password"
              />
            </div>
            <div>
              <Label htmlFor="editUrl">URL</Label>
              <Input
                id="editUrl"
                value={passwordForm.url}
                onChange={(e) => setPasswordForm((prev) => ({ ...prev, url: e.target.value }))}
                placeholder="https://example.com"
              />
            </div>
            <div>
              <Label htmlFor="editGroup">Group</Label>
              <Select
                value={passwordForm.group_id}
                onValueChange={(value) => setPasswordForm((prev) => ({ ...prev, group_id: value }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select a group" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No Group</SelectItem>
                  {groups.map((group) => (
                    <SelectItem key={group.id} value={group.id}>
                      {group.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="editNotes">Notes</Label>
              <Textarea
                id="editNotes"
                value={passwordForm.notes}
                onChange={(e) => setPasswordForm((prev) => ({ ...prev, notes: e.target.value }))}
                placeholder="Additional notes"
              />
            </div>
            <Button onClick={updatePassword} className="w-full">
              Update Password
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={deletePasswordId !== null} onOpenChange={() => setDeletePasswordId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. This will permanently delete the password.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => deletePasswordId && deletePassword(deletePasswordId)}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}