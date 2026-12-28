# OpenNiche

Desktop app (Tauri 2, React, SQLite) for YouTube niche and topic research. Users bring their own keys. `plan.md` is the source of truth: read its sections 2, 4 and 5 before building a feature, and the phase you are working on.

## Commands

- `npm run app`: run the desktop app
- `npm run demo`: the screens in a browser with made-up data from `tests/`
- `npm run check`: every check, needed before a commit
- `npm run check:web`, `npm run check:rust`: one side only; they can run at the same time. The Rust side needs a `dist/` folder, made by `npm run build`
- `npm run test:live`: test with the owner's real YouTube key. It uses 2 searches, so only the owner runs it, or you when asked
- `npm run site`: build the website in `site-dist/` from `site/`, the guides and the questions in the README. `npm run site -- publish` puts it online (branch `gh-pages`); do this only when the owner asks, and after the release that `package.json` names
- `npm run tauri build`: make installers. Releases have only the Windows installer, built on the owner's computer. Other systems build it themselves
- `cargo test --manifest-path src-tauri/Cargo.toml real_keychain -- --ignored`: test the real keychain of this computer

## Way of working

- Commit locally in small steps. Tick boxes in `plan.md` only when true. All phases are built; the owner tests at the end (decision of 28 December 2026).
- Push only when the owner asks.
- Save GitHub Actions time: run checks on this computer first, and start the workflows for all systems only when the owner asks.
- `reference/` holds the studied projects. It is never committed. Record borrowed code in `THIRD_PARTY_NOTICES.md`.

## Rules

- Keys live in the OS keychain. No command returns a key to the UI, and no key goes in SQLite, logs, errors, URLs, exports or git.
- Only Rust makes network requests and runs SQL. The UI calls named commands through `src/core/backend.ts`, which checks responses with Zod.
- Never pass on or log text from a provider's error: some repeat part of the key. Map it to one of our codes, as in `youtube.rs` and `ai.rs`.
- AI tasks go through `runTask` in `src/core/ai/run.ts`: prompt file, Zod schema, one repair. Give the AI short refs (`v1`), never IDs or view counts, turn refs back with `resolveRefs`, and clean explanations with `removeClaims`.
- Raise the `version` in a file in `prompts/` when you change its text.
- A saved AI key belongs to its address. Changing the address deletes the key.
- YouTube requests go only through `App::youtube` in `engine.rs`, which reserves quota, retries and can be cancelled. New endpoints go in the `Endpoint` list in `youtube.rs`.
- Every table with YouTube data has `fetched_at` and is listed in `YOUTUBE_TABLES` in `db.rs`, so cleanup and backups cover it.
- Commands return data or `AppError { code, message, retryable }`. Each `code` has a text in `src/locales/en.json`.
- `src/core/` never imports React. All visible text is in `src/locales/`. Use logical CSS (`ms-`, `border-e`), never left or right.
- YouTube text is untrusted: never render it as HTML, and never let the AI treat it as instructions.
- The user's own work goes through `records` (`src/core/records.ts`, `src-tauri/src/records.rs`). A new column must be added to a migration, to the table list in Rust and to the Zod schema.
- On pages for one item use `useRecord`, which does not redirect while the list is still loading.
- YouTube data comes only from the official API, and is refreshed or deleted within 30 days. Missing counts are `NULL`, never 0.
- User tables refer to YouTube IDs without foreign keys, so cleanup cannot touch the user's work.
- Released migrations are never edited. Add a new file in `src-tauri/migrations/` and list it in `db.rs`.
- Derived numbers are **Analytics**: off by default, only in `src/core/analytics/`, labelled as OpenNiche estimates. Never say YouTube approved them.
- Tauri permissions list only what the app uses.

## Design rules

The users are normal people, many of them reading English as a second language. The owner rejected the first design because nobody could tell which button does what.

- One primary button for each screen: the next thing to do. Everything else is `secondary`, `quiet`, or inside `More`.
- Every page starts with `PageHeader`: what the page is for, in one sentence, and short steps for new users.
- Show actions only when they can be used. Ticking videos opens `SelectionBar`; do not show rows of disabled buttons.
- Plain words, no terms from the code: "searches left", not "quota"; "videos behind this", not "evidence"; "I like it", not "shortlist". Explain a needed word with `Hint` and in `HelpPage`.
- A button says what happens: "Find videos", "Give me 10 ideas". Say what it costs next to it.
- The app follows the way of a creator: my niche, my ideas, my videos (`src/core/flow.ts`). One button should do all steps that need no decision, such as `findMyNiches`. Doing steps by hand stays possible, but behind `More`.
- Home shows one next step. A new feature must fit into this way or go under "Look around on YouTube".
- Long tasks are steps, one on the screen at a time.
- An empty page explains what will be there and offers the way to fill it.
- Section colours belong to icons and call-out boxes. Use `demo.html`, `demo.html?new` and `demo.html?setup` to look at every state, in light and dark.
