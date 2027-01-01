# Contributing

Thanks for looking at MindReplica. This is a public snapshot of a personal prototype.

## Development

```bash
npm install
cp .env.example .env.local
npm run dev
```

`npm run dev` starts the Vite UI. Model calls go to `/api/chat`, which needs `ANTHROPIC_API_KEY` in a Vercel-compatible environment.

Before opening a pull request:

```bash
npm run lint
npm test
npm run build
```

## Pull requests

- Keep changes accurate to what the code does.
- Do not commit API keys, `.env` files, or real personal data.
- Use sample or synthetic memories in screenshots, tests, and demo notes.
- Describe the user-visible change and how you verified it.

## Issues

Use the bug report or feature request templates. Include the browser, whether you used voice or text, and the steps to reproduce.
