'use client'
// Job builder: 3 steps (Basics, Skills needed, Review and publish). Basics takes a title and an optional pasted job
// description; skills are suggested from them (POST /api/hire/jobs/suggest), which also picks the role template.
// Screening rules, score weights and proof settings have sensible defaults and sit under "More settings" on Review.
// Desktop: stepper on the left, live preview of the feed post on the right. Phone: one step per screen with a sticky
// Next. A new job or a draft is saved on every step;
// an open job is saved once, on Review, and if people already applied a change to skills, levels, must-haves or
// weights needs a reason (everyone is screened again and the change is logged).
// Props: { job } (null for a new job; the GET /api/hire/jobs/{id} shape when editing)
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useT } from '@/lib/i18n'
import { getMeta } from '@/lib/api'
import { Icon, SkelCard, useUI } from '@/components/ui'
import { PageHead } from '@/components/recruit/kit'
import { jobsApi, PROXY_KEYS } from '@/lib/api_jobs'
import SkillRow, { SkillSearch, ShareBar } from './SkillRow'
import ProxyWarning, { ImpactPreview, proxyValid } from './ProxyWarning'
import { JobStatus, placeText } from './JobCard'
import '../pipeline/pipeline.css'
import './jobs.css'

const STEPS = ['basics', 'skills', 'review']
const LAST = STEPS.length - 1
const WKEYS = ['skills', 'projects', 'certificates', 'interview']
const DEF_W = { skills: 50, projects: 25, certificates: 10, interview: 15 }
const LANGS = ['en', 'hi', 'kn']
const today = () => new Date().toISOString().slice(0, 10)
const KO_PRESETS = [
  { id: 'join', type: 'date', must: '' },
  { id: 'loc', type: 'bool', must: true },
  { id: 'hours', type: 'bool', must: true },
]

function fromJob(job, t) {
  const base = {
    title: '', kind: 'job', role_id: '', location: '', work_mode: '', openings: 1, pay: '', deadline: '', description: '',
    skills: [], weights: { ...DEF_W }, knockouts: [], proof: { ai_interview: true, langs: [...LANGS], project: 'optional', certificate: 'optional' },
    proxies: PROXY_KEYS.map(key => ({ key, on: false, value: null, reason: '' })),
  }
  if (!job) return base
  const px = Object.fromEntries((job.proxies || []).map(p => [p.key, p]))
  return {
    ...base, title: job.title || '', kind: job.kind || 'job', role_id: job.role_id || '', location: job.location || '', work_mode: job.work_mode || '',
    openings: job.openings || 1, pay: job.pay || '', deadline: (job.deadline || '').slice(0, 10), description: job.description || '',
    skills: (job.skills || []).map(s => ({ skill_id: s.skill_id, min_level: s.min_level, weight: s.weight || 3, must: !!s.must })),
    weights: { ...DEF_W, ...(job.weights || {}) }, knockouts: (job.knockouts || []).map(k => ({ ...k })),
    proof: { ...base.proof, ...(job.proof || {}) },
    proxies: PROXY_KEYS.map(key => px[key] ? { key, on: true, value: px[key].value, reason: px[key].reason || '', stored: px[key], dirty: false } : { key, on: false, value: null, reason: '' }),
  }
}

function criteria(f) {
  return JSON.stringify([[...f.skills].map(s => [s.skill_id, +s.min_level, +s.weight, !!s.must]).sort(), WKEYS.map(k => +f.weights[k])])
}

function payload(f, { forDraft } = {}) {
  const px = f.proxies.filter(p => p.on && proxyValid(p) && (!forDraft || (p.reason || '').trim().length >= 10 || (p.stored && !p.dirty)))
  return {
    title: f.title.trim(), kind: f.kind, role_id: f.role_id, location: f.location.trim(), work_mode: f.work_mode, openings: Number(f.openings) || 1,
    pay: f.pay.trim(), deadline: f.deadline || '', description: f.description.trim(),
    skills: f.skills.map(s => ({ skill_id: s.skill_id, min_level: +s.min_level, weight: +s.weight, must: !!s.must })),
    weights: Object.fromEntries(WKEYS.map(k => [k, Number(f.weights[k]) || 0])),
    knockouts: f.knockouts.filter(k => (k.q || '').trim() && (k.type !== 'date' || k.must)).map(k => ({ id: k.id, q: k.q.trim(), type: k.type, must: k.must })),
    proxies: px.map(p => ({ key: p.key, value: p.key === 'english' ? true : p.value, reason: p.stored && !p.dirty ? '' : (p.reason || '').trim() })),
    proof: f.proof,
  }
}

