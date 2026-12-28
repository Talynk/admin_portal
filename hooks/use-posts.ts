import { useCallback, useEffect, useRef, useState } from 'react'
import { apiClient, ApiResponse } from '@/lib/api-client'

export interface Post {
  id: string
  title: string
  caption?: string
  description?: string
  username?: string
  userId?: string
  thumbnail_url?: string
  thumbnail?: string
  file_url?: string
  videoUrl?: string
  mediaUrl?: string
  type?: 'video' | 'image'
  fileType?: 'video' | 'image'
  processing_status?: 'uploading' | 'pending' | 'processing' | 'completed' | 'failed' | null
  processing_error?: string | null
  video_url?: string | null
  hls_url?: string | null
  has_source_video?: boolean
  recoverable?: boolean
  status: 'active' | 'draft' | 'suspended'
  duration?: string
  views: number
  viewCount?: number
  viewCountFromTable?: number
  likes: number
  comments_count?: number
  comments?: number
  shares: number
  createdAt?: string
  uploadDate?: string
  approvedDate?: string
  tags?: string[]
  flagged?: boolean
  frozen?: boolean
  featured?: boolean
  is_shadow_banned?: boolean
  moderationNotes?: string
  category?: {
    id: number
    name: string
  }
  user?: {
    id: string
    username: string
    email?: string
    profile_picture?: string
    bio?: string
  }
  isLiked?: boolean
  _count?: {
    postLikes?: number
    postViews?: number
    comments?: number
    shares?: number
    reports?: number
  }
  analytics?: {
    totalEngagements?: number
    engagementRate?: number
    avgEngagementPerView?: number
    isHighPerforming?: boolean
    isControversial?: boolean
    riskScore?: number
  }
  aiModeration?: {
    flagged: boolean
    summary: {
      overallAssessment: string
      flagged: boolean
      concerns: Array<{
        severity: string
        category: string
      }>
    }
    detailedResults: Record<string, {
      title: string
      flagged: boolean
      items: Array<{
        label: string
        percentage: number
        severity: string
        confidence: number
        status: string
      }>
    }>
    fileName: string
    processingType: string
    taskId: string
    processedAt: string
    processingTime: number
  }
}

interface PostsResponse {
  posts: Post[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages?: number
    pages?: number
    hasNext?: boolean
    hasPrev?: boolean
  }
}

interface UsePostsParams {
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
  /**
   * For an infinite-scroll feed instead of a paged grid: each higher `page`
   * appends to the existing list (merging by id) instead of replacing it.
   * Any other param changing, or `page` going back to 1, starts over.
   */
  accumulate?: boolean
}

