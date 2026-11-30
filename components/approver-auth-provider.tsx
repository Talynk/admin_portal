"use client"

import { createContext, useContext, useState, useEffect, ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { apiClient } from '@/lib/api-client'

interface Approver {
  id: string
  email: string
  username?: string
  first_name?: string
  last_name?: string
  phone_number?: string
  status: string
  role: 'approver'
  permissions?: string[]
}

interface ApproverAuthContextType {
  approver: Approver | null
  isLoading: boolean
  login: (loginValue: string, password: string, loginType?: 'email' | 'username') => Promise<boolean>
  logout: () => void
  /**
   * Re-fetches this approver's own profile (permissions included) from the
   * server and updates both state and the cached localStorage snapshot.
   * The snapshot is otherwise only written at login, so an approver whose
   * admin grants them a new permission (e.g. shadow_ban) mid-session would
   * stay stuck with their stale, pre-grant permissions until they happened
   * to log out and back in. Call this wherever a permission-gated action is
   * about to be shown, not just on mount, so it also catches a grant made
   * while this tab/device was already open.
   */
  refreshApprover: () => Promise<void>
}

const ApproverAuthContext = createContext<ApproverAuthContextType | undefined>(undefined)

export function ApproverAuthProvider({ children }: { children: ReactNode }) {
  const [approver, setApprover] = useState<Approver | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const router = useRouter()

  useEffect(() => {
    // Check for existing approver session
    const token = localStorage.getItem('talentix_approver_token')
    const approverData = localStorage.getItem('talentix_approver_user')

    if (token && approverData) {
      try {
        const parsedApprover = JSON.parse(approverData)
        setApprover(parsedApprover)
        // Set token in API client
        apiClient.setApproverToken(token)
        apiClient.refreshApproverToken()
        // The cached snapshot is only as fresh as this approver's last
        // login -- refresh it now so a permission grant made since then
        // (e.g. shadow_ban) takes effect without forcing a re-login.
        void refreshApprover()
      } catch (error) {
        // Invalid approver data, clear storage
        localStorage.removeItem('talentix_approver_token')
        localStorage.removeItem('talentix_approver_refresh_token')
        localStorage.removeItem('talentix_approver_user')
      }
    }

    setIsLoading(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const refreshApprover = async () => {
    const res = await apiClient.getApproverProfile()
    // Logout may have run while this request was in flight -- don't
    // resurrect a session (and rewrite localStorage) the approver just
    // cleared.
    if (typeof window !== 'undefined' && !localStorage.getItem('talentix_approver_token')) {
      return
    }
    if (res.success && res.data?.user) {
      const user = res.data.user
      setApprover((prev) => {
        const next: Approver = {
          id: user.id,
          email: user.email,
          username: user.username,
          first_name: user.first_name ?? prev?.first_name,
          last_name: user.last_name ?? prev?.last_name,
          phone_number: user.phone_number ?? prev?.phone_number,
          status: user.status,
          role: 'approver',
          permissions: user.permissions || [],
        }
        if (typeof window !== 'undefined') {
          localStorage.setItem('talentix_approver_user', JSON.stringify(next))
        }
        return next
      })
    }
    // A failed refresh (network blip, transient 401) intentionally leaves
    // the existing cached session in place rather than logging the
    // approver out -- losing permissions on a hiccup would be worse than
    // briefly working from a stale snapshot.
  }

  const login = async (email: string, password: string): Promise<boolean> => {
    try {
      const response = await apiClient.approverLogin(email, password)
      
      if (response.success && response.data) {
        const { accessToken, user } = response.data as { accessToken: string; user: any }
        const approverData: Approver = {
          id: user.id,
          email: user.email,
          username: user.username,
          first_name: user.first_name,
          last_name: user.last_name,
          phone_number: user.phone_number,
          status: user.status,
          role: 'approver',
          permissions: user.permissions,
        }
        setApprover(approverData)
        return true
      }
      return false
    } catch (error) {
      console.error('Approver login error:', error)
      return false
    }
  }

  const logout = () => {
    apiClient.approverLogout()
    setApprover(null)
    // Straight to the real login page -- `/approver/login` is only a
    // redirect shim (it immediately bounces to `/` itself), so going
    // through it here just adds an extra render/flash on every logout.
    // replace (not push) so logout doesn't leave the authenticated page
    // reachable via the back button.
    router.replace('/')
  }

  return (
    <ApproverAuthContext.Provider value={{ approver, isLoading, login, logout, refreshApprover }}>
      {children}
    </ApproverAuthContext.Provider>
  )
}

export function useApproverAuth() {
  const context = useContext(ApproverAuthContext)
  if (context === undefined) {
    throw new Error('useApproverAuth must be used within an ApproverAuthProvider')
  }
  return context
}