export default function Builder({ job }) {
  const t = useT(), router = useRouter()
  const { toast } = useUI()
  const [meta, setMeta] = useState(null)
  const [f, setF] = useState(() => fromJob(job, t))
  const [id, setId] = useState(job?.id || null)
  const [status, setStatus] = useState(job?.status || 'new')
  const [step, setStep] = useState(0)
  useEffect(() => {   // ?step=N survives a reload (read after mount so the server render matches)
    const s = Number(new URLSearchParams(window.location.search).get('step'))
    if (s >= 1 && s <= STEPS.length) setStep(s - 1)
  }, [])
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [saved, setSaved] = useState(job ? job.updated_at || '' : '')
  const [changeReason, setChangeReason] = useState('')
  const [impact, setImpact] = useState(null), [impLoading, setImpLoading] = useState(false)
  const orig = useRef(job ? criteria(fromJob(job, t)) : null)
  const applicants = job?.applicants || 0
  const live = status === 'open' || status === 'closed'

  useEffect(() => { getMeta().then(setMeta).catch(e => setErr(e.message)) }, [])
  const skillMap = useMemo(() => Object.fromEntries((meta?.skills || []).map(s => [s.id, s])), [meta])
  const role = useMemo(() => (meta?.roles || []).find(r => r.role_id === f.role_id), [meta, f.role_id])
  const nameOf = useCallback(sid => skillMap[sid]?.name || sid, [skillMap])
  const set = p => setF(x => ({ ...x, ...p }))

  // pool impact estimate when filters are on (debounced; aggregates only)
  const pxKey = JSON.stringify([f.skills, f.proxies.filter(p => p.on && proxyValid(p)).map(p => [p.key, p.value]), f.role_id])
  useEffect(() => {
    const on = f.proxies.filter(p => p.on && proxyValid(p))
    if (step !== 2 || !on.length || !f.role_id) { if (!on.length) setImpact(null); return }
    setImpLoading(true)
    const h = setTimeout(() => {
      jobsApi.impact({ role_id: f.role_id, skills: f.skills.length ? f.skills : null, proxies: on.map(p => ({ key: p.key, value: p.key === 'english' ? true : p.value })) })
        .then(setImpact).catch(() => setImpact(null)).finally(() => setImpLoading(false))
    }, 450)
    return () => clearTimeout(h)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pxKey, step])

  function pickRole(rid) {
    const r = (meta?.roles || []).find(x => x.role_id === rid)
    set({ role_id: rid, skills: r ? r.required_skills.map(s => ({ skill_id: s.skill_id, min_level: s.min_level, weight: 3, must: false })) : [] })
  }

  // suggested role and skills from the title and the pasted description. force: replace skills already picked.
  const [sug, setSug] = useState(null), [sugBusy, setSugBusy] = useState(false), [moreOpen, setMoreOpen] = useState(false)
  function openMore() { setMoreOpen(true); setTimeout(() => document.getElementById('pj-more')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50) }
  async function suggest(force) {
    if (!f.title.trim() && !f.description.trim()) return
    if (live && applicants > 0 && !force) return
    setSugBusy(true)
    try {
      const r = await jobsApi.suggest({ title: f.title, description: f.description })
      setSug(r)
      const n = { ...f }
      if (!(live && applicants > 0)) n.role_id = r.role_id
      if (force || !f.skills.length) n.skills = r.skills.map(s => ({ skill_id: s.skill_id, min_level: s.min_level, weight: 3, must: false }))
      setF(n)
      return n
    } catch (e) { setErr(e.message) } finally { setSugBusy(false) }
  }

  // validation, per step
  const sum = WKEYS.reduce((a, k) => a + (Number(f.weights[k]) || 0), 0)
  const problems = useMemo(() => {
    const p = [[], [], []]   // basics, skills, review (rules and proof settings live on review)
    if (!f.role_id && !f.title.trim()) p[0].push(t('rs.p.vTitle'))
    else if (!f.role_id) p[2].push(t('rj.v.role'))
    if (!(Number(f.openings) >= 1 && Number(f.openings) <= 500)) p[0].push(t('rj.v.openings'))
    if (f.deadline && f.deadline < today() && status !== 'closed') p[0].push(t('rj.v.deadline'))
    if (!f.skills.length) p[1].push(t('rj.v.skills'))
    if (sum !== 100) p[2].push(t('rj.v.weights', { n: sum }))
    for (const x of f.proxies.filter(x => x.on)) {
      if (!proxyValid(x)) p[2].push(t('rj.v.pxValue', { k: t('rj.px.k.' + x.key) }))
      else if (!(x.stored && !x.dirty) && (x.reason || '').trim().length < 10) p[2].push(t('rj.v.pxReason', { k: t('rj.px.k.' + x.key) }))
    }
    for (const k of f.knockouts) {
      if (!(k.q || '').trim()) p[2].push(t('rj.v.koText'))
      else if (k.type === 'date' && !k.must) p[2].push(t('rj.v.koDate'))
    }
    if (!f.proof.langs?.length) p[2].push(t('rj.v.langs'))
    return p
  }, [f, sum, t, status])
  const allProblems = problems.flat()
  const critChanged = orig.current != null && criteria(f) !== orig.current
  const needReason = live && applicants > 0 && critChanged

  async function save({ publish } = {}, form = f) {
    const f = form
    setBusy(true); setErr('')
    try {
      let r
      if (!id) {
        r = await jobsApi.create({ ...payload(f, { forDraft: !publish }), publish: !!publish })
        setId(r.id); setStatus(r.status)
        window.history.replaceState(null, '', `/r/jobs/edit?id=${r.id}&step=${step + 1}`)
      } else {
        r = await jobsApi.patch(id, { ...payload(f, { forDraft: status === 'draft' && !publish }), ...(publish ? { publish: true } : {}),
          ...(needReason ? { change_reason: changeReason.trim() } : {}) })
        setStatus(r.status)
      }
      orig.current = criteria(f)
      setSaved(new Date().toISOString())
      return r
    } catch (e) { setErr(e.message); throw e } finally { setBusy(false) }
  }

  function go(n) {
    setErr('')
    setStep(n)
    if (typeof window !== 'undefined') {
      const u = new URL(window.location.href); u.searchParams.set('step', String(n + 1)); window.history.replaceState(null, '', u.pathname + u.search)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }
  async function next() {
    if (problems[step].length) { setErr(problems[step][0]); return }
    let cur = f
    if (step === 0 && (!f.role_id || !f.skills.length) && (f.title.trim() || f.description.trim())) cur = (await suggest(false)) || f
    if (!live && cur.role_id) { try { await save({}, cur) } catch { return } }
    go(Math.min(LAST, step + 1))
  }
  async function publish() {
    try { const r = await save({ publish: true }); toast(t('rj.b.publishedToast')); router.push(`/r/job?id=${r.id}`) } catch { /* shown */ }
  }
  async function saveDraft() {
    try { await save(); toast(t('rj.b.draftToast')); router.push('/r/jobs?status=draft') } catch { /* shown */ }
  }
  async function saveLive() {
    try {
      const r = await save()
      toast(r.rescreened ? t('rj.b.savedRescreen', { n: r.rescreened }) : t('rj.b.savedToast'))
      router.push(`/r/job?id=${r.id}&tab=settings`)
    } catch { /* shown */ }
  }

  if (!meta) return err ? <p className="bad-t">{err}</p> : <><SkelCard /><SkelCard /></>

  const chosen = new Set(f.skills.map(s => s.skill_id))
  const roles = [...(meta.roles || [])].sort((a, b) => a.title.localeCompare(b.title))
  const est = Object.fromEntries((impact?.warnings || []).map(w => [w.key, w]))
  const title = job ? t('rj.b.editTitle') : t('rj.b.newTitle')

  const panes = [
    // 1 basics
    <div key="b">
      <h2>{t('rs.p.basics')}</h2><p className="muted">{t('rs.p.basicsSub')}</p>
      <div className="pj-field">
        <label className="lbl" htmlFor="pj-title">{t('rs.p.title')}</label>
        <input id="pj-title" value={f.title} maxLength={140} onChange={e => set({ title: e.target.value })} onBlur={() => !f.skills.length && suggest(false)}
          placeholder={t('rs.p.titlePh')} />
      </div>
      <div className="cap">{t('rj.b.kind')}</div>
      <div className="pj-opts" role="radiogroup" aria-label={t('rj.b.kind')}>
        {['job', 'internship'].map(k => <button key={k} type="button" role="radio" aria-checked={f.kind === k} className={'pj-opt' + (f.kind === k ? ' on' : '')} onClick={() => set({ kind: k })}>{t('rj.kind.' + k)}</button>)}
      </div>
      <div className="pj-grid2">
        <div className="pj-field">
          <label className="lbl" htmlFor="pj-loc">{t('rj.b.location')}</label>
          <input id="pj-loc" value={f.location} maxLength={80} onChange={e => set({ location: e.target.value })} placeholder={t('rj.b.locationPh')} />
        </div>
        <div className="pj-field">
          <div className="lbl">{t('rj.b.mode')}</div>
          <div className="pj-opts" role="radiogroup" aria-label={t('rj.b.mode')}>
            {['onsite', 'hybrid', 'remote'].map(k => <button key={k} type="button" role="radio" aria-checked={f.work_mode === k} className={'pj-opt' + (f.work_mode === k ? ' on' : '')}
              onClick={() => set({ work_mode: f.work_mode === k ? '' : k })}>{t('rj.mode.' + k)}</button>)}
          </div>
        </div>
        <div className="pj-field">
          <label className="lbl" htmlFor="pj-open">{t('rj.b.openings')}</label>
          <input id="pj-open" type="number" min={1} max={500} value={f.openings} onChange={e => set({ openings: e.target.value })} />
        </div>
        <div className="pj-field">
          <label className="lbl" htmlFor="pj-pay">{f.kind === 'internship' ? t('rj.b.stipend') : t('rj.b.pay')}</label>
          <input id="pj-pay" value={f.pay} maxLength={60} onChange={e => set({ pay: e.target.value })} placeholder={t('rj.b.payPh')} />
        </div>
        <div className="pj-field">
          <label className="lbl" htmlFor="pj-dl">{t('rj.b.deadline')}</label>
          <input id="pj-dl" type="date" value={f.deadline} min={today()} onChange={e => set({ deadline: e.target.value })} />
          <div className="note">{t('rj.b.deadlineNote')}</div>
        </div>
      </div>
      <div className="spread" style={{ marginTop: 10 }}>
        <label className="lbl" htmlFor="pj-desc" style={{ margin: 0 }}>{t('rs.p.desc')}</label>
        {role?.jd_text && !f.description && <button type="button" className="btn ghost sm" onClick={() => set({ description: role.jd_text })}>{t('rj.b.fill')}</button>}
      </div>
      <textarea id="pj-desc" style={{ minHeight: 120, marginTop: 6 }} value={f.description} maxLength={4000} onChange={e => set({ description: e.target.value })} placeholder={t('rs.p.descPh')} />
      {f.description.trim().length > 20 && <button type="button" className="btn ghost sm" style={{ marginTop: 6 }} disabled={sugBusy} onClick={() => suggest(true)}>
        <Icon n="sparkles" size={15} /> {t('rs.p.fillSkills')}</button>}
    </div>,

    // 2 skills
    <div key="s">
      <h2>{t('rs.p.skills')}</h2><p className="muted">{t('rs.p.skillsSub')}</p>
      {sug && <p className="pj-rule"><Icon n="sparkles" size={16} /><span>{sug.found.length ? t('rs.p.found', { s: sug.found.slice(0, 6).join(', ') }) : t('rs.p.fromRole', { r: sug.role_title })}</span></p>}
      {!f.skills.length && <div className="row" style={{ gap: 8, margin: '6px 0 10px' }}>
        <button type="button" className="btn" disabled={sugBusy || (!f.title.trim() && !f.description.trim())} onClick={() => suggest(true)}><Icon n="sparkles" size={15} /> {t('rs.p.suggest')}</button></div>}
      {f.skills.map((s, i) => <SkillRow key={s.skill_id} s={s} name={nameOf(s.skill_id)}
        onChange={p => set({ skills: f.skills.map((x, j) => (j === i ? { ...x, ...p } : x)) })}
        onRemove={() => set({ skills: f.skills.filter((_, j) => j !== i) })} />)}
      {f.skills.length < 12 && <SkillSearch skills={meta.skills || []} chosen={chosen} onAdd={sid => set({ skills: [...f.skills, { skill_id: sid, min_level: 2, weight: 3, must: false }] })} />}
      {f.skills.length > 0 && <ShareBar rows={f.skills} nameOf={nameOf} />}
      <div className="pj-rule"><Icon n="shield" size={16} /><span>{t('rj.b.mustRule')}</span></div>
      {needReason && <div className="pj-rule"><Icon n="alert" size={16} /><span>{t('rj.b.critWarn', { n: applicants })}</span></div>}
      <div className="pj-field" style={{ marginTop: 14 }}>
        <label className="lbl" htmlFor="pj-role">{t('rs.p.role')}</label>
        <select id="pj-role" value={f.role_id} onChange={e => pickRole(e.target.value)} disabled={live && applicants > 0}>
          <option value="">{t('rj.b.rolePick')}</option>
          {roles.map(r => <option key={r.role_id} value={r.role_id}>{r.title}</option>)}
        </select>
        <div className="note">{live && applicants > 0 ? t('rj.b.roleLocked') : t('rs.p.roleNote')}</div>
      </div>
    </div>,

    // more settings, shown inside Review: screening rules
    <div key="r">
      <h3>{t('rj.step.rules')}</h3><p className="muted">{t('rj.b.rulesSub')}</p>
      <section className="pj-sec">
        <h3>{t('rj.ko.title')}</h3><p className="muted">{t('rj.ko.sub')}</p>
        {KO_PRESETS.map(p => {
          const k = f.knockouts.find(x => x.id === p.id)
          const toggle = on => set({ knockouts: on ? [...f.knockouts, { ...p, q: t('rj.ko.q.' + p.id) }] : f.knockouts.filter(x => x.id !== p.id) })
          return <div key={p.id} className={'pj-ko' + (k ? ' on' : '')}>
            <input type="checkbox" className="pj-check" checked={!!k} onChange={e => toggle(e.target.checked)} aria-label={t('rj.ko.q.' + p.id)} />
            <div className="pj-ko-q">
              {k ? <input type="text" value={k.q} maxLength={160} onChange={e => set({ knockouts: f.knockouts.map(x => (x.id === p.id ? { ...x, q: e.target.value } : x)) })} aria-label={t('rj.ko.qLabel')} />
                : <span>{t('rj.ko.q.' + p.id)}</span>}
            </div>
            {k && p.type === 'date' ? <input type="date" value={k.must || ''} min={today()} onChange={e => set({ knockouts: f.knockouts.map(x => (x.id === p.id ? { ...x, must: e.target.value } : x)) })} aria-label={t('rj.ko.date')} />
              : <span className="pj-count">{k ? t('rj.ko.yesNeeded') : ''}</span>}
          </div>
        })}
        {f.knockouts.filter(k => !KO_PRESETS.some(p => p.id === k.id)).map(k => (
          <div key={k.id} className="pj-ko on">
            <span className="pj-count">{t('rj.ko.custom')}</span>
            <input type="text" value={k.q} maxLength={160} onChange={e => set({ knockouts: f.knockouts.map(x => (x.id === k.id ? { ...x, q: e.target.value } : x)) })} placeholder={t('rj.ko.customPh')} aria-label={t('rj.ko.qLabel')} />
            <button type="button" className="pj-rm" onClick={() => set({ knockouts: f.knockouts.filter(x => x.id !== k.id) })} aria-label={t('rj.b.remove', { s: k.q })}><Icon n="x" size={16} /></button>
          </div>))}
        {f.knockouts.length < 6 && <button type="button" className="btn ghost sm" style={{ marginTop: 8 }} onClick={() => set({ knockouts: [...f.knockouts, { id: 'q' + Date.now().toString(36).slice(-5), q: '', type: 'bool', must: true }] })}>{t('rj.ko.add')}</button>}
        <p className="note">{t('rj.ko.rule')}</p>
      </section>

      <section className="pj-sec">
        <h3>{t('rj.px.title')}</h3><p className="muted">{t('rj.px.sub')}</p>
        {f.proxies.map((p, i) => <ProxyWarning key={p.key} p={p} est={est[p.key]} stored={p.stored}
          onChange={ch => set({ proxies: f.proxies.map((x, j) => {
            if (j !== i) return x
            const n = { ...x, ...ch }
            if (x.stored && ('value' in ch) && JSON.stringify(ch.value) !== JSON.stringify(x.stored.value)) { n.dirty = true; if (!('reason' in ch)) n.reason = '' }
            if (x.stored && 'reason' in ch) n.dirty = true
            return n
          }) })} />)}
        {f.proxies.some(p => p.on) && <div style={{ marginTop: 10 }}><ImpactPreview data={impact} loading={impLoading} /></div>}
      </section>

      <section className="pj-sec">
        <h3>{t('rj.w.title')}</h3><p className="muted">{t('rj.w.sub')}</p>
        <div className="pj-weights">
          {WKEYS.map(k => <div key={k} className="pj-w">
            <label htmlFor={'pj-w-' + k}>{t('rj.w.' + k)}</label>
            <input id={'pj-w-' + k} type="number" min={0} max={100} value={f.weights[k]} onChange={e => set({ weights: { ...f.weights, [k]: e.target.value } })} />
          </div>)}
        </div>
        <div className={'pj-wsum' + (sum !== 100 ? ' bad' : '')}>
          <span>{t('rj.w.sum', { n: sum })}</span>
          <button type="button" className="btn ghost sm" onClick={() => set({ weights: { ...DEF_W } })}>{t('rj.w.reset')}</button>
        </div>
        {job && job.can && !job.can.weights && <p className="note">{t('rj.w.adminOnly')}</p>}
      </section>
    </div>,

    // more settings, shown inside Review: proof
    <div key="p">
      <h3>{t('rj.step.proof')}</h3><p className="muted">{t('rj.b.proofSub')}</p>
      <section className="pj-sec">
        <h3>{t('rj.pf.ai')}</h3><p className="muted">{t('rj.pf.aiSub')}</p>
        <div className="pj-opts">
          {[true, false].map(v => <button key={String(v)} type="button" className={'pj-opt' + (f.proof.ai_interview === v ? ' on' : '')} aria-pressed={f.proof.ai_interview === v}
            onClick={() => set({ proof: { ...f.proof, ai_interview: v } })}>{v ? t('rj.pf.on') : t('rj.pf.off')}</button>)}
        </div>
        {!f.proof.ai_interview && <p className="note">{t('rj.pf.offNote')}</p>}
        <div className="lbl">{t('rj.pf.langs')}</div>
        <div className="pj-opts">
          {LANGS.map(l => { const on = f.proof.langs.includes(l); return <button key={l} type="button" className={'pj-opt' + (on ? ' on' : '')} aria-pressed={on}
            onClick={() => set({ proof: { ...f.proof, langs: on ? f.proof.langs.filter(x => x !== l) : [...f.proof.langs, l] } })}>{t('rj.lang.' + l)}</button> })}
        </div>
      </section>
      <section className="pj-sec">
        <h3>{t('rj.pf.project')}</h3>
        <div className="pj-opts">
          {['optional', 'required'].map(v => <button key={v} type="button" className={'pj-opt' + (f.proof.project === v ? ' on' : '')} aria-pressed={f.proof.project === v}
            onClick={() => set({ proof: { ...f.proof, project: v } })}>{t('rj.pf.' + v)}</button>)}
        </div>
        <h3 style={{ marginTop: 14 }}>{t('rj.pf.cert')}</h3>
        <div className="pj-opts">
          {['optional', 'required'].map(v => <button key={v} type="button" className={'pj-opt' + (f.proof.certificate === v ? ' on' : '')} aria-pressed={f.proof.certificate === v}
            onClick={() => set({ proof: { ...f.proof, certificate: v } })}>{t('rj.pf.' + v)}</button>)}
        </div>
        <p className="note">{t('rj.pf.reqNote')}</p>
      </section>
      <section className="pj-sec">
        <div className="pj-lock"><Icon n="lock" size={18} /><span><b>{t('rj.pf.blind')}</b><br />{t('rj.pf.blindBody')}</span></div>
      </section>
    </div>,

    // 3 review
    <div key="v">
      <h2>{t('rs.p.review')}</h2><p className="muted">{live ? t('rj.b.reviewSubLive') : t('rj.b.reviewSub')}</p>
      {allProblems.length > 0 && <div className="pj-miss" role="alert"><b>{t('rj.b.missing')}</b><ul>{allProblems.map((p, i) => <li key={i}>{p}</li>)}</ul></div>}
      <div className="pj-review">
        <div className="card"><h3>{t('rj.step.basics')}<button type="button" className="btn ghost sm" onClick={() => go(0)}>{t('rj.b.change')}</button></h3>
          <dl className="pj-kv">
            <dt>{t('rj.b.title')}</dt><dd>{f.title || role?.title || '-'}</dd>
            <dt>{t('rj.b.kind')}</dt><dd>{t('rj.kind.' + f.kind)}</dd>
            <dt>{t('rj.b.location')}</dt><dd>{placeText(t, f)}</dd>
            <dt>{t('rj.b.openings')}</dt><dd>{f.openings}</dd>
            <dt>{f.kind === 'internship' ? t('rj.b.stipend') : t('rj.b.pay')}</dt><dd>{f.pay || '-'}</dd>
            <dt>{t('rj.b.deadline')}</dt><dd>{f.deadline ? t.date(f.deadline) : t('rj.b.noDeadline')}</dd>
          </dl></div>
        <div className="card"><h3>{t('rj.step.skills')}<button type="button" className="btn ghost sm" onClick={() => go(1)}>{t('rj.b.change')}</button></h3>
          {f.skills.length ? <ShareBar rows={f.skills} nameOf={nameOf} /> : <p className="muted">-</p>}
          <p className="muted" style={{ fontSize: 13.5, margin: '6px 0 0' }}>{f.skills.map(s => `${nameOf(s.skill_id)} ${s.min_level}+${s.must ? ' (' + t('rj.b.must') + ')' : ''}`).join(', ')}</p></div>
        <div className="card"><h3>{t('rj.step.rules')}<button type="button" className="btn ghost sm" onClick={() => openMore()}>{t('rj.b.change')}</button></h3>
          <dl className="pj-kv">
            <dt>{t('rj.w.title')}</dt><dd>{WKEYS.map(k => `${t('rj.w.' + k)} ${f.weights[k]}`).join(', ')}</dd>
            <dt>{t('rj.ko.title')}</dt><dd>{f.knockouts.length ? f.knockouts.map(k => k.q).join('; ') : t('rj.b.none')}</dd>
            <dt>{t('rj.px.title')}</dt><dd>{f.proxies.some(p => p.on) ? f.proxies.filter(p => p.on).map(p => t('rj.px.k.' + p.key)).join(', ') : t('rj.px.noneOn')}</dd>
          </dl>
          {f.proxies.filter(p => p.on).map(p => <div key={p.key} className="pj-px"><b>{t('rj.px.k.' + p.key)}</b>: {p.reason || '-'}</div>)}</div>
        <div className="card"><h3>{t('rj.step.proof')}<button type="button" className="btn ghost sm" onClick={() => openMore()}>{t('rj.b.change')}</button></h3>
          <dl className="pj-kv">
            <dt>{t('rj.pf.ai')}</dt><dd>{f.proof.ai_interview ? t('rj.pf.on') : t('rj.pf.off')} ({f.proof.langs.map(l => t('rj.lang.' + l)).join(', ')})</dd>
            <dt>{t('rj.pf.project')}</dt><dd>{t('rj.pf.' + f.proof.project)}</dd>
            <dt>{t('rj.pf.cert')}</dt><dd>{t('rj.pf.' + f.proof.certificate)}</dd>
            <dt>{t('rj.pf.blind')}</dt><dd>{t('rj.pf.lockedOn')}</dd>
          </dl></div>
        {needReason && <div className="card" style={{ borderColor: 'var(--warn)' }}>
          <h3>{t('rj.b.reasonTitle')}</h3>
          <p className="muted" style={{ marginTop: 0, fontSize: 13.5 }}>{t('rj.b.critWarn', { n: applicants })}</p>
          <textarea style={{ minHeight: 60 }} value={changeReason} maxLength={400} onChange={e => setChangeReason(e.target.value)} placeholder={t('rj.b.reasonPh')} aria-label={t('rj.b.reasonTitle')} />
        </div>}
      </div>
    </div>,
  ]

  const post = (
    <aside className="pj-preview" aria-label={t('rj.b.preview')}>
      <div className="kicker">{t('rj.b.preview')}</div>
      <div className="pj-post">
        <span className="pj-kind">{t('rj.kind.' + f.kind)}</span>
        <h4>{f.title || role?.title || t('rj.b.titlePh')}</h4>
        <div className="muted">{[job?.org, placeText(t, f)].filter(Boolean).join(', ')}</div>
        {(f.pay || f.deadline) && <div className="muted">{[f.pay, f.deadline && t('rj.job.deadline', { d: t.date(f.deadline) })].filter(Boolean).join('. ')}</div>}
        {f.description && <p>{f.description}</p>}
        <div className="pj-post-sk">{f.skills.map(s => <span key={s.skill_id} className={s.must ? 'm' : ''}>{nameOf(s.skill_id)} {s.min_level}+</span>)}</div>
        <p className="note" style={{ marginBottom: 0 }}>{t('rj.b.previewNote')}</p>
      </div>
    </aside>
  )

  return (
    <div className="rx-wide">
      <Link href={job ? (live ? `/r/job?id=${job.id}&tab=settings` : '/r/jobs?status=draft') : '/r/jobs'} className="pj-back"><Icon n="back" size={16} /> {job && live ? job.title : t('rj.jobs')}</Link>
      <PageHead title={title} sub={id ? <span className="row" style={{ gap: 8 }}><JobStatus status={status === 'new' ? 'draft' : status} />
        {saved && <span className="pj-saved">{t('rj.b.saved', { d: t.dateTime(saved) })}</span>}</span> : t('rs.p.newSub')} />
      <div className="pj-build">
        <nav className="pj-steps" aria-label={t('rj.b.steps')}>
          {STEPS.map((s, i) => <button key={s} type="button" className={'pj-step' + (i === step ? ' on' : '') + (i < step && !problems[i].length ? ' done' : '') + (problems[i].length && i < step ? ' bad' : '')}
            aria-current={i === step ? 'step' : undefined} onClick={() => go(i)}><i>{i + 1}</i>{t('rs.p.' + s)}</button>)}
        </nav>
        <div className="pj-pane">
          <div className="pj-mobstep">{t('rj.b.stepOf', { n: step + 1, m: STEPS.length })}: {t('rs.p.' + STEPS[step])}</div>
          {step < 2 ? panes[step] : <>
            {panes[4]}
            <details className="pj-more" id="pj-more" open={moreOpen || problems[2].some(x => x !== t('rj.v.role'))} onToggle={e => setMoreOpen(e.currentTarget.open)}>
              <summary>{t('rs.p.more')}<small>{t('rs.p.moreSub')}</small></summary>
              {panes[2]}{panes[3]}
            </details>
          </>}
          {err && <p className="bad-t" role="alert">{err}</p>}
          <div className="pj-nav">
            {step > 0 ? <button type="button" className="btn ghost" onClick={() => go(step - 1)}>{t('rj.b.back')}</button> : <span />}
            {step < LAST && <button type="button" className="btn" disabled={busy} onClick={next}>{t('rj.b.next')}</button>}
            {step === LAST && !live && <span className="row" style={{ gap: 8 }}>
              <button type="button" className="btn ghost" disabled={busy || !f.role_id} onClick={saveDraft}>{t('rj.b.saveDraft')}</button>
              <button type="button" className="btn" disabled={busy || allProblems.length > 0} onClick={publish}>{t('rj.b.publish')}</button>
            </span>}
            {step === LAST && live && <button type="button" className="btn" disabled={busy || allProblems.length > 0 || (needReason && changeReason.trim().length < 5)} onClick={saveLive}>{t('rj.b.saveChanges')}</button>}
          </div>
        </div>
        {post}
      </div>
    </div>
  )
}
