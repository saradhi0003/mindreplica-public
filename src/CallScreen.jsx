// CallScreen.jsx
// WebRTC video call — Zoom-style link sharing
// Transcribes conversation, saves insights to replica memory after call
// Uses PeerJS (free, no server needed) for WebRTC signaling

import { useState, useEffect, useRef } from 'react'

// ── PeerJS CDN loader ────────────────────────────────────────────
function loadPeerJS() {
  return new Promise((resolve) => {
    if (window.Peer) { resolve(); return }
    const s = document.createElement('script')
    s.src = 'https://unpkg.com/peerjs@1.5.2/dist/peerjs.min.js'
    s.onload = resolve
    document.head.appendChild(s)
  })
}

// ── Helpers ──────────────────────────────────────────────────────
function genRoomId() {
  return 'mr-' + Math.random().toString(36).slice(2, 8).toUpperCase()
}

function getRoomFromUrl() {
  const p = new URLSearchParams(window.location.search)
  return p.get('room') || null
}

// ── AI: extract memories from transcript ─────────────────────────
async function extractMemories(transcript, profile) {
  try {
    const r = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 800,
        system: `You are analyzing a conversation transcript to extract insights about ${profile?.name || 'the user'} for their private replica.
Extract 3-6 key insights about ${profile?.name || 'the user'}'s personality, values, emotions, decisions, or relationships from what THEY said.
Ignore what the other person said — focus only on what reveals ${profile?.name || 'the user'}.
Return JSON only, no markdown:
{"memories":[{"domain":"identity|family|values|emotions|decisions|legacy","text":"specific insight about the person"}]}`,
        messages: [{ role: 'user', content: `Transcript:\n${transcript}\n\nExtract insights about ${profile?.name || 'the user'} only.` }]
      })
    })
    const d = await r.json()
    const raw = d.content?.map(b => b.text || '').join('') || ''
    return JSON.parse(raw.replace(/```json?|```/g, '').trim())
  } catch { return { memories: [] } }
}

