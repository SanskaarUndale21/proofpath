'use client'
// Real-time human interviewer (Simli). The server mints a short session token; the face is streamed over WebRTC.
// The interview voice (neural TTS) is converted to 16 kHz PCM and fed in, so the face says exactly what is heard.
// If the service is not set up or fails, onFail() lets the room fall back to the drawn avatar.
import { useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { setAvatarSink } from '@/components/voice'

async function toPcm16(buf) {
  const len = Math.ceil(buf.duration * 16000)
  const off = new OfflineAudioContext(1, len, 16000)
  const s = off.createBufferSource(); s.buffer = buf; s.connect(off.destination); s.start()
  const f = (await off.startRendering()).getChannelData(0)
  const out = new Int16Array(f.length)
  for (let i = 0; i < f.length; i++) out[i] = Math.max(-1, Math.min(1, f[i])) * 0x7fff
  return new Uint8Array(out.buffer)
}

export default function RealAvatar({ persona, onState, onFail }) {
  const video = useRef(null), audio = useRef(null)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let client = null, dead = false
    const fail = why => { if (!dead) { dead = true; setAvatarSink(null); onFail?.(why) } }
    ;(async () => {
      try {
        const { session_token } = await api.avatarSession({ persona })
        const { SimliClient, LogLevel } = await import('simli-client')
        client = new SimliClient(session_token, video.current, audio.current, null, LogLevel.ERROR)
        client.on('speaking', () => onState?.('speaking'))
        client.on('silent', () => onState?.('silent'))
        client.on('error', d => fail(String(d)))
        client.on('startup_error', d => fail(String(d)))
        client.on('stop', () => fail('stopped'))
        const t = setTimeout(() => fail('timeout'), 15000)
        await client.start(); clearTimeout(t)
        if (dead) return
        setReady(true)
        setAvatarSink(async buf => {
          const pcm = await toPcm16(buf)
          for (let i = 0; i < pcm.length; i += 6000) client.sendAudioData(pcm.subarray(i, Math.min(pcm.length, i + 6000)))
          await new Promise(r => setTimeout(r, buf.duration * 1000 + 250))   // the face plays it in real time
        })
      } catch (e) { fail(e?.message || 'unavailable') }
    })()
    return () => { dead = true; setAvatarSink(null); try { client?.stop() } catch { } }
  }, [persona])
  return (
    <div className={'real-avatar' + (ready ? ' on' : '')}>
      <video ref={video} autoPlay playsInline muted={false} />
      <audio ref={audio} autoPlay />
      {!ready && <div className="real-avatar-wait">Connecting the interviewer</div>}
    </div>
  )
}
