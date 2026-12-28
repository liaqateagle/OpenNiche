# Study: loading data from YouTube

Read: `infrastructure/youtube/client.py`, `application/collecting.py` and `application/freshness.py` in youtube-niche-finder, and `src/youtube.js` in lev-mcp.

|        | What they do                                                                   | Our decision                                                       |
| ------ | ------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Keep   | Read a channel through its uploads list, which costs no search                 | Same                                                               |
| Keep   | Count quota before each attempt, give it back only when the request never left | Same                                                               |
| Keep   | Refresh after 25 days                                                          | Same, for items the user's work depends on                         |
| Change | Store a missing view count as 0                                                | Unknown stays unknown                                              |
| Change | Never delete old data, only mark it                                            | Delete at 30 days, as YouTube's policy asks                        |
| Change | A problem on a later page loses the search                                     | Keep the pages that worked, and save the search before the details |
| Change | lev-mcp counts a search as 100 units                                           | Searches have their own limit of 100 a day                         |
| Drop   | Trending charts, RSS and several users                                         | Not in the plan                                                    |

## Decisions

- Raw answers from YouTube are read in Rust, because the database is there. Zod checks what Rust sends to the UI.
- The same search with the same filters is used again for 24 hours. "Last 7 days" counts as the same filter all day.
- Backups, also the automatic ones, leave out YouTube data. A file cannot follow the 30-day rule.
- `commentThreads.list` is not allowed until Phase 7 needs it.
- A strange answer without a list is an error. It never counts as "all these videos were deleted".
- `/c/name` links are refused with an explanation, because the API cannot look them up.
