'use client'
// Resume tab (the default tab): the resume the candidate applied with, laid out as a document, each claimed skill marked
// proven / below claim / not tested; claims checked against proof; links found and what the checks said; certificates
// named without a link; the keyword ATS score in grey for contrast. Print and download.
import { useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { Icon, Sheet, useUI } from '@/components/ui'
import { dossier } from '@/lib/api_dossier'
import { Card, Redacted } from './parts'

const CLAIM = { proven: 'ok', below_claim: 'warn', unproven: 'dash' }
const BULLET = /^\s*([-*\u2022\u25CF\u25AA]|\d+[.)])\s+/

// One line of text with skill marks (marks carry offsets into the whole resume text).
function Line({ text, start, marks }) {
  const t = useT()
  const end = start + text.length, out = []
  let p = start
  marks.filter(m => m.start >= start && m.end <= end).forEach((m, k) => {
    if (m.start > p) out.push(<Redacted key={'t' + k} text={text.slice(p - start, m.start - start)} />)
    out.push(<mark key={'m' + k} className={'rx-mark ' + m.status} title={t('rd.r.markTip.' + m.status, { s: m.skill })}>{text.slice(m.start - start, m.end - start)}</mark>)
    p = m.end
  })
  out.push(<Redacted key="end" text={text.slice(p - start)} />)
  return out
}

export function ResumeDoc({ r, marks = r.marks }) {
  const secs = r.sections?.length ? r.sections : [{ title: null, lines: r.text.split('\n').map((l, i, all) => ({ text: l, start: all.slice(0, i).join('\n').length + (i ? 1 : 0) })).filter(x => x.text.trim()) }]
  return (
    <article className="pd-paper" aria-label="resume">
      {secs.map((s, i) => s.title == null ? (
        <div key={i}>{s.lines.map((l, k) => (
          <p key={k} className={k === 0 && i === 0 ? 'nm' : 'contact'}><Line text={l.text} start={l.start} marks={marks} /></p>))}</div>
      ) : (
        <section key={i}>
          <h4>{s.title}</h4>
          {s.lines.map((l, k) => {
            const b = l.text.match(BULLET)
            return <p key={k} className={b ? 'bul' : ''}><Line text={b ? l.text.slice(b[0].length) : l.text} start={l.start + (b ? b[0].length : 0)} marks={marks} /></p>
          })}
        </section>
      ))}
    </article>
  )
}

function Legend() {
  const t = useT()
  return <div className="pd-legend">
    <span><mark className="rx-mark proven">{t('rd.r.lg.proven')}</mark> {t('rd.r.lg.provenTxt')}</span>
    <span><mark className="rx-mark below_claim">{t('rd.r.lg.below')}</mark> {t('rd.r.lg.belowTxt')}</span>
    <span><mark className="rx-mark unproven">{t('rd.r.lg.untested')}</mark> {t('rd.r.lg.untestedTxt')}</span>
  </div>
}

function Claims({ r, onEvidence, jobSkills }) {
  const t = useT(), s = r.summary
  const w = n => `${s.total ? (100 * n) / s.total : 0}%`
  return (
    <Card title={t('rd.r.claims')} aside={t('rd.r.claimsSum', { a: s.proven, b: s.total })}>
      {s.total > 0 && <>
        <div className="pd-split" aria-hidden="true"><i className="p" style={{ width: w(s.proven) }} /><i className="b" style={{ width: w(s.below) }} /><i className="u" style={{ width: w(s.untested) }} /></div>
        <p className="pd-small" style={{ margin: '0 0 6px' }}>{t('rd.r.claimsSplit', { p: s.proven, b: s.below, u: s.untested })}</p>
      </>}
      {r.claims.length === 0 && <p className="pd-sub">{t('rd.r.noClaims')}</p>}
      {r.claims.map(c => (
        <div key={c.skill_id} className="pd-claim">
          <b>{c.skill}</b>
          <span className={'pd-tag ' + CLAIM[c.status]}>{t('rd.cl.' + c.status)}</span>
          <span className="lv" style={{ gridColumn: '1 / -1' }}>{t('rd.r.claimLv', { c: c.claimed_level, p: c.proven_level ?? t('rd.none') })}</span>
          {c.line && <div className="pd-q">"<Redacted text={c.line} />"</div>}
          <div className="ev">
            {c.evidence?.length > 0 ? c.evidence.slice(0, 2).map((e, i) => <span key={i} className="pd-tag">{t.p(e.source)} {t('rd.lvlShort', { n: e.level })}</span>)
              : <span className="pd-small">{t('rd.r.notTested')}</span>}
            {jobSkills.has(c.skill_id) && <button onClick={() => onEvidence(c.skill_id)}>{t('rd.r.seeEv')}</button>}
          </div>
        </div>))}
    </Card>
  )
}

