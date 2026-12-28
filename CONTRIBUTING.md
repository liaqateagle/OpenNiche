# Contributing

Thank you for helping. Bug reports, ideas, documentation, translations and code are all welcome.

## Before you start

- For a small fix, open a pull request.
- For a new feature, open an issue first. [plan.md](plan.md) lists what is planned, what is out of scope and why.

## Set up

Follow "Run it from source" in the [README](README.md). Before you open a pull request, run:

```sh
npm run check
```

It runs the type check, linters, format checks and all tests. Tests use fake data, so you do not need any keys.

## Rules for code

- Never commit an API key, and never log one or put one in an error message.
- Only Rust code reads keys or contacts YouTube and AI providers.
- Read YouTube data only through the official API. No scraping and no video downloads.
- Put logic in `src/core/`, which must not import React.
- Put visible text in `src/locales/en.json`, not in components.
- Do not edit a database migration that has been released. Add a new one.
- Add a test when you fix a bug or add behaviour.
- If you copy or translate code from another project, check its license and add it to [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License of your work

By contributing, you agree that your work is shared under [GPL-3.0](LICENSE).
