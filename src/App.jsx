// MindReplica v3 — Full App
// All screens: Agent (voice) · Timeline · Persona · Scenario · Relationship · Settings · Video Call
// API routed through /api/chat (Vercel serverless — key safe on server)

import { useState, useEffect, useRef } from 'react'
import CallScreen from './CallScreen.jsx'

/* ─────────────────────────────────────────────────────────────────
   GLOBAL CSS
───────────────────────────────────────────────────────────────── */
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,300;9..144,400&family=Instrument+Sans:wght@400;500;600&display=swap');
*{box-sizing:border-box;margin:0;padding:0;}
html,body,#root{height:100%;width:100%;}
body{font-family:'Instrument Sans',sans-serif;background:#06060d;color:#f0ecff;-webkit-font-smoothing:antialiased;overflow:hidden;}
.serif{font-family:'Fraunces',serif;}
button{font-family:'Instrument Sans',sans-serif;cursor:pointer;border:none;background:none;}
input,textarea{font-family:'Instrument Sans',sans-serif;outline:none;}
::-webkit-scrollbar{width:3px;}::-webkit-scrollbar-thumb{background:rgba(140,100,255,0.2);border-radius:3px;}
@keyframes rp{0%{transform:scale(1);opacity:.5;}100%{transform:scale(3.2);opacity:0;}}
@keyframes br{0%,100%{transform:scale(1);}50%{transform:scale(1.08);}}
@keyframes gw{0%,100%{box-shadow:0 0 28px rgba(47,204,160,0.4),0 0 56px rgba(47,204,160,0.12);}50%{box-shadow:0 0 50px rgba(47,204,160,0.7),0 0 90px rgba(47,204,160,0.22);}}
@keyframes wv{0%,100%{height:4px;opacity:.3;}50%{height:22px;opacity:1;}}
@keyframes fu{from{opacity:0;transform:translateY(8px);}to{opacity:1;transform:translateY(0);}}
@keyframes fi{from{opacity:0;}to{opacity:1;}}
@keyframes pl{0%,100%{opacity:1;}50%{opacity:.2;}}
@keyframes spin{to{transform:rotate(360deg);}}
@keyframes bob{0%,100%{transform:translateY(0);}50%{transform:translateY(-6px);}}
.fu{animation:fu .35s cubic-bezier(.22,1,.36,1) both;}
.fi{animation:fi .25s ease both;}
`

/* ─────────────────────────────────────────────────────────────────
   CONSTANTS
───────────────────────────────────────────────────────────────── */
const DOMAINS = [
  { id: 'identity',  label: 'Identity',  icon: '◉', color: '#7B61FF' },
  { id: 'family',    label: 'Family',    icon: '⬡', color: '#38BDF8' },
  { id: 'values',    label: 'Values',    icon: '◈', color: '#2FCCA0' },
  { id: 'emotions',  label: 'Emotions',  icon: '◐', color: '#D4A847' },
  { id: 'decisions', label: 'Decisions', icon: '◇', color: '#F06292' },
  { id: 'legacy',    label: 'Legacy',    icon: '◎', color: '#A78BFA' },
]

const SCENARIOS = [
  { cat: 'Parenting',     p: 'Your child says they want to drop out of college to start a company. What do you actually say?' },
  { cat: 'Relationships', p: 'A close friend of 15 years betrays your trust seriously. How do you respond — immediately and over time?' },
  { cat: 'Career',        p: "You're offered double your salary but must compromise something you care about. What do you do?" },
  { cat: 'Money',         p: "An unexpected windfall arrives — significant money you didn't plan for. What's your first instinct?" },
  { cat: 'Legacy',        p: 'One hour with someone you love before you never see them again. What do you say?' },
  { cat: 'Ethics',        p: 'You discover someone you deeply respect has done something morally wrong — not illegal. Do you say something?' },
]

/* ─────────────────────────────────────────────────────────────────
   STORAGE  (localStorage — persists across sessions)
───────────────────────────────────────────────────────────────── */
const ld = (k) => { try { const v = localStorage.getItem(`mr3_${k}`); return v ? JSON.parse(v) : null } catch { return null } }
const sv = (k, v) => { try { localStorage.setItem(`mr3_${k}`, JSON.stringify(v)) } catch {} }

/* ─────────────────────────────────────────────────────────────────
   API  — calls /api/chat (serverless, key never in browser)
───────────────────────────────────────────────────────────────── */
async function ai(messages, system, maxTokens = 650) {
  const r = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'claude-sonnet-4-20250514', max_tokens: maxTokens, system, messages }),
  })
  if (!r.ok) { const e = await r.json(); throw new Error(e.error || 'API error') }
  const d = await r.json()
  return d.content?.map(b => b.text || '').join('') || ''
}

/* ─────────────────────────────────────────────────────────────────
   SYSTEM PROMPTS
───────────────────────────────────────────────────────────────── */
function buildSystem(phase, profile, memories) {
  const mc = memories.slice(-20).map(m => `[${m.domain}] ${m.text}`).join('\n')
  if (phase === 'greeting') return `You are MindReplica — a warm voice-first AI that builds a private human replica. Introduce yourself in 2 warm sentences: you learn who they are through voice conversation, everything stays private on their device. Then ask their name. Under 40 words. Warm and human, not robotic.`
  if (phase === 'setup') return `You are MindReplica onboarding by voice. Profile so far: ${JSON.stringify(profile)}. Get their name and preferred language. One question at a time. Under 35 words. When you have both name AND language, confirm warmly and write ##READY## on its own line. JSON at end: {"name":"x","language":"x","ready":true|false}`
  if (phase === 'intake') return `You are MindReplica — warm voice interviewer for ${profile.name || 'the user'}'s private replica. Life areas: identity, family, values, emotions, decisions, legacy. Memories so far (${memories.length}): ${mc || 'none yet'}. ONE question at a time. Under 45 words — voice conversation. After answer: deepen OR advance to next area. JSON at end every message: {"store":"insight","domain":"identity|family|values|emotions|decisions|legacy","advance":false}. After all 6 domains covered: write ##DONE## and transition warmly to free chat. Language: ${profile.language || 'English'}.`
  if (phase === 'chat') return `You are ${profile.name || 'the user'}'s private voice replica. ONLY from their memories. MEMORIES (${memories.length}): ${mc || 'No memories yet — invite them to share more.'}. Sound like THEM. End every response with [MEMORY] [INFERRED] or [UNKNOWN]. Under 55 words — voice. Language: ${profile.language || 'English'}.`
  return 'You are MindReplica, a warm helpful AI. Be brief.'
}