export function usePosts(params: UsePostsParams = {}) {
  const { accumulate = false } = params
  const [posts, setPosts] = useState<Post[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const resetKey = JSON.stringify([
    params.limit, params.search, params.status, params.sort,
    params.userId, params.flagged, params.featured, params.frozen, params.shadowBanned,
  ])
  const lastResetKeyRef = useRef(resetKey)

  const fetchPosts = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)

      const page = typeof params.page === 'number' && params.page >= 1 ? params.page : 1
      const limit = typeof params.limit === 'number' && params.limit >= 1 && params.limit <= 100 ? params.limit : 20
      const search = typeof params.search === 'string' ? params.search.trim().replace(/\s+/g, ' ') : undefined
      const safeSearch = search && search.length > 0 ? search : undefined

      const response = await apiClient.getPosts({
        ...params,
        page,
        limit,
        search: safeSearch,
      })

      if (response.success && response.data) {
        const data = response.data as PostsResponse
        const list = Array.isArray(data.posts) ? data.posts : []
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
        const pag = data.pagination
        if (pag && typeof pag.total === 'number') {
          setTotal(pag.total)
          const totalPagesVal = typeof pag.totalPages === 'number' ? pag.totalPages : typeof pag.pages === 'number' ? pag.pages : Math.ceil(pag.total / limit)
          setTotalPages(totalPagesVal)
        } else {
          setTotal(list.length)
          setTotalPages(1)
        }
      } else {
        setError((response as { error?: string }).error || 'Failed to fetch posts')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred')
    } finally {
      setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.page, params.limit, params.search, params.status, params.sort, params.userId, params.flagged, params.featured, params.frozen, params.shadowBanned, accumulate, resetKey])

  useEffect(() => {
    fetchPosts()
  }, [fetchPosts])

  const updatePost = async (postId: string, postData: {
    title?: string
    description?: string
    status?: string
    featured?: boolean
    frozen?: boolean
    moderationNotes?: string
  }) => {
    try {
      const response = await apiClient.updatePost(postId, postData)
      if (response.success) {
        await fetchPosts() // Refresh the list
        return { success: true, data: response.data }
      } else {
        return { success: false, error: response.error }
      }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'An error occurred' }
    }
  }

  const deletePost = async (postId: string, reason?: string) => {
    try {
      const response = await apiClient.deletePost(postId, reason)
      if (response.success) {
        await fetchPosts() // Refresh the list
        return { success: true }
      } else {
        return { success: false, error: response.error }
      }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'An error occurred' }
    }
  }

  const approvePost = async (postId: string, reason?: string) => {
    try {
      const response = await apiClient.approvePost(postId, reason)
      if (response.success) {
        await fetchPosts() // Refresh the list
        return { success: true, data: response.data }
      } else {
        return { success: false, error: response.error }
      }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'An error occurred' }
    }
  }

  const rejectPost = async (postId: string, reason: string) => {
    try {
      const response = await apiClient.rejectPost(postId, reason)
      if (response.success) {
        await fetchPosts() // Refresh the list
        return { success: true, data: response.data }
      } else {
        return { success: false, error: response.error }
      }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'An error occurred' }
    }
  }

  const freezePost = async (postId: string, reason?: string) => {
    try {
      const response = await apiClient.freezePost(postId, reason)
      if (response.success) {
        await fetchPosts() // Refresh the list
        return { success: true, data: response.data }
      } else {
        return { success: false, error: response.error }
      }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'An error occurred' }
    }
  }

  const unfreezePost = async (postId: string, reason?: string) => {
    try {
      const response = await apiClient.unfreezePost(postId, reason)
      if (response.success) {
        await fetchPosts() // Refresh the list
        return { success: true, data: response.data }
      } else {
        return { success: false, error: response.error }
      }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'An error occurred' }
    }
  }

  const suspendPost = async (postId: string, reason?: string) => {
    try {
      const response = await apiClient.suspendPost(postId, reason)
      if (response.success) {
        await fetchPosts() // Refresh the list
        return { success: true, data: response.data }
      } else {
        return { success: false, error: response.error }
      }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'An error occurred' }
    }
  }

  const featurePost = async (postId: string, data?: {
    reason?: string
    expiresAt?: string
  }) => {
    try {
      const response = await apiClient.featurePost(postId, data)
      if (response.success) {
        await fetchPosts() // Refresh the list
        return { success: true, data: response.data }
      } else {
        return { success: false, error: response.error }
      }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'An error occurred' }
    }
  }

  const setPostCategory = async (postId: string, categoryId: number) => {
    try {
      const response = await apiClient.setPostCategory(postId, categoryId)
      if (response.success) {
        await fetchPosts() // Refresh the list
        return { success: true, data: response.data }
      } else {
        return { success: false, error: response.error }
      }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'An error occurred' }
    }
  }

  const unfeaturePost = async (postId: string) => {
    try {
      const response = await apiClient.unfeaturePost(postId)
      if (response.success) {
        await fetchPosts() // Refresh the list
        return { success: true, data: response.data }
      } else {
        return { success: false, error: response.error }
      }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'An error occurred' }
    }
  }

  const shadowBanPost = async (postId: string, reason?: string) => {
    try {
      const response = await apiClient.shadowBanPost(postId, reason)
      if (response.success) {
        await fetchPosts() // Refresh the list
        return { success: true, data: response.data }
      } else {
        return { success: false, error: response.error }
      }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'An error occurred' }
    }
  }

  const unShadowBanPost = async (postId: string) => {
    try {
      const response = await apiClient.unShadowBanPost(postId)
      if (response.success) {
        await fetchPosts() // Refresh the list
        return { success: true, data: response.data }
      } else {
        return { success: false, error: response.error }
      }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'An error occurred' }
    }
  }

  const flagPost = async (postId: string, reason: string) => {
    try {
      const response = await apiClient.flagPost(postId, reason)
      if (response.success) {
        await fetchPosts() // Refresh the list
        return { success: true, data: response.data }
      } else {
        return { success: false, error: response.error }
      }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'An error occurred' }
    }
  }

  const unflagPost = async (postId: string, reason?: string) => {
    try {
      const response = await apiClient.unflagPost(postId, reason)
      if (response.success) {
        await fetchPosts() // Refresh the list
        return { success: true, data: response.data }
      } else {
        return { success: false, error: response.error }
      }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'An error occurred' }
    }
  }

  return {
    posts,
    loading,
    error,
    total,
    totalPages,
    refetch: fetchPosts,
    updatePost,
    deletePost,
    approvePost,
    rejectPost,
    freezePost,
    unfreezePost,
    suspendPost,
    featurePost,
    unfeaturePost,
    shadowBanPost,
    unShadowBanPost,
    setPostCategory,
    flagPost,
    unflagPost,
  }
}

export function usePost(postId: string) {
  const [post, setPost] = useState<Post | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchPost = useCallback(async () => {
    if (!postId) return

    try {
      setLoading(true)
      setError(null)
      
      const response = await apiClient.getPostById(postId)
      
      if (response.success && response.data) {
        setPost(response.data as Post)
      } else {
        setError(response.error || 'Failed to fetch post')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred')
    } finally {
      setLoading(false)
    }
  }, [postId])

  useEffect(() => {
    fetchPost()
  }, [fetchPost])

  return {
    post,
    loading,
    error,
    refetch: fetchPost,
  }
}
