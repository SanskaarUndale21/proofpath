'use client'
// Canvas in assessed mode (/l/canvas?mode=assessed): rules first, then a light integrity record for the session
// (tab, focus, paste, copy; no camera). The learner can open their own record at any time. Practice canvas: nothing.
import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useT } from '@/lib/i18n'
import { useIntegrity } from './useIntegrity'
import { IntegrityGate, MyIntegrity } from './Timeline'

function Recorder({ sid, children }) {
  const t = useT()
  const ig = useIntegrity({ kind: 'canvas_assessed', sessionId: sid, mode: 'light' })
  const [open, setOpen] = useState(false)
  return <>
    {ig.alert && <div className="note" role="status" style={{ margin: '0 0 8px' }}>{t.p(ig.alert)}</div>}
    {children}
    <div style={{ marginTop: 12 }}>
      <button className="linkbtn" onClick={() => setOpen(!open)}>{t('ig.myTitle')}</button>
      {open && <MyIntegrity kind="canvas_assessed" sid={sid} />}
    </div>
  </>
}

export default function CanvasGuard({ children }) {
  const q = useSearchParams()
  const [sid] = useState(() => 'cv_' + ((globalThis.crypto?.randomUUID?.() || Math.random().toString(16).slice(2) + Date.now().toString(16)).replace(/-/g, '').slice(0, 16)))
  if (q.get('mode') !== 'assessed') return children
  return <IntegrityGate mode="light" back="/l/canvas"><Recorder sid={sid}>{children}</Recorder></IntegrityGate>
}
