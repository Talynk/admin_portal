import { useCallback, useEffect, useRef, useState } from 'react'
import { apiClient } from '@/lib/api-client'
import type {
  WeeklyPerformerContentLeaderboard,
  WeeklyPerformerHistoryItem,
  WeeklyPerformerLeaderboard,
  WeeklyPerformerPost,
} from '@/lib/types/weekly-performer'

const LEADERBOARD_POLL_MS = 25000
const HISTORY_PAGE_SIZE = 20
const POSTS_PAGE_SIZE = 20
const SEARCH_DEBOUNCE_MS = 350

function isLeaderboardResponse(value: unknown): value is WeeklyPerformerLeaderboard {
  if (!value || typeof value !== 'object') return false
  return Array.isArray((value as Record<string, unknown>).topTen)
}

function isContentLeaderboardResponse(value: unknown): value is WeeklyPerformerContentLeaderboard {
  if (!value || typeof value !== 'object') return false
  return Array.isArray((value as Record<string, unknown>).topContent)
}

export function useWeeklyPerformerSettings() {
  const [awardLabel, setAwardLabel] = useState('')
  const [enabled, setEnabled] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [togglingEnabled, setTogglingEnabled] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refetch = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await apiClient.getWeeklyPerformerSettings()
      if (res.success && res.data) {
        const data = res.data as { awardLabel?: string; enabled?: boolean }
        setAwardLabel(data.awardLabel || '')
        setEnabled(!!data.enabled)
      } else {
        setError((res as { error?: string }).error || res.message || 'Failed to load settings')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load settings')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refetch()
  }, [refetch])

  const save = useCallback(async (label: string) => {
    setSaving(true)
    setError(null)
    try {
      const res = await apiClient.updateWeeklyPerformerSettings({ awardLabel: label })
      if (res.success) {
        const data = res.data as { awardLabel?: string } | undefined
        setAwardLabel(data?.awardLabel ?? label)
        return { success: true as const }
      }
      return {
        success: false as const,
        error: (res as { error?: string }).error || res.message || 'Failed to save award label',
      }
    } catch (err) {
      return {
        success: false as const,
        error: err instanceof Error ? err.message : 'Failed to save award label',
      }
    } finally {
      setSaving(false)
    }
  }, [])

  const setFeatureEnabled = useCallback(async (next: boolean) => {
    setTogglingEnabled(true)
    setError(null)
    const previous = enabled
    setEnabled(next)
    try {
      const res = await apiClient.updateWeeklyPerformerSettings({ enabled: next })
      if (res.success) {
        const data = res.data as { enabled?: boolean } | undefined
        setEnabled(data?.enabled ?? next)
        return { success: true as const }
      }
      setEnabled(previous)
      return {
        success: false as const,
        error: (res as { error?: string }).error || res.message || 'Failed to update',
      }
    } catch (err) {
      setEnabled(previous)
      return {
        success: false as const,
        error: err instanceof Error ? err.message : 'Failed to update',
      }
    } finally {
      setTogglingEnabled(false)
    }
  }, [enabled])

  return { awardLabel, enabled, loading, saving, togglingEnabled, error, refetch, save, setFeatureEnabled }
}

