'use client'
// Shared recruiter kit (Foundation). Every package builds its pages from these so the recruiter side looks like one product.
// Styles: kit classes (rk-*) in recruit.css. Strings: r.* keys in lib/i18n/recruit.js.
//
//   <PageHead kicker title sub actions />             page title row
//   <SubTabs tabs={[[key,label,count?]]} value onChange />
//   <StatTile label value sub tone? href? />           tone: 'ac' | 'ok' | 'bad' | undefined
//   <StageBadge stage />                               stage label in the viewer's language
//   <AliasName app />                                  name when revealed, else "Candidate K-XXXXX" + Blind badge
//   <ScoreNum value label? />                          big number with a small label
//   <FilterBar>{children}</FilterBar>                  wrapping row of filters (use rx-pill buttons or selects)
//   <DataTable cols={[{key,label,render?,width?}]} rows onRow? empty? />   table on desktop, cards on mobile
//   <Drawer open onClose title>{children}</Drawer>     right side panel on desktop, bottom sheet on mobile
//   <ReasonDialog open onClose title body reasons={['code']} prefix='r.reason.' onConfirm={({reason_code, note}) => Promise} needNote? />
//   <ErrorState err onRetry />
//   const { data, err, loading, reload, setData } = useLoad(() => fetcher(), [deps])
//   <ComingSoon title />   placeholder page;   <Moved to="/new/path" />   redirect for an old route
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useT } from '@/lib/i18n'
import { Empty, Icon, Sheet } from '@/components/ui'
import './recruit.css'

