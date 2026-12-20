'use client'
// Printable learner report: everything on /l/feedback on paper. /report/learner
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { Guard, useAuth } from '@/lib/auth'
import { useLang, useT } from '@/lib/i18n'
import { headline, tps } from '@/components/feedback/Feedback'
import { Actions, Bars, Cite, ReportFrame } from '@/components/report/Report'

const tk = (t, pre, v) => (v != null && t.has(pre + v) ? t(pre + v) : v)

function Body() {
  const { user } = useAuth()
  const { lang } = useLang()
  const t = useT()
  const [d, setD] = useState(null), [err, setErr] = useState('')
  useEffect(() => { api.coach(user.learner_id, { lang }).then(setD).catch(e => setErr(e.message)) }, [user.learner_id, lang])
  if (err) return <p className="bad-t">{err}</p>
  if (!d) return <div className="skel" style={{ height: 320 }} />
  const proofs = [...d.hackathons.map(p => ({ ...p, k: 'Hackathon' })), ...d.projects.map(p => ({ ...p, k: 'Project' })), ...d.certificates.map(p => ({ ...p, k: 'Certificate' }))]
  const P = xs => xs.map(x => tps(t, x)).join(' ')
  const flagged = d.interviews.filter(i => i.integrity && i.integrity !== 'clear')
  return (
    <ReportFrame kind={t('report.l.kind')} title={user.learner?.display_name || t('report.l.yours')}
      meta={t('report.l.meta', { role: d.role.title, met: d.met, req: d.required, date: t.date(d.at) })} big={`${d.ready_pct}%`} bigLabel={t('report.jobReady')}>
      <p className="rp-lead">{headline(t, d)}</p>

      <h2>{t('report.next3')}</h2>
      <Actions list={d.actions} />

      <h2>{t('report.skillsHead')}</h2>
      {d.challenges.length ? <Bars rows={d.challenges.map(c => ({ label: c.skill, value: c.level, max: c.need || 4, text: c.need != null ? t('report.lOf', { a: c.level, b: c.need }) : t('fb.lvlShort', { n: c.level }) }))} /> : <p>{t('report.noCh')}</p>}
      {d.challenges.filter(c => c.went_wrong.length).slice(0, 6).map(c => (
        <div key={c.skill_id} className="rp-item"><h3>{c.skill}</h3>
          {c.went_right.length > 0 && <p style={{ margin: 0 }}><span className="rp-ok">{t('report.right')}</span> {P(c.went_right)}</p>}
          <p style={{ margin: 0 }}><span className="rp-no">{t('report.fix')}</span> {P(c.went_wrong)} <b>{t('report.next')}</b> {tps(t, c.next)}</p><Cite cite={c.cite} /></div>))}

      <h2>{t('report.strengths')}</h2>
      {d.strengths.length ? d.strengths.map((s, i) => <div key={i} className="rp-item"><h3>{tps(t, s.title)}</h3>{s.detail && <p style={{ margin: 0 }}>{tps(t, s.detail)}</p>}{s.quote && <p className="a">&ldquo;{s.quote}&rdquo;</p>}<Cite cite={s.cite} /></div>)
        : <p>{t('report.noStr')}</p>}

      <h2>{t('report.patterns')}</h2>
      {d.patterns.length ? d.patterns.map(p => <div key={p.id} className="rp-item"><h3>{tps(t, p.text)}</h3>{p.tip && <p style={{ margin: 0 }}><b>{t('report.try')}</b> {tps(t, p.tip)}</p>}<Cite cite={p.cite} /></div>)
        : <p>{t('report.noPat')}</p>}

      <h2>{t('report.interviews')}</h2>
      {d.interviews.length ? <table><thead><tr><th>{t('report.th.date')}</th><th>{t('report.th.score')}</th><th>{t('report.th.answers')}</th><th>{t('report.th.weakest')}</th><th>{t('report.th.integrity')}</th></tr></thead>
        <tbody>{d.interviews.map(iv => <tr key={iv.id}><td>{iv.at ? t.date(iv.at) : iv.date}{iv.status !== 'done' ? ' ' + t('report.notFinished') : ''}</td><td>{iv.score ?? '-'}/4</td><td>{iv.answers}</td><td>{iv.weakest.text ? t.p(iv.weakest.text) : '-'}</td><td>{tk(t, 'fb.risk.', iv.integrity) || '-'}</td></tr>)}</tbody></table>
        : <p>{t('report.noIv')}</p>}

      <h2>{t('report.proofsHead')}</h2>
      {proofs.length ? proofs.map(p => (
        <div key={p.id} className="rp-item"><div className="top"><h3>{t('fb.kind.' + p.k)}: {p.name}</h3><b>{p.score ?? '-'}/100</b></div>
          <p style={{ margin: 0 }}>{[t.p(p.kind), tk(t, 'fb.band.', p.band), p.defense != null && t('fb.defended', { n: p.defense }), p.k === 'Certificate' && (p.confirmed_at_issuer ? t('report.confirmedIssuer') : t('report.notConfirmedIssuer'))].filter(Boolean).join(', ')}</p>
          {p.how_to_raise.length > 0 && <p style={{ margin: 0 }}><b>{t('report.toRaise')}</b> {P(p.how_to_raise.slice(0, 2))}</p>}</div>))
        : <p>{t('report.noneAdded')}</p>}

      <h2>{t('report.apps')}</h2>
      {d.applications.length ? <table><thead><tr><th>{t('report.th.job')}</th><th>{t('report.th.stage')}</th><th>{t('report.th.proof')}</th><th>{t('report.th.oneThing')}</th></tr></thead>
        <tbody>{d.applications.map(a => <tr key={a.id}><td>{a.job.title}{a.job.org ? `, ${a.job.org}` : ''}</td><td>{tk(t, 'c.stage.', a.stage)}</td><td>{a.proof_score ?? '-'}</td><td>{tps(t, a.one_thing)}{a.recruiter ? ` (${t('report.recruiter')}: ${tk(t, 'c.stage.', a.recruiter.decision)}${a.recruiter.note ? `, "${a.recruiter.note}"` : ''})` : ''}</td></tr>)}</tbody></table>
        : <p>{t('report.noApps')}</p>}

      <h2>{t('report.integrityHead')}</h2>
      <p>{flagged.length ? t('report.flagged', { n: flagged.length }) : t('report.noFlag')} {t('report.signalsInform')}</p>
    </ReportFrame>
  )
}

export default function LearnerReport() { return <Guard role="learner"><Body /></Guard> }
