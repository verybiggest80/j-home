import type { Entry, SavedEntry } from '../lib/ledger'
import { byNewest } from '../lib/ledger'
import type { Ledger, LedgerStore } from './store'

export function memoryLedger(seed: Entry[]) {
  let entries: SavedEntry[] = seed.map((e, i) => ({
    ...e, id: `s${i}`, createdBy: e.paidBy, updatedBy: e.paidBy, createdAt: i, updatedAt: i, pending: false,
  }))
  const listeners = new Set<(l: Ledger) => void>()
  const emit = () => listeners.forEach((f) => f({ entries: [...entries].sort(byNewest), ready: true, offline: false }))
  return (uid: string): LedgerStore => ({
    watch(cb) {
      listeners.add(cb)
      cb({ entries: [...entries].sort(byNewest), ready: true, offline: false })
      return () => listeners.delete(cb)
    },
    async add(e) {
      const now = Date.now()
      entries = [...entries, { ...e, id: `n${now}${entries.length}`, createdBy: uid, updatedBy: uid, createdAt: now, updatedAt: now, pending: false }]
      emit()
    },
    async update(id, e) {
      entries = entries.map((x) => (x.id === id ? { ...x, ...e, updatedBy: uid, updatedAt: Date.now() } : x))
      emit()
    },
    async remove(id) {
      entries = entries.filter((x) => x.id !== id)
      emit()
    },
  })
}
