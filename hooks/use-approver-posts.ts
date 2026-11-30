import { useCallback, useEffect, useRef, useState } from 'react'
import { apiClient } from '@/lib/api-client'
import { normalizePagination } from '@/lib/pagination'
import type { ChallengeContext } from '@/lib/types/challenge'
import type { LegacyMediaFields, PostPlaybackFields } from '@/lib/types/media'

export type ApproverPostVariant = 'pending' | 'suspended' | 'flagged' | 'approved' | 'all'

export interface ApproverReviewPost extends PostPlaybackFields, LegacyMediaFields {
  id: string
  title?: string | null
  description?: string | null
  caption?: string | null
  status: string
  createdAt?: string
  uploadDate?: string
  approved_at?: string
  suspended_at?: string
  suspend_reason?: string
  report_count?: number
  is_shadow_banned?: boolean
  challenge_context?: ChallengeContext | null
  user?: {
    id?: string
    username?: string
    email?: string
    profile_picture?: string | null
  }
}

function unwrapPosts(data: unknown): ApproverReviewPost[] {
  const raw = data as Record<string, unknown>
  const payload = (raw?.data ?? raw) as Record<string, unknown>
  const list = payload.posts ?? payload.items ?? payload.data
  return Array.isArray(list) ? (list as ApproverReviewPost[]) : []
}

function variantToSearchStatus(variant: ApproverPostVariant): string {
  switch (variant) {
    case 'pending':
      return 'pending'
    case 'suspended':
      return 'suspended'
    case 'flagged':
      return 'flagged'
    case 'approved':
      return 'approved'
    case 'all':
      return 'all'
  }
}

export function useApproverPosts(options: {
  variant: ApproverPostVariant
  page?: number
  limit?: number
  challenge_only?: boolean
  search?: string
  enabled?: boolean
  /** Only meaningful for variant: 'all' -- narrows the otherwise-unfiltered listing. */
  status?: string
  shadowBanned?: boolean
  /**
   * For an infinite-scroll feed instead of a paged grid: each higher `page`
   * appends to the existing list (merging by id) instead of replacing it.
   * Any other option changing, or `page` going back to 1, starts over.
   */
  accumulate?: boolean
}) {
  const {
    variant, page = 1, limit = 12, challenge_only, search = '', enabled = true, status, shadowBanned,
    accumulate = false,
  } = options
  const q = search.trim()
  const [posts, setPosts] = useState<ApproverReviewPost[]>([])
  const [pagination, setPagination] = useState<{
    page: number
    limit: number
    total: number
    totalPages: number
  } | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const resetKey = JSON.stringify([variant, limit, challenge_only, q, status, shadowBanned])
  const lastResetKeyRef = useRef(resetKey)

  const fetchPosts = useCallback(async () => {
    if (!enabled) return
    try {
      setLoading(true)
      setError(null)
      let response

      if (q && variant === 'all') {
        // getApproverAllPosts (not the separate /posts/search endpoint,
        // which takes a required `type` this call never sends and 400s)
        // also understands `status`/`shadowBanned`, so search composes with
        // the rest of the All Content / Review Feed filters correctly.
        response = await apiClient.getApproverAllPosts({ page, limit, status, shadowBanned, search: q })
      } else if (q) {
        response = await apiClient.searchApproverPosts({
          q,
          page,
          limit,
          status: variantToSearchStatus(variant),
        })
      } else {
        switch (variant) {
          case 'pending':
            response = await apiClient.getApproverPendingPosts({
              page,
              limit,
              challenge_only,
            })
            break
          case 'suspended':
            response = await apiClient.getApproverSuspendedPosts({ page, limit })
            break
          case 'flagged':
            response = await apiClient.getApproverFlaggedPosts({ page, limit })
            break
          case 'approved':
            response = await apiClient.getApproverApprovedPosts({ page, limit })
            break
          case 'all':
            response = await apiClient.getApproverAllPosts({ page, limit, status, shadowBanned })
            break
        }
      }

      if (response.success && response.data) {
        const list = unwrapPosts(response.data)
        if (!accumulate) {
          setPosts(list)
        } else {
          const isFreshQuery = lastResetKeyRef.current !== resetKey || page === 1
          lastResetKeyRef.current = resetKey
          setPosts((prev) => {
            if (isFreshQuery) return list
            const byId = new Map(list.map((p) => [p.id, p]))
            const merged = prev.map((p) => byId.get(p.id) ?? p)
            const existingIds = new Set(prev.map((p) => p.id))
            return [...merged, ...list.filter((p) => !existingIds.has(p.id))]
          })
        }
        setPagination(normalizePagination(response.data, limit))
      } else {
        setError(response.error ?? 'Failed to load posts')
        if (!accumulate) setPosts([])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred')
      if (!accumulate) setPosts([])
    } finally {
      setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variant, page, limit, challenge_only, q, enabled, status, shadowBanned, accumulate, resetKey])

  useEffect(() => {
    void fetchPosts()
  }, [fetchPosts])

  return { posts, pagination, loading, error, refetch: fetchPosts }
}
