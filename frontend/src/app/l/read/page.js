'use client'
// Read: short notes for one skill, assembled from ProofPath's own question bank (key ideas, practice with
// answers, real interview questions, on-the-job tasks) plus free resources. Progress bar on top; save as PDF.
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { Icon, Skel, useUI } from '@/components/ui'
import { XpBurst, modeHref } from '@/components/Tracks'

export default function Read() {
  const t = useT(), q = useSearchParams(), sid = q.get('skill'), track = q.get('track')
  const { user } = useAuth()
  const { toast } = useUI()
  const [n, setN] = useState(null), [err, setErr] = useState(''), [pct, setPct] = useState(0), [done, setDone] = useState(null)
  const t0 = useRef(Date.now())
  useEffect(() => { if (sid) api.notes(sid).then(setN).catch(e => setErr(e.message)) }, [sid])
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
      if (!r.xp) toast('Marked as read')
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
          <span className="kicker" style={{ margin: 0 }}>{t('m_read')}{n ? `: ${n.skill}` : ''}</span>
          <button className="btn ghost sm" style={{ marginLeft: 'auto' }} onClick={savePdf} disabled={!n}><Icon n="print" size={16} /> Save as PDF</button>
        </div>
        <div className="meter"><i style={{ width: pct + '%' }} /></div>
      </div>
      {err && <p className="bad-t">{err}</p>}
      {!n ? <><Skel h={34} w="70%" style={{ marginTop: 16 }} /><Skel h={200} style={{ marginTop: 14 }} /></> : (
        <article className="doc">
          <div className="kicker">{n.category}</div>
          <h1>{n.skill}</h1>
          {n.aliases?.length > 0 && <p className="muted" style={{ marginTop: 0 }}>Also called: {n.aliases.join(', ')}</p>}
          {n.health && <div className="warnbox">Training notes for practice. Not medical advice. Always follow your supervisor and local protocol.</div>}
          {n.prereqs.length > 0 && <p className="note">Builds on: {n.prereqs.map(p => p.skill).join(', ')}</p>}

          {n.ideas.length > 0 && <><h3>Key ideas</h3><ol>{n.ideas.map((x, i) => <li key={i}>{x}</li>)}</ol></>}

          {n.on_job.length > 0 && <><h3>What it looks like on the job</h3>
            <ul>{n.on_job.map((x, i) => <li key={i}><b>{x.title}.</b> {x.head}</li>)}</ul>
            <p className="note noprint">Try these for real in the <Link href={modeHref('sandbox', { skill: sid, track })}>Sandbox</Link>. Fresh numbers every time.</p></>}

          {n.practice.length > 0 && <><h3>Check yourself</h3>
            {n.practice.map((x, i) => (
              <details key={i} className="qa"><summary>{i + 1}. {x.q}</summary>
                <div className="ans">Answer: <b>{x.answer}</b><div className="note">Common trap: {x.trap}</div></div></details>
            ))}</>}

          {n.interview.length > 0 && <><h3>Questions interviewers ask</h3>
            <ul>{n.interview.map((x, i) => <li key={i}>{x}</li>)}</ul>
            <p className="note">Answer out loud: say what you would do, why, and what could go wrong.</p></>}

          {n.resources.length > 0 && <><h3>Go deeper (free)</h3>
            <ul>{n.resources.map((r, i) => <li key={i}>{r.url ? <a href={r.url} target="_blank" rel="noreferrer">{r.title}</a> : r.title}
              <span className="note"> {r.type}, {r.minutes} min, {r.language}, {r.data_use} data</span></li>)}</ul></>}

          <p className="note" style={{ marginTop: 22 }}>{n.source}</p>
        </article>
      )}
      {n && <div className="donebar noprint">
        {done !== null ? <><XpBurst n={done} label="for reading" />
          <div className="row"><Link className="btn" href={modeHref('watch', { skill: sid, track })}><Icon n="video" size={18} /> Next: watch</Link>
            <Link className="btn ghost" href={modeHref('check', { skill: sid, track })}><Icon n="target" size={18} /> Test yourself</Link></div></>
          : <><span><b>Finished reading?</b><span className="mini" style={{ display: 'block' }}>+10 XP, once per skill</span></span>
            <button className="btn" onClick={finish}><Icon n="tick" size={18} /> Mark as read</button></>}
      </div>}
    </>
  )
}
