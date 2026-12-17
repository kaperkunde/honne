import type { Sodium } from "./types"

let loaded: Promise<Sodium> | undefined

/**
 * libsodium (sumo build, about 300 KB of WASM), loaded on first use so only
 * the pages that need it pay for it.
 */
export function loadSodium(): Promise<Sodium> {
  loaded ??= import("libsodium-wrappers-sumo").then(async (mod) => {
    const sodium = (mod.default ?? mod) as unknown as Sodium
    await sodium.ready
    return sodium
  })
  return loaded
}
