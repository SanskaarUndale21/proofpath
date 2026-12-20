'use client'
// Message templates (package C): system templates in English, Hindi and Kannada. The org can copy one and edit it per
// language; the copy is used for every message of that kind, the system text stays as the fallback.
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { comms } from '@/lib/api_comms'
import { useHireMe } from '@/lib/api_hire'
import { ErrorState, PageHead, useLoad } from '@/components/recruit/kit'
import { Icon, SkelCard, useUI } from '@/components/ui'
import '@/components/recruit/comms/comms.css'

const SAMPLE = { first_name_or_alias: 'Asha', job_title: 'Junior software developer', link: '/l/applications?id=app_demo', slot_time: '23 Dec 2026, 3:00 pm IST',
  skill_gap: 'SQL level 2', reply_by: '2026-12-28', note: '' }
const fill = (s, v) => (s || '').replace(/\{(\w+)\}/g, (_, k) => v[k] ?? v[k === 'name' ? 'first_name_or_alias' : k] ?? '').replace(/[ \t]+([,.:])/g, '$1')

export default function Templates() {
  const t = useT()
  const { toast } = useUI()
  const me = useHireMe(true)
  const { data, err, reload, setData } = useLoad(() => comms.templates(), [])
  const [key, setKey] = useState('slot_offer'), [lang, setLang] = useState(t.lang), [f, setF] = useState({ title: '', body: '' }), [busy, setBusy] = useState(false), [msg, setMsg] = useState('')
  const tpl = useMemo(() => data?.items.find(x => x.key === key), [data, key])
  useEffect(() => { if (tpl) setF({ title: tpl.langs[lang].title, body: tpl.langs[lang].body }); setMsg('') }, [tpl, lang])
  if (err) return <ErrorState err={err} onRetry={reload} />
  if (!data) return <><PageHead title={t('rc.tp.title')} /><SkelCard /><SkelCard /></>
  const canEdit = me?.can?.move
  const vars = { ...SAMPLE, org: me?.org_name || 'Rao Softworks' }
  const changed = tpl && (f.title !== tpl.langs[lang].title || f.body !== tpl.langs[lang].body)
  async function save(reset) {
    setBusy(true); setMsg('')
    try {
      const r = await comms.saveTemplate(key, reset ? { lang, reset: true } : { lang, title: f.title, body: f.body })
      setData(d => ({ ...d, items: d.items.map(x => x.key === key ? r : x) }))
      toast(reset ? t('rc.tp.resetDone') : t('rc.tp.saved'))
    } catch (e) { setMsg(e.message) } finally { setBusy(false) }
  }
  const groups = [['pick', data.items.filter(x => x.pick)], ['auto', data.items.filter(x => !x.pick)]]
  return (
    <>
      <PageHead kicker={<Link href="/r/me">{t('rc.tp.back')}</Link>} title={t('rc.tp.title')} sub={t('rc.tp.sub')} />
      <div className="pc-tpl">
        <nav className="pc-tpl-list" aria-label={t('rc.tp.title')}>
          {groups.map(([g, xs]) => <div key={g} style={{ display: 'contents' }}>
            <h4>{t('rc.tp.group.' + g)}</h4>
            {xs.map(x => <button key={x.key} className={x.key === key ? 'on' : ''} onClick={() => setKey(x.key)}>
              <span>{t.has('rc.tpl.' + x.key) ? t('rc.tpl.' + x.key) : x.name}</span>{x.custom.length > 0 && <span className="tag ac">{t('rc.tp.own')}</span>}</button>)}
          </div>)}
        </nav>
        {tpl && <section className="card" style={{ padding: 16 }}>
          <div className="spread"><h2 style={{ margin: 0 }}>{t.has('rc.tpl.' + key) ? t('rc.tpl.' + key) : tpl.name}</h2>
            <div className="seg" style={{ margin: 0 }}>{['en', 'hi', 'kn'].map(l => <button key={l} className={lang === l ? 'on' : ''} onClick={() => setLang(l)}>{t('rc.lang.' + l)}</button>)}</div></div>
          <p className="note">{tpl.pick ? t('rc.tp.pickNote') : t('rc.tp.autoNote')} {tpl.langs[lang].custom ? t('rc.tp.isOwn') : t('rc.tp.isSystem')}</p>
          <label className="lbl">{t('rc.tp.subject')}</label>
          <input value={f.title} maxLength={200} disabled={!canEdit} onChange={e => setF({ ...f, title: e.target.value })} lang={lang} />
          <label className="lbl">{t('rc.tp.body')}</label>
          <textarea value={f.body} maxLength={2000} disabled={!canEdit} onChange={e => setF({ ...f, body: e.target.value })} style={{ minHeight: 150 }} lang={lang} />
          <div className="pc-vars">{data.vars.map(v => <button key={v} type="button" className="chip" disabled={!canEdit} onClick={() => setF({ ...f, body: f.body + ' {' + v + '}' })}>{'{' + v + '}'}</button>)}</div>
          <div className="cap" style={{ marginTop: 14 }}>{t('rc.tp.preview')}</div>
          <div className="pc-preview" lang={lang}><b>{fill(f.title, vars)}</b><p>{fill(f.body, vars)}</p></div>
          <p className="note">{t('rc.tp.varsNote')}</p>
          {msg && <p className="note bad-t">{t.p(msg)}</p>}
          {canEdit ? <div className="row" style={{ marginTop: 10 }}>
            <button className="btn" disabled={busy || !changed} onClick={() => save(false)}><Icon n="check" size={16} /> {t('rc.tp.save')}</button>
            {tpl.langs[lang].custom && <button className="btn ghost" disabled={busy} onClick={() => save(true)}><Icon n="again" size={16} /> {t('rc.tp.reset')}</button>}
          </div> : <p className="note">{t('rc.tp.readOnly')}</p>}
          <p className="note pc-legal">{t('rc.cmp.legal')}</p>
        </section>}
      </div>
    </>
  )
}
