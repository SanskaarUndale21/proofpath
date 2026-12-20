'use client'
// Activity tab: the full audit timeline of this application (Foundation endpoint /api/hire/apps/{id}/events), with
// filter chips by type. Scorecards show only that they were submitted, never their content.
import { useState } from 'react'
import { useT } from '@/lib/i18n'
import { hire } from '@/lib/api_hire'
import { ErrorState, useLoad } from '@/components/recruit/kit'
import { SkelCard } from '@/components/ui'
import { tps } from '@/components/feedback/Feedback'

const KINDS = ['stage', 'reveal', 'override', 'flag', 'message', 'schedule', 'scorecard', 'offer', 'audit']

function text(t, x) {
  const dt = x.detail || {}
  if (x.kind === 'stage') return dt.from ? t('rd.a.moved', { a: t('r.stage.' + dt.from), b: t('r.stage.' + dt.to) }) : t('rd.a.applied')
  if (x.kind === 'reveal') return t('rd.a.reveal')
  if (x.kind === 'override') return t('rd.a.override', { s: x.text.replace(/^Score adjusted: /, '') })
  if (x.kind === 'flag') return t('rd.a.flag', { k: t.has('rd.fk.' + dt.key) ? t('rd.fk.' + dt.key) : dt.key, s: t('rd.f.st.' + dt.status) })
  if (x.kind === 'scorecard') return dt.status === 'submitted' ? t('rd.a.cardDone') : t('rd.a.cardAssigned')
  if (x.kind === 'offer') return t('rd.a.offer', { s: t.has('rd.a.offer.' + dt.status) ? t('rd.a.offer.' + dt.status) : dt.status })
  if (x.kind === 'schedule') return t('rd.a.schedule', { s: dt.status })
  if (x.kind === 'audit') return t.has('rd.a.audit.' + x.text) ? t('rd.a.audit.' + x.text) : x.text
  return tps(t, x.text)
}

function detail(t, x) {
  const dt = x.detail || {}
  const bits = []
  if (dt.reason_code) bits.push(t.has('r.reason.' + dt.reason_code) ? t('r.reason.' + dt.reason_code) : dt.reason_code)
  if (dt.note) bits.push(dt.note)
  if (dt.reason) bits.push(dt.reason)
  if (x.kind === 'override' && dt.from != null) bits.unshift(`${dt.from} -> ${dt.to}${dt.active === false ? ` (${t('rd.p.undone')})` : ''}`)
  if (dt.override) bits.push(t('rd.a.overrideMove'))
  if (x.kind === 'message' && dt.read_at) bits.push(t('rd.a.read', { d: t.dateTime(dt.read_at) }))
  if (dt.cycle > 1) bits.push(t('rd.h.cycle', { n: dt.cycle }))
  return bits.join('. ')
}

export default function ActivityTab({ appId }) {
  const t = useT()
  const { data, err, loading, reload } = useLoad(() => hire.events(appId), [appId])
  const [on, setOn] = useState('all')
  if (err) return <ErrorState err={err} onRetry={reload} />
  if (loading && !data) return <><SkelCard /><SkelCard /></>
  const items = data?.items || []
  const counts = items.reduce((m, x) => ({ ...m, [x.kind]: (m[x.kind] || 0) + 1 }), {})
  const shown = on === 'all' ? items : items.filter(x => x.kind === on)
  return (
    <div>
      <div className="pd-filters" role="group" aria-label={t('rd.a.filter')}>
        <button className={'rx-pill' + (on === 'all' ? ' on' : '')} onClick={() => setOn('all')}>{t('rd.a.all')}<small>{items.length}</small></button>
        {KINDS.filter(k => counts[k]).map(k => <button key={k} className={'rx-pill' + (on === k ? ' on' : '')} onClick={() => setOn(k)}>{t('rd.a.k.' + k)}<small>{counts[k]}</small></button>)}
      </div>
      {shown.length === 0 ? <div className="pd-empty"><b>{t('rd.a.none')}</b></div> : (
        <ul className="pd-act">{shown.map((x, i) => (
          <li key={i} className={'k-' + x.kind}>
            <time>{t.dateTime(x.at)}</time>
            <b>{text(t, x)}</b> <span className="who">{t('rd.a.by', { who: x.actor === 'Candidate' ? t('rd.a.candidate') : x.actor === 'System' ? t('rd.a.system') : x.actor })}</span>
            {detail(t, x) && <div className="det">{detail(t, x)}</div>}
          </li>))}</ul>)}
      <p className="pd-small">{t('rd.a.note')}</p>
    </div>
  )
}