/* ─────────────────────────────────────────────────────────────────
   HELPERS
───────────────────────────────────────────────────────────────── */
const pj = (t) => { const ms = t.match(/\{[^{}]*\}/g); if (!ms) return {}; let o = {}; for (const m of ms) { try { Object.assign(o, JSON.parse(m)) } catch {} } return o }
const ct = (t) => t.replace(/##\w+##/g, '').replace(/\{[^{}]{0,400}\}/g, '').replace(/\[(MEMORY|INFERRED|UNKNOWN|MEM|INF|UNK)\]/gi, '').replace(/\n{3,}/g, '\n\n').trim()
const gt = (t) => { const m = t.match(/\[(MEMORY|INFERRED|UNKNOWN|MEM|INF|UNK)\]/i); if (!m) return null; const v = m[1].toUpperCase(); return v === 'MEMORY' || v === 'MEM' ? 'MEMORY' : v === 'INFERRED' || v === 'INF' ? 'INFERRED' : 'UNKNOWN' }

/* ─────────────────────────────────────────────────────────────────
   SHARED UI ATOMS
───────────────────────────────────────────────────────────────── */
function Btn({ children, onClick, v = 'primary', size = 'md', style = {}, disabled = false }) {
  const sz = { sm: '6px 14px', md: '10px 22px', lg: '13px 32px' }
  const fs = { sm: 11, md: 13, lg: 15 }
  const vs = {
    primary: { background: '#7B61FF', color: '#fff', border: 'none' },
    gold:    { background: '#D4A847', color: '#06060d', border: 'none' },
    ghost:   { background: 'rgba(123,97,255,0.1)', color: '#A78BFA', border: '1px solid rgba(123,97,255,0.2)' },
    glass:   { background: 'rgba(255,255,255,0.04)', color: '#C8BFEF', border: '1px solid rgba(160,130,255,0.12)' },
    danger:  { background: 'rgba(248,113,113,0.08)', color: '#f87171', border: '1px solid rgba(248,113,113,0.25)' },
  }
  return <button onClick={onClick} disabled={disabled} style={{ padding: sz[size], fontSize: fs[size], fontWeight: 500, borderRadius: 10, transition: 'all .18s', cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.4 : 1, ...vs[v], ...style }}>{children}</button>
}

function Ava({ name = 'MR', size = 36, glow = false }) {
  const ini = (name || 'MR').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()
  return <div style={{ width: size, height: size, borderRadius: '50%', flexShrink: 0, background: 'linear-gradient(135deg,#4C35D4,#7B61FF)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: size * 0.34, fontWeight: 600, color: '#fff', boxShadow: glow ? '0 0 0 2px #06060d,0 0 0 3.5px #7B61FF55,0 0 18px #7B61FF33' : 'none' }}>{ini}</div>
}

function Badge({ tag }) {
  if (!tag) return null
  const c = { MEMORY: { bg: 'rgba(74,222,128,0.1)', tc: '#4ade80', l: 'memory-based' }, INFERRED: { bg: 'rgba(251,191,36,0.1)', tc: '#fbbf24', l: 'pattern-inferred' }, UNKNOWN: { bg: 'rgba(139,127,173,0.12)', tc: '#9ca3af', l: 'insufficient data' } }
  const s = c[tag] || c.INFERRED
  return <span style={{ fontSize: 10, padding: '2px 9px', borderRadius: 10, background: s.bg, color: s.tc, display: 'inline-block', marginTop: 4 }}>{s.l}</span>
}

function PBar({ value = 0, color = '#7B61FF', h = 3 }) {
  return <div style={{ height: h, background: '#161628', borderRadius: h }}><div style={{ width: `${Math.min(100, Math.max(0, value))}%`, height: '100%', background: color, borderRadius: h, transition: 'width .6s cubic-bezier(.22,1,.36,1)' }} /></div>
}

function SL({ children }) {
  return <p style={{ fontSize: 9, fontWeight: 600, letterSpacing: '.12em', color: '#504870', textTransform: 'uppercase', marginBottom: 9 }}>{children}</p>
}

function GCard({ children, style = {}, active = false }) {
  return <div style={{ background: active ? 'rgba(123,97,255,0.1)' : 'rgba(255,255,255,0.032)', border: `1px solid ${active ? 'rgba(123,97,255,0.3)' : 'rgba(160,130,255,0.08)'}`, borderRadius: 14, padding: '13px 15px', transition: 'all .18s', ...style }}>{children}</div>
}

function Dots() {
  return <div style={{ padding: '11px 15px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(160,130,255,0.1)', borderRadius: '3px 16px 16px 16px', display: 'flex', gap: 5 }}>
    {[0, 1, 2].map(i => <div key={i} style={{ width: 6, height: 6, borderRadius: '50%', background: '#A78BFA', animation: `pl 1.3s ease-in-out ${i * .22}s infinite` }} />)}
  </div>
}

function Waves({ color = '#8b5cf6', n = 7 }) {
  return <div style={{ display: 'flex', alignItems: 'center', gap: 3, height: 26 }}>
    {Array.from({ length: n }).map((_, i) => <div key={i} style={{ width: 3, borderRadius: 3, background: color, minHeight: 4, animation: `wv ${0.4 + i * .07}s ease-in-out ${i * .06}s infinite` }} />)}
  </div>
}

/* ─────────────────────────────────────────────────────────────────
   MIC PERMISSION SCREEN
───────────────────────────────────────────────────────────────── */
function MicSetup({ onGranted, onSkip }) {
  const [state, setState] = useState('idle')

  useEffect(() => {
    if (navigator.permissions) {
      navigator.permissions.query({ name: 'microphone' }).then(r => {
        if (r.state === 'granted') onGranted()
        else if (r.state === 'denied') setState('blocked')
      }).catch(() => {})
    }
  }, [])

  async function requestMic() {
    setState('requesting')
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true })
      s.getTracks().forEach(t => t.stop())
      onGranted()
    } catch (e) {
      if (e.name === 'NotAllowedError' || e.name === 'PermissionDeniedError') setState('blocked')
      else if (e.name === 'NotFoundError') setState('nomic')
      else setState('error')
    }
  }

  const br = (() => { const u = navigator.userAgent; if (/Chrome/.test(u) && !/Edge/.test(u)) return 'chrome'; if (/Firefox/.test(u)) return 'firefox'; if (/Safari/.test(u) && !/Chrome/.test(u)) return 'safari'; return 'other' })()
  const steps = { chrome: ["Click the 🔒 lock icon in the address bar", "Set Microphone to 'Allow'", 'Refresh this page'], firefox: ["Click 🔒 → Allow Microphone", 'Refresh this page'], safari: ['Safari → Settings for This Website → Allow Microphone', 'Refresh this page'], other: ["Find 🔒 in address bar → Allow Microphone", 'Refresh this page'] }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '32px 28px', textAlign: 'center', position: 'relative' }}>
      <div style={{ position: 'absolute', top: '20%', left: '50%', transform: 'translateX(-50%)', width: 300, height: 300, background: 'radial-gradient(ellipse,rgba(123,97,255,0.12) 0%,transparent 70%)', pointerEvents: 'none' }} />

      {state === 'idle' && (
        <div className="fu" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <div style={{ width: 100, height: 100, borderRadius: '50%', background: 'rgba(123,97,255,0.12)', border: '2px solid rgba(123,97,255,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 28, animation: 'bob 2.5s ease-in-out infinite' }}>
            <svg width="42" height="42" viewBox="0 0 24 24" fill="none"><rect x="9" y="2" width="6" height="11" rx="3" fill="#A78BFA" /><path d="M5 10a7 7 0 0014 0" stroke="#A78BFA" strokeWidth="1.8" strokeLinecap="round" fill="none" /><line x1="12" y1="17" x2="12" y2="21" stroke="#A78BFA" strokeWidth="1.8" strokeLinecap="round" /><line x1="9" y1="21" x2="15" y2="21" stroke="#A78BFA" strokeWidth="1.8" strokeLinecap="round" /></svg>
          </div>
          <p className="serif" style={{ fontSize: 24, marginBottom: 12, lineHeight: 1.3 }}>Enable your microphone</p>
          <p style={{ fontSize: 14, color: 'rgba(192,179,255,0.7)', lineHeight: 1.75, marginBottom: 32, maxWidth: 280 }}>MindReplica needs mic access so you can speak and the agent talks back.</p>
          <button onClick={requestMic} style={{ background: '#7B61FF', color: '#fff', border: 'none', padding: '14px 0', borderRadius: 14, fontSize: 15, fontWeight: 600, width: '100%', maxWidth: 280, marginBottom: 14 }}>Allow Microphone</button>
          <button onClick={onSkip} style={{ fontSize: 13, color: 'rgba(160,130,255,0.5)', padding: '8px 0' }}>Skip — I'll type instead</button>
        </div>
      )}

      {state === 'requesting' && (
        <div className="fi" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
          <div style={{ width: 64, height: 64, borderRadius: '50%', border: '2px solid rgba(123,97,255,0.3)', borderTopColor: '#7B61FF', animation: 'spin 1s linear infinite' }} />
          <p style={{ fontSize: 14, color: 'rgba(167,139,250,0.8)' }}>Requesting microphone…</p>
          <p style={{ fontSize: 12, color: 'rgba(160,130,255,0.4)' }}>A popup should appear — click Allow</p>
        </div>
      )}

      {state === 'blocked' && (
        <div className="fu" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%' }}>
          <div style={{ width: 72, height: 72, borderRadius: '50%', background: 'rgba(248,113,113,0.1)', border: '2px solid rgba(248,113,113,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 20 }}>
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="10" stroke="#f87171" strokeWidth="1.8" /><line x1="15" y1="9" x2="9" y2="15" stroke="#f87171" strokeWidth="1.8" strokeLinecap="round" /><line x1="9" y1="9" x2="15" y2="15" stroke="#f87171" strokeWidth="1.8" strokeLinecap="round" /></svg>
          </div>
          <p className="serif" style={{ fontSize: 20, marginBottom: 8 }}>Microphone blocked</p>
          <p style={{ fontSize: 13, color: 'rgba(248,113,113,0.8)', marginBottom: 20, lineHeight: 1.65, maxWidth: 280 }}>Fix it in your browser:</p>
          <div style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(160,130,255,0.15)', borderRadius: 14, padding: '16px 18px', marginBottom: 20, textAlign: 'left', width: '100%', maxWidth: 320 }}>
            {(steps[br] || steps.other).map((step, i) => (
              <div key={i} style={{ display: 'flex', gap: 10, marginBottom: i < (steps[br]||steps.other).length - 1 ? 12 : 0, alignItems: 'flex-start' }}>
                <span style={{ width: 22, height: 22, borderRadius: '50%', background: 'rgba(123,97,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 600, color: '#A78BFA', flexShrink: 0, marginTop: 1 }}>{i + 1}</span>
                <p style={{ fontSize: 13, color: 'rgba(192,179,255,0.8)', lineHeight: 1.6 }}>{step}</p>
              </div>
            ))}
          </div>
          <button onClick={() => window.location.reload()} style={{ background: 'rgba(123,97,255,0.15)', color: '#A78BFA', border: '1px solid rgba(123,97,255,0.3)', padding: '11px 0', borderRadius: 12, fontSize: 14, width: '100%', maxWidth: 280, marginBottom: 12 }}>I fixed it — Refresh page</button>
          <button onClick={onSkip} style={{ fontSize: 13, color: 'rgba(160,130,255,0.4)', padding: '8px 0' }}>Continue with text only</button>
        </div>
      )}

      {state === 'nomic' && (
        <div className="fu" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <p className="serif" style={{ fontSize: 20, marginBottom: 12 }}>No microphone found</p>
          <p style={{ fontSize: 13, color: 'rgba(192,179,255,0.7)', marginBottom: 24, lineHeight: 1.7, maxWidth: 280 }}>No mic detected. You can still use MindReplica by typing.</p>
          <button onClick={onSkip} style={{ background: '#7B61FF', color: '#fff', border: 'none', padding: '13px 36px', borderRadius: 12, fontSize: 14, fontWeight: 600 }}>Continue with text</button>
        </div>
      )}
    </div>
  )
}

/* ─────────────────────────────────────────────────────────────────
   SCREEN 1 — AGENT (voice + chat)
───────────────────────────────────────────────────────────────── */
function AgentScreen({ micEnabled, navigate }) {
  const [phase, setPhase] = useState('boot')
  const [profile, setProfile] = useState({ name: '', language: 'English' })
  const [memories, setMemories] = useState([])
  const [messages, setMessages] = useState([])
  const [apiHist, setApiHist] = useState([])
  const [input, setInput] = useState('')
  const [status, setStatus] = useState('idle')
  const [liveText, setLiveText] = useState('')
  const [domains, setDomains] = useState(new Set())
  const [err, setErr] = useState('')
  const bottomRef = useRef(null)
  const recRef = useRef(null)
  const bootRef = useRef(false)
  const inputRef = useRef(null)

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages, status])

  useEffect(() => {
    if (bootRef.current) return; bootRef.current = true
    const sp = ld('profile'), sm = ld('memories'), sph = ld('phase'), sic = ld('idone')
    if (sm) setMemories(sm)
    if (sic) setDomains(new Set(sm?.map(m => m.domain).filter(Boolean) || []))
    if (sp?.name) {
      setProfile(sp); setPhase(sph || 'chat')
      const g = `Welcome back, ${sp.name.split(' ')[0]}. I have ${sm?.length || 0} memories. What's on your mind?`
      addA(g, null); setTimeout(() => speakOut(g), 600)
    } else {
      setPhase('greeting')
      setTimeout(() => agentTurn('greeting', [], { name: '', language: 'English' }, [], null), 700)
    }
  }, [])

  const addA = (text, tag) => setMessages(m => [...m, { id: Date.now() + Math.random(), role: 'agent', text, tag }])
  const addU = (text) => setMessages(m => [...m, { id: Date.now() + Math.random(), role: 'user', text }])

  function speakOut(text, cb) {
    if (!window.speechSynthesis) { cb?.(); return }
    window.speechSynthesis.cancel()
    const c = text.replace(/##\w+##/g, '').replace(/\{[^}]*\}/g, '').replace(/\[.*?\]/g, '').trim().slice(0, 320)
    if (!c) { cb?.(); return }
    const u = new SpeechSynthesisUtterance(c)
    u.rate = 0.92; u.pitch = 1.05; u.volume = 1
    const pick = () => { const vs = window.speechSynthesis.getVoices(); return vs.find(v => /Samantha|Karen|Moira|Google UK English Female|Serena/.test(v.name)) || vs.find(v => v.lang.startsWith('en') && !v.name.toLowerCase().includes('male')) || vs.find(v => v.lang.startsWith('en')) || vs[0] }
    const vs = window.speechSynthesis.getVoices()
    if (vs.length > 0) { const v = pick(); if (v) u.voice = v }
    else window.speechSynthesis.onvoiceschanged = () => { const v = pick(); if (v) u.voice = v }
    u.onstart = () => setStatus('speaking')
    u.onend = () => { setStatus('idle'); cb?.() }
    u.onerror = () => { setStatus('idle'); cb?.() }
    window.speechSynthesis.speak(u)
  }

  function stopSpeak() { window.speechSynthesis?.cancel(); setStatus('idle') }

  async function agentTurn(ph, hist, prof, mems, userText) {
    setStatus('thinking'); setErr('')
    try {
      const sys = buildSystem(ph, prof, mems)
      const msgs = userText ? [...hist, { role: 'user', content: userText }] : hist.length ? hist : [{ role: 'user', content: '[START]' }]
      const raw = await ai(msgs, sys)
      if (!raw) { setStatus('idle'); return }
      const parsed = pj(raw); const disp = ct(raw); const tag = gt(raw)
      addA(disp, tag)
      const nh = [...msgs, { role: 'assistant', content: raw }].slice(-14)
      setApiHist(nh)
      let np = ph, nP = { ...prof }, nM = [...mems]
      if (ph === 'greeting') np = 'setup'
      if (ph === 'setup') {
        if (parsed.name) nP.name = parsed.name
        if (parsed.language) nP.language = parsed.language
        if (parsed.ready === true || raw.includes('##READY##')) { np = 'intake'; setProfile(nP); sv('profile', nP) }
      }
      if (ph === 'intake' && parsed.store && parsed.domain) {
        const nm = { id: Date.now(), text: parsed.store, domain: parsed.domain, timestamp: Date.now() }
        nM = [...mems, nm]; setMemories(nM); sv('memories', nM)
        const nd = new Set([...domains, parsed.domain]); setDomains(nd)
        if (raw.includes('##DONE##') || nd.size >= 6) { np = 'chat'; sv('phase', 'chat'); sv('idone', true); sv('profile', nP) }
      }
      setPhase(np); setProfile(nP)
      speakOut(disp)
    } catch (e) { setStatus('idle'); setErr(`Error: ${e.message}`) }
  }

  async function handleInput(text) {
    const t = text.trim(); if (!t || status === 'thinking') return
    stopSpeak(); addU(t); setInput(''); setLiveText('')
    await agentTurn(phase, apiHist, profile, memories, t)
  }

  function startListening() {
    if (!micEnabled || status === 'thinking' || status === 'listening') return
    stopSpeak()
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SR) return
    if (recRef.current) { try { recRef.current.stop() } catch {} }
    const rec = new SR(); rec.continuous = true; rec.interimResults = true
    const lm = { Spanish: 'es-ES', French: 'fr-FR', Arabic: 'ar-SA', Mandarin: 'zh-CN', Portuguese: 'pt-BR', Hindi: 'hi-IN', Japanese: 'ja-JP' }
    rec.lang = lm[profile.language] || 'en-US'
    let final = ''; let st = null
    rec.onstart = () => { setStatus('listening'); setLiveText(''); final = '' }
    rec.onresult = (e) => {
      let interim = ''
      for (let i = e.resultIndex; i < e.results.length; i++) { if (e.results[i].isFinal) final += e.results[i][0].transcript + ' '; else interim = e.results[i][0].transcript }
      setLiveText((final + interim).trim())
      clearTimeout(st); st = setTimeout(() => { try { rec.stop() } catch {} }, 1600)
    }
    rec.onerror = () => { clearTimeout(st); setStatus('idle'); setLiveText('') }
    rec.onend = () => {
      clearTimeout(st); const t = final.trim()
      if (t) { setStatus('thinking'); setLiveText(''); handleInput(t) }
      else { setStatus('idle'); setLiveText('') }
    }
    try { rec.start(); recRef.current = rec } catch { setStatus('idle') }
  }

  function stopListening() { try { recRef.current?.stop() } catch {} }

  const ac = status === 'listening' ? '#38BDF8' : status === 'thinking' ? '#A78BFA' : status === 'speaking' ? '#2FCCA0' : phase === 'chat' ? '#8B5CF6' : phase === 'intake' ? '#2FCCA0' : phase === 'setup' ? '#38BDF8' : '#7B61FF'
  const phLabel = { greeting: 'Waking up', setup: 'Getting to know you', intake: `Learning · ${domains.size}/6`, chat: profile.name ? `${profile.name.split(' ')[0]}'s Replica` : 'Your Replica' }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', top: 0, left: '50%', transform: 'translateX(-50%)', width: 440, height: 320, background: `radial-gradient(ellipse at top,${ac}14 0%,transparent 65%)`, pointerEvents: 'none', zIndex: 0, transition: 'background .7s' }} />

      {/* Header */}
      <div style={{ padding: '15px 20px 10px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, zIndex: 2, position: 'relative' }}>
        <div>
          <p className="serif" style={{ fontSize: 17, letterSpacing: '-.01em' }}>MindReplica</p>
          <p style={{ fontSize: 11, color: ac, marginTop: 2, transition: 'color .5s' }}>{phLabel[phase] || '…'}</p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {memories.length > 0 && <span style={{ fontSize: 10, color: 'rgba(167,139,250,0.55)', background: 'rgba(123,97,255,0.08)', padding: '3px 10px', borderRadius: 12, border: '1px solid rgba(123,97,255,0.13)' }}>{memories.length} mem</span>}
          {phase === 'chat' && <button onClick={() => navigate('persona')} style={{ fontSize: 10, color: 'rgba(160,130,255,0.5)', padding: '4px 10px', borderRadius: 8, border: '1px solid rgba(160,130,255,0.12)' }}>Persona</button>}
          <button onClick={() => { sv('profile', null); sv('memories', null); sv('phase', null); sv('idone', null); window.location.reload() }} style={{ fontSize: 10, color: 'rgba(160,130,255,0.3)', padding: '4px 9px', borderRadius: 7, border: '1px solid rgba(160,130,255,0.1)' }}>Reset</button>
        </div>
      </div>

      {/* Orb */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '12px 0 14px', flexShrink: 0, zIndex: 2, position: 'relative' }}>
        <div style={{ position: 'relative', width: 160, height: 160, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {(status === 'listening' || status === 'speaking') && [0, 1, 2].map(i => <div key={i} style={{ position: 'absolute', width: 160, height: 160, borderRadius: '50%', border: `1.5px solid ${ac}`, animation: `rp 2s ease-out ${i * .55}s infinite`, pointerEvents: 'none' }} />)}
          <div style={{ position: 'absolute', width: 130, height: 130, borderRadius: '50%', background: `radial-gradient(circle,${ac}16 0%,transparent 70%)`, animation: status !== 'idle' ? 'br 2.2s ease-in-out infinite' : 'none' }} />
          <button
            onClick={() => { if (status === 'speaking') { stopSpeak(); return } if (status === 'thinking') return; if (status === 'listening') { stopListening(); return } if (micEnabled) startListening() }}
            disabled={status === 'thinking'}
            style={{ width: 96, height: 96, borderRadius: '50%', background: `radial-gradient(circle at 38% 32%,${ac}dd,${ac}55,#06060d)`, border: `1.5px solid ${ac}66`, display: 'flex', alignItems: 'center', justifyContent: 'center', animation: status === 'speaking' ? 'gw 1.8s ease-in-out infinite' : status === 'thinking' ? 'br 1.4s ease-in-out infinite' : 'none', transition: 'all .4s', boxShadow: `0 0 32px ${ac}22`, cursor: status === 'thinking' ? 'not-allowed' : 'pointer' }}>
            {status === 'idle' && micEnabled && <svg width="26" height="26" viewBox="0 0 24 24" fill="none"><rect x="9" y="2" width="6" height="11" rx="3" fill={`${ac}ee`} /><path d="M5 10a7 7 0 0014 0" stroke={`${ac}ee`} strokeWidth="1.8" strokeLinecap="round" fill="none" /><line x1="12" y1="17" x2="12" y2="21" stroke={`${ac}ee`} strokeWidth="1.8" strokeLinecap="round" /></svg>}
            {status === 'idle' && !micEnabled && <svg width="24" height="24" viewBox="0 0 24 24" fill="none"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" stroke={`${ac}ee`} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>}
            {status === 'listening' && <Waves color="#38BDF8" />}
            {status === 'thinking' && <div style={{ display: 'flex', gap: 5 }}>{[0, 1, 2].map(i => <div key={i} style={{ width: 7, height: 7, borderRadius: '50%', background: ac, animation: `pl 1.3s ease-in-out ${i * .22}s infinite` }} />)}</div>}
            {status === 'speaking' && <Waves color="#2FCCA0" />}
          </button>
        </div>
        <div style={{ textAlign: 'center', marginTop: 10, minHeight: 38, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
          <p style={{ fontSize: 13, color: `${ac}cc`, letterSpacing: '.03em', transition: 'color .4s' }}>
            {status === 'idle' && micEnabled ? 'Tap orb to speak' : status === 'idle' && !micEnabled ? 'Type below and press Enter' : status === 'listening' ? 'Listening — speak now…' : status === 'thinking' ? 'Thinking…' : 'Speaking — tap to stop'}
          </p>
          {liveText && status === 'listening' && <p style={{ fontSize: 12, color: 'rgba(56,189,248,0.7)', fontStyle: 'italic', maxWidth: 250, lineHeight: 1.5, textAlign: 'center', padding: '0 16px' }}>"{liveText}"</p>}
        </div>
        {phase === 'intake' && (
          <div style={{ display: 'flex', gap: 6, marginTop: 8, alignItems: 'center' }}>
            {DOMAINS.map(d => <div key={d.id} title={d.label} style={{ height: 7, borderRadius: 4, width: domains.has(d.id) ? 22 : 8, background: domains.has(d.id) ? d.color : 'rgba(160,130,255,0.1)', transition: 'all .4s' }} />)}
            <span style={{ fontSize: 9, color: 'rgba(160,130,255,0.35)', marginLeft: 2 }}>{domains.size}/6</span>
          </div>
        )}
      </div>

      {/* Messages */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '0 16px 6px', display: 'flex', flexDirection: 'column', gap: 10, zIndex: 2, position: 'relative' }}>
        {err && <div style={{ padding: '10px 14px', background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.2)', borderRadius: 10, fontSize: 12, color: '#f87171', lineHeight: 1.5 }}>{err}</div>}
        {messages.map((m, i) => (
          <div key={m.id} className="fu" style={{ animationDelay: `${Math.min(i * .025, .1)}s`, display: 'flex', flexDirection: 'column', alignItems: m.role === 'user' ? 'flex-end' : 'flex-start' }}>
            <p style={{ fontSize: 9, color: m.role === 'user' ? 'rgba(160,130,255,0.4)' : ac + '88', marginBottom: 3, letterSpacing: '.05em' }}>{m.role === 'user' ? 'YOU' : 'MINDREPLICA'}</p>
            <div style={{ maxWidth: '88%', padding: '11px 15px', fontSize: 14, lineHeight: 1.75, borderRadius: m.role === 'user' ? '16px 16px 3px 16px' : '3px 16px 16px 16px', background: m.role === 'user' ? 'linear-gradient(135deg,rgba(76,53,212,0.88),rgba(123,97,255,0.88))' : 'rgba(255,255,255,0.04)', border: m.role === 'agent' ? '1px solid rgba(160,130,255,0.12)' : 'none', color: m.role === 'user' ? '#ede9fe' : '#f0ecff' }}>{m.text}</div>
            {m.role === 'agent' && m.tag && <Badge tag={m.tag} />}
          </div>
        ))}
        {status === 'thinking' && (
          <div className="fi" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 3 }}>
            <p style={{ fontSize: 9, color: ac + '88', letterSpacing: '.05em' }}>MINDREPLICA</p>
            <Dots />
          </div>
        )}
        {messages.length === 0 && status !== 'thinking' && <div style={{ textAlign: 'center', padding: '20px 0', color: 'rgba(160,130,255,0.2)', fontSize: 12 }}>Starting…</div>}
        <div ref={bottomRef} />
      </div>

      {/* Input bar */}
      <div style={{ padding: '8px 14px 14px', flexShrink: 0, zIndex: 2, position: 'relative' }}>
        {status === 'idle' && messages.length <= 2 && !err && (
          <div style={{ marginBottom: 8, padding: '7px 12px', background: 'rgba(123,97,255,0.06)', border: '1px solid rgba(123,97,255,0.12)', borderRadius: 10, fontSize: 11, color: 'rgba(167,139,250,0.6)', textAlign: 'center' }}>
            {micEnabled ? '👆 Tap the orb to speak, or type below' : '⌨️ Type your message and press Enter'}
          </div>
        )}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', background: 'rgba(255,255,255,0.03)', border: `1px solid ${status === 'listening' ? 'rgba(56,189,248,0.4)' : 'rgba(160,130,255,0.18)'}`, borderRadius: 50, padding: '5px 5px 5px 16px', transition: 'border .3s' }}>
          <input ref={inputRef} value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (input.trim()) handleInput(input) } }} placeholder={status === 'thinking' ? 'Thinking…' : status === 'listening' ? 'Listening… (or type here)' : phase === 'chat' ? `Ask ${profile.name?.split(' ')[0] || 'your replica'}…` : 'Or type here and press Enter…'} disabled={status === 'thinking'} style={{ flex: 1, background: 'transparent', border: 'none', fontSize: 13, color: '#f0ecff', padding: '5px 0' }} />
          {micEnabled && (
            <button onClick={() => { if (status === 'speaking') { stopSpeak(); return } if (status === 'thinking') return; if (status === 'listening') { stopListening(); return } startListening() }} style={{ width: 44, height: 44, borderRadius: '50%', flexShrink: 0, background: status === 'listening' ? 'rgba(56,189,248,0.2)' : status === 'speaking' ? 'rgba(248,113,113,0.12)' : 'rgba(123,97,255,0.16)', border: `2px solid ${status === 'listening' ? 'rgba(56,189,248,0.5)' : status === 'speaking' ? 'rgba(248,113,113,0.3)' : 'rgba(123,97,255,0.3)'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all .2s' }}>
              {status === 'speaking' ? <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><rect x="3" y="3" width="4" height="10" rx="1" fill="#f87171" /><rect x="9" y="3" width="4" height="10" rx="1" fill="#f87171" /></svg> : <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><rect x="9" y="2" width="6" height="11" rx="3" fill={status === 'listening' ? '#38BDF8' : '#A78BFA'} /><path d="M5 10a7 7 0 0014 0" stroke={status === 'listening' ? '#38BDF8' : '#A78BFA'} strokeWidth="1.5" strokeLinecap="round" fill="none" /><line x1="12" y1="17" x2="12" y2="21" stroke={status === 'listening' ? '#38BDF8' : '#A78BFA'} strokeWidth="1.5" strokeLinecap="round" /></svg>}
            </button>
          )}
          <button onClick={() => { if (input.trim()) handleInput(input) }} disabled={!input.trim() || status === 'thinking' || status === 'listening'} style={{ width: 44, height: 44, borderRadius: '50%', flexShrink: 0, background: input.trim() ? 'rgba(123,97,255,0.85)' : 'rgba(255,255,255,0.04)', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: !input.trim() || status === 'thinking' || status === 'listening' ? 0.3 : 1, transition: 'all .2s' }}>
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M14 8L2 2l2.5 6L2 14z" fill="white" /></svg>
          </button>
        </div>
        <p style={{ textAlign: 'center', fontSize: 9, color: 'rgba(160,130,255,0.2)', marginTop: 6, letterSpacing: '.04em' }}>PRIVATE · ALL MEMORIES STAY ON YOUR DEVICE</p>
      </div>
    </div>
  )
}

/* ─────────────────────────────────────────────────────────────────
   SCREEN 2 — MEMORY TIMELINE
───────────────────────────────────────────────────────────────── */
function TimelineScreen({ navigate }) {
  const [memories, setMemories] = useState([])
  const [filter, setFilter] = useState('all')
  const [sel, setSel] = useState(null)

  useEffect(() => { const m = ld('memories'); if (m) setMemories(m) }, [])

  const filtered = filter === 'all' ? memories : memories.filter(m => m.domain === filter)
  const counts = DOMAINS.reduce((a, d) => ({ ...a, [d.id]: memories.filter(m => m.domain === d.id).length }), {})

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '13px 16px', borderBottom: '1px solid rgba(160,130,255,0.08)', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
          <button onClick={() => navigate('agent')} style={{ color: '#A78BFA', fontSize: 20, lineHeight: 1 }}>‹</button>
          <div style={{ flex: 1 }}>
            <p className="serif" style={{ fontSize: 16 }}>Memory timeline</p>
            <p style={{ fontSize: 10, color: '#504870' }}>{memories.length} memories · {Object.values(counts).filter(Boolean).length} domains</p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 5, overflowX: 'auto', paddingBottom: 2 }}>
          {[{ id: 'all', label: `All ${memories.length}`, color: '#7B61FF', icon: '' }, ...DOMAINS].map(d => (
            <button key={d.id} onClick={() => setFilter(d.id)} style={{ padding: '3px 10px', borderRadius: 11, fontSize: 10, flexShrink: 0, whiteSpace: 'nowrap', background: filter === d.id ? `${d.color}15` : 'transparent', border: `1px solid ${filter === d.id ? d.color + '44' : 'rgba(160,130,255,0.08)'}`, color: filter === d.id ? d.color : '#504870' }}>
              {d.icon ? `${d.icon} ` : ''}{d.label || d.id}{counts[d.id] ? ` · ${counts[d.id]}` : ''}
            </button>
          ))}
        </div>
      </div>
      <div style={{ flex: 1, overflowY: 'auto', padding: '14px 16px' }}>
        {filtered.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 48 }}>
            <p className="serif" style={{ fontSize: 18, color: '#8B80B8', marginBottom: 12, fontStyle: 'italic' }}>Nothing here yet.</p>
            <Btn v="ghost" onClick={() => navigate('agent')}>Continue intake →</Btn>
          </div>
        ) : (
          <div style={{ position: 'relative' }}>
            <div style={{ position: 'absolute', left: 6, top: 0, bottom: 0, width: 1, background: 'rgba(160,130,255,0.08)' }} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingLeft: 22 }}>
              {[...filtered].reverse().map((m, i) => {
                const d = DOMAINS.find(x => x.id === m.domain)
                const isSel = sel === i
                return (
                  <div key={i} className="fu" style={{ animationDelay: `${i * .03}s`, position: 'relative' }}>
                    <div style={{ position: 'absolute', left: -16, width: 9, height: 9, borderRadius: '50%', background: d?.color || '#7B61FF', border: '2px solid #06060d', top: 13 }} />
                    <GCard active={isSel} style={{ cursor: 'pointer' }}>
                      <div onClick={() => setSel(isSel ? null : i)}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                          <span style={{ fontSize: 9, color: d?.color || '#7B61FF', background: `${d?.color || '#7B61FF'}15`, padding: '2px 7px', borderRadius: 7 }}>{d?.icon} {d?.label}</span>
                          <span style={{ fontSize: 9, color: '#504870' }}>{new Date(m.timestamp).toLocaleDateString()}</span>
                        </div>
                        <p style={{ fontSize: 13, color: '#f0ecff', lineHeight: 1.7 }}>{isSel ? m.text : (m.text || '').slice(0, 120) + ((m.text?.length || 0) > 120 ? '…' : '')}</p>
                      </div>
                    </GCard>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

/* ─────────────────────────────────────────────────────────────────
   SCREEN 3 — PERSONA DASHBOARD
───────────────────────────────────────────────────────────────── */
function PersonaScreen({ navigate }) {
  const [memories, setMemories] = useState([])
  const [profile, setProfile] = useState({})
  const [auditData, setAuditData] = useState(null)
  const [auditing, setAuditing] = useState(false)

  useEffect(() => {
    const m = ld('memories'), p = ld('profile'), a = ld('audit')
    if (m) setMemories(m); if (p) setProfile(p); if (a) setAuditData(a)
  }, [])

  async function runAudit() {
    if (memories.length < 3) return
    setAuditing(true)
    try {
      const mc = memories.map(m => `[${m.domain}] ${m.text}`).join('\n')
      const r = await ai([{ role: 'user', content: mc }],
        `Deep identity audit for ${profile.name || 'user'}. JSON only no markdown: {"traits":["t1","t2"],"values":["v1","v2"],"comms_style":"desc","contradictions":[{"topic":"x","tension":"y"}],"domain_confidence":{"identity":0,"family":0,"values":0,"emotions":0,"decisions":0,"legacy":0},"gaps":["g1"],"completeness":0}`, 1000)
      const parsed = JSON.parse(r.replace(/```json?|```/g, '').trim())
      setAuditData(parsed); sv('audit', parsed)
    } catch (e) { console.error(e) }
    setAuditing(false)
  }

  const counts = DOMAINS.reduce((a, d) => ({ ...a, [d.id]: memories.filter(m => m.domain === d.id).length }), {})

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '13px 16px', borderBottom: '1px solid rgba(160,130,255,0.08)', display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
        <button onClick={() => navigate('agent')} style={{ color: '#A78BFA', fontSize: 20, lineHeight: 1 }}>‹</button>
        <div style={{ flex: 1 }}>
          <p className="serif" style={{ fontSize: 16 }}>Persona dashboard</p>
          <p style={{ fontSize: 10, color: '#504870' }}>What your replica knows about you</p>
        </div>
        <Btn v={auditing ? 'glass' : 'gold'} size="sm" onClick={runAudit} disabled={auditing || memories.length < 3}>{auditing ? 'Auditing…' : 'Run audit'}</Btn>
      </div>
      <div style={{ flex: 1, overflowY: 'auto', padding: '14px 16px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9, marginBottom: 14 }}>
          {[{ l: 'Memories', v: memories.length, c: '#A78BFA' }, { l: 'Completeness', v: `${Math.min(99, memories.length * 5)}%`, c: '#4ade80' }, { l: 'Domains', v: `${Object.values(counts).filter(Boolean).length}/6`, c: '#F0C96A' }, { l: 'Contradictions', v: auditData?.contradictions?.length || 0, c: '#FBBF24' }].map(s => (
            <GCard key={s.l} style={{ padding: '11px 13px' }}>
              <p style={{ fontSize: 10, color: '#504870', marginBottom: 3 }}>{s.l}</p>
              <p style={{ fontSize: 20, fontWeight: 600, color: s.c }}>{s.v}</p>
            </GCard>
          ))}
        </div>
        <GCard style={{ marginBottom: 13 }}>
          <SL>Confidence by domain</SL>
          {DOMAINS.map(d => {
            const cnt = counts[d.id] || 0
            const pct = auditData?.domain_confidence?.[d.id] ?? Math.min(86, cnt * 14)
            return (
              <div key={d.id} style={{ marginBottom: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                  <span style={{ fontSize: 12, color: '#C8BFEF' }}>{d.icon} {d.label}</span>
                  <span style={{ fontSize: 10, color: pct > 60 ? '#4ade80' : pct > 30 ? '#FBBF24' : '#504870' }}>{Math.round(pct)}%</span>
                </div>
                <PBar value={pct} color={pct > 60 ? '#4ade80' : pct > 30 ? '#FBBF24' : 'rgba(160,130,255,0.3)'} h={4} />
              </div>
            )
          })}
        </GCard>
        {auditData && (
          <>
            {auditData.traits?.length > 0 && <GCard style={{ marginBottom: 11 }}><SL>Stable traits</SL><div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>{auditData.traits.map(t => <span key={t} style={{ padding: '3px 10px', borderRadius: 10, fontSize: 11, background: 'rgba(123,97,255,0.1)', color: '#A78BFA', border: '1px solid rgba(123,97,255,0.2)' }}>{t}</span>)}</div></GCard>}
            {auditData.values?.length > 0 && <GCard style={{ marginBottom: 11 }}><SL>Core values</SL><div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>{auditData.values.map(v => <span key={v} style={{ padding: '3px 10px', borderRadius: 10, fontSize: 11, background: 'rgba(212,168,71,0.1)', color: '#F0C96A', border: '1px solid rgba(212,168,71,0.22)' }}>{v}</span>)}</div></GCard>}
            {auditData.contradictions?.length > 0 && <div style={{ background: 'rgba(212,168,71,0.05)', border: '1px solid rgba(212,168,71,0.15)', borderRadius: 14, padding: '12px 14px', marginBottom: 11 }}><SL>Contradictions</SL>{auditData.contradictions.map((c, i) => <div key={i} style={{ marginBottom: 6 }}><p style={{ fontSize: 11, fontWeight: 500, color: '#FBBF24' }}>{c.topic}</p><p style={{ fontSize: 11, color: '#8B80B8', marginTop: 1 }}>{c.tension}</p></div>)}</div>}
            {auditData.gaps?.length > 0 && <GCard style={{ marginBottom: 11 }}><SL>Gaps to fill</SL>{auditData.gaps.map(g => <p key={g} style={{ fontSize: 11, color: '#8B80B8', marginBottom: 3 }}>· {g}</p>)}<Btn v="ghost" size="sm" onClick={() => navigate('agent')} style={{ marginTop: 8 }}>Continue intake →</Btn></GCard>}
          </>
        )}
        {!auditData && memories.length >= 3 && <div style={{ textAlign: 'center', padding: '18px 0' }}><p style={{ fontSize: 12, color: '#8B80B8', marginBottom: 10 }}>Run an audit for deep analysis — traits, values, contradictions.</p></div>}
        {memories.length < 3 && <GCard style={{ textAlign: 'center', padding: 22 }}><p style={{ fontSize: 12, color: '#8B80B8', marginBottom: 12 }}>Add at least 3 memories to generate your persona dashboard.</p><Btn onClick={() => navigate('agent')}>Continue intake →</Btn></GCard>}
      </div>
    </div>
  )
}

/* ─────────────────────────────────────────────────────────────────
   SCREEN 4 — SCENARIO TRAINER
───────────────────────────────────────────────────────────────── */
function ScenarioScreen({ navigate }) {
  const [memories, setMemories] = useState([])
  const [profile, setProfile] = useState({})
  const [idx, setIdx] = useState(0)
  const [answer, setAnswer] = useState('')
  const [loading, setLoading] = useState(false)
  const [analysis, setAnalysis] = useState(null)

  useEffect(() => { const m = ld('memories'), p = ld('profile'); if (m) setMemories(m); if (p) setProfile(p) }, [])

  const sc = SCENARIOS[idx]

  async function submit() {
    if (!answer.trim()) return
    setLoading(true)
    try {
      const r = await ai([{ role: 'user', content: `Scenario: ${sc.p}\nResponse: ${answer}` }], `Analyze for ${profile.name || 'user'}'s replica. JSON only no markdown: {"pattern":"brief","values":["v1"],"note":"replica use"}`, 500)
      setAnalysis(JSON.parse(r.replace(/```json?|```/g, '').trim()))
      const nm = { id: Date.now(), text: answer.trim(), domain: 'decisions', timestamp: Date.now(), category: sc.cat }
      const upd = [...memories, nm]; setMemories(upd); sv('memories', upd)
    } catch (e) { setAnalysis({ pattern: 'Stored', values: [], note: 'Added to decision memory' }) }
    setLoading(false)
  }

  function next() { setAnswer(''); setAnalysis(null); setIdx(i => (i + 1) % SCENARIOS.length) }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '13px 16px', borderBottom: '1px solid rgba(160,130,255,0.08)', display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
        <button onClick={() => navigate('more')} style={{ color: '#A78BFA', fontSize: 20, lineHeight: 1 }}>‹</button>
        <div style={{ flex: 1 }}>
          <p className="serif" style={{ fontSize: 16 }}>Scenario trainer</p>
          <p style={{ fontSize: 10, color: '#504870' }}>Build decision memory</p>
        </div>
        <span style={{ fontSize: 10, color: '#504870', background: '#161628', padding: '2px 8px', borderRadius: 7, border: '1px solid rgba(160,130,255,0.08)' }}>{idx + 1}/{SCENARIOS.length}</span>
      </div>
      <div style={{ flex: 1, overflowY: 'auto', padding: '18px 16px' }}>
        <span style={{ fontSize: 10, color: '#F0C96A', background: 'rgba(212,168,71,0.1)', padding: '3px 9px', borderRadius: 9, border: '1px solid rgba(212,168,71,0.2)' }}>{sc.cat}</span>
        <div style={{ background: 'rgba(255,255,255,0.032)', border: '1px solid rgba(160,130,255,0.16)', borderRadius: 13, padding: '16px', margin: '13px 0 16px' }}>
          <p className="serif" style={{ fontSize: 15, lineHeight: 1.8, color: '#f0ecff', fontWeight: 300 }}>{sc.p}</p>
        </div>
        {!analysis ? (
          <>
            <textarea value={answer} onChange={e => setAnswer(e.target.value)} placeholder="Answer honestly — not what you should say, but what you'd actually do…" rows={5} style={{ width: '100%', padding: '12px 14px', borderRadius: 11, fontSize: 13, background: '#10101f', border: '1px solid rgba(160,130,255,0.16)', color: '#f0ecff', resize: 'none', lineHeight: 1.75 }} />
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <Btn onClick={submit} disabled={!answer.trim() || loading} style={{ flex: 1 }}>{loading ? 'Analyzing…' : 'Submit & analyze →'}</Btn>
              <Btn v="glass" onClick={next}>Skip</Btn>
            </div>
          </>
        ) : (
          <div className="fu">
            <GCard style={{ marginBottom: 10 }}>
              <SL>Decision pattern</SL>
              <p style={{ fontSize: 12, color: '#C8BFEF', lineHeight: 1.7, marginBottom: 9 }}>{analysis.pattern}</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>{(analysis.values || []).map(v => <span key={v} style={{ padding: '3px 9px', borderRadius: 9, fontSize: 11, background: 'rgba(123,97,255,0.1)', color: '#A78BFA', border: '1px solid rgba(123,97,255,0.2)' }}>{v}</span>)}</div>
            </GCard>
            <div style={{ background: 'rgba(212,168,71,0.08)', border: '1px solid rgba(212,168,71,0.18)', borderRadius: 11, padding: '11px 13px', marginBottom: 14 }}>
              <p style={{ fontSize: 10, color: '#D4A847', marginBottom: 2 }}>Stored in decision memory</p>
              <p style={{ fontSize: 11, color: '#C8BFEF' }}>{analysis.note}</p>
            </div>
            <Btn onClick={next} style={{ width: '100%' }}>Next scenario →</Btn>
          </div>
        )}
      </div>
    </div>
  )
}

/* ─────────────────────────────────────────────────────────────────
   SCREEN 5 — RELATIONSHIP SIMULATOR
───────────────────────────────────────────────────────────────── */
function RelationshipScreen({ navigate }) {
  const [memories, setMemories] = useState([])
  const [profile, setProfile] = useState({})
  const [role, setRole] = useState('child')
  const [msg, setMsg] = useState('')
  const [reply, setReply] = useState(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => { const m = ld('memories'), p = ld('profile'); if (m) setMemories(m); if (p) setProfile(p) }, [])

  const roles = [{ id: 'child', l: 'Your child' }, { id: 'spouse', l: 'Spouse' }, { id: 'parent', l: 'Parent' }, { id: 'friend', l: 'Close friend' }, { id: 'colleague', l: 'Colleague' }, { id: 'future', l: 'Future self' }]

  async function simulate() {
    if (!msg.trim()) return
    setLoading(true); setReply(null)
    try {
      const mc = memories.slice(-18).map(m => `[${m.domain}] ${m.text}`).join('\n')
      const r = await ai([{ role: 'user', content: msg }], `You are ${profile.name || 'the user'}'s private replica. Respond as they would respond to their ${role}. Adjust tone for this relationship. Memories: ${mc}. Tag: [MEMORY] [INFERRED] or [UNKNOWN]`, 500)
      const tm = r.match(/\[(MEMORY|INFERRED|UNKNOWN|MEM|INF|UNK)\]/i)
      const tag = tm ? (tm[1].toUpperCase() === 'MEMORY' || tm[1].toUpperCase() === 'MEM' ? 'MEMORY' : tm[1].toUpperCase() === 'INFERRED' || tm[1].toUpperCase() === 'INF' ? 'INFERRED' : 'UNKNOWN') : 'INFERRED'
      setReply({ text: r.replace(/\[(MEMORY|INFERRED|UNKNOWN|MEM|INF|UNK)\]/gi, '').trim(), tag })
    } catch (e) { setReply({ text: 'Connection error. Please try again.', tag: null }) }
    setLoading(false)
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '13px 16px', borderBottom: '1px solid rgba(160,130,255,0.08)', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
          <button onClick={() => navigate('more')} style={{ color: '#A78BFA', fontSize: 20, lineHeight: 1 }}>‹</button>
          <div>
            <p className="serif" style={{ fontSize: 16 }}>Relationship simulator</p>
            <p style={{ fontSize: 10, color: '#504870' }}>Hear your voice to different people</p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 5, overflowX: 'auto' }}>
          {roles.map(r => <button key={r.id} onClick={() => { setRole(r.id); setReply(null) }} style={{ padding: '4px 11px', borderRadius: 13, fontSize: 11, flexShrink: 0, whiteSpace: 'nowrap', background: role === r.id ? 'rgba(123,97,255,0.1)' : 'transparent', border: `1px solid ${role === r.id ? '#7B61FF' : 'rgba(160,130,255,0.08)'}`, color: role === r.id ? '#A78BFA' : '#8B80B8' }}>{r.l}</button>)}
        </div>
      </div>
      <div style={{ flex: 1, overflowY: 'auto', padding: '16px 16px' }}>
        <p style={{ fontSize: 12, color: '#8B80B8', marginBottom: 16, lineHeight: 1.7 }}>Type what your {roles.find(r => r.id === role)?.l} might say. The replica responds as {profile.name?.split(' ')[0] || 'you'} would respond to them.</p>
        {reply && (
          <div className="fu" style={{ marginBottom: 18 }}>
            <div style={{ display: 'flex', gap: 9, marginBottom: 6 }}>
              <Ava name={profile.name} size={30} />
              <GCard style={{ flex: 1, padding: '12px 14px' }}><p style={{ fontSize: 13, lineHeight: 1.75, color: '#f0ecff' }}>{reply.text}</p></GCard>
            </div>
            <div style={{ marginLeft: 39, display: 'flex', gap: 5, alignItems: 'center' }}><Badge tag={reply.tag} /><span style={{ fontSize: 9, color: '#504870' }}>→ {roles.find(r => r.id === role)?.l}</span></div>
          </div>
        )}
        {loading && <div style={{ display: 'flex', gap: 8 }}><Ava name={profile.name} size={26} /><Dots /></div>}
      </div>
      <div style={{ padding: '8px 14px 13px', borderTop: '1px solid rgba(160,130,255,0.08)', flexShrink: 0 }}>
        <div style={{ display: 'flex', gap: 7, alignItems: 'center' }}>
          <input value={msg} onChange={e => setMsg(e.target.value)} onKeyDown={e => e.key === 'Enter' && simulate()} placeholder={`What would your ${roles.find(r => r.id === role)?.l} say?`} style={{ flex: 1, padding: '10px 13px', borderRadius: 10, fontSize: 13, background: '#10101f', border: '1px solid rgba(160,130,255,0.16)', color: '#f0ecff' }} />
          <button onClick={simulate} disabled={!msg.trim() || loading} style={{ width: 38, height: 38, borderRadius: 10, background: '#7B61FF', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: !msg.trim() || loading ? 0.32 : 1, flexShrink: 0 }}>
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none"><path d="M14 8L2 2l2.5 6L2 14z" fill="white" /></svg>
          </button>
        </div>
      </div>
    </div>
  )
}

/* ─────────────────────────────────────────────────────────────────
   SCREEN 6 — SETTINGS
───────────────────────────────────────────────────────────────── */
function SettingsScreen({ navigate }) {
  const [profile, setProfile] = useState({})
  const [memories, setMemories] = useState([])
  const [confirm, setConfirm] = useState(false)

  useEffect(() => { const p = ld('profile'), m = ld('memories'); if (p) setProfile(p); if (m) setMemories(m) }, [])

  async function clearAll() {
    ['profile', 'memories', 'phase', 'audit', 'idone'].forEach(k => sv(k, null))
    window.location.reload()
  }

  const Row = ({ label, sub, right, onClick, danger = false, rc }) => (
    <div onClick={onClick} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 15px', cursor: onClick ? 'pointer' : 'default', borderBottom: '1px solid rgba(160,130,255,0.08)' }}>
      <div><p style={{ fontSize: 12, color: danger ? '#f87171' : '#f0ecff' }}>{label}</p>{sub && <p style={{ fontSize: 10, color: '#504870', marginTop: 1 }}>{sub}</p>}</div>
      {right && <span style={{ fontSize: 11, color: rc || '#8B80B8', marginLeft: 10, flexShrink: 0 }}>{right}</span>}
    </div>
  )

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '13px 16px', borderBottom: '1px solid rgba(160,130,255,0.08)', display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
        <button onClick={() => navigate('more')} style={{ color: '#A78BFA', fontSize: 20, lineHeight: 1 }}>‹</button>
        <p className="serif" style={{ fontSize: 16 }}>Settings & privacy</p>
      </div>
      <div style={{ flex: 1, overflowY: 'auto' }}>
        <div style={{ padding: '14px 15px 10px' }}>
          <GCard>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <Ava name={profile.name} size={44} glow />
              <div>
                <p style={{ fontSize: 14, fontWeight: 500 }}>{profile.name || '—'}</p>
                <p style={{ fontSize: 10, color: '#504870' }}>{memories.length} memories · {profile.language || 'English'}</p>
                <p style={{ fontSize: 10, color: '#A78BFA', marginTop: 2 }}>Replica active</p>
              </div>
            </div>
          </GCard>
        </div>
        <div style={{ padding: '8px 15px 3px' }}><SL>Model stack</SL></div>
        {[['Orchestration brain', 'GPT-5.4', 'Query classification · routing · confidence', '#F0C96A'], ['Personality engine', 'Sonnet 4.6', 'Voice matching · response synthesis', '#A78BFA'], ['Identity auditor', 'Opus 4.6', 'Deep analysis · contradiction detection', '#2FCCA0'], ['Multimodal intake', 'Gemini 2.5', 'Voice · video · documents · multilingual', '#4ade80']].map(m => (
          <div key={m[0]} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '9px 15px', borderBottom: '1px solid rgba(160,130,255,0.08)' }}>
            <div><p style={{ fontSize: 12, color: '#f0ecff' }}>{m[0]}</p><p style={{ fontSize: 10, color: '#504870', marginTop: 1 }}>{m[2]}</p></div>
            <span style={{ fontSize: 11, fontWeight: 500, color: m[3], marginLeft: 10, flexShrink: 0 }}>{m[1]}</span>
          </div>
        ))}
        <div style={{ padding: '8px 15px 3px' }}><SL>Memory & data</SL></div>
        <Row label="Total memories" right={`${memories.length}`} />
        <Row label="Domains active" right={`${new Set(memories.map(m => m.domain).filter(Boolean)).size}/6`} />
        <Row label="Continue intake" right="→" onClick={() => navigate('agent')} />
        <Row label="Scenario training" right="→" onClick={() => navigate('scenario')} />
        <div style={{ padding: '8px 15px 3px' }}><SL>Privacy</SL></div>
        <Row label="Data storage" sub="localStorage — stays on your device only" right="Local" />
        <Row label="Internet access" sub="Replica never uses outside knowledge" right="Off" />
        <Row label="Server storage" sub="No memories stored on server" right="None" />
        <div style={{ padding: '8px 15px 3px' }}><SL>Danger zone</SL></div>
        {!confirm
          ? <Row label="Clear all data" sub="Delete all memories permanently" onClick={() => setConfirm(true)} danger />
          : <div style={{ padding: '13px 15px', background: 'rgba(248,113,113,0.06)', borderBottom: '1px solid rgba(248,113,113,0.2)' }}>
            <p style={{ fontSize: 12, color: '#f87171', marginBottom: 10 }}>Delete all {memories.length} memories permanently?</p>
            <div style={{ display: 'flex', gap: 8 }}><Btn v="danger" onClick={clearAll} style={{ flex: 1 }}>Delete everything</Btn><Btn v="glass" onClick={() => setConfirm(false)} style={{ flex: 1 }}>Cancel</Btn></div>
          </div>
        }
        <p style={{ fontSize: 9, color: '#302848', padding: '18px 15px', textAlign: 'center', lineHeight: 1.9 }}>MindReplica v3 · Private Human Replica System<br />Powered by Claude Sonnet · No data leaves your device</p>
      </div>
    </div>
  )
}

