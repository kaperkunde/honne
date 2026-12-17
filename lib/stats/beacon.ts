import { beaconHandler } from "@kaperkunde/stats/server"

import { templatePath, isAnswererPath } from "./paths"
import { anonHeaders, getAnonStats, getStats } from "./index"

const MAX_BODY = 4096
const KINDS = new Set(["pageview", "step", "event"])

/** Answerers share one limit, since they have no visitor number to key on. */
function anonLimit(perMinute = 600) {
  let start = 0
  let count = 0
  return () => {
    const now = Date.now()
    if (now - start >= 60_000) {
      start = now
      count = 0
    }
    return ++count <= perMinute
  }
}

const text = (v: unknown, max: number) =>
  typeof v === "string" ? v.trim().slice(0, max) : ""

/**
 * POST /api/stats. A gate in front of the package's beacon: the address is
 * collapsed to its template (an unknown one is dropped), attributes and
 * referral codes are discarded, and answerers' beacons are handed on without
 * the client address, referrer, country or journey id.
 */
export async function handleBeacon(request: Request): Promise<Response> {
  const done = new Response(null, { status: 204 })
  try {
    const length = Number(request.headers.get("content-length") ?? 0)
    if (length > MAX_BODY) return done
    const raw = await request.text()
    if (raw.length > MAX_BODY) return done
    const body: unknown = JSON.parse(raw)
    if (!body || typeof body !== "object" || Array.isArray(body)) return done
    const b = body as Record<string, unknown>
    if (typeof b.t !== "string" || !KINDS.has(b.t)) return done
    const path = templatePath(text(b.path, 512))
    if (!path) return done

    const clean: Record<string, unknown> = {
      t: b.t,
      path,
      entry: b.entry === false ? false : true,
      funnel: text(b.funnel, 64),
      step: text(b.step, 64),
      name: text(b.name, 64),
    }
    const anon = isAnswererPath(path)
    if (!anon) {
      clean.referrer = text(b.referrer, 512)
      clean.utmSource = text(b.utmSource, 64)
      clean.utmMedium = text(b.utmMedium, 64)
      clean.utmCampaign = text(b.utmCampaign, 64)
      clean.journey = text(b.journey, 64)
    }
    const next = new Request(request.url, {
      method: "POST",
      headers: anon ? anonHeaders(request.headers) : request.headers,
      body: JSON.stringify(clean),
    })
    return await (anon ? anonBeacon() : mainBeacon())(next)
  } catch {
    return done
  }
}

let mainHandler: ((r: Request) => Promise<Response>) | undefined
let anonHandler: ((r: Request) => Promise<Response>) | undefined
function mainBeacon() {
  mainHandler ??= beaconHandler(getStats())
  return mainHandler
}
function anonBeacon() {
  anonHandler ??= beaconHandler(getAnonStats(), { rateLimit: anonLimit() })
  return anonHandler
}

/** For tests. */
export function resetBeacon(): void {
  mainHandler = undefined
  anonHandler = undefined
}
