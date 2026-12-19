// In-browser credential verification (Ed25519 via WebCrypto). Owner: P3 + P4.
// Must match backend/app/credential.py: canonical() = sorted keys, no spaces, UTF-8;
// checkShape() mirrors _shape_problems() and _banned_keys(). The chain check needs the
// server's credential store, so it is done by POST /api/verify only.

export function canonical(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v)
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']'
  return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}'
}

const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4)), c => c.charCodeAt(0))
const b64u = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x)
const BANNED_WORDS = ['college', 'marks', 'gender', 'tier']

function bannedKeys(o, path = '') {
  if (Array.isArray(o)) return o.flatMap((v, i) => bannedKeys(v, `${path}[${i}]`))
  if (!isObj(o)) return []
  return Object.entries(o).flatMap(([k, v]) => {
    const here = path ? `${path}.${k}` : k
    return (BANNED_WORDS.some(w => k.toLowerCase().includes(w)) ? [here] : []).concat(bannedKeys(v, here))
  })
}

// Structural checks without crypto. Returns [{name, ok, detail}].
export function checkShape(cred) {
  const p = []
  if (!isObj(cred)) return [{ name: 'schema', ok: false, detail: 'Credential is not a JSON object' }]
  if (!(cred.type || []).includes('VerifiableCredential')) p.push('type must include VerifiableCredential')
  if (!String(cred.id || '').startsWith('urn:proofpath:cred:')) p.push('id missing or not a ProofPath credential id')
  if (!isObj(cred.issuer) || !cred.issuer.id) p.push('issuer.id missing')
  if (typeof cred.validFrom !== 'string') p.push('validFrom missing')
  const sub = isObj(cred.credentialSubject) ? cred.credentialSubject : {}
  if (!String(sub.id || '').startsWith('urn:proofpath:learner:')) p.push('credentialSubject.id missing')
  if (!Array.isArray(sub.skills)) p.push('credentialSubject.skills must be a list')
  for (const s of Array.isArray(sub.skills) ? sub.skills : []) {
    if (!isObj(s) || !s.skill_id || !Number.isInteger(s.level) || s.level < 0 || s.level > 4)
      p.push('bad skill entry: needs skill_id and integer level 0 to 4')
  }
  const pr = cred.proof
  if (!isObj(pr) || !['publicKey', 'proofValue', 'verificationMethod'].every(k => typeof pr[k] === 'string'))
    p.push('proof needs publicKey, proofValue and verificationMethod')
  const banned = bannedKeys(cred)
  return [
    { name: 'schema', ok: !p.length, detail: p.length ? p.slice(0, 3).join('; ') : 'All required fields present, levels are whole numbers 0 to 4' },
    { name: 'no_identity', ok: !banned.length, detail: banned.length ? 'Forbidden field: ' + banned.slice(0, 3).join(', ') : 'No college, marks or gender inside' },
  ]
}

async function issuerIdFor(publicKeyB64) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', unb64u(publicKeyB64)))
  return 'did:proofpath:' + b64u(h.slice(0, 16))
}

// Returns {ok, detail, checks}. ok: true / false, or null when this browser cannot do Ed25519
// (the page then relies on the server check). `ok` and `detail` keep the shape Verify.jsx uses.
export async function verifyLocal(cred, trustedKeyB64) {
  const checks = checkShape(cred)
  const fail = detail => ({ ok: false, detail, checks })
  if (!checks.every(c => c.ok)) return fail(checks.find(c => !c.ok).detail)
  const { proof, ...body } = cred

  let issuerOk = !trustedKeyB64 || proof.publicKey === trustedKeyB64, issuerDetail = issuerOk ? '' : 'Unknown issuer key'
  try {
    const want = await issuerIdFor(proof.publicKey)
    if (issuerOk && (proof.verificationMethod !== want || cred.issuer.id !== want)) {
      issuerOk = false; issuerDetail = 'Issuer id does not match the signing key'
    }
  } catch { issuerOk = false; issuerDetail = 'Public key is not valid base64url' }
  checks.push({ name: 'issuer', ok: issuerOk, detail: issuerOk ? 'Signed by the known ProofPath key' : issuerDetail })
  if (!issuerOk) return fail(issuerDetail)

  let key
  try {
    key = await crypto.subtle.importKey('raw', unb64u(proof.publicKey), { name: 'Ed25519' }, false, ['verify'])
  } catch (e) {
    if (e && e.name === 'NotSupportedError')
      return { ok: null, detail: 'This browser cannot check Ed25519, using server check', checks }
    checks.push({ name: 'signature', ok: false, detail: 'Public key is broken' })
    return fail('Public key is broken')
  }
  let ok = false
  try {
    ok = await crypto.subtle.verify('Ed25519', key, unb64u(proof.proofValue), new TextEncoder().encode(canonical(body)))
  } catch { ok = false }
  checks.push({ name: 'signature', ok, detail: ok ? 'Content unchanged since signing' : 'Content was changed or signature is broken' })
  return { ok, detail: ok ? 'Signature checked on this device' : 'Content was changed', checks }
}
