import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { clearToken, fetchMe, getToken, loginRequest, setOnUnauthorized, setToken } from '../api/client'
import type { User } from '../types'

interface AuthContextValue {
  user: User | null
  isRestoring: boolean
  sessionNotice: string | null
  login: (email: string, password: string) => Promise<User>
  logout: () => void
  clearSessionNotice: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [isRestoring, setIsRestoring] = useState<boolean>(() => Boolean(getToken()))
  const [sessionNotice, setSessionNotice] = useState<string | null>(null)

  const handleUnauthorized = useCallback(() => {
    setUser(null)
    setSessionNotice('Your session expired or is no longer valid. Please sign in again.')
  }, [])

  useEffect(() => {
    setOnUnauthorized(handleUnauthorized)
    return () => setOnUnauthorized(null)
  }, [handleUnauthorized])

  useEffect(() => {
    const existingToken = getToken()
    if (!existingToken) {
      setIsRestoring(false)
      return
    }

    let cancelled = false
    fetchMe()
      .then((me) => {
        if (!cancelled) {
          setUser(me)
          setSessionNotice(null)
        }
      })
      .catch(() => {
        if (!cancelled) {
          clearToken()
          setUser(null)
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsRestoring(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [])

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
        sessionNotice,
        login,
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
