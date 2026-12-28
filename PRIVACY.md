# Privacy

OpenNiche runs on your computer. The project has no server, no accounts and no tracking, so its developers receive nothing about you.

## What is stored on your computer

- **Your research and settings**, in the app's data folder. Settings → My data shows where it is.
- **Details loaded from YouTube**, such as video titles and view counts, in the same folder.
- **Your keys**, in your system's password store: Windows Credential Manager, macOS Keychain or the Linux Secret Service. If you choose "only until I close the app", a key stays only in memory. Backups never contain keys or YouTube data. YouTube data is deleted after 30 days if it is not loaded again.

## What leaves your computer

- **To YouTube:** your YouTube key and your requests, such as a search. OpenNiche uses YouTube API Services, so the [YouTube Terms of Service](https://www.youtube.com/t/terms) and the [Google Privacy Policy](https://policies.google.com/privacy) apply.
- **To the AI provider you choose:** your key for that provider and the text needed for the task, such as video titles. Its own terms and privacy policy apply. On Gemini's free tier, Google may use what you send to improve its products, and people may review it. Ollama on your own computer sends nothing away.

Nothing is sent to an AI provider if you do not connect one.

The page **More tools** shows other apps from the maker of OpenNiche. It loads nothing from the internet and sends nothing. If you press **See the offer**, the website opens in your browser and has its own privacy policy.

- **To an AI assistant, only if you allow it:** Settings → App can let an assistant on your computer, such as Claude Desktop, use OpenNiche. It is off at first. The assistant can read your niches, topics and loaded videos, and its provider then receives what it reads. It cannot read your keys.

The browser extension sends only the ID or handle of the page you choose, and only to the app on your computer.

## Deleting your data

Settings → My data → **Delete everything** removes your research, settings and keys from this computer. It does not remove backups that you saved yourself, or what YouTube or an AI provider keeps. You can delete a key itself in the Google Cloud console or on the AI provider's website.

## Changes

Changes to this page are visible in the project's history. For questions, open an issue on GitHub.
