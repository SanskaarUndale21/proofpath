import { Suspense } from 'react'
import Lab from '@/components/canvas/Lab'
import CanvasGuard from '@/components/integrity/CanvasGuard'

// Experiment canvas. Lab reads ?field= and ?example= on the client.
export default function CanvasPage() {
  return (
    <Suspense fallback={<div className="skel" style={{ height: 240, borderRadius: 14 }} />}>
      <CanvasGuard><Lab /></CanvasGuard>
    </Suspense>
  )
}
