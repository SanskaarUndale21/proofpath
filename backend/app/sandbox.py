"""Server-side re-run of a technical round's code submission, so the result does not rest on the candidate's browser.

JavaScript: a separate `node` process (when node is on the PATH) with the permission model on (no file system, child
processes or workers), a 64 MB heap, an empty environment, a temp working directory and a wall-clock timeout. Inside it
the code runs in a fresh `vm` context that holds no host objects (no require, process or Buffer), with eval and
new Function turned off, and each test has its own time limit. Only strings cross the boundary.

Python: Python cannot be fenced off from the file system from inside, so it is re-run only on POSIX hosts that opt in
with TECH_VERIFY_PY=1 (meant for a container or VM with nothing worth reading): `python -I -S`, CPU, memory, file size
and open-file limits, a cut-down set of builtins and a timeout. Otherwise the browser's outputs are kept and marked
client-reported.

verify(lang, code, fn, tests) returns a list of {value} / {error} / {ms} per test, or None when the server cannot run it.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile

PER_TEST_MS = 2000
TOTAL_S = 20

JS_HARNESS = r"""
const vm = require('vm')
let input = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', d => { input += d })
process.stdin.on('end', () => {
  const { code, fn, tests, perTestMs } = JSON.parse(input)
  const ctx = vm.createContext(Object.create(null), { codeGeneration: { strings: false, wasm: false } })
  const done = o => process.stdout.write(JSON.stringify(o))
  try {
    vm.runInContext('var console = { log() {}, error() {}, warn() {}, info() {} };\n' + code +
      '\n;globalThis.__f = (typeof ' + fn + " === 'function') ? " + fn + ' : undefined;', ctx, { timeout: 2000 })
  } catch (e) { done({ compile: 'Could not run the code: ' + (e && e.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT' ? 'time limit' : 'error') }); return }
  if (vm.runInContext('typeof __f', ctx) !== 'function') { done({ compile: 'Function ' + fn + ' was not found.' }); return }
  const results = []
  for (const t of tests) {
    ctx.__a = JSON.stringify(t)
    const t0 = process.hrtime.bigint()
    let r
    try {
      const s = vm.runInContext("(function(){ try { var v = __f.apply(null, JSON.parse(__a)); return JSON.stringify({ v: v === undefined ? null : v }) }" +
        " catch (e) { var m = 'error'; try { m = String(e && e.message || e).slice(0, 200) } catch (x) {} return JSON.stringify({ e: m }) } })()", ctx, { timeout: perTestMs })
      const o = JSON.parse(typeof s === 'string' ? s : '{"e":"bad result"}')
      r = 'e' in o ? { error: String(o.e) } : { value: o.v }
    } catch (e) { r = { error: e && e.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT' ? 'Time limit exceeded' : 'Run failed' } }
    r.ms = Math.round(Number(process.hrtime.bigint() - t0) / 1e5) / 10
    results.push(r)
    if (r.error === 'Time limit exceeded') { for (let k = results.length; k < tests.length; k++) results.push({ error: 'Time limit exceeded' }); break }
  }
  done({ results })
})
"""

PY_HARNESS = r"""
import json, sys, time
data = json.loads(sys.stdin.read())
SAFE = {k: __builtins__[k] if isinstance(__builtins__, dict) else getattr(__builtins__, k) for k in (
    'abs', 'all', 'any', 'bool', 'dict', 'enumerate', 'filter', 'float', 'int', 'isinstance', 'len', 'list', 'map', 'max', 'min',
    'range', 'reversed', 'round', 'set', 'sorted', 'str', 'sum', 'tuple', 'zip', 'ord', 'chr', 'divmod', 'pow', 'Exception',
    'ValueError', 'KeyError', 'IndexError', 'TypeError', 'StopIteration', 'frozenset', 'hash', 'iter', 'next', 'print', 'object', 'type', 'super')}
SAFE['__build_class__'] = __builtins__['__build_class__'] if isinstance(__builtins__, dict) else __builtins__.__build_class__
SAFE['__name__'] = 'candidate'
ns = {'__builtins__': SAFE}
out = {}
try:
    exec(compile(data['code'], 'solution.py', 'exec'), ns)
except Exception as e:
    out = {'compile': 'Could not run the code: ' + type(e).__name__}
f = ns.get(data['fn'])
if not out and not callable(f):
    out = {'compile': 'Function ' + data['fn'] + ' was not found.'}
if not out:
    res = []
    for t in data['tests']:
        t0 = time.perf_counter()
        try:
            v = f(*json.loads(json.dumps(t)))
            r = {'value': json.loads(json.dumps(v))}
        except Exception as e:
            r = {'error': (type(e).__name__ + ': ' + str(e))[:200]}
        r['ms'] = round((time.perf_counter() - t0) * 1000, 1)
        res.append(r)
    out = {'results': res}
sys.stdout.write(json.dumps(out))
"""


def node_path():
    return shutil.which("node")


def py_enabled():
    return os.name == "posix" and os.environ.get("TECH_VERIFY_PY") == "1"


def available(lang):
    return bool(node_path()) if lang == "js" else py_enabled()


def _limits():   # POSIX only, runs in the child before exec
    import resource
    resource.setrlimit(resource.RLIMIT_CPU, (TOTAL_S, TOTAL_S))
    resource.setrlimit(resource.RLIMIT_AS, (512 << 20, 512 << 20))
    resource.setrlimit(resource.RLIMIT_FSIZE, (0, 0))
    resource.setrlimit(resource.RLIMIT_NOFILE, (16, 16))
    os.setsid()


def _run(cmd, payload, timeout):
    with tempfile.TemporaryDirectory() as tmp:
        env = {"PATH": os.path.dirname(cmd[0])}
        if os.name == "nt":
            env["SYSTEMROOT"] = os.environ.get("SYSTEMROOT", r"C:\Windows")
        try:
            p = subprocess.run(cmd, input=json.dumps(payload), capture_output=True, text=True, timeout=timeout, cwd=tmp, env=env,
                               preexec_fn=_limits if os.name == "posix" else None, encoding="utf-8")
        except subprocess.TimeoutExpired:
            return "timeout"
        except OSError:
            return None
    if p.returncode != 0 and not (p.stdout or "").strip():
        return "crash"
    try:
        return json.loads(p.stdout or "null")
    except ValueError:
        return None


def verify(lang, code, fn, tests):
    """Re-run the code on the server. None when it cannot run here (caller keeps the browser's outputs)."""
    if not code or not fn or not tests:
        return None
    timeout = min(TOTAL_S, 3 + len(tests) * PER_TEST_MS / 1000)
    if lang == "js":
        node = node_path()
        if not node:
            return None
        out = _run([node, "--permission", "--max-old-space-size=64", "--disallow-code-generation-from-strings", "-e", JS_HARNESS],
                   {"code": code, "fn": fn, "tests": tests, "perTestMs": PER_TEST_MS}, timeout)
    elif lang == "py" and py_enabled():
        out = _run([sys.executable, "-I", "-S", "-c", PY_HARNESS], {"code": code, "fn": fn, "tests": tests}, timeout)
    else:
        return None
    if out == "timeout":
        return [{"error": "Time limit exceeded"} for _ in tests]
    if out == "crash":
        return [{"error": "Run stopped: out of memory or crashed"} for _ in tests]
    if not isinstance(out, dict):
        return None
    if "compile" in out:
        return [{"error": str(out["compile"])[:200]} for _ in tests]
    res = out.get("results")
    if not isinstance(res, list) or len(res) != len(tests):
        return None
    return [r if isinstance(r, dict) else {"error": "bad result"} for r in res]
