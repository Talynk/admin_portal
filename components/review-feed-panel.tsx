'use client'

import { useState } from 'react'
import { X, ChevronUp, ChevronDown, Loader2 } from 'lucide-react'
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
 * One-at-a-time vertical review queue shared by admin Content Management and
 * the approver portal. Fullscreen on mobile, a fixed right-side panel from
 * `sm:` up (the rest of the page stays visible/usable behind it) -- a single
 * responsive container, no separate mobile/desktop components.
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
  const [index, setIndex] = useState(0)
  const [pendingAction, setPendingAction] = useState<ReviewFeedAction | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)

  if (!open) return null

  const post = posts[index]

  const goNext = () => {
    setIndex((i) => {
      if (i < posts.length - 1) return i + 1
      if (hasMore) onLoadMore?.()
      return i
    })
  }
  const goPrev = () => setIndex((i) => Math.max(0, i - 1))

  const runAction = async (action: ReviewFeedAction) => {
    if (!post) return
    if (action.requiresReason) {
      setPendingAction(action)
      setReason('')
      return
    }
    setBusy(true)
    try {
      await action.onClick(post)
      goNext()
    } finally {
      setBusy(false)
    }
  }

  const confirmReasonAction = async () => {
    if (!pendingAction || !post) return
    setBusy(true)
    try {
      await pendingAction.onClick(post, reason)
      setPendingAction(null)
      goNext()
    } finally {
      setBusy(false)
    }
  }

  const visibleActions = post ? actions.filter((a) => !a.show || a.show(post)) : []

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background sm:inset-y-0 sm:left-auto sm:right-0 sm:w-[440px] sm:border-l sm:shadow-2xl">
      <div className="flex items-center justify-between gap-2 border-b p-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        <Button variant="ghost" size="sm" onClick={onClose}>
          <X className="h-4 w-4" />
        </Button>
      </div>

      {filters ? <div className="border-b p-3">{filters}</div> : null}

      <div className="relative flex-1 overflow-hidden bg-black">
        {loading && posts.length === 0 ? (
          <div className="flex h-full items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-white" />
          </div>
        ) : !post ? (
          <div className="flex h-full items-center justify-center p-6 text-center text-sm text-white/70">
            No posts match these filters.
          </div>
        ) : (
          <>
            <PostMediaPlayer
              key={post.id}
              source={post}
              autoPlay
              className="h-full w-full !aspect-auto rounded-none"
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
              {post.title ? (
                <p className="line-clamp-2 text-xs text-white/80">{post.title}</p>
              ) : null}
            </div>

            <div className="absolute right-3 top-1/2 flex -translate-y-1/2 flex-col gap-2">
              <Button
                variant="secondary"
                size="icon"
                className="rounded-full"
                onClick={goPrev}
                disabled={index === 0}
              >
                <ChevronUp className="h-4 w-4" />
              </Button>
              <Button
                variant="secondary"
                size="icon"
                className="rounded-full"
                onClick={goNext}
                disabled={index >= posts.length - 1 && !hasMore}
              >
                <ChevronDown className="h-4 w-4" />
              </Button>
            </div>

            <p className="absolute left-3 top-3 rounded bg-black/50 px-2 py-1 text-xs text-white">
              {index + 1} / {posts.length}
              {hasMore ? '+' : ''}
            </p>
          </>
        )}
      </div>

      {post ? (
        <div className="flex flex-wrap gap-2 border-t p-3">
          {visibleActions.map((a) => (
            <Button
              key={a.key}
              size="sm"
              variant={a.variant || 'outline'}
              disabled={busy}
              onClick={() => runAction(a)}
            >
              <a.icon className="mr-1.5 h-3.5 w-3.5" />
              {a.label}
            </Button>
          ))}
        </div>
      ) : null}

      {pendingAction ? (
        <div className="absolute inset-0 z-10 flex items-end bg-black/50 sm:items-center sm:justify-center">
          <div className="w-full space-y-3 rounded-t-lg bg-background p-4 sm:w-96 sm:rounded-lg">
            <h3 className="text-sm font-semibold">{pendingAction.label}</h3>
            <Textarea
              rows={3}
              placeholder="Reason..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setPendingAction(null)} disabled={busy}>
                Cancel
              </Button>
              <Button size="sm" onClick={confirmReasonAction} disabled={busy}>
                Confirm
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
