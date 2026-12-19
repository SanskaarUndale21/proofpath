'use client'
// Interview integrity summary. Same view for the learner (debrief) and the employer (candidate page).
import { Icon } from './ui'

export default function IntegrityGrid({ g }) {
  if (!g) return null
  const risk = { clear: ['ok', 'No concerns'], review: ['ac', 'Worth a look'], high: ['bad', 'Several concerns'] }[g.risk] || ['', g.risk]
  const rows = [['Tab or app switches', g.tab_hidden + g.blur], ['Time away', `${g.hidden_s + g.blur_s}s`], ['Left full screen', g.fs_exits],
    ['Paste or copy blocked', g.paste_blocked + g.copy_blocked], ['Text without typing', g.bulk_insert + g.robotic_typing], ['Second face seen', g.multi_face],
    ['No face', `${g.no_face_s}s`], ['Looking away', `${g.look_away_s}s`]]
  return (
    <>
      <div className="row">
        <span className={'tag ' + risk[0]}><Icon n={risk[0] === 'ok' ? 'tick' : 'alert'} size={13} /> {risk[1]}</span>
        {g.camera_off ? <span className="tag"><Icon n="camoff" size={13} /> Camera off, unverified</span> : null}
        {g.multi_screen ? <span className="tag"><Icon n="screen" size={13} /> Second monitor</span> : null}
        {g.devtools ? <span className="tag">Developer tools opened</span> : null}
      </div>
      <div className="integrity">{rows.map(([l, v]) => <div key={l} className={v && v !== '0s' ? 'flag' : ''}><b>{v}</b><span>{l}</span></div>)}</div>
      <p className="note" style={{ marginTop: 8 }}>Signals are for a human to review. They never change scores and never fail anyone automatically.</p>
    </>
  )
}
