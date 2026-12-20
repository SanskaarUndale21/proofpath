'use client'
// Template select for the composer. Props: { value, onChange, items } (items from comms.templates()).
import { useT } from '@/lib/i18n'
import { PICK_TEMPLATES } from '@/lib/api_comms'

export default function TemplatePicker({ value, onChange, items }) {
  const t = useT()
  const keys = (items?.length ? items.filter(x => x.pick).map(x => x.key) : PICK_TEMPLATES)
  return (
    <select className="pc-select" value={value} onChange={e => onChange(e.target.value)} aria-label={t('rc.cmp.template')}>
      {keys.map(k => <option key={k} value={k}>{t('rc.tpl.' + k)}{items?.find(x => x.key === k)?.custom?.length ? ' *' : ''}</option>)}
    </select>
  )
}
