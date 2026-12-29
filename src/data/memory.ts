import { byNewest, HOME, HOME_NAME, type Entry, type Project, type SavedEntry } from '../lib/ledger'
import type { Ledger, LedgerStore } from './store'

export function memoryLedger(seed: Entry[], extra: Project[] = []) {
  let projects: Project[] = [{ id: HOME, name: HOME_NAME }, ...extra]
  let entries: SavedEntry[] = seed.map((e, i) => ({
    ...e, id: `s${i}`, createdBy: e.paidBy, updatedBy: e.paidBy, createdAt: i, updatedAt: i, pending: false,
  }))
  let count = 0
  const listeners = new Set<(l: Ledger) => void>()
  const now = (): Ledger => ({ entries: [...entries].sort(byNewest), projects, ready: true, offline: false })
  const emit = () => listeners.forEach((f) => f(now()))
  return (uid: string): LedgerStore => ({
    watch(cb) {
      listeners.add(cb)
      cb(now())
      return () => listeners.delete(cb)
    },
    async add(e) {
      const at = Date.now()
      entries = [...entries, { ...e, id: `n${count++}`, createdBy: uid, updatedBy: uid, createdAt: at, updatedAt: at, pending: false }]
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
    addProject(name) {
      const id = `p${count++}`
      projects = [...projects, { id, name }]
      emit()
      return { id, done: Promise.resolve() }
    },
    async renameProject(id, name) {
      projects = projects.map((p) => (p.id === id ? { id, name } : p))
      emit()
    },
    async removeProject(id) {
      projects = projects.filter((p) => p.id !== id)
      emit()
    },
  })
}
