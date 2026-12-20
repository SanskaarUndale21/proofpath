'use client'
// One campus drive. Both sides: timeline, eligibility, a live funnel per step, interview slots, offers.
// Employer: per cell board, blind student list, bulk invite of the nominated cohort, plan slots.
// Placement cell: its own students by name, who else is eligible (ready, one skill short), nominate selected.
import { useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { Empty, Icon, SkelCard, useUI } from '@/components/ui'
import { ErrorState, PageHead, SubTabs, useLoad } from '@/components/recruit/kit'
import { campus } from '@/lib/api_talent'
import { Results } from '../talent/parts'
import { DriveStatus } from './DriveList'
import '../talent/talent.css'

function Timeline({ tl }) {
  const t = useT()
  const today = new Date().toISOString().slice(0, 10)
  const steps = [['register', tl.register_by], ['challenge', tl.challenge_from && tl.challenge_to ? `${t.date(tl.challenge_from, { year: undefined })} - ${t.date(tl.challenge_to, { year: undefined })}` : null, tl.challenge_to],
    ['days', (tl.interview_days || []).map(d => t.date(d, { year: undefined })).join(', '), (tl.interview_days || []).slice(-1)[0]]]
  return <div className="ptl-tl">{steps.map(([k, v, end]) => (
    <div key={k} className={(end || v) && (end || v) < today ? 'past' : ''}><small>{t('rtl.tl.' + k)}</small>
      <b>{k === 'register' ? (v ? t.date(v) : '-') : (v || '-')}</b></div>))}</div>
}

export function Funnel({ counts, statuses }) {
  const t = useT()
  const top = statuses.reduce((a, s) => (counts[s] ? s : a), null)
  return <div className="ptl-funnel">{statuses.map(s => (
    <div key={s} className={'ptl-fs' + (s === 'offered' && counts[s] ? ' now' : '')}><b>{counts[s] || 0}</b><small>{t('rtl.ds.' + s)}</small></div>))}
    {!top && null}</div>
}

export default function DriveBoard({ id }) {
  const t = useT()
  const { toast } = useUI()
  const d = useLoad(() => campus.drive(id), [id])
  const [sel, setSel] = useState([]), [busy, setBusy] = useState(false), [res, setRes] = useState(null), [tab, setTab] = useState('ready')
  if (d.err) return <ErrorState err={d.err} onRetry={d.reload} />
  if (!d.data) return <><SkelCard /><SkelCard /></>
  const x = d.data, owner = x.role === 'owner'
  const nominated = x.counts.nominated || 0
  async function act(fn, msg) {
    setBusy(true); setRes(null)
    try { const r = await fn(); if (r.results) setRes(r.results); toast(msg(r)); setSel([]); await d.reload() } catch (e) { toast(e.message) } finally { setBusy(false) }
  }
  const pick = lid => setSel(s => s.includes(lid) ? s.filter(y => y !== lid) : [...s, lid])
  const elig = x.eligible ? (tab === 'ready' ? x.eligible.ready : tab === 'near' ? x.eligible.near : x.eligible.rest) : []
  return (
    <>
      <Link href={owner ? '/r/talent?tab=drives' : '/r/campus/drives'} className="rx-back"><Icon n="back" size={18} /> {t('rtl.drv.back')}</Link>
      <PageHead kicker={t('rtl.drv.kicker')} title={x.title}
        sub={owner ? t('rtl.drv.withCells', { c: x.institutions.map(i => i.name).join(', ') }) : t('rtl.drv.byOrg', { o: x.org })}
        actions={owner ? <>
          <button className="btn sm" disabled={busy || !nominated} onClick={() => act(() => campus.inviteCohort(id), r => t('rtl.drv.invited', { n: r.invited }))}>
            <Icon n="send" size={16} /> {t('rtl.drv.inviteAll', { n: nominated })}</button>
          <button className="btn sm ghost" disabled={busy} onClick={() => act(() => campus.slots(id), r => t('rtl.drv.placed', { n: r.placed }))}>{t('rtl.drv.plan')}</button>
          {x.pipeline_link && <Link className="btn sm ghost" href={x.pipeline_link}>{t('rtl.drv.pipeline')}</Link>}
        </> : <button className="btn sm" disabled={busy || !sel.length} onClick={() => act(() => campus.nominate(id, sel), r => t('rtl.drv.nominated', { n: r.nominated }))}>
          {t('rtl.drv.nominate', { n: sel.length })}</button>} />
      <div className="ptl-tags" style={{ margin: '4px 0 12px' }}>{x.jobs.map(j => <span key={j.id} className="ptl-tag st">{j.title}</span>)}</div>
      <Results list={res} />
      <Timeline tl={x.timeline} />

      <div className="ptl-sec"><h2>{t('rtl.drv.board')}</h2><span>{t('rtl.drv.boardSub', { n: x.total })}</span></div>
      <Funnel counts={x.counts} statuses={x.statuses} />
      {owner && x.board.length > 0 && <div className="ptl-tbl" style={{ marginTop: 10, overflowX: 'auto' }}>
        <table className="ptl-heat" style={{ borderSpacing: 0, minWidth: 560 }}>
          <thead><tr><th>{t('rtl.drv.cell')}</th>{x.statuses.map(s => <th key={s}>{t('rtl.ds.' + s)}</th>)}<th>{t('rtl.drv.total')}</th></tr></thead>
          <tbody>{x.board.map(b => <tr key={b.institution.id}><td style={{ padding: '8px 10px' }}>{b.institution.name}</td>
            {x.statuses.map(s => <td key={s} style={{ textAlign: 'center', padding: 8 }}>{b.counts[s] || 0}</td>)}<td style={{ textAlign: 'center' }}><b>{b.total}</b></td></tr>)}</tbody>
        </table></div>}

      <div className="ptl-two" style={{ marginTop: 12 }}>
        <div className="ptl-panel">
          <b>{t('rtl.drv.elig')}</b>
          <div className="ptl-tags" style={{ marginTop: 6 }}>{x.eligibility.skills.map(s => <span key={s.skill_id} className="ptl-tag">{t.p(s.name)} {s.min_level}+</span>)}</div>
          {x.eligibility.proxies.map(p => <div key={p.key} className="ptl-warn"><b>{t('rtl.drv.proxy', { k: t('rtl.proxy.' + p.key), v: p.value })}</b>
            {t('rtl.drv.proxyWhy', { r: p.reason })}</div>)}
          <p className="note">{t('rtl.drv.eligHelp')}</p>
        </div>
        <div className="ptl-panel">
          <b>{t('rtl.drv.offers')}</b>
          {x.offers.length === 0 ? <p className="muted">{t('rtl.drv.noOffers')}</p> : x.offers.map(o => (
            <div key={o.job_id} className="ptl-hbar"><span><b>{o.title}</b><div className="note">{o.org}</div></span><span /><b className="n">{o.offers}</b></div>))}
          <p className="note">{t('rtl.drv.offersHelp', { n: x.offered_students })}</p>
        </div>
      </div>

      <div className="ptl-sec"><h2>{t('rtl.drv.slots')}</h2><span>{t('rtl.drv.slotsSub', { n: x.capacity })}</span></div>
      {x.slots.length === 0 ? <p className="muted">{t('rtl.drv.noDays')}</p> : <div className="ptl-slots">{x.slots.map(s => (
        <div key={s.day} className="ptl-slot"><div className="ptl-row2"><b>{t.date(s.day)}</b><span className="note">{t('rtl.drv.booked', { n: s.booked, m: s.capacity })}</span></div>
          <div className="ptl-meter mk"><i style={{ width: `${Math.min(100, 100 * s.booked / (s.capacity || 1))}%` }} /></div>
          <div className="ptl-ppl">{s.people.map((p, i) => <span key={i}>{p}</span>)}</div></div>))}</div>}

      <div className="ptl-sec"><h2>{owner ? t('rtl.drv.students') : t('rtl.drv.yourStudents')}</h2><span>{t('rtl.drv.studentsSub', { n: x.students.length })}</span></div>
      {x.students.length === 0 ? <Empty title={t('rtl.drv.noStudents')} body={owner ? t('rtl.drv.noStudentsEmp') : t('rtl.drv.noStudentsCell')} /> :
        <div className="ptl-tbl">
          <div className="ptl-st h" style={{ '--cols': 'minmax(0,1.6fr) 110px 70px minmax(0,1.4fr) 100px' }}>
            <span>{t('rtl.st.student')}</span><span>{t('rtl.drv.step')}</span><span>{t('rtl.st.fit')}</span><span>{t('rtl.drv.eligCol')}</span><span>{t('rtl.drv.slot')}</span></div>
          {x.students.map((s, i) => (
            <div key={s.alias || s.learner_id || i} className="ptl-st" style={{ '--cols': 'minmax(0,1.6fr) 110px 70px minmax(0,1.4fr) 100px' }}>
              <span style={{ minWidth: 0 }}><Link className="nm" href={`/r/talent/profile?id=${s.alias || s.learner_id}`}>{s.name || t('r.blind.alias', { a: s.alias })}</Link>
                {owner && <span className="sub">{s.institution}</span>}</span>
              <span className="ptl-c"><i className="ptl-lbl">{t('rtl.drv.step')}</i><DriveStatus s={s.status} /></span>
              <span className="ptl-c"><i className="ptl-lbl">{t('rtl.st.fit')}</i><b>{s.fit}%</b></span>
              <span className="ptl-c"><i className="ptl-lbl">{t('rtl.drv.eligCol')}</i>{s.eligible ? <span className="ptl-tag ok">{t('rtl.drv.isElig')}</span>
                : <span className="sub">{t('rtl.st.needs', { s: s.missing.map(m => t.p(m)).join(', ') })}</span>}</span>
              <span className="ptl-c"><i className="ptl-lbl">{t('rtl.drv.slot')}</i>{s.slot ? t.date(s.slot, { year: undefined }) : '-'}</span>
            </div>))}
        </div>}

      {x.eligible && <>
        <div className="ptl-sec"><h2>{t('rtl.drv.canNominate')}</h2><span>{t('rtl.drv.canNominateSub')}</span></div>
        <SubTabs value={tab} onChange={setTab} tabs={[['ready', t('rtl.drv.ready'), x.eligible.ready.length], ['near', t('rtl.drv.near'), x.eligible.near.length],
          ['rest', t('rtl.drv.rest'), x.eligible.rest.length]]} />
        {elig.length === 0 ? <p className="muted">{t('rtl.drv.noneHere')}</p> : <div className="ptl-tbl">
          <div className="ptl-st h" style={{ '--cols': '30px minmax(0,1.6fr) 90px 70px minmax(0,1.4fr)' }}>
            <span><input type="checkbox" aria-label={t('rtl.st.selectAll')} checked={elig.every(s => sel.includes(s.learner_id))}
              onChange={e => setSel(e.target.checked ? [...new Set([...sel, ...elig.map(s => s.learner_id)])] : sel.filter(y => !elig.some(s => s.learner_id === y)))} /></span>
            <span>{t('rtl.st.student')}</span><span>{t('rtl.st.batch')}</span><span>{t('rtl.st.fit')}</span><span>{t('rtl.drv.eligCol')}</span></div>
          {elig.map(s => (
            <label key={s.learner_id} className={'ptl-st' + (sel.includes(s.learner_id) ? ' sel' : '')} style={{ '--cols': '30px minmax(0,1.6fr) 90px 70px minmax(0,1.4fr)', cursor: 'pointer' }}>
              <span><input type="checkbox" checked={sel.includes(s.learner_id)} onChange={() => pick(s.learner_id)} aria-label={s.name} /></span>
              <span style={{ minWidth: 0 }}><span className="nm">{s.name}</span><span className="sub">{t.p(s.target_role)}</span></span>
              <span className="ptl-c"><i className="ptl-lbl">{t('rtl.st.batch')}</i>{s.branch} {s.batch}</span>
              <span className="ptl-c"><i className="ptl-lbl">{t('rtl.st.fit')}</i><b>{s.fit}%</b></span>
              <span className="ptl-c"><i className="ptl-lbl">{t('rtl.drv.eligCol')}</i>{s.ready ? <span className="ptl-tag ok">{t('rtl.drv.isElig')}</span>
                : <span className="sub">{t('rtl.st.needs', { s: s.missing.map(m => t.p(m)).join(', ') })}</span>}</span>
            </label>))}
        </div>}
        {sel.length > 0 && <div className="ptl-selbar"><b>{t('rtl.d.selected', { n: sel.length })}</b>
          <button className="btn sm" disabled={busy} onClick={() => act(() => campus.nominate(id, sel), r => t('rtl.drv.nominated', { n: r.nominated }))}>{t('rtl.drv.nominate', { n: sel.length })}</button>
          <button className="btn sm ghost" onClick={() => setSel([])} aria-label={t('rtl.d.clear')}><Icon n="x" size={14} /></button></div>}
      </>}
    </>
  )
}
