'use client'
// The original HireUp notes for one skill (backend/content/lessons): what it is, why employers need it, key concepts,
// a worked example, common mistakes, a 10 minute practice, how HireUp tests it, levels, next skill and sources.
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import './learn.css'

export default function LessonBody({ l, track }) {
  const t = useT()
  const q = track ? `&track=${track}` : ''
  return (
    <>
      {l.lang !== t.lang && <p className="lr-lang">{t('lrn.onlyEn')}</p>}
      {l.machine_drafted && <p className="lr-lang">{t('lrn.drafted')}</p>}

      <h3>{t('lrn.what')}</h3>
      <p>{l.what}</p>
      <h3>{t('lrn.whyNeed')}</h3>
      <p>{l.why}</p>

      {l.concepts?.length > 0 && <><h3>{t('lrn.concepts')}</h3>
        <ul className="lr-concepts">{l.concepts.map((c, i) => <li key={i}><b>{c.name}</b>{c.text}</li>)}</ul></>}

      {l.example && <><h3>{t('lrn.example')}</h3>
        <div className="lr-ex">
          <b>{l.example.title}</b>
          {l.example.steps?.length > 0 && <ol>{l.example.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>}
          {l.example.code && <pre>{l.example.code}</pre>}
        </div></>}

      {l.mistakes?.length > 0 && <><h3>{t('lrn.mistakes')}</h3>
        <ul className="lr-mist">{l.mistakes.map((m, i) => <li key={i}>{m}</li>)}</ul></>}

      {l.practice && <><h3>{t('lrn.practice', { n: l.practice.minutes || 10 })}</h3>
        <div className="lr-prac">
          <p style={{ marginTop: 0 }}><b>{l.practice.task}</b></p>
          {l.practice.steps?.length > 0 && <ol>{l.practice.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>}
          {l.practice.check && <details className="qa"><summary>{t('lrn.selfCheck')}</summary><div className="ans">{l.practice.check}</div></details>}
        </div></>}

      {l.tested && <><h3>{t('lrn.tested')}</h3><p>{l.tested}</p></>}

      {l.levels && Object.keys(l.levels).length > 0 && <><h3>{t('lrn.levels')}</h3>
        <div className="lr-levels">{['beginner', 'working', 'strong'].filter(k => l.levels[k]).map(k =>
          <div key={k}><b>{t('lrn.lv.' + k)}</b>{l.levels[k]}</div>)}</div></>}

      {l.next?.length > 0 && <><h3>{t('lrn.next')}</h3>
        <div className="lr-next noprint">{l.next.map(n =>
          <Link key={n.skill_id} className="btn ghost sm" href={`/l/read?skill=${n.skill_id}${q}`}>{t.p(n.skill)}</Link>)}</div>
        </>}

      {l.sources?.length > 0 && <p className="lr-src">{t('lrn.sources')}{' '}
        {l.sources.map((s, i) => <span key={i}>{i > 0 && ', '}<a href={s.url} target="_blank" rel="noreferrer">{s.title}</a></span>)}
        {l.updated && <>. {t('lrn.updated', { d: t.date(l.updated) })}</>}</p>}
    </>
  )
}
