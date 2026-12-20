'use client'
// One skill, everywhere: level vs need, why (with quote), what to learn, lab, plan week, re-prove.
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { Icon, LevelDots, Skel, useUI } from './ui'


export default function SkillSheet({ sid, onClose }) {
  const t = useT(), router = useRouter()
  const { user } = useAuth()
  const { openSkill } = useUI()
  const [s, setS] = useState(null)
  useEffect(() => { setS(null); api.skill(user.learner_id, sid).then(setS).catch(() => {}) }, [sid])
  const go = href => { onClose(); router.push(href) }
  if (!s) return <div><Skel h={14} w="30%" /><Skel h={30} w="70%" style={{ marginTop: 10 }} /><Skel h={80} style={{ marginTop: 16 }} /></div>
  const top = s.why.find(w => w.source !== 'seed') || s.why[0]
  const quote = s.why.flatMap(w => w.quotes || [])[0]
  const lesson = s.lessons.find(l => !l.done) || s.lessons[0]
  return (
    <div>
      <div className="kicker">{t.p(s.category)}{s.asked_by ? ', ' + t('askedBy', { org: s.asked_by }) : ''}</div>
      <h2 style={{ margin: '4px 0 10px' }}>{s.skill}</h2>
      <div className="lvlrow">
        <div><div className="cap">{t('level')}</div><div className="big2">{s.level}<span className="muted">/4</span></div></div>
        <div><div className="cap">{t('need')}</div><div className="big2">{s.need ?? ''}</div></div>
        <div style={{ flex: 1, alignSelf: 'center' }}><LevelDots level={s.level} need={s.need} />
          <div className="note" style={{ marginTop: 4 }}>{s.status === 'met' ? t('metTag') : s.status === 'unassessed' ? t('notShown') : t('gapTag')}{s.confidence ? `, ${t.has('sheet.conf.' + s.confidence) ? t('sheet.conf.' + s.confidence) : s.confidence}` : ''}</div></div>
      </div>

      {top && <div className="block">
        <div className="cap">{t('whyLevel')}</div>
        <p style={{ margin: '4px 0' }}><span className="tag ac">{t.has('sheet.src.' + top.source) ? t('sheet.src.' + top.source) : t.has('c.src.' + top.source) ? t('c.src.' + top.source) : top.source}</span> {t.p(top.detail)}</p>
        {quote && <div className="quote">"{quote}"</div>}
      </div>}
      {s.tips.length > 0 && <div className="block"><div className="cap">{t('feedback')}</div>{s.tips.map(x => <p key={x} style={{ margin: '4px 0' }}>{t.p(x)}</p>)}</div>}

      {s.prereqs.length > 0 && <div className="block"><div className="cap">{t('prereq')}</div>
        {s.prereqs.map(p => <button key={p.skill_id} className="linkrow" onClick={() => openSkill(p.skill_id)}><span>{p.skill}</span><LevelDots level={p.level} /></button>)}</div>}

      {lesson && <div className="block"><div className="cap">{t('learnIt')}{s.week ? ', ' + t('inWeek', { w: s.week }) : ''}</div>
        {s.lessons.slice(0, 3).map(l => (
          <button key={l.ref} className="linkrow" onClick={() => go(`/l/lesson?ref=${l.ref}&skill=${s.skill_id}`)}>
            <span><Icon n="book" size={16} /> {l.title}<span className="meta">{t('sheet.meta', { lang: t.p(l.language), min: t('c.minutes', { n: l.minutes }), data: t.has('path.data.' + l.data_use) ? t('path.data.' + l.data_use) : `${l.data_use} data` })}</span></span>
            {l.done ? <span className="ok-t"><Icon n="tick" size={16} /></span> : <Icon n="arrow" size={16} />}
          </button>))}
      </div>}

      <div className="sheet-actions">
        {s.reprove.kind !== 'none' && <button className="btn" onClick={() => go(`/l/challenge?skill=${s.skill_id}`)}><Icon n="bolt" size={18} /> {t('reprove')}</button>}
        {s.lab && <button className="btn ghost" onClick={() => go(`/l/learn?lab=${s.lab}&skill=${s.skill_id}`)}><Icon n="lab" size={18} /> {t('openLab')}</button>}
      </div>
    </div>
  )
}
