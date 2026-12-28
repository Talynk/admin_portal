const BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'https://api.talentix.net/api'

interface ApiResponse<T> {
  success: boolean
  data?: T
  error?: string
  message?: string
}

interface ApiError {
  success: false
  error: string
  message?: string
  code?: string
  data?: unknown
}

interface PostReportThresholdPayload {
  post_report_suspend_threshold: number
}

class ApiClient {
  private baseURL: string
  private token: string | null = null

  constructor(baseURL: string) {
    this.baseURL = baseURL
    if (typeof window !== 'undefined') {
      this.token = localStorage.getItem('talentix_admin_token')
    }
  }

  setToken(token: string) {
    this.token = token
  }

  setApproverToken(token: string) {
    this.token = token
  }

  refreshToken() {
    if (typeof window !== 'undefined') {
      this.token = localStorage.getItem('talentix_admin_token')
    }
  }

  refreshApproverToken() {
    if (typeof window !== 'undefined') {
      this.token = localStorage.getItem('talentix_approver_token')
    }
  }

  private async request<T>(
    endpoint: string,
    // `skipAuth` is for the endpoints reached before a session exists: login and
    // approver onboarding, where the emailed token is itself the credential.
    options: RequestInit & { skipAuth?: boolean } = {}
  ): Promise<ApiResponse<T> | ApiError> {
    const { skipAuth, ...fetchOptions } = options
    const url = `${this.baseURL}${endpoint}`
    
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(fetchOptions.headers as Record<string, string>),
    }

    // Check for approver token for approver routes, otherwise use admin token
    let token = this.token
    if (typeof window !== 'undefined' && endpoint.startsWith('/approver/')) {
      const approverToken = localStorage.getItem('talentix_approver_token')
      if (approverToken) {
        token = approverToken
      } else {
        // If no approver token but endpoint is approver route, refresh
        this.refreshApproverToken()
        token = this.token
      }
    } else {
      // For non-approver routes, use admin token
      // Always refresh from localStorage to ensure we have the latest token
      if (typeof window !== 'undefined') {
        const adminToken = localStorage.getItem('talentix_admin_token')
        if (adminToken) {
          token = adminToken
          this.token = adminToken // Update internal state
        } else {
          this.refreshToken()
          token = this.token
        }
      } else {
        this.refreshToken()
        token = this.token
      }
    }

    if (!token && !skipAuth) {
      return {
        success: false,
        error: 'No authentication token found. Please log in again.',
      }
    }

    if (token) {
      headers.Authorization = `Bearer ${token}`
    }

