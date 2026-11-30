'use client'

import { useEffect, useRef, useState } from 'react'
import { X, Loader2 } from 'lucide-react'
import { PostMediaPlayer } from '@/components/media/post-media-player'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
import type { MediaSource } from '@/lib/types/media'

export interface ReviewFeedPost extends MediaSource {
  id: string
  title?: string | null
  description?: string | null
  caption?: string | null
  status?: string
  is_shadow_banned?: boolean
  is_featured?: boolean
  user?: { username?: string; profile_picture?: string | null } | null
}

export interface ReviewFeedAction {
  key: string
  label: string
  icon: React.ComponentType<{ className?: string }>
  variant?: 'default' | 'destructive' | 'outline' | 'secondary'
  requiresReason?: boolean
  /** Hide this action for a given post (e.g. "Unfeature" only when already featured). */
  show?: (post: ReviewFeedPost) => boolean
  onClick: (post: ReviewFeedPost, reason?: string) => unknown
}

/**
 * Fullscreen, swipe/scroll review queue shared by admin Content Management
 * and the approver portal -- one post per screen, scroll-snapped like a
 * normal vertical feed (mouse wheel, trackpad, touch swipe all just work),
 * with that post's own moderation actions pinned to the bottom of its slide.
 */
export function ReviewFeedPanel({
  open,
  onClose,
  title,
  posts,
  loading,
  hasMore,
  onLoadMore,
  actions,
  filters,
}: {
  open: boolean
  onClose: () => void
  title: string
  posts: ReviewFeedPost[]
  loading: boolean
  hasMore?: boolean
  onLoadMore?: () => void
  actions: ReviewFeedAction[]
  filters?: React.ReactNode
}) {
  const [currentIndex, setCurrentIndex] = useState(0)
  const [pendingAction, setPendingAction] = useState<{ action: ReviewFeedAction; post: ReviewFeedPost } | null>(null)
  const [reason, setReason] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)

  const containerRef = useRef<HTMLDivElement | null>(null)
  const slideRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const sentinelRef = useRef<HTMLDivElement | null>(null)

  // Which slide is "current" (for the counter + which one plays its video),
  // driven by actual scroll position rather than button clicks.
  useEffect(() => {
    if (!open) return
    const container = containerRef.current
    if (!container) return

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const video = (entry.target as HTMLElement).querySelector('video')
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            const idx = Number((entry.target as HTMLElement).dataset.index)
            if (!Number.isNaN(idx)) setCurrentIndex(idx)
            void video?.play().catch(() => {})
          } else {
            video?.pause()
          }
        }
      },
      { root: container, threshold: 0.6 }
    )

    for (const el of Object.values(slideRefs.current)) {
      if (el) observer.observe(el)
    }
    return () => observer.disconnect()
  }, [open, posts])

  // Infinite scroll: load the next page once the trailing sentinel is near.
  useEffect(() => {
    if (!open || !hasMore || !onLoadMore) return
    const container = containerRef.current
    const sentinel = sentinelRef.current
    if (!container || !sentinel) return

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) onLoadMore()
      },
      { root: container, rootMargin: '600px 0px' }
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [open, hasMore, onLoadMore, posts.length])

  // Back to the top whenever the feed is freshly opened.
  useEffect(() => {
    if (open) {
      containerRef.current?.scrollTo({ top: 0 })
      setCurrentIndex(0)
    }
  }, [open])

  if (!open) return null

  const runAction = async (post: ReviewFeedPost, action: ReviewFeedAction) => {
    if (action.requiresReason) {
      setPendingAction({ action, post })
      setReason('')
      return
    }
    setBusyId(post.id)
    try {
      await action.onClick(post)
    } finally {
      setBusyId(null)
    }
  }

  const confirmReasonAction = async () => {
    if (!pendingAction) return
    setBusyId(pendingAction.post.id)
    try {
      await pendingAction.action.onClick(pendingAction.post, reason)
      setPendingAction(null)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background">
      <div className="flex items-center justify-between gap-2 border-b p-3">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold">{title}</h2>
          {posts.length > 0 ? (
            <span className="rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground">
              {currentIndex + 1} / {posts.length}
              {hasMore ? '+' : ''}
            </span>
          ) : null}
        </div>
        <Button variant="ghost" size="sm" onClick={onClose}>
          <X className="h-4 w-4" />
        </Button>
      </div>

      {filters ? <div className="border-b p-3">{filters}</div> : null}

      {loading && posts.length === 0 ? (
        <div className="flex flex-1 items-center justify-center bg-black">
          <Loader2 className="h-6 w-6 animate-spin text-white" />
        </div>
      ) : posts.length === 0 ? (
        <div className="flex flex-1 items-center justify-center bg-black p-6 text-center text-sm text-white/70">
          No posts match these filters.
        </div>
      ) : (
        <div
          ref={containerRef}
          className="flex-1 snap-y snap-mandatory overflow-y-auto overscroll-contain bg-black"
        >
          {posts.map((post, i) => {
            const visibleActions = actions.filter((a) => !a.show || a.show(post))
            const busy = busyId === post.id
            return (
              <div
                key={post.id}
                ref={(el) => {
                  slideRefs.current[post.id] = el
                }}
                data-index={i}
                className="relative flex h-full w-full flex-col snap-start snap-always"
              >
                <div className="relative flex-1 overflow-hidden">
                  <PostMediaPlayer
                    source={post}
                    autoPlay={i === currentIndex}
                    fill
                    className="rounded-none"
                    title={post.title}
                  />

                  <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-4 pb-4 text-white">
                    <div className="flex flex-wrap items-center gap-2">
                      {post.status ? (
                        <Badge variant="secondary" className="bg-white/20 text-white hover:bg-white/20">
                          {post.status}
                        </Badge>
                      ) : null}
                      {post.is_featured ? (
                        <Badge className="bg-yellow-500 text-white hover:bg-yellow-500">Featured</Badge>
                      ) : null}
                      {post.is_shadow_banned ? (
                        <Badge className="bg-slate-500 text-white hover:bg-slate-500">Shadow Banned</Badge>
                      ) : null}
                    </div>
                    <p className="mt-2 text-sm font-medium">
                      {post.user?.username ? `@${post.user.username}` : 'Unknown user'}
                    </p>
                    {post.title ? <p className="line-clamp-2 text-xs text-white/80">{post.title}</p> : null}
                  </div>
                </div>

                {visibleActions.length > 0 ? (
                  <div className="flex flex-wrap gap-2 border-t bg-background p-3">
                    {visibleActions.map((a) => (
                      <Button
                        key={a.key}
                        size="sm"
                        variant={a.variant || 'outline'}
                        disabled={busy}
                        onClick={() => runAction(post, a)}
                      >
                        <a.icon className="mr-1.5 h-3.5 w-3.5" />
                        {a.label}
                      </Button>
                    ))}
                  </div>
                ) : null}
              </div>
            )
          })}

          {hasMore ? (
            <div ref={sentinelRef} className="flex h-24 w-full items-center justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-white/70" />
            </div>
          ) : null}
        </div>
      )}

      {pendingAction ? (
        <div className="absolute inset-0 z-10 flex items-end bg-black/50 sm:items-center sm:justify-center">
          <div className="w-full space-y-3 rounded-t-lg bg-background p-4 sm:w-96 sm:rounded-lg">
            <h3 className="text-sm font-semibold">{pendingAction.action.label}</h3>
            <Textarea
              rows={3}
              placeholder="Reason..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPendingAction(null)}
                disabled={busyId === pendingAction.post.id}
              >
                Cancel
              </Button>
              <Button size="sm" onClick={confirmReasonAction} disabled={busyId === pendingAction.post.id}>
                Confirm
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
