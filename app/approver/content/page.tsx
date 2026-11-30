"use client"

import { useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import { ApproverProtectedRoute } from "@/components/approver-protected-route"
import { ApproverLayout } from "@/components/approver-layout"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Input } from "@/components/ui/input"
import { ApproverPostReviewQueue } from "@/components/approver-post-review-queue"
import { ReviewFeedPanel, type ReviewFeedAction, type ReviewFeedPost } from "@/components/review-feed-panel"
import { useApproverPosts } from "@/hooks/use-approver-posts"
import { useApproverAuth } from "@/components/approver-auth-provider"
import { useDebouncedValue } from "@/hooks/use-debounced-value"
import { apiClient } from "@/lib/api-client"
import { toast } from "@/hooks/use-toast"
import { Film, Ban, EyeOff, Eye, CheckCircle, Search } from "lucide-react"

type ContentTab = "suspended" | "pending" | "reviewed" | "all"

export default function ApproverContentPage() {
  const searchParams = useSearchParams()
  const tabParam = searchParams.get("tab")
  const [activeTab, setActiveTab] = useState<ContentTab>("suspended")
  const { approver, refreshApprover } = useApproverAuth()
  const canShadowBan = !!approver?.permissions?.includes("shadow_ban")

  // Permissions are cached at login and only refreshed on app mount; an
  // admin can grant shadow_ban while this approver already has this page
  // open from earlier, so pick up any change as soon as they land here.
  useEffect(() => {
    void refreshApprover()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const [reviewFeedOpen, setReviewFeedOpen] = useState(false)
  const [feedPage, setFeedPage] = useState(1)
  const [feedStatus, setFeedStatus] = useState("all")
  // Default to hiding shadow-banned content -- only show it when someone
  // deliberately switches this to "Shadow Banned Only" (or "Any").
  const [feedShadowBan, setFeedShadowBan] = useState<"all" | "only" | "exclude">("exclude")
  const [feedSearchInput, setFeedSearchInput] = useState("")
  const feedSearch = useDebouncedValue(feedSearchInput, 400)

  useEffect(() => {
    if (tabParam === "pending" || tabParam === "reviewed" || tabParam === "suspended" || tabParam === "all") {
      setActiveTab(tabParam)
    }
  }, [tabParam])

  useEffect(() => {
    setFeedPage(1)
  }, [feedStatus, feedShadowBan, feedSearch])

  // "All Content" view backing the Review Feed -- every status, admin-style,
  // unlike the other tabs which are each pinned to one status.
  const { posts, pagination, loading, refetch } = useApproverPosts({
    variant: "all",
    page: feedPage,
    limit: 20,
    status: feedStatus,
    shadowBanned: feedShadowBan === "only" ? true : feedShadowBan === "exclude" ? false : undefined,
    search: feedSearch,
    enabled: reviewFeedOpen,
    // The feed scrolls continuously -- each load-more page should add on to
    // what's already showing, not replace it out from under the viewer.
    accumulate: true,
  })

  const reviewFeedActions: ReviewFeedAction[] = [
    {
      key: "approve",
      label: "Approve",
      icon: CheckCircle,
      variant: "default",
      show: (p) => p.status === "draft",
      onClick: async (p) => {
        const res = await apiClient.approverApprovePost(p.id)
        if (res.success) {
          toast({ title: "Post approved" })
          refetch()
        } else {
          toast({ title: "Approve failed", description: res.error, variant: "destructive" })
        }
      },
    },
    {
      key: "suspend",
      label: "Suspend",
      icon: Ban,
      variant: "destructive",
      requiresReason: true,
      show: (p) => p.status === "active",
      onClick: async (p, reason) => {
        const res = await apiClient.approverSuspendPost(p.id, reason || "")
        if (res.success) {
          toast({ title: "Post suspended" })
          refetch()
        } else {
          toast({ title: "Suspend failed", description: res.error, variant: "destructive" })
        }
      },
    },
    ...(canShadowBan
      ? ([
          {
            key: "shadow_ban",
            label: "Shadow Ban",
            icon: EyeOff,
            show: (p: ReviewFeedPost) => !p.is_shadow_banned,
            onClick: async (p: ReviewFeedPost, reason?: string) => {
              const res = await apiClient.approverShadowBanPost(p.id, reason)
              if (res.success) {
                toast({ title: "Post shadow banned" })
                refetch()
              } else {
                toast({ title: "Shadow ban failed", description: res.error, variant: "destructive" })
              }
            },
          },
          {
            key: "unshadow_ban",
            label: "Lift Shadow Ban",
            icon: Eye,
            show: (p: ReviewFeedPost) => !!p.is_shadow_banned,
            onClick: async (p: ReviewFeedPost) => {
              const res = await apiClient.approverUnShadowBanPost(p.id)
              if (res.success) {
                toast({ title: "Shadow ban lifted" })
                refetch()
              } else {
                toast({ title: "Failed", description: res.error, variant: "destructive" })
              }
            },
          },
        ] as ReviewFeedAction[])
      : []),
  ]

  return (
    <ApproverProtectedRoute>
      <ApproverLayout>
        <div className="space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-3xl font-bold tracking-tight">Content Review</h1>
              <p className="text-muted-foreground">
                Review suspended posts and general draft submissions. For moderated challenge drafts
                with participant documents, use the Challenges hub.
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => setReviewFeedOpen(true)}>
              <Film className="w-4 h-4 mr-1.5" />
              Review Feed
            </Button>
          </div>

          <Tabs
            value={activeTab}
            onValueChange={(v) => setActiveTab(v as ContentTab)}
          >
            <TabsList>
              <TabsTrigger value="suspended">Suspended</TabsTrigger>
              <TabsTrigger value="pending">Pending drafts</TabsTrigger>
              <TabsTrigger value="reviewed">Reviewed</TabsTrigger>
              <TabsTrigger value="all">All Content</TabsTrigger>
            </TabsList>

            <TabsContent value="suspended" className="mt-4">
              <Card>
                <CardHeader>
                  <CardTitle>Suspended posts</CardTitle>
                  <CardDescription>
                    Posts flagged by moderators or with multiple reports awaiting your decision.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ApproverPostReviewQueue variant="suspended" canShadowBan={canShadowBan} />
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="pending" className="mt-4">
              <Card>
                <CardHeader>
                  <CardTitle>Pending drafts</CardTitle>
                  <CardDescription>
                    All draft posts from the general pending queue. Toggle challenge-only to focus
                    on challenge submissions — use Challenges → Pending posts for the full
                    moderated queue with participant documents.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ApproverPostReviewQueue variant="pending" showChallengeOnlyToggle canShadowBan={canShadowBan} />
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="reviewed" className="mt-4">
              <Card>
                <CardHeader>
                  <CardTitle>Review history</CardTitle>
                  <CardDescription>Posts you have previously approved.</CardDescription>
                </CardHeader>
                <CardContent>
                  <ApproverPostReviewQueue variant="approved" canShadowBan={canShadowBan} />
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="all" className="mt-4">
              <Card>
                <CardHeader>
                  <CardTitle>All content</CardTitle>
                  <CardDescription>
                    Every post regardless of status, for general content management -- same display
                    as the other queues, just not limited to one status.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ApproverPostReviewQueue variant="all" canShadowBan={canShadowBan} />
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>

        <ReviewFeedPanel
          open={reviewFeedOpen}
          onClose={() => setReviewFeedOpen(false)}
          title="Content Review Feed"
          posts={posts as unknown as ReviewFeedPost[]}
          loading={loading}
          hasMore={!!pagination && feedPage < pagination.totalPages}
          onLoadMore={() => setFeedPage((p) => (pagination ? Math.min(pagination.totalPages, p + 1) : p))}
          actions={reviewFeedActions}
          filters={
            <div className="flex flex-wrap gap-2">
              <div className="relative w-full sm:w-[220px]">
                <Search className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="h-8 pl-7 text-xs"
                  placeholder="Search by ID, title, username…"
                  value={feedSearchInput}
                  onChange={(e) => setFeedSearchInput(e.target.value)}
                />
              </div>
              <Select value={feedStatus} onValueChange={setFeedStatus}>
                <SelectTrigger className="h-8 w-[140px] text-xs">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="draft">Draft</SelectItem>
                  <SelectItem value="suspended">Suspended</SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={feedShadowBan}
                onValueChange={(v) => setFeedShadowBan(v as typeof feedShadowBan)}
              >
                <SelectTrigger className="h-8 w-[160px] text-xs">
                  <SelectValue placeholder="Shadow ban" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Shadow ban: Any</SelectItem>
                  <SelectItem value="only">Shadow Banned Only</SelectItem>
                  <SelectItem value="exclude">Not Shadow Banned</SelectItem>
                </SelectContent>
              </Select>
            </div>
          }
        />
      </ApproverLayout>
    </ApproverProtectedRoute>
  )
}
