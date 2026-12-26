# AGENTS.md: klec-midvalley-infographic

Instructions for AI coding tools (Cursor, Grok, Claude Code, Codex and others). The human guide is [README.md](README.md); the map has its own rules in [map-assets/AGENTS.md](map-assets/AGENTS.md) and [map-assets/CONTRIBUTING.md](map-assets/CONTRIBUTING.md).

## What this repo is

A 3D scrollytelling website about the Mid Valley – Abdullah Hukum transit hub. The map (data, pipeline and Three.js model) is the `map-assets/` git submodule, imported as `@map-assets`. This repo owns the page: chapters, panels, i18n, camera, theme and the checks in `scripts/`.

**Map changes go to map-assets, not here.** Change it in the map-assets repo, release a tag, then move the submodule pointer here (README, "Changing the map from here" and "Updating the map"). `npm run doctor` checks the pointer rules; in CI they fail the build.

Both repos are public. Pushing needs write access to each; without it, pull requests come from a fork.

Don't commit, push, open pull requests or change global git settings without asking.

## Setup

When asked to set someone up (README, "Quick start with an AI agent"): `npm ci`, then `npm run doctor` and fix every ✗ with the command it prints until it says "setup OK". Then `npm run build`, start `npm run dev` and give them http://127.0.0.1:5173/. Tell them in a few lines that this repo is the website and `map-assets/` is the shared map, and ask what they want to work on.

## Content rules

- All UI text goes through `src/i18n/` (en, zh, ms); numbers shown in the UI come from `@map-assets` data or a cited source and are formatted with `fmt` (`src/format.ts`). Adding a string: [docs/design-notes.md](docs/design-notes.md), "Adding or changing a UI string".

## Before you finish a change

```bash
npm run doctor && npm run docs:check && npm run build
npm run check:all    # builds, serves dist/ on port 4193 and runs every browser check; fails if any check fails
```
