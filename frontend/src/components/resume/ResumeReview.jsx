'use client'
// Review screen after a resume upload: what we read, editable, before anything is saved. Each skill shows the level we
// inferred, the lines that made us think so, and how it will be verified. Contact stays private.
import { useMemo, useState } from 'react'
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'
import './resume.css'

const LEVELS = [1, 2, 3, 4]
const set = (o, k, v) => ({ ...o, [k]: v })

export default function ResumeReview({ parsed, meta, busy, onSave, onCancel }) {
  const t = useT()
  const [p, setP] = useState(parsed)
  const [skills, setSkills] = useState(() => parsed.skills.map(s => ({ ...s })))
  const [add, setAdd] = useState(''), [lang, setLang] = useState('')
  const planBy = useMemo(() => Object.fromEntries((parsed.plan || []).filter(x => x.what === 'skill').map(x => [x.skill_id, x])), [parsed])
  const all = meta?.skills || []
  const lv = n => t('rv.lv.' + n)

  const upd = (k, i, f, v) => setP(o => set(o, k, o[k].map((e, j) => j === i ? set(e, f, v) : e)))
  const del = (k, i) => setP(o => set(o, k, o[k].filter((_, j) => j !== i)))
  function addSkill() {
    const q = add.trim().toLowerCase()
    const hit = all.find(s => s.name.toLowerCase() === q) || all.find(s => s.name.toLowerCase().startsWith(q)) || all.find(s => s.name.toLowerCase().includes(q))
    if (!hit || skills.some(s => s.skill_id === hit.id)) { setAdd(''); return }
    setSkills([...skills, { skill_id: hit.id, skill: hit.name, claimed_level: 2, confidence: 1, basis: ['added on review'], evidence: [], added: true }])
    setAdd('')
  }
  const projects = p.projects || [], certs = p.certifications || []
  const mins = skills.reduce((a, s) => a + (planBy[s.skill_id]?.minutes || 3), 0) + 5 * projects.length + certs.length
  const save = () => onSave({ ...p, skills }, skills.map(s => ({ skill_id: s.skill_id, claimed_level: s.claimed_level })))
  const how = s => planBy[s.skill_id]?.method || (s.added ? 'test' : 'test')

  return (
    <div className="rv-review">
      <h1>{t('rv.review.title')}</h1>
      <p className="lede" style={{ marginTop: -6 }}>{t('rv.review.lede')}</p>
      {p.meta?.method && <p className="note"><Icon n="file" size={14} /> {t.has('rv.method.' + p.meta.method) ? t('rv.method.' + p.meta.method) : p.meta.method}</p>}
      {(p.meta?.warnings || []).map(w => <div key={w} className="banner bad" style={{ marginBottom: 10 }}><Icon n="alert" /> {t('rv.warn.' + w)}</div>)}
      {(p.flags || []).filter(f => t.has('rv.flag.' + f)).map(f => <div key={f} className="note card" style={{ borderColor: 'var(--warn)' }}><Icon n="alert" size={16} /> {t('rv.flag.' + f)}</div>)}

      <div className="split">
        <aside className="split-side">
          <div className="card">
            <h3 style={{ marginTop: 0 }}>{t('rv.contact')}</h3>
            <p className="rv-private"><Icon n="lock" size={15} /> {t('rv.private')}</p>
            <div className="rv-grid">
              {['name', 'email', 'phone', 'location'].map(k => (
                <label key={k} className={'rv-field' + (k === 'email' ? ' full' : '')}>{t('rv.f.' + k)}
                  <input value={p.contact?.[k] || ''} onChange={e => setP(set(p, 'contact', set(p.contact || {}, k, e.target.value)))} /></label>))}
              <label className="rv-field full">{t('rv.f.headline')}<input value={p.headline || ''} onChange={e => setP(set(p, 'headline', e.target.value))} /></label>
            </div>
          </div>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>{t('rv.languages')}</h3>
            <div className="row">{(p.languages || []).map(l => (
              <span key={l} className="chip on">{l} <button className="rv-iconbtn" style={{ padding: 2, border: 0 }} aria-label={t('rv.remove')} onClick={() => setP(set(p, 'languages', p.languages.filter(x => x !== l)))}><Icon n="x" size={13} /></button></span>))}
              {!(p.languages || []).length && <span className="muted">{t('rv.none')}</span>}</div>
            <div className="rv-add"><input value={lang} placeholder={t('rv.langPh')} onChange={e => setLang(e.target.value)} onKeyDown={e => e.key === 'Enter' && lang.trim() && (setP(set(p, 'languages', [...(p.languages || []), lang.trim()])), setLang(''))} />
              <button className="btn sm ghost" disabled={!lang.trim()} onClick={() => { setP(set(p, 'languages', [...(p.languages || []), lang.trim()])); setLang('') }}>{t('rv.add')}</button></div>
          </div>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>{t('rv.links')}</h3>
            {(p.links || []).length ? (p.links || []).map((l, i) => (
              <div key={l.url} className="spread" style={{ padding: '4px 0' }}>
                <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><span className="tag">{l.kind}</span> {l.url.replace(/^https?:\/\//, '')}</span>
                <button className="rv-iconbtn" aria-label={t('rv.remove')} onClick={() => del('links', i)}><Icon n="x" size={14} /></button></div>))
              : <span className="muted">{t('rv.none')}</span>}
          </div>
        </aside>

        <div className="split-main">
          <div className="card">
            <div className="spread"><h3 style={{ margin: 0 }}>{t('rv.skills')}</h3><span className="muted">{skills.length}</span></div>
            <p className="note" style={{ margin: '4px 0 6px' }}>{t('rv.skillsSub')}</p>
            {!skills.length && <p className="muted">{t('rv.noSkills')}</p>}
            {skills.map((s, i) => (
              <div key={s.skill_id} className="rv-skill">
                <div style={{ minWidth: 0 }}>
                  <span className="rv-name">{s.skill}</span>{' '}
                  {s.confidence != null && !s.added && <span className="tag">{t('rv.sure', { p: t.pct(Math.round(s.confidence * 100)) })}</span>}
                  {(s.basis || []).map(b => <span key={b} className="tag">{basis(t, b)}</span>)}
                  {s.evidence?.[0] && <div className="rv-quote" title={s.evidence.map(e => e.line).join('\n')}>"{s.evidence[0].line}"</div>}
                  <div className="rv-how"><Icon n="check" size={13} /> {t('rv.how.' + how(s))}</div>
                </div>
                <div className="rv-side">
                  <div className="rv-levels" role="radiogroup" aria-label={t('rv.claimLevel')}>
                    {LEVELS.map(n => <button key={n} type="button" role="radio" aria-checked={s.claimed_level === n} className={s.claimed_level === n ? 'on' : ''}
                      onClick={() => setSkills(skills.map((x, j) => j === i ? { ...x, claimed_level: n } : x))}>{lv(n)}</button>)}
                  </div>
                  <button className="rv-iconbtn" aria-label={t('rv.remove')} onClick={() => setSkills(skills.filter((_, j) => j !== i))}><Icon n="x" size={15} /></button>
                </div>
              </div>))}
            <div className="rv-add">
              <input list="rv-skill-list" value={add} placeholder={t('rv.addPh')} onChange={e => setAdd(e.target.value)} onKeyDown={e => e.key === 'Enter' && addSkill()} />
              <datalist id="rv-skill-list">{all.map(s => <option key={s.id} value={s.name} />)}</datalist>
              <button className="btn sm" disabled={!add.trim()} onClick={addSkill}>{t('rv.addSkill')}</button>
            </div>
            {(p.other_skills || []).length > 0 && <p className="note" style={{ marginBottom: 0 }}>{t('rv.other')} {p.other_skills.join(', ')}</p>}
          </div>

          <Section title={t('rv.experience')} rows={p.experience} t={t}
            fields={['role', 'org', 'dates']} onChange={(i, f, v) => upd('experience', i, f, v)} onDel={i => del('experience', i)} />
          <Section title={t('rv.projects')} rows={projects} t={t} fields={['title']} onChange={(i, f, v) => upd('projects', i, f, v)} onDel={i => del('projects', i)}
            extra={(e, i) => <>{(e.links || []).length > 0 && <div className="note">{e.links.join('  ')}</div>}
              {(e.stack || []).length > 0 && <div className="row" style={{ marginTop: 4 }}>{e.stack.map(x => <span key={x} className="tag">{x}</span>)}</div>}
              <div className="rv-how"><Icon n="check" size={13} /> {t('rv.how.' + ((parsed.plan || []).filter(x => x.what === 'project')[i]?.method || 'defense'))}</div></>} />
          <Section title={t('rv.education')} rows={p.education} t={t} fields={['degree', 'institution', 'year']} onChange={(i, f, v) => upd('education', i, f, v)} onDel={i => del('education', i)} />
          <Section title={t('rv.certs')} rows={certs} t={t} fields={['name', 'issuer', 'id']} onChange={(i, f, v) => upd('certifications', i, f, v)} onDel={i => del('certifications', i)}
            extra={e => <div className="rv-how"><Icon n="check" size={13} /> {t('rv.how.' + (e.verify_link ? 'issuer_link' : 'upload'))}</div>} />
        </div>
      </div>

      <div className="rv-savebar">
        <div><b>{t('rv.whatChecked')}</b><p className="note">{t('rv.whatCheckedSub', { s: skills.length, p: projects.length, c: certs.length, m: mins })}</p></div>
        <div className="row">
          <button className="btn ghost" disabled={busy} onClick={onCancel}>{t('rv.cancel')}</button>
          <button className="btn" disabled={busy || !skills.length} onClick={save}><Icon n="shield" size={18} /> {busy ? t('rv.saving') : t('rv.save')}</button>
        </div>
      </div>
    </div>
  )
}

// backend basis text: fixed phrases, "stated level: strong", "2.4 years"
function basis(t, b) {
  if (t.has('rv.basis.' + b)) return t('rv.basis.' + b)
  let m = /^stated level: (\w+)$/.exec(b)
  if (m) { const n = { aware: 1, working: 2, strong: 3, expert: 4 }[m[1]]; return t('rv.basis.stated', { lv: n ? t('rv.lv.' + n) : m[1] }) }
  m = /^([\d.]+) years$/.exec(b)
  if (m) return t('rv.basis.years', { n: +m[1] })
  return b
}

function Section({ title, rows, fields, onChange, onDel, extra, t }) {
  rows = rows || []
  return (
    <div className="card">
      <div className="spread"><h3 style={{ margin: 0 }}>{title}</h3><span className="muted">{rows.length}</span></div>
      {!rows.length && <p className="muted" style={{ marginBottom: 0 }}>{t('rv.none')}</p>}
      {rows.map((e, i) => (
        <div key={i} className="rv-entry">
          <div className="spread" style={{ alignItems: 'flex-end' }}>
            <div className="rv-grid" style={{ flex: 1 }}>
              {fields.map(f => <label key={f} className="rv-field" style={fields.length === 1 ? { gridColumn: '1 / -1' } : undefined}>{t('rv.f.' + (f === 'name' ? 'title' : f))}
                <input value={e[f] || ''} onChange={ev => onChange(i, f, ev.target.value)} /></label>)}
            </div>
            <button className="rv-iconbtn" aria-label={t('rv.remove')} onClick={() => onDel(i)}><Icon n="x" size={15} /></button>
          </div>
          {(e.bullets || []).length > 0 && <ul className="rv-bul">{e.bullets.slice(0, 3).map((b, k) => <li key={k}>{b}</li>)}</ul>}
          {extra && extra(e, i)}
        </div>))}
    </div>
  )
}
