'use client'
// No-login interview time page (package C, P1): opened from the link in an SMS or WhatsApp message. Plain buttons,
// no images, one small request, so it works on 2G. The token in the link is the only key.
import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useT } from '@/lib/i18n'
import { slotPublic } from '@/lib/api_comms'

function SlotInner() {
  const t = useT()
  const tok = useSearchParams().get('t') || ''
  const [d, setD] = useState(null), [err, setErr] = useState(''), [pick, setPick] = useState(null), [busy, setBusy] = useState(false)
  useEffect(() => { if (tok) slotPublic.get(tok).then(setD).catch(e => setErr(e.message)); else setErr(t('ma.pub.noLink')) }, [tok])
  async function book() {
    setBusy(true); setErr('')
    try { setD(await slotPublic.book(tok, pick)) } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <main style={{ maxWidth: 460, margin: '0 auto', padding: '24px 16px' }}>
      <div className="kicker">{t('ma.pub.kicker')}</div>
      {!d && !err && <p>{t('r.kit.loading')}</p>}
      {d && <>
        <h1 style={{ fontSize: 28 }}>{d.job_title}</h1>
        <p className="muted">{d.org}, {t('ma.slot.mins', { n: d.minutes })}, {t('ma.slot.mode.' + d.mode)}{d.place ? `: ${d.place}` : ''}</p>
        {d.status === 'offered' && <>
          <p>{t('ma.pub.pick')}</p>
          <div style={{ display: 'grid', gap: 8 }}>{d.slots.filter(x => x.status === 'open').map(x =>
            <button key={x.id} className={'btn' + (pick === x.id ? '' : ' ghost')} style={{ justifyContent: 'flex-start' }} onClick={() => setPick(x.id)}>
              {t.dateTime(x.start_at, { weekday: 'short' })}</button>)}</div>
          <button className="btn block" style={{ marginTop: 14 }} disabled={!pick || busy} onClick={book}>{t('ma.slot.confirm')}</button>
        </>}
        {d.status === 'booked' && d.booked && <p className="banner ok">{t('ma.pub.booked', { when: t.dateTime(d.booked.start_at, { weekday: 'long' }) })}</p>}
        {!['offered', 'booked'].includes(d.status) && <p className="muted">{t('ma.pub.closed')}</p>}
        <p className="note" style={{ marginTop: 16 }}>{t('ma.pub.login')} <a href="/login">{t('ma.pub.loginLink')}</a></p>
      </>}
      {err && <p className="bad-t" role="alert">{t.p(err)}</p>}
    </main>
  )
}

export default function SlotPage() { return <Suspense><SlotInner /></Suspense> }
