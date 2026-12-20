// Microphone to 16 kHz mono PCM s16le for realtime speech to text (components/voice.js, stream mode).
// Downsamples by averaging the input samples that fall in each output sample (a simple low-pass), then posts
// 100 ms chunks (1600 samples, 3200 bytes) with their RMS so the page can skip silence.
// Served as a file, not a blob URL, so the Content Security Policy (script-src 'self') allows it.
class Pcm16 extends AudioWorkletProcessor {
  constructor() {
    super()
    this.ratio = sampleRate / 16000
    this.t = 0; this.sum = 0; this.cnt = 0
    this.out = new Int16Array(1600); this.n = 0; this.sq = 0
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0]
    if (!ch) return true
    for (let i = 0; i < ch.length; i++) {
      this.sum += ch[i]; this.cnt++; this.t += 1
      if (this.t >= this.ratio) {
        this.t -= this.ratio
        const v = Math.max(-1, Math.min(1, this.sum / this.cnt)); this.sum = 0; this.cnt = 0
        this.sq += v * v
        this.out[this.n++] = v < 0 ? v * 0x8000 : v * 0x7fff
        if (this.n === this.out.length) {
          const buf = this.out.buffer
          this.port.postMessage({ pcm: buf, rms: Math.sqrt(this.sq / this.n) }, [buf])
          this.out = new Int16Array(1600); this.n = 0; this.sq = 0
        }
      }
    }
    return true
  }
}
registerProcessor('pp-pcm16', Pcm16)
