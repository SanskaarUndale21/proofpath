'use client'
// One applicant, the full dossier: trust, resume vs proof, keyword ATS contrast, skill evidence, projects,
// certificates, interview transcript and timeline. Blind (code only, identity redacted) until shortlisted.
import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { api } from '@/lib/api'
import { Empty, Icon, LevelDots, SkelCard, useUI } from '@/components/ui'
import { REC, Steps } from '@/components/Screening'
import Trust, { BANDS, Meter, STAGE_NAMES } from '@/components/recruit/Trust'
import Growth from '@/components/recruit/Growth'
import '@/components/recruit/recruit.css'

const ACTIONS = [['shortlisted', 'Shortlist'], ['interview', 'Invite to AI interview'], ['offer', 'Offer'], ['hired', 'Hired'], ['not_now', 'Not now']]
const CLAIM = { proven: ['ok', 'Proven'], below_claim: ['bad', 'Below claim'], unproven: ['', 'Unproven'] }
const SK = { met: ['ok', 'Proven'], below: ['bad', 'Below need'], unproven: ['', 'Not proven'] }
const fmt = at => at ? new Date(at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''
const MOVES = { next: 'Moved to the next task', harder: 'Made it harder', easier: 'Made it easier' }
const moveLabel = m => MOVES[m] || (m?.startsWith('probe:') ? `Asked a follow-up on ${m.split(':')[1].replace(/_/g, ' ')}` : m)

function Hidden({ text }) {   // shows redaction markers as solid ink blocks
  const parts = String(text || '').split(/(\[(?:email|phone|link|name) hidden\]|\[hidden\])/g)
  return parts.map((p, i) => /^\[.*hidden\]$/.test(p) ? <span key={i} className="rx-hidden">{p.slice(1, -1)}</span> : p)
}

function Resume({ r }) {
  if (!r.text) return <Empty title="No resume text" body="The candidate applied without resume text." />
  const out = []; let at = 0
  r.marks.forEach((m, i) => {
    if (m.start > at) out.push(<Hidden key={'t' + i} text={r.text.slice(at, m.start)} />)
    out.push(<mark key={'m' + i} className={'rx-mark ' + m.status} title={`${m.skill}: ${CLAIM[m.status]?.[1]}`}>{r.text.slice(m.start, m.end)}</mark>)
    at = m.end
  })
  out.push(<Hidden key="end" text={r.text.slice(at)} />)
  return <>
    <div className="rx-legend"><span><mark className="rx-mark proven">proven</mark> claim backed by proof</span><span><mark className="rx-mark below_claim">below</mark> proven lower than claimed</span><span><mark className="rx-mark unproven">unproven</mark> not tested yet</span></div>
    <div className="rx-resume">{out}</div>
    {r.redacted && <p className="note"><Icon n="lock" size={13} /> Names, emails, phone numbers and links are hidden until you shortlist.</p>}
  </>
}

function Checks({ groups }) {
  return groups.map(g => (
    <div key={g.by} className="rx-group">
      <h4><Icon n={g.by === 'GitHub' ? 'share' : g.by === 'AI reading' ? 'eye' : g.by === 'Duplicate scan' ? 'cols' : g.by === 'Issuer site' ? 'shield' : 'check'} size={14} />Checked by {g.by}</h4>
      {g.checks.map(c => <div key={c.name} className={'rx-check ' + (c.ok ? 'ok' : c.ok === false ? 'bad' : '')}>
        <span className="ic"><Icon n={c.ok ? 'tick' : c.ok === false ? 'x' : 'help'} size={13} /></span>
        <div><b style={{ fontWeight: 650 }}>{c.name}</b>{c.detail && <div className="muted"><Hidden text={c.detail} /></div>}</div>
      </div>)}
    </div>))
}

function Numbers({ n }) {
  if (!n) return null
  const cells = [
    [n.lines_mine != null ? `${n.lines_mine}` : 'pending', n.lines_all != null ? `of ${n.lines_all} lines added by the candidate` : 'lines (GitHub still computing)', n.lines_all && n.lines_mine / n.lines_all < .5],
    [n.commits ?? 0, n.commits_total ? `of ${n.commits_total} commits (${n.commit_share}%)` : 'commits by the candidate', n.commit_share != null && n.commit_share < 60],
    [n.days ?? 0, 'different days with commits', (n.days ?? 0) < 3],
    [n.uploads, 'commits uploaded through the browser', n.uploads > 0],
  ]
  return <div className="rx-nums">{cells.map(([v, l, warn]) => <div key={l} className={warn ? 'warn' : ''}><b>{v}</b><small>{l}</small></div>)}
    {n.languages?.length > 0 && <div><b style={{ fontSize: 15 }}>{n.languages.join(', ')}</b><small>languages</small></div>}</div>
}

function Section({ id, title, aside, children }) {
  return <section id={id} className="rx-sec"><h2>{title}{aside && <span className="muted">{aside}</span>}</h2>{children}</section>
}

function Applicant() {
  const id = useSearchParams().get('id')
  const { toast } = useUI()
  const [d, setD] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState('')
  const load = () => api.application(id).then(setD).catch(e => setErr(e.message))
  useEffect(() => { if (id) load() }, [id])
  async function move(s) {
    setBusy(s)
    try {
      await api.appStage(id, s)
      toast(s === 'interview' ? 'Invite sent. It shows in the candidate\'s feed.' : s === 'shortlisted' && !d.revealed ? 'Shortlisted. Name revealed.' : 'Moved to ' + STAGE_NAMES[s].toLowerCase())
      await load()
    } catch (e) { toast(e.message) }
    setBusy('')
  }
  if (!id) return <Empty title="No applicant picked" body="Open an applicant from a job." />
  if (!d) return err ? <Empty title="Could not load" body={err} /> : <><SkelCard /><SkelCard /><SkelCard /></>
  const r = d.report, rec = REC[r.recommendation] || REC.not_yet, iv = d.interview
  const met = d.skills.filter(s => s.status === 'met').length
  return (
    <div className="rx-wide" style={{ paddingBottom: 40 }}>
      <Link href={`/r/job?id=${d.job.id}`} className="rx-back"><Icon n="back" size={16} /> {d.job.title}</Link>

      <div className="rx-hero" style={{ marginTop: 8 }}>
        <div>
          <h1>{d.revealed ? d.name : d.code}
            <span className={'rx-lock' + (d.revealed ? ' open' : '')}><Icon n={d.revealed ? 'user' : 'lock'} size={13} />{d.revealed ? `revealed at shortlist, ${d.code}` : 'revealed at shortlist'}</span></h1>
          <div className="row" style={{ gap: 6 }}>
            <span className={'tag ' + rec[0]}>{rec[1]}</span>
            <span className="tag">{STAGE_NAMES[d.stage]}</span>
            <span className="muted" style={{ fontSize: 14 }}>Rank {d.rank.proof} of {d.rank.of} by proof, {d.rank.keyword} by keywords. Applied {fmt(d.created_at)}.</span>
            <Link className="btn ghost sm" href={`/report/application?id=${d.id}`}><Icon n="download" size={16} />Download PDF report</Link>
          </div>
          <ul className="why" style={{ marginTop: 10 }}>{r.why.map((w, i) => <li key={i}>{w}</li>)}</ul>
        </div>
        <div className="rx-scores">
          <div className="rx-score hot"><div className="big2">{r.proof_score}</div><small>proof score /100</small><Meter value={r.proof_score} /></div>
          <div className="rx-score"><div className="big2">{d.trust?.score ?? '?'}</div><small>trust /100</small>{d.trust?.score != null && <Meter value={d.trust.score} />}</div>
          <div className="rx-score"><div className="big2" style={{ color: 'var(--mut)' }}>{d.ats.score}%</div><small>keyword match, not used</small></div>
        </div>
      </div>

      {d.viewer === 'recruiter' && <div className="rx-stages">
        {ACTIONS.map(([k, l]) => <button key={k} disabled={!!busy || d.stage === k} className={'btn sm ' + (d.stage === k ? 'cur' : k === 'shortlisted' && d.stage === 'applied' ? '' : 'ghost')} onClick={() => move(k)}>
          {k === 'interview' && <Icon n="mic" size={15} />}{busy === k ? 'Saving' : l}</button>)}
      </div>}
      {d.viewer === 'recruiter' && <p className="note" style={{ margin: '4px 0 0' }}>Every move is sent to the candidate with what to improve. Nothing is rejected automatically: you decide.</p>}

      <nav className="rx-nav" aria-label="Sections">
        {[['trust', 'Trust'], ['resume', 'Resume'], ['ats', 'Keywords vs proof'], ['skills', 'Skills'], ['projects', 'Projects'], ['certs', 'Certificates'], ['interview', 'Interview'], ['growth', 'Growth'], ['timeline', 'Timeline']]
          .map(([k, l]) => <a key={k} href={'#' + k}>{l}</a>)}
      </nav>

      <Section id="trust" title="Trust" aside="Is the evidence itself honest?">
        <div className="rx-cols">
          <Trust t={d.trust} hot />
          <div>
            <div className="card" style={{ marginTop: 0 }}><div className="kicker">Verification steps</div><Steps steps={r.steps} /></div>
            {d.challenge_integrity?.answers > 0 && <div className="card"><div className="kicker">Challenge integrity</div>
              <div className="row" style={{ marginTop: 4 }}><span className="tag">{d.challenge_integrity.answers} answers</span><span className="tag">{d.challenge_integrity.pasted} pasted</span>
                <span className="tag">{d.challenge_integrity.tab_switches} tab switches</span><span className="tag">{d.challenge_integrity.fast_correct} very fast</span></div>
              <p className="note">{d.challenge_integrity.note}</p></div>}
          </div>
        </div>
      </Section>

      <Section id="resume" title="Resume" aside={`${d.resume.claims.filter(c => c.status === 'proven').length} of ${d.resume.claims.length} claims proven`}>
        <Resume r={d.resume} />
        {d.resume.claims.length > 0 && <div className="card" style={{ padding: '4px 16px' }}>{d.resume.claims.map(c => (
          <div key={c.skill_id} className="claim">
            <span style={{ flex: '1 1 160px' }}><b>{c.skill}</b><div className="muted" style={{ fontSize: 13 }}>"<Hidden text={c.line} />"</div></span>
            <span className="muted" style={{ fontSize: 13 }}>claims level {c.claimed_level}, proven {c.proven_level ?? 'none'}</span>
            <span className={'tag ' + CLAIM[c.status][0]}>{CLAIM[c.status][1]}</span>
          </div>))}</div>}
      </Section>

      <Section id="ats" title="Keywords vs proof" aside="Keyword match, not used for ranking">
        <div className="rx-cols">
          <div className="card" style={{ marginTop: 0 }}>
            <div className="spread"><b>Keyword ATS score</b><span className="big2" style={{ fontSize: 26, color: 'var(--mut)' }}>{d.ats.score}%</span></div>
            <div className="rx-lbl" style={{ display: 'block', margin: '10px 0 4px' }}>Matched ({d.ats.matched.length})</div>
            <div className="rx-kw hit">{d.ats.matched.length ? d.ats.matched.map(k => <span key={k}>{k}</span>) : <span className="muted">none</span>}</div>
            <div className="rx-lbl" style={{ display: 'block', margin: '10px 0 4px' }}>Missing ({d.ats.missing.length})</div>
            <div className="rx-kw miss">{d.ats.missing.map(k => <span key={k}>{k}</span>)}</div>
          </div>
          <div className="card" style={{ marginTop: 0 }}>
            <div className="kicker">Why proof differs</div>
            <ul className="why">{d.ats.notes.map(n => <li key={n}>{n}</li>)}</ul>
            <p className="note">A keyword ATS counts words copied from the job post. ProofPath ranks on skills shown in challenges, the interview and defended projects.</p>
          </div>
        </div>
      </Section>

      <Section id="skills" title="Skills" aside={`${met} of ${d.skills.length} proven at the job's level. Tap a skill for the evidence.`}>
        {d.skills.map(s => (
          <details key={s.skill_id} className="rx-skill">
            <summary>
              <span><b>{s.name}</b><div className="muted" style={{ fontSize: 13 }}>needs level {s.min_level}, proven {s.proven_level ?? 'none'}{s.claimed_level ? `, resume claims ${s.claimed_level}` : ''}{s.confidence ? `, ${s.confidence} confidence` : ''}</div></span>
              <LevelDots level={s.proven_level || 0} need={s.min_level} />
              <span className={'tag ' + SK[s.status][0]}>{SK[s.status][1]}</span>
            </summary>
            {s.why.length === 0 && <div className="ev muted">No evidence yet. {s.fix}.</div>}
            {s.why.map((e, i) => <div key={i} className="ev">
              <span className="rx-src">{e.source}</span><span className="rx-lv">level {e.level}</span> <span className="muted" style={{ fontSize: 12 }}>{fmt(e.at)}</span>
              <div style={{ marginTop: 4 }}><Hidden text={e.detail} /></div>
              {e.quotes.map(q => <div key={q} className="quote">"<Hidden text={q} />"</div>)}
            </div>)}
          </details>))}
      </Section>

      <Section id="projects" title="Projects" aside={d.blind ? 'Repository names and links hidden while blind' : null}>
        {d.projects.length === 0 && <Empty title="No projects" body="The candidate has not added a project link yet. They were asked to." />}
        {d.projects.map((p, k) => {
          const b = BANDS[p.band] || ['', p.band]
          return <div key={p.id} className="card">
            <div className="spread"><div><b>{p.name || `Project ${k + 1}`}</b><div className="muted" style={{ fontSize: 13 }}>{p.kind}{p.relevant ? ', uses skills this job needs' : ''}</div></div>
              <span className={'rx-band ' + b[0]}>{b[1]} {p.score}/100</span></div>
            {p.url && <a href={p.url} target="_blank" rel="noreferrer" className="muted" style={{ fontSize: 13 }}>{p.url}</a>}
            {p.description && <p className="muted" style={{ margin: '6px 0 0' }}>{p.description}</p>}
            <Numbers n={p.numbers} />
            <Checks groups={p.groups} />
            <div className="rx-group"><h4><Icon n="mic" size={14} />Defense: the candidate explains their own code</h4>
              {!p.defense ? <p className="muted" style={{ margin: 0, fontSize: 14 }}>Not defended yet.</p> : <>
                <p style={{ margin: '2px 0 6px' }}><b>{p.defense.score}/4</b> <span className="muted">average over {p.defense.questions.length} question(s), {fmt(p.defense.at)}</span></p>
                {p.defense.questions.map((q, i) => <div key={i} className="rx-turn">
                  <div className="q">Q{i + 1}. <Hidden text={q.q} />{q.file && <span className="muted"> ({q.file})</span>}</div>
                  <div className="a">{q.answer ? <Hidden text={q.answer} /> : <span className="muted">No answer</span>}</div>
                  <div className="meta"><span className={'rx-sc' + (q.grade >= 3 ? ' hi' : '')}>{q.grade ?? '?'}</span><span className="muted">{q.reason}</span></div>
                </div>)}</>}
            </div>
          </div>
        })}
      </Section>

      <Section id="certs" title="Certificates">
        {d.certificates.length === 0 && <Empty title="No certificates" body="Optional. Certificates count for 10 of 100 proof points." />}
        {d.certificates.map((c, k) => {
          const b = BANDS[c.band] || ['', c.band]
          return <div key={c.id} className="card">
            <div className="spread"><div><b>{c.title || `${c.kind} ${k + 1}`}</b><div className="muted" style={{ fontSize: 13 }}>{c.kind}{c.issuer ? `, ${c.issuer}` : ''}</div></div>
              <span className={'rx-band ' + b[0]}>{b[1]} {c.score}/100</span></div>
            <Checks groups={c.groups} />
          </div>
        })}
      </Section>

      <Section id="interview" title="AI interview" aside={iv.done ? (iv.for_this_job ? 'Taken for this job' : 'Taken for practice, not for this job') : null}>
        {!iv.done ? <Empty title="Not taken yet" body="Use Invite to AI interview above. The invite appears in the candidate's feed." /> : <>
          <div className="rx-cols">
            <div className="card" style={{ marginTop: 0 }}>
              <div className="spread"><b>Interview score</b><span className="big2" style={{ fontSize: 30 }}>{iv.score}<span className="muted" style={{ fontSize: 15 }}>/100</span></span></div>
              <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>Average rubric {iv.avg?.toFixed?.(1) ?? iv.avg}/4 over {iv.turns?.length || 0} turns.{iv.job_title ? ` Questions built from ${iv.job_title}.` : ''}</p>
            </div>
            <div className="card" style={{ marginTop: 0 }}>
              <div className="spread"><b>Integrity</b><span className={'rx-risk ' + (iv.risk || 'clear')} style={{ fontSize: 16 }}>{iv.risk || 'not recorded'}</span></div>
              {iv.integrity?.flags?.length ? <div className="row" style={{ marginTop: 6 }}>{iv.integrity.flags.map(f => <span key={f.name} className="tag bad">{f.name}: {f.value}</span>)}</div>
                : <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>{iv.integrity?.recorded === false ? 'This interview ran before proctoring.' : 'No flags raised.'}</p>}
              <p className="note">Signals are for a person to review. They never fail anyone on their own.</p>
            </div>
          </div>
          {(iv.turns || []).map((t, i) => <div key={i} className="rx-turn">
            <div className="q">Turn {i + 1}{t.kind && t.kind !== 'main' ? `, ${t.kind}` : ''}. {t.q}</div>
            <div className="a"><Hidden text={t.a} /></div>
            <div className="meta">
              <span className={'rx-sc' + (t.score >= 3 ? ' hi' : '')} title="Rubric score 0 to 4">{t.score}</span>
              <span className="rx-move">{moveLabel(t.move)}</span>
              <span className="muted">because {t.why}</span>
            </div>
            {t.reason && <p className="muted" style={{ margin: '6px 0 0', fontSize: 14 }}>Rubric: {t.reason}</p>}
            {Object.keys(t.criteria || {}).length > 0 && <div className="rx-crit">{Object.entries(t.criteria).map(([k, v]) => <span key={k}>{k.replace(/_/g, ' ')}: {String(v)}</span>)}</div>}
          </div>)}
        </>}
      </Section>

      <Section id="growth" title="Growth over time" aside="From the signed credential chain">
        {d.growth ? <Growth g={d.growth} title="Proven level over time" /> : <Empty title="No history yet" body="Growth shows once the candidate has a signed credential." />}
      </Section>

      <Section id="timeline" title="Timeline">
        <ul className="rx-tl">{d.timeline.map((x, i) => <li key={i}><time>{fmt(x.at) || 'recorded'}</time><b>{x.what}</b>{x.detail && <div className="muted" style={{ fontSize: 14 }}>{x.detail}</div>}</li>)}</ul>
      </Section>
    </div>
  )
}
export default function Page() { return <Suspense><Applicant /></Suspense> }
