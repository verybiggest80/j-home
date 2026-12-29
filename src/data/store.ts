import type { Entry, SavedEntry, Seat } from '../lib/ledger'

export interface Household {
  id: string
  people: Record<Seat, { uid: string | null; name: string }>
}
export interface Ledger { entries: SavedEntry[]; ready: boolean; offline: boolean }

/** 一個家的共用帳本。正式版接 Firebase，試玩版接記憶體，畫面共用同一套。 */
export interface LedgerStore {
  watch(cb: (l: Ledger) => void, onError: (e: unknown) => void): () => void
  add(e: Entry): Promise<unknown>
  update(id: string, e: Entry): Promise<unknown>
  remove(id: string): Promise<unknown>
}
