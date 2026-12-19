// Used by test_p3.py: runs frontend/src/lib/verify.js (the browser verifier) under Node on a
// credential issued by the Python backend.
// Usage: node verify_cross.mjs <verify.js> <cred.json> <trusted issuer public key b64url>
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const [, , verifyPath, credPath, trustedKey] = process.argv
const { verifyLocal } = await import(pathToFileURL(verifyPath).href)
const cred = JSON.parse(readFileSync(credPath, 'utf8'))
const res = await verifyLocal(cred, trustedKey)
process.stdout.write(JSON.stringify(res))
