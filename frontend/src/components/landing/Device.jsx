// Device frames for real product screenshots (public/landing/shots). CSS only, no images for the frame.
// Phone: 390:844 screen. Laptop: 16:10 screen with a base. Screenshots are AVIF first, WebP fallback.
import './device.css'

const S = '/landing/shots/'

function Shot({ name, w, ws, h, alt, sizes }) {
  return (
    <picture>
      <source type="image/avif" srcSet={ws.map(x => `${S}${name}-${x}.avif ${x}w`).join(', ')} sizes={sizes} />
      <source type="image/webp" srcSet={ws.map(x => `${S}${name}-${x}.webp ${x}w`).join(', ')} sizes={sizes} />
      <img src={`${S}${name}-${ws[0]}.webp`} width={w} height={h} alt={alt} loading="lazy" decoding="async" />
    </picture>
  )
}

export function Phone({ name, alt, className = '' }) {
  return (
    <div className={'dv-phone ' + className}>
      <span className="dv-pill" aria-hidden="true" />
      <div className="dv-screen"><Shot name={name} ws={[390, 780]} w={390} h={844} alt={alt} sizes="(max-width: 900px) 70vw, 300px" /></div>
    </div>
  )
}

export function Laptop({ name, alt, className = '' }) {
  return (
    <div className={'dv-laptop ' + className}>
      <div className="dv-lscreen"><Shot name={name} ws={[960, 1600]} w={1440} h={900} alt={alt} sizes="(max-width: 900px) 92vw, 620px" /></div>
      <div className="dv-base" aria-hidden="true"><i /></div>
    </div>
  )
}
