import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  Bus, ChevronLeft, ChevronRight, Clapperboard, CloudOff, HandCoins, HeartPulse, House, Lightbulb, Pencil, Plane, Plus, ReceiptText,
  Settings, ShoppingBag, ShoppingBasket, Utensils, X, type LucideIcon,
} from 'lucide-react'
import {
  balance, effect, HOME, money, monthTotals, openProjects, other, settleAll, settlement, shiftMonth, splitShares, today,
  type Entry, type Project, type SavedEntry, type Seat, type Split,
} from '../lib/ledger'
import type { Household, Ledger as LedgerState, LedgerStore } from '../data/store'

const CATEGORIES: Record<string, [string, LucideIcon]> = {
  food: ['餐飲', Utensils], daily: ['日用品', ShoppingBasket], home: ['居家', House], bills: ['帳單', Lightbulb],
  transport: ['交通', Bus], shopping: ['購物', ShoppingBag], fun: ['娛樂', Clapperboard], travel: ['旅遊', Plane],
  health: ['醫療', HeartPulse], other: ['其他', ReceiptText],
}
const category = (id: string) => CATEGORIES[id] ?? CATEGORIES.other!

/** 欠錢時的提醒，兩人各有一句：a 是建立帳本的人，b 是用邀請碼加入的人。 */
const DEBT_QUIP: Record<Seat, string> = { a: '先別買Vision Pro', b: '先別買包了' }

const strip = (e: SavedEntry): Entry => {
  const { project, kind, title, category, amount, date, paidBy, split, shares } = e
  return { project, kind, title, category, amount, date, paidBy, split, shares }
}
const digits = (s: string) => Number(s.replace(/\D/g, '').slice(0, 8))
const WEEK = '日一二三四五六'
function dayLabel(date: string) {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  const prefix = date === today() ? '今天 ' : ''
  return `${prefix}${m} 月 ${d} 日（${WEEK[new Date(y, m - 1, d).getDay()]}）`
}

/** 正在新增或改名的專案。沒有 project 就是新增，做好後用 onAdd 通知。 */
interface Naming { project?: Project; onAdd?: (id: string) => void }
type Open = { type: 'entry'; entry?: SavedEntry } | { type: 'settle'; entry?: SavedEntry } | { type: 'settings' } | null

