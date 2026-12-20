'use client'
// Runs the candidate's code in a Web Worker, off the main thread, with a time limit.
// JavaScript runs natively. Python uses Pyodide, loaded from the CDN only when Python is chosen (about 10 MB, cached
// by the browser after the first time). A stuck loop is stopped by terminating the worker; remaining tests get
// "Time limit exceeded". Trust model: this runs on the candidate's device, so the server never trusts a pass/fail
// flag from here: it receives the raw outputs and compares them with expected values it keeps to itself.

export const PYODIDE = 'https://cdn.jsdelivr.net/pyodide/v0.27.2/full/'
export const LIMIT = { js: 4000, py: 10000 }   // ms for one batch of tests, after the runtime is loaded

const JS_SRC = `
self.onmessage = e => {
  const { code, fn, tests } = e.data
  const logs = []
  const out = x => { if (logs.length < 60) logs.push(String(x).slice(0, 300)) }
  const con = { log: (...a) => out(a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ')), error: (...a) => out(a.join(' ')), warn: (...a) => out(a.join(' ')) }
  let f
  try { f = new Function('console', code + '\\n;return typeof ' + fn + " === 'function' ? " + fn + ' : undefined')(con) }
  catch (err) { self.postMessage({ type: 'compile', error: String((err && err.message) || err), logs }); return }
  if (typeof f !== 'function') { self.postMessage({ type: 'compile', error: 'Function ' + fn + ' was not found. Keep its name.', logs }); return }
  self.postMessage({ type: 'started' })
  tests.forEach((t, i) => {
    const a = JSON.parse(JSON.stringify(t.args))
    const t0 = performance.now()
    let r
    try { const v = f(...a); r = { value: v === undefined ? null : JSON.parse(JSON.stringify(v)) } }
    catch (err) { r = { error: String((err && err.message) || err).slice(0, 200) } }
    r.ms = +(performance.now() - t0).toFixed(1)
    self.postMessage({ type: 'one', i, r })
  })
  self.postMessage({ type: 'done', logs })
}`

const PY_SRC = `
let py = null
const ready = (async () => { importScripts('${PYODIDE}pyodide.js'); py = await loadPyodide({ indexURL: '${PYODIDE}' }) })()
self.onmessage = async e => {
  try { await ready } catch (err) { self.postMessage({ type: 'compile', error: 'Python could not load. Check your internet and try again.', logs: [] }); return }
  const { code, fn, tests } = e.data
  const logs = []
  py.setStdout({ batched: s => { if (logs.length < 60) logs.push(String(s).slice(0, 300)) } })
  py.setStderr({ batched: s => { if (logs.length < 60) logs.push(String(s).slice(0, 300)) } })
  const ns = py.globals.get('dict')()
  const last = err => { const m = String((err && err.message) || err).trim().split('\\n'); return m[m.length - 1].slice(0, 200) }
  try { py.runPython('import json', { globals: ns }); py.runPython(code, { globals: ns }) }
  catch (err) { self.postMessage({ type: 'compile', error: last(err), logs }); return }
  if (!py.runPython("callable(globals().get('" + fn + "'))", { globals: ns })) { self.postMessage({ type: 'compile', error: 'Function ' + fn + ' was not found. Keep its name.', logs }); return }
  self.postMessage({ type: 'started' })
  tests.forEach((t, i) => {
    ns.set('__args', JSON.stringify(t.args))
    const t0 = performance.now()
    let r
    try { r = { value: JSON.parse(py.runPython('json.dumps(' + fn + '(*json.loads(__args)))', { globals: ns })) } }
    catch (err) { r = { error: last(err) } }
    r.ms = +(performance.now() - t0).toFixed(1)
    self.postMessage({ type: 'one', i, r })
  })
  ns.destroy()
  self.postMessage({ type: 'done', logs })
}`

function makeWorker(lang) {
  const url = URL.createObjectURL(new Blob([lang === 'py' ? PY_SRC : JS_SRC], { type: 'text/javascript' }))
  const w = new Worker(url)
  URL.revokeObjectURL(url)
  return w
}

export function createRunner() {
  const workers = {}
  const get = lang => (workers[lang] ||= makeWorker(lang))
  const kill = lang => { workers[lang]?.terminate(); delete workers[lang] }
  return {
    preload: lang => { if (lang === 'py') get('py') },
    // -> { results: [{value|error, ms}], logs, compileError, timedOut, loadMs }
    run(lang, code, fn, tests, onProgress) {
      const w = get(lang)
      const results = new Array(tests.length).fill(null)
      const asked = performance.now()
      return new Promise(resolve => {
        let timer = 0, startedAt = 0
        const end = extra => {
          clearTimeout(timer); w.onmessage = null
          resolve({ results: results.map(r => r || { error: 'Time limit exceeded', ms: null }), loadMs: Math.round((startedAt || performance.now()) - asked), ...extra })
        }
        const arm = () => { timer = setTimeout(() => { kill(lang); end({ timedOut: true, logs: [] }) }, LIMIT[lang]) }
        w.onmessage = e => {
          const m = e.data
          if (m.type === 'compile') end({ compileError: m.error, logs: m.logs || [] })
          else if (m.type === 'started') { startedAt = performance.now(); if (lang === 'py') { clearTimeout(timer); arm() } }
          else if (m.type === 'one') { results[m.i] = m.r; onProgress?.(m.i, m.r) }
          else if (m.type === 'done') end({ logs: m.logs || [] })
        }
        w.onerror = e => { e.preventDefault?.(); kill(lang); end({ compileError: e.message || 'The code could not run.', logs: [] }) }
        // JS needs no load: arm now so a stuck compile still times out. Python arms after Pyodide is ready (load time is not counted).
        if (lang === 'js') arm()
        else timer = setTimeout(() => { kill(lang); end({ compileError: 'Python took too long to load. Check your internet and try again.', logs: [] }) }, 90000)
        w.postMessage({ code, fn, tests: tests.map(t => ({ args: t.args })) })
      })
    },
    dispose: () => Object.keys(workers).forEach(kill),
  }
}

// Same comparison as the server: canonical JSON with sorted keys.
export function canon(x) {
  const s = v => Array.isArray(v) ? v.map(s) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, s(v[k])])) : v
  return JSON.stringify(s(x))
}
