<div align="center">

<img src="public/icon.svg" alt="" width="88" />

# OpenNiche: free YouTube niche finder and video idea tool

**Find a YouTube niche, get video ideas from real videos, and write the plan and script for your next video.**

Free and open source, for Windows, macOS and Linux.

[![CI](https://github.com/liaqateagle/OpenNiche/actions/workflows/ci.yml/badge.svg)](https://github.com/liaqateagle/OpenNiche/actions/workflows/ci.yml)
[![License: GPL-3.0](https://img.shields.io/badge/license-GPL--3.0-0b6b5d)](LICENSE)

[Website](https://liaqateagle.github.io/OpenNiche/) · [How to use it](docs/guides/how-to-use.md) · [Install](#install) · [All guides](docs/guides/README.md) · [More tools](#turn-your-plan-into-a-video) · [Report a problem](https://github.com/liaqateagle/OpenNiche/issues)

<img src="docs/images/home.png" alt="The Home page shows the videos you are working on and what to do next" width="820" />

</div>

> **New:** version 0.1.0 is the first release. [Download it for Windows](https://github.com/liaqateagle/OpenNiche/releases/latest), or [build it yourself](#macos-and-linux) on macOS and Linux.

## What is OpenNiche?

OpenNiche is a free, open source desktop app for YouTube creators. It helps with the three hardest questions: **What should my channel be about? What should I film next? What do I say in the video?**

You type a subject you like, or paste the link of your channel. OpenNiche searches YouTube through the official YouTube Data API, and an AI of your choice sorts the videos it finds into small, clear niches. Every niche and every idea shows the real videos behind it, so you can look for yourself and do not have to trust the AI blindly.

There is no subscription and no account. You use your own free YouTube key and your own AI key, and your research stays on your computer.

### Who is it for?

- **New creators** who do not know what their channel should be about
- **Creators with a channel** who have run out of video ideas
- **Faceless channels** that need subjects which work without showing a face
- **People who make videos in other languages**, who want to see what works in one language and is missing in theirs
- **Anyone doing YouTube research** who wants to search, sort, compare and save videos in one place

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

## Features

### YouTube niche research

- Start from an interest, or from a channel you already have
- Say who should watch, the language and country, your time, your budget, and if you want to show your face
- See who watches each niche, why it may suit you, what could be difficult and what the app does not know
- Compare niches side by side, join them, or look deeper into one
- Choose the searches yourself if you want full control

### Video ideas

- Get 10 ideas for your niche, each with an angle, a first sentence, steps and the videos behind it
- Find the questions viewers ask in the comments, and turn them into videos
- Check if your idea is similar to videos you already loaded
- Compare a subject in two languages
- Keep all ideas on one board, from idea to published

### Video planning and scripts

- Go step by step through title, plan, script, a last check and what you learned
- Get title suggestions, a first plan and a first script from the AI, then make them your own
- Check the title, description, tags and first 30 seconds with simple rules
- Plan your videos in a calendar with reminders, and save it for your phone or Google Calendar
- Paste the text of a good video and learn how it is built

### YouTube search and channels

- Search by date, length, country and language, then narrow the results by views, subscribers or channel age
- Save videos with folders, notes and labels, and export them as a table (CSV)
- Follow channels and searches, and hear about new videos and changed titles
- Compare up to 5 channels
- Turn on estimates to see which videos did better than usual for their channel. They are off at first. [Read about the risk](docs/guides/how-to-use.md#estimates)

### Your choice of AI

- Works with **Groq, Gemini, DeepSeek, OpenRouter, Claude, OpenAI and Ollama**, or another service that works like OpenAI's
- With **Ollama**, the AI runs on your own computer
- Searching, saving and planning also work **without any AI**
- An assistant such as Claude Desktop can use your research through MCP, if you allow it

## What you need

|                                                                                                                       | Cost                          |
| --------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| A [YouTube key](docs/guides/youtube-key.md) from Google                                                               | Free, with 100 searches a day |
| An [AI](docs/guides/ai-providers.md): Groq, Gemini, DeepSeek, OpenRouter, Claude, OpenAI, Ollama or a similar service | Some are free to start        |

## Install

### Windows

1. Open the [latest release](https://github.com/liaqateagle/OpenNiche/releases/latest) and download the file that ends in `-setup.exe`.
2. Open the file and follow the steps.

Windows may warn you, because the installer is not signed yet. [What to do then](docs/guides/problems.md#windows-warns-about-the-installer).

The app then helps you connect YouTube and an AI.

### macOS and Linux

There is no ready-made installer, so you build the app on your own computer. This also works on Windows.

1. Install [Git](https://git-scm.com/downloads), [Node.js](https://nodejs.org) 22 or newer, [Rust](https://rustup.rs) and the [Tauri system requirements](https://v2.tauri.app/start/prerequisites/).
2. Run:

   ```sh
   git clone https://github.com/liaqateagle/OpenNiche.git
   cd OpenNiche
   npm install
   npm run tauri build
   ```

3. Find the installer in `src-tauri/target/release/bundle` and open it.

This takes several minutes. To start the app without an installer, run `npm run app`.

Only want to look? Run `npm run demo` after `npm install`. It opens in your browser with made-up data and needs no Rust and no keys.

## Turn your plan into a video

OpenNiche helps you decide what to make. These other apps from the same maker help you make it:

| For                | App                                              | What it does                                                              |
| ------------------ | ------------------------------------------------ | ------------------------------------------------------------------------- |
| The voice          | **[Musa TTS](https://musatts.com/offer)**        | Turns your script into a natural voice on your own computer               |
| The video          | **[Vid Optimus](https://vidoptimus.com/offer)**  | Turns your script into a finished video with pictures, voice and captions |
| Shorts             | **[ClipSonic](https://clipsonic.app/offer)**     | Finds the best moments in a long video and makes Shorts with captions     |
| Text and subtitles | **[ScribeForge](https://scribeforge.app/offer)** | Turns speech into text and subtitles in more than 100 languages           |

They are separate apps for Windows and Mac. All of them can be tried for free, and the full versions cost money. OpenNiche is free and works without them.

## Your privacy

- Your research stays on your computer, and your keys are kept in its password store.
- There is no OpenNiche server, no account and no tracking.
- The only promotion is one page, **More tools**, about our other apps. It loads nothing from the internet.
- The app contacts only YouTube and the AI you choose.

Read more in [Privacy](PRIVACY.md) and [Terms](TERMS.md).

## Common questions

### Is OpenNiche really free?

Yes. The app is free and open source. YouTube gives you 100 free searches a day. Some AI companies, such as Groq and Gemini, are free up to a limit. Others cost money, and you pay them directly.

### How do I find a good YouTube niche?

Start with a subject you know or like, and make it smaller. "Cooking" is too wide. "Cheap dinners for students" is a niche. Then look at real videos: if small channels get many views, people want more of it. OpenNiche collects these videos for you. It cannot promise success, because that depends on your videos.

### Can I use it for a faceless YouTube channel?

Yes. Open **More about me** and choose **Without showing my face**. The niches and ideas then take this into account.

### Do I need to know how to code?

Not on Windows: download the installer and follow the steps. On macOS and Linux you type a few commands to build the app.

### Why do I need my own YouTube key?

The key lets the app search YouTube in your name, with your own free daily limit. It takes about 5 minutes to get one. [Follow the steps.](docs/guides/youtube-key.md)

### Does it work in other languages?

You can search for videos in other languages, and the AI writes video titles and scripts in the language of your channel. The menus and explanations are in English for now.

### Does it download or upload videos?

No. It only reads information about videos through YouTube's official API. You film and upload your videos yourself.

### Something does not work. What now?

Read [When something goes wrong](docs/guides/problems.md), or [open an issue](https://github.com/liaqateagle/OpenNiche/issues).

## Built with

[Tauri 2](https://tauri.app), Rust, React, TypeScript and SQLite. The app is small: the Windows installer is about 5 MB.

## Help build it

Ideas, bug reports, translations and code are welcome. Start with [Contributing](CONTRIBUTING.md) and the [plan](plan.md). Please report security problems [privately](SECURITY.md).

## Credits and license

OpenNiche learned from two MIT-licensed projects: [youtube-niche-finder](https://github.com/pandich93/youtube-niche-finder) by Fozil Umarov and [lev-mcp](https://github.com/m1kava/lev-mcp) by m1kava. See [third-party notices](THIRD_PARTY_NOTICES.md).

The license is [GPL-3.0](LICENSE): if you share a changed version, you must share its source code too.

OpenNiche is an independent project. It is not made, approved or sponsored by YouTube or Google.
