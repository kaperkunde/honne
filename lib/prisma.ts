import { PrismaMariaDb } from "@prisma/adapter-mariadb"
import { cachedClient, mariaDbOptions } from "@kaperkunde/next-kit/prisma"

import { PrismaClient } from "@/lib/generated/prisma/client"
import { databaseUnreachable, reportFailure } from "@/lib/problems/failures"

/** Passes an error on, after reporting it when it means that the database is away. */
function noticed(error: unknown): never {
  const code = databaseUnreachable(error)
  if (code) void reportFailure("database-unreachable", code)
  throw error
}

/**
 * Every query goes through here, also those whose errors a caller (Better
 * Auth, the health check) turns into an answer of its own.
 */
class WatchedMariaDb extends PrismaMariaDb {
  override async connect() {
    const db = await super.connect().catch(noticed)
    const { queryRaw, executeRaw, startTransaction } = db
    db.queryRaw = (query) => queryRaw.call(db, query).catch(noticed)
    db.executeRaw = (query) => executeRaw.call(db, query).catch(noticed)
    db.startTransaction = (level) =>
      startTransaction.call(db, level).catch(noticed)
    return db
  }
}

function create(): PrismaClient {
  const adapter = new WatchedMariaDb(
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
