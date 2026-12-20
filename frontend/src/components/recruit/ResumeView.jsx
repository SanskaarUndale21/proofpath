'use client'
// The candidate's latest resume as a recruiter sees it: formatted text with each claimed skill marked proven, below
// claim or unproven, the claims list with the evidence behind each, and a print / save as PDF button.
// Identity (name, email, phone, college, links) arrives already redacted from the API while the screen is blind.
import { Empty, Icon } from '@/components/ui'

export const CLAIM = { proven: ['ok', 'Proven'], below_claim: ['bad', 'Below claim'], unproven: ['', 'Unproven'] }
const fmt = at => at ? new Date(at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : ''

export function Hidden({ text }) {   // shows redaction markers as solid ink blocks
  const parts = String(text || '').split(/(\[(?:email|phone|link|name|college) hidden\]|\[hidden\])/g)
  return parts.map((p, i) => /^\[.*hidden\]$/.test(p) ? <span key={i} className="rx-hidden">{p.slice(1, -1)}</span> : p)
}

// A line reads as a section heading when it is short and all caps, or short and ends with a colon.
const isHead = l => { const t = l.trim(); return t.length > 1 && t.length < 40 && ((t === t.toUpperCase() && /[A-Z]/.test(t)) || /^[A-Z][\w &/]{1,30}:$/.test(t)) }

function Body({ r }) {
  const lines = []; let at = 0
  r.text.split('\n').forEach(l => { lines.push({ s: at, e: at + l.length, l }); at += l.length + 1 })
  return <div className="rx-resume rs-doc">{lines.map((ln, i) => {
    if (!ln.l.trim()) return <div key={i} className="rs-gap" />
    const out = []; let p = ln.s
    r.marks.filter(m => m.start >= ln.s && m.end <= ln.e).forEach((m, k) => {
      if (m.start > p) out.push(<Hidden key={'t' + k} text={r.text.slice(p, m.start)} />)
      out.push(<mark key={'m' + k} className={'rx-mark ' + m.status} title={`${m.skill}: ${CLAIM[m.status]?.[1]}`}>{r.text.slice(m.start, m.end)}</mark>)
      p = m.end
    })
    out.push(<Hidden key="end" text={r.text.slice(p, ln.e)} />)
    return isHead(ln.l) ? <h4 key={i} className="rs-h">{out}</h4> : <div key={i} className={i === 0 ? 'rs-name' : 'rs-line'}>{out}</div>
  })}</div>
}

export default function ResumeView({ r, evidenceHref }) {
  if (!r || !r.text) return <Empty title="No resume on file" body="This candidate has not uploaded a resume yet." />
  return <div className="rs-wrap">
    <div className="spread rs-top">
      <span className="muted" style={{ fontSize: 13 }}>Uploaded {fmt(r.at)}{r.redacted ? ', identity hidden while blind' : ''}.</span>
      <button className="btn ghost sm no-print" onClick={() => { document.body.classList.add('print-resume'); window.print(); setTimeout(() => document.body.classList.remove('print-resume'), 500) }}>
        <Icon n="download" size={16} />Print or save PDF</button>
    </div>
    <div className="rx-legend"><span><mark className="rx-mark proven">proven</mark> claim backed by proof</span><span><mark className="rx-mark below_claim">below</mark> proven lower than claimed</span><span><mark className="rx-mark unproven">unproven</mark> not tested yet</span></div>
    <Body r={r} />
    {r.redacted && <p className="note"><Icon n="lock" size={13} /> Name, email, phone, college and links are hidden until you shortlist.</p>}
    {r.claims.length > 0 && <>
      <div className="kicker" style={{ marginTop: 14 }}>Claims on the resume, checked against proof</div>
      <div className="card" style={{ padding: '4px 16px', marginTop: 6 }}>{r.claims.map(c => (
        <div key={c.skill_id} className="claim" style={{ flexWrap: 'wrap' }}>
          <span style={{ flex: '1 1 180px' }}><b>{c.skill}</b>{c.line && <div className="muted" style={{ fontSize: 13 }}>"<Hidden text={c.line} />"</div>}</span>
          <span className="muted" style={{ fontSize: 13 }}>claims level {c.claimed_level}, proven {c.proven_level ?? 'none'}</span>
          <span className={'tag ' + CLAIM[c.status][0]}>{CLAIM[c.status][1]}</span>
          {c.evidence?.length > 0 && <div className="rs-ev">{c.evidence.map((e, i) => <div key={i}><span className="tag ac">{e.source}</span> level {e.level}: <Hidden text={e.detail} /></div>)}
            {evidenceHref && <a className="no-print" href={evidenceHref(c)}>See the evidence</a>}</div>}
          {!c.evidence?.length && c.status !== 'proven' && <div className="rs-ev muted">No challenge, project or interview has tested this yet.</div>}
        </div>))}</div>
    </>}
  </div>
}
