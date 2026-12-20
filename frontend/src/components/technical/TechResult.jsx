'use client'
// Technical round result: overall score, the explainable rubric (correctness, approach, explanation), tests, the
// follow-up answers and the integrity summary. Same view for the learner and the employer (who also sees the code,
// the run timeline and the snapshots in TechnicalTab).
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'
import IntegrityGrid from '@/components/Integrity'
import { ohm } from './Workspaces'

const short = (x, n = 70) => { const s = x === undefined ? '' : JSON.stringify(x); return s && s.length > n ? s.slice(0, n) + '...' : s }

export function Rubric({ r }) {
  const t = useT()
  if (!r?.rubric) return null
  const g = r.grade || {}
  const rows = [['correctness', r.rubric.correctness, g.correctness?.why], ['approach', r.rubric.approach, g.approach?.why],
    ['explanation', r.rubric.explanation, null]]
  return (
    <div className="tx-rubric">
      <div className="tx-overall"><b>{r.rubric.overall}</b><span>/ 100</span><small>{t('tx.r.overall')}</small></div>
      <div className="tx-bars">
        {rows.map(([k, v, why]) => (
          <div key={k} className="tx-barrow">
            <div className="tx-barhead"><span>{t('tx.r.' + k)} <small>{t('tx.r.w', { n: r.rubric.weights?.[k] ?? '' })}</small></span><b>{v}/4</b></div>
            <div className="tx-bar"><i style={{ width: (v / 4 * 100) + '%' }} /></div>
            {why?.length > 0 && <ul className="tx-why">{why.map((w, i) => <li key={i}>{t.p(w)}</li>)}</ul>}
          </div>
        ))}
      </div>
    </div>
  )
}

export function Tests({ g }) {
  const t = useT()
  if (!g?.tests?.length) return null
  return (
    <div className="tx-tests">
      {g.tests.map((x, i) => (
        <div key={i} className={'tx-test ' + (x.pass ? 'ok' : 'bad')}>
          <span className="tx-tk">{x.pass ? <Icon n="tick" size={13} /> : <Icon n="x" size={13} />} {t(x.kind === 'hidden' ? 'tx.hidden' : 'tx.sample')} {i + 1}</span>
          <code>{x.args ? short(x.args) : t('tx.bigInput', { n: x.size })}</code>
          {!x.pass && <span className="tx-got">{x.error ? t.p(x.error) : x.args ? t('tx.gotWant', { got: short(x.got, 40), want: short(x.expected, 40) }) : ''}</span>}
          {x.ms != null && <span className="tx-ms">{x.ms} ms</span>}
        </div>
      ))}
    </div>
  )
}

export function Answered({ r }) {
  const t = useT()
  if (r.kind === 'logic') return <div className="tx-sub"><p><b>{t('tx.logic.final')}:</b> {r.answer || '-'} {r.grade?.answer?.unit}</p>
    {r.steps && <pre className="tx-pre">{r.steps}</pre>}
    {r.grade?.steps_expected && <p className="tx-small">{t('tx.r.keySteps')}: {r.grade.steps_expected.map(s => `${t.p(s.label)} ${s.value}`).join(', ')}</p>}</div>
  if (r.kind === 'circuit') return <div className="tx-sub"><p><b>{t('tx.c.values')}:</b> {Object.entries(r.values || {}).map(([k, v]) => `${k} = ${k === 'A' ? v + ' A' : ohm(v)}`).join(', ') || '-'}</p>
    {r.steps && <pre className="tx-pre">{r.steps}</pre>}</div>
  return null
}

const Plain = ({ text }) => text

export function FollowUps({ r, Text = Plain }) {
  const t = useT()
  if (!r.followups?.length) return null
  return (
    <ol className="tx-fus">
      {r.followups.map((f, i) => (
        <li key={i}>
          <div className="tx-fq">{f.text}</div>
          <div className="tx-fa">{f.a ? <Text text={f.a} /> : <span className="tx-small">{t('tx.noAnswer')}</span>}</div>
          {f.score != null && <div className="tx-fm"><span className={'tx-sc' + (f.score >= 3 ? ' hi' : '')}>{f.score}/4</span>
            <span>{t.p(f.reason || '')}</span>{f.mode === 'voice' && <span className="tx-chip"><Icon n="mic" size={11} /> {t('tx.byVoice')}</span>}</div>}
        </li>
      ))}
    </ol>
  )
}

export function ScreenFlags({ g }) {
  const t = useT()
  if (!g) return null
  const items = [g.screen_not_monitor ? t('tx.i.notMonitor', { n: g.screen_not_monitor }) : null, g.screen_stopped ? t('tx.i.stopped', { n: g.screen_stopped }) : null,
    g.screen_unsupported ? t('tx.i.unsupported') : null, g.camera_lost ? t('tx.i.camLost', { n: g.camera_lost }) : null].filter(Boolean)
  return <div className="tx-flags">
    {items.map(x => <span key={x} className="tx-chip warn"><Icon n="screen" size={12} /> {x}</span>)}
    <span className="tx-chip"><Icon n="eye" size={12} /> {t('tx.i.snaps', { n: g.snapshots || 0 })}</span>
  </div>
}

export default function TechResult({ r, learner, Text = Plain }) {
  const t = useT()
  if (!r) return null
  return (
    <div className="tx-result">
      <Rubric r={r} />
      <section className="tx-card">
        <h3>{t(r.kind === 'code' ? 'tx.r.tests' : 'tx.r.work')}</h3>
        {r.kind === 'code' ? <><p className="tx-small">{t('tx.r.testsSub', { a: r.grade?.passed ?? 0, b: r.grade?.total ?? 0 })}</p><Tests g={r.grade} /></> : <Answered r={r} />}
      </section>
      <section className="tx-card">
        <h3>{t('tx.r.followups')}</h3>
        <FollowUps r={r} Text={Text} />
      </section>
      {r.integrity && <section className="tx-card">
        <h3>{t('tx.r.integrity')}</h3>
        <IntegrityGrid g={r.integrity} />
        <ScreenFlags g={r.integrity} />
        <p className="tx-small">{t(learner ? 'tx.r.integrityL' : 'tx.r.integrityR')}</p>
      </section>}
    </div>
  )
}
