'use client'
// Footer with the legal and trust links (privacy, terms, your data, grievance officer). Shown on public pages and in the app.
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import './legal.css'

export default function LegalFooter() {
  const t = useT()
  return (
    <footer className="lg-foot">
      <span>{t('lg.foot.line')}</span>
      <nav aria-label={t('lg.foot.aria')}>
        <Link href="/privacy">{t('lg.foot.privacy')}</Link>
        <Link href="/terms">{t('lg.foot.terms')}</Link>
        <Link href="/data">{t('lg.foot.data')}</Link>
        <Link href="/grievance">{t('lg.foot.grievance')}</Link>
      </nav>
    </footer>
  )
}
