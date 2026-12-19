'use client'
// Recruiter Search: describe the job, saved searches, blind ranked candidates, compare, one-tap shortlist.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api, getMeta, skillName } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { Spark } from '@/components/Viz'
import { Empty, Icon, LevelDots, Sheet, SkelCard, useUI } from '@/components/ui'
import Discover from '@/components/recruit/Discover'

export default function Recruiter() {
  const t = useT()
  const { user } = useAuth()
  const { toast } = useUI()
  const [qs, setQs] = useState([]), [saved, setSaved] = useState([]), [need, setNeed] = useState(''), [res, setRes] = useState(null)
  const [mode, setMode] = useState('text'), [meta, setMeta] = useState(null), [busy, setBusy] = useState(false), [pipe, setPipe] = useState({}), [cmp, setCmp] = useState([]), [showCmp, setShowCmp] = useState(false)
  const loadPipe = () => api.pipeline().then(p => setPipe(Object.fromEntries(p.map(x => [x.learner_id, x.stage]))))
  useEffect(() => { api.queries().then(setQs); getMeta().then(setMeta); api.searches().then(setSaved); loadPipe() }, [])
  async function go(text = need) {
    setNeed(text); setBusy(true); setCmp([])
    try { setRes(await api.search({ need_text: text, blind: true, limit: 20 })) } finally { setBusy(false) }
  }
  async function save() { await api.saveSearch(need); setSaved(await api.searches()); toast(t('saved')) }
  async function shortlist(c) { await api.moveStage({ learner_id: c.learner_id, stage: 'shortlisted', query: need }); loadPipe(); toast(`${c.alias} ${t('shortlist')}`) }
  const pick = c => setCmp(cmp.find(x => x.learner_id === c.learner_id) ? cmp.filter(x => x.learner_id !== c.learner_id) : [...cmp, c].slice(-3))

  return (
    <>
      <div className="kicker">{user.org}</div>
      <div className="spread" style={{ alignItems: 'flex-start' }}><h1>Who can actually do the job?</h1><Link href="/r/cohort" className="btn ghost sm"><Icon n="people" size={16} /> Cohort</Link></div>
      <div className="seg">
        <button className={mode === 'text' ? 'on' : ''} onClick={() => setMode('text')}>Describe the job</button>
        <button className={mode === 'filter' ? 'on' : ''} onClick={() => setMode('filter')}>Filter by proven level</button>
      </div>
      {mode === 'filter' && <Discover meta={meta} onResults={(r, label) => { setNeed(label); setCmp([]); setRes(r) }} />}
      {mode === 'text' && <div className="card hot">
        <textarea style={{ minHeight: 76 }} value={need} onChange={e => setNeed(e.target.value)} placeholder="e.g. Support associate, calm with customers, Kannada" />
        <div className="row">
          <button className="btn" style={{ flex: 1 }} disabled={!need.trim() || busy} onClick={() => go()}><Icon n="search" size={18} /> {busy ? t('loading') : t('search')}</button>
          {res && need.trim().length > 2 && <button className="btn ghost" onClick={save}>{t('save')}</button>}
        </div>
      </div>}
      {saved.length > 0 && <div className="hscroll">{saved.map(s => <button key={s.id} className="chip on" onClick={() => go(s.need_text)}><Icon n="star" size={14} /> {s.need_text.slice(0, 40)}</button>)}</div>}
      {!res && <><div className="sec"><h3>Start from a template</h3></div>
        {qs.map(q => <button key={q.query_id} className="linkrow" onClick={() => go(q.need)}><span>{q.need}</span><Icon n="arrow" size={16} /></button>)}</>}

      {busy && !res && <SkelCard />}
      {res && <>
        <div className="row" style={{ margin: '14px 0 4px' }}>
          <span className="muted">Read as:</span>
          {res.parsed.skills.map(s => <span key={s.skill_id} className="tag ac">{skillName(meta, s.skill_id)} ≥ {s.min_level}</span>)}
          {res.parsed.languages.map(l => <span key={l} className="tag">{l}</span>)}
        </div>
        {res.no_proof_yet_for?.length > 0 && <div className="note">no one has proof yet for: {res.no_proof_yet_for.map(s => skillName(meta, s)).join(', ')}. ask in interview</div>}
        <div className="note">blind by default: ranked only by proven level and language. no names, colleges, marks or gender</div>
        {res.how && <div className="note">{res.total} learner{res.total === 1 ? '' : 's'} match. {res.how}</div>}
        {res.results.length === 0 && <Empty title="No proven match yet" body="Try fewer skills or a lower level." />}
        {res.results.map(c => (
          <div key={c.learner_id} className="card">
            <div className="spread">
              <Link href={`/r/candidate?id=${c.learner_id}&q=${encodeURIComponent(need)}`} style={{ color: 'inherit', textDecoration: 'none', flex: 1 }}>
                <b style={{ fontFamily: 'var(--serif)', fontSize: 20 }}>{c.alias}</b>
                <div className="row" style={{ gap: 4, marginTop: 2 }}>{c.languages.map(l => <span key={l} className="tag">{l}</span>)}
                  {c.credential_id && <span className="tag ok">signed</span>}{c.growth > 0 && <span className="tag ok"><Icon n="up" size={13} /> +{c.growth}</span>}
                  {pipe[c.learner_id] && <span className="tag ac">{pipe[c.learner_id].replace('_', ' ')}</span>}</div>
              </Link>
              <span className="big" style={{ fontSize: 30, color: 'var(--ac)' }}>{Math.round(c.match * 100)}%</span>
            </div>
            <div style={{ marginTop: 8 }}>{c.skills.map(s => <div key={s.skill_id} className="spread" style={{ padding: '3px 0' }}>
              <span className={s.met ? '' : 'muted'}>{skillName(meta, s.skill_id)}</span><LevelDots level={s.level} need={s.min_level} /></div>)}</div>
            <div className="row" style={{ marginTop: 10 }}>
              <Link className="btn sm" href={`/r/candidate?id=${c.learner_id}&q=${encodeURIComponent(need)}`}>{t('open')}</Link>
              {!pipe[c.learner_id] && <button className="btn ghost sm" onClick={() => shortlist(c)}>+ {t('shortlist')}</button>}
              <label className="row" style={{ marginLeft: 'auto', gap: 6, cursor: 'pointer' }}>
                <input type="checkbox" style={{ width: 18, height: 18, margin: 0 }} checked={!!cmp.find(x => x.learner_id === c.learner_id)} onChange={() => pick(c)} />compare</label>
            </div>
          </div>
        ))}
      </>}
      {cmp.length >= 2 && <button className="btn" style={{ position: 'fixed', right: 16, bottom: 'calc(84px + env(safe-area-inset-bottom))', zIndex: 25 }} onClick={() => setShowCmp(true)}>Compare {cmp.length}</button>}
      <Sheet open={showCmp} onClose={() => setShowCmp(false)} title="Compare">
        <h2 style={{ marginTop: 0 }}>Compare</h2>
        <div style={{ overflowX: 'auto' }}><table>
          <thead><tr><th>Skill</th>{cmp.map(c => <th key={c.learner_id}>{c.alias}</th>)}</tr></thead>
          <tbody>
            {res?.parsed.skills.map(s => <tr key={s.skill_id}><td>{skillName(meta, s.skill_id)} <span className="note">≥{s.min_level}</span></td>
              {cmp.map(c => { const x = c.skills.find(y => y.skill_id === s.skill_id); return <td key={c.learner_id}><LevelDots level={x?.level || 0} need={s.min_level} /></td> })}</tr>)}
            <tr><td>Match</td>{cmp.map(c => <td key={c.learner_id}><b>{Math.round(c.match * 100)}%</b></td>)}</tr>
            <tr><td>Growth</td>{cmp.map(c => <td key={c.learner_id}>{c.growth ? `+${c.growth}` : ''}</td>)}</tr>
            <tr><td>Signed</td>{cmp.map(c => <td key={c.learner_id}>{c.credential_id ? <Icon n="tick" size={16} /> : 'No'}</td>)}</tr>
          </tbody></table></div>
        <div className="sheet-actions">{cmp.map(c => <button key={c.learner_id} className="btn ghost sm" onClick={() => { shortlist(c); setShowCmp(false) }}>{t('shortlist')} {c.alias}</button>)}</div>
      </Sheet>
    </>
  )
}
