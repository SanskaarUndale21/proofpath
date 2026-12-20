'use client'
// Message thread for one application (package C). Props: { open, onClose, app, onWrite? }.
// Pipeline messages, recruiter messages and candidate replies, with sent / read ticks. While blind, replies are
// shown with contact details hidden. Opening the thread marks the candidate's replies as read.
import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n'
import { comms } from '@/lib/api_comms'
import { Drawer } from '@/components/recruit/kit'
import { Empty, Icon } from '@/components/ui'
import './comms.css'

export default function ThreadDrawer({ open, onClose, app, onWrite }) {
  const t = useT()
  const [d, setD] = useState(null), [err, setErr] = useState('')
  useEffect(() => { if (open && app) { setD(null); setErr(''); comms.thread(app.id).then(setD).catch(e => setErr(e.message)) } }, [open, app?.id])
  return (
    <Drawer open={open} onClose={onClose} title={t('rc.th.title')}>
      {err && <p className="bad-t">{t.p(err)}</p>}
      {!d && !err && <p className="muted">{t('r.kit.loading')}</p>}
      {d && <>
        {!d.revealed && <p className="note"><Icon n="eye" size={14} /> {t('rc.th.blind')}</p>}
        {d.items.length === 0 ? <Empty title={t('rc.th.empty')} /> : <div className="pc-thread">
          {d.items.map(m => <div key={m.id} className={'pc-msg ' + (m.from === 'learner' ? 'in' : m.from === 'system' ? 'sys' : 'out')}>
            <div className="pc-msg-h"><b>{m.from === 'learner' ? t('rc.th.candidate') : m.from === 'system' ? t('rc.th.system') : (m.by || t('rc.th.team'))}</b>
              <small>{t.dateTime(m.at)}</small></div>
            {m.from !== 'learner' && <div className="pc-msg-t">{m.title}</div>}
            <p>{m.body}</p>
            {m.from !== 'learner' && <small className="pc-tick">{m.read_at ? t('rc.th.read', { at: t.dateTime(m.read_at) }) : t('rc.th.sent')}</small>}
          </div>)}
        </div>}
        {d.handed_off?.length > 0 && <p className="note">{t('rc.th.handed', { n: d.handed_off.length })}</p>}
        {onWrite && <button className="btn block" style={{ marginTop: 12 }} onClick={() => { onClose(); onWrite() }}><Icon n="send" size={16} /> {t('rc.th.write')}</button>}
      </>}
    </Drawer>
  )
}
