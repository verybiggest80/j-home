import { useEffect, useMemo, useState } from 'react'
import { createUserWithEmailAndPassword, onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, type Auth, type User } from 'firebase/auth'
import type { Firestore } from 'firebase/firestore'
import { createHousehold, createInvite, firebaseLedger, joinHousehold, rename, watchHousehold } from './data/firebase'
import type { Household } from './data/store'
import { other, type Seat } from './lib/ledger'
import { AuthGate, InstallTip, SetupGate, useSubmit } from './ui/Gate'
import { LedgerScreen, Sheet } from './ui/Ledger'

const Message = ({ text }: { text: string }) => <main className="gate"><h1>Our Balance</h1><p>{text}</p></main>

export function App({ auth, db }: { auth: Auth; db: Firestore }) {
  const [user, setUser] = useState<User | null | undefined>()
  useEffect(() => onAuthStateChanged(auth, setUser), [auth])
  if (user === undefined) return <Message text="讀取中" />
  if (!user) return <AuthGate
    onLogin={(e, p) => signInWithEmailAndPassword(auth, e, p)}
    onSignup={(e, p) => createUserWithEmailAndPassword(auth, e, p)}
    onReset={(e) => sendPasswordResetEmail(auth, e)} />
  return <Home key={user.uid} uid={user.uid} db={db} logout={() => void signOut(auth)} />
}

function Home({ uid, db, logout }: { uid: string; db: Firestore; logout: () => void }) {
  const [home, setHome] = useState<Household | null | undefined>()
  const [error, setError] = useState(false)
  useEffect(() => watchHousehold(db, uid, setHome, (e) => { console.error(e); setError(true) }), [db, uid])
  const hid = home?.id
  const store = useMemo(() => (hid ? firebaseLedger(db, hid, uid) : null), [db, hid, uid])

  if (error) return <Message text="讀不到帳本，請關掉再重新開啟。" />
  if (home === undefined) return <Message text={navigator.onLine ? '讀取中' : '沒有網路連線，連上後會自動繼續。'} />
  if (!home || !store) return <SetupGate onLogout={logout}
    onCreate={(me, partner) => createHousehold(db, uid, me, partner)} onJoin={(code) => joinHousehold(db, uid, code)} />

  const me: Seat = home.people.a.uid === uid ? 'a' : 'b'
  const waiting = home.people.b.uid === null
  return <LedgerScreen me={me} people={home.people} store={store}
    notice={waiting && <div className="invite"><Invite db={db} home={home} /></div>}
    settings={(close) => <SettingsSheet db={db} home={home} me={me} logout={logout} close={close} />} />
}

function Invite({ db, home }: { db: Firestore; home: Household }) {
  const [code, setCode] = useState('')
  const { busy, error, submit } = useSubmit()
  return (
    <div className="tip">
      <b>{home.people.b.name}還沒加入</b>
      {code
        ? <><p className="code" data-testid="code">{code}</p><p>請對方註冊後選「我有邀請碼」，輸入這組碼。7 天內有效。</p></>
        : <p><button className="link" disabled={busy} onClick={() => void submit(async () => setCode(await createInvite(db, home.id)))}>產生邀請碼</button></p>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}

function SettingsSheet({ db, home, me, logout, close }: { db: Firestore; home: Household; me: Seat; logout: () => void; close: () => void }) {
  const [name, setName] = useState(home.people[me].name)
  const { busy, error, submit } = useSubmit()
  const clean = name.trim()
  return (
    <Sheet title="設定" action="儲存" onClose={close} disabled={busy || !clean || clean === home.people[me].name}
      onSubmit={() => void submit(async () => { await rename(db, home.id, me, clean); close() })}>
      <label className="field"><span>你的名字</span><input maxLength={20} value={name} onChange={(e) => setName(e.target.value)} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <p className="hint">和{home.people[other(me)].name}共用這本帳</p>
      <InstallTip />
      <button type="button" className="danger" onClick={logout}>登出</button>
    </Sheet>
  )
}