function Links({ r, blind }) {
  const t = useT()
  const counts = r.links.reduce((m, l) => ({ ...m, [l.kind]: (m[l.kind] || 0) + 1 }), {})
  return (
    <Card title={t('rd.r.links')} aside={r.links.length ? t('rd.r.linksN', { n: r.links.length }) : null}>
      {r.links.length === 0 && <p className="pd-sub" style={{ margin: 0 }}>{t('rd.r.noLinks')}</p>}
      {blind && r.links.length > 0 && <p className="pd-sub">{Object.entries(counts).map(([k, n]) => t('rd.r.lk.' + k, { n })).join(', ')}. {t('rd.r.linksHidden')}</p>}
      {r.links.map((l, i) => (
        <div key={i} className="pd-link">
          <Icon n={l.kind === 'github' ? 'share' : l.kind === 'certificate' ? 'shield' : 'arrow'} size={16} />
          <span>{l.label ? <code>{l.label}</code> : <span className="rx-hidden">{t('rd.hid.link')}</span>}
            <span className="pd-small" style={{ display: 'block' }}>{t('rd.r.lkKind.' + l.kind)}</span></span>
          {l.checked ? <span className={'pd-tag ' + (l.band === 'verified' ? 'ok' : l.band === 'unverified' ? 'bad' : 'warn')}>{t('rd.band.' + (l.band || 'checked'))}{l.score != null ? ` ${l.score}/100` : ''}</span>
            : <span className="pd-tag dash">{t('rd.r.notChecked')}</span>}
        </div>))}
      {r.cert_mentions?.length > 0 && <>
        <div className="cap" style={{ marginTop: 12 }}>{t('rd.r.certMentions')}</div>
        <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 13.5 }}>{r.cert_mentions.map(c => <li key={c}><Redacted text={c} /></li>)}</ul>
        <p className="pd-small" style={{ margin: '4px 0 0' }}>{t('rd.r.certMentionsNote')}</p>
      </>}
    </Card>
  )
}

export function KeywordCard({ ats }) {
  const t = useT()
  return (
    <Card grey title={t('rd.kw.title')} aside={t('rd.kw.notUsed')}>
      <div className="pd-kw">
        <div className="big">{t.pct(ats.score)}</div>
        <div className="cap" style={{ marginTop: 8 }}>{t('rd.kw.matched', { n: ats.matched.length })}</div>
        <div className="rx-kw hit">{ats.matched.length ? ats.matched.map(k => <span key={k}>{k}</span>) : <span>{t('rd.none')}</span>}</div>
        <div className="cap">{t('rd.kw.missing', { n: ats.missing.length })}</div>
        <div className="rx-kw miss">{ats.missing.map(k => <span key={k}>{k}</span>)}</div>
        <div className="cap" style={{ marginTop: 6 }}>{t('rd.kw.why')}</div>
        <ul>
          {ats.said_not_proven?.length > 0 && <li>{t('rd.kw.saidNot', { list: t.list(ats.said_not_proven) })}</li>}
          {ats.proven_not_said?.length > 0 && <li>{t('rd.kw.provenNot', { list: t.list(ats.proven_not_said) })}</li>}
          {!ats.said_not_proven?.length && !ats.proven_not_said?.length && <li>{t('rd.kw.agree')}</li>}
        </ul>
        <p className="pd-small" style={{ marginBottom: 0 }}>{t('rd.kw.note')}</p>
      </div>
    </Card>
  )
}

export default function ResumeTab({ d, onEvidence, onCycle }) {
  const t = useT(), { toast } = useUI()
  const r = d.resume
  const [later, setLater] = useState(null)
  const jobSkills = new Set(d.proof.skills.map(s => s.skill_id))
  async function openLater(v) {
    try { setLater(await dossier.laterResume(d.app.id, v.id)) } catch (e) { toast(e.message) }
  }
  async function download() {
    try {
      const txt = await dossier.resumeTxt(d.app.id)
      const url = URL.createObjectURL(new Blob([txt], { type: 'text/plain' }))
      const a = document.createElement('a'); a.href = url; a.download = `resume-${d.blind ? d.app.alias : d.app.id}.txt`; a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e) { toast(e.message) }
  }
  if (!r.text) return <div className="pd-empty"><b>{t('rd.r.none')}</b>{t('rd.r.noneSub')}</div>
  return (
    <div className="pd-resume">
      <div style={{ minWidth: 0 }}>
        <div className="pd-paperbar">
          <div><b>{t('rd.r.applied')}</b>
            <span className="pd-small">{t('rd.r.uploaded', { d: t.date(r.snapshot_at) })}{r.redacted ? `. ${t('rd.r.redacted')}` : ''}</span></div>
          {r.cycles?.length > 1 && <select aria-label={t('rd.r.cycleAria')} value={r.cycle} onChange={e => onCycle(+e.target.value)}>
            {r.cycles.map(c => <option key={c.cycle} value={c.cycle}>{t('rd.r.cycleOpt', { n: c.cycle, d: t.date(c.at) })}</option>)}</select>}
        </div>
        {r.removed && <p className="pd-later">{t('rd.r.removed')}</p>}
        {r.later_versions?.length > 0 && <div className="pd-later">{t('rd.r.later', { n: r.later_versions.length })}
          {r.later_versions.map(v => <button key={v.id} className="btn ghost sm" onClick={() => openLater(v)}>{t('rd.r.viewLater', { d: t.date(v.at) })}</button>)}</div>}
        <Legend />
        <ResumeDoc r={r} />
        <div className="pd-actions no-print">
          <Link className="btn ghost sm" href={`/report/resume?app=${d.app.id}`}><Icon n="download" size={15} />{t('rd.r.print')}</Link>
          <button className="btn ghost sm" onClick={download}><Icon n="list" size={15} />{t('rd.r.download')}</button>
        </div>
        {r.redacted && <p className="pd-small"><Icon n="lock" size={12} /> {t('rd.r.blindNote')}</p>}
      </div>
      <div style={{ minWidth: 0 }}>
        <Claims r={r} onEvidence={onEvidence} jobSkills={jobSkills} />
        <Links r={r} blind={d.blind} />
        <KeywordCard ats={d.ats} />
      </div>
      <Sheet open={!!later} onClose={() => setLater(null)} title={t('rd.r.laterTitle')}>
        {later && <>
          <h2 style={{ marginTop: 0 }}>{t('rd.r.laterTitle')}</h2>
          <p className="pd-later">{t('rd.r.laterNote', { d: t.date(later.at) })}</p>
          <ResumeDoc r={{ ...later, marks: [] }} />
        </>}
      </Sheet>
    </div>
  )
}
