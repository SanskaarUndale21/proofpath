// Signed credential + QR + growth chain. Owner: P4 (signing by P3).
import { useContext, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, store } from '../api'
import { LangCtx, useT } from '../i18n'
import { Icon, LevelPill, ErrorBox, Empty, PageSkeleton, useAsync, useToast } from '../ui'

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
    import('qrcode').then(m => m.toDataURL(verifyUrl(cred.id), { margin: 1, width: 400, color: { dark: '#283618', light: '#ffffff' } })).then(setQr)
  }, [cred?.id]) // eslint-disable-line
  const date = d => { try { return new Date(d).toLocaleDateString(LOCALE[lang], { day: 'numeric', month: 'short', year: 'numeric' }) } catch { return d } }

  if (!me) return <Empty icon="target" title={t('noSession')}><Link className="btn" to="/onboard">{t('start')}</Link></Empty>
  if (q.loading) return <div><p className="muted row" style={{ marginBottom: 16 }}><span className="spin" />{t('issuing')}</p><PageSkeleton /></div>
  if (q.error) return <ErrorBox error={q.error} onRetry={q.reload} />
  const url = verifyUrl(cred.id), skills = cred.credentialSubject.skills

  const download = () => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(cred, null, 2)], { type: 'application/json' }))
    a.download = 'proofpath-credential.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }
  const copy = async () => { try { await navigator.clipboard.writeText(url); toast(t('copied')) } catch { prompt(t('copyLink'), url) } }
  const share = () => navigator.share ? navigator.share({ title: 'ProofPath', url }).catch(() => {}) : copy()

  return (
    <div className="page-in narrow">
      <div className="page-head no-print"><h1>{t('credTitle')}</h1><p>{t('credSub')}</p></div>
      <article className="cred" aria-label={t('credTitle')}>
        <div className="row between"><span className="eyebrow" style={{ color: '#DDA15E' }}>ProofPath · Ed25519</span><Icon n="shield" size={22} /></div>
        <div className="who" style={{ margin: '14px 0 4px' }}>{cred.credentialSubject.displayName}</div>
        <div className="meta">{t('issuedOn')} {date(cred.validFrom)} · {cred.issuer.name}</div>
        <div style={{ marginTop: 16 }}>{skills.map(s => <div className="cred-skill" key={s.skill_id}><span>{s.skill}</span><LevelPill level={s.level} /></div>)}</div>
        {cred.credentialSubject.roleFit && <div className="meta" style={{ marginTop: 12 }}>{t('roleFit')}: {cred.credentialSubject.roleFit.met} / {cred.credentialSubject.roleFit.required}</div>}
        <div className="qr-box">{qr ? <img src={qr} width="200" height="200" alt={t('scanVerify')} /> : <div className="skel" style={{ width: 200, height: 200 }} />}<span className="small"><b>{t('scanVerify')}</b></span></div>
        <p className="meta" style={{ textAlign: 'center', marginTop: 12 }}>{t('noCollege')}</p>
      </article>

      <div className="cred-actions no-print">
        <button className="btn tan" onClick={share}><Icon n="share" />{t('share')}</button>
        <button className="btn ghost" onClick={copy}><Icon n="link" />{t('copyLink')}</button>
        <button className="btn ghost" onClick={download}><Icon n="download" />{t('download')}</button>
        <button className="btn ghost" onClick={() => window.print()}><Icon n="print" />{t('print')}</button>
        <Link className="btn full" to={'/verify/' + encodeURIComponent(cred.id)}><Icon n="shield" />{t('openVerify')}</Link>
      </div>

      <div className="card stack no-print" style={{ marginTop: 20 }}>
        <div className="row"><Icon n="chain" size={20} /><b>{t('credId')}</b></div>
        <div className="mono">{cred.id}</div>
        <div className="mono muted">{t('signedBy')}: {cred.proof.verificationMethod}</div>
        <div className="small">{cred.previousCredential ? <span className="badge ok"><Icon n="chain" />{t('previous')}</span> : <span className="badge">{t('first')}</span>}</div>
      </div>

      {q.data.chain.length > 1 && <div className="card no-print" style={{ marginTop: 12 }}>
        <h3>{t('chain')}</h3><p className="small muted" style={{ margin: '4px 0 16px' }}>{t('chainSub')}</p>
        <div className="chain">{[...q.data.chain].reverse().map(c => (
          <div className="chain-i" key={c.id}><b className="small">{date(c.validFrom)}</b>
            <div className="row wrap" style={{ marginTop: 6, gap: 6 }}>{c.credentialSubject.skills.slice(0, 8).map(s => <span className="badge" key={s.skill_id}>{s.skill} <LevelPill level={s.level} size="sm" /></span>)}</div></div>))}</div>
      </div>}
    </div>
  )
}