export function useLoad(fn, deps = []) {
  const [state, setState] = useState({ data: null, err: null, loading: true })
  const seq = useRef(0)
  const reload = useCallback(() => {
    const n = ++seq.current
    setState(s => ({ ...s, loading: true, err: null }))
    return Promise.resolve().then(fn).then(
      data => { if (n === seq.current) setState({ data, err: null, loading: false }); return data },
      err => { if (n === seq.current) setState(s => ({ ...s, err, loading: false })) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  useEffect(() => { reload() }, [reload])
  const setData = useCallback(d => setState(s => ({ ...s, data: typeof d === 'function' ? d(s.data) : d })), [])
  return { ...state, reload, setData }
}

export function PageHead({ kicker, title, sub, actions }) {
  return (
    <div className="rk-head">
      <div style={{ minWidth: 0 }}>
        {kicker && <div className="kicker">{kicker}</div>}
        <h1>{title}</h1>
        {sub && <p className="rk-sub">{sub}</p>}
      </div>
      {actions && <div className="rk-actions">{actions}</div>}
    </div>
  )
}

export function SubTabs({ tabs, value, onChange }) {
  return (
    <div className="rk-tabs" role="tablist">
      {tabs.map(([k, label, n]) => (
        <button key={k} role="tab" aria-selected={value === k} className={value === k ? 'on' : ''} onClick={() => onChange(k)}>
          {label}{n != null && <small>{n}</small>}
        </button>
      ))}
    </div>
  )
}

export function StatTile({ label, value, sub, tone, href }) {
  const body = <><span className="rk-stat-l">{label}</span><b>{value}</b>{sub && <small>{sub}</small>}</>
  const cls = 'rk-stat' + (tone ? ' ' + tone : '')
  return href ? <Link href={href} className={cls}>{body}</Link> : <div className={cls}>{body}</div>
}

export function StageBadge({ stage }) {
  const t = useT()
  if (!stage) return null
  return <span className={'rk-stage s-' + stage}>{t('r.stage.' + stage)}</span>
}

export function AliasName({ app, link }) {
  const t = useT()
  if (!app) return null
  const shown = app.revealed && app.name
  const inner = <>{shown ? app.name : t('r.blind.alias', { a: app.alias || app.code || '' })}
    {!shown && <span className="rk-blind" title={t('r.blind.body')}><Icon n="eye" size={12} /> {t('r.blind.badge')}</span>}</>
  return link ? <Link href={link} className="rk-alias">{inner}</Link> : <span className="rk-alias">{inner}</span>
}

export function ScoreNum({ value, label }) {
  const t = useT()
  return <span className="rk-score"><b>{value ?? '-'}</b><small>{label ?? t('r.kit.score')}</small></span>
}

export function FilterBar({ children }) {
  return <div className="rk-filters">{children}</div>
}

export function DataTable({ cols, rows, onRow, rowHref, empty, keyOf = r => r.id }) {
  const t = useT()
  if (!rows?.length) return <Empty title={empty || t('r.kit.noRows')} />
  const grid = { gridTemplateColumns: cols.map(c => c.width || 'minmax(0, 1fr)').join(' ') }
  const Row = ({ r, children }) => {
    const href = rowHref?.(r)
    if (href) return <Link href={href} className="rk-tr" style={grid}>{children}</Link>
    return <div className={'rk-tr' + (onRow ? ' click' : '')} style={grid} onClick={onRow ? () => onRow(r) : undefined}
      role={onRow ? 'button' : undefined} tabIndex={onRow ? 0 : undefined} onKeyDown={onRow ? e => e.key === 'Enter' && onRow(r) : undefined}>{children}</div>
  }
  return (
    <div className="rk-table">
      <div className="rk-tr rk-th" style={grid}>{cols.map(c => <span key={c.key}>{c.label}</span>)}</div>
      {rows.map(r => (
        <Row key={keyOf(r)} r={r}>
          {cols.map(c => <span key={c.key} className="rk-td"><i className="rk-lbl">{c.label}</i>{c.render ? c.render(r) : r[c.key]}</span>)}
        </Row>
      ))}
    </div>
  )
}

export function Drawer({ open, onClose, title, children }) {
  const t = useT()
  useEffect(() => {
    if (!open) return
    const k = e => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', k)
    return () => document.removeEventListener('keydown', k)
  }, [open, onClose])
  return (
    <div className={'rk-drawer-wrap' + (open ? ' open' : '')} aria-hidden={!open}>
      <div className="rk-drawer-bg" onClick={onClose} />
      <aside className="rk-drawer" role="dialog" aria-modal="true" aria-label={title}>
        <div className="rk-drawer-head"><b>{title}</b><button className="btn ghost sm" onClick={onClose} aria-label={t('r.kit.close')}><Icon n="x" size={18} /></button></div>
        <div className="rk-drawer-body">{open && children}</div>
      </aside>
    </div>
  )
}

export function ReasonDialog({ open, onClose, title, body, reasons, prefix = 'r.reason.', onConfirm, needNote, confirmLabel }) {
  const t = useT()
  const [reason, setReason] = useState(''), [note, setNote] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  useEffect(() => { if (open) { setReason(''); setNote(''); setErr('') } }, [open])
  async function go() {
    setBusy(true); setErr('')
    try { await onConfirm({ reason_code: reason, note }); onClose() } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <h2 style={{ marginTop: 0 }}>{title}</h2>
      {body && <p className="muted">{body}</p>}
      <div className="cap">{t('r.kit.reason')}</div>
      <div className="rk-reasons">{reasons.map(r => (
        <label key={r} className={'rk-reason' + (reason === r ? ' on' : '')}>
          <input type="radio" name="rk-reason" checked={reason === r} onChange={() => setReason(r)} /> {t(prefix + r)}
        </label>))}</div>
      <textarea style={{ minHeight: 60, marginTop: 10 }} value={note} onChange={e => setNote(e.target.value)} placeholder={t('r.kit.note')} maxLength={300} />
      {err && <div className="note bad-t">{err}</div>}
      <div className="sheet-actions">
        <button className="btn ghost" onClick={onClose}>{t('r.kit.cancel')}</button>
        <button className="btn" disabled={!reason || busy || (needNote && !note.trim())} onClick={go}>{confirmLabel || t('r.kit.confirm')}</button>
      </div>
    </Sheet>
  )
}

export function ErrorState({ err, onRetry }) {
  const t = useT()
  return <Empty title={t('r.kit.loadFail')} body={err?.message || String(err || '')}
    action={onRetry && <button className="btn ghost" onClick={onRetry}>{t('r.kit.retry')}</button>} />
}

// Placeholder for pages a package has not landed yet.
export function ComingSoon({ title }) {
  const t = useT()
  return <>
    <PageHead title={title} />
    <Empty title={t('r.soon.title')} body={t('r.soon.body')} action={<Link className="btn" href="/r/jobs">{t('r.soon.jobs')}</Link>} />
  </>
}

// Old route that moved: replaces the URL (no history entry) and shows a link while it does.
export function Moved({ to }) {
  const t = useT(), router = useRouter()
  useEffect(() => { router.replace(to) }, [to, router])
  return <p className="muted">{t('r.moved')} <Link href={to}>{to}</Link></p>
}
