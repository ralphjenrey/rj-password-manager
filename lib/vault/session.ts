"use client"

/**
 * The unlocked vault key, held in memory only. A reload, a new tab, sign-out or 15 idle minutes
 * all mean typing the master password again. Nothing is written to storage.
 */

type Unlocked = { userId: string; key: CryptoKey }

let current: Unlocked | null = null

export function setVaultKey(userId: string, key: CryptoKey) {
  current = { userId, key }
}

/** The key, if this page unlocked the vault for this user. */
export function getVaultKey(userId: string): CryptoKey | null {
  return current && current.userId === userId ? current.key : null
}

export function lockVaultKey() {
  current = null
}

export const IDLE_LOCK_MS = 15 * 60 * 1000
