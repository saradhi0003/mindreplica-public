# MindReplica: a private voice companion

A voice-first app that learns from the memories you add and talks back, with memories kept on your own device.

Built by Raghu Ramaraju · [github.com/saradhi0003](https://github.com/saradhi0003)

Personal prototype

## What it is

A prototype voice agent. You add memories, it builds a persona from them, and you can talk to it by voice or text, try scenarios, and see a timeline of what it knows.

## The idea

Keep a private record of the memories that describe a person, then let a replica answer from that record by voice or text.

## How it works

1. **Add memories.** Type or speak things about yourself.
2. **Build persona.** The app summarizes traits and values.
3. **Talk.** Chat by voice or text.
4. **Review.** See the timeline and persona dashboard.

## Key features

- **Voice first.** Speak and hear replies in the browser.
- **On-device memories.** Memories stay in the browser.
- **Persona dashboard.** Traits, values and contradictions.
- **Scenarios.** Try how it answers different situations.
- **Key stays on the server.** The model key is held by a serverless function.
- **Typing fallback.** Works without a microphone.

## Tech stack

- React + Vite
- Web Speech API
- Vercel serverless
- Claude

## Demo

Live demo: [https://mindreplica.vercel.app](https://mindreplica.vercel.app)

## Live vs next

**Live today**

- Prototype web app
- Hosted demo at [https://mindreplica.vercel.app](https://mindreplica.vercel.app)

**Next**

- Local `/api/chat` during `npm run dev`
- Settings and privacy copy that match the code path
- A recorded walkthrough of the running app

The existing [one-pager image](one-pager.png) and [HTML one-pager](one-pager.html) still list “Hosted demo” under Next. This markdown page records the verified live URL.

## License

MIT