export function LedgerScreen({ me, people, store, settings, notice }: {
  me: Seat
  people: Household['people']
  store: LedgerStore
  settings?: (close: () => void) => ReactNode
  notice?: ReactNode
}) {
  const [state, setState] = useState<LedgerState>({ entries: [], projects: [], ready: false, offline: false })
  const [month, setMonth] = useState(today().slice(0, 7))
  const [open, setOpen] = useState<Open>(null)
  const [picked, setPicked] = useState<string | null>(null) // null：全部專案
  const [naming, setNaming] = useState<Naming | null>(null)
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null)
  const timer = useRef(0)

  const say = (text: string, undo?: () => void) => {
    clearTimeout(timer.current)
    setToast({ text, undo })
    timer.current = window.setTimeout(() => setToast(null), 6000)
  }
  const failed = (e: unknown) => {
    console.error(e)
    say('沒有存成功，請再試一次')
  }
  // 離線時雲端要等連線才會回應，所以不等它，畫面先更新，被拒絕才提示
  const run = (p: Promise<unknown>) => void p.catch(failed)

  useEffect(() => store.watch(setState, (e) => { console.error(e); say('讀不到帳本，請關掉再重新開啟') }), [store])
  useEffect(() => () => clearTimeout(timer.current), [])

  const { projects } = state
  // 專案被另一支手機刪掉時，剩下的帳歸回預設專案，不會不見
  const all = useMemo(() => {
    const known = new Set(projects.map((p) => p.id))
    return state.entries.map((e) => (known.has(e.project) ? e : { ...e, project: HOME }))
  }, [state.entries, projects])
  const current = projects.find((p) => p.id === picked)
  const entries = useMemo(() => (current ? all.filter((e) => e.project === current.id) : all), [all, current?.id])
  const pick = (id: string | null) => {
    setPicked(id)
    // 旅遊可能在別的月份，這個月沒帳就跳到最近有帳的月份
    const mine = id ? all.filter((e) => e.project === id) : all
    if (mine[0] && !mine.some((e) => e.date.startsWith(month))) setMonth(mine[0].date.slice(0, 7))
  }
  const net = balance(entries, me)
  const them = people[other(me)].name
  const owedTo: Seat | null = net === 0 ? null : net > 0 ? me : other(me)
  const totals = monthTotals(entries, month)
  const days = useMemo(() => {
    const map = new Map<string, SavedEntry[]>()
    for (const e of entries) if (e.date.startsWith(month)) map.set(e.date, [...(map.get(e.date) ?? []), e])
    return [...map]
  }, [entries, month])
  const close = () => setOpen(null)

  const save = (e: Entry, old?: SavedEntry) => {
    run(old ? store.update(old.id, e) : store.add(e))
    setMonth(e.date.slice(0, 7))
    if (picked && e.project !== picked) setPicked(e.project)
    close()
  }
  const settleEverything = (date: string) => {
    for (const e of settleAll(all, date)) run(store.add(e))
    setMonth(date.slice(0, 7))
    close()
  }
  const addProject = (name: string) => {
    const { id, done } = store.addProject(name)
    run(done)
    return id
  }
  // 新的一筆預設放在正在看的專案，否則放在最近一次記帳的專案
  const latest = all.reduce<SavedEntry | null>((x, e) => (e.kind === 'expense' && (!x || e.createdAt > x.createdAt) ? e : x), null)
  const startIn = current?.id ?? latest?.project ?? HOME
  const remove = (e: SavedEntry) => {
    run(store.remove(e.id))
    close()
    say('已刪除', () => { run(store.add(strip(e))); setToast(null) })
  }

  return (
    <div className="app">
      <div className="scroller" inert={open !== null}>
        <header className={`hero ${owedTo ?? 'even'}`}>
          <div className="bar">
            <strong className="title">{current?.name ?? 'Our Balance'}</strong>
            {current && <button className="icon" aria-label="修改專案" onClick={() => setNaming({ project: current })}><Pencil /></button>}
            {settings && <button className="icon" aria-label="設定" onClick={() => setOpen({ type: 'settings' })}><Settings /></button>}
          </div>
          <p className="who">{!state.ready ? '讀取中' : net === 0 ? '帳都清了，只欠一個抱抱'
            : net > 0 ? <><span>耶比！</span>{them} owes you</> : <><span>{DEBT_QUIP[me]}，</span>You owe {them}</>}</p>
          <p className="big" data-testid="balance"><small>NT$</small>{state.ready ? money(net) : '–'}</p>
          <button className="settle" disabled={net === 0} onClick={() => setOpen({ type: 'settle' })}><HandCoins />記錄還款</button>
        </header>
        {state.offline && <p className="offline"><CloudOff />目前沒有連線。你記的帳會先存在手機，連上網路後自動同步。</p>}
        {notice}

        <nav className="projects" aria-label="專案">
          <button aria-pressed={!current} onClick={() => pick(null)}>全部</button>
          {projects.map((p) => <button key={p.id} aria-pressed={p.id === current?.id} onClick={() => pick(p.id)}>{p.name}</button>)}
          <button className="new" onClick={() => setNaming({ onAdd: setPicked })}><Plus />新專案</button>
        </nav>

        <section className="month">
          <div className="bar">
            <button className="icon" aria-label="上個月" onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft /></button>
            <h2>{Number(month.slice(0, 4))} 年 {Number(month.slice(5))} 月</h2>
            <button className="icon" aria-label="下個月" onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight /></button>
          </div>
          <p className="total">共同花費 <b>NT${money(totals.total)}</b></p>
          {totals.total > 0 && <>
            <div className="share" aria-hidden="true"><i className="a" style={{ flexGrow: totals.a }} /><i className="b" style={{ flexGrow: totals.b }} /></div>
            <p className="legend"><span className="a">{people.a.name} {money(totals.a)}</span><span className="b">{people.b.name} {money(totals.b)}</span></p>
          </>}
        </section>

        <section className="list">
          {days.map(([date, items]) => (
            <div key={date}>
              <h3>{dayLabel(date)}</h3>
              <ul>{items.map((e) => <Row key={e.id} e={e} me={me} people={people}
                project={!current && projects.length > 1 ? projects.find((p) => p.id === e.project)?.name : undefined}
                onOpen={() => setOpen({ type: e.kind === 'settlement' ? 'settle' : 'entry', entry: e })} />)}</ul>
            </div>
          ))}
          {state.ready && days.length === 0 && <p className="empty">這個月還沒有帳。<br />按下方的「記一筆」開始。</p>}
        </section>
      </div>

      <button className="add" inert={open !== null} onClick={() => setOpen({ type: 'entry' })}><Plus />記一筆</button>
      {toast && <div className="toast" role="status">{toast.text}{toast.undo && <button onClick={toast.undo}>復原</button>}</div>}

      {open?.type === 'entry' && <EntrySheet me={me} people={people} projects={projects} startIn={startIn} onNew={(onAdd) => setNaming({ onAdd })} old={open.entry} onClose={close} onSave={save} onRemove={remove} />}
      {open?.type === 'settle' && <SettleSheet me={me} people={people} projects={projects} entries={entries} onSettleAll={settleEverything} old={open.entry} onClose={close} onSave={save} onRemove={remove} />}
      {open?.type === 'settings' && settings?.(close)}
      {naming && <ProjectDialog project={naming.project} others={projects.filter((p) => p.id !== naming.project?.id)}
        count={naming.project ? all.filter((e) => e.project === naming.project!.id).length : 0}
        onClose={() => setNaming(null)}
        onSave={(name) => {
          if (naming.project) run(store.renameProject(naming.project.id, name))
          else naming.onAdd?.(addProject(name))
          setNaming(null)
        }}
        onDelete={() => { run(store.removeProject(naming.project!.id)); setPicked(null); setNaming(null) }} />}
    </div>
  )
}

