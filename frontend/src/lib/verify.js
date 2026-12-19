// In-browser credential checks. Must match backend/app/credential.py: canonical() = sorted keys,
// no spaces, UTF-8; checkShape() mirrors _shape_problems() and _banned_keys(). Ed25519 via WebCrypto,
// SHA-256 evidence fingerprints. The chain, status and evidence store checks need the server, so
// POST /api/verify does them.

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
  let key
  try {
    key = await crypto.subtle.importKey('raw', b64uToBytes(proof.publicKey), { name: 'Ed25519' }, false, ['verify'])
  } catch (e) {
    if (e && e.name === 'NotSupportedError') return { ok: null, detail: 'This browser cannot check Ed25519 itself; server check used' }
    return { ok: false, detail: 'Public key is broken' }
  }
  let ok = false
  try {
    ok = await crypto.subtle.verify('Ed25519', key, b64uToBytes(proof.proofValue), enc(canonical(body)))
  } catch { ok = false }
  return { ok, detail: ok ? 'Signature checked on this device' : 'Content was changed after signing' }
}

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

// Structural checks without crypto. Returns [{name, ok, detail}] for schema and no_identity.
export function checkShape(cred) {
  const p = []
  if (!isObj(cred)) return [{ name: 'schema', ok: false, detail: 'Credential is not a JSON object' }]
  if (!(Array.isArray(cred.type) ? cred.type : []).includes('VerifiableCredential')) p.push('type must include VerifiableCredential')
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
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', b64uToBytes(publicKeyB64)))
  return 'did:proofpath:' + bytesToB64u(h.slice(0, 16))
}

// Same checks as the server minus the store: schema, no_identity, issuer, signature.
// Returns {ok, detail, checks}. ok is null when this browser cannot do Ed25519 (use the server check).
export async function verifyLocal(cred, trustedKey) {
  const checks = checkShape(cred)
  const fail = detail => ({ ok: false, detail, checks })
  if (!checks.every(c => c.ok)) return fail(checks.find(c => !c.ok).detail)
  const { proof } = cred
  let issuerOk = !trustedKey || proof.publicKey === trustedKey, issuerDetail = issuerOk ? '' : 'Signed by an unknown key'
  try {
    const want = await issuerIdFor(proof.publicKey)
    if (issuerOk && (proof.verificationMethod !== want || cred.issuer.id !== want)) {
      issuerOk = false; issuerDetail = 'Issuer id does not match the signing key'
    }
  } catch { issuerOk = false; issuerDetail = 'Public key is not valid base64url' }
  checks.push({ name: 'issuer', ok: issuerOk, detail: issuerOk ? 'Signed by the known ProofPath key' : issuerDetail })
  if (!issuerOk) return fail(issuerDetail)
  const sig = await checkSignature(cred)
  checks.push({ name: 'signature', ok: sig.ok, detail: sig.detail })
  return { ok: sig.ok, detail: sig.detail, checks }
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
