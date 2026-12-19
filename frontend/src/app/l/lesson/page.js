'use client'
// Lesson: one free resource for one skill, a study timer, then "I finished" -> re-prove offer.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { Icon, LevelDots, Sheet, SkelCard, useUI } from '@/components/ui'

export default function Lesson() {
  const t = useT(), q = useSearchParams(), router = useRouter()
  const { user } = useAuth()
  const { toast } = useUI()
  const sid = q.get('skill'), ref = q.get('ref') || 'practice'
  const [s, setS] = useState(null), [secs, setSecs] = useState(0), [offer, setOffer] = useState(false), [busy, setBusy] = useState(false)
  useEffect(() => { api.skill(user.learner_id, sid).then(setS) }, [sid])
  useEffect(() => { const h = setInterval(() => setSecs(x => x + 1), 1000); return () => clearInterval(h) }, [])
  if (!s) return <SkelCard />
  const l = s.lessons.find(x => x.ref === ref) || { ref: 'practice', title: `Practice: ${s.skill}`, minutes: 15, language: '', data_use: 'low', type: 'practice' }
  async function finish() {
    setBusy(true)
    await api.progress(user.learner_id, { kind: 'lesson', ref: l.ref, skill_id: sid, minutes: Math.max(l.minutes, Math.round(secs / 60)) })
    toast(t('done') + ' ✓'); setBusy(false); setOffer(true)
  }
  return (
    <>
      <div className="closebar"><Link href="/l" aria-label={t('close')}><Icon n="x" /></Link><span className="kicker">{t('lessonTitle')} · {s.skill}</span>
        <span className="note" style={{ marginLeft: 'auto' }}>{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</span></div>
      <h1>{l.title}</h1>
      <div className="row"><span className="tag">{l.type}</span>{l.language && <span className="tag">{l.language}</span>}<span className="tag">{l.minutes} {t('min')}</span><span className="tag">{l.data_use} data</span>
        {s.asked_by && <span className="tag ac">{t('askedBy', { org: s.asked_by })}</span>}</div>
      <div className="card" style={{ marginTop: 14 }}>
        <div className="cap">{t('studyFor', { m: l.minutes })}</div>
        <p className="muted" style={{ marginBottom: 0 }}>{t('fromKit')}. Teaches up to level {l.up_to ?? s.need ?? 2}.</p>
        <div className="row" style={{ marginTop: 10 }}><span className="muted">{t('level')}</span><LevelDots level={s.level} need={s.need} /></div>
      </div>
      <div className="card">
        <div className="cap">{t('keyIdeas')}</div>
        {s.tips.map(x => <p key={x} style={{ margin: '8px 0' }}>→ {x}</p>)}
        {s.lab && <Link className="btn ghost block" href={`/l/learn?lab=${s.lab}&skill=${sid}`}><Icon n="lab" size={18} /> {t('openLab')}</Link>}
      </div>
      <button className="btn block" style={{ minHeight: 54, fontSize: 17 }} disabled={busy} onClick={finish}><Icon n="check" size={20} /> {t('markDone')}</button>

      <Sheet open={offer} onClose={() => router.push('/l')} title={t('reproveOffer')}>
        <div className="kicker">{s.skill}</div>
        <h2 style={{ marginTop: 4 }}>{t('reproveOffer')}</h2>
        <p className="muted">{t('reproveOfferD')}</p>
        <div className="sheet-actions">
          <Link className="btn" href={`/l/challenge?skill=${sid}`}><Icon n="bolt" size={18} /> {t('ns_reprove_b')}</Link>
          <Link className="btn ghost" href="/l">{t('later')}</Link>
        </div>
      </Sheet>
    </>
  )
}
