'use client'
// Prove: every way to create evidence in one place.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { Icon, LevelDots, SkelCard } from '@/components/ui'

// Hand-drawn style glyphs: square caps and mitred joins to match the Marker ink, not stock rounded icons.
const G = p => <svg viewBox="0 0 28 28" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="square" strokeLinejoin="miter" {...p} />
const Steps = () => <G><path d="M4 23h6v-6h6v-6h6V5" /><path d="M18 5h4v4" /></G>
const Talk = () => <G><path d="M3 5h22v14H13l-6 5v-5H3z" /><path d="M9 10v4M13 9v6M17 11v2M21 10v4" /></G>
const Shell = () => <G><path d="M3 4h22v20H3zM3 9h22" /><path d="M7 14l3 2.5L7 19M13 19h6" /></G>
const Doc = () => <G><path d="M6 3h11l5 5v17H6zM17 3v5h5" /><path d="M10 16l3 3 5-6" /></G>

const MODES = t => [
  { href: '/l/challenge', Glyph: Steps, title: t('fullChallenge'), desc: t('fullChallengeD'), meta: `10 ${t('min')}`, hot: true },
  { href: '/l/interview', Glyph: Talk, title: t('interview'), desc: t('interviewD'), meta: `5 to 15 ${t('min')}` },
  { href: '/l/sandbox', Glyph: Shell, title: 'Sandbox', desc: 'Do the real job: reconcile a bank statement, triage phishing, audit medical codes, or build an experiment on the canvas. Scored as proof.', meta: '3 to 8 min each' },
  { href: '/l/resume', Glyph: Doc, title: 'Back up your resume', desc: 'Upload your resume and GitHub projects. We check each claim and project, then you prove them.', meta: 'PDF, text or a GitHub link' },
]

export default function Prove() {
  const t = useT()
  const { user } = useAuth()
  const [h, setH] = useState(null)
  useEffect(() => { api.home(user.learner_id).then(setH) }, [])
  return (
    <>
      <h1>{t('proveTitle')}</h1>
      <div className="pmodes">
        {MODES(t).map(m => (
          <Link key={m.href} href={m.href} className={'pmode' + (m.hot ? ' hot' : '')}>
            <span className="pm-head"><span className="pm-ic" aria-hidden="true"><m.Glyph /></span><b>{m.title}</b></span>
            <span className="pm-desc">{m.desc}</span>
            <span className="pm-meta">{m.meta}</span>
          </Link>
        ))}
      </div>
      <div className="sec"><h3>{t('quickCheck')}</h3><span className="note">{t('quickCheckD')}</span></div>
      {!h ? <SkelCard /> : <div className="card cols2" style={{ padding: '4px 16px' }}>
        {h.skills.map(s => (
          <Link key={s.skill_id} href={`/l/challenge?skill=${s.skill_id}`} className="linkrow" style={{ textDecoration: 'none' }}>
            <span style={{ flex: 1 }}>{s.skill}{s.priority && <span className="tag ac" style={{ marginLeft: 6 }}>!</span>}</span>
            <LevelDots level={s.level} need={s.need} /><Icon n="arrow" size={16} />
          </Link>))}
      </div>}
    </>
  )
}
