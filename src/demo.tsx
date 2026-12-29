import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { memoryLedger } from './data/memory'
import { settlement, splitShares, today, type Entry, type Seat, type Split } from './lib/ledger'
import { LedgerScreen } from './ui/Ledger'
import './ui/style.css'
import './demo.css'

const ago = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return today(d) }
const e = (n: number, title: string, category: string, amount: number, paidBy: Seat, split: Split = 'equal', customA = 0, project = 'home'): Entry =>
  ({ project, kind: 'expense', title, category, amount, date: ago(n), paidBy, split, shares: splitShares(amount, split, paidBy, customA) })

const forUser = memoryLedger([
  settlement('b', 1500, ago(9)),
  e(6, '電費', 'bills', 2846, 'a'),
  e(4, '電影票', 'fun', 660, 'b'),
  e(2, '全聯採買', 'daily', 1275, 'b', 'custom', 500),
  e(1, '加油', 'transport', 1100, 'a'),
  e(0, '週末聚餐', 'food', 1680, 'a'),
])
const stores = { a: forUser('a'), b: forUser('b') }
const people = { a: { uid: 'a', name: '先生' }, b: { uid: 'b', name: '太太' } }

function Demo() {
  const [front, setFront] = useState<Seat>('a')
  return <main className="demo">
    <h1>兩支手機，同一本帳</h1>
    <p>在其中一支按「記一筆」，看另一支怎麼變。內容都是範例，重新整理就會還原。</p>
    <nav>{(['a', 'b'] as Seat[]).map((s) => <button key={s} aria-pressed={s === front} onClick={() => setFront(s)}>{people[s].name}的手機</button>)}</nav>
    <div className="phones">{(['a', 'b'] as Seat[]).map((s) => <figure key={s} className={s === front ? 'front' : ''}>
      <div className="phone"><LedgerScreen me={s} people={people} store={stores[s]} /></div>
      <figcaption>{people[s].name}的手機</figcaption></figure>)}</div>
  </main>
}
createRoot(document.getElementById('root')!).render(<Demo />)
