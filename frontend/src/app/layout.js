import './globals.css'
import './marker.css' // theme overlay (dark first, Linear / Vercel style): see marker.css
import './tracks.css' // P3 tracks, pathway, modes and XP (theme tokens only)
import { Geist, Geist_Mono, DM_Serif_Display, Noto_Sans_Devanagari, Noto_Sans_Kannada } from 'next/font/google'
import Shell from '@/components/Shell'

const body = Geist({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--f-body', display: 'swap' })
const mono = Geist_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--f-mono', display: 'swap' })
const serif = DM_Serif_Display({ subsets: ['latin'], weight: ['400'], style: ['normal', 'italic'], variable: '--f-serif', display: 'swap' })
const deva = Noto_Sans_Devanagari({ subsets: ['devanagari'], weight: ['400', '500', '600'], variable: '--f-deva', display: 'swap', preload: false })
const kn = Noto_Sans_Kannada({ subsets: ['kannada'], weight: ['400', '500', '600'], variable: '--f-kn', display: 'swap', preload: false })

export const metadata = {
  title: 'HireUp | Ability, proven',
  description: 'Show what you can do, in your language, on any phone. Get a credential employers verify in seconds.',
  manifest: '/manifest.webmanifest',
  metadataBase: new URL('https://proofpath-puce.vercel.app'),
  openGraph: { title: 'HireUp | Skill, tested. Evidence, kept. Proof, signed.', description: 'Skills tested on a short task, evidence kept, a signed credential an employer checks in seconds with a 9 digit code.',
    images: [{ url: '/landing/og.png', width: 1200, height: 630, alt: 'HireUp: Skill, tested. Evidence, kept. Proof, signed. A sample signed credential.' }], type: 'website' },
  twitter: { card: 'summary_large_image', images: ['/landing/og.png'] },
}
export const viewport = { width: 'device-width', initialScale: 1, themeColor: [{ media: '(prefers-color-scheme: light)', color: '#FFFFFF' }, { media: '(prefers-color-scheme: dark)', color: '#0A0A0B' }] }

// Set the theme and language before paint so there is no flash. First visit is dark; the toggle choice persists.
const themeScript = `try{var t=localStorage.getItem('pp_theme')||'dark';document.documentElement.dataset.theme=t;var l=localStorage.getItem('pp_lang');if(l)document.documentElement.lang=l}catch(e){}`

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning className={[body.variable, mono.variable, serif.variable, deva.variable, kn.variable].join(' ')}>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body><Shell>{children}</Shell></body>
    </html>
  )
}
