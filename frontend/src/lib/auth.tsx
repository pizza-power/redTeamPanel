import { createContext, useContext, useState, useEffect, type ReactNode } from "react"
import { useNavigate, useLocation } from "react-router-dom"
import type { User } from "@/types"
import { api } from "@/lib/api"

interface AuthContextType {
  isAuthenticated: boolean
  user: User | null
  login: (token: string, user: User) => void
  logout: () => void
}

const AuthContext = createContext<AuthContextType | null>(null)

function storedUser(): User | null {
  const raw = localStorage.getItem("user")
  if (!raw) return null
  try {
    return JSON.parse(raw) as User
  } catch {
    return null
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [isAuthenticated, setIsAuthenticated] = useState(() => !!localStorage.getItem("token"))
  const [user, setUser] = useState<User | null>(storedUser)
  const navigate = useNavigate()
  const location = useLocation()

  useEffect(() => {
    const token = localStorage.getItem("token")
    if (!token && location.pathname !== "/login") {
      navigate("/login")
    }
  }, [location.pathname, navigate])

  // Re-fetch on load so a renamed or deactivated account is reflected without
  // waiting for the token to expire.
  useEffect(() => {
    if (!isAuthenticated) return
    api
      .getMe()
      .then((fresh) => {
        setUser(fresh)
        localStorage.setItem("user", JSON.stringify(fresh))
      })
      .catch(() => undefined)
  }, [isAuthenticated])

  const login = (token: string, loggedIn: User) => {
    localStorage.setItem("token", token)
    localStorage.setItem("user", JSON.stringify(loggedIn))
    setUser(loggedIn)
    setIsAuthenticated(true)
    navigate("/")
  }

  const logout = () => {
    localStorage.removeItem("token")
    localStorage.removeItem("user")
    setUser(null)
    setIsAuthenticated(false)
    navigate("/login")
  }

  return (
    <AuthContext.Provider value={{ isAuthenticated, user, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error("useAuth must be used within AuthProvider")
  return ctx
}

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth()

  if (!isAuthenticated) {
    return null
  }

  return <>{children}</>
}
