# MindReplica

[![One-page overview](docs/one-pager.png)](docs/one-pager.png)

A prototype voice-first companion app. You add memories, it builds a persona from them, and you can talk to it by voice or text, try scenarios and review a timeline of what it knows. Memories stay in the browser; the model key is held by a serverless function.

This is a public snapshot of a personal prototype, published without its development history.

## Run locally

```bash
npm install
cp .env.example .env.local   # add your own key
npm run dev
```

The `/api/chat` function reads `ANTHROPIC_API_KEY` from the environment. Without a key the chat calls will fail, but the UI still loads.

## Stack

React + Vite, the browser Web Speech API, a Vercel serverless function, and Claude.

## License

MIT
