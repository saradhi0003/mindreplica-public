# Security policy

## Supported versions

This repository is a public snapshot of a personal prototype. Security fixes, if any, land on the default branch.

## Reporting a vulnerability

Please report suspected vulnerabilities through [GitHub Security Advisories](https://github.com/saradhi0003/mindreplica-public/security/advisories/new) for this repository.

Do not open a public issue for a vulnerability that could expose an API key, user memories, or a live deployment.

## Scope notes

- `ANTHROPIC_API_KEY` must stay in the server environment. It does not belong in client code, commits, or screenshots.
- The prototype stores memories in browser `localStorage` and sends conversation text to `/api/chat` when a model call is needed.
- Use sample or synthetic data only when testing.
