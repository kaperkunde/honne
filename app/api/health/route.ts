import { healthRoute } from "@kaperkunde/next-kit"

import { prisma } from "@/lib/prisma"

export const dynamic = "force-dynamic"

export const GET = healthRoute({
  checks: { db: () => prisma.$queryRaw`SELECT 1` },
  timeoutMs: 3000,
})
