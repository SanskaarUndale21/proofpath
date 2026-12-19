// Employer verify page: open by QR link, scan, upload or paste. Checks on device (WebCrypto Ed25519) AND on server.
// Includes a tamper demo. Owner: P4 (+P3).
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import { useT } from '../i18n'
import { verifyLocal } from '../verify'
import { Icon, LevelPill, Skeleton } from '../ui'
import { m, EASE } from '../motion'

export default function Verify() {
  const t = useT(), { cid } = useParams(), nav = useNavigate()
  const [orig, setOrig] = useState(null), [cur, setCur] = useState(null)
  const [res, setRes] = useState(null), [local, setLocal] = useState(null)
  const [state, setState] = useState(cid ? 'loading' : 'idle'), [msg, setMsg] = useState('')
  const [paste, setPaste] = useState(''), [over, setOver] = useState(false), [scan, setScan] = useState(false)
  const fileRef = useRef()

  const check = useCallback(async (c, keepOrig) => {
    setCur(c); if (!keepOrig) setOrig(c)
    setState('checking'); setRes(null); setLocal(null); setMsg('')
    const iss = await api.issuer().catch(() => null)
    const [l, s] = await Promise.all([verifyLocal(c, iss?.public_key_b64), api.verify(c).catch(() => null)])
    setLocal(l); setRes(s); setState('done')
    if (!s) setMsg(t('serverDown'))
  }, [t])

  useEffect(() => {
    if (!cid) return
    setState('loading')
    api.credential(cid).then(c => check(c)).catch(() => { setState('missing') })
  }, [cid]) // eslint-disable-line

  const parse = text => {
    try { const c = JSON.parse(text); if (!c?.credentialSubject?.skills || !c.proof) throw 0; return c } catch { setMsg(t('badFile')); setState('idle'); return null }
  }
  const fromFile = async f => { const c = f && parse(await f.text()); if (c) check(c) }

  const valid = state === 'done' && (res ? res.valid && local?.ok !== false : local?.ok === true)
  const skills = cur?.credentialSubject.skills || []
  const changed = orig && cur && orig !== cur
  const origLvl = id => orig?.credentialSubject.skills.find(s => s.skill_id === id)?.level

  function tamper() {
    const c = structuredClone(orig), s = c.credentialSubject.skills[0]
    if (s) s.level = s.level >= 4 ? 1 : s.level + 1
    check(c, true)
  }
  const clear = () => { setOrig(null); setCur(null); setRes(null); setLocal(null); setState('idle'); setMsg(''); if (cid) nav('/verify') }

  return (
    <div className="wrap page">
      <div className="page-head"><span className="eyebrow">ProofPath</span><h1>{t('verifyTitle')}</h1><p>{t('verifySub2')}</p></div>

      {(state === 'idle' || state === 'missing') && (
        <div className="grid2" style={{ alignItems: 'start' }}>
          {state === 'missing' && <div className="err-box" role="alert"><Icon n="alert" /><span>{t('notFound')}</span></div>}
          <div className="stack"><div className={'drop' + (over ? ' over' : '')} role="button" tabIndex={0} onClick={() => fileRef.current.click()} onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && fileRef.current.click()}
            onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); fromFile(e.dataTransfer.files[0]) }}>
            <Icon n="upload" /><b>{t('upload')}</b><span className="small muted">{t('dropHere')}</span>
            <input ref={fileRef} type="file" accept="application/json,.json" onChange={e => fromFile(e.target.files[0])} />
          </div></div>
          <div className="stack"><button className="btn ghost block" onClick={() => setScan(s => !s)}><Icon n="camera" />{t('scanQr')}</button>
          {scan && <Scanner onUrl={u => { const m = u.match(/#\/verify\/([^?\s]+)/); if (m) { setScan(false); nav('/verify/' + m[1]) } }} onClose={() => setScan(false)} />}
          <div className="card flat stack"><label className="field" style={{ margin: 0 }}><span>{t('orPaste')}</span><textarea style={{ minHeight: 100 }} className="mono" value={paste} onChange={e => setPaste(e.target.value)} spellCheck="false" /></label>
            <button className="btn ghost" disabled={!paste.trim()} onClick={() => { const c = parse(paste); if (c) check(c) }}>{t('pasteCheck')}</button></div>
          {msg && state !== 'missing' && <div className="err-box" role="alert"><Icon n="alert" /><span>{msg}</span></div>}
        </div></div>
      )}

      {(state === 'loading' || state === 'checking') && <div className="stack" aria-busy="true"><div className="row muted"><span className="spin" />{t('checking2')}</div><Skeleton h={170} /><Skeleton h={120} /></div>}

      {state === 'done' && cur && (
        <div className="split rev" style={{ gridTemplateColumns: undefined }}>
        <div className="stack">
          <m.div initial={{ opacity: 0, scale: .8 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 240, damping: 16 }} key={String(valid) + (changed ? 't' : 'o')}>
          <div className={'stamp ' + (valid ? 'ok' : 'bad')} role="status" aria-live="assertive">
            <div className="big"><Icon n={valid ? 'check' : 'x'} strokeWidth="3" /></div>
            <h2>{valid ? t('valid') : t('invalid')}</h2>
            <p>{valid ? t('validD') : t('invalidD')}</p>
          </div></m.div>

          <div className="card">
            <div className="label">{t('checksHead')}</div>
            {res?.checks.map(c => <div key={c.name} className={'check ' + (c.ok ? 'y' : 'n')}><Icon n={c.ok ? 'check' : 'x'} /><div><b>{c.name.replaceAll('_', ' ')}</b> <span className="muted">{c.detail}</span></div></div>)}
            {local && <div className={'check ' + (local.ok ? 'y' : local.ok === false ? 'n' : '')}><Icon n={local.ok === false ? 'x' : 'check'} /><div><b>{t('onDevice')}</b> <span className="muted">{local.detail}</span></div></div>}
            {msg && <div className="small muted" style={{ marginTop: 8 }}>{msg}</div>}
          </div>
        </div>
        <div className="stack">
          <div className="card">
            <div className="row between"><b style={{ fontSize: 20 }}>{cur.credentialSubject.displayName}</b>{changed && <span className="badge bad">{t('tampered')}</span>}</div>
            <div className="tiny muted" style={{ marginBottom: 10 }}>{cur.issuer?.name} · {cur.validFrom?.slice(0, 10)}</div>
            <div className="label">{t('proofHead')}</div>
            {skills.map(s => { const o = origLvl(s.skill_id), ch = changed && o !== s.level; return (
              <div className={'cred-skill tamper-skill' + (ch ? ' changed' : '')} style={{ borderTopColor: 'var(--line)', color: 'inherit' }} key={s.skill_id}>
                <span>{s.skill}</span><span className="row" style={{ gap: 6 }}>{ch && <><LevelPill level={o} size="sm" /><Icon n="arrow" size={14} /></>}<LevelPill level={s.level} /></span></div>) })}
          </div>

          <div className="card tan stack">
            <div className="row"><Icon n="flag" size={20} /><b>{t('tamper')}</b></div>
            <p className="small">{t('tamperD')}</p>
            {changed ? <button className="btn ghost" onClick={() => check(orig)}><Icon n="refresh" />{t('reset')}</button> : <button className="btn bad" onClick={tamper}>{t('tamper')}</button>}
          </div>
          <button className="btn ghost block" onClick={clear}>{t('clear')}</button>
        </div>
        </div>
      )}
    </div>
  )
}

