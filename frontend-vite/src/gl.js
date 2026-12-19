// Capability check for the 3D hero (kept separate so three.js stays out of the main bundle).
export const canRender3D = () => {
  try {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false
    if (navigator.connection?.saveData) return false
    if (innerWidth < 900) return false
    if ((navigator.deviceMemory || 8) < 4 || (navigator.hardwareConcurrency || 8) < 4) return false
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch { return false }
}

