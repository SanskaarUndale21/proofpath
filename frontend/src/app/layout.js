import './globals.css'
import './marker.css' // P4 theme overlay (Marker): see marker.css
import './tracks.css' // P3 tracks, pathway, modes and XP (Marker tokens only)
import { Bricolage_Grotesque, Noto_Sans, Noto_Sans_Devanagari, Noto_Sans_Kannada } from 'next/font/google'
import Shell from '@/components/Shell'

const display = Bricolage_Grotesque({ subsets: ['latin'], weight: ['500', '700'], variable: '--f-display', display: 'swap' })
const body = Noto_Sans({ subsets: ['latin'], weight: ['400', '600'], variable: '--f-body', display: 'swap' })
const deva = Noto_Sans_Devanagari({ subsets: ['devanagari'], weight: ['400', '600'], variable: '--f-deva', display: 'swap', preload: false })
const kn = Noto_Sans_Kannada({ subsets: ['kannada'], weight: ['400', '600'], variable: '--f-kn', display: 'swap', preload: false })

export const metadata = {
  title: 'ProofPath | Ability, proven',
  description: 'Show what you can do, in your language, on any phone. Get a credential employers verify in seconds.',
  manifest: '/manifest.webmanifest',
}
export const viewport = { width: 'device-width', initialScale: 1, themeColor: [{ media: '(prefers-color-scheme: light)', color: '#EFEBE0' }, { media: '(prefers-color-scheme: dark)', color: '#0B0B0A' }] }

// Set the theme and language before paint so there is no flash.
const themeScript = `try{var t=localStorage.getItem('pp_theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');document.documentElement.dataset.theme=t;var l=localStorage.getItem('pp_lang');if(l)document.documentElement.lang=l}catch(e){}`

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning className={[display.variable, body.variable, deva.variable, kn.variable].join(' ')}>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body><Shell>{children}</Shell></body>
    </html>
  )
}
