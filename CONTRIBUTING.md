# Contributing

Thank you for helping. Bug reports, ideas, documentation, translations and code are all welcome.

## Before you start

- For a small fix, open a pull request.
- For a new feature, open an issue first. [plan.md](plan.md) lists what is planned, what is out of scope and why.

## Set up

Install the tools and get the code as in [macOS and Linux](README.md#macos-and-linux) in the README. Start the app with `npm run app`. Before you open a pull request, run:

```sh
npm run check
```

For work on the screens, `npm run demo` opens the app in your browser with made-up data. It needs no keys and no Rust.

The check command runs the type check, linters, format checks and all tests. Tests use fake data, so you do not need any keys.

## Rules for code

- Never commit an API key, and never log one or put one in an error message.
- Only Rust code reads keys or contacts YouTube and AI providers.
- Read YouTube data only through the official API. No scraping and no video downloads.
- Put logic in `src/core/`, which must not import React.
- Put visible text in `src/locales/en.json`, not in components.
- Do not edit a database migration that has been released. Add a new one.
- Add a test when you fix a bug or add behaviour.
- If you copy or translate code from another project, check its license and add it to [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Translations

All texts are in `src/locales/en.json`. To add a language, open an issue first: the language also has to be added to `src/app/i18n.ts`, `src/core/backend.ts` and `src-tauri/src/settings.rs`. Keep the names in `{{…}}` as they are. The layout already supports right-to-left languages.

## Prompts

Prompts are plain text in `prompts/`. Raise the `version` when you change one, try it with **Settings → AI → Does it work well?**, and say in your pull request which models you tested.

## License of your work

By contributing, you agree that your work is shared under [GPL-3.0](LICENSE).