// ── Main CallScreen component ────────────────────────────────────
export default function CallScreen({ navigate, profile, memories, setMemories }) {
  // Call state
  const [callState, setCallState] = useState('idle') // idle|setup|waiting|calling|connected|ended
  const [roomId, setRoomId] = useState('')
  const [joinCode, setJoinCode] = useState('')
  const [isMuted, setIsMuted] = useState(false)
  const [isVideoOff, setIsVideoOff] = useState(false)
  const [callDuration, setCallDuration] = useState(0)
  const [copied, setCopied] = useState(false)
  const [err, setErr] = useState('')
  const [peerReady, setPeerReady] = useState(false)

  // Transcription state
  const [transcript, setTranscript] = useState([])
  const [isTranscribing, setIsTranscribing] = useState(false)
  const [liveText, setLiveText] = useState('')
  const [showTranscript, setShowTranscript] = useState(false)
  const [extracting, setExtracting] = useState(false)
  const [savedCount, setSavedCount] = useState(0)

  // Refs
  const localVideoRef = useRef(null)
  const remoteVideoRef = useRef(null)
  const peerRef = useRef(null)
  const localStreamRef = useRef(null)
  const callRef = useRef(null)
  const timerRef = useRef(null)
  const recogRef = useRef(null)
  const transcriptRef = useRef([])

  // Check for room in URL on load
  useEffect(() => {
    const room = getRoomFromUrl()
    if (room) {
      setRoomId(room)
      setCallState('joining')
    }
    return () => cleanup()
  }, [])

  // Duration timer
  useEffect(() => {
    if (callState === 'connected') {
      timerRef.current = setInterval(() => setCallDuration(d => d + 1), 1000)
    } else {
      clearInterval(timerRef.current)
    }
    return () => clearInterval(timerRef.current)
  }, [callState])

  function formatDuration(s) {
    const m = Math.floor(s / 60), sec = s % 60
    return `${m}:${sec.toString().padStart(2, '0')}`
  }

  function cleanup() {
    recogRef.current?.stop()
    localStreamRef.current?.getTracks().forEach(t => t.stop())
    callRef.current?.close()
    peerRef.current?.destroy()
    clearInterval(timerRef.current)
  }

  // ── Get local media ──────────────────────────────────────────
  async function getMedia() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true })
      localStreamRef.current = stream
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream
        localVideoRef.current.muted = true // don't echo yourself
      }
      return stream
    } catch (e) {
      setErr('Could not access camera/microphone. Please allow access and try again.')
      return null
    }
  }

  // ── Start transcription ──────────────────────────────────────
  function startTranscription() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SR) return
    const rec = new SR()
    rec.continuous = true
    rec.interimResults = true
    rec.lang = 'en-US'
    rec.onresult = (e) => {
      let interim = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) {
          const text = e.results[i][0].transcript.trim()
          if (text) {
            const entry = { speaker: profile?.name || 'You', text, time: new Date().toLocaleTimeString() }
            transcriptRef.current = [...transcriptRef.current, entry]
            setTranscript([...transcriptRef.current])
            setLiveText('')
          }
        } else {
          interim = e.results[i][0].transcript
        }
      }
      setLiveText(interim)
    }
    rec.onerror = () => {}
    rec.onend = () => { if (isTranscribing) rec.start() }
    rec.start()
    recogRef.current = rec
    setIsTranscribing(true)
  }

  function stopTranscription() {
    recogRef.current?.stop()
    setIsTranscribing(false)
    setLiveText('')
  }

  // ── Create new call (host) ───────────────────────────────────
  async function createCall() {
    setErr('')
    await loadPeerJS()
    const stream = await getMedia()
    if (!stream) return

    const id = genRoomId()
    setRoomId(id)
    setCallState('waiting')

    const peer = new window.Peer(id, {
      host: '0.peerjs.com', port: 443, path: '/', secure: true,
      config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] }
    })

    peer.on('open', () => setPeerReady(true))

    peer.on('call', (call) => {
      call.answer(stream)
      callRef.current = call
      setCallState('connected')
      startTranscription()
      call.on('stream', (remoteStream) => {
        if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remoteStream
      })
      call.on('close', () => handleCallEnd())
      call.on('error', () => handleCallEnd())
    })

    peer.on('error', (e) => {
      setErr(`Connection error: ${e.type}. Try creating a new call.`)
      setCallState('idle')
    })

    peerRef.current = peer
  }

  // ── Join existing call (guest) ───────────────────────────────
  async function joinCall(id) {
    setErr('')
    await loadPeerJS()
    const stream = await getMedia()
    if (!stream) return

    const cleanId = (id || joinCode).trim().toUpperCase()
    if (!cleanId) { setErr('Please enter a room code.'); return }

    setCallState('calling')

    const peer = new window.Peer(undefined, {
      host: '0.peerjs.com', port: 443, path: '/', secure: true,
      config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] }
    })

    peer.on('open', () => {
      const call = peer.call(cleanId, stream)
      callRef.current = call
      call.on('stream', (remoteStream) => {
        if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remoteStream
        setCallState('connected')
        startTranscription()
      })
      call.on('close', () => handleCallEnd())
      call.on('error', () => { setErr('Could not connect. Check the room code and try again.'); setCallState('idle') })
    })

    peer.on('error', (e) => {
      setErr(`Connection error: ${e.type}`)
      setCallState('idle')
    })

    peerRef.current = peer
  }

  // ── End call ─────────────────────────────────────────────────
  async function handleCallEnd() {
    stopTranscription()
    setCallState('ended')
    cleanup()

    // Extract memories from transcript
    if (transcriptRef.current.length > 0) {
      setExtracting(true)
      const fullText = transcriptRef.current.map(t => `${t.speaker}: ${t.text}`).join('\n')
      const result = await extractMemories(fullText, profile)
      if (result.memories?.length > 0) {
        const newMems = result.memories.map(m => ({
          id: Date.now() + Math.random(),
          text: m.text,
          domain: m.domain,
          timestamp: Date.now(),
          source: 'video_call',
        }))
        const updated = [...memories, ...newMems]
        setMemories(updated)
        try { localStorage.setItem('mr3_memories', JSON.stringify(updated)) } catch {}
        setSavedCount(newMems.length)
      }
      setExtracting(false)
    }
  }

  function endCall() { handleCallEnd() }

  // ── Toggle mic ───────────────────────────────────────────────
  function toggleMic() {
    const tracks = localStreamRef.current?.getAudioTracks()
    if (tracks) { tracks.forEach(t => { t.enabled = !t.enabled }); setIsMuted(m => !m) }
  }

  // ── Toggle video ─────────────────────────────────────────────
  function toggleVideo() {
    const tracks = localStreamRef.current?.getVideoTracks()
    if (tracks) { tracks.forEach(t => { t.enabled = !t.enabled }); setIsVideoOff(v => !v) }
  }

  // ── Copy link ────────────────────────────────────────────────
  function copyLink() {
    const url = `${window.location.origin}${window.location.pathname}?room=${roomId}`
    navigator.clipboard.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2500) })
  }

  // ── Styles ───────────────────────────────────────────────────
  const S = {
    screen: { height: '100%', display: 'flex', flexDirection: 'column', background: '#06060d', position: 'relative' },
    header: { padding: '13px 16px', display: 'flex', alignItems: 'center', gap: 10, borderBottom: '1px solid rgba(160,130,255,0.08)', flexShrink: 0 },
    backBtn: { color: '#A78BFA', fontSize: 20, lineHeight: 1, background: 'none', border: 'none', cursor: 'pointer' },
    videoContainer: { flex: 1, position: 'relative', background: '#0a0a14', overflow: 'hidden' },
    remoteVideo: { width: '100%', height: '100%', objectFit: 'cover', background: '#0a0a14' },
    localVideo: { position: 'absolute', bottom: 12, right: 12, width: 100, height: 140, borderRadius: 12, objectFit: 'cover', background: '#161628', border: '2px solid rgba(123,97,255,0.3)', zIndex: 10 },
    controls: { display: 'flex', justifyContent: 'center', gap: 16, padding: '14px 0', background: 'rgba(6,6,13,0.95)', flexShrink: 0 },
    ctrlBtn: (active, danger) => ({
      width: 52, height: 52, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: danger ? 'rgba(239,68,68,0.9)' : active ? 'rgba(255,255,255,0.08)' : 'rgba(123,97,255,0.15)',
      border: `1.5px solid ${danger ? 'rgba(239,68,68,0.5)' : active ? 'rgba(255,255,255,0.15)' : 'rgba(123,97,255,0.3)'}`,
      cursor: 'pointer', transition: 'all .2s',
    }),
    card: { background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(160,130,255,0.12)', borderRadius: 16, padding: '20px 20px' },
    input: { width: '100%', padding: '12px 14px', borderRadius: 10, fontSize: 14, background: '#10101f', border: '1px solid rgba(160,130,255,0.2)', color: '#f0ecff', letterSpacing: '.08em', textAlign: 'center', marginBottom: 10 },
    primaryBtn: (color) => ({ width: '100%', padding: '13px 0', borderRadius: 12, fontSize: 14, fontWeight: 600, background: color || '#7B61FF', color: '#fff', border: 'none', cursor: 'pointer', marginBottom: 10 }),
    ghostBtn: { width: '100%', padding: '11px 0', borderRadius: 12, fontSize: 13, background: 'transparent', color: '#A78BFA', border: '1px solid rgba(123,97,255,0.2)', cursor: 'pointer' },
  }

  // ── RENDER: Idle / Setup ─────────────────────────────────────
  if (callState === 'idle' || callState === 'joining') {
    return (
      <div style={S.screen}>
        <div style={S.header}>
          <button style={S.backBtn} onClick={() => navigate('more')}>‹</button>
          <div>
            <p style={{ fontFamily: 'Fraunces, serif', fontSize: 16 }}>MindReplica Call</p>
            <p style={{ fontSize: 10, color: '#504870' }}>Video call · auto-transcribe · save to replica</p>
          </div>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: '24px 20px' }}>
          {/* Ambient glow */}
          <div style={{ position: 'fixed', top: '20%', left: '50%', transform: 'translateX(-50%)', width: 300, height: 300, background: 'radial-gradient(ellipse,rgba(123,97,255,0.1) 0%,transparent 70%)', pointerEvents: 'none' }} />

          {/* Icon */}
          <div style={{ textAlign: 'center', marginBottom: 32 }}>
            <div style={{ width: 80, height: 80, borderRadius: '50%', background: 'rgba(123,97,255,0.12)', border: '2px solid rgba(123,97,255,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px', animation: 'bob 3s ease-in-out infinite' }}>
              <svg width="34" height="34" viewBox="0 0 24 24" fill="none">
                <path d="M15 10l4.553-2.277A1 1 0 0121 8.68v6.642a1 1 0 01-1.447.894L15 14M3 8a2 2 0 012-2h10a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8z" stroke="#A78BFA" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <p style={{ fontSize: 13, color: '#8B80B8', lineHeight: 1.7, maxWidth: 280, margin: '0 auto' }}>
              Start a call and share the link. After the call, MindReplica automatically saves insights to your replica.
            </p>
          </div>

          {err && <div style={{ padding: '10px 14px', background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.2)', borderRadius: 10, fontSize: 12, color: '#f87171', marginBottom: 16, lineHeight: 1.5 }}>{err}</div>}

          {/* Create call */}
          <div style={{ ...S.card, marginBottom: 16 }}>
            <p style={{ fontSize: 13, fontWeight: 500, marginBottom: 6 }}>Start a new call</p>
            <p style={{ fontSize: 11, color: '#8B80B8', marginBottom: 14, lineHeight: 1.6 }}>Creates a room. Share the link with anyone to join.</p>
            <button style={S.primaryBtn()} onClick={createCall}>
              Start call →
            </button>
          </div>

          {/* Join call */}
          <div style={S.card}>
            <p style={{ fontSize: 13, fontWeight: 500, marginBottom: 6 }}>Join a call</p>
            <p style={{ fontSize: 11, color: '#8B80B8', marginBottom: 14, lineHeight: 1.6 }}>Enter the room code shared with you.</p>
            <input
              style={S.input}
              placeholder="Enter room code e.g. MR-ABC123"
              value={callState === 'joining' ? roomId : joinCode}
              onChange={e => setJoinCode(e.target.value.toUpperCase())}
              onKeyDown={e => e.key === 'Enter' && joinCall()}
            />
            <button style={S.primaryBtn('#2FCCA0')} onClick={() => joinCall()}>
              Join call →
            </button>
          </div>

          {/* Consent notice */}
          <div style={{ marginTop: 20, padding: '12px 14px', background: 'rgba(123,97,255,0.05)', border: '1px solid rgba(123,97,255,0.12)', borderRadius: 12 }}>
            <p style={{ fontSize: 10, color: '#8B80B8', lineHeight: 1.7 }}>
              🔒 <strong style={{ color: '#A78BFA' }}>Privacy:</strong> Calls are peer-to-peer — no video or audio stored on any server. Transcription runs locally on your device. AI insights are saved only to your local replica. Inform all participants that AI transcription is active.
            </p>
          </div>
        </div>
      </div>
    )
  }

  // ── RENDER: Waiting for someone to join ──────────────────────
  if (callState === 'waiting') {
    const callUrl = `${window.location.origin}${window.location.pathname}?room=${roomId}`
    return (
      <div style={S.screen}>
        <div style={S.header}>
          <button style={S.backBtn} onClick={() => { cleanup(); setCallState('idle') }}>✕</button>
          <div>
            <p style={{ fontFamily: 'Fraunces, serif', fontSize: 16 }}>Waiting for someone…</p>
            <p style={{ fontSize: 10, color: '#504870' }}>Share the link or room code below</p>
          </div>
        </div>

        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px 20px' }}>
          {/* Local video preview */}
          <div style={{ width: '100%', maxWidth: 320, height: 220, borderRadius: 16, overflow: 'hidden', background: '#0a0a14', border: '1px solid rgba(123,97,255,0.2)', marginBottom: 24, position: 'relative' }}>
            <video ref={localVideoRef} autoPlay playsInline style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            <div style={{ position: 'absolute', bottom: 10, left: 12, fontSize: 11, color: 'rgba(255,255,255,0.7)', background: 'rgba(0,0,0,0.5)', padding: '2px 8px', borderRadius: 8 }}>{profile?.name || 'You'}</div>
            <div style={{ position: 'absolute', top: 10, right: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, background: 'rgba(123,97,255,0.2)', padding: '3px 8px', borderRadius: 8 }}>
                <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#4ade80', animation: 'pl 1.5s ease-in-out infinite' }} />
                <span style={{ fontSize: 10, color: '#4ade80' }}>Live</span>
              </div>
            </div>
          </div>

          {/* Room code */}
          <div style={{ width: '100%', maxWidth: 320, marginBottom: 16 }}>
            <p style={{ fontSize: 11, color: '#8B80B8', marginBottom: 8, textAlign: 'center' }}>Room code</p>
            <div style={{ background: '#10101f', border: '1px solid rgba(123,97,255,0.25)', borderRadius: 12, padding: '12px 16px', textAlign: 'center' }}>
              <p style={{ fontSize: 22, fontWeight: 600, letterSpacing: '.15em', color: '#A78BFA', fontFamily: 'monospace' }}>{roomId}</p>
            </div>
          </div>

          {/* Share link */}
          <div style={{ width: '100%', maxWidth: 320, marginBottom: 12 }}>
            <button onClick={copyLink} style={{ ...S.primaryBtn(), marginBottom: 0 }}>
              {copied ? '✓ Link copied!' : 'Copy join link'}
            </button>
          </div>

          <div style={{ width: '100%', maxWidth: 320 }}>
            <button onClick={() => { cleanup(); setCallState('idle') }} style={S.ghostBtn}>Cancel</button>
          </div>

          <p style={{ fontSize: 11, color: '#504870', marginTop: 20, textAlign: 'center', lineHeight: 1.6 }}>
            Share the room code or link.<br />The call starts when they join.
          </p>
        </div>
      </div>
    )
  }

  // ── RENDER: Calling / Connecting ─────────────────────────────
  if (callState === 'calling') {
    return (
      <div style={{ ...S.screen, alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ width: 80, height: 80, borderRadius: '50%', border: '2px solid rgba(123,97,255,0.3)', borderTopColor: '#7B61FF', animation: 'spin 1s linear infinite', marginBottom: 20 }} />
        <p style={{ fontSize: 15, color: '#A78BFA', marginBottom: 8 }}>Connecting…</p>
        <p style={{ fontSize: 12, color: '#504870' }}>Waiting for the other person to accept</p>
        <button onClick={() => { cleanup(); setCallState('idle') }} style={{ marginTop: 24, ...S.ghostBtn, maxWidth: 200 }}>Cancel</button>
      </div>
    )
  }

  // ── RENDER: Connected call ───────────────────────────────────
  if (callState === 'connected') {
    return (
      <div style={S.screen}>
        {/* Status bar */}
        <div style={{ padding: '8px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, background: 'rgba(6,6,13,0.95)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div style={{ width: 7, height: 7, borderRadius: '50%', background: '#4ade80', animation: 'pl 1.5s ease-in-out infinite' }} />
            <span style={{ fontSize: 12, color: '#4ade80' }}>{formatDuration(callDuration)}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {isTranscribing && <span style={{ fontSize: 10, color: '#A78BFA', background: 'rgba(123,97,255,0.12)', padding: '2px 8px', borderRadius: 8 }}>● Transcribing</span>}
            <button onClick={() => setShowTranscript(s => !s)} style={{ fontSize: 10, color: '#8B80B8', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(160,130,255,0.12)', borderRadius: 8, padding: '3px 9px', cursor: 'pointer' }}>
              {showTranscript ? 'Hide' : 'Transcript'}
            </button>
          </div>
        </div>

        {/* Video area */}
        <div style={S.videoContainer}>
          <video ref={remoteVideoRef} autoPlay playsInline style={S.remoteVideo} />
          <video ref={localVideoRef} autoPlay playsInline style={S.localVideo} />

          {/* Remote name */}
          <div style={{ position: 'absolute', bottom: 160, left: 12, fontSize: 12, color: 'rgba(255,255,255,0.7)', background: 'rgba(0,0,0,0.5)', padding: '3px 10px', borderRadius: 8 }}>Other person</div>

          {/* Live transcript overlay */}
          {liveText && (
            <div style={{ position: 'absolute', bottom: 150, left: '50%', transform: 'translateX(-50%)', background: 'rgba(0,0,0,0.75)', padding: '6px 14px', borderRadius: 20, fontSize: 13, color: '#f0ecff', maxWidth: '85%', textAlign: 'center', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {liveText}
            </div>
          )}

          {/* Transcript sidebar */}
          {showTranscript && (
            <div style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width: 200, background: 'rgba(6,6,13,0.92)', borderLeft: '1px solid rgba(160,130,255,0.12)', padding: '12px 10px', overflowY: 'auto', fontSize: 11 }}>
              <p style={{ color: '#504870', marginBottom: 8, fontSize: 10, letterSpacing: '.06em' }}>TRANSCRIPT</p>
              {transcript.length === 0 && <p style={{ color: '#504870' }}>Speak to start transcribing…</p>}
              {transcript.map((t, i) => (
                <div key={i} style={{ marginBottom: 8 }}>
                  <p style={{ color: '#A78BFA', fontSize: 9 }}>{t.speaker} · {t.time}</p>
                  <p style={{ color: '#C8BFEF', lineHeight: 1.5 }}>{t.text}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Controls */}
        <div style={S.controls}>
          {/* Mute */}
          <button style={S.ctrlBtn(isMuted, false)} onClick={toggleMic} title={isMuted ? 'Unmute' : 'Mute'}>
            {isMuted ? (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><line x1="1" y1="1" x2="23" y2="23" stroke="#f87171" strokeWidth="2" strokeLinecap="round" /><path d="M9 9v3a3 3 0 005.12 2.12M15 9.34V5a3 3 0 00-5.94-.6M17 16.95A7 7 0 015 12v-2m14 0v2a7 7 0 01-.11 1.23" stroke="#f87171" strokeWidth="1.8" strokeLinecap="round" /></svg>
            ) : (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><rect x="9" y="2" width="6" height="11" rx="3" fill="#A78BFA" /><path d="M5 10a7 7 0 0014 0" stroke="#A78BFA" strokeWidth="1.8" strokeLinecap="round" fill="none" /><line x1="12" y1="17" x2="12" y2="21" stroke="#A78BFA" strokeWidth="1.8" strokeLinecap="round" /></svg>
            )}
          </button>

          {/* End call */}
          <button style={S.ctrlBtn(false, true)} onClick={endCall} title="End call">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07A19.5 19.5 0 013.07 9.81a19.79 19.79 0 01-3.07-8.67A2 2 0 012 .18h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L6.09 7.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z" stroke="white" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>

          {/* Video toggle */}
          <button style={S.ctrlBtn(isVideoOff, false)} onClick={toggleVideo} title={isVideoOff ? 'Turn on camera' : 'Turn off camera'}>
            {isVideoOff ? (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><line x1="1" y1="1" x2="23" y2="23" stroke="#f87171" strokeWidth="2" strokeLinecap="round" /><path d="M15 10l4.553-2.277A1 1 0 0121 8.68v6.642a1 1 0 01-1.447.894L15 14M3 8a2 2 0 012-2h10m0 0l2 2M5 20h8a2 2 0 002-2v-2" stroke="#f87171" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
            ) : (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M15 10l4.553-2.277A1 1 0 0121 8.68v6.642a1 1 0 01-1.447.894L15 14M3 8a2 2 0 012-2h10a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8z" stroke="#A78BFA" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
            )}
          </button>
        </div>
      </div>
    )
  }

  // ── RENDER: Call ended ───────────────────────────────────────
  if (callState === 'ended') {
    return (
      <div style={{ ...S.screen, alignItems: 'center', justifyContent: 'center', padding: '24px 24px' }}>
        <div style={{ width: '100%', maxWidth: 320 }}>
          {/* Duration */}
          <div style={{ textAlign: 'center', marginBottom: 28 }}>
            <div style={{ width: 72, height: 72, borderRadius: '50%', background: 'rgba(74,222,128,0.1)', border: '2px solid rgba(74,222,128,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none"><polyline points="20 6 9 17 4 12" stroke="#4ade80" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </div>
            <p style={{ fontFamily: 'Fraunces, serif', fontSize: 22, marginBottom: 6 }}>Call ended</p>
            <p style={{ fontSize: 12, color: '#8B80B8' }}>Duration: {formatDuration(callDuration)}</p>
          </div>

          {/* Memory extraction status */}
          {extracting && (
            <div style={{ background: 'rgba(123,97,255,0.08)', border: '1px solid rgba(123,97,255,0.2)', borderRadius: 12, padding: '14px 16px', marginBottom: 16, textAlign: 'center' }}>
              <div style={{ width: 24, height: 24, borderRadius: '50%', border: '2px solid rgba(123,97,255,0.3)', borderTopColor: '#7B61FF', animation: 'spin 1s linear infinite', margin: '0 auto 8px' }} />
              <p style={{ fontSize: 12, color: '#A78BFA' }}>Extracting insights from conversation…</p>
            </div>
          )}

          {!extracting && savedCount > 0 && (
            <div style={{ background: 'rgba(74,222,128,0.08)', border: '1px solid rgba(74,222,128,0.2)', borderRadius: 12, padding: '14px 16px', marginBottom: 16 }}>
              <p style={{ fontSize: 13, fontWeight: 500, color: '#4ade80', marginBottom: 4 }}>✓ {savedCount} memories saved to your replica</p>
              <p style={{ fontSize: 11, color: '#8B80B8', lineHeight: 1.6 }}>MindReplica extracted insights from your conversation and added them to your memory timeline.</p>
            </div>
          )}

          {!extracting && savedCount === 0 && transcript.length === 0 && (
            <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(160,130,255,0.1)', borderRadius: 12, padding: '14px 16px', marginBottom: 16 }}>
              <p style={{ fontSize: 12, color: '#8B80B8' }}>No transcript captured. Enable microphone access to transcribe future calls.</p>
            </div>
          )}

          {/* Transcript summary */}
          {transcript.length > 0 && (
            <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(160,130,255,0.1)', borderRadius: 12, padding: '14px 16px', marginBottom: 16, maxHeight: 160, overflowY: 'auto' }}>
              <p style={{ fontSize: 10, color: '#504870', letterSpacing: '.08em', marginBottom: 8 }}>CALL TRANSCRIPT</p>
              {transcript.map((t, i) => (
                <div key={i} style={{ marginBottom: 6 }}>
                  <span style={{ fontSize: 10, color: '#A78BFA' }}>{t.speaker}: </span>
                  <span style={{ fontSize: 11, color: '#C8BFEF' }}>{t.text}</span>
                </div>
              ))}
            </div>
          )}

          <button onClick={() => navigate('timeline')} style={{ ...S.primaryBtn(), marginBottom: 10 }}>View memory timeline →</button>
          <button onClick={() => { setCallState('idle'); setTranscript([]); transcriptRef.current = []; setCallDuration(0); setSavedCount(0) }} style={S.ghostBtn}>Start another call</button>
        </div>
      </div>
    )
  }

  return null
}
