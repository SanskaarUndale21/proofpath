'use client'
// Printable interview report: /report/interview?id=iv_... (the learner, or the recruiter whose application it belongs to).
import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { api } from '@/lib/api'
import { Guard } from '@/lib/auth'
import { useLang, useT } from '@/lib/i18n'
import { tps } from '@/components/feedback/Feedback'
import { Actions, Bars, Cite, ReportFrame } from '@/components/report/Report'
import { PrintIntegrity } from '@/components/integrity/Timeline'

const tk = (t, pre, v) => (v != null && t.has(pre + v) ? t(pre + v) : v)

function Body() {
  const id = useSearchParams().get('id'), { lang } = useLang(), t = useT()
  const [d, setD] = useState(null), [err, setErr] = useState('')
  useEffect(() => { if (id) api.interviewReport(id, lang).then(setD).catch(e => setErr(e.message)) }, [id, lang])
  if (!id) return <p className="muted">{t('report.noIvId')}</p>
  if (err) return <p className="bad-t">{err}</p>
  if (!d) return <div className="skel" style={{ height: 320 }} />
  const learner = d.viewer === 'learner'
  return (
    <ReportFrame kind={learner ? t('report.i.kind') : t('report.i.kindR')}
      title={d.job?.title ? `${d.job.title}${d.job.org ? `, ${d.job.org}` : ''}` : d.role}
      meta={<>{t('report.i.on', { who: learner ? t('report.i.yours') : t('report.i.cand', { who: d.who }), date: t.date(d.date) })} · {t('fb.answers', { n: d.answers.length })} · {d.status === 'done' ? t('report.finished') : t('report.notFinished2')}</>}
      big={d.overall} bigLabel={t('report.overall')}>
      {learner && d.headline && <p className="rp-lead">{d.headline}</p>}

      <h2>{t('report.byCat')}</h2>
      {d.categories.length ? <Bars rows={d.categories.map(c => ({ label: (t.lang !== 'en' && t.has('report.cat.' + c.cat)) ? t('report.cat.' + c.cat) : (c.label || tk(t, 'report.cat.', c.cat)), value: c.score, max: 4 }))} /> : <p>{t('report.noCat')}</p>}
      {d.criteria.length > 0 && <>
        <h3 style={{ marginTop: 12 }}>{t('report.rubricParts')}</h3>
        <Bars rows={d.criteria.map(c => ({ label: t.p(c.name), value: c.met, max: c.of, text: t('c.of', { a: c.met, b: c.of }) }))} />
      </>}
      <p className="rp-cite" style={{ marginTop: 6 }}>{tps(t, d.scoring_note)}</p>

      {d.application && <>
        <h2>{t('report.application')}</h2>
        <div className="rp-grid">
          <div className="rp-stat"><b>{d.application.proof_score}</b><small>{t('report.proofScore')}</small></div>
          <div className="rp-stat"><b>{d.application.trust?.score ?? '-'}</b><small>{t('report.trust')}</small></div>
          <div className="rp-stat"><b>{tk(t, 'c.stage.', d.application.stage)}</b><small>{t('report.stage')}</small></div>
        </div>
        {d.application.trust?.factors && <Bars rows={d.application.trust.factors.filter(f => f.points != null).map(f => ({ label: t.p(f.name), value: f.points, max: f.max }))} />}
        <ul>{d.application.why.map((w, i) => <li key={i}>{tps(t, w)}</li>)}</ul>
      </>}

      {learner && d.strengths?.length > 0 && <>
        <h2>{t('report.strengths')}</h2>
        {d.strengths.map((s, i) => <div key={i} className="rp-item"><h3>{tps(t, s.title)}</h3>{s.quote && <p className="a">&ldquo;{s.quote}&rdquo;</p>}<Cite cite={s.cite} /></div>)}
      </>}
      {learner && d.patterns?.length > 0 && <>
        <h2>{t('report.patterns')}</h2>
        <ul>{d.patterns.map(p => <li key={p.id}>{tps(t, p.text)} {p.tip && <i>{t('report.try')} {tps(t, p.tip)}</i>}</li>)}</ul>
      </>}
      {learner && <><h2>{t('report.next3')}</h2><Actions list={d.actions} /></>}

      <h2>{t('report.everyAnswer')}</h2>
      {d.answers.map(a => (
        <div key={a.n} className="rp-item">
          <div className="top"><h3>{t('report.answerN', { n: a.n })}{a.cat ? ` · ${tk(t, 'report.cat.', a.cat)}` : ''}{a.kind && a.kind !== 'main' ? ` · ${t('report.followUp')}` : ''}</h3><b>{a.score}/4</b></div>
          <div className="q">{a.question}</div>
          <p className="a">{a.answer || <i>{t('fb.noAnswer')}</i>}</p>
          {a.rubric.length > 0 && <div className="rp-crit">{a.rubric.map(r => <span key={r.name} className={r.ok ? 'rp-ok' : 'rp-no'}>{r.ok ? t('c.yes') : t('c.no')}: {t.p(r.name)}</span>)}</div>}
          {a.reason && <p className="rp-cite" style={{ margin: '4px 0 0' }}>{t('report.rubric', { r: a.reason })}</p>}
          {a.tip && <p style={{ margin: '4px 0 0' }}><b>{t('report.tip')}</b> {tps(t, a.tip)}</p>}
        </div>))}

      <h2>{t('report.integrityHead')}</h2>
      <p>{d.integrity ? <>{t('report.risk')} <b>{tk(t, 'report.risk.', d.integrity.risk)}</b> ({t('report.points', { n: d.integrity.points })}).{Object.keys(d.integrity.signals).length > 0 && ' ' + t('report.signals', { list: Object.entries(d.integrity.signals).map(([k, v]) => `${t.has('report.sig.' + k) ? t('report.sig.' + k) : k.replace(/_/g, ' ')} ${v}`).join(', ') })}</> : t('report.noProctor')} {tps(t, d.integrity_note)}</p>
      {learner && <><h2>{t('ig.myTitle')}</h2><p className="rp-cite">{t('ig.mySub')}</p><PrintIntegrity kind="interview" sid={id} title={false} /></>}
    </ReportFrame>
  )
}

export default function InterviewReport() {
  return <Guard><Suspense fallback={null}><Body /></Suspense></Guard>
}
