<div align="center">

<img src="public/icon.svg" alt="" width="88" />

# OpenNiche

**Find your YouTube niche, get video ideas, and plan your next video.**

Free and open source, for Windows, macOS and Linux.

[![CI](https://github.com/liaqateagle/OpenNiche/actions/workflows/ci.yml/badge.svg)](https://github.com/liaqateagle/OpenNiche/actions/workflows/ci.yml)
[![License: GPL-3.0](https://img.shields.io/badge/license-GPL--3.0-0b6b5d)](LICENSE)

[How to use it](docs/guides/how-to-use.md) · [Install](#install) · [All guides](docs/guides/README.md) · [Report a problem](https://github.com/liaqateagle/OpenNiche/issues)

<img src="docs/images/home.png" alt="The Home page shows the videos you are working on and what to do next" width="820" />

</div>

> **Before the first release:** there are no installers yet. For now, you [start the app from its source code](#install).

## How it works

### 1. Find your niche

Type what you like, or paste the link of your channel. The app searches YouTube and shows you small subjects, each with the real videos behind it.

<img src="docs/images/niche-choose.png" alt="Three niches to choose from" width="720" />

### 2. Pick an idea

Get 10 video ideas for your niche. Start one now and save the others for later.

<img src="docs/images/ideas-new.png" alt="New video ideas" width="720" />

### 3. Make the video

Go through title, plan, script and a last check. The AI writes a first version, and you make it yours.

<img src="docs/images/video-plan.png" alt="The plan of a video" width="720" />

The pictures show made-up data. [See every page in the full guide.](docs/guides/how-to-use.md)

## What else it can do

- **Search YouTube**, narrow the results and save good videos with notes
- **Read comments** and find the questions viewers ask
- **Follow channels** and hear about new videos and changed titles
- **Plan** your videos in a calendar
- **Work without AI**, if you prefer to do it by hand

## What you need

|                                                                                                                       | Cost                          |
| --------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| A [YouTube key](docs/guides/youtube-key.md) from Google                                                               | Free, with 100 searches a day |
| An [AI](docs/guides/ai-providers.md): Groq, Gemini, DeepSeek, OpenRouter, Claude, OpenAI, Ollama or a similar service | Some are free to start        |

## Install

1. Install [Git](https://git-scm.com/downloads), [Node.js](https://nodejs.org) 22 or newer, [Rust](https://rustup.rs) and the [Tauri system requirements](https://v2.tauri.app/start/prerequisites/).
2. Run:

   ```sh
   git clone https://github.com/liaqateagle/OpenNiche.git
   cd OpenNiche
   npm install
   npm run app
   ```

The first start takes several minutes. The app then helps you connect YouTube and an AI.

Only want to look? Run `npm run demo` instead of `npm run app`. It opens in your browser with made-up data and needs no Rust and no keys.

## Your privacy

- Your research stays on your computer, and your keys are kept in its password store.
- There is no OpenNiche server, no account, no ads and no tracking.
- The app contacts only YouTube and the AI you choose.

Read more in [Privacy](PRIVACY.md) and [Terms](TERMS.md).

The app can also show its own estimates, such as which videos did better than usual. They are off until you turn them on, because YouTube has not approved them. [Read about the risk first.](docs/guides/how-to-use.md#estimates)

## Help build it

Ideas, bug reports, translations and code are welcome. Start with [Contributing](CONTRIBUTING.md) and the [plan](plan.md). Please report security problems [privately](SECURITY.md).

## Credits and license

OpenNiche learned from two MIT-licensed projects: [youtube-niche-finder](https://github.com/pandich93/youtube-niche-finder) by Fozil Umarov and [lev-mcp](https://github.com/m1kava/lev-mcp) by m1kava. See [third-party notices](THIRD_PARTY_NOTICES.md).

The license is [GPL-3.0](LICENSE): if you share a changed version, you must share its source code too.

OpenNiche is an independent project. It is not made, approved or sponsored by YouTube or Google.
