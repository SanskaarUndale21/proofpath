import './globals.css'
import Shell from '@/components/Shell'

export const metadata = {
  title: 'ProofPath | Ability, proven',
  description: 'Show what you can do, in your language, on any phone. Get a credential employers verify in seconds.',
  manifest: '/manifest.webmanifest',
}
export const viewport = { width: 'device-width', initialScale: 1, themeColor: '#0B1220' }

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body><Shell>{children}</Shell></body>
    </html>
  )
}
