'use client'
// Printable report frame: toolbar (back, Download PDF = window.print), paper sheet, shared bits. No PDF library.
import { useRouter } from 'next/navigation'
import { Icon, Logo } from '@/components/ui'
import { useT } from '@/lib/i18n'
import { tps } from '@/components/feedback/Feedback'
import './report.css'

export const fmtDate = s => { try { return new Date(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) } catch { return s || '' } }

export function ReportFrame({ kind, title, meta, big, bigLabel, children }) {
  const router = useRouter()
  const t = useT()
  return (
    <div className="rp">
      <div className="rp-bar no-print">
        <button className="btn ghost sm" onClick={() => (history.length > 1 ? router.back() : router.push('/'))}><Icon n="back" size={16} />{t('back')}</button>
        <button className="btn sm" onClick={() => window.print()}><Icon n="download" size={16} />{t('fb.pdf')}</button>
      </div>
      <article className="rp-sheet">
        <header className="rp-head">
          <div>
            <div><Logo small /></div>
            <div className="kicker" style={{ marginTop: 10 }}>{kind}</div>
            <h1>{title}</h1>
            <div className="meta">{meta}</div>
          </div>
          {big != null && <div className="rp-big"><b>{big}</b><small>{bigLabel}</small></div>}
        </header>
        {children}
        <footer className="rp-foot">{t('report.foot', { date: t.date(new Date()) })}</footer>
      </article>
    </div>
  )
}

export function Bars({ rows }) {
  return <div className="rp-bars">{rows.map(r => (
    <div key={r.label} className="rp-barrow"><span>{r.label}</span><span className="t"><i style={{ width: `${Math.max(0, Math.min(100, 100 * r.value / r.max))}%` }} /></span><b>{r.text ?? `${r.value}/${r.max}`}</b></div>))}</div>
}

export function Actions({ list }) {
  const t = useT()
  if (!list?.length) return <p>{t('report.nothing')}</p>
  return list.map(a => (
    <div key={a.id} className="rp-item rp-act">
      <span className="n">{a.rank}</span>
      <div><h3>{tps(t, a.title)}</h3><p style={{ margin: 0 }}>{tps(t, a.why)}</p><p style={{ margin: '2px 0' }}><b>{t('report.effect')}</b> {tps(t, a.effect)}</p>
        <div className="rp-url">{a.external ? a.link : (typeof location !== 'undefined' ? location.origin : '') + a.link}</div></div>
    </div>))
}

export function Cite({ cite }) {
  const t = useT()
  const l = (Array.isArray(cite) ? cite : [cite]).filter(c => c?.label)
  return l.length ? <div className="rp-cite">{t('report.basedOn', { list: l.slice(0, 3).map(c => t.p(c.label)).join('; ') })}</div> : null
}
