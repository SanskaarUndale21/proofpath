import './globals.css'
import Shell from '@/components/Shell'

export const metadata = {
  title: 'ProofPath | Ability, proven',
  description: 'Show what you can do, in your language, on any phone. Get a credential employers verify in seconds.',
  manifest: '/manifest.webmanifest',
}
export const viewport = { width: 'device-width', initialScale: 1, themeColor: [{ media: '(prefers-color-scheme: light)', color: '#F6F1E4' }, { media: '(prefers-color-scheme: dark)', color: '#0D1A19' }] }

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preload" href="/fonts/dm-serif.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <script dangerouslySetInnerHTML={{ __html: "try{var d=document.documentElement,t=localStorage.getItem('pp_theme')||(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light');d.dataset.theme=t;d.classList.add('js')}catch(e){}" }} />
      </head>
      <body><Shell>{children}</Shell></body>
    </html>
  )
}
