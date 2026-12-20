'use client'
// Interview tab: invite / waiting states, then a player layout: chapters (one per topic) on the left, the transcript of
// the chosen chapter on the right with why each question was asked, the answer (scrubbed while blind), the rubric score
// and criteria, the scorer's reason and quotes, the interviewer's next move, and agree / disagree / adjust per answer.
import { useState } from 'react'
import { useT } from '@/lib/i18n'
import { Icon, useUI } from '@/components/ui'
import { tps } from '@/components/feedback/Feedback'
import ComposeSheet from '@/components/recruit/comms/ComposeSheet'
import { AdjustedLine, Card, Judge, OverrideDialog, Redacted } from './parts'
import { AppIntegrity } from '@/components/integrity/Timeline'

const CRIT = ['example', 'reasoning', 'tradeoff or check', 'specific']

function moveText(t, m) {
  if (!m) return null
  if (m.startsWith('probe:')) return t('rd.i.probe', { x: t('rd.i.crit.' + m.split(':')[1].replace(/_/g, ' ')) })
  return t.has('rd.i.move.' + m) ? t('rd.i.move.' + m) : m
}

export default function InterviewTab({ d, go, reload }) {
  const t = useT(), { toast } = useUI()
  const iv = d.interview
  const [ch, setCh] = useState(0), [ov, setOv] = useState(null), [remind, setRemind] = useState(false)
  if (!iv.invited) return <div className="pd-empty"><b>{t('rd.i.notInvited')}</b>{t('rd.i.notInvitedSub')}</div>
  if (!iv.done) return (
    <div className="pd-empty"><b>{t('rd.i.waiting')}</b>
      {iv.invited_at ? t('rd.i.waitingSince', { d: t.date(iv.invited_at), n: Math.max(0, Math.round((Date.now() - new Date(iv.invited_at)) / 864e5)) }) : t('rd.i.waitingSub')}
      <div className="pd-actions" style={{ justifyContent: 'center' }}><button className="btn sm" onClick={() => setRemind(true)}><Icon n="send" size={14} />{t('rd.i.remind')}</button></div>
      <ComposeSheet open={remind} onClose={() => setRemind(false)} apps={[d.app]} defaultTemplate="interview_reminder" onSent={() => { setRemind(false); toast(t('rd.i.reminded')) }} />
    </div>
  )
  const chapters = iv.chapters || []
  const cur = chapters[Math.min(ch, chapters.length - 1)]
  const adj = target => d.proof.adjusted.find(a => a.target === target)
  async function copy(q) {
    const key = 'pp_scorecard_quotes_' + d.app.id
    try {
      const prev = JSON.parse(localStorage.getItem(key) || '[]')
      localStorage.setItem(key, JSON.stringify([...prev.filter(x => x !== q), q].slice(-10)))
      await navigator.clipboard?.writeText(q)
    } catch { /* clipboard may be blocked */ }
    toast(t('rd.i.copied'))
  }
  const turnsN = chapters.reduce((m, c) => m + c.turns.length, 0)
  return (
    <div>
      <div className="pd-strip">
        <div><b>{iv.score}<small style={{ fontSize: 13 }}>/100</small></b><small>{t('rd.i.overall')}</small></div>
        {iv.categories.map(c => <div key={c.cat}><b>{c.score}<small style={{ fontSize: 13 }}>/4</small></b><small>{t('rd.i.cat.' + c.cat)}</small></div>)}
        <div><b style={{ fontSize: 18 }}>{t('rd.i.mode.' + (iv.mode || 'text'))}</b><small>{t('rd.i.lang', { l: t('rd.lang.' + (iv.lang || 'en')) })}</small></div>
        <div><b style={{ fontSize: 18 }}>{iv.minutes ? t('rd.i.mins', { n: iv.minutes }) : '-'}</b><small>{t('rd.i.turns', { n: turnsN })}</small></div>
      </div>
      <div className="pd-markers">
        {iv.markers.length === 0 ? <span className="pd-tag ok"><Icon n="tick" size={12} />{iv.recorded ? t('rd.i.noMarkers') : t('rd.i.notRecorded')}</span>
          : iv.markers.map(m => <span key={m.key} className={'pd-tag ' + (m.severity === 'high' ? 'bad' : 'warn')}>{t.p(m.label)}: {m.value}</span>)}
        <button className="btn ghost sm" onClick={() => go('trust')}>{t('rd.i.toTrust')}</button>
        <span className="pd-small">{t('rd.i.risk', { r: t('rd.risk.' + (iv.risk || 'clear')) })}</span>
      </div>
      {!iv.for_this_job && <div className="pd-note"><Icon n="alert" size={16} />{t('rd.i.practice')}</div>}
      <div className="pd-player">
        <nav className="pd-chapters" aria-label={t('rd.i.chapters')}>
          {chapters.map((c, i) => <button key={c.task_id} className={c === cur ? 'on' : ''} onClick={() => setCh(i)} aria-current={c === cur}>
            <b>{c.title}</b><small>{t('rd.i.cat.' + c.cat)}, {t('rd.i.turns', { n: c.turns.length })}</small>
            <span className={'rx-sc' + (c.score >= 3 ? ' hi' : '')} title={t('rd.i.scoreTip')}>{c.score ?? '?'}</span>
          </button>)}
        </nav>
        <div style={{ minWidth: 0 }}>
          {cur && <>
            <p className="pd-sub" style={{ marginTop: 0 }}><b>{cur.title}</b>. {cur.why ? t('rd.i.whyAsked', { w: tps(t, cur.why) }) : ''} {cur.reason && <>{t('rd.i.final', { n: cur.score })} {tps(t, cur.reason)}</>}</p>
            {cur.turns.map(x => {
              const target = 'interview:turn:' + x.i, o = adj(target)
              return <div key={x.i} className="pd-turn">
                <div className="q">{t('rd.i.q', { n: x.i + 1 })}{x.kind && x.kind !== 'main' ? ` (${t('rd.i.kind.' + x.kind)})` : ''}. {x.q}</div>
                <div className="a">{x.a ? <Redacted text={x.a} /> : <span className="muted">{t('rd.i.noAnswer')}</span>}</div>
                <div className="meta">
                  <span className={'rx-sc' + ((o ? o.to : x.score) >= 3 ? ' hi' : '')} title={t('rd.i.scoreTip')}>{o ? o.to : x.score}</span>
                  {o && <s className="pd-small">{x.score}</s>}
                  <span>{tps(t, x.reason)}</span>
                </div>
                <div className="pd-crit">{CRIT.map(k => <span key={k} className={x.criteria?.[k] ? 'on' : ''}><Icon n={x.criteria?.[k] ? 'tick' : 'x'} size={11} />{t('rd.i.crit.' + k)}</span>)}</div>
                {x.quotes?.map(q => <div key={q} className="pd-q">"<Redacted text={q} />"</div>)}
                {x.move && <p className="pd-small" style={{ margin: '6px 0 0' }}><b>{t('rd.i.next')}</b> {moveText(t, x.move)}{x.why ? `, ${t('rd.i.because', { w: tps(t, x.why) })}` : ''}</p>}
                <AdjustedLine o={o} can={d.can.judge} onRemove={null} />
                <div className="foot">
                  <Judge appId={d.app.id} target={target} votes={d.proof.votes[target]} can={d.can.judge}
                    onAdjust={() => setOv({ target, label: t('rd.i.answerN', { n: x.i + 1 }), current: o ? o.to : x.score, original: x.score, max: 4 })} />
                  {x.quotes?.[0] && <button className="btn ghost sm" onClick={() => copy(x.quotes[0])}><Icon n="list" size={14} />{t('rd.i.toCard')}</button>}
                </div>
              </div>
            })}
          </>}
          <p className="pd-small">{t('rd.i.transcriptOnly')}</p>
          <Card title={t('ig.title')}><AppIntegrity aid={d.app.id} kind="interview" /></Card>
        </div>
      </div>
      <OverrideDialog open={!!ov} onClose={() => setOv(null)} appId={d.app.id} {...(ov || {})} onDone={() => reload()} />
    </div>
  )
}
