// 用本機模擬的 Firebase 驗證兩支手機的同步與資料保護規則。
// 執行：npx firebase-tools emulators:exec --only auth,firestore --project demo-jhome "npm run test:sync"
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app'
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth } from 'firebase/auth'
import { addDoc, arrayUnion, collection, connectFirestoreEmulator, doc, getDoc, getDocs, getFirestore, serverTimestamp, setDoc, Timestamp, updateDoc, type Firestore } from 'firebase/firestore'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createHousehold, createInvite, firebaseLedger, joinHousehold, rename, watchHousehold } from '../src/data/firebase'
import type { Household, Ledger } from '../src/data/store'
import { balance, settlement, splitShares, type Entry } from '../src/lib/ledger'

const apps: FirebaseApp[] = []
const stops: (() => void)[] = []
async function phone(name: string) {
  const app = initializeApp({ projectId: 'demo-jhome', apiKey: 'demo' }, `${name}-${Math.random()}`)
  apps.push(app)
  const auth = getAuth(app)
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  const db = getFirestore(app)
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
  const { user } = await createUserWithEmailAndPassword(auth, `${name}${Date.now()}@example.com`, 'secret12')
  return { db, uid: user.uid }
}
const denied = (p: Promise<unknown>) => expect(p).rejects.toMatchObject({ code: 'permission-denied' })
const dinner = (over: Partial<Entry> = {}): Entry =>
  ({ kind: 'expense', title: '晚餐', category: 'food', amount: 501, date: '2026-12-29', paidBy: 'a', split: 'equal', shares: splitShares(501, 'equal', 'a'), ...over })
const raw = (db: Firestore, hid: string, uid: string, e: object) =>
  addDoc(collection(db, 'households', hid, 'expenses'), { ...e, createdBy: uid, createdAt: serverTimestamp(), updatedBy: uid, updatedAt: serverTimestamp() })

type Phone = Awaited<ReturnType<typeof phone>>
let one: Phone, two: Phone, stranger: Phone, hid: string, code: string
beforeAll(async () => {
  [one, two, stranger] = await Promise.all([phone('one'), phone('two'), phone('stranger')])
  hid = (await createHousehold(one.db, one.uid, '甲', '乙')).id
  code = await createInvite(one.db, hid)
})
afterAll(async () => {
  stops.forEach((f) => f())
  await Promise.all(apps.map(deleteApp))
})

describe('加入', () => {
  it('加入前看不到帳本', () => denied(getDoc(doc(two.db, 'households', hid))))
  it('亂猜邀請碼會被擋', () => expect(joinHousehold(two.db, two.uid, 'AAAAAAAA')).rejects.toThrow('找不到'))
  it('沒有邀請碼不能直接加入', () => denied(updateDoc(doc(two.db, 'households', hid), { 'people.b.uid': two.uid, memberIds: arrayUnion(two.uid) })))
  it('外人不能替別人的帳本產生邀請碼', () => denied(createInvite(stranger.db, hid)))
  it('過期的邀請碼不能用', async () => {
    await setDoc(doc(one.db, 'invites', 'EXPQRED2'), { hid, expiresAt: Timestamp.fromMillis(Date.now() - 1000) })
    await expect(joinHousehold(two.db, two.uid, 'EXPQRED2')).rejects.toThrow('過期')
    await denied(updateDoc(doc(two.db, 'households', hid), { 'people.b.uid': two.uid, memberIds: arrayUnion(two.uid), usedInvite: 'EXPQRED2' }))
  })
  it('用邀請碼加入，另一支手機立刻知道', async () => {
    const joined = new Promise<Household>((res, rej) => stops.push(watchHousehold(one.db, one.uid, (h) => h?.people.b.uid && res(h), rej)))
    await joinHousehold(two.db, two.uid, code.toLowerCase())
    expect((await joined).people.b.uid).toBe(two.uid)
  })
  it('滿兩人後第三人拿同一組碼也進不來', () => expect(joinHousehold(stranger.db, stranger.uid, code)).rejects.toThrow('已經有兩個人'))
})

describe('同步', () => {
  it('新增、修改、刪除都會出現在另一支手機', async () => {
    const seen: Ledger[] = []
    const waiting = new Set<() => void>()
    stops.push(firebaseLedger(two.db, hid, two.uid).watch((l) => { seen.push(l); waiting.forEach((f) => f()) }, (e) => { throw e }))
    const until = (ok: (l: Ledger) => boolean) => new Promise<Ledger>((res) => {
      const check = () => { const l = seen.at(-1); if (l && ok(l)) { waiting.delete(check); res(l) } }
      waiting.add(check); check()
    })
    const mine = firebaseLedger(one.db, hid, one.uid)

    await mine.add(dinner())
    const first = (await until((l) => l.entries.length === 1)).entries
    expect(first[0]).toMatchObject({ title: '晚餐', amount: 501, createdBy: one.uid })
    expect(balance(first, 'b')).toBe(-250)

    await mine.update(first[0]!.id, dinner({ amount: 800, shares: splitShares(800, 'equal', 'a') }))
    expect(balance((await until((l) => l.entries[0]?.amount === 800)).entries, 'b')).toBe(-400)

    // 對方也能改你記的帳，並記錄還款
    const theirs = firebaseLedger(two.db, hid, two.uid)
    await theirs.update(first[0]!.id, dinner({ title: '聚餐', amount: 800, shares: splitShares(800, 'equal', 'a') }))
    await theirs.add(settlement('b', 400, '2026-12-29'))
    expect(balance((await until((l) => l.entries.length === 2)).entries, 'b')).toBe(0)

    await mine.remove(first[0]!.id)
    await until((l) => l.entries.length === 1 && l.entries[0]!.kind === 'settlement')
  })
  it('可以改名字', () => rename(two.db, hid, 'b', '小乙'))
})

describe('保護', () => {
  it('外人讀寫帳目都被擋', async () => {
    await denied(getDocs(collection(stranger.db, 'households', hid, 'expenses')))
    await denied(firebaseLedger(stranger.db, hid, stranger.uid).add(dinner()))
  })
  it('外人不能列出邀請碼或帳本', async () => {
    await denied(getDocs(collection(stranger.db, 'invites')))
    await denied(getDocs(collection(stranger.db, 'households')))
  })
  it('成員不能換掉另一個人', () => denied(updateDoc(doc(one.db, 'households', hid), { memberIds: [one.uid] })))
  it('份額加起來不等於總額會被擋', () => denied(raw(one.db, hid, one.uid, dinner({ shares: { a: 1, b: 1 } }))))
  it('負數或小數金額會被擋', async () => {
    await denied(raw(one.db, hid, one.uid, dinner({ amount: -10, shares: { a: -5, b: -5 } })))
    await denied(raw(one.db, hid, one.uid, dinner({ amount: 1.5, shares: { a: 1, b: 0.5 } })))
  })
  it('不能冒用對方的名義新增', () => denied(raw(one.db, hid, two.uid, dinner())))
})
