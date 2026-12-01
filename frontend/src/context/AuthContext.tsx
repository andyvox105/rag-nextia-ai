import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { clearToken, fetchMe, getToken, loginRequest, setOnUnauthorized, setToken } from '../api/client'
import type { Role, User } from '../types'

const DEMO_CREDENTIALS: Record<Role, { email: string; password: string }> = {
  public: { email: 'public@demo.local', password: 'public-demo' },
  staff: { email: 'staff@demo.local', password: 'staff-demo' },
  admin: { email: 'admin@demo.local', password: 'admin-demo' },
}

interface AuthContextValue {
  user: User | null
  isRestoring: boolean
  isSwitchingRole: boolean
  sessionNotice: string | null
  login: (email: string, password: string) => Promise<User>
  switchDemoRole: (role: Role) => Promise<User>
  logout: () => void
  clearSessionNotice: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [isRestoring, setIsRestoring] = useState<boolean>(true)
  const [isSwitchingRole, setIsSwitchingRole] = useState<boolean>(false)
  const [sessionNotice, setSessionNotice] = useState<string | null>(null)

  const handleUnauthorized = useCallback((code?: string) => {
    setUser(null)
    if (code === 'TOKEN_EXPIRED') {
      setSessionNotice('Your session expired or is no longer valid. Please sign in again.')
    } else {
      setSessionNotice(null)
    }
  }, [])

  useEffect(() => {
    setOnUnauthorized(handleUnauthorized)
    return () => setOnUnauthorized(null)
  }, [handleUnauthorized])

  const login = useCallback(async (email: string, password: string): Promise<User> => {
    const res = await loginRequest(email.trim(), password)
    setToken(res.access_token)
    setSessionNotice(null)
    try {
      const me = await fetchMe()
      setUser(me)
      return me
    } catch {
      const fallbackUser: User = {
        ...res.user,
        permissions: [],
      }
      setUser(fallbackUser)
      return fallbackUser
    }
  }, [])

  const switchDemoRole = useCallback(
    async (role: Role): Promise<User> => {
      const creds = DEMO_CREDENTIALS[role]
      setIsSwitchingRole(true)
      try {
        return await login(creds.email, creds.password)
      } finally {
        setIsSwitchingRole(false)
      }
    },
    [login],
  )

  useEffect(() => {
    let cancelled = false

    async function bootstrap() {
      const existingToken = getToken()
      if (existingToken) {
        try {
          const me = await fetchMe()
          if (!cancelled) {
            setUser(me)
            setSessionNotice(null)
          }
          return
        } catch {
          clearToken()
          if (!cancelled) {
            setUser(null)
          }
          // If the expired/invalid token failed on /login or had TOKEN_EXPIRED, stay on LoginPage.
          return
        }
      }

      // Default Guest/Public Session: land straight in AskPage unless explicitly opening /login.
      if (window.location.pathname !== '/login') {
        try {
          const res = await loginRequest(DEMO_CREDENTIALS.public.email, DEMO_CREDENTIALS.public.password)
          if (cancelled) return
          setToken(res.access_token)
          const me = await fetchMe()
          if (!cancelled) {
            setUser(me)
            setSessionNotice(null)
          }
        } catch {
          clearToken()
          if (!cancelled) {
            setUser(null)
          }
        }
      }
    }

    bootstrap().finally(() => {
      if (!cancelled) {
        setIsRestoring(false)
      }
    })

    return () => {
      cancelled = true
    }
  }, [])

  const logout = useCallback(() => {
    clearToken()
    setUser(null)
    setSessionNotice(null)
  }, [])

  const clearSessionNotice = useCallback(() => {
    setSessionNotice(null)
  }, [])

  return (
    <AuthContext.Provider
      value={{
        user,
        isRestoring,
        isSwitchingRole,
        sessionNotice,
        login,
        switchDemoRole,
        logout,
        clearSessionNotice,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return ctx
}
