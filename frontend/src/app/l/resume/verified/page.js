'use client'
// "Your resume, verified": each claim with its outcome (confirmed / below your claim / partly / not tested), the proof
// behind it, overall progress, what a job's employer checks (?job= or ?app=), and the next steps: one adaptive check
// over the open claims, the AI interview for what a quiz cannot show, the technical round when the job needs it.
// ?sid= after a claims check: what that check decided.
import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useAuth } from '@/lib/auth'
import { useT } from '@/lib/i18n'
import { rv } from '@/lib/api_resume'
import { Empty, Icon, SkelCard } from '@/components/ui'
import { Confidence } from '@/components/quiz/Probe'
import '@/components/resume/resume.css'

const OUT = { confirmed: 'ok', below_claim: 'warn', partial: 'ac', not_tested: '' }

export default function Page() { return <Suspense fallback={<SkelCard />}><Verified /></Suspense> }

function Verified() {
  const t = useT(), q = useSearchParams(), { user } = useAuth()
  const job = q.get('job'), app = q.get('app'), sid = q.get('sid')
  const [v, setV] = useState(null), [err, setErr] = useState(''), [just, setJust] = useState(null)
  const load = () => rv.verified(user.learner_id, { job_id: job, app_id: app }).then(setV).catch(e => setErr(e.message))
  useEffect(() => { if (user) load() }, [user, job, app]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (sid) rv.result(sid).then(setJust).catch(() => {}) }, [sid])
  const lv = n => (n ? t('rv.lv.' + n) : t('resume.none'))
  const jq = (job ? `&job=${job}` : '') + (app ? `&app=${app}` : '')

  if (!v) return err ? <Empty title={t('resume.loadErr')} body={err} action={<button className="btn" onClick={load}>{t('c.retry')}</button>} /> : <><SkelCard /><SkelCard /></>
  if (!v.resume) return <><h1>{t('rv.v.title')}</h1><Empty title={t('rv.v.empty.t')} body={t('rv.v.empty.b')} action={<Link className="btn" href="/l/resume">{t('rv.v.addResume')}</Link>} /></>
  const p = v.progress
  const nx = Object.fromEntries(v.next.map(n => [n.kind, n]))
  const ivHref = '/l/interview' + (app ? `?app=${app}` : '')
  const techHref = nx.technical ? (app ? `/l/technical?app=${app}` : `/l/technical?kind=${nx.technical.tech}&skill=${nx.technical.skills[0]}`) : ''
  return (
    <>
      <div className="spread" style={{ alignItems: 'flex-start' }}>
        <div><h1>{t('rv.v.title')}</h1><p className="lede" style={{ marginTop: -6 }}>{t('rv.v.lede')}</p></div>
        <Link className="btn ghost sm" href="/l/resume">{t('rv.v.update')}</Link>
      </div>

      {just && <div className="card hot">
        <div className="kicker">{t('rv.v.just')}</div>
        {just.skills.map(s => <div key={s.skill_id} className="row" style={{ gap: 8 }}>
          <Icon n={s.decided === 'met' ? 'check' : s.decided === 'not_met' ? 'alert' : 'help'} size={16} />
          <span>{t('rv.v.dec.' + s.decided, { s: s.skill })}</span><span className="muted">{t('rv.v.items', { n: s.items })}</span></div>)}
      </div>}
      {just && sid && <Confidence sid={sid} skillName={id => just.skills.find(x => x.skill_id === id)?.skill || id} />}

      <div className="card">
        <div className="rv-prog">
          <div className="rv-pct">{t.pct(p.pct)}</div>
          <div style={{ flex: 1, minWidth: 180 }}>
            <b>{t('rv.v.progress', { a: p.confirmed, b: p.total })}</b>
            <div className="meter" style={{ margin: '8px 0' }}><i style={{ width: p.pct + '%' }} /></div>
            <div className="muted" style={{ fontSize: 13 }}>{t('rv.v.counts', { c: p.confirmed, b: p.below_claim, p: p.partial, n: p.not_tested })}</div>
          </div>
        </div>
        {p.total > 0 && p.confirmed === p.total && <div className="banner ok" style={{ marginTop: 12 }}><Icon n="check" /> {t('rv.v.allDone')}</div>}
      </div>

      {v.job && <div className="card">
        <h3 style={{ marginTop: 0 }}>{t('rv.v.job', { org: v.job.org || v.job.title })}</h3>
        <p className="note" style={{ marginTop: -4 }}>{t('rv.v.jobSub', { title: v.job.title })}</p>
        <div className="row">
          {v.claims.filter(c => c.job).map(c => <span key={c.skill_id} className={'tag ' + OUT[c.outcome]}>{c.job.must && <span className="rv-must">{t('rv.v.must')}</span>} {c.skill}, {t('rv.v.needs', { lv: lv(c.job.min_level) })}</span>)}
          {v.unclaimed.map(u => <span key={u.skill_id} className="tag" title={t('rv.v.notClaimed')}>{u.must && <span className="rv-must">{t('rv.v.must')}</span>} {u.skill}, {t('rv.v.needs', { lv: lv(u.min_level) })}</span>)}
        </div>
        {v.unclaimed.length > 0 && <p className="note" style={{ marginBottom: 0 }}>{t('rv.v.notClaimed')}: {v.unclaimed.map(u => u.skill).join(', ')}</p>}
      </div>}

      {v.next.length > 0 && <>
        <div className="sec"><h3>{t('rv.v.next')}</h3></div>
        <div className="rv-next">
          {nx.test && <div className="card hot">
            <b><Icon n="zap" size={17} /> {t('rv.v.verifyAll', { m: nx.test.minutes })}</b>
            <p>{t('rv.v.verifyAllSub', { list: t.list(nx.test.names) })}</p>
            <Link className="btn" href={`/l/resume/check?all=1${jq}`}>{t('rv.v.start')}</Link>
          </div>}
          {nx.interview && <div className="card">
            <b><Icon n="mic" size={17} /> {t('rv.v.interview', { m: nx.interview.minutes })}</b>
            <p>{t('rv.v.interviewSub', { list: t.list([...nx.interview.names, ...nx.interview.projects]) })}</p>
            <Link className="btn ghost" href={ivHref}>{t('rv.v.start')}</Link>
          </div>}
          {nx.technical && <div className="card">
            <b><Icon n="code" size={17} /> {t('rv.v.technical', { m: nx.technical.minutes })}</b>
            <p>{t('rv.v.technicalSub', { kind: t.list(nx.technical.kinds.map(k => t('rv.v.kind.' + k))), list: t.list(nx.technical.names) })}</p>
            <Link className="btn ghost" href={techHref}>{t('rv.v.start')}</Link>
          </div>}
        </div>
      </>}
      {v.skipped.length > 0 && <p className="note">{t('rv.v.skipped', { list: t.list(v.skipped.map(s => s.skill)) })}</p>}

      <div className="sec"><h3>{t('rv.v.claims')}</h3><span className="muted">{p.total}</span></div>
      <div className="card" style={{ padding: '2px 16px' }}>
        {v.claims.map(c => (
          <div key={c.skill_id} className="rv-claim">
            <div style={{ minWidth: 0 }}>
              <div className="rv-head"><b>{c.skill}</b>
                <span className={'tag ' + OUT[c.outcome]}>{t('rv.v.out.' + c.outcome)}</span>
                {c.job?.must && <span className="rv-must">{t('rv.v.must')}</span>}</div>
              <div className="rv-meta">{t('rv.v.claimed', { lv: lv(c.claimed_level) })}{c.proven_level != null ? ', ' + t('rv.v.measured', { lv: lv(c.proven_level) }) : ''}
                {c.job ? ', ' + t('rv.v.needs', { lv: lv(c.job.min_level) }) : ''}</div>
              {c.line && <div className="rv-ev">{t('rv.v.fromResume')} "{c.line.slice(0, 140)}"</div>}
              {c.proof?.length > 0 && <div className="rv-ev">{t('rv.v.proof')} {c.proof.slice(0, 2).map(e => `${t.has('rv.v.src.' + e.source) ? t('rv.v.src.' + e.source) : e.source} (${t('rv.v.levelN', { n: e.level })})`).join(', ')}</div>}
              {c.outcome === 'partial' && <div className="rv-ev">{t('rv.v.partialWhy')}</div>}
              {c.outcome === 'below_claim' && <div className="rv-ev">{t('rv.v.belowWhy')}</div>}
            </div>
            <div className="rv-act">
              {c.route === 'test' && <Link className="btn sm" href={`/l/resume/check?skill=${c.skill_id}${jq}`}><Icon n="zap" size={15} /> {t('rv.v.proveNow')}</Link>}
              {c.route === 'interview' && <Link className="btn sm ghost" href={ivHref}><Icon n="mic" size={15} /> {t('rv.v.explainNow')}</Link>}
              {c.outcome === 'confirmed' && c.testable && <Link className="linkbtn" href={`/l/resume/check?skill=${c.skill_id}${jq}`}>{t('rv.v.again')}</Link>}
            </div>
          </div>))}
      </div>
    </>
  )
}
