# Study: talking to AI providers

Read: `application/llm_gateway.py` and `infrastructure/llm/` in youtube-niche-finder.

|        | What they do                                                                    | Our decision                                                             |
| ------ | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Keep   | Ask for JSON, and try once more without the JSON option when a model refuses it | Same                                                                     |
| Keep   | Find the JSON inside a talkative answer                                         | Same, also after `<think>` text                                          |
| Change | Every failure becomes "no answer", and the reason is only in a log              | One clear message for each problem, with the waiting time                |
| Change | A wrong answer is thrown away                                                   | The model sees the problem and may repair it once                        |
| Change | Only OpenRouter and Ollama                                                      | Eight choices, with Claude in its own format                             |
| Drop   | Daily budget in dollars                                                         | Prices differ and change. We show tokens; limits are set at the provider |
| Drop   | Cache of AI answers                                                             | Results are saved in the research itself                                 |

## Decisions

- **Refs, not IDs.** The AI sees `v1`, `v2`. Models copy these correctly, and anything else is removed. An idea without real evidence is removed too.
- **No numbers.** The AI never gets view counts. Sentences with views, income, percentages or scores are removed from its explanations. The word list knows English; other languages rely on the prompt and on symbols such as `$` and `%`.
- **Untrusted titles.** They go in a marked block that a title cannot close. The sample includes a title that tries to give orders.
- **Wrong form.** Plain JSON mode with the schema in the prompt works with every OpenAI-style provider. Claude gets the schema as a strict format.
- **Size.** Groq's free plan and local models can read little, so they get fewer videos. The result says how many were used.
- **Log.** `ai_runs` keeps provider, model, task, time and tokens. Never the text.
