/** 帳目計算。金額一律是整數（新台幣元），避免小數誤差。 */
export type Seat = 'a' | 'b'
export type Split = 'equal' | 'a' | 'b' | 'custom'
export type Shares = Record<Seat, number>

/** 專案，例如「家庭支出」「日本旅遊」。每筆帳都屬於一個專案。 */
export interface Project {
  id: string
  name: string
}
/** 預設專案。加入專案功能之前記的帳沒有標專案，一律算在這裡。 */
export const HOME = 'home'
export const HOME_NAME = '家庭支出'

export interface Entry {
  project: string
  kind: 'expense' | 'settlement'
  title: string
  category: string
  amount: number
  date: string // YYYY-MM-DD，當地日期
  paidBy: Seat
  split: Split
  shares: Shares
}
export interface SavedEntry extends Entry {
  id: string
  createdBy: string
  createdAt: number
  updatedBy: string
  updatedAt: number
  pending: boolean
}

export const other = (s: Seat): Seat => (s === 'a' ? 'b' : 'a')

/** 平分遇到單數時，多出的 1 元由付款人負擔。 */
export function splitShares(amount: number, split: Split, paidBy: Seat, customA = 0): Shares {
  if (split === 'a') return { a: amount, b: 0 }
  if (split === 'b') return { a: 0, b: amount }
  if (split === 'custom') {
    const a = Math.min(Math.max(customA, 0), amount)
    return { a, b: amount - a }
  }
  const half = Math.floor(amount / 2)
  return paidBy === 'a' ? { a: amount - half, b: half } : { a: half, b: amount - half }
}

/** 這一筆讓 seat 多出（正）或欠下（負）多少。 */
export const effect = (e: Entry, seat: Seat) => (e.paidBy === seat ? e.amount : 0) - e.shares[seat]

/** 正數：對方欠 seat；負數：seat 欠對方。 */
export const balance = (entries: Entry[], seat: Seat) => entries.reduce((n, e) => n + effect(e, seat), 0)

/** 還款：from 付給對方，全部算在對方頭上，所以會抵銷欠款。 */
export function settlement(from: Seat, amount: number, date: string, project = HOME): Entry {
  const to = other(from)
  return { project, kind: 'settlement', title: '還款', category: 'settlement', amount, date, paidBy: from, split: to, shares: splitShares(amount, to, from) }
}

/** 還有欠款的專案。net 是從 seat 的角度看。 */
export function openProjects(entries: Entry[], seat: Seat) {
  const nets = new Map<string, number>()
  for (const e of entries) nets.set(e.project, (nets.get(e.project) ?? 0) + effect(e, seat))
  return [...nets].filter(([, net]) => net !== 0).map(([project, net]) => ({ project, net }))
}

/** 一次結清：每個專案各記一筆還款，這樣總結餘和各專案的結餘都會歸零。 */
export const settleAll = (entries: Entry[], date: string) =>
  openProjects(entries, 'a').map(({ project, net }) => settlement(net > 0 ? 'b' : 'a', Math.abs(net), date, project))

export function monthTotals(entries: Entry[], month: string) {
  const t = { total: 0, a: 0, b: 0 }
  for (const e of entries) {
    if (e.kind !== 'expense' || !e.date.startsWith(month)) continue
    t.total += e.amount
    t.a += e.shares.a
    t.b += e.shares.b
  }
  return t
}

export const byNewest = (x: SavedEntry, y: SavedEntry) => y.date.localeCompare(x.date) || y.createdAt - x.createdAt

const pad = (n: number) => String(n).padStart(2, '0')
export const today = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export function shiftMonth(month: string, by: number) {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return today(new Date(y, m - 1 + by, 1)).slice(0, 7)
}
export const money = (n: number) => Math.abs(n).toLocaleString('en-US')