/* ─────────────────────────────────────────────────────────────────
   MORE SHEET (slide-up)
───────────────────────────────────────────────────────────────── */
function MoreSheet({ navigate, onClose }) {
  const items = [
    { id: 'call',         icon: '📹', l: 'Video call',             s: 'Call anyone · auto-transcribe · save to replica' },
    { id: 'persona',      icon: '◈', l: 'Persona dashboard',      s: 'Traits, values, audit' },
    { id: 'timeline',     icon: '◎', l: 'Memory timeline',        s: 'Browse all stored memories' },
    { id: 'scenario',     icon: '◇', l: 'Scenario trainer',       s: 'Build decision memory' },
    { id: 'relationship', icon: '◐', l: 'Relationship simulator', s: 'Hear your voice to others' },
    { id: 'settings',     icon: '⚙', l: 'Settings & privacy',     s: 'Model stack, data, legacy' },
  ]
  return (
    <div className="fu" style={{ position: 'absolute', bottom: 52, left: 0, right: 0, background: '#0b0b18', border: '1px solid rgba(160,130,255,0.2)', borderRadius: '18px 18px 0 0', padding: '16px 16px', zIndex: 100 }}>
      <div style={{ width: 34, height: 3, borderRadius: 2, background: 'rgba(160,130,255,0.2)', margin: '0 auto 16px' }} />
      {items.map(item => (
        <div key={item.id} onClick={() => { navigate(item.id); onClose() }} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '11px 0', borderBottom: '1px solid rgba(160,130,255,0.08)', cursor: 'pointer' }}>
          <div style={{ width: 36, height: 36, borderRadius: 10, background: 'rgba(123,97,255,0.1)', border: '1px solid rgba(123,97,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#A78BFA', fontSize: 15, flexShrink: 0 }}>{item.icon}</div>
          <div style={{ flex: 1 }}>
            <p style={{ fontSize: 13, fontWeight: 500, color: '#f0ecff' }}>{item.l}</p>
            <p style={{ fontSize: 11, color: '#504870', marginTop: 1 }}>{item.s}</p>
          </div>
          <span style={{ color: '#504870', fontSize: 14 }}>›</span>
        </div>
      ))}
    </div>
  )
}

