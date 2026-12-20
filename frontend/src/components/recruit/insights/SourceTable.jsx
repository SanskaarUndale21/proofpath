'use client'
// Source quality: where applicants came from, how often they reach shortlist and offer, median proof score.
import { useT } from '@/lib/i18n'
import { DataTable } from '@/components/recruit/kit'
import { Bar, pctOf } from './parts'

export default function SourceTable({ rows }) {
  const t = useT()
  const best = Math.max(0.0001, ...rows.map(r => r.shortlist_rate || 0))
  const cols = [
    { key: 'source', label: t('ri.src.source'), render: r => <b>{t('ri.src.' + r.source)}</b>, width: 'minmax(110px, 1.2fr)' },
    { key: 'applicants', label: t('ri.src.applicants'), render: r => t.num(r.applicants), width: '0.7fr' },
    { key: 'shortlist_rate', label: t('ri.src.short'), width: '1.4fr',
      render: r => r.applicants ? <span className="pi-cellbar"><Bar value={r.shortlist_rate} max={best} label={pctOf(t, r.shortlist_rate)} /><b>{pctOf(t, r.shortlist_rate)}</b></span> : <span className="pi-na">-</span> },
    { key: 'offer_rate', label: t('ri.src.offer'), render: r => r.applicants ? pctOf(t, r.offer_rate) : '-', width: '0.8fr' },
    { key: 'median_proof', label: t('ri.src.proof'), render: r => r.median_proof == null ? '-' : t('ri.outOf', { n: r.median_proof }), width: '0.9fr' },
  ]
  const used = rows.filter(r => r.applicants), unused = rows.filter(r => !r.applicants)
  return <>
    <DataTable cols={cols} rows={used} keyOf={r => r.source} />
    {unused.length > 0 && <p className="pi-sub" style={{ marginTop: 8 }}>{t('ri.src.unused', { s: t.list(unused.map(r => t('ri.src.' + r.source))) })}</p>}
  </>
}
