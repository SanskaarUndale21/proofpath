'use client'
// Discover: people who have not applied, found by proven ability. Filters live in the URL so a search can be shared,
// saved with an alert and reopened. Cards are blind (alias only).
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useT } from '@/lib/i18n'
import { Empty, Icon, LevelDots, Sheet, SkelCard } from '@/components/ui'
import { ErrorState } from '@/components/recruit/kit'
import { activeFilters, paramsToQuery, queryToParams, talent } from '@/lib/api_talent'
import FilterPanel from './FilterPanel'
import InviteSheet from './InviteSheet'
import AddToPoolSheet from './AddToPoolSheet'
import SaveSearchSheet from './SaveSearchSheet'
import { TalentCard, useMeta } from './parts'
import Spotlight from './Spotlight'
import './talent.css'

function CompareSheet({ open, onClose, cards }) {
  const t = useT()
  const ids = [...new Set(cards.flatMap(c => (c.skills?.length ? c.skills : c.top || []).map(s => s.skill_id)))]
  const nameOf = id => t.p(cards.flatMap(c => [...(c.skills || []), ...(c.top || [])]).find(s => s.skill_id === id)?.name || id)
  const get = (c, id) => [...(c.skills || []), ...(c.top || [])].find(s => s.skill_id === id)
  const ms = cards.map(c => c.match).filter(x => x != null)
  const close = ms.length >= 2 && Math.max(...ms) - Math.min(...ms) <= 5
  return (
    <Sheet open={open} onClose={onClose} title={t('rtl.cmp.title')}>
      <div className="ptl-sheet">
        <h2>{t('rtl.cmp.title')}</h2>
        {close && <div className="ptl-warn"><b>{t('rtl.cmp.noDiff')}</b>{t('rtl.cmp.noDiffBody')}</div>}
        <div style={{ overflowX: 'auto' }}>
          <table className="ptl-heat" style={{ borderSpacing: 0 }}>
            <thead><tr><th>{t('rtl.cmp.row')}</th>{cards.map(c => <th key={c.alias}>{c.alias}</th>)}</tr></thead>
            <tbody>
              <tr><td>{t('rtl.card.match')}</td>{cards.map(c => <td key={c.alias} style={{ textAlign: 'center' }}><b>{c.match != null ? c.match + '%' : '-'}</b></td>)}</tr>
              {ids.map(id => <tr key={id}><td>{nameOf(id)}</td>{cards.map(c => { const s = get(c, id); return <td key={c.alias} style={{ textAlign: 'center' }}>
                <LevelDots level={s?.level || 0} need={s?.need || undefined} />{s?.confidence && <div className="note">{t('rtl.conf.' + s.confidence)}</div>}</td> })}</tr>)}
              <tr><td>{t('rtl.cmp.growth')}</td>{cards.map(c => <td key={c.alias} style={{ textAlign: 'center' }}>{c.growth > 0 ? '+' + c.growth : '0'}</td>)}</tr>
              <tr><td>{t('rtl.card.signed')}</td>{cards.map(c => <td key={c.alias} style={{ textAlign: 'center' }}>{c.signed ? t('rtl.yes') : t('rtl.no')}</td>)}</tr>
              <tr><td>{t('rtl.card.identity')}</td>{cards.map(c => <td key={c.alias} style={{ textAlign: 'center' }}>{c.identity_checked ? t('rtl.yes') : t('rtl.no')}</td>)}</tr>
              <tr><td>{t('rtl.card.defended')}</td>{cards.map(c => <td key={c.alias} style={{ textAlign: 'center' }}>{c.project?.defended ? t('rtl.yes') : t('rtl.no')}</td>)}</tr>
            </tbody>
          </table>
        </div>
        <p className="note">{t('rtl.cmp.help')}</p>
      </div>
    </Sheet>
  )
}