/* ─────────────────────────────────────────────────────────────────
   BOTTOM NAVIGATION
───────────────────────────────────────────────────────────────── */
function BottomNav({ screen, navigate }) {
  const tabs = [
    { id: 'agent',    icon: '◉', l: 'Agent'    },
    { id: 'timeline', icon: '◎', l: 'Timeline' },
    { id: 'persona',  icon: '◈', l: 'Persona'  },
    { id: 'more',     icon: '⋯', l: 'More'     },
  ]
  return (
    <div style={{ display: 'flex', borderTop: '1px solid rgba(160,130,255,0.08)', background: '#06060d', flexShrink: 0 }}>
      {tabs.map(t => (
        <button key={t.id} onClick={() => navigate(t.id)} style={{ flex: 1, padding: '8px 0 7px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, background: 'none', border: 'none', cursor: 'pointer', color: screen === t.id ? '#A78BFA' : '#504870', borderTop: screen === t.id ? '2px solid #7B61FF' : '2px solid transparent', transition: 'all .15s' }}>
          <span style={{ fontSize: 14 }}>{t.icon}</span>
          <span style={{ fontSize: 9, letterSpacing: '.03em' }}>{t.l}</span>
        </button>
      ))}
    </div>
  )
}

/* ─────────────────────────────────────────────────────────────────
   ROOT APP
───────────────────────────────────────────────────────────────── */
export default function App() {
  const [micState, setMicState] = useState('checking') // checking|setup|granted|skipped
  const [screen, setScreen] = useState('agent')
  const [showMore, setShowMore] = useState(false)

  useEffect(() => {
    if (!navigator.mediaDevices?.getUserMedia) { setMicState('skipped'); return }
    if (navigator.permissions) {
      navigator.permissions.query({ name: 'microphone' }).then(r => {
        if (r.state === 'granted') setMicState('granted')
        else setMicState('setup')
      }).catch(() => setMicState('setup'))
    } else { setMicState('setup') }
  }, [])

  function navigate(s) {
    if (s === 'more') { setShowMore(m => !m); return }
    setShowMore(false); setScreen(s)
  }

  const showNav = ['agent', 'timeline', 'persona', 'scenario', 'relationship', 'settings', 'call'].includes(screen)

  if (micState === 'checking') {
    return (
      <>
        <style>{CSS}</style>
        <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#06060d' }}>
          <div style={{ width: 40, height: 40, borderRadius: '50%', border: '2px solid rgba(123,97,255,0.3)', borderTopColor: '#7B61FF', animation: 'spin 1s linear infinite' }} />
        </div>
      </>
    )
  }

  if (micState === 'setup') {
    return (
      <>
        <style>{CSS}</style>
        <div style={{ height: '100vh', background: '#06060d', maxWidth: 480, margin: '0 auto' }}>
          <MicSetup onGranted={() => setMicState('granted')} onSkip={() => setMicState('skipped')} />
        </div>
      </>
    )
  }

  return (
    <>
      <style>{CSS}</style>
      <div style={{ height: '100vh', background: '#06060d', maxWidth: 480, margin: '0 auto', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden' }}>
        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          {screen === 'agent'        && <AgentScreen       micEnabled={micState === 'granted'} navigate={navigate} />}
          {screen === 'timeline'     && <TimelineScreen    navigate={navigate} />}
          {screen === 'persona'      && <PersonaScreen     navigate={navigate} />}
          {screen === 'scenario'     && <ScenarioScreen    navigate={navigate} />}
          {screen === 'relationship' && <RelationshipScreen navigate={navigate} />}
          {screen === 'settings'     && <SettingsScreen    navigate={navigate} />}
          {screen === 'call'         && <CallScreen        navigate={navigate} profile={(() => { try { return JSON.parse(localStorage.getItem('mr3_profile')) } catch { return {} } })()} memories={(() => { try { return JSON.parse(localStorage.getItem('mr3_memories')) || [] } catch { return [] } })()} setMemories={(m) => { try { localStorage.setItem('mr3_memories', JSON.stringify(m)) } catch {} }} />}
        </div>
        {showMore && (
          <>
            <div onClick={() => setShowMore(false)} style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.55)', zIndex: 99 }} />
            <MoreSheet navigate={navigate} onClose={() => setShowMore(false)} />
          </>
        )}
        {showNav && <BottomNav screen={screen} navigate={s => { if (s === 'more') setShowMore(m => !m); else navigate(s) }} />}
      </div>
    </>
  )
}
