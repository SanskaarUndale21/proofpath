// Signed credential + QR + growth chain. Owner: P4 (signing by P3).
import { useContext, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, store } from '../api'
import { LangCtx, useT } from '../i18n'
import { Icon, LevelPill, ErrorBox, Empty, PageSkeleton, useAsync, useToast } from '../ui'
import { m, Tilt, Reveal, EASE } from '../motion'

const LOCALE = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN' }
export const verifyUrl = id => `${location.origin}${location.pathname}#/verify/${encodeURIComponent(id)}`

export default function Credential() {
  const t = useT(), { lang } = useContext(LangCtx), toast = useToast(), me = store.get('learner')
  const [qr, setQr] = useState('')
  const q = useAsync(async () => {
    if (!me) return null
    const id = store.get('cred_id')
    let cred
    if (id) cred = await api.credential(id).catch(() => null)
    if (!cred) { cred = await api.issue(me.learner_id); store.set('cred_id', cred.id) }
    const chain = await api.credentials(me.learner_id).catch(() => [cred])
    return { cred, chain }
  }, [])
  const cred = q.data?.cred
  useEffect(() => {
    if (!cred) return
    import('qrcode').then(mod => mod.toDataURL(verifyUrl(cred.id), { margin: 1, width: 400, color: { dark: '#0F2B2D', light: '#ffffff' } })).then(setQr)
  }, [cred?.id]) // eslint-disable-line
  const date = d => { try { return new Date(d).toLocaleDateString(LOCALE[lang], { day: 'numeric', month: 'short', year: 'numeric' }) } catch { return d } }

  if (!me) return <div className="wrap page"><Empty icon="target" title={t('noSession')}><Link className="btn" to="/onboard">{t('start')}</Link></Empty></div>
  if (q.loading) return <div className="wrap page"><p className="muted row" style={{ marginBottom: 16 }}><span className="spin" />{t('issuing')}</p><PageSkeleton /></div>
  if (q.error) return <div className="wrap page"><ErrorBox error={q.error} onRetry={q.reload} /></div>
  const url = verifyUrl(cred.id), skills = cred.credentialSubject.skills

  const download = () => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(cred, null, 2)], { type: 'application/json' }))
    a.download = 'proofpath-credential.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }
  const copy = async () => { try { await navigator.clipboard.writeText(url); toast(t('copied')) } catch { prompt(t('copyLink'), url) } }
  const share = () => navigator.share ? navigator.share({ title: 'ProofPath', url }).catch(() => {}) : copy()

  return (
    <div className="wrap page">
      <div className="page-head no-print"><span className="eyebrow">ProofPath</span><h1>{t('credTitle')}</h1><p>{t('credSub')}</p></div>
      <div className="split rev">
        <Tilt max={4}>
          <m.article className="cred" aria-label={t('credTitle')} initial={{ opacity: 0, y: 40, scale: .97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: .9, ease: EASE }}>
            <div className="row between"><span className="eyebrow" style={{ color: '#DDA15E' }}>ProofPath · Ed25519</span><Icon n="shield" size={26} /></div>
            <div className="who" style={{ margin: '18px 0 6px' }}>{cred.credentialSubject.displayName}</div>
            <div className="meta">{t('issuedOn')} {date(cred.validFrom)} · {cred.issuer.name}</div>
            <div className="cred-body" style={{ marginTop: 22 }}>
              <div>{skills.map((s, i) => <m.div className="cred-skill" key={s.skill_id} initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: .5 + i * .08 }}><span>{s.skill}</span><LevelPill level={s.level} /></m.div>)}
                {cred.credentialSubject.roleFit && <div className="meta" style={{ marginTop: 14 }}>{t('roleFit')}: {cred.credentialSubject.roleFit.met} / {cred.credentialSubject.roleFit.required}</div>}</div>
              <div className="qr-box">{qr ? <img src={qr} width="190" height="190" alt={t('scanVerify')} /> : <div className="skel" style={{ width: 190, height: 190 }} />}<span className="small"><b>{t('scanVerify')}</b></span></div>
            </div>
            <p className="meta" style={{ marginTop: 18 }}>{t('noCollege')}</p>
          </m.article>
        </Tilt>

        <div className="stack no-print">
          <div className="cred-actions">
            <button className="btn tan" onClick={share}><Icon n="share" />{t('share')}</button>
            <button className="btn ghost" onClick={copy}><Icon n="link" />{t('copyLink')}</button>
            <button className="btn ghost" onClick={download}><Icon n="download" />{t('download')}</button>
            <button className="btn ghost" onClick={() => window.print()}><Icon n="print" />{t('print')}</button>
            <Link className="btn full" to={'/verify/' + encodeURIComponent(cred.id)}><Icon n="shield" />{t('openVerify')}</Link>
          </div>
          <Reveal><div className="card stack">
            <div className="row"><Icon n="chain" size={20} /><b>{t('credId')}</b></div>
            <div className="mono">{cred.id}</div>
            <div className="mono muted">{t('signedBy')}: {cred.proof.verificationMethod}</div>
            <div className="small">{cred.previousCredential ? <span className="badge ok"><Icon n="chain" />{t('previous')}</span> : <span className="badge">{t('first')}</span>}</div>
          </div></Reveal>
          {q.data.chain.length > 1 && <Reveal><div className="card">
            <h3>{t('chain')}</h3><p className="small muted" style={{ margin: '4px 0 16px' }}>{t('chainSub')}</p>
            <div>{[...q.data.chain].reverse().map(c => (
              <div className="chain-i" key={c.id}><b className="small">{date(c.validFrom)}</b>
                <div className="row wrap" style={{ marginTop: 6, gap: 6 }}>{c.credentialSubject.skills.slice(0, 8).map(s => <span className="badge" key={s.skill_id}>{s.skill} <LevelPill level={s.level} size="sm" /></span>)}</div></div>))}</div>
          </div></Reveal>}
        </div>
      </div>
    </div>
  )
}
