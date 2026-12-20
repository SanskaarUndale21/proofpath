'use client'
// Read: the original HireUp notes for one skill in the learner's language (what, why, key concepts, worked example,
// mistakes, 10 minute practice, how it is tested), then practice questions with answers, real interview questions,
// on-the-job tasks and verified free resources with a report-broken-link button. Progress bar on top; save as PDF
// for offline reading.
import { Suspense, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { api } from '@/lib/api'
import { learn } from '@/lib/api_learn'
import { useLang, useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { Icon, Skel, useUI } from '@/components/ui'
import { XpBurst, modeHref } from '@/components/Tracks'
import LessonBody from '@/components/learn/LessonBody'
import ResourceCard from '@/components/learn/ResourceCard'

export default function Page() { return <Suspense fallback={<Skel h={200} />}><Read /></Suspense> }

function Read() {
  const t = useT(), { lang } = useLang(), q = useSearchParams(), sid = q.get('skill'), track = q.get('track')
  const { user } = useAuth()
  const { toast } = useUI()
  const [n, setN] = useState(null), [err, setErr] = useState(''), [pct, setPct] = useState(0), [done, setDone] = useState(null)
  const t0 = useRef(Date.now())
  useEffect(() => { if (sid) learn.notes(sid, lang).then(setN).catch(e => setErr(e.message)) }, [sid, lang])
  useEffect(() => {
    const f = () => {
      const el = document.documentElement
      const max = el.scrollHeight - el.clientHeight
      setPct(max > 0 ? Math.min(100, Math.round(100 * el.scrollTop / max)) : 100)
    }
    f(); window.addEventListener('scroll', f, { passive: true })
    return () => window.removeEventListener('scroll', f)
  }, [n])

  async function finish() {
    try {
      const r = await api.progress(user.learner_id, { kind: 'read', ref: 'notes', skill_id: sid, minutes: Math.max(1, Math.round((Date.now() - t0.current) / 60000)) })
      setDone(r.xp || 0)
      if (!r.xp) toast(t('read.marked'))
    } catch (e) { toast(e.message) }
  }
  function savePdf() {
    document.querySelectorAll('details.qa').forEach(d => { d.open = true })
    window.print()
  }
  const back = track ? `/l/track?id=${track}` : '/l/path'

  return (
    <>
      <div className="readbar noprint">
        <div className="closebar" style={{ marginBottom: 6 }}>
          <Link href={back} aria-label={t('close')}><Icon n="x" /></Link>
          <span className="kicker" style={{ margin: 0 }}>{t('m_read')}{n ? `: ${t.p(n.skill)}` : ''}</span>
          <button className="btn ghost sm" style={{ marginLeft: 'auto' }} onClick={savePdf} disabled={!n}><Icon n="print" size={16} /> {t('read.pdf')}</button>
        </div>
        <div className="meter"><i style={{ width: pct + '%' }} /></div>
      </div>
      {err && <p className="bad-t">{err}</p>}
      {!n ? <><Skel h={34} w="70%" style={{ marginTop: 16 }} /><Skel h={200} style={{ marginTop: 14 }} /></> : (
        <article className="doc">
          <div className="kicker">{t.p(n.category)}</div>
          <h1>{t.p(n.skill)}</h1>
          {t.lang !== 'en' && !n.lesson && <p className="note">{t('read.enNote')}</p>}
          {n.aliases?.length > 0 && <p className="muted" style={{ marginTop: 0 }}>{t('read.also', { x: n.aliases.join(', ') })}</p>}
          {n.health && <div className="warnbox">{t('read.health')}</div>}
          {n.prereqs.length > 0 && <p className="note">{t('read.builds', { x: n.prereqs.map(p => t.p(p.skill)).join(', ') })}</p>}

          {n.lesson && <LessonBody l={n.lesson} track={track} />}

          {n.ideas.length > 0 && <><h3>{n.lesson ? t('lrn.quick') : t('read.ideas')}</h3><ol>{n.ideas.map((x, i) => <li key={i}>{x}</li>)}</ol></>}

          {n.on_job.length > 0 && <><h3>{t('read.onJob')}</h3>
            <ul>{n.on_job.map((x, i) => <li key={i}><b>{x.title}.</b> {x.head}</li>)}</ul>
            <p className="note noprint">{t('read.tryIn')} <Link href={modeHref('sandbox', { skill: sid, track })}>{t('m_sandbox')}</Link>. {t('read.fresh')}</p></>}

          {n.practice.length > 0 && <><h3>{t('read.check')}</h3>
            {n.practice.map((x, i) => (
              <details key={i} className="qa"><summary>{i + 1}. {x.q}</summary>
                <div className="ans">{t('read.answer')} <b>{x.answer}</b><div className="note">{t('read.trap')} {x.trap}</div></div></details>
            ))}</>}

          {n.interview.length > 0 && <><h3>{t('read.ivQs')}</h3>
            <ul>{n.interview.map((x, i) => <li key={i}>{x}</li>)}</ul>
            <p className="note">{t('read.aloud')}</p></>}

          {n.resources.length > 0 && <><h3>{t('read.deeper')}</h3>
            <p className="note">{t('lrn.resNote')}</p>
            <div className="lr-list">{n.resources.map(r => <ResourceCard key={r.resource_id} r={r} />)}</div></>}

          <p className="note" style={{ marginTop: 22 }}>{n.lesson ? t('lrn.source') : t('read.source')}</p>
        </article>
      )}
      {n && <div className="donebar noprint">
        {done !== null ? <><XpBurst n={done} label="xp.forReading" />
          <div className="row"><Link className="btn" href={modeHref('watch', { skill: sid, track })}><Icon n="video" size={18} /> {t('read.nextWatch')}</Link>
            <Link className="btn ghost" href={modeHref('check', { skill: sid, track })}><Icon n="target" size={18} /> {t('read.test')}</Link></div></>
          : <><span><b>{t('read.finished')}</b><span className="mini" style={{ display: 'block' }}>{t('read.xpOnce', { n: 10 })}</span></span>
            <button className="btn" onClick={finish}><Icon n="tick" size={18} /> {t('read.mark')}</button></>}
      </div>}
    </>
  )
}
