# Study: keys and setup

Read: `.env.example` and `docs/self-hosting.md` in youtube-niche-finder, and `src/set-key.js` in lev-mcp.

|        | What they do                                                                | Our decision                                 |
| ------ | --------------------------------------------------------------------------- | -------------------------------------------- |
| Keep   | lev-mcp tests the key with a 1-unit request and saves it only when it works | Same                                         |
| Change | lev-mcp puts the key in the URL and shows Google's error text               | Key in a header; our own text for each error |
| Change | Both keep the key in a plain file                                           | The system's password store                  |
| Change | The main project needs a text file with many options                        | A few steps on screen                        |
| Drop   | Options for servers, workers and several users                              | Not needed on one computer                   |

## What the real services answer to a wrong key (28 December 2026)

| Service                                             | Answer                                       |
| --------------------------------------------------- | -------------------------------------------- |
| YouTube                                             | 400, `details[].reason` is `API_KEY_INVALID` |
| Gemini                                              | 400 without a reason, not 401                |
| Groq, DeepSeek, OpenRouter (`/key`), Claude, OpenAI | 401                                          |

- OpenAI and DeepSeek repeat part of the key in the error text, so we never show or log it.
- OpenRouter's model list is public. Only `/key` shows whether a key works.
- Other YouTube refusals (API not enabled, restricted key, quota finished) are tested with made-up answers based on Google's reason names. They still need a check with real keys.
