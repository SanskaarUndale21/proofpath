'use client'
// Watch: curated videos for one skill (embedded with youtube-nocookie when they are on YouTube),
// plus a YouTube search in the learner's language. Then a 3 minute recap check, so watching turns into proof.
import { Suspense, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { api } from '@/lib/api'
import { useLang, useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { Icon, Skel, useUI } from '@/components/ui'
import { XpBurst, modeHref } from '@/components/Tracks'

export default function Page() { return <Suspense fallback={<Skel h={260} />}><Watch /></Suspense> }

function Watch() {
  const t = useT(), { lang } = useLang(), q = useSearchParams(), sid = q.get('skill'), track = q.get('track')
  const { user } = useAuth()
  const { toast } = useUI()
  const [v, setV] = useState(null), [i, setI] = useState(0), [err, setErr] = useState(''), [done, setDone] = useState(null)
  const t0 = useRef(Date.now())
  useEffect(() => { if (sid) api.videos(sid, lang).then(setV).catch(e => setErr(e.message)) }, [sid, lang])
  const back = track ? `/l/track?id=${track}` : '/l/path'
  const cur = v?.videos[i]

  async function finish() {
    try {
      const r = await api.progress(user.learner_id, { kind: 'video', ref: cur ? cur.url : 'search', skill_id: sid, minutes: Math.max(1, Math.round((Date.now() - t0.current) / 60000)) })
      setDone(r.xp || 0)
      if (!r.xp) toast(t('watch.marked'))
    } catch (e) { toast(e.message) }
  }

  return (
    <>
      <div className="closebar">
        <Link href={back} aria-label={t('close')}><Icon n="x" /></Link>
        <span className="kicker" style={{ margin: 0 }}>{t('m_watch')}{v ? `: ${t.p(v.skill)}` : ''}</span>
      </div>
      <div className="meter"><i style={{ width: (done !== null ? 100 : v ? 50 : 0) + '%' }} /></div>
      {err && <p className="bad-t">{err}</p>}
      {!v ? <Skel h={260} style={{ marginTop: 14 }} /> : <>
        {cur ? <>
          <div className="vframe" style={{ marginTop: 14 }}>
            {cur.embed ? <iframe src={`https://www.youtube-nocookie.com/embed/${cur.embed}`} title={cur.title} loading="lazy"
              allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" allowFullScreen />
              : <div style={{ display: 'grid', placeItems: 'center', height: '100%', color: '#F1EEE4', padding: 20, textAlign: 'center' }}>
                <div><Icon n="video" size={40} /><p>{t('watch.ownSite')}</p>
                  <a className="btn" href={cur.url} target="_blank" rel="noreferrer">{t('watch.open')}</a></div></div>}
          </div>
          <h2 style={{ marginTop: 12 }}>{cur.title}</h2>
          <p className="note">{t('watch.meta', { n: cur.minutes, lang: t.p(cur.language), data: t.p(cur.data_use) })}</p>
          {v.videos.length > 1 && <div className="row">{v.videos.map((x, k) =>
            <button key={k} className={'chip' + (k === i ? ' on' : '')} onClick={() => setI(k)}>{t('watch.video', { n: k + 1 })}</button>)}</div>}
        </> : (
          <div className="card" style={{ marginTop: 14 }}>
            <b>{t('watch.none', { s: t.p(v.skill) })}</b>
            <p className="muted">{t('watch.noneB')}</p>
          </div>
        )}
        <div className="sec"><h3>{t('watch.more')}</h3></div>
        <div className="row">{v.searches.map(s => <a key={s.label} className="btn ghost sm" href={s.url} target="_blank" rel="noreferrer"><Icon n="search" size={16} /> {t.p(s.label)}</a>)}</div>
        <p className="note">{t('watch.data')}</p>

        <div className="donebar">
          {done !== null ? <><XpBurst n={done} label="xp.forWatching" />
            <Link className="btn" href={modeHref('check', { skill: sid, track })}><Icon n="target" size={18} /> {t('watch.recap')}</Link></>
            : <><span><b>{t('watch.watched')}</b><span className="mini" style={{ display: 'block' }}>{t('watch.xpNote', { n: 5 })}</span></span>
              <button className="btn" onClick={finish}><Icon n="tick" size={18} /> {t('watch.mark')}</button></>}
        </div>
      </>}
    </>
  )
}
