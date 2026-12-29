import {
  addDoc, arrayUnion, collection, deleteDoc, doc, getDoc, limit, onSnapshot, query, serverTimestamp,
  setDoc, Timestamp, updateDoc, where, type Firestore,
} from 'firebase/firestore'
import { byNewest, HOME, HOME_NAME, type Project, type SavedEntry, type Seat } from '../lib/ledger'
import type { Household, Ledger, LedgerStore } from './store'

export class InviteError extends Error {}

export function watchHousehold(db: Firestore, uid: string, cb: (h: Household | null) => void, onError: (e: unknown) => void) {
  const q = query(collection(db, 'households'), where('memberIds', 'array-contains', uid), limit(1))
  return onSnapshot(q, { includeMetadataChanges: true }, (s) => {
    const d = s.docs[0]
    // 快取是空的不代表真的沒有家，要等伺服器回答，否則會誤把人帶去建立新家
    if (!d && s.metadata.fromCache) return
    // 剛建立、雲端還沒確認時 createdAt 是空的；這時去讀帳目會被規則擋下
    if (d && !d.data().createdAt) return
    cb(d ? { id: d.id, people: d.data().people } : null)
  }, onError)
}

export const createHousehold = (db: Firestore, uid: string, myName: string, partnerName: string) =>
  addDoc(collection(db, 'households'), {
    people: { a: { uid, name: myName }, b: { uid: null, name: partnerName } },
    memberIds: [uid],
    currency: 'TWD',
    createdAt: serverTimestamp(),
  })

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export async function createInvite(db: Firestore, hid: string) {
  const code = Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => ALPHABET[n % 32]).join('')
  await setDoc(doc(db, 'invites', code), { hid, expiresAt: Timestamp.fromMillis(Date.now() + 7 * 864e5) })
  return code
}

export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '')

export async function joinHousehold(db: Firestore, uid: string, rawCode: string) {
  const code = cleanCode(rawCode)
  if (code.length !== 8) throw new InviteError('邀請碼是 8 個英文字母或數字')
  const inv = await getDoc(doc(db, 'invites', code))
  if (!inv.exists()) throw new InviteError('找不到這組邀請碼，請再核對一次')
  if (inv.data().expiresAt.toMillis() < Date.now()) throw new InviteError('這組邀請碼過期了，請對方重新產生一組')
  try {
    await updateDoc(doc(db, 'households', inv.data().hid), {
      'people.b.uid': uid, memberIds: arrayUnion(uid), usedInvite: code,
    })
  } catch (e) {
    if ((e as { code?: string }).code === 'permission-denied') throw new InviteError('這個帳本已經有兩個人了')
    throw e
  }
}

export const rename = (db: Firestore, hid: string, seat: Seat, name: string) =>
  updateDoc(doc(db, 'households', hid), { [`people.${seat}.name`]: name })

export function firebaseLedger(db: Firestore, hid: string, uid: string): LedgerStore {
  const col = collection(db, 'households', hid, 'expenses')
  const projectCol = collection(db, 'households', hid, 'projects')
  const newProject = (name: string) => ({ name, createdBy: uid, createdAt: serverTimestamp() })
  // 預設專案平常不存在雲端，改過名字才會有一筆
  let homeSaved = false
  return {
    watch: (cb, onError) => {
      let projects: Project[] | null = null
      let ledger: Omit<Ledger, 'projects'> | null = null
      const emit = () => { if (ledger && projects) cb({ ...ledger, projects }) }
      const stopProjects = onSnapshot(projectCol, (s) => {
        const all = s.docs.map((d) => ({ id: d.id, name: d.data().name as string, at: d.data({ serverTimestamps: 'estimate' }).createdAt?.toMillis() ?? 0 }))
        const home = all.find((p) => p.id === HOME)
        homeSaved = Boolean(home)
        projects = [{ id: HOME, name: home?.name ?? HOME_NAME },
          ...all.filter((p) => p.id !== HOME).sort((x, y) => x.at - y.at).map(({ id, name }) => ({ id, name }))]
        emit()
      }, onError)
      const stopEntries = onSnapshot(col, { includeMetadataChanges: true }, (s) => {
        const entries = s.docs.map((d) => {
          const v = d.data({ serverTimestamps: 'estimate' })
          return {
            ...v, project: v.project ?? HOME, id: d.id, pending: d.metadata.hasPendingWrites,
            createdAt: v.createdAt?.toMillis() ?? 0, updatedAt: v.updatedAt?.toMillis() ?? 0,
          } as SavedEntry
        })
        ledger = { entries: entries.sort(byNewest), ready: !(s.empty && s.metadata.fromCache), offline: s.metadata.fromCache }
        emit()
      }, onError)
      return () => { stopProjects(); stopEntries() }
    },
    add: (e) => addDoc(col, { ...e, createdBy: uid, createdAt: serverTimestamp(), updatedBy: uid, updatedAt: serverTimestamp() }),
    update: (id, e) => updateDoc(doc(col, id), { ...e, updatedBy: uid, updatedAt: serverTimestamp() }),
    remove: (id) => deleteDoc(doc(col, id)),
    addProject(name) {
      const ref = doc(projectCol)
      return { id: ref.id, done: setDoc(ref, newProject(name)) }
    },
    renameProject: (id, name) => (id === HOME && !homeSaved
      ? setDoc(doc(projectCol, HOME), newProject(name)) : updateDoc(doc(projectCol, id), { name })),
    removeProject: (id) => deleteDoc(doc(projectCol, id)),
  }
}
