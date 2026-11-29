"use client"

import { useEffect, useState } from "react"
import { useParams, useRouter } from "next/navigation"
import { ProtectedRoute } from "@/components/protected-route"
import { DashboardLayout } from "@/components/dashboard-layout"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  ArrowLeft,
  Calendar,
  CheckCircle,
  Clock,
  Eye,
  Heart,
  Loader2,
  ShieldCheck,
  TrendingUp,
  Trophy,
} from "lucide-react"
import { apiClient } from "@/lib/api-client"
import { toast } from "@/hooks/use-toast"

interface ApproverDetail {
  id: string
  username: string
  email: string
  status: string
  joinedDate: string
  lastActive: string | null
  permissions?: string[]
  statistics: {
    approved: number
    rejected: number
    pending: number
    challengeReviewed: number
    totalPosts: number
    averageResponseTime: number
  }
  recentActivity: {
    id: string
    title: string | null
    status: string
    date: string
    is_challenge_post: boolean
  }[]
}

interface ReviewedPost {
  id: string
  title: string | null
  status: string
  decision: string
  reviewedAt: string
  approvedAt: string | null
  user: { id: string; username: string } | null
  category: { id: string; name: string } | null
  views: number | null
  likes: number | null
  shares: number | null
}

interface Pagination {
  currentPage: number
  totalPages: number
  totalCount: number
  hasNext: boolean
  hasPrev: boolean
}

// Keep in sync with the PERMISSION_OPTIONS list on the approvers index page.
const PERMISSION_LABELS: Record<string, string> = {
  approve_posts: "Approve posts",
  reject_posts: "Reject posts",
  suspend_posts: "Suspend posts",
  review_flagged: "Review flagged content",
  review_challenges: "Review challenge documents",
  shadow_ban: "Shadow ban",
}

function statusBadge(status: string) {
  switch (status) {
    case "active":
      return <Badge className="bg-green-100 text-green-800 hover:bg-green-100">Active</Badge>
    case "suspended":
      return <Badge className="bg-red-100 text-red-800 hover:bg-red-100">Suspended</Badge>
    case "inactive":
      return <Badge variant="secondary">Inactive</Badge>
    case "pending":
      return <Badge className="bg-yellow-100 text-yellow-800 hover:bg-yellow-100">Pending</Badge>
    default:
      return <Badge variant="secondary">{status}</Badge>
  }
}

function decisionBadge(decision: string) {
  switch (decision) {
    case "approved":
      return <Badge className="bg-green-100 text-green-800 hover:bg-green-100">Approved</Badge>
    case "rejected":
      return <Badge className="bg-red-100 text-red-800 hover:bg-red-100">Rejected</Badge>
    case "pending":
      return <Badge className="bg-yellow-100 text-yellow-800 hover:bg-yellow-100">Pending</Badge>
    default:
      return <Badge variant="secondary">{decision}</Badge>
  }
}

