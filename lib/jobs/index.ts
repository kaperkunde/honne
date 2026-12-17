import type { Job, JobRunStore } from "@kaperkunde/next-kit/scheduler"
import { dailyRunKey } from "@kaperkunde/next-kit/scheduler"
import { isUniqueViolation } from "@kaperkunde/next-kit/prisma"

import { prisma } from "@/lib/prisma"

const DAY_MS = 24 * 60 * 60 * 1000

/** Claims a run in the JobRun table: unique on (name, runKey), so one container runs it. */
export const jobRunStore: JobRunStore = {
  async claim(name, runKey) {
    try {
      const row = await prisma.jobRun.create({ data: { name, runKey } })
      return row.id
    } catch (error) {
      if (isUniqueViolation(error)) return null
      throw error
    }
  },
  async finish(id, outcome) {
    await prisma.jobRun.update({
      where: { id },
      data: { finishedAt: new Date(), outcome: outcome.slice(0, 500) },
    })
  },
}

/** Daily: expired magic links, verification tokens and sessions. */
export const purgeTokens: Job = {
  name: "purge-tokens",
  cron: "17 3 * * *",
  timezone: "UTC",
  runKey: dailyRunKey,
  async run(now) {
    const [links, tokens, sessions] = await Promise.all([
      prisma.magicLink.deleteMany({ where: { expiresAt: { lt: now } } }),
      prisma.verification.deleteMany({ where: { expiresAt: { lt: now } } }),
      prisma.session.deleteMany({ where: { expiresAt: { lt: now } } }),
    ])
    return `magic links ${links.count}, verifications ${tokens.count}, sessions ${sessions.count}`
  },
}

/** Daily: accounts that never confirmed their email within 7 days. */
export const purgeUnverified: Job = {
  name: "purge-unverified",
  cron: "27 3 * * *",
  timezone: "UTC",
  runKey: dailyRunKey,
  async run(now) {
    const result = await prisma.user.deleteMany({
      where: {
        emailVerified: false,
        createdAt: { lt: new Date(now.getTime() - 7 * DAY_MS) },
      },
    })
    return `unverified accounts ${result.count}`
  },
}

/** Weekly: job records older than 90 days. */
export const purgeJobRuns: Job = {
  name: "purge-job-runs",
  cron: "37 3 * * 0",
  timezone: "UTC",
  runKey: dailyRunKey,
  async run(now) {
    const result = await prisma.jobRun.deleteMany({
      where: { startedAt: { lt: new Date(now.getTime() - 90 * DAY_MS) } },
    })
    return `job runs ${result.count}`
  },
}

export const jobs: readonly Job[] = [purgeTokens, purgeUnverified, purgeJobRuns]
