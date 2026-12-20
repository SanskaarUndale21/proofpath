'use client'
// Review queue for questions learners flagged. One decision closes every open report on that question.
import { useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { SkelCard, useUI } from '@/components/ui'
import { useLoad, ErrorState } from '@/components/recruit/kit'
import { admin } from '@/lib/api_ops'

function Group({ g, onDone }) {
  const t = useT()
  const { toast } = useUI()
  const [note, setNote] = useState(''), [busy, setBusy] = useState(false)
  const first = g.reports.find(r => r.status === 'open') || g.reports[0]
  const open = g.reports.some(r => r.status === 'open')
  async function act(action) {
    setBusy(true)
    try { await admin.resolve(first.id, { action, note }); toast(t('op.r.done.' + action)); onDone() } catch (e) { toast(t.p(e.message)) } finally { setBusy(false) }
  }
  const q = g.question
  return (
    <div className="op-card">
      <div className="spread" style={{ gap: 8, flexWrap: 'wrap' }}>
        <h3><span className="op-mono">{g.item_id}</span> <span className="op-sub">{q.skill_id} {q.type}</span></h3>
        <div className="op-pills">{Object.entries(g.reasons).map(([k, n]) => <span key={k} className="op-tag warn">{t('op.rq.r.' + k)} x{n}</span>)}
          {q.disabled && <span className="op-tag bad">{t('op.c.disabled')}</span>}</div>
      </div>
      <p style={{ whiteSpace: 'pre-wrap', margin: '6px 0' }}>{q.prompt || t('op.r.noText')}</p>
      {q.options?.length ? <ol className="op-opts">{q.options.map(o => <li key={o} className={o === q.answer ? 'key' : ''}>{o}{o === q.answer ? ' (' + t('op.r.key') + ')' : ''}</li>)}</ol>
        : q.answer != null && <p className="op-sub">{t('op.r.keyIs', { a: String(q.answer) })}</p>}
      <ul className="op-checks" style={{ marginTop: 10 }}>{g.reports.map(r => (
        <li key={r.id}><span className="op-sub">{t.date(r.at)}</span> {t('op.rq.r.' + r.reason)}{r.note ? ': ' + r.note : ''}{r.status !== 'open' ? ' (' + r.status + ')' : ''}</li>))}</ul>
      {open && <div className="op-actions">
        <input value={note} onChange={e => setNote(e.target.value)} placeholder={t('op.r.notePh')} aria-label={t('op.r.notePh')} />
        <button className="btn ghost sm" disabled={busy} onClick={() => act('dismiss')}>{t('op.r.dismiss')}</button>
        <button className="btn ghost sm" disabled={busy} onClick={() => act('fixed')}>{t('op.r.fixed')}</button>
        <button className="btn sm" disabled={busy} onClick={() => act('disable')}>{t('op.r.disable')}</button>
        <Link className="op-linkbtn" href={`/admin/content?kind=question&q=${encodeURIComponent(g.item_id)}`}>{t('op.r.edit')}</Link>
      </div>}
    </div>
  )
}

export default function AdminReports() {
  const t = useT()
  const [status, setStatus] = useState('open')
  const { data, err, reload } = useLoad(() => admin.reports(status), [status])
  return (
    <div>
      <div className="op-head"><div><h1>{t('op.r.title')}</h1><p className="op-sub">{t('op.r.sub')}</p></div>
        <div className="op-pills">{['open', 'resolved', 'dismissed', 'all'].map(s =>
          <button key={s} className={'op-pill' + (status === s ? ' on' : '')} onClick={() => setStatus(s)}>{t('op.r.st.' + s)}</button>)}</div></div>
      {err ? <ErrorState err={err} onRetry={reload} /> : !data ? <SkelCard /> : !data.items.length ? <div className="op-empty">{t('op.r.none')}</div> :
        <div className="op-cards">{data.items.map(g => <Group key={g.item_id} g={g} onDone={reload} />)}</div>}
    </div>
  )
}
