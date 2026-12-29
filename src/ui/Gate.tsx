import { useState, type FormEvent, type ReactNode } from 'react'

/** 表單共用：送出中鎖住按鈕、把錯誤翻成看得懂的中文。 */
export function useSubmit() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async (work: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    try { await work() } catch (e) { setError(explain(e)) } finally { setBusy(false) }
  }
  return { busy, error, setError, submit }
}

const MESSAGES: Record<string, string> = {
  'auth/invalid-credential': '電子郵件或密碼不對',
  'auth/invalid-email': '電子郵件格式不對',
  'auth/email-already-in-use': '這個電子郵件已經註冊過，請改用登入',
  'auth/weak-password': '密碼至少要 6 個字',
  'auth/password-does-not-meet-requirements': '密碼太簡單，請換長一點的',
  'auth/too-many-requests': '試太多次了，請過幾分鐘再試',
  'auth/network-request-failed': '沒有網路連線，請連上網路再試',
  'auth/operation-not-allowed': '雲端還沒開啟電子郵件登入功能',
  unavailable: '沒有網路連線，請連上網路再試',
}
function explain(e: unknown) {
  const { code, name, message } = e as { code?: string; name?: string; message?: string }
  if (code && MESSAGES[code]) return MESSAGES[code]
  console.error(e)
  return !code && name === 'Error' && message ? message : '發生問題，請再試一次'
}

export const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

export function InstallTip() {
  if (isStandalone()) return null
  return <p className="tip"><b>先加入主畫面再登入</b><br />在 Safari 按「分享」，選「加入主畫面」，再從主畫面的圖示打開。這樣用起來就像一般 APP。</p>
}

export function AuthGate({ onLogin, onSignup, onReset }: {
  onLogin: (email: string, pw: string) => Promise<unknown>
  onSignup: (email: string, pw: string) => Promise<unknown>
  onReset: (email: string) => Promise<unknown>
}) {
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [note, setNote] = useState('')
  const { busy, error, setError, submit } = useSubmit()
  const signup = mode === 'signup'
  const go = (e: FormEvent) => { e.preventDefault(); setNote(''); void submit(() => (signup ? onSignup : onLogin)(email.trim(), pw)) }
  const reset = () => {
    setNote('')
    if (!email.trim()) return setError('請先填上電子郵件')
    void submit(async () => { await onReset(email.trim()); setNote('重設密碼的信已寄出，請到信箱查看') })
  }
  return (
    <main className="gate">
      <h1>Our Balance</h1>
      <InstallTip />
      <form onSubmit={go}>
        <label className="field"><span>電子郵件</span>
          <input type="email" name="email" autoComplete="username" autoCapitalize="none" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="field"><span>密碼{signup && '（至少 6 個字）'}</span>
          <input type="password" name="password" autoComplete={signup ? 'new-password' : 'current-password'} minLength={signup ? 6 : undefined} required value={pw} onChange={(e) => setPw(e.target.value)} /></label>
        {error && <p className="error" role="alert">{error}</p>}{note && <p role="status">{note}</p>}
        <button className="primary" disabled={busy}>{signup ? '註冊' : '登入'}</button>
      </form>
      <button className="link" onClick={() => { setMode(signup ? 'login' : 'signup'); setError('') }}>{signup ? '已經有帳號，我要登入' : '第一次使用，我要註冊'}</button>
      {!signup && <button className="link" disabled={busy} onClick={reset}>忘記密碼</button>}
    </main>
  )
}

export function SetupGate({ onCreate, onJoin, onLogout }: {
  onCreate: (me: string, partner: string) => Promise<unknown>
  onJoin: (code: string) => Promise<unknown>
  onLogout: () => void
}) {
  const [mode, setMode] = useState<'pick' | 'create' | 'join'>('pick')
  const [me, setMe] = useState('')
  const [partner, setPartner] = useState('')
  const [code, setCode] = useState('')
  const { busy, error, setError, submit } = useSubmit()
  const back = <button className="link" onClick={() => { setMode('pick'); setError('') }}>返回</button>
  let body: ReactNode
  if (mode === 'create') body = <>
    <h1>建立帳本</h1>
    <form onSubmit={(e) => { e.preventDefault(); void submit(() => onCreate(me.trim(), partner.trim())) }}>
      <label className="field"><span>你的名字</span><input required pattern=".*\S.*" maxLength={20} value={me} onChange={(e) => setMe(e.target.value)} /></label>
      <label className="field"><span>另一半的名字</span><input required pattern=".*\S.*" maxLength={20} value={partner} onChange={(e) => setPartner(e.target.value)} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>建立</button>
    </form>{back}</>
  else if (mode === 'join') body = <>
    <h1>加入帳本</h1>
    <form onSubmit={(e) => { e.preventDefault(); void submit(() => onJoin(code)) }}>
      <label className="field"><span>對方給你的邀請碼</span>
        <input required autoCapitalize="characters" autoComplete="off" autoCorrect="off" maxLength={12} value={code} onChange={(e) => setCode(e.target.value)} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>加入</button>
    </form>{back}</>
  else body = <>
    <h1>你們的帳本建好了嗎？</h1>
    <p className="hint">一個人建立帳本，另一個人用邀請碼加入，之後就會看到同樣的內容。</p>
    <button className="primary" onClick={() => setMode('create')}>還沒，我來建立</button>
    <button className="primary" onClick={() => setMode('join')}>建好了，我有邀請碼</button>
    <button className="link" onClick={onLogout}>登出</button></>
  return <main className="gate">{body}</main>
}
