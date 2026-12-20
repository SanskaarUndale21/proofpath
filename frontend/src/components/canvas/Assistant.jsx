'use client'
// AI lab assistant: a chat grounded in the current graph and the deterministic simulator facts (backend canvas_lab.py).
// Idea ported from the team's reference canvas (github.com/nileshpatil6/hackgenesis, canvas/src/utils/openaiService.ts:
// getHint and analyzeExperiment), rebuilt so the solver numbers are the ground truth and the answer follows the learner's language.
// Off when `off` is set (assessed task); the server refuses mode "assessed" as well.
import { useEffect, useRef, useState } from 'react'
import { Bot, CircleAlert, Lightbulb, Send, ShieldAlert, Sparkles, Trash2, X } from 'lucide-react'
import { req } from '@/lib/api'
import { useT } from '@/lib/i18n'

const QUICK = ['predict', 'debug', 'hint', 'explain', 'safety', 'next']
// numbers with units (21.2 mA, 9 V, 470 ohm, pH 7) shown in the code font so they stand out
const NUM = /(?<![\w.])(-?\d+(?:[.,]\d+)?(?:e-?\d+)?\s?(?:mA|uA|kohm|Mohm|ohm|kV|mV|V|A|W|mW|Hz|kHz|ms|s|uF|nF|pF|F|mL|L|kg|g|N|m|cm|mm|J|kJ|C|K|%|°C)?)(?![\w])/g
function Fmt({ s }) {
  const out = []; let last = 0, k = 0
  String(s ?? '').replace(NUM, (hit, _g, at) => {
    if (at > last) out.push(String(s).slice(last, at))
    out.push(<span key={k++} className="lab-num">{hit}</span>)
    last = at + hit.length
    return hit
  })
  if (last < String(s ?? '').length) out.push(String(s).slice(last))
  return <>{out}</>
}

export default function Assistant({ graph, client, mode, off, offReason, request, onHints, onClose }) {
  const t = useT()
  const [msgs, setMsgs] = useState([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const list = useRef(null)
  const lastReq = useRef(null)

  async function ask(content, intent, focus) {
    if (busy || off || !content.trim()) return
    const next = [...msgs, { role: 'user', content }]
    setMsgs(next); setText(''); setBusy(true)
    try {
      const d = await req('POST', '/canvas/assist', {
        graph, lang: t.lang, intent: intent || null, focus: focus || null, mode: mode || 'practice', client,
        messages: next.slice(-8).map(m => ({ role: m.role, content: m.content })),
      })
      setMsgs(m => [...m, { role: 'assistant', content: d.answer, data: d }])
      onHints?.(d.node_hints || {})
    } catch (e) {
      setMsgs(m => [...m, { role: 'assistant', error: t('lab.ai.err', { e: e.message || '' }) }])
    } finally { setBusy(false) }
  }

  // questions sent from the canvas (for example "Ask why" on a part with a problem)
  useEffect(() => {
    if (request && request.nonce !== lastReq.current) { lastReq.current = request.nonce; ask(request.text, request.intent, request.focus) }
  }, [request]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' }) }, [msgs, busy])

  return (
    <div className="lab-ai" aria-label={t('lab.ai.title')}>
      <div className="lab-ai-head">
        <span className="lab-ai-ic"><Bot size={16} /></span>
        <span className="lab-ai-tt"><b>{t('lab.ai.title')}</b><small>{t('lab.ai.sub')}</small></span>
        {msgs.length > 0 && !off && <button className="lab-iconbtn" onClick={() => { setMsgs([]); onHints?.({}) }} aria-label={t('lab.ai.clear')} title={t('lab.ai.clear')}><Trash2 size={15} /></button>}
        {onClose && <button className="lab-iconbtn" onClick={onClose} aria-label={t('lab.ai.close')}><X size={16} /></button>}
      </div>

      {off ? (
        <div className="lab-ai-off" role="status">
          <ShieldAlert size={20} />
          <div><b>{offReason === 'goal' ? t('lab.ai.goalOff') : t('lab.ai.off')}</b>{offReason !== 'goal' && <p className="note">{t('lab.ai.offB')}</p>}</div>
        </div>
      ) : (
        <>
          <div className="lab-ai-list" ref={list} aria-live="polite">
            {!msgs.length && <p className="note lab-ai-empty">{t('lab.ai.empty')}</p>}
            {msgs.map((m, k) => m.role === 'user'
              ? <div key={k} className="lab-ai-msg me"><span className="lab-sr">{t('lab.ai.you')}: </span>{m.content}</div>
              : <Answer key={k} m={m} />)}
            {busy && <div className="lab-ai-msg bot lab-ai-busy"><Sparkles size={14} /> {t('lab.ai.thinking')}<span className="lab-dots"><i /><i /><i /></span></div>}
          </div>
          <div className="lab-ai-quick">
            {QUICK.map(q => <button key={q} disabled={busy} onClick={() => ask(t('lab.ai.q.' + q), q)}>{t('lab.ai.q.' + q)}</button>)}
          </div>
          <form className="lab-ai-form" onSubmit={e => { e.preventDefault(); ask(text) }}>
            <input value={text} onChange={e => setText(e.target.value)} placeholder={t('lab.ai.ph')} aria-label={t('lab.ai.ph')} maxLength={500} />
            <button className="btn sm" disabled={busy || !text.trim()} aria-label={t('lab.ai.send')}><Send size={15} /></button>
          </form>
        </>
      )}
    </div>
  )
}

function Answer({ m }) {
  const t = useT()
  if (m.error) return <div className="lab-ai-msg bot err"><CircleAlert size={14} /> {m.error}</div>
  const d = m.data || {}
  const nh = Object.keys(d.node_hints || {}).length
  return (
    <div className="lab-ai-msg bot">
      <p><Fmt s={m.content} /></p>
      {d.steps?.length > 0 && (<><p className="lab-ai-k">{t('lab.ai.steps')}</p><ol className="cv-steps">{d.steps.map((s, k) => <li key={k}><Fmt s={String(s).replace(/^\s*(?:step\s*)?\d+\s*[.):-]\s*/i, '')} /></li>)}</ol></>)}
      {d.safety?.length > 0 && (<div className="lab-ai-safe"><p className="lab-ai-k"><ShieldAlert size={13} /> {t('lab.ai.safety')}</p><ul>{d.safety.map((s, k) => <li key={k}><Fmt s={s} /></li>)}</ul></div>)}
      {d.next_experiment && <p className="lab-ai-next"><Lightbulb size={13} /> <b>{t('lab.ai.next')}:</b> <Fmt s={d.next_experiment} /></p>}
      {d.outside_model && <p className="note">{t('lab.ai.outside')}</p>}
      {nh > 0 && <p className="note">{t('lab.ai.hints', { n: nh })}</p>}
      <p className="note lab-ai-src">{d.source === 'llm' ? t('lab.ai.llm') : t('lab.ai.rules')}</p>
    </div>
  )
}
