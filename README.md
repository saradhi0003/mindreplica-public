# MindReplica

A voice-first prototype that stores the memories you add in the browser, then talks back by voice or text using Claude through a serverless function that holds the model key.

[![CI](https://github.com/saradhi0003/mindreplica-public/actions/workflows/ci.yml/badge.svg)](https://github.com/saradhi0003/mindreplica-public/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Live demo](https://img.shields.io/badge/demo-live-brightgreen.svg)](https://mindreplica.vercel.app)

**Live demo:** [https://mindreplica.vercel.app](https://mindreplica.vercel.app)

[![One-page overview](docs/one-pager.png)](docs/one-pager.png)

<!-- walkthrough: pending real-app recording -->

This repository is a public snapshot of a personal prototype, published without its development history.

## The idea / problem

People forget the stories, values, and decisions that make them themselves. MindReplica is a small experiment in capturing those memories in one place and letting a replica answer from them.

You add memories by speaking or typing. The app keeps them in the browser, builds a simple persona view, and lets you talk with the replica, try scenarios, and review a timeline of what it stored.

## Architecture

```mermaid
flowchart LR
  User[User]
  UI[Browser UI<br/>React + Vite]
  Speech[Web Speech API<br/>speech recognition and synthesis]
  Store[(Browser localStorage<br/>profile, memories, phase)]
  API["/api/chat<br/>Vercel serverless function"]
  Claude[Claude<br/>Anthropic Messages API]

  User -->|speak or type| UI
  UI --> Speech
  Speech -->|transcript / spoken reply| UI
  UI -->|read and write| Store
  UI -->|POST messages + system prompt| API
  API -->|API key stays on the server| Claude
  Claude -->|model response| API
  API --> UI
```

The React UI runs entirely in the browser. Voice input uses `SpeechRecognition` / `webkitSpeechRecognition`; spoken replies use `speechSynthesis`. Chat, persona audit, scenario analysis, relationship replies, and video-call memory extraction all `POST` to `/api/chat`. That function reads `ANTHROPIC_API_KEY` from the environment and calls `https://api.anthropic.com/v1/messages`. The default model in both the client and the function is `claude-sonnet-4-20250514`.

Memories are stored under `localStorage` keys prefixed with `mr3_`. They are not written to a database. Conversation text and memory excerpts are still sent to `/api/chat` when a model call is needed.

The optional video-call screen loads PeerJS from a CDN and uses WebRTC for peer-to-peer audio and video. After a call, the local transcript is sent to `/api/chat` so the model can extract memories.

## Features

- Voice or text conversation, with a typing fallback when the microphone is skipped or unavailable
- Guided intake across six domains: identity, family, values, emotions, decisions, and legacy
- Memory timeline with domain filters
- Persona dashboard with memory counts, domain coverage, and an optional model-generated audit (traits, values, contradictions, gaps)
- Scenario trainer with six built-in prompts; submitted answers are stored as decision memories
- Relationship simulator that asks the replica to answer as the user would to a child, spouse, parent, friend, colleague, or future self
- Browser-local persistence, plus a settings screen that can clear stored profile, memories, phase, and audit data
- Peer-to-peer video call with local speech transcription and post-call memory extraction
- Server-side model key: the browser never receives `ANTHROPIC_API_KEY`

The settings screen also lists a multi-model “stack” (other vendors and model names). The current code path does not call those models. Every model request goes through `/api/chat` to Claude.

## Quickstart

```bash
npm install
cp .env.example .env.local   # add your own key
npm run dev
```

`npm run dev` starts the Vite UI. The `/api/chat` function reads `ANTHROPIC_API_KEY` from the environment. Vite does not serve that Vercel function, so local chat calls fail unless you run a Vercel-compatible dev server. Without a key the chat calls fail, but the UI still loads.

On the hosted demo, set `ANTHROPIC_API_KEY` in the Vercel project environment. The production function is what the live site uses.

Other useful commands:

```bash
npm test
npm run lint
npm run build
npm run preview
```

## Tech stack

- React 18 and Vite
- Browser Web Speech API (`SpeechRecognition` and `speechSynthesis`)
- Browser `localStorage`
- Vercel serverless function at `/api/chat`
- Claude via the Anthropic Messages API
- PeerJS and WebRTC for the optional video-call screen

## Testing

```bash
npm test
```

The Node test runner covers:

- `/api/chat` rejecting non-POST requests
- missing `ANTHROPIC_API_KEY`
- forwarding a successful Anthropic response, including the default model
- forwarding Anthropic error status and message
- handling a thrown network error
- the `index.html` app shell
- `.env.example` containing an empty `ANTHROPIC_API_KEY` placeholder

GitHub Actions runs `npm run lint`, `npm test`, and `npm run build` on push and pull request.

## Security & privacy note

Use sample or synthetic memories only. Do not enter real personal, medical, financial, or employer data.

What the code actually does:

- Profile, memories, conversation phase, and audit results are stored in the browser’s `localStorage`
- Model calls send the current messages and a system prompt to `/api/chat`, then to Anthropic. Intake, chat, audit, scenario, relationship, and call-extraction prompts include memory text when memories exist
- The Anthropic API key is read only by the serverless function
- Video and audio for calls are peer-to-peer; the transcript used for memory extraction is sent to `/api/chat`
- There is no user account system and no server-side memory store

The in-app settings copy says memories never leave the device and that the replica never uses outside knowledge. That UI text is stronger than the implementation: stored memories stay in `localStorage`, and model requests leave the browser.

## Roadmap

- Serve `/api/chat` during local `npm run dev`
- Align settings-screen model labels and privacy copy with the code path
- Record a real walkthrough of the running app
- Refresh the one-pager image so “hosted demo” matches the live deployment

## One-pager

- Markdown: [docs/ONE-PAGER.md](docs/ONE-PAGER.md)
- Image: [docs/one-pager.png](docs/one-pager.png)
- HTML: [docs/one-pager.html](docs/one-pager.html)

## License

MIT. See [LICENSE](LICENSE).
