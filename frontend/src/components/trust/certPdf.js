// Certificate PDF made in the browser: the certificate is drawn on a canvas (so Hindi and Kannada text renders with the
// page fonts), saved as JPEG, and wrapped in a one page A4 PDF (the JPEG goes in as-is with DCTDecode). Includes a QR
// code that opens the verify page.
import QRCode from 'qrcode'

const W = 1240, H = 1754   // A4 at 150 dpi

function wrap(ctx, text, x, y, max, lh) {
  const words = String(text || '').split(' ')
  let line = ''
  for (const w of words) {
    const test = line ? line + ' ' + w : w
    if (ctx.measureText(test).width > max && line) { ctx.fillText(line, x, y); line = w; y += lh } else line = test
  }
  if (line) ctx.fillText(line, x, y)
  return y + lh
}

export async function drawCertificate(p, t) {
  const c = document.createElement('canvas')
  c.width = W; c.height = H
  const x = c.getContext('2d')
  const font = getComputedStyle(document.body).fontFamily || 'sans-serif'
  const ink = '#17191C', mut = '#5E625F', seal = '#0E5A4A', line = '#DEDCD5'
  x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, W, H)
  x.strokeStyle = seal; x.lineWidth = 3; x.strokeRect(50, 50, W - 100, H - 100)
  x.strokeStyle = line; x.lineWidth = 1; x.strokeRect(64, 64, W - 128, H - 128)
  x.fillStyle = seal; x.fillRect(110, 120, 16, 16)
  x.font = `600 30px ${font}`; x.fillStyle = ink; x.fillText('ProofPath', 140, 136)
  x.font = `400 26px ${font}`; x.fillStyle = mut; x.fillText(t('tr.pdf.title'), 110, 210)
  x.font = `600 64px ${font}`; x.fillStyle = ink
  let y = wrap(x, p.name || t('tr.pf.anon'), 110, 300, W - 220, 76)
  if (p.role) { x.font = `400 30px ${font}`; x.fillStyle = mut; y = wrap(x, t('tr.pf.for', { r: p.role }), 110, y + 4, W - 220, 40) }
  if (p.headline) { x.font = `400 26px ${font}`; x.fillStyle = mut; y = wrap(x, p.headline, 110, y + 4, W - 220, 36) }
  y += 30
  x.strokeStyle = line; x.beginPath(); x.moveTo(110, y); x.lineTo(W - 110, y); x.stroke(); y += 50
  x.font = `600 22px ${font}`; x.fillStyle = mut; x.fillText(t('tr.pf.skills').toUpperCase(), 110, y); y += 46
  for (const s of (p.skills || []).slice(0, 12)) {
    x.font = `600 30px ${font}`; x.fillStyle = ink; x.fillText(s.skill, 110, y)
    for (let i = 0; i < 4; i++) { x.fillStyle = i < s.level ? seal : '#E7E5DF'; x.fillRect(W - 420 + i * 30, y - 20, 22, 22) }
    x.font = `400 24px ${font}`; x.fillStyle = mut; x.fillText(t('tr.pf.level.' + s.level), W - 290, y)
    if (s.evidence?.length) { x.font = `400 20px ${font}`; x.fillText(t('tr.pf.by') + ': ' + s.evidence.map(e => t.p(e.label)).join(', '), 110, y + 30); y += 30 }
    y += 56
    if (y > H - 520) break
  }
  const cr = p.credential
  if (cr) {
    const top = H - 470
    x.strokeStyle = line; x.beginPath(); x.moveTo(110, top); x.lineTo(W - 110, top); x.stroke()
    const qr = new Image()
    qr.src = await QRCode.toDataURL(cr.verify_url, { margin: 1, width: 300, color: { dark: '#17191C', light: '#FFFFFF' } })
    await new Promise(r => { qr.onload = r; qr.onerror = r })
    x.drawImage(qr, W - 410, top + 40, 300, 300)
    x.font = `400 20px ${font}`; x.fillStyle = mut; x.fillText(t('tr.pf.scan'), W - 410, top + 370)
    x.font = `600 22px ${font}`; x.fillStyle = mut; x.fillText(t('tr.pf.cred').toUpperCase(), 110, top + 64)
    x.font = `500 48px ui-monospace, Consolas, monospace`; x.fillStyle = ink
    x.fillText(String(cr.code).replace(/(\d{3})(?=\d)/g, '$1 '), 110, top + 136)
    x.font = `400 24px ${font}`; x.fillStyle = mut
    let yy = top + 190
    yy = wrap(x, t('tr.pdf.issuer', { i: cr.issuer || 'ProofPath' }), 110, yy, 640, 34)
    yy = wrap(x, t('tr.pf.issued', { d: t.date(cr.issued) }) + '   ' + t('tr.pf.until', { d: t.date(cr.valid_until) }), 110, yy, 640, 34)
    yy = wrap(x, t('tr.pdf.verifyAt', { u: cr.verify_url }), 110, yy, 640, 34)
    x.font = `400 19px ${font}`
    wrap(x, t('tr.pdf.footer'), 110, yy + 14, 640, 28)
  }
  return c
}

function jpegPdf(jpeg, w, h) {
  // A4 in points
  const PW = 595.28, PH = 841.89
  const enc = new TextEncoder()
  const parts = [], offs = []
  let len = 0
  const push = b => { const u = typeof b === 'string' ? enc.encode(b) : b; parts.push(u); len += u.length }
  const obj = (n, body) => { offs[n] = len; push(`${n} 0 obj\n`); body(); push('\nendobj\n') }
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')
  obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'))
  obj(2, () => push('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'))
  obj(3, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`))
  obj(4, () => { push(`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`); push(jpeg); push('\nendstream') })
  const draw = `q ${PW} 0 0 ${PH} 0 0 cm /Im0 Do Q`
  obj(5, () => push(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`))
  obj(6, () => push('<< /Producer (ProofPath) /Title (Skills credential) >>'))
  const xref = len
  push(`xref\n0 7\n0000000000 65535 f \n`)
  for (let i = 1; i <= 6; i++) push(String(offs[i]).padStart(10, '0') + ' 00000 n \n')
  push(`trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF`)
  return new Blob(parts, { type: 'application/pdf' })
}

export async function downloadCertificate(p, t, name = 'proofpath-credential.pdf') {
  const c = await drawCertificate(p, t)
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.92))
  const jpeg = new Uint8Array(await blob.arrayBuffer())
  const pdf = jpegPdf(jpeg, c.width, c.height)
  const url = URL.createObjectURL(pdf)
  const a = document.createElement('a')
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 3000)
}
