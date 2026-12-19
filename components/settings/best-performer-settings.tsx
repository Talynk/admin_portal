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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { DataTableShell } from '@/components/data-table-shell'
import { Loader2, Save, Trophy, Undo2, XCircle } from 'lucide-react'
import {
  useWeeklyPerformerSettings,
  useWeeklyPerformerLeaderboard,
  useWeeklyPerformerHistory,
  useWeeklyPerformerPosts,
} from '@/hooks/use-weekly-performer'
import { toast } from '@/hooks/use-toast'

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
  } = useWeeklyPerformerPosts()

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
            )}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {leaderboardError ? (
            <p className="text-sm text-destructive mb-2">{leaderboardError}</p>
          ) : null}
          <DataTableShell
            minWidth="560px"
            loading={leaderboardLoading}
            empty={!leaderboardLoading && (leaderboard?.topTen.length ?? 0) === 0}
            emptyMessage="No likes recorded yet this week."
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-14">Rank</TableHead>
                  <TableHead>User</TableHead>
                  <TableHead className="text-right">Likes this week</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(leaderboard?.topTen ?? []).map((entry) => (
                  <TableRow key={entry.userId}>
                    <TableCell className="font-medium">
                      {entry.rank === 1 ? (
                        <Badge className="gap-1">
                          <Trophy className="h-3 w-3" />1
                        </Badge>
                      ) : (
                        entry.rank
                      )}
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
          {postsError ? <p className="text-sm text-destructive mb-2">{postsError}</p> : null}
          <DataTableShell
            minWidth="640px"
            loading={postsLoading}
            empty={!postsLoading && posts.length === 0}
            emptyMessage="No posts uploaded yet this week."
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
                      <p className="text-sm font-medium truncate">{post.title || 'Untitled'}</p>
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
    </div>
  )
}
