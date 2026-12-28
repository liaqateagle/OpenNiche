# OpenNiche

A free, open source desktop app for YouTube niche and topic research. You bring your own YouTube API key and AI provider. Your keys and saved research are stored on your computer. The app has no server: it contacts only YouTube and the AI provider you choose.

> **Status: before the first release.** All main parts are built and are being tested with real accounts. There are no installers to download yet, so you need to run it from source.

## What it does

- Turn a broad interest into specific niches, each linked to real videos
- Turn a niche into video topics with an angle, a hook and an outline
- Find the questions that viewers ask in comments
- Search, filter and save videos, even without AI
- Plan videos with a brief, titles, a checklist and a calendar
- Follow channels and get alerts for new uploads and changed titles
- Work with Groq, Gemini, DeepSeek, OpenRouter, Claude, OpenAI, Ollama or any OpenAI-compatible service
- Show what a search costs from your daily YouTube quota before it runs

There are no accounts, plans, ads or tracking. Read [PRIVACY.md](PRIVACY.md) and [TERMS.md](TERMS.md).

Optional estimates, such as how a video compares with its channel, are off until you turn them on. YouTube has not approved them, and the app explains the risk first.

## Guides

[Get a YouTube key](docs/guides/youtube-key.md) · [Choose an AI](docs/guides/ai-providers.md) · [From nothing to your first script](docs/guides/first-research.md) · [Problems](docs/guides/problems.md)

## Run it from source

You need [Node.js](https://nodejs.org) 22 or newer, [Rust](https://rustup.rs), and the [Tauri system requirements](https://v2.tauri.app/start/prerequisites/) for your computer.

```sh
npm install
npm run app
```

The first start takes a few minutes because Rust compiles everything once. To look at the screens with made-up data and without keys or Rust, run `npm run demo`.

## Help build it

Read [CONTRIBUTING.md](CONTRIBUTING.md) and the [plan](plan.md). To report a security problem, read [SECURITY.md](SECURITY.md).

## Credits

OpenNiche learned from two MIT-licensed projects: [youtube-niche-finder](https://github.com/pandich93/youtube-niche-finder) by Fozil Umarov and [lev-mcp](https://github.com/m1kava/lev-mcp) by m1kava.

OpenNiche is an independent project. It is not made, approved or sponsored by YouTube or Google.

## License

[GPL-3.0](LICENSE). If you share a changed version, you must share its source code too.