function Row({ e, me, people, project, onOpen }: { e: SavedEntry; project?: string; me: Seat; people: Household['people']; onOpen: () => void }) {
  const [label, Icon] = e.kind === 'settlement' ? ['還款', HandCoins] as const : category(e.category)
  const mine = effect(e, me)
  const payer = e.paidBy === me ? '你' : people[e.paidBy].name
  return (
    <li><button className="row" onClick={onOpen}>
      <span className={`dot ${e.paidBy}`}><Icon /></span>
      <span className="what">
        <b>{e.kind === 'settlement' ? `${payer}還款` : e.title || label}</b>
        <small>{e.kind === 'settlement' ? `給${e.paidBy === me ? people[other(me)].name : '你'}` : `${payer}付款`}{project && `，${project}`}{e.pending && '，等待同步'}</small>
      </span>
      <span className="num">
        <b>{money(e.amount)}</b>
        {e.kind === 'expense' && <small className={mine === 0 ? '' : mine > 0 ? me : other(me)}>
          {mine === 0 ? '不用分' : mine > 0 ? `你可收回 ${money(mine)}` : `你欠 ${money(mine)}`}</small>}
      </span>
      <span className="edit"><Pencil role="img" aria-label="修改" /></span>
    </button></li>
  )
}

function ProjectDialog({ project, others, count, onClose, onSave, onDelete }: {
  project?: Project; others: Project[]; count: number
  onClose: () => void; onSave: (name: string) => void; onDelete: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState(project?.name ?? '')
  const clean = name.trim()
  const taken = others.some((p) => p.name === clean)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} aria-labelledby="project" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (clean && !taken) onSave(clean) }}>
        <h2 id="project">{project ? '修改專案' : '新專案'}</h2>
        <label className="field"><span>名稱</span>
          <input value={name} maxLength={20} placeholder="例如：日本旅遊" autoComplete="off" onChange={(e) => setName(e.target.value)} /></label>
        {taken && <p className="error" role="alert">已經有同名的專案</p>}
        <div className="choices">
          <button type="button" onClick={() => ref.current?.close()}>取消</button>
          <button className="go" disabled={!clean || taken}>{project ? '儲存' : '新增'}</button>
        </div>
        {project && project.id !== HOME && (count === 0
          ? <button type="button" className="danger" onClick={onDelete}>刪除這個專案</button>
          : <p className="hint">裡面還有 {count} 筆帳，移到別的專案後才能刪除。</p>)}
      </form>
    </dialog>
  )
}

