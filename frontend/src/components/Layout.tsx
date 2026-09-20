import { useState, type ReactNode, type FormEvent } from "react"
import { useNavigate, useLocation } from "react-router-dom"
import { useAuth } from "@/lib/auth"
import { api } from "@/lib/api"
import Avatar from "@/components/Avatar"
import { Shield, LogOut, Users, ClipboardList, KeyRound, X } from "lucide-react"

function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [confirm, setConfirm] = useState("")
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError("")
    if (next !== confirm) {
      setError("New passwords do not match")
      return
    }
    setSaving(true)
    try {
      await api.changeOwnPassword(current, next)
      setDone(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to change password")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="bg-card border border-border rounded-xl w-full max-w-sm p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-semibold flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-primary" />
            Change Password
          </h2>
          <button onClick={onClose} className="p-1 rounded hover:bg-accent cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {done ? (
          <div className="space-y-4">
            <p className="text-sm text-green-400">Password updated.</p>
            <button
              onClick={onClose}
              className="w-full py-2 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg text-sm font-medium cursor-pointer"
            >
              Close
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            {error && (
              <div className="bg-destructive/10 border border-destructive/20 text-red-400 px-3 py-2 rounded-lg text-xs">
                {error}
              </div>
            )}
            <input
              type="password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              placeholder="Current password"
              required
              autoFocus
              className="w-full px-3 py-2 bg-secondary border border-input rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <input
              type="password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
              placeholder="New password"
              required
              className="w-full px-3 py-2 bg-secondary border border-input rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <input
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="Confirm new password"
              required
              className="w-full px-3 py-2 bg-secondary border border-input rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg text-sm font-medium disabled:opacity-50 cursor-pointer"
            >
              {saving ? "Saving..." : "Update Password"}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}

export default function Layout({ children }: { children: ReactNode }) {
  const { logout, user } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [showPassword, setShowPassword] = useState(false)

  const navClass = (active: boolean) =>
    `flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm transition-colors cursor-pointer ${
      active ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground hover:bg-accent"
    }`

  const onTeam = location.pathname.startsWith("/team")
  const shell = "w-full max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-8"

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card/50 backdrop-blur sticky top-0 z-40">
        <div className={`${shell} h-14 flex items-center justify-between`}>
          <div className="flex items-center gap-4">
            <button
              onClick={() => navigate("/")}
              className="flex items-center gap-2 hover:opacity-80 transition-opacity cursor-pointer"
            >
              <Shield className="w-5 h-5 text-primary" />
              <span className="font-semibold text-foreground">Pentest Panel</span>
            </button>

            <nav className="flex items-center gap-1">
              <button className={navClass(!onTeam)} onClick={() => navigate("/")}>
                <ClipboardList className="w-4 h-4" />
                Engagements
              </button>
              <button className={navClass(onTeam)} onClick={() => navigate("/team")}>
                <Users className="w-4 h-4" />
                Team
              </button>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            {user && (
              <button
                onClick={() => setShowPassword(true)}
                title="Change password"
                className="flex items-center gap-2 cursor-pointer hover:opacity-80 transition-opacity"
              >
                <Avatar user={user} size="md" />
                <span className="text-sm text-muted-foreground hidden sm:inline">
                  {user.display_name || user.username}
                </span>
              </button>
            )}
            <button
              onClick={logout}
              className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Logout
            </button>
          </div>
        </div>
      </header>
      <main className={`${shell} min-w-0 py-6`}>
        {children}
      </main>

      {showPassword && <ChangePasswordModal onClose={() => setShowPassword(false)} />}
    </div>
  )
}
