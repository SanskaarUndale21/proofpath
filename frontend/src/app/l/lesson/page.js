'use client'
// Lesson: one real free resource for one skill (open link), what you can do after, then mark done and prove it.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { Icon, LevelDots, Sheet, SkelCard, useUI } from '@/components/ui'
import { fmtTime } from '@/components/path/road'
import '@/components/path/path.css'

const CAN_DO = { 1: 'follow a guided example with help', 2: 'finish a normal task alone, with a few slips',
  3: 'handle new variations, explain your choices and fix your own mistakes', 4: 'design, teach others and handle hard cases' }

export default function Lesson() {
  const t = useT(), q = useSearchParams()
  const { user } = useAuth()
  const { toast } = useUI()
  const sid = q.get('skill'), ref = q.get('ref') || 'practice'
  const [s, setS] = useState(null), [secs, setSecs] = useState(0), [offer, setOffer] = useState(false), [busy, setBusy] = useState(false), [done, setDone] = useState(false)
  useEffect(() => { api.skill(user.learner_id, sid).then(setS) }, [sid])
  useEffect(() => { const h = setInterval(() => setSecs(x => x + 1), 1000); return () => clearInterval(h) }, [])
  if (!s) return <SkelCard />
  const l = s.lessons.find(x => x.ref === ref) || { ref: 'practice', title: `Practice: ${s.skill}`, minutes: 15, language: '', data_use: 'low', type: 'practice' }
  const others = s.lessons.filter(x => x.ref !== l.ref && x.url).slice(0, 3)
  const isDone = done || l.done
  async function finish() {
    setBusy(true)
    try {
      await api.progress(user.learner_id, { kind: 'lesson', ref: l.ref, skill_id: sid, minutes: Math.min(240, Math.max(Math.min(l.minutes, 60), Math.round(secs / 60))) })
      toast(t('done')); setDone(true); setOffer(true)
    } catch { toast('Could not save, try again') }
    setBusy(false)
  }
  return (
    <>
      <div className="closebar"><Link href="/l/path" aria-label={t('close')}><Icon n="x" /></Link><span className="kicker">{t('lessonTitle')}, {s.skill}</span>
        <span className="note" style={{ marginLeft: 'auto' }}>{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</span></div>
      <h1>{l.title}</h1>
      <div className="pp-badges" style={{ margin: '6px 0 12px' }}>
        {l.provider && <span className="tag">{l.provider}</span>}
        <span className="tag">{l.kind || l.type}</span>
        {l.language && <span className="tag">{l.language}</span>}
        <span className="tag">{fmtTime(l.minutes)}</span>
        <span className={'tag' + (l.data_use === 'high' ? ' warn' : '')}>{l.data_use} data</span>
        {s.asked_by && <span className="tag ac">{t('askedBy', { org: s.asked_by })}</span>}
      </div>

      <section className="card hot pp-next">
        {l.why && <p className="reason">{l.why}.</p>}
        <p className="reason"><b>After this you can</b> {CAN_DO[l.up_to ?? s.need ?? 2] || CAN_DO[2]}.</p>
        <div className="row"><span className="muted">Your level now</span><LevelDots level={s.level} need={s.need} />
          {s.need != null && <span className="note">the job needs level {s.need}</span>}</div>
        <div className="pp-acts">
          {l.url
            ? <a className="btn wide" href={l.url} target="_blank" rel="noopener noreferrer"><Icon n="book" size={18} /> Open lesson on {l.provider || 'the site'}</a>
            : <div className="note wide">Practice task: work through the key ideas below, then prove it.</div>}
          <button className="btn ghost" disabled={busy || isDone} onClick={finish}><Icon n="tick" size={18} /> {isDone ? 'Done' : t('markDone')}</button>
          <Link className="btn ghost" href={`/l/challenge?skill=${sid}`}><Icon n="bolt" size={18} /> Prove it now</Link>
        </div>
      </section>

      <div className="card">
        <div className="cap">{t('keyIdeas')}</div>
        {s.tips.map(x => <p key={x} style={{ margin: '8px 0' }}>{x}</p>)}
        {s.lab && <Link className="btn ghost block" href={`/l/learn?lab=${s.lab}&skill=${sid}`}><Icon n="lab" size={18} /> {t('openLab')}</Link>}
      </div>

      {others.length > 0 && (
        <div className="card pp-more">
          <div className="cap">Other free ways to learn {s.skill}</div>
          {others.map(o => (
            <a key={o.ref} href={o.url} target="_blank" rel="noopener noreferrer">
              <span>{o.title} <span className="muted">({o.provider})</span></span><span>{fmtTime(o.minutes)}</span>
            </a>
          ))}
        </div>
      )}

      <Sheet open={offer} onClose={() => setOffer(false)} title={t('reproveOffer')}>
        <div className="kicker">{s.skill}</div>
        <h2 style={{ marginTop: 4 }}>{t('reproveOffer')}</h2>
        <p className="muted">{t('reproveOfferD')}</p>
        <div className="sheet-actions">
          <Link className="btn" href={`/l/challenge?skill=${sid}`}><Icon n="bolt" size={18} /> {t('ns_reprove_b')}</Link>
          <Link className="btn ghost" href="/l/path">Back to my plan</Link>
        </div>
      </Sheet>
    </>
  )
}
