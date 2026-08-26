<p align="center">
  <img src="public/brand/wearirl-mark.png" width="96" alt="WearIRL logo" />
</p>

<h1 align="center">WearIRL</h1>

<p align="center">
  <strong>The internet to try on.</strong><br />
  A privacy-first motion mirror for turning fashion discovery into a real, shoppable look.
</p>

<p align="center">
  <a href="#what-it-does">Product</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#run-it">Run locally</a> ·
  <a href="#deploy">Deploy</a> ·
  <a href="#environment">Environment</a>
</p>

---

## What it does

WearIRL keeps a person in one continuous camera session while they explore products from the web, add items to look stacks, use typed, multilingual voice, or gesture controls, and save/share a look when it feels right.

The public alpha includes:

- A responsive editorial landing page and consent-led motion mirror.
- Four launch categories: eyewear, headwear, jackets/tops, and nails.
- Stacked look state: cycle, swap, remove, and focus an item without restarting the camera.
- Product imports designed for Google, Pinterest, Zara, Nike, Lifestyle, and explicit user-selected product images.
- Multilingual command contracts for English, Hindi, and Kannada; Sarvam handles voice when configured.
- A validated Claude agent for product understanding, commands, and intent signals—never executable browser code.
- An internal, invite-only intent engine with brand resolution, deduplication, scoring, and a qualified leaderboard.
- Capture, public look URLs, source attribution, merchant redirects, and Open Graph support.

> **Natural motion is a dedicated video-generation problem.** Claude handles understanding and safe commands; a real-time virtual try-on provider is used only for the continuous transformed video stream. Camera use is explicit and the permanent provider key is server-only.

## Architecture

```text
product page / search / voice / gesture
                 │
                 ▼
        validated AgentAction
                 │
                 ▼
  LookState reducer + interaction bus ───────► privacy-safe intent event ─► Neon Postgres
                 │
                 ▼
  local camera + MediaPipe landmarks + WebGL2 compositor
                 │
                 ├── private mode: frames remain on-device
                 └── natural mode: explicit WebRTC stream to the try-on provider
```

| Concern | Implementation |
| --- | --- |
| App | Next.js 16 App Router, React 19, TypeScript |
| State | Zustand store + pure exhaustive look reducer |
| Motion/CV | MediaPipe Tasks Vision, Web Workers, WebGL2, `requestVideoFrameCallback` |
| AI understanding | Claude via a provider adapter and Zod-validated contracts |
| Voice | Sarvam (English, Hindi, Kannada) |
| Data | Prisma + Neon Postgres |
| Files | Vercel Blob adapter |
| Rate limits / one-time tokens | Upstash Redis adapter |
| Deploy | Vercel |

## Privacy model

- The camera and microphone start only after explicit consent.
- Private-camera mode keeps frames on the device.
- Natural-motion mode clearly names the external real-time provider before the stream starts.
- WearIRL does not persist webcam video, audio recordings, or raw typed/spoken transcripts.
- Product images are sent for analysis only after a user explicitly selects/imports them.
- Analytics persist normalized intent—not raw commands—and store only an HMAC-derived anonymous session hash.

## Run it

Requirements: Node **22.13+**, npm, and optionally Docker for local Postgres.

```bash
git clone https://github.com/shivanshgupta365/wearirl.git
cd wearirl
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`.

| Route | Purpose |
| --- | --- |
| `/` | WearIRL landing and product story |
| `/mirror` | Consent-led motion mirror |
| `/import` | Explicit pasted-URL/product import path |
| `/look/[id]` | Public shared look |
| `/admin` | Allowlisted internal intent analytics |
| `/debug` | CV/frame stats; production-gated |
| `/api/health` | Dependency and asset health checks |

### Quality gate

```bash
npm run check
```

This runs the unit/API suite, Prisma generation, Next type generation, TypeScript, ESLint, the production build, and Chrome extension build.

## Environment

Copy [`.env.example`](.env.example) to `.env.local`. Never commit `.env.local` or prefix a secret with `NEXT_PUBLIC_`.

| Variable group | Required for | Notes |
| --- | --- | --- |
| `DATABASE_URL`, `DIRECT_URL` | persistence, public looks, analytics | Neon pooled runtime URL + direct migration URL |
| `SESSION_HMAC_SECRET`, `NEXTAUTH_SECRET`, `NEXT_PUBLIC_APP_ORIGIN` | secure production session/origin validation | Generate 32+ random characters for each secret |
| `ANTHROPIC_API_KEY` | Claude product analysis and commands | Server-only |
| `SARVAM_API_KEY` | Push-to-talk / spoken confirmations | Server-only |
| `DECART_API_KEY` | Natural moving virtual try-on stream | Server-only; not required for private mirror mode |
| `FAL_KEY` | Matting selected product images | Optional; transparent curated assets work without it |
| `BLOB_READ_WRITE_TOKEN` | captures + saved shared images | Vercel Blob |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | production rate limiting/import tokens | Required to enable those distributed flows in production |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ADMIN_EMAIL_ALLOWLIST` | invite-only admin | Optional until admin sign-in is enabled |

## Database

Create a free Neon Postgres project, add its pooled connection string as `DATABASE_URL` and direct connection string as `DIRECT_URL`, then run:

```bash
npx prisma migrate deploy
```

The Prisma schema covers assets, normalized product analysis, looks, brands and aliases, intent events, deduplicated aggregates, merchants, and capture metadata.

## Deploy

1. Import this GitHub repository into Vercel.
2. Set the variables from [`.env.example`](.env.example) in **Production**.
3. Set `NEXT_PUBLIC_APP_ORIGIN` to the final HTTPS Vercel URL.
4. Add the Neon URLs and run `npx prisma migrate deploy` against production.
5. Redeploy after adding the canonical origin.

The app deliberately degrades honestly when optional providers are absent: the landing, private camera, catalog, and product controls remain usable; unavailable AI/voice/natural-motion paths display a clear state instead of a fake result.

## Chrome extension

The Manifest V3 side panel lives in [`extension/`](extension). Build it with:

```bash
npm run build:extension
```

Load `extension/dist` as an unpacked extension in Chrome for local testing. It uses explicit, user-invoked page access (`activeTab`) and sends only a confirmed product draft to WearIRL.

## Project structure

```text
app/                  pages and Route Handlers
components/mirror/    camera consent, stage, controls, debug overlay
lib/ai/               provider adapters, analysis contracts, budget guardrails
lib/look/             stacked look model, reducer, store, interaction bus
lib/mirror/           persistent camera + vision/render lifecycle
lib/render/           WebGL2 compositor
lib/vision/           MediaPipe task scheduler and worker bridge
lib/intent/           resolution, scoring, deduplication, aggregates
prisma/               data schema and migrations
extension/            Manifest V3 Chrome side panel
tests/                unit and API integration coverage
```

## Roadmap boundaries

This alpha intentionally does not include checkout, exact sizing, autonomous purchasing, or persistent raw media storage. It proves a more focused loop: **discover → bring it in → move in it → decide → shop**.

## License

[MIT](LICENSE) © 2026 WearIRL contributors.
