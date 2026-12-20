'use client'
// Small shared pieces of the applicant dossier: redaction blocks, score source chips, agree / disagree / adjust controls,
// the override dialog, the evidence drawer and checks grouped by who checked them.
import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n'
import { Icon, Sheet, useUI } from '@/components/ui'
import { Drawer } from '@/components/recruit/kit'
import { tps } from '@/components/feedback/Feedback'
import { dossier } from '@/lib/api_dossier'

// Redaction markers from the API ("[email hidden]", "[name hidden]") render as solid ink blocks.
export function Redacted({ text }) {
  const t = useT()
  const parts = String(text ?? '').split(/(\[(?:email|phone|link|name|college) hidden\]|\[hidden\])/g)
  return parts.map((p, i) => /^\[.*hidden\]$/.test(p)
    ? <span key={i} className="rx-hidden" title={t('rd.hiddenTip')}>{t('rd.hid.' + (p.match(/^\[(\w+) hidden\]$/)?.[1] || 'any'))}</span>
    : p)
}

export const KIND_ICON = { challenge: 'bolt', simulation: 'sandbox', interview: 'mic', project: 'share', certificate: 'shield' }

export function SrcChip({ kind }) {
  const t = useT()
  return <span className={'pd-src ' + kind}>{t('rd.src.' + kind)}</span>
}

// Agree / disagree with an AI-derived number, and Adjust (override with a reason). target: "skill:S05" | "component:x" | "interview:turn:3"
export function Judge({ appId, target, votes, can, onAdjust, onVoted }) {
  const t = useT(), { toast } = useUI()
  const [v, setV] = useState(votes || { agree: 0, disagree: 0, mine: null })
  useEffect(() => { setV(votes || { agree: 0, disagree: 0, mine: null }) }, [votes])
  async function go(vote) {
    const next = v.mine === vote ? 'none' : vote
    try { const r = await dossier.vote(appId, { target, vote: next }); setV(r.votes); onVoted?.(target, r.votes) } catch (e) { toast(e.message) }
  }
  return (
    <span className="pd-judge">
      <button className={v.mine === 'agree' ? 'on' : ''} onClick={() => go('agree')} aria-pressed={v.mine === 'agree'} title={t('rd.j.agreeTip')}>
        <Icon n="tick" size={13} />{t('rd.j.agree')}{v.agree > 0 && <small>{v.agree}</small>}</button>
      <button className={v.mine === 'disagree' ? 'on no' : ''} onClick={() => go('disagree')} aria-pressed={v.mine === 'disagree'} title={t('rd.j.disagreeTip')}>
        <Icon n="x" size={13} />{t('rd.j.disagree')}{v.disagree > 0 && <small>{v.disagree}</small>}</button>
      {can && onAdjust && <button onClick={onAdjust}><Icon n="scale" size={13} />{t('rd.j.adjust')}</button>}
    </span>
  )
}

// "Adjusted by Rao, 12 Dec: 2 -> 3. Reason." Original stays visible.
export function AdjustedLine({ o, onRemove, can }) {
  const t = useT()
  if (!o) return null
  return (
    <div className="pd-adj">
      <span><b>{t('rd.adj.by', { who: o.by || '', date: t.date(o.at, { year: undefined }) })}</b> <s>{fmtV(o.from)}</s> {'->'} <b>{fmtV(o.to)}</b></span>
      <span>{o.reason}</span>
      {can && onRemove && <button className="btn ghost sm" style={{ minHeight: 26, padding: '0 8px' }} onClick={() => onRemove(o)}>{t('rd.adj.undo')}</button>}
    </div>
  )
}
export const fmtV = v => (v == null ? '-' : Number.isInteger(v) ? v : Math.round(v * 10) / 10)