/** 刪除按鈕：先問一次，確定了才刪。 */
function DeleteButton({ label, what, onDelete }: { label: string; what: string; onDelete: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  return <>
    <button type="button" className="danger" onClick={() => ref.current?.showModal()}>{label}</button>
    <dialog ref={ref} role="alertdialog" aria-labelledby="ask" onKeyDown={(e) => e.stopPropagation()}>
      <h2 id="ask">確定要刪除嗎？</h2>
      <p>{what}</p>
      <p className="hint">兩支手機上都會刪掉。</p>
      <div className="choices">
        <button type="button" onClick={() => ref.current?.close()}>取消</button>
        <button type="button" className="yes" onClick={() => { ref.current?.close(); onDelete() }}>刪除</button>
      </div>
    </dialog>
  </>
}

export function Sheet({ title, onClose, action, onSubmit, disabled, children }: {
  title: string; onClose: () => void; action?: string; onSubmit?: () => void; disabled?: boolean; children: ReactNode
}) {
  const ref = useRef<HTMLFormElement>(null)
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    ref.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    return () => before?.focus?.()
  }, [])
  const submit = (e: FormEvent) => { e.preventDefault(); if (!disabled) onSubmit?.() }
  return (
    <form className="sheet" role="dialog" aria-label={title} ref={ref} onSubmit={submit} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="bar">
        <button type="button" className="icon" aria-label="關閉" onClick={onClose}><X /></button>
        <h2>{title}</h2>
        {action ? <button className="save" disabled={disabled}>{action}</button> : <span className="icon" />}
      </div>
      <div className="body">{children}</div>
    </form>
  )
}

function Pick<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: [T, ReactNode][]; onPick: (v: T) => void }) {
  return (
    <fieldset><legend>{label}</legend>
      <div className="pick">{options.map(([v, text]) => (
        <button type="button" key={v} aria-pressed={v === value} onClick={() => onPick(v)}>{text}</button>
      ))}</div>
    </fieldset>
  )
}

interface SheetProps {
  projects: Project[]
  me: Seat; people: Household['people']; old?: SavedEntry
  onClose: () => void; onSave: (e: Entry, old?: SavedEntry) => void; onRemove: (e: SavedEntry) => void
}

const Amount = ({ value, onChange }: { value: number; onChange: (n: number) => void }) => (
  <label className="amount"><span>NT$</span>
    <input data-autofocus aria-label="金額" inputMode="numeric" autoComplete="off" placeholder="0"
      value={value ? money(value) : ''} onChange={(e) => onChange(digits(e.target.value))} />
  </label>
)

const ProjectPick = ({ projects, value, onPick, onNew }: { projects: Project[]; value: string; onPick: (id: string) => void; onNew?: () => void }) => (
  <fieldset><legend>專案</legend>
    <div className="pick">
      {projects.map((p) => <button type="button" key={p.id} aria-pressed={p.id === value} onClick={() => onPick(p.id)}>{p.name}</button>)}
      {onNew && <button type="button" className="new" onClick={onNew}><Plus />新專案</button>}
    </div>
  </fieldset>
)

