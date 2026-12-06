import { useState, useEffect, useCallback } from 'react'
import { apiClient, ApiResponse } from '@/lib/api-client'

export interface AppVersionStatItem {
  platform: string
  appVersion: string
  appBuild: string | null
  deviceCount: number
  share: number
  lastSeenAt: string
}

interface AppVersionStatsResponse {
  activeSinceDays: number
  totalDevices: number
  platformTotals: Record<string, number>
  items: AppVersionStatItem[]
}

export interface UseAppVersionStatsParams {
  activeSinceDays?: number
}

function isAppVersionStatsResponse(value: unknown): value is AppVersionStatsResponse {
  if (!value || typeof value !== 'object') return false
  const o = value as Record<string, unknown>
  return Array.isArray(o.items) && typeof o.totalDevices === 'number'
}

export function useAppVersionStats(params: UseAppVersionStatsParams = {}) {
  const [items, setItems] = useState<AppVersionStatItem[]>([])
  const [platformTotals, setPlatformTotals] = useState<Record<string, number>>({})
  const [totalDevices, setTotalDevices] = useState(0)
  const [activeSinceDays, setActiveSinceDays] = useState(params.activeSinceDays || 30)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchStats = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)

      const response = await apiClient.getAppVersionStats({ activeSinceDays: params.activeSinceDays })

      if (!response.success) {
        setError((response as { error?: string }).error || 'Failed to fetch app version stats')
        setItems([])
        setPlatformTotals({})
        setTotalDevices(0)
        return
      }

      const raw = (response as ApiResponse<AppVersionStatsResponse>).data
      if (isAppVersionStatsResponse(raw)) {
        setItems(raw.items)
        setPlatformTotals(raw.platformTotals || {})
        setTotalDevices(raw.totalDevices)
        setActiveSinceDays(raw.activeSinceDays)
      } else {
        setItems([])
        setPlatformTotals({})
        setTotalDevices(0)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred')
      setItems([])
      setPlatformTotals({})
      setTotalDevices(0)
    } finally {
      setLoading(false)
    }
  }, [params.activeSinceDays])

  useEffect(() => {
    fetchStats()
  }, [fetchStats])

  return { items, platformTotals, totalDevices, activeSinceDays, loading, error, refetch: fetchStats }
}
