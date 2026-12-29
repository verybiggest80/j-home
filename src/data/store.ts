import type { Entry, Project, SavedEntry, Seat } from '../lib/ledger'

export interface Household {
  id: string
  people: Record<Seat, { uid: string | null; name: string }>
}
export interface Ledger { entries: SavedEntry[]; projects: Project[]; ready: boolean; offline: boolean }

/** 一個家的共用帳本。正式版接 Firebase，試玩版接記憶體，畫面共用同一套。 */
export interface LedgerStore {
  watch(cb: (l: Ledger) => void, onError: (e: unknown) => void): () => void
  add(e: Entry): Promise<unknown>
  update(id: string, e: Entry): Promise<unknown>
  remove(id: string): Promise<unknown>
  /** 立刻回傳新專案的編號，存檔結果看 done。 */
  addProject(name: string): { id: string; done: Promise<unknown> }
  renameProject(id: string, name: string): Promise<unknown>
  removeProject(id: string): Promise<unknown>
}
