'use client'
// Discover learners by proven ability: skill + minimum level, field, language, verified only. Blind, ranked by proof.
import { useState } from 'react'
import { api } from '@/lib/api'
import { Icon } from '@/components/ui'
import './recruit.css'

const LANGS = ['Kannada', 'Hindi', 'Telugu', 'Marathi', 'Tamil']

export default function Discover({ meta, onResults }) {
  const [field, setField] = useState(''), [reqs, setReqs] = useState([]), [langs, setLangs] = useState([])
  const [verified, setVerified] = useState(false), [grew, setGrew] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const f = meta?.fields?.find(x => x.id === field)
  const skills = (meta?.skills || []).filter(s => !f || f.categories.includes(s.category)).filter(s => !reqs.find(r => r.skill_id === s.id))
  const name = id => meta?.skills.find(s => s.id === id)?.name || id
  const setLvl = (id, l) => setReqs(reqs.map(r => r.skill_id === id ? { ...r, min_level: l } : r))
  async function go() {
    setBusy(true); setErr('')
    try {
      const res = await api.discover({ skills: reqs, languages: langs, field: field || null, verified_only: verified, min_growth: grew ? 1 : null, limit: 30 })
      const label = reqs.map(r => `${name(r.skill_id)} ${r.min_level}+`).join(', ') + (langs.length ? `, ${langs.join(' or ')}` : '')
      onResults(res, label)
    } catch (e) { setErr(e.message) }
    setBusy(false)
  }
  return (
    <div className="card hot rx-filters">
      <div className="rx-filter"><span>Field</span>
        <button className={'rx-pill' + (!field ? ' on' : '')} onClick={() => setField('')}>All</button>
        {(meta?.fields || []).map(x => <button key={x.id} className={'rx-pill' + (field === x.id ? ' on' : '')} onClick={() => setField(x.id)}>{x.name}</button>)}
      </div>
      <div>
        <div className="rx-filter"><span>Proven skills</span></div>
        <div className="rx-req" style={{ marginTop: 6 }}>
          {reqs.map(r => <span key={r.skill_id} className="chip on" style={{ gap: 8 }}>{name(r.skill_id)}
            <span className="rx-lvl" aria-label="minimum level">{[1, 2, 3, 4].map(l => <button key={l} className={r.min_level === l ? 'on' : ''} onClick={() => setLvl(r.skill_id, l)}>{l}+</button>)}</span>
            <button className="iconbtn" style={{ width: 24, height: 24, border: 0, background: 'none' }} aria-label={'Remove ' + name(r.skill_id)} onClick={() => setReqs(reqs.filter(x => x.skill_id !== r.skill_id))}><Icon n="x" size={14} /></button></span>)}
          <select value="" onChange={e => e.target.value && setReqs([...reqs, { skill_id: e.target.value, min_level: 2 }])} style={{ width: 'auto', minWidth: 180 }}>
            <option value="">Add a skill</option>
            {skills.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
      </div>
      <div className="rx-filter"><span>Speaks</span>
        {LANGS.map(l => <button key={l} className={'rx-pill' + (langs.includes(l) ? ' on' : '')} onClick={() => setLangs(langs.includes(l) ? langs.filter(x => x !== l) : [...langs, l])}>{l}</button>)}
      </div>
      <div className="row">
        <label className="row" style={{ gap: 6, cursor: 'pointer' }}><input type="checkbox" style={{ width: 18, height: 18, margin: 0 }} checked={verified} onChange={e => setVerified(e.target.checked)} />Signed credential only</label>
        <label className="row" style={{ gap: 6, cursor: 'pointer' }}><input type="checkbox" style={{ width: 18, height: 18, margin: 0 }} checked={grew} onChange={e => setGrew(e.target.checked)} />Improving over time</label>
      </div>
      {err && <p className="bad-t">{err}</p>}
      <button className="btn" disabled={!reqs.length || busy} onClick={go}><Icon n="search" size={18} /> {busy ? 'Finding' : 'Find learners with this proof'}</button>
      <p className="rx-how">Only proven levels count. Never names, colleges, marks or gender.</p>
    </div>
  )
}
