import "server-only"

import { createKaido, type Kaido } from "@kaperkunde/kaido"

let instance: Kaido | undefined

/**
 * Where "Report a problem" goes: the operator's Kaido. Off, with no link and
 * no form, unless KAIDO_URL and KAIDO_API_KEY are both set. Made on first use,
 * so `next build` reads no settings.
 */
export function getKaido(): Kaido {
  instance ??= createKaido({
    url: process.env.KAIDO_URL,
    key: process.env.KAIDO_API_KEY,
  })
  return instance
}

/** For tests: the next call reads the environment again. */
export function resetKaido(): void {
  instance = undefined
}
