'use client'
// Blind candidate detail: evidence behind every level, interview transcript, integrity, verify, decide.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { api, getMeta, skillName, roleTitle } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { Lvl, Spark } from '@/components/Viz'

export default function Candidate() {
  const t = useT()
  const id = useSearchParams().get('id')
  const [c, setC] = useState(null), [meta, setMeta] = useState(null), [v, setV] = useState(null)
  const [reasons, setReasons] = useState([]), [note, setNote] = useState(''), [sent, setSent] = useState('')
  useEffect(() => { if (id) { api.candidate(id).then(setC); getMeta().then(setMeta) } }, [id])
  async function verify() { const cred = await api.credential(c.credential_id); setV(await api.verify(cred)) }
  async function decide(decision) {
    await api.decide({ learner_id: id, decision, reasons, note })
    if (decision === 'shortlisted') await api.shortlistAdd(id)
    setSent(decision)
  }
  if (!c) return <p className="muted">{t('loading')}</p>
  const totals = c.history.map(h => Object.values(h.levels).reduce((a, b) => a + b, 0))
  return (
    <>
      <Link href="/r" className="muted">← {t('candidates')}</Link>
      <div className="spread"><h1>Candidate {id}</h1><Spark points={totals} /></div>
      <div className="row">{c.languages.map(l => <span key={l} className="tag">{l}</span>)}<span className="tag ac">wants: {roleTitle(meta, c.target_role)}</span></div>

      <div className="grid2" style={{ marginTop: 10 }}>
        <div className="card">
          <div className="kicker">Credential</div>
          {c.credential_id ? <>
            <button className="btn sm" onClick={verify}>Verify signature now</button>
            {v && <div style={{ marginTop: 8 }}>{v.checks.map(x => <div key={x.name} className={'check ' + (x.ok ? 'ok' : 'bad')}>
              <span className="dot">{x.ok ? '✓' : '✗'}</span><div><b>{x.name}</b><div className="muted">{x.detail}</div></div></div>)}</div>}
          </> : <p className="muted">No credential issued yet.</p>}
        </div>
        <div className="card">
          <div className="kicker">Integrity signals</div>
          {c.integrity?.answers ? <>
            <div className="row"><span className="tag">{c.integrity.answers} answers</span><span className="tag">{c.integrity.fast_correct} very fast</span>
              <span className="tag">{c.integrity.pasted} pasted</span><span className="tag">{c.integrity.tab_switches} tab switches</span></div>
            <div className="note">{c.integrity.note}</div></> : <p className="muted">From earlier attempts only.</p>}
        </div>
      </div>

      <h2>Proven skills</h2>
      {c.skills.map(s => (
        <details key={s.skill_id} className="card">
          <summary className="spread" style={{ cursor: 'pointer', listStyle: 'none' }}><span>{s.skill} <span className="muted">· conf {s.confidence}</span></span><Lvl v={s.level} /></summary>
          {s.why.map((e, i) => <div key={i} style={{ borderTop: '1px solid var(--line)', padding: '8px 0' }}>
            <span className="tag ac">{e.source}</span> {e.detail}{e.quotes.map(q => <div key={q} className="quote">"{q}"</div>)}</div>)}
        </details>
      ))}

      {c.interview && <>
        <h2>AI interview transcript</h2>
        {c.interview.map((x, i) => <div className="card" key={i}>
          <div className="muted">Q. {x.question}</div><div style={{ margin: '6px 0' }}>{x.answer}</div>
          <div className="row"><Lvl v={x.score} /><span className="tag">{x.move}</span></div></div>)}
      </>}

      <h2>Your decision</h2>
      <div className="card hot">
        {sent ? <p className="ok-t">Sent. The learner sees your decision and the skills you picked, not your name.</p> : <>
          <p className="muted">Pick the skills that drove the decision. The learner gets these as feedback, so it's specific and fair.</p>
          <div>{c.skills.map(s => <button key={s.skill_id} className={'chip' + (reasons.includes(s.skill_id) ? ' on' : '')}
            onClick={() => setReasons(reasons.includes(s.skill_id) ? reasons.filter(x => x !== s.skill_id) : [...reasons, s.skill_id])}>{skillName(meta, s.skill_id)}</button>)}</div>
          <textarea style={{ minHeight: 60 }} value={note} onChange={e => setNote(e.target.value)} placeholder="Optional note to the learner" maxLength={300} />
          <div className="row">
            <button className="btn" onClick={() => decide('shortlisted')}>{t('shortlist')}</button>
            <button className="btn ghost" onClick={() => decide('interview')}>{t('invite')}</button>
            <button className="btn ghost" onClick={() => decide('not_now')}>{t('notNow')}</button>
          </div></>}
      </div>
    </>
  )
}