function EntrySheet({ me, people, projects, startIn, onNew, old, onClose, onSave, onRemove }: SheetProps & {
  startIn: string; onNew: (onAdd: (id: string) => void) => void
}) {
  const [project, setProject] = useState(old?.project ?? startIn)
  const [amount, setAmount] = useState(old?.amount ?? 0)
  const [title, setTitle] = useState(old?.title ?? '')
  const [cat, setCat] = useState(old?.category ?? 'food')
  const [date, setDate] = useState(old?.date ?? today())
  const [paidBy, setPaidBy] = useState<Seat>(old?.paidBy ?? me)
  const [split, setSplit] = useState<Split>(old?.split ?? 'equal')
  const [customA, setCustomA] = useState(old?.shares.a ?? 0)
  const shares = splitShares(amount, split, paidBy, customA)
  const name = (s: Seat) => (s === me ? '我' : people[s].name)
  const seats: Seat[] = [me, other(me)]

  const pickSplit = (s: Split) => {
    if (s === 'custom') setCustomA(shares.a)
    setSplit(s)
  }
  const setShare = (s: Seat, n: number) => {
    const v = Math.min(n, amount)
    setCustomA(s === 'a' ? v : amount - v)
  }
  const submit = () => onSave({ project, kind: 'expense', title: title.trim(), category: cat, amount, date, paidBy, split, shares }, old)

  return (
    <Sheet title={old ? '修改帳目' : '記一筆'} action="儲存" onClose={onClose} onSubmit={submit} disabled={!amount || !date}>
      <Amount value={amount} onChange={setAmount} />
      <ProjectPick projects={projects} value={project} onPick={setProject} onNew={() => onNew(setProject)} />
      <label className="field"><span>項目</span>
        <input value={title} maxLength={60} placeholder={category(cat)[0]} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <fieldset><legend>分類</legend>
        <div className="cats">{Object.entries(CATEGORIES).map(([id, [label, Icon]]) => (
          <button type="button" key={id} aria-pressed={id === cat} onClick={() => setCat(id)}><Icon />{label}</button>
        ))}</div>
      </fieldset>
      <Pick label="誰付的錢" value={paidBy} onPick={setPaidBy} options={seats.map((s) => [s, name(s)])} />
      <Pick label="怎麼分" value={split} onPick={pickSplit}
        options={[['equal', '平分'], [me, '全算我的'], [other(me), `全算${people[other(me)].name}的`], ['custom', '自訂金額']]} />
      {split === 'custom'
        ? <div className="custom">{seats.map((s) => (
            <label className="field" key={s}><span>{name(s)}負擔</span>
              <input inputMode="numeric" value={shares[s] ? money(shares[s]) : ''} placeholder="0" onChange={(e) => setShare(s, digits(e.target.value))} />
            </label>))}</div>
        : amount > 0 && <p className="hint">{seats.map((s) => `${name(s)}負擔 ${money(shares[s])}`).join('，')}</p>}
      <label className="field"><span>日期</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      {old && <DeleteButton label="刪除這筆帳" what={`${old.title || category(old.category)[0]}，NT$${money(old.amount)}`} onDelete={() => onRemove(old)} />}
    </Sheet>
  )
}

/** 只有一個專案有欠款時直接還那個專案；有好幾個時，可以一次結清或挑一個來還。 */
function SettleSheet({ me, people, projects, entries, onSettleAll, old, onClose, onSave, onRemove }: SheetProps & {
  entries: Entry[]; onSettleAll: (date: string) => void
}) {
  const [owing] = useState(() => openProjects(entries, me))
  const [project, setProject] = useState<string | null>(old?.project ?? (owing.length === 1 ? owing[0]!.project : null))
  const netOf = (id: string | null) => owing.reduce((n, p) => (id === null || p.project === id ? n + p.net : n), 0)
  const net = netOf(project)
  const from: Seat = old?.paidBy ?? (net < 0 ? me : other(me))
  const [amount, setAmount] = useState(old?.amount ?? Math.abs(net))
  const pick = (id: string | null) => { setProject(id); setAmount(Math.abs(netOf(id))) }
  const [date, setDate] = useState(old?.date ?? today())
  const name = (s: Seat) => (s === me ? '你' : people[s].name)
  return (
    <Sheet title={old ? '修改還款' : '記錄還款'} action="儲存" onClose={onClose} disabled={!amount || !date}
      onSubmit={() => (project === null ? onSettleAll(date) : onSave(settlement(from, amount, date, project), old))}>
      {old
        ? <ProjectPick projects={projects} value={project ?? HOME} onPick={setProject} />
        : owing.length > 1 && <Pick label="要還哪個專案" value={project ?? ''} onPick={(id) => pick(id || null)}
            options={[['', '全部結清'], ...owing.map((o): [string, ReactNode] => [o.project, projects.find((p) => p.id === o.project)?.name])]} />}
      <p className="hint lead">{name(from)}還給{name(other(from))}</p>
      {project === null
        ? <><p className="amount"><span>NT$</span><b>{money(net)}</b></p><p className="hint">每個專案會各記一筆還款，全部歸零。只還一部分的話，請選一個專案。</p></>
        : <Amount value={amount} onChange={setAmount} />}
      <p className="hint">這裡只做記錄，不會真的轉帳。</p>
      <label className="field"><span>日期</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      {old && <DeleteButton label="刪除這筆還款" what={`還款，NT$${money(old.amount)}`} onDelete={() => onRemove(old)} />}
    </Sheet>
  )
}