export default function ApproverDetailPage() {
  const params = useParams()
  const router = useRouter()
  const approverId = params.id as string

  const [approver, setApprover] = useState<ApproverDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)

  const [posts, setPosts] = useState<ReviewedPost[]>([])
  const [postsLoading, setPostsLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState("all")
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState<Pagination | null>(null)

  useEffect(() => {
    if (!approverId) return
    let cancelled = false
    setLoading(true)
    setNotFound(false)
    apiClient
      .getApproverById(approverId)
      .then((res: any) => {
        if (cancelled) return
        if (res.success && res.data?.approver) {
          setApprover(res.data.approver)
        } else {
          setNotFound(true)
        }
      })
      .catch(() => {
        if (!cancelled) setNotFound(true)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [approverId])

  useEffect(() => {
    if (!approverId) return
    let cancelled = false
    setPostsLoading(true)
    apiClient
      .getApproverReviewedPosts(approverId, {
        page,
        limit: 20,
        status: statusFilter === "all" ? undefined : statusFilter,
      })
      .then((res: any) => {
        if (cancelled) return
        if (res.success && res.data) {
          setPosts(res.data.posts || [])
          setPagination(res.data.pagination || null)
        } else {
          toast({ title: "Failed to load reviewed posts", description: res.error, variant: "destructive" })
        }
      })
      .catch(() => {
        if (!cancelled) toast({ title: "Failed to load reviewed posts", variant: "destructive" })
      })
      .finally(() => {
        if (!cancelled) setPostsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [approverId, page, statusFilter])

  if (loading) {
    return (
      <ProtectedRoute>
        <DashboardLayout>
          <div className="flex h-[60vh] items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        </DashboardLayout>
      </ProtectedRoute>
    )
  }

  if (notFound || !approver) {
    return (
      <ProtectedRoute>
        <DashboardLayout>
          <div className="p-6">
            <div className="text-center py-8">
              <p className="text-muted-foreground">Approver not found.</p>
              <Button variant="outline" size="sm" className="mt-4" onClick={() => router.push("/dashboard/approvers")}>
                <ArrowLeft className="w-4 h-4 mr-2" />
                Back to approvers
              </Button>
            </div>
          </div>
        </DashboardLayout>
      </ProtectedRoute>
    )
  }

  const stats = approver.statistics
  const approvalRate = stats.totalPosts > 0 ? ((stats.approved / stats.totalPosts) * 100).toFixed(1) : "0.0"

  return (
    <ProtectedRoute>
      <DashboardLayout>
        <div className="p-6 space-y-6">
          {/* Header */}
          <div className="flex items-center gap-4">
            <Button variant="outline" size="sm" onClick={() => router.back()} className="hover:bg-muted transition-colors">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back
            </Button>
            <div>
              <h1 className="text-2xl font-bold">Approver Details</h1>
              <p className="text-muted-foreground">Review performance and activity</p>
            </div>
          </div>

          {/* Approver Profile */}
          <Card>
            <CardHeader>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                <Avatar className="h-16 w-16">
                  <AvatarFallback className="text-lg">{approver.username?.slice(0, 2).toUpperCase() || "AP"}</AvatarFallback>
                </Avatar>
                <div className="flex-1">
                  <CardTitle className="text-xl">{approver.username}</CardTitle>
                  <CardDescription className="text-base">{approver.email}</CardDescription>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {statusBadge(approver.status)}
                    {(approver.permissions || []).map((p) => (
                      <Badge key={p} variant="outline" className="gap-1">
                        <ShieldCheck className="h-3 w-3" />
                        {PERMISSION_LABELS[p] || p}
                      </Badge>
                    ))}
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-sm text-muted-foreground">Joined</p>
                  <p className="font-medium">{new Date(approver.joinedDate).toLocaleDateString()}</p>
                  <p className="text-sm text-muted-foreground mt-1">Last Active</p>
                  <p className="font-medium">
                    {approver.lastActive ? new Date(approver.lastActive).toLocaleString() : "Never"}
                  </p>
                </div>
              </div>
            </CardHeader>
          </Card>

          {/* Performance Stats */}
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Total Reviewed</CardTitle>
                <CheckCircle className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stats.totalPosts.toLocaleString()}</div>
                <p className="text-xs text-muted-foreground">
                  {stats.approved} approved, {stats.rejected} rejected
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Approval Rate</CardTitle>
                <TrendingUp className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{approvalRate}%</div>
                <p className="text-xs text-muted-foreground">Of all reviewed content</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Avg Response Time</CardTitle>
                <Clock className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stats.averageResponseTime.toFixed(1)}h</div>
                <p className="text-xs text-muted-foreground">From upload to decision</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Challenge Content</CardTitle>
                <Trophy className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stats.challengeReviewed}</div>
                <p className="text-xs text-muted-foreground">Challenge submissions reviewed</p>
              </CardContent>
            </Card>
          </div>

          {/* Recent activity */}
          <Card>
            <CardHeader>
              <CardTitle>Recent Activity</CardTitle>
              <CardDescription>The last posts {approver.username} took action on</CardDescription>
            </CardHeader>
            <CardContent>
              {approver.recentActivity.length === 0 ? (
                <p className="py-4 text-center text-sm text-muted-foreground">No activity yet.</p>
              ) : (
                <div className="space-y-2">
                  {approver.recentActivity.map((item) => (
                    <div key={item.id} className="flex items-center justify-between rounded-lg border p-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{item.title || "Untitled post"}</p>
                        <p className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Calendar className="h-3 w-3" />
                          {new Date(item.date).toLocaleString()}
                          {item.is_challenge_post && (
                            <Badge variant="outline" className="ml-1 gap-1 text-xs">
                              <Trophy className="h-3 w-3" />
                              Challenge
                            </Badge>
                          )}
                        </p>
                      </div>
                      {statusBadge(item.status)}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Reviewed Posts */}
          <Card>
            <CardHeader>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle>Reviewed Posts</CardTitle>
                  <CardDescription>
                    {pagination ? `${pagination.totalCount} total` : "Posts reviewed by this approver"}
                  </CardDescription>
                </div>
                <Select
                  value={statusFilter}
                  onValueChange={(v) => {
                    setStatusFilter(v)
                    setPage(1)
                  }}
                >
                  <SelectTrigger className="w-full sm:w-[180px]">
                    <SelectValue placeholder="Filter by status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Status</SelectItem>
                    <SelectItem value="approved">Approved</SelectItem>
                    <SelectItem value="rejected">Rejected</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent>
              {postsLoading ? (
                <div className="flex h-32 items-center justify-center">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              ) : posts.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">No posts match this filter.</p>
              ) : (
                <div className="border rounded-lg">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Post</TableHead>
                        <TableHead>Creator</TableHead>
                        <TableHead>Decision</TableHead>
                        <TableHead>Reviewed At</TableHead>
                        <TableHead>Engagement</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {posts.map((post) => (
                        <TableRow key={post.id} className="hover:bg-muted/50 transition-colors">
                          <TableCell>
                            <div className="min-w-0">
                              <p className="font-medium text-sm truncate max-w-xs">{post.title || "Untitled post"}</p>
                              <p className="text-xs text-muted-foreground">
                                {post.category?.name || "Uncategorized"}
                              </p>
                            </div>
                          </TableCell>
                          <TableCell>
                            <span className="text-sm">{post.user?.username ? `@${post.user.username}` : "Unknown"}</span>
                          </TableCell>
                          <TableCell>{decisionBadge(post.decision)}</TableCell>
                          <TableCell>
                            <div className="text-sm">
                              {new Date(post.reviewedAt).toLocaleDateString()}
                              <p className="text-xs text-muted-foreground">
                                {new Date(post.reviewedAt).toLocaleTimeString()}
                              </p>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-3 text-xs text-muted-foreground">
                              <span className="flex items-center gap-1">
                                <Eye className="w-3 h-3" />
                                {(post.views ?? 0).toLocaleString()}
                              </span>
                              <span className="flex items-center gap-1">
                                <Heart className="w-3 h-3" />
                                {(post.likes ?? 0).toLocaleString()}
                              </span>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}

              {pagination && pagination.totalPages > 1 && (
                <div className="mt-4 flex items-center justify-between">
                  <p className="text-sm text-muted-foreground">
                    Page {pagination.currentPage} of {pagination.totalPages}
                  </p>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!pagination.hasPrev}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!pagination.hasNext}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </DashboardLayout>
    </ProtectedRoute>
  )
}
