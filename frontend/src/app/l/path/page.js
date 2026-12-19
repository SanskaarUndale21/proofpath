'use client'
// Path: the skill map on top, the week-by-week plan below. Everything taps into the Skill sheet or a lesson.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { api, getMeta, roleTitle } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { GraphLegend, SkillGraph } from '@/components/Viz'
import { Icon, SkelCard, useUI } from '@/components/ui'

export default function PathPage() {
  const t = useT()
  const { user } = useAuth()
  const { openSkill } = useUI()
  const q = useSearchParams()
  const lid = user.learner_id
  const [g, setG] = useState(null), [rm, setRm] = useState(null), [all, setAll] = useState(false), [meta, setMeta] = useState(null)
  useEffect(() => { api.graph(lid).then(setG); getMeta().then(setMeta); api.roadmap(lid).then(setRm); if (q.get('skill')) openSkill(q.get('skill')) }, [lid])
  if (!g || !rm) return <><SkelCard /><SkelCard /></>
  return (
    <>
      <div className="kicker">{roleTitle(meta, rm.role_id)}</div>
      <h1>{t('yourPath')}</h1>
      <div className="card" style={{ padding: 12 }}>
        <div className="graphwrap"><SkillGraph graph={g} showAll={all} onPick={n => openSkill(n.id)} /></div>
        <div className="spread" style={{ marginTop: 6 }}><GraphLegend />
          <button className="chip" onClick={() => setAll(!all)}>{all ? 'role skills' : 'all 32'}</button></div>
      </div>

      {rm.weeks.length === 0 && <div className="empty"><b>{t('ready')}</b><Link className="btn" href="/l/proof?issue=1">{t('ns_credential_b')}</Link></div>}
      {rm.weeks.map((w, wi) => {
        const doneN = w.items.filter(i => i.done).length
        const skills = [...new Set(w.items.map(i => i.skill_id))]
        return (
          <div key={w.week} className={'card' + (wi === 0 ? ' hot' : '')}>
            <div className="spread"><h3 style={{ margin: 0, fontFamily: 'var(--serif)', fontSize: 20 }}>{t('week')} {w.week}</h3>
              <span className="note">{doneN}/{w.items.length}, {Math.round(w.minutes / 6) / 10} h</span></div>
            {w.items.map((i, k) => (
              <Link key={k} href={i.resource_id.startsWith('check:') ? `/l/challenge?skill=${i.skill_id}` : `/l/lesson?ref=${encodeURIComponent(i.resource_id)}&skill=${i.skill_id}`} className="linkrow" style={{ textDecoration: 'none' }}>
                <span style={{ flex: 1 }}>
                  <span style={{ opacity: i.done ? .55 : 1 }}>{i.title}</span>
                  {i.requested_by && <span className="tag ac" style={{ marginLeft: 6 }}>{t('askedBy', { org: i.requested_by })}</span>}
                  <span className="meta">{i.language}, {i.minutes} {t('min')}, {i.data_use} data</span>
                </span>
                {i.done ? <span className="ok-t"><Icon n="check" size={20} /></span> : <Icon n="arrow" size={16} />}
              </Link>
            ))}
            {wi === 0 && <Link className={'btn ' + (doneN === w.items.length ? '' : 'ghost') + ' block'} style={{ marginTop: 10 }}
              href={`/l/challenge?skill=${skills.slice(0, 3).join(',')}`}><Icon n="bolt" size={18} /> {t('checkpoint')}: {t('reprove').toLowerCase()}</Link>}
          </div>
        )
      })}
    </>
  )
}
