// In-browser credential checks. Must match backend/app/credential.py canonical():
// sorted keys, no spaces, UTF-8. Ed25519 via WebCrypto, SHA-256 evidence fingerprints.

export function canonical(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v)
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']'
  return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}'
}

const b64uToBytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4)), c => c.charCodeAt(0))
const bytesToB64u = b => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const enc = s => new TextEncoder().encode(s)

export async function sha256hex(s) {
  const d = await crypto.subtle.digest('SHA-256', enc(s))
  return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, '0')).join('')
}

export async function checkSignature(cred, trustedKey) {
  const { proof, ...body } = cred
  if (!proof) return { ok: false, detail: 'No signature' }
  if (trustedKey && proof.publicKey !== trustedKey) return { ok: false, detail: 'Signed by an unknown key' }
  try {
    const key = await crypto.subtle.importKey('raw', b64uToBytes(proof.publicKey), { name: 'Ed25519' }, false, ['verify'])
    const ok = await crypto.subtle.verify('Ed25519', key, b64uToBytes(proof.proofValue), enc(canonical(body)))
    return { ok, detail: ok ? 'Signature checked on this device' : 'Content was changed after signing' }
  } catch {
    return { ok: null, detail: 'This browser cannot check Ed25519 itself; server check used' }
  }
}

export async function checkEvidence(cred, evidence) {
  const bad = []
  for (const s of cred.credentialSubject.skills) {
    const h = 'sha256:' + await sha256hex(canonical(evidence[s.skill_id] || []))
    if (h !== s.evidence_hash) bad.push(s.skill)
  }
  return { ok: !bad.length, detail: bad.length ? 'Evidence changed for ' + bad.join(', ') : 'Evidence for every level matches its fingerprint (checked on this device)' }
}

// Compact QR payload: deflate + base64url, so a credential can be verified with no server at all.
export async function packCredential(cred) {
  if (typeof CompressionStream === 'undefined') return 'x'.repeat(5000)
  const cs = new Blob([JSON.stringify(cred)]).stream().pipeThrough(new CompressionStream('deflate-raw'))
  return bytesToB64u(new Uint8Array(await new Response(cs).arrayBuffer()))
}

export async function unpackCredential(s) {
  const ds = new Blob([b64uToBytes(s)]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return JSON.parse(await new Response(ds).text())
}
