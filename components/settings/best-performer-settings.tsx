'use client'

import { useEffect, useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { DataTableShell } from '@/components/data-table-shell'
import { PostMediaPlayer } from '@/components/media/post-media-player'
import { Loader2, Play, Save, Search, Trophy, Undo2, XCircle } from 'lucide-react'
import {
  useWeeklyPerformerSettings,
  useWeeklyPerformerLeaderboard,
  useWeeklyPerformerContentLeaderboard,
  useWeeklyPerformerHistory,
  useWeeklyPerformerPosts,
} from '@/hooks/use-weekly-performer'
import { toast } from '@/hooks/use-toast'

interface PreviewablePost {
  title: string | null
  videoUrl: string | null
  thumbnailUrl: string | null
}

function initials(name: string | null, username: string) {
  const source = (name || username || '').trim()
  if (!source) return '?'
  return source.slice(0, 2).toUpperCase()
}

function formatWeekRange(weekStart: string, weekEnd: string) {
  const start = new Date(weekStart)
  const end = new Date(weekEnd)
  const fmt = (d: Date) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  return `${fmt(start)} – ${fmt(end)}`
}

export function BestPerformerSettings() {
  const { awardLabel, enabled, loading, saving, togglingEnabled, error, refetch, save, setFeatureEnabled } =
    useWeeklyPerformerSettings()
  const [labelInput, setLabelInput] = useState('')

  useEffect(() => {
    setLabelInput(awardLabel)
  }, [awardLabel])

  const {
    data: leaderboard,
    loading: leaderboardLoading,
    error: leaderboardError,
  } = useWeeklyPerformerLeaderboard()

  // Posts (not users) ranked by likes -- the same post-based ranking the
  // mobile app shows, so a post can never show up here unless it was
  // actually created this week.
  const {
    data: contentLeaderboard,
    loading: contentLeaderboardLoading,
    error: contentLeaderboardError,
  } = useWeeklyPerformerContentLeaderboard()

  const {
    items: historyItems,
    hasMore: historyHasMore,
    loading: historyLoading,
    loadingMore: historyLoadingMore,
    error: historyError,
    loadMore: loadMoreHistory,
  } = useWeeklyPerformerHistory()

  const {
    posts,
    total: postsTotal,
    hasMore: postsHasMore,
    loading: postsLoading,
    loadingMore: postsLoadingMore,
    error: postsError,
    loadMore: loadMorePosts,
    toggleExclusion,
    togglingPostId,
    searchInput,
    setSearchInput,
  } = useWeeklyPerformerPosts()

  const [previewPost, setPreviewPost] = useState<PreviewablePost | null>(null)

  const isDirty = labelInput.trim() !== awardLabel

  const handleToggleExclusion = async (post: (typeof posts)[number]) => {
    const result = await toggleExclusion(post)
    if (result.success) {
      toast({
        title: post.excluded ? 'Post restored' : 'Post removed from rankings',
        description: post.excluded
          ? 'This post is counted toward Best Performer again.'
          : 'This post stays live on the platform but no longer counts toward Best Performer.',
      })
    } else {
      toast({ title: 'Could not update', description: result.error, variant: 'destructive' })
    }
  }

  const handleSave = async () => {
    const trimmed = labelInput.trim()
    if (!trimmed) {
      toast({
        title: 'Award label required',
        description: 'Enter a value like "$50" to display to users.',
        variant: 'destructive',
      })
      return
    }
    const result = await save(trimmed)
    if (result.success) {
      toast({ title: 'Award label updated', description: `Now showing "${trimmed}" to users.` })
    } else {
      toast({ title: 'Could not save', description: result.error, variant: 'destructive' })
    }
  }

  const handleToggleEnabled = async (next: boolean) => {
    const result = await setFeatureEnabled(next)
    if (result.success) {
      toast({
        title: next ? 'Best Performer enabled' : 'Best Performer disabled',
        description: next
          ? 'Users will now see the weekly leaderboard icon and winner banner.'
          : 'The weekly leaderboard icon and winner banner are hidden from users.',
      })
    } else {
      toast({ title: 'Could not update', description: result.error, variant: 'destructive' })
    }
  }

  return (
    <div className="space-y-6">
      {error ? (
        <Alert variant="destructive">
          <AlertDescription className="flex items-center justify-between gap-2">
            <span>{error}</span>
            <Button variant="outline" size="sm" onClick={() => void refetch()}>
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Trophy className="h-5 w-5" />
            Weekly award
          </CardTitle>
          <CardDescription>
            Shown on the winner&apos;s banner and leaderboard — a display label only, no payment
            is sent automatically. The weekly winner (most likes received Sunday–Saturday noon) is
            selected and announced automatically.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between rounded-lg border p-4">
            <div className="space-y-0.5">
              <Label htmlFor="best-performer-enabled">Show to users</Label>
              <p className="text-sm text-muted-foreground">
                Off by default. Turn on to surface the leaderboard icon and winner banner in the
                mobile app.
              </p>
            </div>
            <Switch
              id="best-performer-enabled"
              checked={enabled}
              disabled={loading || togglingEnabled}
              onCheckedChange={(checked) => void handleToggleEnabled(checked)}
            />
          </div>
          {loading ? (
            <div className="flex items-center gap-2 py-4 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading…
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="award-label">Award label</Label>
                <Input
                  id="award-label"
                  value={labelInput}
                  onChange={(e) => setLabelInput(e.target.value)}
                  placeholder="$50"
                />
              </div>
              <div className="flex items-end">
                <Button onClick={() => void handleSave()} disabled={saving || !isDirty}>
                  {saving ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4 mr-2" />
                  )}
                  Save
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>This week so far</CardTitle>
          <CardDescription>
            {leaderboard ? (
              <>
                {formatWeekRange(leaderboard.weekStart, leaderboard.weekEnd)} ·{' '}
                {leaderboard.totalParticipants.toLocaleString()} participant
                {leaderboard.totalParticipants !== 1 ? 's' : ''}
              </>
            ) : (
              'Live top 10, refreshes automatically.'
            )}{' '}
            Ranked by post (posted this week), same as the mobile app — a
            creator with multiple posts can appear more than once.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {leaderboardError ? (
            <p className="text-sm text-destructive mb-2">{leaderboardError}</p>
          ) : null}
          {contentLeaderboardError ? (
            <p className="text-sm text-destructive mb-2">{contentLeaderboardError}</p>
          ) : null}
          <DataTableShell
            minWidth="560px"
            loading={contentLeaderboardLoading}
            empty={!contentLeaderboardLoading && (contentLeaderboard?.topContent.length ?? 0) === 0}
            emptyMessage="No posts ranked yet this week."
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-14">Rank</TableHead>
                  <TableHead>Post</TableHead>
                  <TableHead>User</TableHead>
                  <TableHead className="text-right">Likes this week</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(contentLeaderboard?.topContent ?? []).map((entry) => (
                  <TableRow key={entry.postId}>
                    <TableCell className="font-medium">
                      {entry.rank === 1 ? (
                        <Badge className="gap-1">
                          <Trophy className="h-3 w-3" />1
                        </Badge>
                      ) : (
                        entry.rank
                      )}
                    </TableCell>
                    <TableCell className="max-w-[220px]">
                      <button
                        type="button"
                        className="group flex items-center gap-2 text-left"
                        onClick={() =>
                          setPreviewPost({
                            title: entry.title,
                            videoUrl: entry.videoUrl,
                            thumbnailUrl: entry.thumbnailUrl,
                          })
                        }
                      >
                        <span className="relative h-10 w-10 shrink-0 overflow-hidden rounded bg-muted">
                          {entry.thumbnailUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={entry.thumbnailUrl}
                              alt=""
                              className="h-full w-full object-cover"
                            />
                          ) : null}
                          <span className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 transition-opacity group-hover:opacity-100">
                            <Play className="h-4 w-4 fill-white text-white" />
                          </span>
                        </span>
                        <span className="truncate text-sm font-medium underline-offset-2 group-hover:underline">
                          {entry.title || 'Untitled'}
                        </span>
                      </button>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Avatar className="h-7 w-7">
                          <AvatarImage src={entry.avatarUrl ?? undefined} alt={entry.username} />
                          <AvatarFallback>{initials(entry.name, entry.username)}</AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">
                            {entry.name || entry.username}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">
                            @{entry.username}
                          </p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-right font-medium">
                      {entry.likesCount.toLocaleString()}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </DataTableShell>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Posts this week</CardTitle>
          <CardDescription>
            Posts from this week with at least one like (i.e. in contention for the rankings),
            plus any post you&apos;ve already removed. Remove a post to drop it out of the Best
            Performer calculation — it stays live on the platform otherwise.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="relative mb-4 max-w-sm">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by title or username…"
              className="pl-8"
            />
          </div>
          {postsError ? <p className="text-sm text-destructive mb-2">{postsError}</p> : null}
          <DataTableShell
            minWidth="640px"
            loading={postsLoading}
            empty={!postsLoading && posts.length === 0}
            emptyMessage={searchInput ? 'No posts match your search.' : 'No posts uploaded yet this week.'}
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Post</TableHead>
                  <TableHead>User</TableHead>
                  <TableHead className="text-right">Likes</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {posts.map((post) => (
                  <TableRow key={post.postId}>
                    <TableCell className="max-w-[220px]">
                      <button
                        type="button"
                        className="group flex items-center gap-2 text-left"
                        onClick={() =>
                          setPreviewPost({
                            title: post.title,
                            videoUrl: post.videoUrl,
                            thumbnailUrl: post.thumbnailUrl,
                          })
                        }
                      >
                        <span className="relative h-10 w-10 shrink-0 overflow-hidden rounded bg-muted">
                          {post.thumbnailUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={post.thumbnailUrl}
                              alt=""
                              className="h-full w-full object-cover"
                            />
                          ) : null}
                          <span className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 transition-opacity group-hover:opacity-100">
                            <Play className="h-4 w-4 fill-white text-white" />
                          </span>
                        </span>
                        <span className="truncate text-sm font-medium underline-offset-2 group-hover:underline">
                          {post.title || 'Untitled'}
                        </span>
                      </button>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Avatar className="h-7 w-7">
                          <AvatarImage src={post.avatarUrl ?? undefined} alt={post.username} />
                          <AvatarFallback>{initials(post.name, post.username)}</AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">
                            {post.name || post.username}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">
                            @{post.username}
                          </p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-right font-medium">
                      {post.likesCount.toLocaleString()}
                    </TableCell>
                    <TableCell>
                      {post.excluded ? (
                        <Badge variant="secondary">Removed from rankings</Badge>
                      ) : (
                        <Badge variant="outline">Counted</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant={post.excluded ? 'outline' : 'ghost'}
                        size="sm"
                        disabled={togglingPostId === post.postId}
                        onClick={() => void handleToggleExclusion(post)}
                      >
                        {togglingPostId === post.postId ? (
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        ) : post.excluded ? (
                          <Undo2 className="h-4 w-4 mr-2" />
                        ) : (
                          <XCircle className="h-4 w-4 mr-2" />
                        )}
                        {post.excluded ? 'Restore' : 'Remove'}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </DataTableShell>
          {postsHasMore ? (
            <div className="flex justify-center mt-4">
              <Button variant="outline" size="sm" onClick={loadMorePosts} disabled={postsLoadingMore}>
                {postsLoadingMore ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
                Load more ({posts.length}/{postsTotal})
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Past winners</CardTitle>
          <CardDescription>History of previous weeks&apos; Best Performers.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {historyError ? <p className="text-sm text-destructive">{historyError}</p> : null}
          <DataTableShell
            minWidth="640px"
            loading={historyLoading}
            empty={!historyLoading && historyItems.length === 0}
            emptyMessage="No weeks have completed yet."
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Week</TableHead>
                  <TableHead>Winner</TableHead>
                  <TableHead className="text-right">Likes</TableHead>
                  <TableHead className="text-right">Award</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {historyItems.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="text-sm text-muted-foreground">
                      {formatWeekRange(item.weekStart, item.weekEnd)}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Avatar className="h-7 w-7">
                          <AvatarImage src={item.avatarUrl ?? undefined} alt={item.username} />
                          <AvatarFallback>{initials(item.name, item.username)}</AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">
                            {item.name || item.username}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">
                            @{item.username}
                          </p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-right">{item.likesCount.toLocaleString()}</TableCell>
                    <TableCell className="text-right">
                      <Badge variant="secondary">{item.awardLabel}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </DataTableShell>
          {historyHasMore ? (
            <div className="flex justify-center">
              <Button variant="outline" size="sm" onClick={loadMoreHistory} disabled={historyLoadingMore}>
                {historyLoadingMore ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
                Load more
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Dialog open={!!previewPost} onOpenChange={(open) => !open && setPreviewPost(null)}>
        <DialogContent className="max-w-md gap-0 overflow-hidden p-0">
          <DialogHeader className="p-4 pb-2">
            <DialogTitle className="truncate pr-6">
              {previewPost?.title || 'Untitled'}
            </DialogTitle>
          </DialogHeader>
          <div className="aspect-[9/16] max-h-[70vh] bg-black">
            {previewPost ? (
              <PostMediaPlayer
                source={{ videoUrl: previewPost.videoUrl, thumbnail_url: previewPost.thumbnailUrl }}
                title={previewPost.title}
                autoPlay
                fill
              />
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
