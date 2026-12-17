"use client"

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react"

import type { AnswerPayload } from "@/lib/crypto"

import { getVault } from "./vault"

export type UseVault = {
  status: "locked" | "unlocked"
  /** False until this device has been checked for a stored key. */
  ready: boolean
  unlock(password: string): Promise<void>
  open(ciphertext: Uint8Array): Promise<Uint8Array>
  openAnswer(ciphertext: Uint8Array, questionId: string): Promise<AnswerPayload>
  sealToSelf(bytes: Uint8Array): Promise<Uint8Array>
  lock(): Promise<void>
}

/** The browser-side vault. The secret key never leaves this device. */
export function useVault(): UseVault {
  const vault = getVault()
  const snap = useSyncExternalStore(
    vault.subscribe,
    vault.getSnapshot,
    vault.getServerSnapshot,
  )
  useEffect(() => {
    void vault.start()
  }, [vault])
  const unlock = useCallback((p: string) => vault.unlock(p), [vault])
  const open = useCallback((c: Uint8Array) => vault.open(c), [vault])
  const openAnswer = useCallback(
    (c: Uint8Array, q: string) => vault.openAnswer(c, q),
    [vault],
  )
  const sealToSelf = useCallback(
    (b: Uint8Array) => vault.sealToSelf(b),
    [vault],
  )
  const lock = useCallback(() => vault.lock(), [vault])
  return useMemo(
    () => ({
      status: snap.status,
      ready: snap.ready,
      unlock,
      open,
      openAnswer,
      sealToSelf,
      lock,
    }),
    [snap, unlock, open, openAnswer, sealToSelf, lock],
  )
}
