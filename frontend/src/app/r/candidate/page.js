'use client'
// Candidate (blind): verify runs on open, evidence inline, growth, interview, integrity, sticky decision bar.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { api, getMeta, skillName, roleTitle } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { Spark } from '@/components/Viz'
import IntegrityGrid from '@/components/Integrity'
import { Icon, LevelDots, Sheet, SkelCard, useUI } from '@/components/ui'
import Growth from '@/components/recruit/Growth'
import IdentityBadge from '@/components/identity/IdentityBadge'
import ResumeView from '@/components/recruit/ResumeView'
import '@/components/recruit/recruit.css'

const STAGES = [['shortlisted', 'shortlist'], ['interview', 'invite'], ['hired', 'Hired'], ['not_now', 'notNow']]

export default function Candidate() {
  const t = useT(), q = useSearchParams()
  const { toast } = useUI()
  const id = q.get('id')
  const [c, setC] = useState(null), [meta, setMeta] = useState(null), [v, setV] = useState(null), [stage, setStage] = useState(null)
  const [decide, setDecide] = useState(null), [reasons, setReasons] = useState([]), [note, setNote] = useState('')
  useEffect(() => {
    if (!id) return
    getMeta().then(setMeta)
    api.pipeline().then(p => setStage(p.find(x => x.learner_id === id)?.stage || null))
    api.candidate(id).then(async x => {
      setC(x)
      if (x.credential_id) { const cred = await api.credential(x.credential_id); setV(await api.verify(cred)) }
    })
  }, [id])
  async function send() {
    await api.moveStage({ learner_id: id, stage: decide, reasons, note, query: q.get('q') || '' })
    setStage(decide); setDecide(null); setReasons([]); setNote('')
    toast('Sent. The learner sees the decision and the skills you picked.')
  }
  if (!c) return <><SkelCard /><SkelCard /></>
  const totals = c.history.map(h => Object.values(h.levels).reduce((a, b) => a + b, 0))
  return (
    <div style={{ paddingBottom: 90 }}>
      <Link href="/r" className="muted" style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><Icon n="back" size={18} /> {t('candidates')}</Link>
      {c.identity && <div style={{ marginTop: 6 }}><IdentityBadge status={c.identity} detail /></div>}
      <div className="spread" style={{ marginTop: 6 }}><h1 style={{ margin: 0 }}>Candidate {id}</h1>{stage && <span className="tag ac">{stage.replace('_', ' ')}</span>}</div>
      <div className="row" style={{ margin: '6px 0 12px' }}>{c.languages.map(l => <span key={l} className="tag">{l}</span>)}<span className="tag">wants: {roleTitle(meta, c.target_role)}</span></div>

      <div className={'banner ' + (!c.credential_id ? '' : v?.valid ? 'ok' : v ? 'bad' : '')} style={{ fontSize: 18, padding: 12, border: '1px solid var(--line2)' }}>
        {!c.credential_id ? 'No signed credential yet' : !v ? 'Verifying…' : v.valid ? 'Credential verified: signature, issuer, expiry and evidence all check out' : 'Credential failed verification'}
      </div>
      {v && <details style={{ margin: '6px 0' }}><summary className="note" style={{ cursor: 'pointer' }}>{v.checks.length} checks</summary>
        {v.checks.map(x => <div key={x.name} className={'check ' + (x.ok ? 'ok' : 'bad')}><span className="dot"><Icon n={x.ok ? 'tick' : 'x'} size={14} /></span><div><b>{x.name}</b><div className="muted">{x.detail}</div></div></div>)}</details>}

      {c.resume && <section id="resume" className="rx-sec"><div className="sec"><h3>Resume</h3>
        {c.resume.application_id && <Link className="muted no-print" href={`/r/applicant?id=${c.resume.application_id}`}>Open full application</Link>}</div>
        <ResumeView r={c.resume} evidenceHref={() => '#proven-skills'} /></section>}

      {c.growth ? <div style={{ marginTop: 12 }}><Growth g={c.growth} title={t('growth')} /></div>
        : totals.length > 1 && <div className="card spread"><div><div className="cap">{t('growth')}</div><b>{totals[0]} {totals[totals.length - 1]}</b> <span className="note">total level</span></div><Spark points={totals} /></div>}

      <div className="sec" id="proven-skills"><h3>Proven skills</h3></div>
      {c.skills.map(s => (
        <details key={s.skill_id} className="card" style={{ margin: '8px 0' }}>
          <summary className="spread" style={{ cursor: 'pointer', listStyle: 'none' }}><span>{s.skill} <span className="muted" style={{ fontSize: 12 }}> {s.confidence} confidence</span></span><LevelDots level={s.level} /></summary>
          {s.why.map((e, i) => <div key={i} className="block"><span className="tag ac">{e.source}</span> {e.detail}{e.quotes.map(x => <div key={x} className="quote">"{x}"</div>)}</div>)}
        </details>
      ))}

      {!c.resume && c.claims?.length > 0 && <><div className="sec"><h3>Resume claims vs proof</h3><span className="muted">{c.claims.filter(x => x.status === 'proven').length} of {c.claims.length} proven</span></div>
        <div className="card" style={{ padding: '4px 16px' }}>{c.claims.map(x => (
          <div key={x.skill} className="claim"><span style={{ flex: 1 }}>{x.skill}</span>
            <span className="muted" style={{ fontSize: 13 }}>claims {x.claimed_level}, proven {x.proven_level ?? 'none'}</span>
            <span className={'tag ' + (x.status === 'proven' ? 'ok' : x.status === 'below_claim' ? 'bad' : '')}>{x.status === 'proven' ? 'Proven' : x.status === 'below_claim' ? 'Overclaimed' : 'Unproven'}</span></div>))}
        </div></>}

      {c.projects?.length > 0 && <><div className="sec"><h3>Verified projects</h3><span className="muted">names hidden while blind</span></div>
        {c.projects.map((p, k) => (
          <div key={k} className="card">
            <div className="spread"><b>{p.kind || `Project ${k + 1}`}</b><span className={'tag ' + (p.band === 'verified' ? 'ok' : p.band === 'unverified' ? 'bad' : 'ac')}>{p.band?.replace('_', ' ')} {p.score}/100</span></div>
            <div className="muted" style={{ fontSize: 14, margin: '4px 0' }}>{p.languages.join(', ')}. {p.commits} commits by the candidate over {p.days} days.{p.defense != null ? ` Defended ${p.defense}/4.` : ' Not defended yet.'}</div>
            <div className="row">{p.checks.map(ch => <span key={ch.name} className={'tag ' + (ch.ok ? 'ok' : ch.ok === null ? '' : 'bad')}><Icon n={ch.ok ? 'tick' : 'x'} size={12} /> {ch.name}</span>)}</div>
          </div>))}</>}

      {c.interview && <><div className="sec"><h3>AI interview</h3></div>
        {c.proctor ? <div className="card"><h3>Interview integrity</h3><IntegrityGrid g={c.proctor} /></div>
          : <div className="note">This interview ran before proctoring, so it has no integrity record.</div>}
        {c.interview.map((x, i) => <div className="card" key={i} style={{ margin: '8px 0' }}>
          <div className="muted">Q. {x.question}</div><div style={{ margin: '6px 0' }}>{x.answer}</div>
          <div className="row"><span className="lvl">{x.score}</span><span className="tag">{x.move}</span></div></div>)}</>}

      {c.integrity?.answers > 0 && <div className="card"><div className="cap">Integrity signals</div>
        <div className="row" style={{ marginTop: 6 }}><span className="tag">{c.integrity.answers} answers</span><span className="tag">{c.integrity.fast_correct} very fast</span>
          <span className="tag">{c.integrity.pasted} pasted</span><span className="tag">{c.integrity.tab_switches} tab switches</span></div>
        <div className="note">{c.integrity.note}</div></div>}

      <div className="decide-bar">
        {STAGES.map(([s, k]) => <button key={s} className={'btn ' + (s === 'shortlisted' ? '' : 'ghost') + ' sm'} disabled={stage === s} onClick={() => setDecide(s)}>{t(k)}</button>)}
      </div>
      <Sheet open={!!decide} onClose={() => setDecide(null)} title="Decision">
        <div className="kicker">{decide?.replace('_', ' ')}</div>
        <h2 style={{ marginTop: 4 }}>Which skills drove this?</h2>
        <p className="muted">The learner gets these as specific feedback, and they go to the top of their learning plan.</p>
        <div>{c.skills.map(s => <button key={s.skill_id} className={'chip' + (reasons.includes(s.skill_id) ? ' on' : '')}
          onClick={() => setReasons(reasons.includes(s.skill_id) ? reasons.filter(x => x !== s.skill_id) : [...reasons, s.skill_id])}>{skillName(meta, s.skill_id)}</button>)}</div>
        <textarea style={{ minHeight: 60, marginTop: 10 }} value={note} onChange={e => setNote(e.target.value)} placeholder="Optional note to the learner" maxLength={300} />
        <div className="sheet-actions"><button className="btn" disabled={decide === 'not_now' && !reasons.length} onClick={send}>Send</button></div>
        {decide === 'not_now' && !reasons.length && <div className="note">pick at least one skill so the learner knows what to work on</div>}
      </Sheet>
    </div>
  )
}
