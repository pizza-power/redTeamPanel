import { useState, useEffect, useCallback, type FormEvent } from "react"
import { Plus, Trash2, Pencil, KeyRound, Check, X, UserPlus } from "lucide-react"
import Layout from "@/components/Layout"
import Avatar from "@/components/Avatar"
import type { User } from "@/types"
import { api } from "@/lib/api"
import { useAuth } from "@/lib/auth"

const COLORS = [
  "#dc2626", "#ea580c", "#ca8a04", "#16a34a",
  "#0891b2", "#2563eb", "#7c3aed", "#db2777",
]

function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="flex items-center gap-1.5">
      {COLORS.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onChange(c)}
          style={{ backgroundColor: c }}
          className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
            value === c ? "ring-2 ring-offset-2 ring-offset-card ring-foreground scale-110" : "hover:scale-110"
          }`}
        />
      ))}
    </div>
  )
}

export default function TeamPage() {
  const { user: currentUser } = useAuth()
  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  const [showNew, setShowNew] = useState(false)
  const [newUsername, setNewUsername] = useState("")
  const [newDisplayName, setNewDisplayName] = useState("")
  const [newRole, setNewRole] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [newColor, setNewColor] = useState(COLORS[0])

  const [editId, setEditId] = useState<number | null>(null)
  const [editDisplayName, setEditDisplayName] = useState("")
  const [editRole, setEditRole] = useState("")
  const [editColor, setEditColor] = useState("")

  const [resetId, setResetId] = useState<number | null>(null)
  const [resetPassword, setResetPassword] = useState("")

  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setUsers(await api.getUsers())
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault()
    setError("")
    setSaving(true)
    try {
      await api.createUser({
        username: newUsername.trim(),
        password: newPassword,
        display_name: newDisplayName.trim(),
        role: newRole.trim(),
        color: newColor,
      })
      setNewUsername("")
      setNewDisplayName("")
      setNewRole("")
      setNewPassword("")
      setShowNew(false)
      load()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create account")
    } finally {
      setSaving(false)
    }
  }

  const startEdit = (u: User) => {
    setEditId(u.id)
    setEditDisplayName(u.display_name)
    setEditRole(u.role)
    setEditColor(u.color)
    setResetId(null)
  }

  const handleUpdate = async (u: User) => {
    setError("")
    setSaving(true)
    try {
      await api.updateUser(u.id, {
        display_name: editDisplayName.trim(),
        role: editRole.trim(),
        color: editColor,
        active: u.active,
      })
      setEditId(null)
      load()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save")
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (u: User) => {
    setError("")
    try {
      await api.updateUser(u.id, {
        display_name: u.display_name,
        role: u.role,
        color: u.color,
        active: !u.active,
      })
      load()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update account")
    }
  }

  const handleReset = async (e: FormEvent, id: number) => {
    e.preventDefault()
    setError("")
    setSaving(true)
    try {
      await api.setUserPassword(id, resetPassword)
      setResetId(null)
      setResetPassword("")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reset password")
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (u: User) => {
    if (!confirm(`Delete the account for ${u.display_name || u.username}? Their name will be removed from any assigned schedule tasks.`)) return
    setError("")
    try {
      await api.deleteUser(u.id)
      load()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete account")
    }
  }

  return (
    <Layout>
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Team</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Accounts are shared across every engagement. Anyone here can be staffed onto a pentest and assigned schedule tasks.
        </p>
      </div>

      {error && (
        <div className="mb-4 bg-destructive/10 border border-destructive/20 text-red-400 px-4 py-3 rounded-lg text-sm">
          {error}
        </div>
      )}

      <div className="flex items-center justify-between mb-4">
        <p className="text-sm text-muted-foreground">
          {users.length} account{users.length !== 1 ? "s" : ""}
        </p>
        <button
          onClick={() => setShowNew(true)}
          className="flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg text-sm font-medium transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add Teammate
        </button>
      </div>

      {showNew && (
        <form onSubmit={handleCreate} className="mb-4 bg-card border border-border rounded-lg p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium">
            <UserPlus className="w-4 h-4 text-primary" />
            New teammate
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              value={newDisplayName}
              onChange={(e) => setNewDisplayName(e.target.value)}
              placeholder="Full name"
              autoFocus
              className="px-3 py-2 bg-secondary border border-input rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <input
              value={newRole}
              onChange={(e) => setNewRole(e.target.value)}
              placeholder="Role (e.g. Lead Tester)"
              className="px-3 py-2 bg-secondary border border-input rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <input
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              placeholder="Username (for login)"
              required
              className="px-3 py-2 bg-secondary border border-input rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Initial password"
              required
              className="px-3 py-2 bg-secondary border border-input rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
          <div className="flex items-center justify-between flex-wrap gap-3">
            <ColorPicker value={newColor} onChange={setNewColor} />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-1.5 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg text-sm font-medium disabled:opacity-50 cursor-pointer"
              >
                {saving ? "Creating..." : "Create Account"}
              </button>
              <button
                type="button"
                onClick={() => { setShowNew(false); setError("") }}
                className="px-4 py-1.5 border border-input rounded-lg text-sm hover:bg-accent cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </form>
      )}

      {loading ? (
        <div className="text-center py-12 text-muted-foreground">Loading...</div>
      ) : (
        <div className="space-y-2">
          {users.map((u) => (
            <div key={u.id} className="bg-card border border-border rounded-lg p-4">
              {editId === u.id ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      value={editDisplayName}
                      onChange={(e) => setEditDisplayName(e.target.value)}
                      placeholder="Full name"
                      autoFocus
                      className="px-3 py-2 bg-secondary border border-input rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                    />
                    <input
                      value={editRole}
                      onChange={(e) => setEditRole(e.target.value)}
                      placeholder="Role"
                      className="px-3 py-2 bg-secondary border border-input rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                    />
                  </div>
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <ColorPicker value={editColor} onChange={setEditColor} />
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleUpdate(u)}
                        disabled={saving}
                        className="p-1.5 rounded hover:bg-accent text-green-400 cursor-pointer"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setEditId(null)}
                        className="p-1.5 rounded hover:bg-accent text-muted-foreground cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-3 flex-wrap">
                  <Avatar user={u} size="lg" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold">{u.display_name || u.username}</span>
                      {u.role && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-secondary text-muted-foreground border border-border">
                          {u.role}
                        </span>
                      )}
                      {!u.active && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-zinc-700/40 text-muted-foreground border border-border">
                          Inactive
                        </span>
                      )}
                      {currentUser?.id === u.id && (
                        <span className="text-xs text-primary">you</span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">{u.username}</p>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => startEdit(u)}
                      title="Edit"
                      className="p-1.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => { setResetId(resetId === u.id ? null : u.id); setResetPassword(""); setEditId(null) }}
                      title="Reset password"
                      className="p-1.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => toggleActive(u)}
                      className="px-2 py-1 rounded text-xs border border-input hover:bg-accent text-muted-foreground cursor-pointer"
                    >
                      {u.active ? "Deactivate" : "Reactivate"}
                    </button>
                    <button
                      onClick={() => handleDelete(u)}
                      title="Delete"
                      className="p-1.5 rounded hover:bg-destructive/10 text-muted-foreground hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {resetId === u.id && (
                <form onSubmit={(e) => handleReset(e, u.id)} className="mt-3 pt-3 border-t border-border/50 flex items-center gap-2 flex-wrap">
                  <input
                    type="password"
                    value={resetPassword}
                    onChange={(e) => setResetPassword(e.target.value)}
                    placeholder="New password"
                    required
                    autoFocus
                    className="flex-1 min-w-[180px] px-3 py-2 bg-secondary border border-input rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                  />
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-3 py-2 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg text-sm font-medium disabled:opacity-50 cursor-pointer"
                  >
                    Set Password
                  </button>
                  <button
                    type="button"
                    onClick={() => setResetId(null)}
                    className="px-3 py-2 border border-input rounded-lg text-sm hover:bg-accent cursor-pointer"
                  >
                    Cancel
                  </button>
                </form>
              )}
            </div>
          ))}
        </div>
      )}
    </Layout>
  )
}
