"use client"

import type React from "react"
import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { useApproverAuth } from "./approver-auth-provider"

export function ApproverProtectedRoute({ children }: { children: React.ReactNode }) {
  const { approver, isLoading } = useApproverAuth()
  const router = useRouter()

  useEffect(() => {
    if (!isLoading && !approver) {
      // Straight to the real login page -- `/approver/login` is only a
      // redirect shim that immediately bounces to `/` itself.
      router.replace("/")
    }
  }, [approver, isLoading, router])

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
      </div>
    )
  }

  if (!approver) {
    return null
  }

  return <>{children}</>
}
