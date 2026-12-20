// Public profile: server side fetch for Open Graph link previews, client view for the text (useT).
import ProfileView from '@/components/trust/ProfileView'

const BACKEND = process.env.BACKEND_URL || 'http://127.0.0.1:8000'

async function load(ref) {
  try {
    const r = await fetch(`${BACKEND}/api/public/p/${encodeURIComponent(ref)}`, { cache: 'no-store' })
    return r.ok ? await r.json() : null
  } catch { return null }
}

export async function generateMetadata({ params }) {
  const { ref } = await params
  const p = await load(ref)
  if (!p) return { title: 'Profile not shared | ProofPath', robots: { index: false } }
  const title = `${p.og.title} | ProofPath`
  return {
    title, description: p.og.description,
    alternates: { canonical: p.url },
    openGraph: { title: p.og.title, description: p.og.description, url: p.url, siteName: 'ProofPath', type: 'profile' },
    twitter: { card: 'summary', title: p.og.title, description: p.og.description },
  }
}

export default async function Page({ params }) {
  const { ref } = await params
  const p = await load(ref)
  return <ProfileView initial={p} refName={ref} />
}
