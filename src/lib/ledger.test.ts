import { describe, expect, it } from 'vitest'
import { balance, monthTotals, openProjects, settleAll, settlement, shiftMonth, splitShares, type Entry, type Seat, type Split } from './ledger'

const entry = (amount: number, paidBy: Seat, split: Split = 'equal', customA = 0, date = '2026-12-10', project = 'home'): Entry =>
  ({ project, kind: 'expense', title: '', category: 'food', amount, date, paidBy, split, shares: splitShares(amount, split, paidBy, customA) })

describe('分攤', () => {
  it('雙數平分', () => expect(splitShares(500, 'equal', 'a')).toEqual({ a: 250, b: 250 }))
  it('單數平分時付款人多負擔 1 元', () => {
    expect(splitShares(101, 'equal', 'a')).toEqual({ a: 51, b: 50 })
    expect(splitShares(101, 'equal', 'b')).toEqual({ a: 50, b: 51 })
  })
  it('全算一人', () => expect(splitShares(300, 'b', 'a')).toEqual({ a: 0, b: 300 }))
  it('自訂不會超過總額', () => expect(splitShares(300, 'custom', 'a', 999)).toEqual({ a: 300, b: 0 }))
  it('兩人份額加起來永遠等於總額', () => {
    for (let n = 1; n < 300; n++) for (const s of ['equal', 'a', 'b', 'custom'] as Split[]) {
      const r = splitShares(n, s, 'b', 7)
      expect(r.a + r.b).toBe(n)
    }
  })
})

describe('誰欠誰', () => {
  it('a 付 500 平分，b 欠 250', () => {
    expect(balance([entry(500, 'a')], 'a')).toBe(250)
    expect(balance([entry(500, 'a')], 'b')).toBe(-250)
  })
  it('自己付自己的，不影響欠款', () => expect(balance([entry(500, 'a', 'a')], 'a')).toBe(0))
  it('還款後歸零', () => {
    const list = [entry(1001, 'a'), entry(300, 'b', 'custom', 100)]
    const owed = balance(list, 'a')
    expect(owed).toBe(400)
    expect(balance([...list, settlement('b', owed, '2026-12-11')], 'a')).toBe(0)
  })
})

describe('專案', () => {
  const trip = { ...entry(1000, 'a'), project: 'trip' }
  const list = [entry(300, 'b'), trip]
  it('各專案分開算', () => expect(openProjects(list, 'a')).toEqual([{ project: 'home', net: -150 }, { project: 'trip', net: 500 }]))
  it('一次結清後，總結餘和每個專案都歸零', () => {
    const done = [...list, ...settleAll(list, '2026-12-11')]
    expect(balance(done, 'a')).toBe(0)
    expect(openProjects(done, 'a')).toEqual([])
  })
  it('只結清一個專案，不影響其他專案', () =>
    expect(openProjects([...list, settlement('b', 500, '2026-12-11', 'trip')], 'a')).toEqual([{ project: 'home', net: -150 }]))
})

describe('月份', () => {
  it('還款不算花費，也不混到別的月份', () =>
    expect(monthTotals([entry(100, 'a'), entry(50, 'b', 'a', 0, '2026-11-30'), settlement('b', 50, '2026-12-12')], '2026-12'))
      .toEqual({ total: 100, a: 50, b: 50 }))
  it('跨年', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2027-01', -1)).toBe('2026-12')
  })
})
