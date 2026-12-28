# Choose an AI provider

OpenNiche works without AI: you can search, filter, save and plan. An AI adds suggested searches, niches, topics, viewer questions, briefs and titles.

| Provider                                            | Cost                  | Good to know                                                                                   |
| --------------------------------------------------- | --------------------- | ---------------------------------------------------------------------------------------------- |
| [Groq](https://console.groq.com/keys)               | Free plan with limits | Quick to start. The free plan reads fewer videos at once                                       |
| [Gemini](https://aistudio.google.com/apikey)        | Free tier with limits | On the free tier, Google may use what you send to improve its products, and people may read it |
| [DeepSeek](https://platform.deepseek.com/api_keys)  | Paid                  |                                                                                                |
| [OpenRouter](https://openrouter.ai/settings/keys)   | Depends on the model  | One key for many companies                                                                     |
| [Claude](https://platform.claude.com/settings/keys) | Paid                  | Not part of a Claude app subscription                                                          |
| [OpenAI](https://platform.openai.com/api-keys)      | Paid                  | Not part of a ChatGPT subscription                                                             |
| [Ollama](https://ollama.com/download)               | Free                  | Runs on your computer. Nothing is sent away                                                    |
| Other                                               |                       | Any service that works like OpenAI's                                                           |

1. Open **Settings → AI** and choose a provider.
2. Paste its key and press **Connect**.
3. Choose a model from the list and press **Use this model**.
4. Under **Does it work well?**, press **Test it**. It uses made-up videos and shows if the model can do the work.

Prices and free limits change. Check them on the provider's website.

## Ollama

1. Install Ollama and download a model, for example with `ollama pull` and a model name from its website.
2. In OpenNiche, choose Ollama and press **Connect**. The normal address is `http://localhost:11434/v1`.
3. Many models read only about 4,000 tokens by default and skip the rest without a warning. OpenNiche therefore sends fewer videos to Ollama.
4. If answers take long, raise the longest wait in **Settings → AI**.

Small models often answer in the wrong form or miss the point. If the test fails, try a larger model.