export default function DiscoverView() {
  const t = useT(), router = useRouter(), params = useSearchParams()
  const meta = useMeta()
  const [opts, setOpts] = useState(null)
  const [q, setQ] = useState(() => paramsToQuery(params))
  const [text, setText] = useState(q.need_text || '')
  const [res, setRes] = useState(null), [err, setErr] = useState(null), [busy, setBusy] = useState(false)
  const [sel, setSel] = useState([]), [mob, setMob] = useState(false)
  const [inv, setInv] = useState(null), [pool, setPool] = useState(null), [save, setSave] = useState(false), [cmp, setCmp] = useState(false)
  const seq = useRef(0)
  const [tick, setTick] = useState(0)
  useEffect(() => { talent.options().then(setOpts).catch(() => {}) }, [])

  const key = JSON.stringify(q)
  useEffect(() => {
    const p = queryToParams(q)
    p.set('tab', 'discover')
    router.replace('/r/talent?' + p.toString(), { scroll: false })
    const n = ++seq.current
    setBusy(true); setErr(null)
    const h = setTimeout(() => {
      talent.search({ ...q, limit: 60 }).then(r => { if (n === seq.current) { setRes(r); setSel(s => s.filter(a => r.items.some(i => i.alias === a))) } },
        e => { if (n === seq.current) setErr(e) }).finally(() => n === seq.current && setBusy(false))
    }, 250)
    return () => clearTimeout(h)
  }, [key, tick]) // eslint-disable-line react-hooks/exhaustive-deps

  const byAlias = useMemo(() => Object.fromEntries((res?.items || []).map(c => [c.alias, c])), [res])
  const pick = c => setSel(s => s.includes(c.alias) ? s.filter(x => x !== c.alias) : [...s, c.alias])
  const nf = activeFilters(q)
  const hasNeed = !!(q.skills?.length || q.job_id || q.need_text)
  const jobTitle = opts?.jobs?.find(j => j.id === q.job_id)?.title
  const suggest = q.need_text || jobTitle || (res?.parsed?.skills || []).map(s => `${s.name} ${s.min_level}+`).join(', ')
  const reset = () => { setText(''); setQ({ skills: [], languages: [] }) }
  const panel = <FilterPanel q={q} onChange={setQ} opts={opts} meta={meta} onReset={reset} />

  return (
    <>
      <form className="ptl-need" onSubmit={e => { e.preventDefault(); setQ({ ...q, need_text: text.trim() || undefined }) }}>
        <textarea value={text} onChange={e => setText(e.target.value)} placeholder={t('rtl.d.needPh')} aria-label={t('rtl.d.need')}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); setQ({ ...q, need_text: text.trim() || undefined }) } }} />
        <button className="btn" type="submit"><Icon n="search" size={18} /> {t('rtl.d.find')}</button>
      </form>
      {res?.parsed?.from_text && <div className="ptl-read"><span>{t('rtl.d.readAs')}</span>
        {res.parsed.skills.map(s => <span key={s.skill_id} className="ptl-tag up">{t.p(s.name)} {s.min_level}+</span>)}
        {res.parsed.languages.map(l => <span key={l} className="ptl-tag">{t.p(l)}</span>)}
        <button className="linkbtn" type="button" onClick={() => { setText(''); setQ({ ...q, need_text: undefined, skills: [...(q.skills || []),
          ...res.parsed.skills.filter(s => !(q.skills || []).find(x => x.skill_id === s.skill_id)).map(s => ({ skill_id: s.skill_id, min_level: s.min_level }))],
          languages: [...new Set([...(q.languages || []), ...res.parsed.languages])] }) }}>{t('rtl.d.editFilters')}</button></div>}

      <div className="ptl-layout" style={{ marginTop: 12 }}>
        <aside className="ptl-rail" aria-label={t('rtl.f.title')}>{panel}</aside>
        <section style={{ minWidth: 0 }}>
          <div className="ptl-bar">
            <div className="ptl-count" aria-live="polite">{res ? t('rtl.d.count', { n: res.total }) : t('r.kit.loading')}
              {res && res.items.length < res.total && <small>{t('rtl.d.showing', { n: res.items.length })}</small>}</div>
            <div className="row">
              <button className="btn sm ghost ptl-mob" onClick={() => setMob(true)}><Icon n="list" size={16} /> {t('rtl.d.filters', { n: nf + (q.skills?.length || 0) })}</button>
              <button className="btn sm" disabled={!hasNeed} title={hasNeed ? '' : t('rtl.d.saveNeed')} onClick={() => setSave(true)}><Icon n="star" size={16} /> {t('rtl.d.save')}</button>
            </div>
          </div>
          {res && <div className="ptl-note">{t('rtl.d.invLeft', { n: res.invites.left, m: res.invites.limit })}</div>}
          {res?.no_proof_yet_for?.length > 0 && <div className="ptl-note warn">{t('rtl.d.noProof', { s: res.no_proof_yet_for.map(x => t.p(x)).join(', ') })}</div>}
          {!hasNeed && <div className="ptl-panel" style={{ marginBottom: 12 }}>
            <b>{t('rtl.d.startTitle')}</b>
            <p className="muted" style={{ margin: '4px 0 8px' }}>{t('rtl.d.startBody')}</p>
            <div className="ptl-chips">
              {(opts?.jobs || []).map(j => <button key={j.id} className="ptl-chip" onClick={() => setQ({ ...q, job_id: j.id })}><Icon n="brief" size={14} /> {j.title}</button>)}
              {(opts?.templates || []).slice(0, 4).map(x => x.q && <button key={x.id} className="ptl-chip" onClick={() => { setText(x.q); setQ({ ...q, need_text: x.q }) }}>{x.q.length > 48 ? x.q.slice(0, 46) + '..' : x.q}</button>)}
            </div>
          </div>}
          {!hasNeed && !q.top_skill && <Spotlight field={q.field} onSkill={sid => setQ({ ...q, top_skill: sid })} />}
          {err && <ErrorState err={err} onRetry={() => setTick(x => x + 1)} />}
          {!res && !err && <div className="ptl-grid"><SkelCard /><SkelCard /><SkelCard /></div>}
          {res && res.items.length === 0 && <Empty title={t('rtl.d.none')} body={t('rtl.d.noneBody')} action={<button className="btn ghost" onClick={reset}>{t('rtl.f.reset')}</button>} />}
          {res && res.items.length > 0 && <div className="ptl-grid" style={{ opacity: busy ? .6 : 1 }}>
            {res.items.map(c => <TalentCard key={c.alias} c={c} selected={sel.includes(c.alias)} onSelect={pick}
              onInvite={x => setInv([x.alias])} onPool={x => setPool([x.alias])} />)}
          </div>}
          <details className="ptl-panel" style={{ marginTop: 14 }}><summary style={{ cursor: 'pointer', fontWeight: 700 }}>{t('rtl.d.howTitle')}</summary>
            <p className="muted">{t('rtl.d.how')}</p></details>
        </section>
      </div>

      {sel.length > 0 && <div className="ptl-selbar" role="region" aria-label={t('rtl.d.selected', { n: sel.length })}>
        <b>{t('rtl.d.selected', { n: sel.length })}</b>
        <button className="btn sm" onClick={() => setInv(sel)}>{t('rtl.card.invite')}</button>
        <button className="btn sm ghost" onClick={() => setPool(sel)}>{t('rtl.card.pool')}</button>
        <button className="btn sm ghost" disabled={sel.length < 2 || sel.length > 4} onClick={() => setCmp(true)}>{t('rtl.d.compare', { n: sel.length })}</button>
        <button className="btn sm ghost" onClick={() => setSel([])} aria-label={t('rtl.d.clear')}><Icon n="x" size={14} /></button>
      </div>}

      <Sheet open={mob} onClose={() => setMob(false)} title={t('rtl.f.title')}>
        <h2 style={{ marginTop: 0 }}>{t('rtl.f.title')}</h2>
        {panel}
        <div className="sheet-actions"><button className="btn" onClick={() => setMob(false)}>{t('rtl.d.showN', { n: res?.total ?? 0 })}</button></div>
      </Sheet>
      <InviteSheet open={!!inv} onClose={() => setInv(null)} aliases={inv || []} jobs={opts?.jobs} defaultJob={q.job_id}
        onDone={() => setTick(x => x + 1)} />
      <AddToPoolSheet open={!!pool} onClose={() => setPool(null)} aliases={pool || []} onDone={() => setTick(x => x + 1)} />
      <SaveSearchSheet open={save} onClose={() => setSave(false)} query={q} suggest={suggest} />
      <CompareSheet open={cmp} onClose={() => setCmp(false)} cards={sel.map(a => byAlias[a]).filter(Boolean)} />
    </>
  )
}
