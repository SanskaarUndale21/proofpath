'use client'
// Real-time human interviewer (Simli). The server mints a short session token when the room opens; the face and its
// voice come back together in ONE WebRTC stream (video into <video>, audio into <audio>).
// The interview voice (neural TTS, one voice per persona) is converted to 16 kHz PCM16 and fed in, so the face says
// exactly what is heard, lips in sync. Exactly one voice is audible:
//   normal: the avatar's own <audio> (unmuted, played after the user's click into the room)
//   if that element cannot play (autoplay blocked, no audio track): it is muted and the same clip plays locally,
//   while the face still gets the audio for its lips.
// If the service is not set up or fails, onFail() lets the room fall back to the photo + local voice.
import { useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { setAvatarSink, voiceLog } from '@/components/voice'
import { useT } from '@/lib/i18n'

async function toPcm16(buf) {
  const len = Math.ceil(buf.duration * 16000)
  const off = new OfflineAudioContext(1, len, 16000)
  const s = off.createBufferSource(); s.buffer = buf; s.connect(off.destination); s.start()
  const f = (await off.startRendering()).getChannelData(0)
  const out = new Int16Array(f.length)
  for (let i = 0; i < f.length; i++) out[i] = Math.max(-1, Math.min(1, f[i])) * 0x7fff
  return new Uint8Array(out.buffer)
}

// Can the avatar's own audio be heard? A live audio track, attached, playing, not muted.
async function audible(el) {
  const tr = el?.srcObject?.getAudioTracks?.() || []
  if (!tr.some(t => t.readyState === 'live')) return false
  el.muted = false; el.volume = 1
  if (el.paused) { try { await el.play() } catch { return false } }
  return !el.paused
}

export default function RealAvatar({ persona, photo, name, onState, onFail, onReady }) {
  const t = useT()
  const video = useRef(null), audio = useRef(null)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let client = null, dead = false, speaking = false, waiters = []
    const fail = why => { if (!dead) { dead = true; setAvatarSink(null); voiceLog('avatar-failed', { why }); onFail?.(why) } }
    // the face gets 8 s from mount to connect; after that the room uses the photo and the voice, never waits longer
    let ready8 = false
    const t = setTimeout(() => { if (!ready8) fail('timeout') }, 8000)
    ;(async () => {
      try {
        const { session_token } = await api.avatarSession({ persona })
        if (dead) return
        const { SimliClient, LogLevel } = await import('simli-client')
        client = new SimliClient(session_token, video.current, audio.current, null, LogLevel.ERROR)
        client.on('speaking', () => { speaking = true; onState?.('speaking') })
        client.on('silent', () => { speaking = false; onState?.('silent'); waiters.splice(0).forEach(f => f()) })
        client.on('error', d => fail(String(d)))
        client.on('startup_error', d => fail(String(d)))
        client.on('stop', () => fail('stopped'))
        await client.start(); clearTimeout(t)
        if (dead) return
        ready8 = true
        setReady(true); onReady?.()
        setAvatarSink(async (buf, ac, last = true) => {
          const pcm = await toPcm16(buf)
          const own = await audible(audio.current)
          for (let i = 0; i < pcm.length; i += 6000) client.sendAudioData(pcm.subarray(i, Math.min(pcm.length, i + 6000)))
          const el = audio.current
          voiceLog(own ? 'simli' : 'local+lips', { secs: +buf.duration.toFixed(2), muted: el.muted, paused: el.paused,
            tracks: el.srcObject?.getAudioTracks?.().length || 0, t: +el.currentTime.toFixed(2) })
          let local = null
          if (!own) {   // the face's audio cannot play: mute it and play the same clip here, so voice and lips still match
            el.muted = true
            local = new Promise(res => { const s = ac.createBufferSource(); s.buffer = buf; s.connect(ac.destination); s.onended = res; s.start(ac.currentTime + .25) })
          }
          // the face plays it in real time; wait for its 'silent', bounded by the clip length
          // more sentences coming: queue the next one just before this ends, so the face speaks without gaps
          if (own && !last) return await new Promise(r => setTimeout(r, Math.max(0, buf.duration * 1000 - 350)))
          const minWait = new Promise(r => setTimeout(r, buf.duration * 1000 + 250))
          const silent = new Promise(r => { waiters.push(r); setTimeout(r, buf.duration * 1000 + 1800) })
          await Promise.all([minWait, local || silent])
          if (own && speaking) await silent
        }, () => { try { client.ClearBuffer() } catch { } waiters.splice(0).forEach(f => f()) })
      } catch (e) { fail(e?.message || String(e) || 'unavailable') }
    })()
    return () => { clearTimeout(t); dead = true; setAvatarSink(null); waiters.splice(0).forEach(f => f()); try { client?.stop() } catch { } }
  }, [persona])
  return (
    <div className={'real-avatar' + (ready ? ' on' : '')}>
      {photo && <img className="real-avatar-poster" src={photo} alt={name ? t('avatar.alt', { name }) : ''} />}
      <video ref={video} autoPlay playsInline muted />
      <audio ref={audio} autoPlay />
      {!ready && <div className="real-avatar-wait">{t('avatar.connecting', { name: name ? name.split(' ')[0] : t('avatar.theInterviewer') })}</div>}
    </div>
  )
}
