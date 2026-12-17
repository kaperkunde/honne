import { PrismaMariaDb } from "@prisma/adapter-mariadb"
import { cachedClient, mariaDbOptions } from "@kaperkunde/next-kit/prisma"

import { PrismaClient } from "@/lib/generated/prisma/client"

function create(): PrismaClient {
  const adapter = new PrismaMariaDb(
    mariaDbOptions({ urlVariable: "DATABASE_URL", connectionLimit: 10 }),
  )
  return new PrismaClient({ adapter })
}

let client: PrismaClient | undefined

/** The client, made on first use so `next build` needs no database. */
export function getPrisma(): PrismaClient {
  client ??= cachedClient("honne-prisma", create, {
    isStale: (c) => !("jobRun" in c),
  })
  return client
}

/** `prisma.user.findMany()` as usual, connecting lazily. */
export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const c = getPrisma() as unknown as Record<string | symbol, unknown>
    const value = c[prop]
    return typeof value === "function" ? value.bind(c) : value
  },
})
