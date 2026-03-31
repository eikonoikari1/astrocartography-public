# Agent Notes

Install dependencies with:

```bash
npm install
```

Use [`profiles/sample-profile.json`](./profiles/sample-profile.json) as the template for the next user's stored data. Duplicate it to `profiles/*.local.json` and keep local copies out of git.

Preferred validation flow:

```bash
npm test
```

Network-backed ephemeris validation is optional:

```bash
npm run test:network
```

Preferred CLI usage for automated agents:

```bash
node astro.mjs chart '{"profilePath":"profiles/my-profile.local.json"}'
node astro.mjs score-cities '{"profilePath":"profiles/my-profile.local.json","category":"Vocation & Career"}'
node astro.mjs solar-return '{"profilePath":"profiles/my-profile.local.json","year":2026}'
```

If a command needs explicit values, pass them in JSON. Do not rely on hidden defaults for user birth data.
