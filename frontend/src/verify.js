// In-browser credential verification (Ed25519 via WebCrypto). Owner: P3 + P4.
// Must match backend/app/credential.py canonical(): sorted keys, no spaces, UTF-8.

export function canonical(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v)
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']'
  return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}'
}

const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4)), c => c.charCodeAt(0))

export async function verifyLocal(cred, trustedKeyB64) {
  const { proof, ...body } = cred
  if (!proof) return { ok: false, detail: 'No proof' }
  if (trustedKeyB64 && proof.publicKey !== trustedKeyB64) return { ok: false, detail: 'Unknown issuer key' }
  try {
    const key = await crypto.subtle.importKey('raw', unb64u(proof.publicKey), { name: 'Ed25519' }, false, ['verify'])
    const ok = await crypto.subtle.verify('Ed25519', key, unb64u(proof.proofValue), new TextEncoder().encode(canonical(body)))
    return { ok, detail: ok ? 'Signature checked on this device' : 'Content was changed' }
  } catch (e) {
    return { ok: null, detail: 'This browser cannot check Ed25519, using server check' }
  }
}
