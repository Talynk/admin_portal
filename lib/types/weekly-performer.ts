export interface WeeklyPerformerEntry {
  rank: number
  userId: string
  username: string
  name: string | null
  avatarUrl: string | null
  likesCount: number
}

export interface WeeklyPerformerLeaderboard {
  weekStart: string
  weekEnd: string
  awardLabel: string
  topTen: WeeklyPerformerEntry[]
  myRank: number | null
  totalParticipants: number
}

export interface WeeklyPerformerContentEntry {
  rank: number
  postId: string
  title: string | null
  thumbnailUrl: string | null
  videoUrl: string | null
  likesCount: number
  userId: string
  username: string
  name: string | null
  avatarUrl: string | null
}

export interface WeeklyPerformerContentLeaderboard {
  weekStart: string
  weekEnd: string
  topContent: WeeklyPerformerContentEntry[]
}

export interface WeeklyPerformerHistoryItem {
  id: string
  weekStart: string
  weekEnd: string
  userId: string
  username: string
  name: string | null
  avatarUrl: string | null
  likesCount: number
  awardLabel: string
}

export interface WeeklyPerformerHistoryResponse {
  items: WeeklyPerformerHistoryItem[]
  nextCursor: string | null
}

export interface WeeklyPerformerPost {
  postId: string
  title: string | null
  thumbnailUrl: string | null
  videoUrl: string | null
  hlsUrl: string | null
  likesCount: number
  excluded: boolean
  excludedAt: string | null
  userId: string
  username: string
  name: string | null
  avatarUrl: string | null
}

export interface WeeklyPerformerPostsResponse {
  weekStart: string
  weekEnd: string
  posts: WeeklyPerformerPost[]
  total: number
}
