# OpenNiche: Build Plan

> The name is OpenNiche (decided 28 December 2026).

A free, open source desktop app for YouTube **niche research** and **topic research**. Users bring their own YouTube API key and their own AI provider (Groq, Gemini, DeepSeek, OpenRouter, Claude, OpenAI, Ollama or any OpenAI-compatible service). Everything is stored on their own computer.

**Plan date:** 28 December 2026 (revision 2)

**How it is shared:** source code on GitHub plus a ready-made Windows installer. Users of macOS and Linux build it themselves. Each user adds their own keys and runs the app for personal use. There is no server and no shared key.

### Decisions made

| Question | Decision |
|---|---|
| When to start coding | Now. The questions to YouTube go out in parallel |
| Scores and estimates | Included as **Analytics**: off by default, turned on by the user after a clear notice (section 4) |
| Languages in v0.1 | English only, but every text is in translation files and layouts work right-to-left. Urdu comes later |
| Way of working | Phases 5–13 were built in one go, and the owner tests everything at the end (28 December 2026). Local commits; push only when the owner asks |
| First system to polish | Windows. macOS and Linux are built and tested in CI |

## Contents

1. [How to use this plan with Claude Code](#1-how-to-use-this-plan-with-claude-code)
2. [Product rules](#2-product-rules)
3. [Projects we study first](#3-projects-we-study-first)
4. [YouTube policy rules](#4-youtube-policy-rules)
5. [Tech stack and architecture](#5-tech-stack-and-architecture)
6. [Database](#6-database)
7. [Feature map](#7-feature-map)
8. [Phases](#8-phases)
9. [Releases](#9-releases)
10. [Risks](#10-risks)
11. [Decisions still open](#11-decisions-still-open)

---

## 1. How to use this plan with Claude Code

1. Create an empty folder, run `git init`, and put this file in it as `plan.md`.
2. Open Claude Code in that folder and paste the start prompt.
3. Do **one phase at a time**, with one commit per subphase. Test the phase yourself before the next one.
4. Start a fresh session for each phase. The checkboxes here are the memory between sessions.

**Prompt for each phase**

```text
Read CLAUDE.md and plan.md. Do Phase X. For each subphase: read its "Study"
files in reference/, note in docs/study/phase-X.md what we keep, change and
drop, build it with tests, run all checks, tick the boxes and commit locally.
Stop at the end of the phase and tell me how to test it.
```

**A subphase is done when**

- its "Done when" line is true
- type check, lint and tests pass
- loading, empty and error states exist for any new screen
- no key appears in logs, the database, error messages or git
- the boxes are ticked and the work is committed

---

## 2. Product rules

1. **Free forever.** No accounts, plans, paywalls or tracking, and no ads from others. The only promotion is one page, More tools, with the owner's own apps (decided 28 December 2026). It loads nothing, and no other screen promotes them.
2. **Open source.** Our code is GPL-3.0. Anyone who distributes a changed version must share its source.
3. **Local first.** No server of ours. Data goes only to YouTube and the AI provider the user picked.
4. **Keys are safe.** They live in the operating system's keychain, never in SQLite, logs or exports.
5. **Simple first.** A person who has never used Docker or a terminal can install the app and get a result.
6. **AI shows its evidence.** Every niche or topic links to the real videos it came from. Invented video IDs are rejected in code.
7. **Honest output.** AI text is labelled as AI, and our own calculations are labelled "OpenNiche estimate, not YouTube data". Little data means "not enough data", not a guess.
8. **Quota is visible.** Show the cost before a search runs, and what is left today.

**Not in scope:** cloud hosting, multi-user accounts, payments, downloading videos, uploading to YouTube, scraping.

---

## 3. Projects we study first

**This comes before any app code.** Every tool, option and filter in our app starts from studying how these projects do it. Then we make it simpler, or drop it with a written reason.

| | Main reference | Second reference |
|---|---|---|
| Repo | https://github.com/pandich93/youtube-niche-finder | https://github.com/m1kava/lev-mcp |
| Commit reviewed for this plan | `bde0dc5` | `10e2f0e` |
| License | MIT, © 2026 Fozil Umarov | MIT, © 2026 m1kava |
| Built with | Python, FastAPI, PostgreSQL, plain JS dashboard | Node.js, SQLite |
| Size | 27 dashboard sections, 155 HTTP routes, 100 MCP tools, Chrome extension | About 900 lines, one web page, MCP server |
| Best for | Feature ideas, options, formulas, wording of limits | A small, readable version of the same idea |

These notes come from reading the code and docs. Neither app was run for this plan.

### What the main reference does well

- Funnel under empty results: shows *which filter* removed the videos
- Uses the uploads playlist instead of search, because search is scarce
- Every number says where it comes from and its sample size
- Features work without AI where possible, and AI adds to them
- Transcripts are pasted by the user, not downloaded automatically

### Where we can be better

| Reference today | Our app |
|---|---|
| Needs Docker and PostgreSQL | Normal installer, SQLite inside |
| Dashboard labels are in Russian | English first, then Urdu and community translations |
| AI is OpenRouter or Ollama, set in a config file | Groq, DeepSeek and others, chosen on a settings screen |
| 27 sections in the menu | 7 menu items around two main flows |
| Must collect data before most screens are useful | One guided search gives a first result |
| Background worker always running | Works on demand, with optional refresh while open |

### Using their code legally

- MIT code can go inside our GPL-3.0 app **if we keep the original copyright and license text**.
- List each borrowed or translated file in `THIRD_PARTY_NOTICES.md`.
- Build our own look, name, icon and text. Do not copy their screenshots or branding.
- Credit both projects in the README.

---

## 4. YouTube policy rules

> This is a reading of the public policies, not legal advice. Read them yourself before launch:
> [Developer Policies](https://developers.google.com/youtube/terms/developer-policies) ·
> [Derived metrics policy](https://developers.google.com/youtube/terms/derived-metrics-policy) ·
> [Policy guide](https://developers.google.com/youtube/terms/developer-policies-guide)

**Do not assume the reference projects are compliant.** Several of their main features fall in the restricted group below.

| Rule | What we do |
|---|---|
| No new or derived metrics from API data (III.E.4.h), except for audited developers who applied (III.L) | Such features are marked **ANALYTICS** and are off until the user turns them on, see below |
| Approved analytics apps can store statistics for up to 36 months | We never keep more than 30 days, with or without Analytics |
| Public API data must be refreshed or deleted within 30 days (III.E.4) | Automatic refresh and cleanup, see 3.5 |
| No scraping, and API data only through the API (III.E.6, III.I.14) | No `yt-dlp`, page scraping, unofficial APIs or RSS feeds |
| No API keys in open source code (III.D.1.d) | Users add their own key |
| No splitting quota over several projects | One YouTube key per installation. The app has no field for a second key and no key rotation |
| One API project for each API client (III.D.1.c) | **Unclear for our model**, where each user has their own project. This is question 1 below |
| Data from different content owners has aggregation limits (III.E.2) | No cross-channel totals or averages outside Analytics |
| Link YouTube's terms and Google's privacy policy, and have our own (III.A) | Shown in onboarding and in About |
| Make clear that YouTube is the source (III.F.2) | Attribution on every screen with YouTube data |

### Two groups of features

- **OPEN:** raw YouTube numbers, sorting, filters, saved items, and AI text ideas with linked evidence. Always on.
- **ANALYTICS:** outlier multipliers, views per hour, niche scores, saturation, RPM or revenue estimates and growth rates. Off by default.

### How Analytics works

**Owner's decision:** these features are not held back until YouTube approves them, because each user runs the app with their own API project for personal use.

**Known risk, stated plainly:** the policy text says API clients must not use API data to create derived metrics. It applies to every API client and has no exception for personal use or for users who bring their own key. YouTube could reduce quota or end API access for a user's project, or object to the app itself. The app must not claim that these features are approved.

So the app does this:

- One switch in Settings → Research, off after installation. Turning it on shows the notice above in simple words, with a link to the policy.
- Everything is calculated on the user's computer and marked as an OpenNiche estimate, next to the raw YouTube number and never instead of it.
- All of it lives in `core/analytics/`. No OPEN feature depends on it, so a build without it is easy if YouTube objects.
- The 30-day data limit still applies. No Analytics feature needs longer history.

### Questions to send YouTube (owner)

1. Is a desktop app where each user brings their own API project allowed? The policy guide warns against several Cloud projects for the same service, so **get a clear answer**.
2. Who applies for the audit in that model: the project, or each user?
3. Can an AI model read public titles from several channels and suggest niches, if it shows no scores?
4. Are simple ratios such as views divided by subscribers treated as derived metrics?

These run in parallel with the build and do not block it. Read the answers, if any, before the first public release. If question 1 or 3 gets a "no", the owner decides how to redesign before that release.

---

## 5. Tech stack and architecture

| Part | Choice | Why |
|---|---|---|
| Desktop shell | Tauri 2 | Small installers, Windows, macOS and Linux |
| UI | React, TypeScript (strict), Vite | Easy for contributors |
| Styling | Tailwind CSS with our own tokens | Fast, consistent light and dark themes |
| Server state | TanStack Query; our own small sortable table | Caching. The table needs only sorting and "show more" |
| Validation | Zod | Checks API and AI responses |
| Database | SQLite with FTS5, through `rusqlite` with SQLite bundled | No setup; all SQL stays in Rust |
| Keys | OS keychain through a Rust `keyring` crate | Not stored in plain text |
| Network | `reqwest` inside Rust commands | The UI never receives a saved key |
| Tests | Vitest with full flows on mocked commands, Rust tests with a fake YouTube, and `npm run demo` | Runs without real keys |
| Translation | i18next | English first, right-to-left ready for Urdu |

### How it fits together

```text
React UI
  └─ features (niches, topics, library, channels ...)
       └─ core TypeScript: filters, prompts, validation, exports
            └─ Tauri commands (Rust)
                 ├─ secrets   save / delete / "is set" (never "read" to the UI)
                 ├─ youtube   allowed endpoints only, adds key, counts quota
                 ├─ ai        chat and model list, adds key, timeout, cancel
                 └─ database  migrations and safe batch writes
```

### Folder layout

```text
src/
  app/            routes, layout, providers
  features/       onboarding, niches, topics, library, channels, planner, settings
  core/           youtube, ai, quota, filters, analytics, export (no React here)
  components/     shared UI
  locales/        en (ur later)
prompts/          AI prompts as plain Markdown files
src-tauri/src/    secrets.rs, youtube.rs, ai.rs, db.rs, main.rs
tests/fixtures/   fake YouTube and AI responses
docs/             study notes, user guide, decisions
reference/        cloned projects (in .gitignore, never committed)
```

### Rules for the code

- Business logic goes in `core/`, not in React components.
- The UI never sends SQL. It calls named commands such as `library_save`, and Rust runs prepared statements.
- Every command returns either data or one error shape: `{ code, message, retryable }`. The UI turns `code` into translated text. Raw responses from providers are never shown or logged.
- Long jobs (search, collect, AI) have a job ID, send progress events and can be cancelled.
- Quota is reserved in the database **before** a request is sent and given back only if the request never reached Google.
- All visible text comes from `locales/`. Use logical CSS (`ms-`, `pe-`, `text-start`), never left or right.
- Commit both lock files. Versions are pinned and updated on purpose.
- Multi-step database writes run in **one Rust transaction**. Do not send `BEGIN` and `COMMIT` as separate calls from the UI, because a connection pool may use different connections.
- The YouTube key goes in the `X-Goog-Api-Key` header, never in a URL.
- Titles, descriptions and comments are **untrusted text**. Never render them as HTML or treat them as instructions for the AI.
- Tauri permissions list only what the app uses, with a strict content security policy.

---

## 6. Database

User-made data and YouTube data stay in separate tables, so cleanup never deletes the user's work.

| Table | Holds | Kind |
|---|---|---|
| `videos` | ID, channel, title, description, thumbnail URL, date, length, language, counts, `fetched_at` | YouTube, max 30 days |
| `channels` | ID, handle, title, country, counts, uploads playlist, `fetched_at` | YouTube, max 30 days |
| `searches` | Query, filters, date, pages used | User |
| `search_results` | Search ID, video ID, position | YouTube, max 30 days |
| `comments_cache` | Text and like count, no author | YouTube, max 30 days |
| `projects` | A research project: name, goal, language, region | User |
| `niches` | AI or manual niche: name, audience, reason, status, notes | User |
| `topics` | Title idea, angle, hook, outline, status, niche ID | User |
| `evidence` | Links a niche or topic to video IDs | User (IDs only) |
| `saved_items` | Video or channel ID, folder, note | User (IDs only) |
| `drafts` | Title, description, tags, script, planned date | User |
| `transcripts` | Text pasted by the user | User |
| `tags`, `item_tags` | The user's own labels | User |
| `watchlist` | Channel IDs and refresh choice | User |
| `ai_runs` | Provider, model, task, tokens, time, status, prompt version | Local log, no keys |
| `quota_log` | Pacific date, searches and units used | Local log |
| `settings` | Theme, language, defaults, chosen provider | User |

Add `videos_fts` for text search. Analytics numbers are calculated when shown, not stored. If a cache is needed, it follows the same 30-day rule.

Details that are easy to get wrong:

- Views, likes, comments and subscribers can be **missing**. Store `NULL`, never 0.
- User tables hold video and channel IDs **without** a foreign key to `videos` or `channels`, so cleanup cannot delete or block the user's work.
- Store times as UTC. Only the quota day uses Pacific time, including daylight saving.
- Index `fetched_at`, `channel_id` and `published_at`.

AI answers can repeat video titles. Store evidence as IDs, and show the title from `videos` when it is fresh.

---

## 7. Feature map

Every reference feature is listed, so nothing is missed. **Phase** is where we build it.

### Main research

| Reference feature | Our version | Group | Phase |
|---|---|---|---|
| Collect niche by search | Niche search with saved filters | OPEN | 5 |
| Find a niche (search collected videos) | Library search with FTS5, optional AI embeddings | OPEN | 5, 11 |
| Overview | Home: recent projects, quota, next step | OPEN | 5 |
| Niches list and niche page | Projects and niche pages | OPEN | 6 |
| Niche map (clusters) | AI groups videos into sub-niches | OPEN* | 6 |
| Idea checker: free, covered, proven, flopped | "Similar videos found" list, no verdict | OPEN | 7 |
| Content gaps from comments | Viewer questions finder | OPEN* | 7 |
| Language gaps | Same topic searched in another language, side by side | OPEN* | 7 |
| Viral videos on small channels | Filter by max subscribers and min views | OPEN | 5 |
| Outlier multiplier and outlier channels | Outlier finder | ANALYTICS | 5, 10 |
| Where to enter (0–100 niche score) | Niche comparison with visible parts | ANALYTICS | 10 |
| Saturation trend | Niche trend | ANALYTICS | 10 |
| High future competition | Fast-growing channels | ANALYTICS | 10 |

### Planning

| Reference feature | Our version | Group | Phase |
|---|---|---|---|
| Brief from a video | One-click brief | OPEN* | 8 |
| Title generator | Title ideas | OPEN | 8 |
| Title score, hook score | Checklist with tips, no 0–100 score | OPEN | 8 |
| Metadata review | Draft checklist | OPEN | 8 |
| Transcripts by manual paste | Same, stays manual | OPEN | 8 |
| Content calendar | Week and month calendar | OPEN | 8 |
| "Why did it take off?" | AI view of title and topic, labelled as opinion | OPEN* | 8 |
| Format repeatability, what outliers share | Pattern report | ANALYTICS | 10 |
| Best time to publish | Publishing time report | ANALYTICS | 10 |
| Draft outcomes | Draft linked to published video, raw views | OPEN | 8 |

### Channels and trends

| Reference feature | Our version | Group | Phase |
|---|---|---|---|
| Channel page | Channel details and recent uploads | OPEN | 9 |
| Channel tracker | Watchlist with current numbers | OPEN | 9 |
| Similar channels | Channels seen in the same searches | OPEN | 9 |
| Alerts and topic watch | New upload and new topic match, while open | OPEN | 9 |
| Title and thumbnail changes | "Changed since last check", within 30 days | OPEN* | 9 |
| Saved (swipe file) | Library folders and notes | OPEN | 5 |
| Custom tags | User labels | OPEN | 5 |
| Categories, keywords, top tags | Tags and phrases per video; rankings in Analytics | OPEN / ANALYTICS | 9, 10 |
| Growth, views per hour, trajectories, milestones | Trend charts | ANALYTICS | 10 |
| Revenue, RPM, net profit | Estimates as ranges with a disclaimer | ANALYTICS | 10 |
| Template risk, policy signals | Warning signs | ANALYTICS | 10 |

### Extras

| Reference feature | Our version | Group | Phase |
|---|---|---|---|
| Sponsors in descriptions | Sponsor mentions per video | OPEN* | 11 |
| Collaboration partners | Shortlist from the watchlist | OPEN* | 11 |
| Thumbnail similarity and styles | Thumbnail board, optional AI vision notes | OPEN* | 11 |
| Own channel analytics | Read-only Google sign-in | OPEN* | 11 |
| MCP server, scenarios | Local MCP server | OPEN | 12 |
| Chrome extension | "Send to OpenNiche" button | OPEN | 12 |
| CSV and TSV export | CSV, Markdown and JSON | OPEN | 5–8 |
| "How is this number made?" | Info button on every number | OPEN | 5 |

`*` = policy is less clear here; check the wording again when building it.

### Dropped, with reasons

| Reference feature | Why |
|---|---|
| Accounts, tariffs, admin, 2FA, audit log | One person on one computer |
| Hosted service, Caddy, Postgres backups | No server |
| Telegram, email and webhooks | Desktop notifications are enough at first |
| RSS upload watcher | We read YouTube data only through the API |
| Automatic transcripts (`yt-dlp` in the second project) | Against our no-scraping rule |

---

## 8. Phases

### Phase 0: Study and decisions (no app code)

**Goal:** know enough to start. Detailed study happens at the start of each phase, while it is useful, instead of about 60 separate notes up front.

- [x] Run `git init` and add `.gitignore`
- [x] Clone both repos into `reference/`; commits match section 3
- [x] Check both licenses (MIT)
- [x] Check quota limits and policy wording on the official pages
- [x] Read the core formulas, YouTube client and clustering code
- [x] Make the decisions at the top of this plan

**What the study changed**

| Finding | Result |
|---|---|
| The second reference counts a search as 100 units, which is out of date | Use the two separate limits in 3.2, and do not copy its quota code |
| Its usual-views number needs only the uploads playlist and video details: 2 units per channel | An outlier finder is cheap: about 100 units for 50 channels, and no extra searches |
| Both use the **median**, because one viral video ruins an average | We do the same |
| The main reference compares a video with earlier uploads and adjusts for its age | We compare within the same length group and skip videos under 3 days old; age adjustment comes in Phase 10 |
| Both call a video a Short when it is 3 minutes or less | We say "3 minutes or less", because the API does not confirm Shorts |
| The main reference groups channels using embeddings and needs a large collection first | We let the AI group about 50–150 videos from one guided search |
| It once leaked a key through a URL in an error log | Key only in the header, and a test that errors contain no key |

**For the owner, in parallel (does not block coding)**
- [ ] Send the four questions from section 4 and save the answers in `docs/policy.md`
- [x] Check the name (28 December 2026): `openniche` is free as a GitHub account, on npm and crates.io, and as `openniche.app`. `openniche.com` and `openniche.org` belong to someone else. One small GitHub project, OpenNicheAudit, has a similar name and purpose for Instagram
- [ ] Register the `openniche` GitHub account or organization, because the app ID `io.github.openniche` assumes it. Not checked: trademarks and app stores
- [ ] Ask 3–5 creators how they do niche research today
- [ ] Optional: run the main reference. It needs Docker, which is not installed on this computer

**Done when:** the plan is updated and the owner's list is known.

---

### Phase 1: Foundation

**Goal:** an empty app that opens on all three systems.

#### 1.1 Project setup
- [x] Tauri 2, React, TypeScript strict and Vite
- [x] ESLint, Prettier, `cargo fmt`, `clippy`, Vitest
- [x] One command, `npm run check`, runs every check
- [x] Add GPL-3.0 `LICENSE`, `README.md`, `.editorconfig`, `CLAUDE.md`, `THIRD_PARTY_NOTICES.md`
- [x] Add `CONTRIBUTING.md`, `SECURITY.md`, code of conduct, issue and pull request templates

#### 1.2 App shell
- [x] Sidebar: **Home, Niches, Topics, Library, Channels, Planner, Settings**
- [x] Light, dark and system themes; keyboard navigation; window size remembered
- [x] Shared parts: button, card, loading, empty state, error state. Input, table, dialog and toast are added with the first screen that needs them
- [x] i18next with English files; a missing translation key is a type error

#### 1.3 Database
- [x] SQLite in the app data folder, numbered migrations, foreign keys on, WAL mode
- [x] Tables from section 6
- [x] Backup before each migration
- [x] Tests for a new install and an upgrade

#### 1.4 Automation
- [x] GitHub Actions: lint, types and tests on each pull request
- [x] Test builds for Windows, macOS and Linux are set up
- [x] CI is green on all three (28 December 2026, after a fix for Linux)
- [x] Turn on private vulnerability reporting in the GitHub repo settings, because `SECURITY.md` relies on it

**Done when:** the app opens on Windows and keeps its theme after restart, all checks pass, and CI is ready to build all three systems once the repo is on GitHub.

---

### Phase 2: Keys, settings and onboarding

**Goal:** a non-technical user is ready within a few minutes.

**Study:** `.env.example`, `docs/self-hosting.md`, second repo's `src/set-key.js`

#### 2.1 Key storage
- [x] Rust commands: save, delete, check if set
- [x] No command that returns a saved key to the UI
- [x] Clear message when Linux has no keychain service; offer keys for this session only

#### 2.2 Onboarding
- [x] Welcome, in one sentence
- [x] Terms and privacy: YouTube Terms, Google Privacy Policy, our policy
- [x] YouTube key: numbered steps with a button for each Google page, paste, **Test and save**
- [ ] Add pictures to the YouTube key steps (needs screenshots from a real Google account)
- [x] AI provider: choose, paste, load models, **Test**
- [x] Both keys can be skipped
- [x] Advise restricting the key to YouTube Data API v3

#### 2.3 Settings
| Tab | Options |
|---|---|
| YouTube | Test, replace or delete key; quota today; daily safety limit |
| AI | Provider, address, key, model |
| Data | Location, size, clear YouTube cache, backup, restore, delete everything |
| App | Theme |
| About | Version, license, policies |

Other options are added together with the feature that uses them, so no switch does nothing: temperature, answer length and timeout in Phase 4; the Research tab with search defaults and the Analytics switch in Phase 5; notifications in Phase 9; language, update check and GitHub link before release.

#### 2.4 Clear errors
- [x] Separate messages for wrong key, API not enabled, quota finished, key restriction and no internet
- [x] Each message says what to do next

- [x] The owner has connected YouTube and one AI provider with real keys

**Done when:** a tester sets up both keys without help, and a search of logs, database and exports finds no key.

---

### Phase 3: YouTube engine

**Goal:** one safe, tested place for all YouTube requests.

**Study:** `backend/infrastructure/youtube/client.py`, `application/collecting.py`, `application/freshness.py`

#### 3.1 Client
- [x] Allowed list: `search.list`, `videos.list`, `channels.list`, `playlistItems.list`, `videoCategories.list`. `commentThreads.list` is added in Phase 7, when it is needed
- [x] Batches of 50 IDs, timeout, cancel
- [x] Retry only temporary errors, never quota errors. Each retry costs quota and is counted
- [x] Read responses in Rust and check what reaches the UI with Zod; handle hidden subscribers, missing likes, live and deleted videos

#### 3.2 Quota meter
Limits when this plan was written: **100 `search.list` calls a day**, plus **10,000 units** for most other methods. The calls we use cost 1 unit each. Check the [quota page](https://developers.google.com/youtube/v3/determine_quota_cost) before coding.
- [x] Count every attempt, and reset at midnight Pacific time
- [x] Give the cost before running (the search screen in Phase 5 shows it)
- [x] Say that the count covers this app only, since the same key may be used elsewhere

| Action | Searches (of 100) | Units (of 10,000) |
|---|---|---|
| One search page, up to 50 videos | 1 | about 2 |
| Quick research, 3 searches | 3 | about 6 |
| Normal research, 5 searches | 5 | about 10 |
| Deep research, 10 searches | 10 | about 20 |
| Outlier check for 50 channels | 0 | about 100 |
| Last 50 uploads of one channel | 0 | 2–3 |

So searches run out first: about 20 Normal runs a day. The search and uploads costs are confirmed with a real key (28 December 2026). The outlier check is still an estimate.

#### 3.3 Search pipeline
- [x] Search → remove duplicate IDs → load video details → load channels → save
- [x] Up to 50 results per page; pages 1–5 (the Phase 5 screen says "uses 1 more search")
- [x] Reuse the same search for 24 hours unless the user presses Refresh

#### 3.4 Channel uploads
- [x] Accept a channel ID, @handle or URL
- [x] Read the uploads playlist, not search
- [x] Choose 50, 100 or 200 videos

#### 3.5 Freshness and cleanup
- [x] Refresh saved and evidence videos before day 30
- [x] Delete YouTube data older than 30 days that was not refreshed
- [x] Run cleanup at start, before anything is displayed, and daily while open
- [x] Keep user notes, and be able to load deleted details again (the "Refresh to see details" text comes with the library in Phase 5)
- [x] Leave YouTube data out of backup files
- [x] The owner has run `npm run test:live` with a real key: 100 videos from 78 channels and 50 uploads used 2 searches and 7 units, as calculated

**Done when:** tests with fake responses cover success, quota finished, missing fields, cancel and 30-day cleanup.

---

### Phase 4: AI engine

**Goal:** any supported AI gives checked, structured answers.

**Study:** `application/llm_gateway.py`, `infrastructure/llm/base.py`, `openrouter.py`, `ollama.py`

#### 4.1 Providers
| Provider | Default base URL |
|---|---|
| Groq (free tier) | `https://api.groq.com/openai/v1` |
| DeepSeek | `https://api.deepseek.com` |
| OpenAI | `https://api.openai.com/v1` |
| OpenRouter | `https://openrouter.ai/api/v1` |
| Claude | `https://api.anthropic.com/v1`, with its own sign-in and message format |
| Gemini (free tier) | `https://generativelanguage.googleapis.com/v1beta/openai` |
| Ollama | `http://localhost:11434/v1` |
| Custom | Entered by the user |

- [x] Check each URL with the real service (done in Phase 2)
- [x] No temperature setting: several current models refuse it, and the tasks do not need it
- [x] Settings for the longest wait and the longest answer
- [x] One shared connector for OpenAI-style chat, with small per-provider differences, and one for Claude
- [x] Load model names from the provider; do not hard-code them. Allow manual entry.
- [x] Keep a separate key per provider, and never send one provider's key to another
- [x] Require HTTPS except for localhost

#### 4.2 Structured answers
- [x] Ask for JSON, check it with Zod, retry once with the error, then show a clear failure
- [x] Fall back when a model does not support JSON mode
- [x] Remove evidence IDs that were not in the input
- [x] Remove any score, view count or revenue figure the AI invents

#### 4.3 Prompts
- [x] Plain Markdown files in `prompts/` with a version number
- [x] Tasks: `expand_searches`, `find_niches`, `find_topics`, `viewer_questions`. `brief`, `titles` and `draft_review` are written in Phase 8, with the screens that use them
- [x] YouTube text goes in a marked data block, with an instruction to ignore commands inside it
- [x] Answer language can differ from video language

#### 4.4 Limits and privacy
- [ ] Show what will be sent before the first AI run with real research (moved to 6.2, the first screen that does this)
- [x] Send only needed fields: ID, title, channel, date, short description
- [x] Send only as many videos as the provider can read, and tell how many were used; show tokens used when reported
- [x] Cancel button, rate-limit message with wait time

#### 4.5 Quality check
- [x] "Try your AI" in Settings: runs the real niche task on 16 made-up videos and shows niches, evidence, time and tokens
- [x] The owner has run it with Groq and one other provider
- [ ] 10 saved research examples to compare models (moved to Phase 6, when the full flow exists)

**Done when:** the same task works on Groq, DeepSeek and Ollama, and bad JSON never crashes the app.

---

### Phase 5: Search and library

**Goal:** useful even with no AI.

**Study:** Find a niche, Viral videos, Saved and Data screens; `application/search.py`, `application/library.py`

#### 5.1 Search screen
| Option | Values |
|---|---|
| Keyword | Free text |
| Published | 24 hours, 7, 30, 90 days, 1 year, custom |
| Order | Relevance, date, views |
| Region and language | List |
| Length | Any, under 4 min, 4–20 min, over 20 min |
| Views | Min, max |
| Subscribers | Min, max, include hidden |
| Channel created | Any or after a date |
| Exclude | Words, channels, live streams |
| Pages | 1–5, with quota cost |

- [x] Say which filters go to YouTube and which run on loaded results
- [x] Do not label videos "Shorts" by length alone, since the API has no direct field for it

#### 5.2 Results
- [x] Table view, and a thumbnail board for selected videos; sort by raw views, date, length or subscribers
- [x] Filter funnel: "50 found → 31 after views → 12 after subscribers"
- [x] Actions: open on YouTube, open channel, save, tag, use as evidence, select many
- [x] Info button explaining the source and age of each number

#### 5.3 Library
- [x] Folders, notes, tags, text search and bulk actions
- [x] Saved searches that can run again

#### 5.4 Home and export
- [x] Home: recent projects, saved items, quota left, suggested next step
- [x] CSV export safe for Excel (cells starting with `=`, `+`, `-` or `@` are escaped)
- [x] Exports include the date and YouTube as the source

#### 5.5 Outlier finder (ANALYTICS, first version)
- [x] Shown only when Analytics is on; the search screen works the same without it
- [x] "Compare with channel" on chosen results, with the unit cost shown first
- [x] Multiplier = views ÷ median views of the channel's other recent uploads in the same length group (3 minutes or less, or longer)
- [x] Leave out the video itself and uploads under 3 days old; fewer than 5 comparable uploads means "not enough data"
- [x] Views per day since publishing, and views per subscriber when subscribers are public
- [x] Info button shows the formula, the sample size and the estimate label
- [x] Tests with fixed numbers, including missing views and a channel with one viral video

**Done when:** a user can search, filter, save, restart and find the item again, and with Analytics on can sort results by multiplier.

---

### Phase 6: Niche research (main feature 1)

**Goal:** turn a broad interest into a shortlist of specific niches.

**Study:** Niches, Niche, Niche map and Where to enter; `application/niche_clusters.py`, `domain/niche_clusters.py`

**Flow:** interest → suggested searches → user edits → collect → AI groups → review → shortlist

#### 6.1 Research form
- [x] Interest, such as "history for beginners"
- [x] Audience, content language and region
- [x] Style: faceless, on camera, either
- [x] Budget, skills and time per week
- [x] Topics to avoid
- [x] Depth: Quick (3 searches), Normal (5), Deep (10)

#### 6.2 Suggested searches
- [x] AI suggests different angles, not rewordings
- [x] User can edit, delete or add before any quota is used
- [x] Before the first AI run, show which provider gets which data, with an example
- [x] Without AI, the user types searches by hand

#### 6.3 Collect
- [x] Progress for each search, with cancel
- [x] If one search fails, keep the others
- [x] Under 20 usable videos: say "not enough data" and suggest wider searches

#### 6.4 Find sub-niches
Each niche has:
- [x] Clear name and one-line description
- [x] Who watches and what they want
- [x] Why it might suit this user
- [x] Common formats
- [x] 3–8 evidence videos
- [x] Risks, such as copyright, sensitive topics or heavy editing
- [x] 5 follow-up searches
- [x] What the AI is unsure about

#### 6.5 Review
- [x] Shortlist, reject, rename, merge, split, add notes
- [x] Compare 2–3 niches side by side using text and raw evidence, with no score
- [x] Personal checklist: interest, skill, cost, 20 possible videos
- [x] "Go deeper" runs the same flow inside one niche

#### 6.6 Niche page
- [x] Description, evidence, channels seen, topics, notes and history of runs
- [x] Export as Markdown or JSON

**Done when:** a test interest gives distinct niches with real evidence links, on both Groq and DeepSeek.

---

### Phase 7: Topic research (main feature 2)

**Goal:** turn a niche into videos worth making.

**Study:** Idea checker, Other language and Content gaps; `application/content_gaps.py`, `application/language_gaps.py`, `domain/idea_verdicts.py`

#### 7.1 Topic finder
- [x] Start from a niche, keyword, channel or selected videos
- [x] Options: number of ideas (10, 20, 30), format, viewer level, evergreen or current, language

Each topic has:
- [x] Working title and angle
- [x] Viewer question it answers
- [x] Opening hook and short outline
- [x] Keywords to research
- [x] Evidence videos, and how this idea differs
- [x] Effort: low, medium, high

#### 7.2 Viewer questions
- [x] User picks up to 10 videos; show the quota cost
- [x] Read top comments, remove author names, group real questions
- [x] Link each question to its video
- [x] Handle videos with comments off

#### 7.3 Idea checker
- [x] Paste one idea per line, up to 50
- [x] Look for similar videos in the library; YouTube search is optional and shows its cost
- [x] Show the matches and let the user decide
- [x] Say "none in your library", never "nobody has made this"

#### 7.4 Other language
- [x] Translate the topic with AI, search in the target language, show both lists side by side
- [x] User checks the translated search first

#### 7.5 Topic board
- [x] Columns: Ideas, Researching, Ready, Filming, Published, Rejected
- [x] Drag and drop, with a keyboard alternative
- [x] Tags, notes, duplicate warning, CSV and Markdown export

**Done when:** a user can go from an interest to 10 saved topics in one sitting. **This is release v0.1.**

---

### Phase 8: Video planner

**Goal:** turn a topic into a plan.

**Study:** Brief, Title check, Metadata review, Transcripts and Calendar; `application/briefs.py`, `domain/hook_scoring.py`, `domain/metadata.py`, `application/content_calendar.py`

#### 8.1 Brief
- [x] Build from a topic or video: goal, viewer, promise, hook, outline, visuals, facts to check, references
- [x] Every part can be edited, and AI can redo one part
- [x] Warn against copying the source video

#### 8.2 Titles
- [x] 10 title ideas in different styles, with a character count
- [x] Warn when a title is almost the same as an evidence video

#### 8.3 Draft checklist
- [x] Title, description, tags and first 30 seconds
- [x] Simple rules first, optional AI comments second
- [x] Results are "good" or "consider", not a score

#### 8.4 Transcripts
- [x] User pastes text, with or without timestamps
- [x] Clean, search, summarize, find the hook and structure
- [x] Never download automatically

#### 8.5 Calendar
- [x] Week, month and "no date" list, in local time
- [x] Desktop reminder while the app is open
- [x] Export `.ics`

#### 8.6 After publishing
- [x] Link a draft to its video ID and show current public numbers
- [x] The user writes what worked

**Done when:** a topic becomes a brief, gets a date, and exports to Markdown.

---

### Phase 9: Channels and watchlist

**Goal:** follow competitors using current data.

**Study:** Channel, Channel tracker, Alerts, Repackaging and Top tags; `application/channel_tracking.py`, `application/alerts.py`, `application/topic_watch.py`

#### 9.1 Channel page
- [x] Profile, public numbers, recent uploads, filters, tags used on each video
- [x] AI summary of topics and formats, with evidence
- [x] Notes and "Find topics from this channel"

#### 9.2 Watchlist
- [x] Add by handle or link; group; refresh manually or while the app is open
- [x] Compare 2–5 channels by raw public numbers
- [x] "Also seen in your searches" list

#### 9.3 Alerts
- [x] New upload from a watched channel
- [x] New match for a watched topic (off by default, uses daily searches)
- [x] Title changed since last check, within the 30-day window. Thumbnail changes cannot be found: the API gives the same address for a new picture
- [x] Alert list, read and unread, desktop notifications, quiet hours

**Done when:** refreshing 50 channels stays inside the shown quota cost, and one failure does not stop the rest.

---

### Phase 10: Full analytics

> Builds on the outlier finder from 5.5 and stays behind the same switch and notice. Read section 4 again first. If YouTube has answered, follow the owner's decision on that answer.

**Study:** `domain/metrics.py`, `saturation.py`, `niche_ranking.py`, `outlier_traits.py`, `repeatability.py`, `score_catalog.py`, `monetization.py`, `profit.py`, `template_risk.py`

#### 10.1 Base
- [x] Catalog for each number: formula, inputs, minimum sample, "OpenNiche estimate, not YouTube data"
- [x] Everything works within 30 days of data

#### 10.2 Outliers
- [x] Add age adjustment to the multiplier from 5.5
- [x] Uploads far above usual on a channel page
- [ ] Outlier channels and common patterns across channels

#### 10.3 Trends
- [x] Views per day, and a chart of a channel's subscribers and views, all inside the 30-day window
- [x] Rising phrases
- [ ] Rising tags and categories
- [x] Better weekdays. The hour is left out: too few videos for each hour

#### 10.4 Niche comparison
- [x] Demand, supply, new channel success, trend
- [x] Show each part and its weight; the user can change the weights

#### 10.5 Money estimates
- [x] RPM and revenue as low, middle and high, with a clear disclaimer
- [x] Cost profiles, profit range and break-even views

#### 10.6 Warning signs
- [x] Repeated templates and possible policy concerns, with reasons and no accusation

**Done when:** every number has a test, an explanation and the estimate label.

---

### Phase 11: Advanced extras

Each part is optional and can ship alone.

#### 11.1 Meaning-based search
- [ ] Optional embeddings from Ollama or a chosen provider, stored in SQLite (not built: text search with FTS5 covers the present features)
- [ ] Delete an embedding when its YouTube source is deleted

#### 11.2 Thumbnail board
- [x] Compare thumbnails in a grid
- [ ] Group by hand, and optional notes from a vision model

#### 11.3 Sponsors and collaborations
- [x] Find sponsor mentions and promo codes in loaded descriptions
- [x] Collaboration shortlist from watched channels. No contact scraping.

#### 11.4 Your own channel
**Study:** `application/own_channels.py`, `infrastructure/youtube/oauth.py`, `analytics.py`
- [ ] User's own Google OAuth client, read-only access, sign-in in the system browser with PKCE (not built: needs a Google sign-in setup by the owner and real testing)
- [ ] Views, retention and traffic from YouTube Analytics
- [ ] Revenue is a separate permission
- [ ] Disconnect revokes access and deletes the data

#### 11.5 Import and share
- [x] Share a project as a file with IDs, notes and AI ideas; the receiver loads YouTube data with their own key
- [x] Check imported files strictly: size, version, fields

---

### Phase 12: MCP and browser extension

**Study:** `backend/interfaces/mcp/`, `extension/README.md`, second repo's `src/server.js`

#### 12.1 MCP server
- [x] Off by default, local only
- [x] Tools: search library, run YouTube search, list niches, find topics, save topic, quota status
- [x] Tools that use quota say so; no tool can read keys

#### 12.2 Extension
- [x] "Send to OpenNiche" for a video or channel page
- [x] Sends only the ID; the app loads details through the API
- [x] No local server and no pairing code: the extension opens an `openniche://` link, the browser asks first, and the app asks before it saves
- [x] Does not change YouTube pages or collect browsing history

---

### Phase 13: Quality, release and community

Do 13.1–13.4 in a small form before v0.1, then complete them before v1.0.

#### 13.1 Quality
- [x] Unit, database, UI and full-flow tests using fake services
- [x] 10,000 saved videos load in about half a second in a test build
- [x] Automatic accessibility scan of 20 screens, light and dark
- [x] Redesign for people without technical knowledge, after the owner's first test: one main button for each screen, guided steps, plain words, a Help page. The rules are in `CLAUDE.md`
- [ ] A person tests with keyboard only, a screen reader and 200% zoom
- [x] Right-to-left layout checked with English text
- [ ] Urdu texts, and a check by an Urdu reader

#### 13.2 Security
- [x] Dependency updates and `npm audit` in CI
- [x] Turn on secret scanning in the GitHub settings
- [x] Review Tauri permissions, content policy and imports: the UI has no permission of its own, only our commands
- [x] `SECURITY.md` with a private way to report problems

#### 13.3 Installers
- [x] Workflow for Windows, macOS (Intel and Apple Silicon) and Linux installers with checksums
- [ ] The workflow has run once; macOS and Linux are tested by a person
- [ ] Signed updates using Tauri's updater; keep the private key in GitHub Secrets and back it up
- [ ] Look into free Windows signing for open source projects; decide on Apple's paid program later
- [ ] Until then, explain the system warnings honestly and publish checksums

#### 13.4 Documents
- [x] `README.md` and `npm run demo`
- [x] Screenshots in the README, and a guide with pictures of every page
- [x] Guides: YouTube key, AI providers with Ollama, first research, common errors
- [x] `PRIVACY.md`, `TERMS.md`, `THIRD_PARTY_NOTICES.md`, `CHANGELOG.md`

#### 13.5 Community
- [x] `CONTRIBUTING.md`, code of conduct, issue and pull request templates, prompt and translation guides
- [ ] "Good first issue" labels
- [ ] Public roadmap and GitHub Discussions
- [ ] Beta with 10–20 creators, then a public launch

**Done when:** a new user installs, sets up and finishes one research project using only our documents.

---

## 9. Releases

| Version | Includes | For |
|---|---|---|
| **v0.1** | Phases 0–7 and basic 13.1–13.4 | First public test: niches, topics and the outlier finder |
| **v0.2** | Phase 8 | Planning videos |
| **v0.3** | Phase 9 | Following channels |
| **v0.4** | Phase 10 | Full analytics |
| **v0.5** | Chosen parts of 11 and 12 | Advanced users |
| **v1.0** | Full Phase 13 | Stable public release |

If time is short, protect this path: **keys → search → niches → topics → export**.

---

## 10. Risks

| Risk | What we do |
|---|---|
| YouTube does not accept our API model | Ask now; read the answer before the first public release; redesign if needed |
| Analytics breaks the derived metrics rule, and a user loses API access | Off by default, plain notice, separate code that can be removed |
| Users cannot create a YouTube key | Picture guide, test button, clear errors |
| 100 searches a day run out | Cost preview, cache, uploads playlist, edit searches first |
| AI invents facts | Check evidence IDs, label AI text, no AI numbers |
| Small models return bad JSON | Validation, one retry, tested model list |
| Copying a competitor too closely | Own design, credits, license notices |
| Scope grows too large | v0.1 is only niches and topics |
| Security warnings scare users | Honest guide, checksums, signing when possible |
| API or policy changes | Check official pages before every release |

---

## 11. Decisions still open

- [x] Final name: OpenNiche
- [ ] YouTube's answers to the four questions
- [ ] Who maintains releases and holds the update signing key
