import { useState } from 'react'
import { useAuthStore } from '../store/authStore'
import client from '../api/client'

export function useAuth() {
  const { setAuth, logout, isAuthenticated } = useAuthStore()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const login = async (username: string, password: string) => {
    setLoading(true)
    setError(null)
    try {
      const res = await client.post<{ access_token: string }>('/auth/login', { username, password })
      setAuth(res.data.access_token, username)
      return true
    } catch {
      setError('Falscher Benutzername oder Passwort')
      return false
    } finally {
      setLoading(false)
    }
  }

  return { login, logout, isAuthenticated, loading, error }
}
