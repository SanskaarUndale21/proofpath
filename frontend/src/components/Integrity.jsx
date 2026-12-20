'use client'
// Interview integrity summary. Same view for the learner (debrief) and the employer (candidate page).
import { useT } from '@/lib/i18n'
import { Icon } from './ui'

export default function IntegrityGrid({ g }) {
  const t = useT()
  if (!g) return null
  const risk = { clear: ['ok', t('integ.risk.clear')], review: ['ac', t('integ.risk.review')], high: ['bad', t('integ.risk.high')] }[g.risk] || ['', g.risk]
  const secs = n => [n, t('integ.secs', { n })]  // [raw seconds for the flag check, label]
  const rows = [[t('integ.tab'), g.tab_hidden + g.blur], [t('integ.away'), secs(g.hidden_s + g.blur_s)], [t('integ.fs'), g.fs_exits],
    [t('integ.paste'), g.paste_blocked + g.copy_blocked], [t('integ.bulk'), g.bulk_insert + g.robotic_typing], [t('integ.face2'), g.multi_face],
    [t('integ.noface'), secs(g.no_face_s)], [t('integ.look'), secs(g.look_away_s)]]
  return (
    <>
      <div className="row">
        <span className={'tag ' + risk[0]}><Icon n={risk[0] === 'ok' ? 'tick' : 'alert'} size={13} /> {risk[1]}</span>
        {g.camera_off ? <span className="tag"><Icon n="camoff" size={13} /> {t('integ.camOff')}</span> : null}
        {g.multi_screen ? <span className="tag"><Icon n="screen" size={13} /> {t('integ.multi')}</span> : null}
        {g.devtools ? <span className="tag">{t('integ.dev')}</span> : null}
      </div>
      <div className="integrity">{rows.map(([l, v]) => { const [raw, txt] = Array.isArray(v) ? v : [v, v]; return <div key={l} className={raw ? 'flag' : ''}><b>{txt}</b><span>{l}</span></div> })}</div>
      <p className="note" style={{ marginTop: 8 }}>{t('integ.note')}</p>
    </>
  )
}
