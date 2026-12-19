import { Suspense } from 'react'
import Lab from '@/components/canvas/Lab'

// Experiment canvas. Lab reads ?field= and ?example= on the client.
export default function CanvasPage() {
  return (
    <Suspense fallback={<div className="skel" style={{ height: 240, borderRadius: 14 }} />}>
      <Lab />
    </Suspense>
  )
}
