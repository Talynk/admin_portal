"use client";

import { useState } from "react";
import { ProtectedRoute } from "@/components/protected-route";
import { DashboardLayout } from "@/components/dashboard-layout";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DataTableShell } from "@/components/data-table-shell";
import { AlertCircle, Smartphone } from "lucide-react";
import { useAppVersionStats } from "@/hooks/use-app-version-stats";

const WINDOW_OPTIONS = [
  { value: "7", label: "Active in last 7 days" },
  { value: "30", label: "Active in last 30 days" },
  { value: "90", label: "Active in last 90 days" },
];

function platformBadgeVariant(platform: string): "default" | "secondary" {
  return platform.toLowerCase() === "ios" ? "default" : "secondary";
}

export default function AppVersionsPage() {
  const [windowDays, setWindowDays] = useState("30");
  const { items, platformTotals, totalDevices, loading, error, refetch } =
    useAppVersionStats({ activeSinceDays: parseInt(windowDays, 10) });

  return (
    <ProtectedRoute>
      <DashboardLayout>
        <div className="space-y-6">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">App Versions</h1>
            <p className="text-muted-foreground">
              Which mobile app version and build real devices are actually running,
              reported by the app itself on every request — not just what was last
              submitted to the App Store / Play Store.
            </p>
          </div>

          {error && (
            <Card className="border-red-200 bg-red-50 dark:bg-red-950/20">
              <CardContent className="pt-6">
                <div className="flex items-center gap-2 text-red-800 dark:text-red-200">
                  <AlertCircle className="h-4 w-4" />
                  <span className="font-medium">Error loading app version stats</span>
                </div>
                <p className="text-red-600 dark:text-red-300 mt-1">{error}</p>
                <Button variant="outline" size="sm" onClick={() => refetch()} className="mt-2">
                  Try again
                </Button>
              </CardContent>
            </Card>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Devices in window</CardDescription>
                <CardTitle className="text-2xl">{totalDevices.toLocaleString()}</CardTitle>
              </CardHeader>
            </Card>
            {["ios", "android"].map((platform) => (
              <Card key={platform}>
                <CardHeader className="pb-2">
                  <CardDescription className="capitalize">{platform}</CardDescription>
                  <CardTitle className="text-2xl">
                    {(platformTotals[platform] || 0).toLocaleString()}
                  </CardTitle>
                </CardHeader>
              </Card>
            ))}
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Smartphone className="h-5 w-5" />
                Version distribution
              </CardTitle>
              <CardDescription>
                {items.length} version{items.length !== 1 ? "s" : ""} in use.
              </CardDescription>
              <div className="pt-2">
                <Select value={windowDays} onValueChange={setWindowDays}>
                  <SelectTrigger className="w-full sm:w-[260px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {WINDOW_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent>
              <DataTableShell
                minWidth="720px"
                loading={loading}
                empty={!loading && items.length === 0}
                emptyMessage="No version data reported yet."
              >
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Platform</TableHead>
                      <TableHead>Version</TableHead>
                      <TableHead>Build</TableHead>
                      <TableHead>Devices</TableHead>
                      <TableHead>Share</TableHead>
                      <TableHead>Last seen</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {items.map((item) => (
                      <TableRow key={`${item.platform}-${item.appVersion}-${item.appBuild}`}>
                        <TableCell>
                          <Badge variant={platformBadgeVariant(item.platform)} className="capitalize">
                            {item.platform}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-medium">{item.appVersion}</TableCell>
                        <TableCell className="text-muted-foreground">{item.appBuild || "—"}</TableCell>
                        <TableCell>{item.deviceCount.toLocaleString()}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Progress value={Math.round(item.share * 100)} className="w-24" />
                            <span className="text-xs text-muted-foreground w-10 shrink-0">
                              {Math.round(item.share * 100)}%
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="text-muted-foreground text-sm">
                          {new Date(item.lastSeenAt).toLocaleString()}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </DataTableShell>
            </CardContent>
          </Card>
        </div>
      </DashboardLayout>
    </ProtectedRoute>
  );
}
