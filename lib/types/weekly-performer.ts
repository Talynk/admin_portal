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
