'use client'
// Internal comment thread for one application (package D). Never shown to the candidate.
import { useState } from 'react'
import { useT } from '@/lib/i18n'
import { Icon, useUI } from '@/components/ui'
import { ErrorState, useLoad } from '@/components/recruit/kit'
import { team } from '@/lib/api_team'
import { ago } from './notif'
import MentionInput from './MentionInput'

function Body({ text, handles }) {
  const set = new Set((handles || []).map(h => h.toLowerCase()))
  const parts = text.split(/(@[\w.-]+)/g)
  return <p className="pt-cbody">{parts.map((p, i) => p.startsWith('@') && set.has(p.slice(1).toLowerCase())
    ? <mark key={i} className="pt-at">{p}</mark> : <span key={i}>{p}</span>)}</p>
}

export default function CommentThread({ appId }) {
  const t = useT(), { toast } = useUI()
  const { data, err, loading, reload, setData } = useLoad(() => team.comments(appId), [appId])
  const [busy, setBusy] = useState(false)
  async function send(body) {
    setBusy(true)
    try { const r = await team.comment(appId, body); setData(d => ({ ...d, items: r.items })); toast(t('rt.cm.posted')); return true }
    catch (e) { toast(t.p(e.message)); return false } finally { setBusy(false) }
  }
  if (err && !data) return <ErrorState err={err} onRetry={reload} />
  const items = data?.items || []
  return (
    <div className="pt-thread">
      <p className="pt-private"><Icon n="lock" size={14} /> {t('rt.cm.private')}</p>
      {loading && !data ? <p className="muted">{t('r.kit.loading')}</p> : !items.length ? <p className="muted">{t('rt.cm.none')}</p> : (
        <ol className="pt-clist">
          {items.map(c => (
            <li key={c.id} className={c.mine ? 'mine' : ''}>
              <div className="pt-chead"><span className="pt-av" aria-hidden="true">{(c.author.name || '?').slice(0, 1).toUpperCase()}</span>
                <b>{c.author.name}</b><small className="muted">{t('rt.role.' + c.author.team_role)} · {ago(t, c.at)}</small></div>
              <Body text={c.body} handles={c.mentions} />
            </li>
          ))}
        </ol>
      )}
      <MentionInput members={data?.members || []} onSend={send} busy={busy} />
    </div>
  )
}
