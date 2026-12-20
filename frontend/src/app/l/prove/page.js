'use client'
// Prove: every way to create evidence in one place.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { Icon, LevelDots, SkelCard } from '@/components/ui'

export default function Prove() {
  const t = useT()
  const { user } = useAuth()
  const [h, setH] = useState(null)
  useEffect(() => { api.home(user.learner_id).then(setH) }, [])
  return (
    <>
      <h1>{t('proveTitle')}</h1>
      <Link href="/l/challenge" className="card hot" style={{ display: 'flex', gap: 14, alignItems: 'center', color: 'inherit', textDecoration: 'none' }}>
        <span className="ic" style={{ width: 56, height: 56, borderRadius: 16, display: 'grid', placeItems: 'center', background: 'var(--acbg)', color: 'var(--ac)' }}><Icon n="bolt" size={30} /></span>
        <span style={{ flex: 1 }}><b style={{ fontFamily: 'var(--serif)', fontSize: 20 }}>{t('fullChallenge')}</b><div className="muted">{t('fullChallengeD')}</div><div className="note">{t('c.minutes', { n: 10 })}</div></span>
        <Icon n="arrow" />
      </Link>
      <Link href="/l/interview" className="card" style={{ display: 'flex', gap: 14, alignItems: 'center', color: 'inherit', textDecoration: 'none' }}>
        <span style={{ width: 56, height: 56, borderRadius: 16, overflow: 'hidden', flex: 'none' }}><img src="/avatars/anna.jpg" alt={t('prove.annaAlt')} width="56" height="56" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /></span>
        <span style={{ flex: 1 }}><b style={{ fontFamily: 'var(--serif)', fontSize: 20 }}>{t('interview')}</b><div className="muted">{t('interviewD')}</div><div className="note">{t('prove.ivTime')}</div></span>
        <Icon n="arrow" />
      </Link>
      <Link href="/l/sandbox" className="card" style={{ display: 'flex', gap: 14, alignItems: 'center', color: 'inherit', textDecoration: 'none' }}>
        <span style={{ width: 56, height: 56, borderRadius: 16, display: 'grid', placeItems: 'center', background: 'var(--acbg)', color: 'var(--ac)', flex: 'none' }}><Icon n="sandbox" size={28} /></span>
        <span style={{ flex: 1 }}><b style={{ fontFamily: 'var(--serif)', fontSize: 20 }}>{t('prove.sandbox')}</b><div className="muted">{t('prove.sandboxD')}</div><div className="note">{t('prove.sandboxTime')}</div></span>
        <Icon n="arrow" />
      </Link>
      <Link href="/l/canvas" className="card" style={{ display: 'flex', gap: 14, alignItems: 'center', color: 'inherit', textDecoration: 'none' }}>
        <span style={{ width: 56, height: 56, borderRadius: 16, display: 'grid', placeItems: 'center', background: 'var(--acbg)', color: 'var(--ac)', flex: 'none' }}><Icon n="lab" size={28} /></span>
        <span style={{ flex: 1 }}><b style={{ fontFamily: 'var(--serif)', fontSize: 20 }}>{t('prove.canvas')}</b><div className="muted">{t('prove.canvasD')}</div></span>
        <Icon n="arrow" />
      </Link>
      <Link href="/l/resume" className="card" style={{ display: 'flex', gap: 14, alignItems: 'center', color: 'inherit', textDecoration: 'none' }}>
        <span style={{ width: 56, height: 56, borderRadius: 16, display: 'grid', placeItems: 'center', background: 'var(--okbg)', color: 'var(--ok)', flex: 'none' }}><Icon n="book" size={28} /></span>
        <span style={{ flex: 1 }}><b style={{ fontFamily: 'var(--serif)', fontSize: 20 }}>{t('prove.resume')}</b><div className="muted">{t('prove.resumeD')}</div></span>
        <Icon n="arrow" />
      </Link>
      <div className="sec"><h3>{t('quickCheck')}</h3><span className="note">{t('quickCheckD')}</span></div>
      {!h ? <SkelCard /> : <div className="card" style={{ padding: '4px 16px' }}>
        {h.skills.map(s => (
          <Link key={s.skill_id} href={`/l/challenge?skill=${s.skill_id}`} className="linkrow" style={{ textDecoration: 'none' }}>
            <span style={{ flex: 1 }}>{s.skill}{s.priority && <span className="tag ac" style={{ marginLeft: 6 }} title={t('prove.priority')} aria-label={t('prove.priority')}>!</span>}</span>
            <LevelDots level={s.level} need={s.need} /><Icon n="arrow" size={16} />
          </Link>))}
      </div>}
    </>
  )
}