// Override dialog: new value (range by target), mandatory reason (10+ chars). Shows the AI value it replaces.
export function OverrideDialog({ open, onClose, appId, target, label, current, original, max = 4, onDone }) {
  const t = useT(), { toast } = useUI()
  const [val, setVal] = useState(''), [reason, setReason] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  useEffect(() => { if (open) { setVal(current ?? ''); setReason(''); setErr('') } }, [open, current])
  const ok = val !== '' && !isNaN(+val) && +val >= 0 && +val <= max && reason.trim().length >= 10
  async function go() {
    setBusy(true); setErr('')
    try { const r = await dossier.override(appId, { target, to_value: +val, reason: reason.trim() }); toast(t('rd.ov.saved')); onDone?.(r); onClose() }
    catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <Sheet open={open} onClose={onClose} title={t('rd.ov.title')}>
      <h2 style={{ marginTop: 0 }}>{t('rd.ov.title')}</h2>
      <p className="muted" style={{ marginTop: -4 }}>{label}</p>
      <div className="pd-kv" style={{ margin: '6px 0 12px' }}>
        <span>{t('rd.ov.ai')}</span><span>{fmtV(original ?? current)}</span>
        {original != null && original !== current && <><span>{t('rd.ov.now')}</span><span>{fmtV(current)}</span></>}
      </div>
      <label className="cap" htmlFor="pd-ov-v">{t('rd.ov.value', { max })}</label>
      <input id="pd-ov-v" type="number" inputMode="decimal" min={0} max={max} step={max > 4 ? 1 : 1} value={val} onChange={e => setVal(e.target.value)} />
      <label className="cap" htmlFor="pd-ov-r" style={{ marginTop: 10, display: 'block' }}>{t('rd.ov.reason')}</label>
      <textarea id="pd-ov-r" style={{ minHeight: 70 }} value={reason} onChange={e => setReason(e.target.value)} maxLength={400} placeholder={t('rd.ov.reasonPh')} />
      <p className="pd-small">{t('rd.ov.rule')}</p>
      {err && <div className="note bad-t">{err}</div>}
      <div className="sheet-actions">
        <button className="btn ghost" onClick={onClose}>{t('r.kit.cancel')}</button>
        <button className="btn" disabled={!ok || busy} onClick={go}>{t('rd.ov.save')}</button>
      </div>
    </Sheet>
  )
}

// Evidence for one skill: every source with its level, date, the scorer's words and quotes.
export function EvidenceDrawer({ skill, onClose }) {
  const t = useT()
  return (
    <Drawer open={!!skill} onClose={onClose} title={skill ? t('rd.ev.title', { s: skill.name }) : ''}>
      {skill && <>
        <p className="pd-sub">{t('rd.ev.sub', { need: skill.min_level, have: skill.level ?? '-', c: skill.confidence ? t('rd.conf.' + skill.confidence) : t('rd.conf.none') })}</p>
        {skill.evidence.length === 0 && <div className="pd-empty"><b>{t('rd.ev.none')}</b>{skill.fix && tps(t, skill.fix)}</div>}
        {skill.evidence.map((e, i) => (
          <div key={i} className="pd-ev">
            <div className="top"><SrcChip kind={e.kind} /><b>{t('rd.lvl', { n: e.level })}</b><span className="pd-small">{t.dateTime(e.at)}</span></div>
            <div style={{ marginTop: 4 }}><Redacted text={tps(t, e.detail)} /></div>
            {e.quotes?.map(q => <div key={q} className="pd-q">"<Redacted text={q} />"</div>)}
          </div>))}
      </>}
    </Drawer>
  )
}

const CHECKER_ICON = { GitHub: 'share', 'AI reading': 'eye', 'Duplicate scan': 'cols', 'Issuer site': 'shield' }
export function Checks({ groups }) {
  const t = useT()
  return (groups || []).map(g => (
    <div key={g.by} className="rx-group">
      <h4><Icon n={CHECKER_ICON[g.by] || 'check'} size={14} />{t('rd.checkedBy', { by: t.p(g.by) })}</h4>
      {g.checks.map(c => <div key={c.name} className={'rx-check ' + (c.ok ? 'ok' : c.ok === false ? 'bad' : '')}>
        <span className="ic"><Icon n={c.ok ? 'tick' : c.ok === false ? 'x' : 'help'} size={13} /></span>
        <div><b style={{ fontWeight: 650 }}>{t.p(c.name)}</b>{c.detail && <div className="muted"><Redacted text={tps(t, c.detail)} /></div>}</div>
      </div>)}
    </div>))
}

export function Card({ title, aside, hot, grey, children, id }) {
  return <section id={id} className={'pd-card' + (hot ? ' hot' : '') + (grey ? ' grey' : '')}>
    {title && <h3>{title}{aside && <small>{aside}</small>}</h3>}{children}</section>
}
