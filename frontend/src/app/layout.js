import './globals.css'
import Shell from '@/components/Shell'

export const metadata = {
  title: 'ProofPath | Ability, proven',
  description: 'Show what you can do, in your language, on any phone. Get a credential employers verify in seconds.',
  manifest: '/manifest.webmanifest',
}
export const viewport = { width: 'device-width', initialScale: 1, themeColor: [{ media: '(prefers-color-scheme: light)', color: '#F7F6F2' }, { media: '(prefers-color-scheme: dark)', color: '#0E1116' }] }

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: "try{var t=localStorage.getItem('pp_theme')||(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light');document.documentElement.dataset.theme=t}catch(e){}" }} />
      </head>
      <body><Shell>{children}</Shell></body>
    </html>
  )
}
