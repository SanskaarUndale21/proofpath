'use client'
// Small shared pieces for the trust screens: delivery status tag, toggle row.
import { useT } from '@/lib/i18n'
import './trust.css'

export function stKey(s = '') {
  if (s.startsWith('skipped (no provider')) return 'skip_prov'
  if (s.startsWith('skipped (no address')) return 'skip_addr'
  if (s.startsWith('sent (dry')) return 'dry'
  return s
}
const TONE = { sent: 'ok', delivered: 'ok', dry: 'ok', queued: 'warn', retry: 'warn', failed: 'bad', skip_prov: '', skip_addr: '' }

export function StatusTag({ status }) {
  const t = useT()
  const k = stKey(status)
  return <span className={'tx-tag ' + (TONE[k] ?? '')}>{t('tr.st.' + k)}</span>
}

export function Toggle({ checked, onChange, title, sub, disabled }) {
  return (
    <label className={'tx-toggle' + (disabled ? ' dis' : '')}>
      <input type="checkbox" checked={!!checked} disabled={disabled} onChange={e => onChange?.(e.target.checked)} />
      <span><b>{title}</b>{sub && <small>{sub}</small>}</span>
    </label>
  )
}

export const evLabel = (t, ev) => (ev && t('tr.ev.' + ev) !== 'tr.ev.' + ev ? t('tr.ev.' + ev) : t('tr.ev.other'))
