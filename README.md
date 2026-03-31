# Astrocartography CLI

Small JavaScript CLI for chart casting, astrocartography lines, location scoring, transits, progressions, solar returns, horary, house cusps, and zodiacal releasing.

This public repo ships with a neutral sample profile only. There is no embedded personal user data.

## Install

```bash
npm install
```

## Quick Start

Copy the sample profile and replace it with the next user's data:

```bash
cp profiles/sample-profile.json profiles/my-profile.local.json
```

Run the CLI with inline JSON:

```bash
node astro.mjs chart '{"datetime":"1990-06-15T12:30:00Z"}'
```

Run the CLI with a stored profile:

```bash
node astro.mjs lines '{"profilePath":"profiles/my-profile.local.json"}'
node astro.mjs score-cities '{"profilePath":"profiles/my-profile.local.json","category":"Love & Romance"}'
node astro.mjs natal-strength '{"profilePath":"profiles/my-profile.local.json"}'
```

## Stored Profile Shape

The repo expects a JSON object shaped like [`profiles/sample-profile.json`](./profiles/sample-profile.json). `birth` is the only required section for charting commands. `natal` is also required for scoring commands.

## Commands

```text
chart
lines
score
score-cities
natal-strength
transits
horary
progressions
solar-return
zodiacal-releasing
houses
```

## Test

```bash
npm test
npm run test:network
```

## Agent Setup

For agent-oriented setup and repo conventions, see [`AGENTS.md`](./AGENTS.md).