    try {
      const response = await fetch(url, {
        ...fetchOptions,
        headers,
      })

      const data = await response.json()

      if (!response.ok) {
        // Handle 401 Unauthorized - token expired or invalid. Never bounce the
        // pre-session pages, or a failed login would reload itself.
        if (response.status === 401 && !skipAuth) {
          // Must match the role whose token actually failed, or the other
          // role's stale token/user cache is left in place and the next page
          // load re-enters the dashboard with a dead token, 401s again, and
          // loops (the aborted sibling requests from that reload also surface
          // as misleading "Failed to fetch" errors alongside this one).
          if (endpoint.startsWith('/approver/')) {
            this.approverLogout()
          } else {
            this.logout()
          }
          if (typeof window !== 'undefined') {
            window.location.href = '/'
          }
        }
        
        // Handle 403 Forbidden - token might be expired or user doesn't have permission
        if (response.status === 403) {
          // Try refreshing token and retry once
          if (typeof window !== 'undefined' && !skipAuth && !endpoint.startsWith('/approver/')) {
            const adminToken = localStorage.getItem('talentix_admin_token')
            if (adminToken && adminToken !== this.token) {
              // Token was updated, retry the request
              this.token = adminToken
              headers.Authorization = `Bearer ${adminToken}`
              
              const retryResponse = await fetch(url, {
                ...fetchOptions,
                headers,
              })
              
              const retryData = await retryResponse.json()
              
              if (retryResponse.ok) {
                // Some list endpoints (e.g. challenge ranking/winners) return
                // pagination/max_winners/etc as siblings of `data`, not nested
                // inside it — forward them instead of silently dropping them.
                const { data: retryInnerData, message: _retryMsg, status: _retryStatus, ...retrySiblings } = retryData
                return {
                  success: true,
                  data: retryInnerData || retryData,
                  message: retryData.message,
                  ...retrySiblings,
                }
              }
            }
          }
          
          // If retry failed or not applicable, return error
          return {
            success: false,
            error: data.error || data.message || 'Access forbidden. Your token may have expired or you may not have permission to perform this action. Please try logging in again.',
            message: data.message,
            code: data.code,
            data: data.data,
          }
        }
        
        return {
          success: false,
          error: data.error || data.message || `HTTP ${response.status}`,
          message: data.message,
          code: data.code,
          data: data.data,
        }
      }

      // Some list endpoints (e.g. challenge ranking/winners) return
      // pagination/max_winners/ordered_by/winners_confirmed_at as siblings of
      // `data`, not nested inside it — forward them instead of silently
      // dropping them, since callers rely on both shapes.
      const { data: innerData, message: _msg, status: _status, ...siblings } = data
      return {
        success: true,
        data: innerData || data,
        message: data.message,
        ...siblings,
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Network error',
      }
    }
  }

  // Authentication
  async login(email: string, password: string) {
    const response = await this.request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, role: 'admin' }),
      skipAuth: true,
    })

    if (response.success && response.data) {
      // Store token and user data
      const { accessToken, user } = response.data as { accessToken: string; user: any }
      this.setToken(accessToken)
      if (typeof window !== 'undefined') {
        localStorage.setItem('talentix_admin_token', accessToken)
        localStorage.setItem('talentix_admin_user', JSON.stringify(user))
      }
    }

    return response
  }

  // Unified login - tries both admin and approver, returns role info
  async unifiedLogin(email: string, password: string) {
    const url = `${this.baseURL}/auth/login`
    
    // Try admin login first
    try {
      const adminResponse = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password, role: 'admin' }),
      })

      const adminData = await adminResponse.json()

      if (adminResponse.ok && adminData.status === 'success' && adminData.data) {
        const { accessToken, token, user } = adminData.data
        const accessTokenValue = accessToken || token
        const role = user?.role || 'admin'
        
        if (role === 'admin' && accessTokenValue) {
          this.setToken(accessTokenValue)
          if (typeof window !== 'undefined') {
            localStorage.setItem('talentix_admin_token', accessTokenValue)
            localStorage.setItem('talentix_admin_user', JSON.stringify(user))
          }
          return { success: true, role: 'admin', data: adminData.data }
        }
      }
    } catch (error) {
      // Continue to try approver login
    }

    // Try approver login
    try {
      const approverResponse = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password, role: 'approver' }),
      })

      const approverData = await approverResponse.json()

      if (approverResponse.ok && approverData.status === 'success' && approverData.data) {
        const { accessToken, token, refreshToken, user, approver } = approverData.data
        const accessTokenValue = accessToken || token
        const userData = user || approver
        
        if (accessTokenValue) {
          this.setApproverToken(accessTokenValue)
          if (typeof window !== 'undefined') {
            localStorage.setItem('talentix_approver_token', accessTokenValue)
            if (refreshToken) {
              localStorage.setItem('talentix_approver_refresh_token', refreshToken)
            }
            if (userData) {
              localStorage.setItem('talentix_approver_user', JSON.stringify(userData))
            }
          }
          return { success: true, role: 'approver', data: approverData.data }
        }
      }
    } catch (error) {
      // Both failed
    }

    return { success: false, error: 'Invalid credentials' }
  }

  async logout() {
    this.token = null
    if (typeof window !== 'undefined') {
      localStorage.removeItem('talentix_admin_token')
      localStorage.removeItem('talentix_admin_user')
    }
  }

  approverLogout() {
    this.token = null
    if (typeof window !== 'undefined') {
      localStorage.removeItem('talentix_approver_token')
      localStorage.removeItem('talentix_approver_refresh_token')
      localStorage.removeItem('talentix_approver_user')
    }
  }

  // User Management Endpoints
  async getUsers(params?: {
    page?: number
    limit?: number
    search?: string
    status?: string
    role?: string
    country_id?: number
    sort?: string
    order?: 'asc' | 'desc'
    verified?: boolean
    has_posts?: boolean
    date_from?: string
    date_to?: string
    suspended?: boolean
  }) {
    const queryParams = new URLSearchParams()
    const page = typeof params?.page === 'number' && params.page >= 1 ? params.page : 1
    const limit = typeof params?.limit === 'number' && params.limit >= 1 && params.limit <= 100 ? params.limit : 20
    queryParams.append('page', String(page))
    queryParams.append('limit', String(limit))

    const search = typeof params?.search === 'string' ? params.search.trim().replace(/\s+/g, ' ') : ''
    if (search.length > 0) {
      queryParams.append('search', search)
      queryParams.append('q', search)
    }
    if (typeof params?.status === 'string' && params.status.trim().length > 0) {
      queryParams.append('status', params.status.trim())
    }
    if (typeof params?.role === 'string' && params.role.trim().length > 0) {
      queryParams.append('role', params.role.trim())
    }
    if (typeof params?.country_id === 'number' && !Number.isNaN(params.country_id)) {
      queryParams.append('country_id', String(params.country_id))
    }
    if (typeof params?.sort === 'string' && params.sort.trim().length > 0) {
      queryParams.append('sort', params.sort.trim())
    }
    if (params?.order === 'asc' || params?.order === 'desc') {
      queryParams.append('order', params.order)
    }
    if (typeof params?.verified === 'boolean') {
      queryParams.append('verified', params.verified ? '1' : '0')
    }
    if (typeof params?.has_posts === 'boolean') {
      queryParams.append('has_posts', params.has_posts ? '1' : '0')
    }
    const dateFrom = typeof params?.date_from === 'string' && params.date_from.trim().length > 0 ? params.date_from.trim() : undefined
    const dateTo = typeof params?.date_to === 'string' && params.date_to.trim().length > 0 ? params.date_to.trim() : undefined
    if (dateFrom) {
      queryParams.append('date_from', dateFrom)
      queryParams.append('dateFrom', dateFrom)
    }
    if (dateTo) {
      queryParams.append('date_to', dateTo)
      queryParams.append('dateTo', dateTo)
    }
    if (typeof params?.suspended === 'boolean') {
      queryParams.append('suspended', params.suspended ? '1' : '0')
    }

    const queryString = queryParams.toString()
    return this.request(`/admin/users${queryString ? `?${queryString}` : ''}`)
  }

  async getUserById(userId: string) {
    return this.request(`/admin/users/${userId}`)
  }

  async getDevices(params?: {
    page?: number
    limit?: number
    fingerprint?: string
    claimed?: boolean
    activeSinceDays?: number
  }) {
    const queryParams = new URLSearchParams()
    const page = typeof params?.page === 'number' && params.page >= 1 ? params.page : 1
    const limit = typeof params?.limit === 'number' && params.limit >= 1 && params.limit <= 100 ? params.limit : 20
    queryParams.append('page', String(page))
    queryParams.append('limit', String(limit))

    if (typeof params?.fingerprint === 'string' && params.fingerprint.trim().length > 0) {
      queryParams.append('fingerprint', params.fingerprint.trim())
    }
    if (typeof params?.claimed === 'boolean') {
      queryParams.append('claimed', params.claimed ? 'true' : 'false')
    }
    if (typeof params?.activeSinceDays === 'number' && params.activeSinceDays > 0) {
      queryParams.append('activeSinceDays', String(params.activeSinceDays))
    }

    const queryString = queryParams.toString()
    return this.request(`/admin/devices${queryString ? `?${queryString}` : ''}`)
  }

  async getAppVersionStats(params?: { activeSinceDays?: number }) {
    const queryParams = new URLSearchParams()
    if (typeof params?.activeSinceDays === 'number' && params.activeSinceDays > 0) {
      queryParams.append('activeSinceDays', String(params.activeSinceDays))
    }
    const queryString = queryParams.toString()
    return this.request(`/admin/stats/app-versions${queryString ? `?${queryString}` : ''}`)
  }

  async createUser(userData: {
    username: string
    email: string
    fullName: string
    role?: string
  }) {
    return this.request('/admin/users', {
      method: 'POST',
      body: JSON.stringify(userData),
    })
  }

  async updateUser(userId: string, userData: {
    username?: string
    email?: string
    fullName?: string
    role?: string
    status?: string
    verified?: boolean
  }) {
    return this.request(`/admin/users/${userId}`, {
      method: 'PUT',
      body: JSON.stringify(userData),
    })
  }

  // There is no DELETE /admin/users/:id route on the backend — account
  // deletion is a status transition through the same manage-account endpoint
  // as suspend/unsuspend/freeze.
  async deleteUser(userId: string, reason?: string) {
    return this.request('/admin/accounts/manage', {
      method: 'POST',
      body: JSON.stringify({ id: userId, action: 'delete', reason }),
    })
  }

  async suspendUser(userId: string, reason?: string) {
    return this.request('/admin/accounts/manage', {
      method: 'POST',
      body: JSON.stringify({ id: userId, action: 'suspend', reason }),
    })
  }

  async freezeUser(userId: string, reason?: string) {
    return this.request('/admin/accounts/manage', {
      method: 'POST',
      body: JSON.stringify({ id: userId, action: 'freeze', reason }),
    })
  }

  async unsuspendUser(userId: string, reason?: string) {
    return this.request('/admin/accounts/manage', {
      method: 'POST',
      body: JSON.stringify({ id: userId, action: 'unsuspend', reason }),
    })
  }

  async activateUser(userId: string, reason?: string) {
    return this.request('/admin/accounts/manage', {
      method: 'POST',
      body: JSON.stringify({ id: userId, action: 'reactivate', reason }),
    })
  }

  async getUserStats(params?: {
    period?: '7d' | '30d' | '90d' | '1y'
  }) {
    const queryParams = new URLSearchParams()
    if (params?.period) queryParams.append('period', params.period)

    const queryString = queryParams.toString()
    return this.request(`/admin/users/stats${queryString ? `?${queryString}` : ''}`)
  }

  async getUserAnalytics(userId: string) {
    return this.request(`/admin/users/${userId}/analytics`)
  }

  async getUserActivity(userId: string, params?: { frame?: string }) {
    const queryParams = new URLSearchParams()
    if (params?.frame) queryParams.append('frame', params.frame)
    const queryString = queryParams.toString()
    return this.request(`/admin/users/${userId}/activity${queryString ? `?${queryString}` : ''}`)
  }

  async getUserPosts(userId: string, params?: {
    page?: number
    limit?: number
    status?: string
    sort?: string
    frame?: string
  }) {
    const queryParams = new URLSearchParams()
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())
    if (params?.status) queryParams.append('status', params.status)
    if (params?.sort) queryParams.append('sort', params.sort)
    if (params?.frame) queryParams.append('frame', params.frame)
    const queryString = queryParams.toString()
    return this.request(`/admin/users/${userId}/posts${queryString ? `?${queryString}` : ''}`)
  }

  async getUserPostsEngagement(userId: string, params?: { frame?: string }) {
    const queryParams = new URLSearchParams()
    if (params?.frame) queryParams.append('frame', params.frame)
    const queryString = queryParams.toString()
    return this.request(`/admin/users/${userId}/posts/engagement${queryString ? `?${queryString}` : ''}`)
  }

  async getSuspendedUsers(params?: { page?: number; limit?: number; sort?: string }) {
    const queryParams = new URLSearchParams()
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())
    if (params?.sort) queryParams.append('sort', params.sort)
    const queryString = queryParams.toString()
    return this.request(`/admin/users/suspended${queryString ? `?${queryString}` : ''}`)
  }

  async getUserSessions(userId: string) {
    return this.request(`/admin/users/${userId}/sessions`)
  }

  async revokeUserSession(userId: string, sessionId: string) {
    return this.request(`/admin/users/${userId}/sessions/${sessionId}/revoke`, {
      method: 'POST',
    })
  }

  async adminSearch(params: {
    q: string
    type?: 'all' | 'users' | 'posts' | 'challenges'
    page?: number
    limit?: number
    status?: string
    dateFrom?: string
    dateTo?: string
    hasReports?: string
    suspended?: string
  }) {
    const queryParams = new URLSearchParams()
    const qNorm = typeof params.q === 'string' ? params.q.trim().replace(/\s+/g, ' ') : ''
    if (qNorm) queryParams.append('q', qNorm)
    if (params?.type) queryParams.append('type', params.type)
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())
    if (params?.status) queryParams.append('status', params.status)
    if (params?.dateFrom) queryParams.append('dateFrom', params.dateFrom)
    if (params?.dateTo) queryParams.append('dateTo', params.dateTo)
    if (params?.hasReports) queryParams.append('hasReports', params.hasReports)
    if (params?.suspended) queryParams.append('suspended', params.suspended)
    const queryString = queryParams.toString()
    return this.request(`/admin/search?${queryString}`)
  }

  // Challenge Management Endpoints
  async getChallenges(params?: {
    page?: number
    limit?: number
    search?: string
    status?: 'pending' | 'approved' | 'active' | 'rejected' | 'ended' | 'stopped'
  }) {
    const queryParams = new URLSearchParams()
    const page = typeof params?.page === 'number' && params.page >= 1 ? params.page : 1
    const limit = typeof params?.limit === 'number' && params.limit >= 1 && params.limit <= 100 ? params.limit : 20
    queryParams.append('page', String(page))
    queryParams.append('limit', String(limit))
    const searchNorm = typeof params?.search === 'string' ? params.search.trim().replace(/\s+/g, ' ') : ''
    if (searchNorm.length > 0) {
      queryParams.append('q', searchNorm)
      queryParams.append('search', searchNorm)
    }
    if (params?.status) queryParams.append('status', params.status)

    const queryString = queryParams.toString()
    return this.request(`/admin/challenges${queryString ? `?${queryString}` : ''}`)
  }

  async getPendingChallenges(params?: {
    page?: number
    limit?: number
  }) {
    const queryParams = new URLSearchParams()
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())

    const queryString = queryParams.toString()
    return this.request(`/admin/challenges/pending${queryString ? `?${queryString}` : ''}`)
  }

  async getChallengeDashboardStats() {
    return this.request('/admin/challenges/dashboard/stats')
  }

  async getChallengeGrowthAnalytics(params?: {
    days?: number
  }) {
    const queryParams = new URLSearchParams()
    if (params?.days) queryParams.append('days', params.days.toString())

    const queryString = queryParams.toString()
    return this.request(`/admin/challenges/growth-analytics${queryString ? `?${queryString}` : ''}`)
  }

  async getChallengeById(challengeId: string) {
    return this.request(`/admin/challenges/${challengeId}`)
  }

  async getChallengeAnalytics(challengeId: string, params?: {
    days?: number
  }) {
    const queryParams = new URLSearchParams()
    if (params?.days) queryParams.append('days', params.days.toString())

    const queryString = queryParams.toString()
    return this.request(`/admin/challenges/${challengeId}/analytics${queryString ? `?${queryString}` : ''}`)
  }

  async approveChallenge(challengeId: string) {
    return this.request(`/admin/challenges/${challengeId}/approve`, {
      method: 'PUT',
    })
  }

  async rejectChallenge(challengeId: string, reason?: string) {
    return this.request(`/admin/challenges/${challengeId}/reject`, {
      method: 'PUT',
      body: JSON.stringify({ reason }),
    })
  }

  async stopChallenge(challengeId: string) {
    return this.request(`/admin/challenges/${challengeId}/stop`, {
      method: 'PUT',
    })
  }

  /** Approved → active immediately; active is idempotent (200). See ADMIN_CHALLENGE_SCHEDULE_AND_START.md */
  async startChallengeNow(challengeId: string) {
    return this.request(`/admin/challenges/${challengeId}/start-now`, {
      method: 'PUT',
    })
  }

  /** Update start_date and/or end_date (ISO 8601). Allowed for approved | active only. */
  async updateChallengeDates(
    challengeId: string,
    body: { start_date?: string; end_date?: string }
  ) {
    const payload: Record<string, string> = {}
    if (body.start_date != null && body.start_date !== '') payload.start_date = body.start_date
    if (body.end_date != null && body.end_date !== '') payload.end_date = body.end_date
    return this.request(`/admin/challenges/${challengeId}/dates`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    })
  }

  async reorderChallengeWinners(challengeId: string, orderedChallengePostIds: string[]) {
    return this.request(`/admin/challenges/${challengeId}/winners/reorder`, {
      method: 'PUT',
      body: JSON.stringify({ orderedChallengePostIds }),
    })
  }

  async confirmChallengeWinners(challengeId: string) {
    return this.request(`/admin/challenges/${challengeId}/winners/confirm`, {
      method: 'PUT',
    })
  }

  async getChallengeAggregatedWinners(challengeId: string, params?: { page?: number; limit?: number }) {
    const queryParams = new URLSearchParams()
    if (params?.page != null) queryParams.append('page', params.page.toString())
    if (params?.limit != null) queryParams.append('limit', params.limit.toString())
    const queryString = queryParams.toString()
    return this.request(
      `/admin/challenges/${challengeId}/winners/aggregated${queryString ? `?${queryString}` : ''}`
    )
  }

  async updateChallengeWinnersConfig(challengeId: string, body: { maxWinners: number | null }) {
    return this.request(`/admin/challenges/${challengeId}/winners/config`, {
      method: 'PUT',
      body: JSON.stringify(body),
    })
  }

  async getChallengeParticipantsRanking(
    challengeId: string,
    params?: { page?: number; limit?: number; search?: string }
  ) {
    const queryParams = new URLSearchParams()
    if (params?.page != null) queryParams.append('page', params.page.toString())
    if (params?.limit != null) queryParams.append('limit', params.limit.toString())
    const searchNorm = typeof params?.search === 'string' ? params.search.trim().replace(/\s+/g, ' ') : ''
    if (searchNorm.length > 0) {
      queryParams.append('search', searchNorm)
      queryParams.append('q', searchNorm)
    }
    const queryString = queryParams.toString()
    return this.request(
      `/admin/challenges/${challengeId}/participants/ranking${queryString ? `?${queryString}` : ''}`
    )
  }

  /** Public endpoint: all posts that user submitted to this challenge. Use for "View this participant's submissions". */
  async getChallengeParticipantPosts(challengeId: string, userId: string) {
    return this.request(`/challenges/${challengeId}/participants/${userId}/posts`)
  }

  async updateChallengeModerationMode(challengeId: string, moderation_mode: 'open' | 'moderated') {
    return this.request(`/admin/challenges/${challengeId}/moderation-mode`, {
      method: 'PUT',
      body: JSON.stringify({ moderation_mode }),
    })
  }

  async restoreChallenge(challengeId: string) {
    return this.request(`/admin/challenges/${challengeId}/restore`, {
      method: 'PUT',
    })
  }

  /** Permanently deletes a cancelled (rejected/stopped) challenge. Reject or stop it first otherwise. */
  async deleteChallenge(challengeId: string) {
    return this.request(`/admin/challenges/${challengeId}`, {
      method: 'DELETE',
    })
  }

  /**
   * Permanently deletes up to 100 cancelled challenges at once. Ids that
   * aren't rejected/stopped (or don't exist) are skipped, not errored — the
   * response's `results` says which were deleted vs. skipped and why.
   */
  async bulkDeleteChallenges(challengeIds: string[]) {
    return this.request('/admin/challenges/bulk-delete', {
      method: 'POST',
      body: JSON.stringify({ challengeIds }),
    })
  }

  async getChallengePendingPosts(
    challengeId: string,
    params?: { page?: number; limit?: number }
  ) {
    const queryParams = new URLSearchParams()
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())
    const queryString = queryParams.toString()
    return this.request(
      `/admin/challenges/${challengeId}/pending-posts${queryString ? `?${queryString}` : ''}`
    )
  }

  async getAdminPendingPosts(params?: {
    page?: number
    limit?: number
    challenge_id?: string
    challenge_only?: boolean
    moderation_mode?: 'open' | 'moderated'
  }) {
    const queryParams = new URLSearchParams()
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())
    if (params?.challenge_id) queryParams.append('challenge_id', params.challenge_id)
    if (params?.challenge_only) queryParams.append('challenge_only', 'true')
    if (params?.moderation_mode) queryParams.append('moderation_mode', params.moderation_mode)
    const queryString = queryParams.toString()
    return this.request(`/admin/posts/pending${queryString ? `?${queryString}` : ''}`)
  }

  async getAdminPendingDocuments(params?: { page?: number; limit?: number }) {
    const queryParams = new URLSearchParams()
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())
    const queryString = queryParams.toString()
    return this.request(
      `/admin/challenges/pending-documents${queryString ? `?${queryString}` : ''}`
    )
  }

  async getChallengePendingDocuments(
    challengeId: string,
    params?: { page?: number; limit?: number }
  ) {
    const queryParams = new URLSearchParams()
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())
    const queryString = queryParams.toString()
    return this.request(
      `/admin/challenges/${challengeId}/pending-documents${queryString ? `?${queryString}` : ''}`
    )
  }

  async approveParticipantDocument(challengeId: string, userId: string) {
    return this.request(
      `/admin/challenges/${challengeId}/participants/${userId}/document/approve`,
      { method: 'PUT' }
    )
  }

  async rejectParticipantDocument(challengeId: string, userId: string, reason?: string) {
    return this.request(
      `/admin/challenges/${challengeId}/participants/${userId}/document/reject`,
      {
        method: 'PUT',
        body: JSON.stringify(reason ? { reason } : {}),
      }
    )
  }

  // Ads Management Endpoints
  async createAdUploadSession(title?: string, description?: string, mimeType?: string) {
    const body: Record<string, unknown> = {
      title: title || 'Ad',
      description: description || '',
    }
    if (mimeType) {
      body.mimeType = mimeType
    }
    return this.request('/admin/ads/create-upload', {
      method: 'POST',
      body: JSON.stringify(body),
    })
  }

  async completeAdUpload(postId: string) {
    return this.request('/admin/ads/upload-complete', {
      method: 'POST',
      body: JSON.stringify({ postId }),
    })
  }

  async getAds(params?: { page?: number; limit?: number; search?: string }) {
    const queryParams = new URLSearchParams()
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())
    const searchNorm = typeof params?.search === 'string' ? params.search.trim().replace(/\s+/g, ' ') : ''
    if (searchNorm) {
      queryParams.append('q', searchNorm)
      queryParams.append('search', searchNorm)
    }
    const queryString = queryParams.toString()
    return this.request(`/admin/ads${queryString ? `?${queryString}` : ''}`)
  }

  async getAdById(adId: string) {
    return this.request(`/admin/ads/${adId}`)
  }

  async updateAd(adId: string, data: { title?: string; description?: string; status?: 'active' | 'suspended' }) {
    return this.request(`/admin/ads/${adId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    })
  }

  async deleteAd(adId: string) {
    return this.request(`/admin/ads/${adId}`, {
      method: 'DELETE',
    })
  }

  // Instrumental library (admin)
  async createInstrumentalUploadSession(mimeType: string) {
    return this.request('/admin/instrumentals/create-upload', {
      method: 'POST',
      body: JSON.stringify({ mimeType }),
    })
  }

  async completeInstrumentalUpload(data: {
    title: string
    artistCredit?: string
    genre?: string
    categoryId?: number
    bpm?: number
    durationSec?: number
    licenseType?: 'commissioned' | 'cc0' | 'licensed' | 'ai_generated'
    licenseSource?: string
    attributionText?: string
    coverArtUrl?: string
    previewUrl?: string
  }) {
    return this.request('/admin/instrumentals/upload-complete', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  // Uploads the audio file straight to our own server (not R2 directly), so
  // it works even when the R2 bucket's CORS policy doesn't allow a browser
  // PUT. Uses XHR instead of `request()` for upload-progress events and
  // because the body is FormData, not JSON.
  async uploadInstrumentalDirect(
    file: File,
    data: {
      title: string
      artistCredit?: string
      genre?: string
      categoryId: number
      bpm?: number
      durationSec?: number
      licenseType?: 'commissioned' | 'cc0' | 'licensed' | 'ai_generated'
      licenseSource?: string
      attributionText?: string
      coverArtUrl?: string
      previewUrl?: string
    },
    onProgress?: (percent: number) => void
  ): Promise<ApiResponse<unknown> | ApiError> {
    const token = typeof window !== 'undefined' ? localStorage.getItem('talentix_admin_token') : this.token

    const form = new FormData()
    form.append('file', file)
    Object.entries(data).forEach(([key, value]) => {
      if (value !== undefined && value !== null) form.append(key, String(value))
    })

    return new Promise((resolve) => {
      const xhr = new XMLHttpRequest()
      xhr.upload.addEventListener('progress', (e) => {
        if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100))
      })
      xhr.addEventListener('load', () => {
        let parsed: any = null
        try {
          parsed = JSON.parse(xhr.responseText)
        } catch {
          // ignore — handled by the null check below
        }
        if (xhr.status >= 200 && xhr.status < 300 && parsed) {
          resolve({ success: true, data: parsed.data, message: parsed.message })
        } else {
          resolve({
            success: false,
            error: parsed?.error || parsed?.message || `HTTP ${xhr.status}`,
          })
        }
      })
      xhr.addEventListener('error', () => resolve({ success: false, error: 'Upload failed' }))
      xhr.open('POST', `${this.baseURL}/admin/instrumentals/upload`)
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`)
      xhr.send(form)
    })
  }

  async getInstrumentals(params?: { page?: number; limit?: number; status?: string; search?: string; licenseType?: string; categoryId?: number }) {
    const queryParams = new URLSearchParams()
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())
    if (params?.status) queryParams.append('status', params.status)
    if (params?.search) queryParams.append('search', params.search)
    if (params?.licenseType) queryParams.append('licenseType', params.licenseType)
    if (params?.categoryId) queryParams.append('categoryId', params.categoryId.toString())
    const queryString = queryParams.toString()
    return this.request(`/admin/instrumentals${queryString ? `?${queryString}` : ''}`)
  }

  async updateInstrumental(
    instrumentalId: string,
    data: Partial<{
      title: string
      artistCredit: string
      genre: string
      categoryId: number
      bpm: number
      status: 'active' | 'retired'
    }>
  ) {
    return this.request(`/admin/instrumentals/${instrumentalId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    })
  }

  async retireInstrumental(instrumentalId: string) {
    return this.request(`/admin/instrumentals/${instrumentalId}`, {
      method: 'DELETE',
    })
  }

  async bulkRetireInstrumentals(target: { ids: string[] } | { all: true }) {
    return this.request(`/admin/instrumentals/bulk-retire`, {
      method: 'POST',
      body: JSON.stringify(target),
    })
  }

  async bulkReactivateInstrumentals(target: { ids: string[] } | { all: true }) {
    return this.request(`/admin/instrumentals/bulk-reactivate`, {
      method: 'POST',
      body: JSON.stringify(target),
    })
  }

  // Category tree (public endpoint, used here to pick a genre for an instrumental)
  async getCategories() {
    return this.request('/categories')
  }

  // Posts Management Endpoints
  async getPosts(params?: {
    page?: number
    limit?: number
    search?: string
    status?: string
    sort?: 'newest' | 'oldest' | 'most_liked' | 'most_viewed' | 'most_reported'
    userId?: string
    flagged?: boolean
    featured?: boolean
    frozen?: boolean
    shadowBanned?: boolean
    category?: string
  }) {
    const queryParams = new URLSearchParams()
    const page = typeof params?.page === 'number' && params.page >= 1 ? params.page : 1
    const limit = typeof params?.limit === 'number' && params.limit >= 1 && params.limit <= 100 ? params.limit : 20
    queryParams.append('page', String(page))
    queryParams.append('limit', String(limit))
    const searchNorm = typeof params?.search === 'string' ? params.search.trim().replace(/\s+/g, ' ') : ''
    if (searchNorm.length > 0) {
      queryParams.append('q', searchNorm)
      queryParams.append('search', searchNorm)
    }
    if (params?.status) queryParams.append('status', params.status)
    if (params?.sort) queryParams.append('sort', params.sort)
    if (params?.userId) queryParams.append('userId', params.userId)
    if (params?.shadowBanned !== undefined) queryParams.append('shadowBanned', params.shadowBanned.toString())
    if (params?.flagged !== undefined) queryParams.append('flagged', params.flagged.toString())
    if (params?.featured !== undefined) queryParams.append('featured', params.featured.toString())
    if (params?.frozen !== undefined) queryParams.append('frozen', params.frozen.toString())
    if (params?.category) queryParams.append('category', params.category)

    const queryString = queryParams.toString()
    return this.request(`/admin/posts/all${queryString ? `?${queryString}` : ''}`)
  }

  async getPostsProcessing(params?: { limit?: number; status?: string }) {
    const queryParams = new URLSearchParams()
    if (params?.limit) queryParams.append('limit', params.limit.toString())
    if (params?.status) queryParams.append('status', params.status)
    const queryString = queryParams.toString()
    return this.request(`/admin/posts/processing${queryString ? `?${queryString}` : ''}`)
  }

  async getVideoPipelineStats() {
    return this.request('/admin/posts/processing/stats')
  }

  async recoverAllVideoProcessing(body: { dryRun?: boolean; limit?: number } = { dryRun: true }) {
    return this.request('/admin/posts/processing/recover-all', {
      method: 'POST',
      body: JSON.stringify(body),
    })
  }

  async reconcileVideoProcessingFromCdn(body: { dryRun?: boolean; limit?: number } = { dryRun: true }) {
    return this.request('/admin/posts/processing/reconcile-from-cdn', {
      method: 'POST',
      body: JSON.stringify(body),
    })
  }

  async requeueStuckVideoProcessing(body: { dryRun?: boolean; limit?: number } = { dryRun: true }) {
    return this.request('/admin/posts/processing/requeue-stuck', {
      method: 'POST',
      body: JSON.stringify(body),
    })
  }

  async failStaleVideoUploads(body: {
    dryRun?: boolean
    olderThanMinutes?: number
    limit?: number
  } = { dryRun: true }) {
    return this.request('/admin/posts/upload-stale/fail', {
      method: 'POST',
      body: JSON.stringify(body),
    })
  }

  async getPostsAnalytics(params?: {
    page?: number
    limit?: number
    status?: 'all' | 'active' | 'draft' | 'suspended'
    sort?: 'newest' | 'oldest' | 'most_liked' | 'most_viewed' | 'most_reported'
  }) {
    const queryParams = new URLSearchParams()
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())
    if (params?.status) queryParams.append('status', params.status)
    if (params?.sort) queryParams.append('sort', params.sort)

    const queryString = queryParams.toString()
    return this.request(`/admin/posts/analytics${queryString ? `?${queryString}` : ''}`)
  }

  async getPostById(postId: string) {
    return this.request(`/admin/posts/${postId}`)
  }

  async getPostAnalytics(postId: string) {
    return this.request(`/admin/posts/${postId}/analytics`)
  }

  async getPostEngagement(postId: string, params?: { frame?: string }) {
    const queryParams = new URLSearchParams()
    if (params?.frame) queryParams.append('frame', params.frame)
    const queryString = queryParams.toString()
    return this.request(`/admin/posts/${postId}/engagement${queryString ? `?${queryString}` : ''}`)
  }

  async updatePost(postId: string, postData: {
    title?: string
    description?: string
    status?: string
    featured?: boolean
    frozen?: boolean
    moderationNotes?: string
  }) {
    return this.request(`/admin/videos/${postId}`, {
      method: 'PUT',
      body: JSON.stringify(postData),
    })
  }

  async updatePostStatus(postId: string, status: 'active' | 'suspended' | 'draft', reason?: string) {
    return this.request(`/admin/posts/${postId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reason }),
    })
  }

  async deletePost(postId: string, reason?: string) {
    return this.request(`/admin/posts/${postId}`, {
      method: 'DELETE',
      ...(reason != null && reason !== '' ? { body: JSON.stringify({ reason }) } : {}),
    })
  }

  async suspendPost(postId: string, reason?: string) {
    return this.request(`/admin/posts/${postId}/suspend`, {
      method: 'PUT',
      body: JSON.stringify({ reason }),
    })
  }

  // PUT /admin/approve
  // Approve: { id|postId, status: "approved"|"active" } — never send rejectionReason.
  // Reject: { id|postId, status: "rejected"|"suspended", rejectionReason|notes } (required).
  async approvePost(postId: string, _notes?: string) {
    return this.request('/admin/approve', {
      method: 'PUT',
      body: JSON.stringify({
        id: postId,
        postId,
        status: 'approved',
      }),
    })
  }

  async rejectPost(postId: string, reason: string) {
    const rejectionReason = reason.trim()
    if (!rejectionReason) {
      return {
        success: false as const,
        error: 'Rejection reason is required',
      }
    }
    return this.request('/admin/approve', {
      method: 'PUT',
      body: JSON.stringify({
        id: postId,
        postId,
        status: 'rejected',
        rejectionReason,
        notes: rejectionReason,
      }),
    })
  }

  async getAdminFlaggedPosts(params?: { page?: number; limit?: number }) {
    const queryParams = new URLSearchParams()
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())
    const queryString = queryParams.toString()
    return this.request(`/admin/posts/flagged${queryString ? `?${queryString}` : ''}`)
  }

  async reviewAdminFlaggedPost(
    postId: string,
    action: 'approve' | 'reject',
    notes?: string
  ) {
    const body: { action: 'approve' | 'reject'; notes?: string } = { action }
    if (action === 'reject') {
      const trimmed = notes?.trim()
      if (!trimmed) {
        return {
          success: false as const,
          error: 'Notes are required when rejecting a flagged post',
        }
      }
      body.notes = trimmed
    } else if (notes?.trim()) {
      body.notes = notes.trim()
    }
    return this.request(`/admin/posts/${postId}/flagged/review`, {
      method: 'PUT',
      body: JSON.stringify(body),
    })
  }

  async freezePost(postId: string, reason?: string) {
    return this.request(`/admin/posts/${postId}/freeze`, {
      method: 'PUT',
      body: JSON.stringify({ reason }),
    })
  }

  async unfreezePost(postId: string, reason?: string) {
    return this.request(`/admin/posts/${postId}/unfreeze`, {
      method: 'PUT',
      body: JSON.stringify({ reason }),
    })
  }

  async setPostFeatured(postId: string, featured: boolean) {
    return this.request(`/admin/posts/${postId}/featured`, {
      method: 'PUT',
      body: JSON.stringify({ featured }),
    })
  }

  async setPostCategory(postId: string, categoryId: number) {
    return this.request(`/admin/posts/${postId}/category`, {
      method: 'PUT',
      body: JSON.stringify({ category_id: categoryId }),
    })
  }

  async getPostReports(postId: string) {
    return this.request(`/admin/posts/${postId}/reports`)
  }

  // Featured Posts Management (using new API endpoints)
  async getFeaturedPosts(params?: {
    page?: number
    limit?: number
    active?: boolean
  }) {
    const queryParams = new URLSearchParams()
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())
    if (params?.active !== undefined) queryParams.append('active', params.active.toString())

    const queryString = queryParams.toString()
    return this.request(`/featured/admin${queryString ? `?${queryString}` : ''}`)
  }

  async featurePost(postId: string, data?: {
    reason?: string
    expiresAt?: string
  }) {
    // Use the simpler alternative endpoint that directly updates is_featured flag
    // Note: This doesn't create a FeaturedPost entry or send notifications
    return this.request(`/admin/posts/${postId}/featured`, {
      method: 'PUT',
      body: JSON.stringify({ featured: true }),
    })
  }

  async unfeaturePost(postId: string) {
    // Use the simpler alternative endpoint that directly updates is_featured flag
    return this.request(`/admin/posts/${postId}/featured`, {
      method: 'PUT',
      body: JSON.stringify({ featured: false }),
    })
  }

  async shadowBanPost(postId: string, reason?: string) {
    return this.request(`/admin/posts/${postId}/shadow-ban`, {
      method: 'PUT',
      body: JSON.stringify({ shadow_banned: true, reason }),
    })
  }

  async unShadowBanPost(postId: string) {
    return this.request(`/admin/posts/${postId}/shadow-ban`, {
      method: 'PUT',
      body: JSON.stringify({ shadow_banned: false }),
    })
  }

  async shadowBanUser(userId: string, reason?: string) {
    return this.request(`/admin/users/${userId}/shadow-ban`, {
      method: 'PUT',
      body: JSON.stringify({ shadow_banned: true, reason }),
    })
  }

  async unShadowBanUser(userId: string) {
    return this.request(`/admin/users/${userId}/shadow-ban`, {
      method: 'PUT',
      body: JSON.stringify({ shadow_banned: false }),
    })
  }

  async setApproverPermissions(approverId: string, permissions: string[]) {
    return this.request(`/admin/approvers/${approverId}/permissions`, {
      method: 'PUT',
      body: JSON.stringify({ permissions }),
    })
  }

  async flagPost(postId: string, reason: string) {
    return this.request(`/admin/videos/${postId}/flag`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    })
  }

  async unflagPost(postId: string, reason?: string) {
    return this.request(`/admin/videos/${postId}/unflag`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    })
  }

  // Analytics Endpoints
  async getAnalytics(params?: {
    period?: '1h' | '1d' | '7d' | '1m' | '3m' | '1y'
    startDate?: string
    endDate?: string
    metric?: string
  }) {
    const queryParams = new URLSearchParams()
    if (params?.period) queryParams.append('period', params.period)
    if (params?.startDate) queryParams.append('startDate', params.startDate)
    if (params?.endDate) queryParams.append('endDate', params.endDate)
    if (params?.metric) queryParams.append('metric', params.metric)

    const queryString = queryParams.toString()
    return this.request(`/admin/analytics${queryString ? `?${queryString}` : ''}`)
  }

  async getDashboardStats(params?: {
    period?: '1h' | '1d' | '7d' | '1m' | '3m' | '1y'
  }) {
    const queryParams = new URLSearchParams()
    if (params?.period) queryParams.append('period', params.period)

    const queryString = queryParams.toString()
    return this.request(`/admin/dashboard/stats${queryString ? `?${queryString}` : ''}`)
  }

  async getDashboardActivity(params?: {
    limit?: number
  }) {
    const queryParams = new URLSearchParams()
    if (params?.limit) queryParams.append('limit', params.limit.toString())

    const queryString = queryParams.toString()
    return this.request(`/admin/dashboard/activity${queryString ? `?${queryString}` : ''}`)
  }

  async getContentManagementStats() {
    return this.request('/admin/content-management/stats')
  }

  // Activity Logs
  async getActivityLogs(params?: {
    page?: number
    limit?: number
    dateFrom?: string
    dateTo?: string
    userId?: string
    route?: string
    method?: string
    statusCode?: number
    success?: boolean
    source?: string
    actionType?: string
    ip?: string
    deviceFingerprint?: string
  }) {
    const queryParams = new URLSearchParams()
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())
    if (params?.dateFrom) queryParams.append('dateFrom', params.dateFrom)
    if (params?.dateTo) queryParams.append('dateTo', params.dateTo)
    if (params?.userId) queryParams.append('userId', params.userId)
    if (params?.route) queryParams.append('route', params.route)
    if (params?.method) queryParams.append('method', params.method)
    if (params?.statusCode !== undefined) queryParams.append('statusCode', params.statusCode.toString())
    if (params?.success !== undefined) queryParams.append('success', params.success ? 'true' : 'false')
    if (params?.source) queryParams.append('source', params.source)
    if (params?.actionType) queryParams.append('actionType', params.actionType)
    if (params?.ip) queryParams.append('ip', params.ip)
    if (params?.deviceFingerprint) queryParams.append('deviceFingerprint', params.deviceFingerprint)

    const queryString = queryParams.toString()
    const response = await this.request(`/admin/logs/activity${queryString ? `?${queryString}` : ''}`)

    if (response.success && response.data) {
      const raw: any = response.data
      const container = raw.items ? raw : raw.data ? raw.data : raw
      const items: any[] = container.items || []
      const pagination = container.pagination || {
        page: params?.page ?? 1,
        limit: params?.limit ?? items.length,
        total: items.length,
        totalPages: 1,
      }

      const logs = items.map((item) => ({
        id: item.id,
        action: item.action_type || item.route || item.method || 'activity',
        description: item.route || '',
        userId: item.user_id || '',
        userName: item.user?.username || item.user_id || 'system',
        timestamp: item.created_at,
        details: item,
      }))

      return {
        success: true as const,
        data: {
          logs,
          pagination: {
            currentPage: pagination.page,
            totalPages: pagination.totalPages,
            totalCount: pagination.total,
            hasNext: pagination.page < pagination.totalPages,
            hasPrev: pagination.page > 1,
          },
        },
        message: (raw as any).message,
      }
    }

    return response
  }

  // Reports
  async getReports(params?: {
    page?: number
    limit?: number
    type?: string
    status?: string
    startDate?: string
    endDate?: string
  }) {
    const queryParams = new URLSearchParams()
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())
    if (params?.type) queryParams.append('type', params.type)
    if (params?.status) queryParams.append('status', params.status)
    if (params?.startDate) queryParams.append('startDate', params.startDate)
    if (params?.endDate) queryParams.append('endDate', params.endDate)

    const queryString = queryParams.toString()
    // Not /admin/reports — content reports live at /reports (admin-gated by
    // middleware), registered in report.routes.js.
    return this.request(`/reports${queryString ? `?${queryString}` : ''}`)
  }

  /** Review a report: updates status and notifies reporter and post owner. Use status "reviewed" | "resolved" | "dismissed". */
  async reviewReport(reportId: string, body: { status: 'reviewed' | 'resolved' | 'dismissed'; adminNotes?: string }) {
    return this.request(`/reports/${reportId}/review`, {
      method: 'PUT',
      body: JSON.stringify(body),
    })
  }

  // Admin Approver Management
  async getApprovers(params?: {
    page?: number
    limit?: number
    search?: string
    status?: string
  }) {
    const queryParams = new URLSearchParams()
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())
    if (params?.search) queryParams.append('search', params.search)
    if (params?.status) queryParams.append('status', params.status)

    const queryString = queryParams.toString()
    return this.request(`/admin/approvers${queryString ? `?${queryString}` : ''}`)
  }

  async getApproverById(approverId: string) {
    return this.request(`/admin/approvers/${approverId}`)
  }

  async createApproverInvitation(email: string) {
    return this.request('/admin/approvers', {
      method: 'POST',
      body: JSON.stringify({ email }),
    })
  }

  /**
   * Rotates the invite token and emails a fresh link. Works while the current
   * invitation is still valid; the previously mailed link stops working.
   */
  async resendApproverInvite(approverId: string) {
    return this.request(`/admin/approvers/${approverId}/resend-invite`, {
      method: 'POST',
    })
  }

  async getApproverStats(approverId: string) {
    return this.request(`/admin/approvers/${approverId}/stats`)
  }

  async getApproverAnalytics(approverId: string) {
    return this.request(`/admin/approvers/${approverId}/analytics`)
  }

  async getApproverReviewedPosts(approverId: string, params?: {
    page?: number
    limit?: number
    status?: string
  }) {
    const queryParams = new URLSearchParams()
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())
    if (params?.status) queryParams.append('status', params.status)

    const queryString = queryParams.toString()
    return this.request(`/admin/approvers/${approverId}/reviewed-posts${queryString ? `?${queryString}` : ''}`)
  }

  async suspendApprover(approverId: string) {
    return this.request(`/admin/approvers/${approverId}/suspend`, {
      method: 'PUT',
    })
  }

  async activateApprover(approverId: string) {
    return this.request(`/admin/approvers/${approverId}/activate`, {
      method: 'PUT',
    })
  }

  async deactivateApprover(approverId: string) {
    return this.request(`/admin/approvers/${approverId}/deactivate`, {
      method: 'PUT',
    })
  }

  async deleteApprover(approverId: string) {
    return this.request(`/admin/approvers/${approverId}`, {
      method: 'DELETE',
    })
  }

  // Approver Portal APIs
  async approverLogin(email: string, password: string) {
    const response = await this.request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email,
        password,
        role: 'approver',
      }),
      skipAuth: true,
    })

    if (response.success && response.data) {
      const data = response.data as any
      const accessToken = data.accessToken || data.token
      const refreshToken = data.refreshToken
      const user = data.user || data.approver
      
      if (accessToken) {
        this.setApproverToken(accessToken)
        if (typeof window !== 'undefined') {
          localStorage.setItem('talentix_approver_token', accessToken)
          if (refreshToken) {
            localStorage.setItem('talentix_approver_refresh_token', refreshToken)
          }
          if (user) {
            localStorage.setItem('talentix_approver_user', JSON.stringify(user))
          }
        }
      }
    }

    return response
  }

  async completeApproverOnboarding(data: {
    token: string
    password: string
    first_name: string
    last_name: string
    phone_number: string
  }) {
    // Unauthenticated: the invitee has no session yet, the emailed token is the
    // credential.
    return this.request('/approver/onboarding/complete', {
      method: 'POST',
      body: JSON.stringify(data),
      skipAuth: true,
    })
  }

  async getApproverPortalStats() {
    return this.request('/approver/stats')
  }

  async getApproverPendingPosts(params?: {
    page?: number
    limit?: number
    challenge_id?: string
    challenge_only?: boolean
    moderation_mode?: 'open' | 'moderated'
  }) {
    const queryParams = new URLSearchParams()
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())
    if (params?.challenge_id) queryParams.append('challenge_id', params.challenge_id)
    if (params?.challenge_only) queryParams.append('challenge_only', 'true')
    if (params?.moderation_mode) queryParams.append('moderation_mode', params.moderation_mode)

    const queryString = queryParams.toString()
    return this.request(`/approver/posts/pending${queryString ? `?${queryString}` : ''}`)
  }

  async getApproverChallengePendingPosts(params?: {
    page?: number
    limit?: number
    challenge_id?: string
  }) {
    const queryParams = new URLSearchParams()
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())
    if (params?.challenge_id) queryParams.append('challenge_id', params.challenge_id)
    const queryString = queryParams.toString()
    return this.request(
      `/approver/challenges/pending-posts${queryString ? `?${queryString}` : ''}`
    )
  }

  async getApproverPendingDocuments(params?: { page?: number; limit?: number }) {
    const queryParams = new URLSearchParams()
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())
    const queryString = queryParams.toString()
    return this.request(
      `/approver/challenges/pending-documents${queryString ? `?${queryString}` : ''}`
    )
  }

  async getApproverChallengePendingDocuments(
    challengeId: string,
    params?: { page?: number; limit?: number }
  ) {
    const queryParams = new URLSearchParams()
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())
    const queryString = queryParams.toString()
    return this.request(
      `/approver/challenges/${challengeId}/pending-documents${queryString ? `?${queryString}` : ''}`
    )
  }

  async approveApproverParticipantDocument(challengeId: string, userId: string) {
    return this.request(
      `/approver/challenges/${challengeId}/participants/${userId}/document/approve`,
      { method: 'PUT' }
    )
  }

  async rejectApproverParticipantDocument(
    challengeId: string,
    userId: string,
    reason?: string
  ) {
    return this.request(
      `/approver/challenges/${challengeId}/participants/${userId}/document/reject`,
      {
        method: 'PUT',
        body: JSON.stringify(reason ? { reason } : {}),
      }
    )
  }

  async getApproverApprovedPosts(params?: {
    page?: number
    limit?: number
    date?: string
    search?: string
  }) {
    const queryParams = new URLSearchParams()
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())
    if (params?.date) queryParams.append('date', params.date)
    if (params?.search) queryParams.append('search', params.search)

    const queryString = queryParams.toString()
    return this.request(`/approver/posts/approved${queryString ? `?${queryString}` : ''}`)
  }

  async getApproverAllPosts(params?: {
    page?: number
    limit?: number
    status?: string
    shadowBanned?: boolean
    search?: string
  }) {
    const queryParams = new URLSearchParams()
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())
    if (params?.status && params.status !== 'all') queryParams.append('status', params.status)
    if (params?.shadowBanned !== undefined) queryParams.append('shadowBanned', params.shadowBanned.toString())
    const searchNorm = typeof params?.search === 'string' ? params.search.trim().replace(/\s+/g, ' ') : ''
    if (searchNorm.length > 0) queryParams.append('q', searchNorm)

    const queryString = queryParams.toString()
    return this.request(`/approver/posts/all${queryString ? `?${queryString}` : ''}`)
  }

  async approverShadowBanPost(postId: string, reason?: string) {
    return this.request(`/approver/posts/${postId}/shadow-ban`, {
      method: 'PUT',
      body: JSON.stringify({ shadow_banned: true, reason }),
    })
  }

  async approverUnShadowBanPost(postId: string) {
    return this.request(`/approver/posts/${postId}/shadow-ban`, {
      method: 'PUT',
      body: JSON.stringify({ shadow_banned: false }),
    })
  }

  /**
   * `/auth/profile` is shared across roles and doesn't live under `/approver/`,
   * so the generic `request()` token auto-detection (keyed on that prefix)
   * would reach for the admin token instead. Called explicitly with the
   * approver token so an already-logged-in approver can pick up permission
   * changes an admin makes after their last login, without needing a
   * logout/login round trip.
   */
  async getApproverProfile() {
    if (typeof window === 'undefined') {
      return { success: false, error: 'Not in browser context' } as ApiError
    }
    const token = localStorage.getItem('talentix_approver_token')
    if (!token) {
      return { success: false, error: 'No approver session' } as ApiError
    }
    try {
      const response = await fetch(`${this.baseURL}/auth/profile`, {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      })
      const data = await response.json()
      if (!response.ok) {
        return { success: false, error: data.message || data.error || `HTTP ${response.status}` } as ApiError
      }
      return { success: true, data: data.data } as ApiResponse<{ user: any }>
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Network error',
      } as ApiError
    }
  }

  async getApproverFlaggedPosts(params?: {
    page?: number
    limit?: number
  }) {
    const queryParams = new URLSearchParams()
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())

    const queryString = queryParams.toString()
    return this.request(`/approver/posts/flagged${queryString ? `?${queryString}` : ''}`)
  }

  async getApproverSuspendedPosts(params?: {
    page?: number
    limit?: number
  }) {
    const queryParams = new URLSearchParams()
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())

    const queryString = queryParams.toString()
    return this.request(`/approver/posts/suspended${queryString ? `?${queryString}` : ''}`)
  }

  async getApproverTrafficPosts(params?: {
    page?: number
    limit?: number
    minViews?: number
  }) {
    const queryParams = new URLSearchParams()
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())
    if (params?.minViews) queryParams.append('minViews', params.minViews.toString())

    const queryString = queryParams.toString()
    return this.request(`/approver/posts/traffic${queryString ? `?${queryString}` : ''}`)
  }

  async approverApprovePost(postId: string, notes?: string) {
    return this.request(`/approver/posts/${postId}/approve`, {
      method: 'PUT',
      body: JSON.stringify({ notes }),
    })
  }

  async approverRejectPost(postId: string, notes: string) {
    return this.request(`/approver/posts/${postId}/reject`, {
      method: 'PUT',
      body: JSON.stringify({ notes }),
    })
  }

  async approverSuspendPost(postId: string, reason: string) {
    return this.request(`/approver/posts/${postId}/suspend`, {
      method: 'PUT',
      body: JSON.stringify({ reason }),
    })
  }

  async reviewFlaggedPost(postId: string, action: 'approve' | 'reject', notes: string) {
    return this.request(`/approver/posts/${postId}/flagged/review`, {
      method: 'PUT',
      body: JSON.stringify({ action, notes }),
    })
  }

  async getUsersWithHighSuspendedVideos(params?: {
    page?: number
    limit?: number
    minSuspended?: number
  }) {
    const queryParams = new URLSearchParams()
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())
    if (params?.minSuspended) queryParams.append('minSuspended', params.minSuspended.toString())

    const queryString = queryParams.toString()
    return this.request(`/approver/users/high-suspended-videos${queryString ? `?${queryString}` : ''}`)
  }

  async getApproverNotifications(params?: {
    page?: number
    limit?: number
    unreadOnly?: boolean
  }) {
    const queryParams = new URLSearchParams()
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())
    if (params?.unreadOnly !== undefined) queryParams.append('unreadOnly', params.unreadOnly.toString())

    const queryString = queryParams.toString()
    return this.request(`/approver/notifications${queryString ? `?${queryString}` : ''}`)
  }

  async markApproverNotificationAsRead(notificationId: string) {
    return this.request(`/approver/notifications/${notificationId}/read`, {
      method: 'PUT',
    })
  }

  async searchApproverPosts(params: {
    q: string
    page?: number
    limit?: number
    status?: string
  }) {
    const queryParams = new URLSearchParams()
    queryParams.append('q', params.q)
    if (params.page) queryParams.append('page', params.page.toString())
    if (params.limit) queryParams.append('limit', params.limit.toString())
    if (params.status) queryParams.append('status', params.status)

    const queryString = queryParams.toString()
    return this.request(`/approver/posts/search${queryString ? `?${queryString}` : ''}`)
  }

  // Admin notifications (per ADMIN_NOTIFICATIONS_INTEGRATION_GUIDE)
  async getAdminNotifications(params?: {
    severity?: string
    category?: string
    timeBucket?: string
    page?: number
    limit?: number
    unreadOnly?: boolean
  }) {
    const queryParams = new URLSearchParams()
    const page = typeof params?.page === 'number' && params.page >= 1 ? params.page : 1
    const limit = typeof params?.limit === 'number' && params.limit >= 1 && params.limit <= 100 ? params.limit : 20
    queryParams.append('page', String(page))
    queryParams.append('limit', String(limit))
    if (typeof params?.severity === 'string' && params.severity.trim()) queryParams.append('severity', params.severity.trim())
    if (typeof params?.category === 'string' && params.category.trim()) queryParams.append('category', params.category.trim())
    if (typeof params?.timeBucket === 'string' && params.timeBucket.trim()) queryParams.append('timeBucket', params.timeBucket.trim())
    if (typeof params?.unreadOnly === 'boolean') queryParams.append('unreadOnly', params.unreadOnly ? 'true' : 'false')
    const queryString = queryParams.toString()
    return this.request(`/admin/notifications${queryString ? `?${queryString}` : ''}`)
  }

  async getAdminNotificationStats(params?: { timeBucket?: string }) {
    const queryParams = new URLSearchParams()
    if (typeof params?.timeBucket === 'string' && params.timeBucket.trim()) queryParams.append('timeBucket', params.timeBucket.trim())
    const queryString = queryParams.toString()
    return this.request(`/admin/notifications/stats${queryString ? `?${queryString}` : ''}`)
  }

  async markAdminNotificationRead(id: string) {
    return this.request(`/admin/notifications/${id}/read`, {
      method: 'PATCH',
    })
  }

  async markAllAdminNotificationsRead() {
    return this.request('/admin/notifications/read-all', {
      method: 'PATCH',
    })
  }

  // Legacy notification methods (use getAdminNotifications / markAdminNotificationRead / markAllAdminNotificationsRead)
  async getNotifications(params?: {
    page?: number
    limit?: number
    type?: string
    status?: string
    priority?: string
  }) {
    const queryParams = new URLSearchParams()
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())
    if (params?.type) queryParams.append('type', params.type)
    if (params?.status) queryParams.append('status', params.status)
    if (params?.priority) queryParams.append('priority', params.priority)
    const queryString = queryParams.toString()
    return this.request(`/admin/notifications${queryString ? `?${queryString}` : ''}`)
  }

  async markNotificationAsRead(notificationId: string) {
    return this.markAdminNotificationRead(notificationId)
  }

  async markAllNotificationsAsRead() {
    return this.markAllAdminNotificationsRead()
  }

  async sendBroadcastNotification(data: {
    title: string
    message: string
    type?: string
  }) {
    return this.request('/admin/notifications/broadcast', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async sendNotificationToUser(userId: string, message: string, type?: string) {
    return this.request(`/admin/notifications/send/${userId}`, {
      method: 'POST',
      body: JSON.stringify({ message, ...(type ? { type } : {}) }),
    })
  }

  // Appeals Management
  async getAppeals(params?: {
    page?: number
    limit?: number
    status?: 'pending' | 'approved' | 'rejected'
    search?: string
  }) {
    const queryParams = new URLSearchParams()
    if (params?.page) queryParams.append('page', params.page.toString())
    if (params?.limit) queryParams.append('limit', params.limit.toString())
    if (params?.status) queryParams.append('status', params.status)
    const searchNorm = typeof params?.search === 'string' ? params.search.trim().replace(/\s+/g, ' ') : ''
    if (searchNorm) {
      queryParams.append('q', searchNorm)
      queryParams.append('search', searchNorm)
    }

    const queryString = queryParams.toString()
    return this.request(`/admin/appeals${queryString ? `?${queryString}` : ''}`)
  }

  async reviewAppeal(appealId: string, data: {
    status: 'approved' | 'rejected'
    adminNotes?: string
  }) {
    // See ADMIN_APPEALS_REVIEW_FRONTEND_INTEGRATION.md – review endpoint lives under /reports, not /admin/appeals
    return this.request(`/reports/appeals/${appealId}/review`, {
      method: 'PUT',
      body: JSON.stringify(data),
    })
  }

  // Support (admin) – user issues
  async getSupportIssues(params?: {
    page?: number
    limit?: number
    status?: string
    category?: string
    email?: string
    q?: string
  }) {
    const queryParams = new URLSearchParams()
    const page = typeof params?.page === 'number' && params.page >= 1 ? params.page : 1
    const limit = typeof params?.limit === 'number' && params.limit >= 1 && params.limit <= 100 ? params.limit : 20
    queryParams.append('page', String(page))
    queryParams.append('limit', String(limit))
    if (typeof params?.status === 'string' && params.status.trim().length > 0) {
      queryParams.append('status', params.status.trim())
    }
    if (typeof params?.category === 'string' && params.category.trim().length > 0) {
      queryParams.append('category', params.category.trim())
    }
    if (typeof params?.email === 'string' && params.email.trim().length > 0) {
      queryParams.append('email', params.email.trim())
    }
    const q = typeof params?.q === 'string' ? params.q.trim().replace(/\s+/g, ' ') : ''
    if (q.length > 0) queryParams.append('q', q)
    const queryString = queryParams.toString()
    return this.request(`/support/admin/issues${queryString ? `?${queryString}` : ''}`)
  }

  async getSupportIssue(id: string) {
    return this.request(`/support/admin/issues/${id}`)
  }

  async updateSupportIssue(
    id: string,
    payload: { status?: string; category?: string; metadata?: unknown; adminMessage?: string; response?: string }
  ) {
    return this.request(`/support/admin/issues/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    })
  }

  // Support email inbox (contact@support.talentix.net)
  async getSupportEmails(params?: {
    page?: number
    limit?: number
    isRead?: boolean
    category?: string
    timeBucket?: string
  }) {
    const queryParams = new URLSearchParams()
    const page = typeof params?.page === 'number' && params.page >= 1 ? params.page : 1
    const limit =
      typeof params?.limit === 'number' && params.limit >= 1 && params.limit <= 100 ? params.limit : 20
    queryParams.append('page', String(page))
    queryParams.append('limit', String(limit))
    if (typeof params?.isRead === 'boolean') {
      queryParams.append('isRead', params.isRead ? 'true' : 'false')
    }
    if (typeof params?.category === 'string' && params.category.trim().length > 0) {
      queryParams.append('category', params.category.trim())
    }
    if (typeof params?.timeBucket === 'string' && params.timeBucket.trim().length > 0) {
      queryParams.append('timeBucket', params.timeBucket.trim())
    }
    const queryString = queryParams.toString()
    return this.request(`/admin/support/emails${queryString ? `?${queryString}` : ''}`)
  }

  async getSupportEmailById(id: string) {
    return this.request(`/admin/support/emails/${id}`)
  }

  async markSupportEmailAsRead(id: string) {
    return this.request(`/admin/support/emails/${id}/read`, {
      method: 'PATCH',
    })
  }

  async markAllSupportEmailsAsRead() {
    return this.request('/admin/support/emails/read-all', {
      method: 'PATCH',
    })
  }

  async getSupportEmailStats(params?: { timeBucket?: '1h' | '24h' | '7d' | '30d' }) {
    const queryParams = new URLSearchParams()
    if (typeof params?.timeBucket === 'string' && params.timeBucket.trim().length > 0) {
      queryParams.append('timeBucket', params.timeBucket.trim())
    }
    const queryString = queryParams.toString()
    return this.request(`/admin/support/emails/stats${queryString ? `?${queryString}` : ''}`)
  }

  // Settings
  async getSettings() {
    return this.request('/admin/settings')
  }

  async updateSettings(settings: Record<string, any>) {
    return this.request('/admin/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    })
  }

  async getPostReportThreshold() {
    const response = await this.request<
      PostReportThresholdPayload | { data?: PostReportThresholdPayload }
    >('/admin/settings/post-report-threshold')

    if (!response.success) {
      return response
    }

    const responseData = response.data as
      | PostReportThresholdPayload
      | { data?: PostReportThresholdPayload }
      | undefined

    const payload =
      responseData && 'data' in responseData && responseData.data
        ? responseData.data
        : (responseData as PostReportThresholdPayload | undefined)

    return {
      success: true as const,
      data: {
        post_report_suspend_threshold:
          payload?.post_report_suspend_threshold ?? 5,
      },
      message: response.message,
    }
  }

  async updatePostReportThreshold(value: number) {
    const response = await this.request<
      PostReportThresholdPayload | { data?: PostReportThresholdPayload }
    >('/admin/settings/post-report-threshold', {
      method: 'PUT',
      body: JSON.stringify({
        post_report_suspend_threshold: value,
      }),
    })

    if (!response.success) {
      return response
    }

    const responseData = response.data as
      | PostReportThresholdPayload
      | { data?: PostReportThresholdPayload }
      | undefined

    const payload =
      responseData && 'data' in responseData && responseData.data
        ? responseData.data
        : (responseData as PostReportThresholdPayload | undefined)

    return {
      success: true as const,
      data: {
        post_report_suspend_threshold:
          payload?.post_report_suspend_threshold ?? value,
      },
      message: response.message,
    }
  }

  async getAppBanner() {
    return this.request('/admin/settings/app-banner')
  }

  async updateAppBanner(payload: {
    message?: string | null
    description?: string | null
    targeting?: {
      genders?: Array<'male' | 'female'>
      age_min?: number | null
      age_max?: number | null
      country_ids?: number[]
    }
  }) {
    return this.request('/admin/settings/app-banner', {
      method: 'PUT',
      body: JSON.stringify(payload),
    })
  }

  async getBestPerformer() {
    return this.request('/admin/settings/best-performer')
  }

  async updateBestPerformer(payload: {
    postId: string | null
    label?: string
    expiresAt?: string | null
  }) {
    return this.request('/admin/settings/best-performer', {
      method: 'PUT',
      body: JSON.stringify(payload),
    })
  }

  async getWeeklyPerformerSettings() {
    return this.request('/admin/weekly-performer/settings')
  }

  async updateWeeklyPerformerSettings(payload: { awardLabel?: string; enabled?: boolean }) {
    return this.request('/admin/weekly-performer/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    })
  }

  async getWeeklyPerformerLeaderboard() {
    return this.request('/admin/weekly-performer/leaderboard')
  }

  async getWeeklyPerformerContentLeaderboard() {
    return this.request('/admin/weekly-performer/content')
  }

  async getWeeklyPerformerHistory(params?: { cursor?: string; limit?: number }) {
    const queryParams = new URLSearchParams()
    if (params?.cursor) queryParams.append('cursor', params.cursor)
    if (typeof params?.limit === 'number') queryParams.append('limit', String(params.limit))
    const queryString = queryParams.toString()
    return this.request(`/admin/weekly-performer/history${queryString ? `?${queryString}` : ''}`)
  }

  async getWeeklyPerformerPosts(params?: { limit?: number; offset?: number; q?: string }) {
    const queryParams = new URLSearchParams()
    if (typeof params?.limit === 'number') queryParams.append('limit', String(params.limit))
    if (typeof params?.offset === 'number') queryParams.append('offset', String(params.offset))
    if (params?.q) queryParams.append('q', params.q)
    const queryString = queryParams.toString()
    return this.request(`/admin/weekly-performer/posts${queryString ? `?${queryString}` : ''}`)
  }

  async excludePostFromWeeklyPerformer(postId: string) {
    return this.request(`/admin/posts/${postId}/weekly-performer-exclusion`, {
      method: 'PUT',
      body: JSON.stringify({ excluded: true }),
    })
  }

  async restorePostToWeeklyPerformer(postId: string) {
    return this.request(`/admin/posts/${postId}/weekly-performer-exclusion`, {
      method: 'PUT',
      body: JSON.stringify({ excluded: false }),
    })
  }

  // Countries
  async getCountries() {
    return this.request('/countries')
  }
}

// Create and export a singleton instance
export const apiClient = new ApiClient(BASE_URL)

// Export types for use in components
export type { ApiResponse, ApiError }