export function useWeeklyPerformerLeaderboard() {
  const [data, setData] = useState<WeeklyPerformerLeaderboard | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchLeaderboard = useCallback(async () => {
    try {
      const res = await apiClient.getWeeklyPerformerLeaderboard()
      if (res.success && isLeaderboardResponse(res.data)) {
        setData(res.data)
        setError(null)
      } else if (!res.success) {
        setError((res as { error?: string }).error || 'Failed to load leaderboard')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load leaderboard')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchLeaderboard()
    const interval = setInterval(() => void fetchLeaderboard(), LEADERBOARD_POLL_MS)
    return () => clearInterval(interval)
  }, [fetchLeaderboard])

  return { data, loading, error, refetch: fetchLeaderboard }
}

/**
 * Posts (not users) ranked by likes -- the same post-based ranking the
 * mobile app shows, so "this week so far" in the admin dashboard can never
 * show a post that wasn't actually created this week (the old user-based
 * leaderboard aggregated likes landing this week on posts of any age).
 */
export function useWeeklyPerformerContentLeaderboard() {
  const [data, setData] = useState<WeeklyPerformerContentLeaderboard | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchLeaderboard = useCallback(async () => {
    try {
      const res = await apiClient.getWeeklyPerformerContentLeaderboard()
      if (res.success && isContentLeaderboardResponse(res.data)) {
        setData(res.data)
        setError(null)
      } else if (!res.success) {
        setError((res as { error?: string }).error || 'Failed to load leaderboard')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load leaderboard')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchLeaderboard()
    const interval = setInterval(() => void fetchLeaderboard(), LEADERBOARD_POLL_MS)
    return () => clearInterval(interval)
  }, [fetchLeaderboard])

  return { data, loading, error, refetch: fetchLeaderboard }
}

export function useWeeklyPerformerHistory() {
  const [items, setItems] = useState<WeeklyPerformerHistoryItem[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [hasMore, setHasMore] = useState(true)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const initialized = useRef(false)

  const loadPage = useCallback(async (nextCursor: string | null, isInitial: boolean) => {
    if (isInitial) setLoading(true)
    else setLoadingMore(true)
    setError(null)
    try {
      const res = await apiClient.getWeeklyPerformerHistory({
        cursor: nextCursor || undefined,
        limit: HISTORY_PAGE_SIZE,
      })
      if (res.success && res.data) {
        const data = res.data as { items?: WeeklyPerformerHistoryItem[]; nextCursor?: string | null }
        setItems((prev) => (isInitial ? data.items || [] : [...prev, ...(data.items || [])]))
        setCursor(data.nextCursor ?? null)
        setHasMore(Boolean(data.nextCursor))
      } else {
        setError((res as { error?: string }).error || 'Failed to load history')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load history')
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }, [])

  useEffect(() => {
    if (initialized.current) return
    initialized.current = true
    void loadPage(null, true)
  }, [loadPage])

  const loadMore = useCallback(() => {
    if (!hasMore || loadingMore) return
    void loadPage(cursor, false)
  }, [cursor, hasMore, loadingMore, loadPage])

  return { items, hasMore, loading, loadingMore, error, loadMore }
}

export function useWeeklyPerformerPosts() {
  const [posts, setPosts] = useState<WeeklyPerformerPost[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [togglingPostId, setTogglingPostId] = useState<string | null>(null)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const initialized = useRef(false)
  const searchRef = useRef('')

  const loadPage = useCallback(async (offset: number, isInitial: boolean, q: string) => {
    if (isInitial) setLoading(true)
    else setLoadingMore(true)
    setError(null)
    try {
      const res = await apiClient.getWeeklyPerformerPosts({ limit: POSTS_PAGE_SIZE, offset, q: q || undefined })
      if (res.success && res.data) {
        const data = res.data as { posts?: WeeklyPerformerPost[]; total?: number }
        setPosts((prev) => (isInitial ? data.posts || [] : [...prev, ...(data.posts || [])]))
        setTotal(data.total ?? 0)
      } else {
        setError((res as { error?: string }).error || 'Failed to load posts')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load posts')
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }, [])

  useEffect(() => {
    if (initialized.current) return
    initialized.current = true
    void loadPage(0, true, '')
  }, [loadPage])

  // Debounce the search box, then reload from the top with the new term.
  useEffect(() => {
    const handle = setTimeout(() => {
      if (searchInput === searchRef.current) return
      searchRef.current = searchInput
      setSearch(searchInput)
      void loadPage(0, true, searchInput)
    }, SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(handle)
  }, [searchInput, loadPage])

  const hasMore = posts.length < total

  const loadMore = useCallback(() => {
    if (!hasMore || loadingMore) return
    void loadPage(posts.length, false, search)
  }, [hasMore, loadingMore, loadPage, posts.length, search])

  const toggleExclusion = useCallback(async (post: WeeklyPerformerPost) => {
    const nextExcluded = !post.excluded
    setTogglingPostId(post.postId)
    setPosts((prev) =>
      prev.map((p) => (p.postId === post.postId ? { ...p, excluded: nextExcluded } : p))
    )
    try {
      const res = nextExcluded
        ? await apiClient.excludePostFromWeeklyPerformer(post.postId)
        : await apiClient.restorePostToWeeklyPerformer(post.postId)
      if (!res.success) {
        setPosts((prev) =>
          prev.map((p) => (p.postId === post.postId ? { ...p, excluded: post.excluded } : p))
        )
        return {
          success: false as const,
          error: (res as { error?: string }).error || res.message || 'Failed to update',
        }
      }
      return { success: true as const }
    } catch (err) {
      setPosts((prev) =>
        prev.map((p) => (p.postId === post.postId ? { ...p, excluded: post.excluded } : p))
      )
      return {
        success: false as const,
        error: err instanceof Error ? err.message : 'Failed to update',
      }
    } finally {
      setTogglingPostId(null)
    }
  }, [])

  return {
    posts,
    total,
    hasMore,
    loading,
    loadingMore,
    error,
    loadMore,
    toggleExclusion,
    togglingPostId,
    searchInput,
    setSearchInput,
  }
}