// QR scanning through the BarcodeDetector API (Chrome on Android and desktop). Falls back to a message.
function Scanner({ onUrl, onClose }) {
  const t = useT(), video = useRef(), [err, setErr] = useState('')
  useEffect(() => {
    if (!('BarcodeDetector' in window)) { setErr(t('scanNone')); return }
    let stream, raf, stop = false
    const det = new window.BarcodeDetector({ formats: ['qr_code'] })
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }).then(s => {
      stream = s; video.current.srcObject = s; video.current.play()
      const tick = async () => {
        if (stop) return
        try { const r = await det.detect(video.current); if (r[0]?.rawValue) { onUrl(r[0].rawValue); return } } catch { /* frame not ready */ }
        raf = requestAnimationFrame(tick)
      }
      tick()
    }).catch(() => setErr(t('scanNone')))
    return () => { stop = true; cancelAnimationFrame(raf); stream?.getTracks().forEach(x => x.stop()) }
  }, []) // eslint-disable-line
  if (err) return <div className="err-box"><Icon n="camera" /><span>{err}</span></div>
  return <div className="stack"><div className="scan-box"><video ref={video} muted playsInline /></div><p className="small muted" style={{ textAlign: 'center' }}>{t('scanning')}</p><button className="btn ghost sm" onClick={onClose}>{t('close')}</button></div>
}
