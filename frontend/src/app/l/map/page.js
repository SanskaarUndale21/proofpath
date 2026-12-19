'use client'
// Skill graph (prerequisites) + gap vs role + week-by-week roadmap.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api, getMeta, roleTitle, skillName } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { GraphLegend, SkillGraph } from '@/components/Viz'

const LAB_FOR = { S01: 'loop_sum', S06: 'find_max', S05: 'index', S20: 'dns', S04: 'git', S07: 'loop_sum' }

export default function MapPage() {
  const t = useT()
  const { user } = useAuth()
  const lid = user.learner_id, role = user.learner.target_role
  const [g, setG] = useState(null), [rm, setRm] = useState(null), [gap, setGap] = useState(null), [meta, setMeta] = useState(null)
  const [all, setAll] = useState(false), [pick, setPick] = useState(null)
  useEffect(() => { api.graph(lid).then(setG); api.roadmap(lid).then(setRm); api.gap(lid).then(setGap); getMeta().then(setMeta) }, [lid])
  if (!g || !rm || !gap) return <p className="muted">{t('loading')}</p>
  return (
    <>
      <div className="kicker">{t('map')} · {roleTitle(meta, role)}</div>
      <h1>{gap.ready_pct}% of the way. Here's the shortest path.</h1>
      <div className="card">
        <div className="spread"><GraphLegend /><label className="row" style={{ cursor: 'pointer' }}>
          <input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} style={{ width: 'auto', margin: 0 }} />all 32 skills</label></div>
        <div style={{ overflowX: 'auto' }}><div style={{ minWidth: 560 }}><SkillGraph graph={g} showAll={all} picked={pick?.id} onPick={setPick} /></div></div>
        <div className="note">left to right = learn first to learn later (prerequisites). ring = required for the role</div>
        {pick && <div className="card" style={{ marginBottom: 0 }}>
          <div className="spread"><b>{pick.name}</b><span className="tag">{pick.category}</span></div>
          <p className="muted">You have level {pick.have}{pick.need ? `, the role needs ${pick.need}` : ''}. Status: {pick.status}.
            {meta?.skills.find(s => s.id === pick.id)?.prereqs.length ? ` Learn first: ${meta.skills.find(s => s.id === pick.id).prereqs.map(p => skillName(meta, p)).join(', ')}.` : ''}</p>
          {LAB_FOR[pick.id] && <Link className="btn sm" href={`/l/learn?lab=${LAB_FOR[pick.id]}`}>Open the visual lab →</Link>}
        </div>}
      </div>

      <h2>{t('roadmap')}</h2>
      <p className="muted">Sized to {user.learner.weekly_hours} hours a week, in your language first, low-data resources when your internet is patchy. Each week ends with a proof checkpoint that can raise your level.</p>
      {rm.weeks.length === 0 && <div className="card">Nothing left for this role. Get your credential.</div>}
      {rm.weeks.map(w => (
        <div className="card" key={w.week}>
          <div className="spread"><h3>{t('week')} {w.week}</h3><span className="tag">{Math.round(w.minutes / 6) / 10} h</span></div>
          {w.items.map(i => (
            <div key={i.resource_id + i.skill_id + i.title} className="spread" style={{ padding: '8px 0', borderTop: '1px solid var(--line)' }}>
              <div><div>{i.title}</div><div className="note">{i.why}</div></div>
              <div className="row" style={{ flexWrap: 'nowrap' }}><span className="tag">{i.minutes}m</span>
                {LAB_FOR[i.skill_id] && <Link className="tag ac" href={`/l/learn?lab=${LAB_FOR[i.skill_id]}`}>lab</Link>}</div>
            </div>
          ))}
          <div className="kicker" style={{ marginTop: 8 }}>✓ {w.checkpoint}</div>
        </div>
      ))}
    </>
  )
}
