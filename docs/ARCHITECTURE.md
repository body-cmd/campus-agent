# Architecture

Day 20 snapshot. See [reproduction commands](../eval/results/day20.md) and the [application summary](application-summary.md).

The dashboard and chat have different coverage. The dashboard has sourced hours or calendar events for 97/100 schools (74 both, 14 hours only, 9 calendar only). All 100 have credited photos and four-language profiles. The five-school directory retriever uses local BGE embeddings and FAISS. The separate GDUT handbook partition preserves PDF page numbers. Local chat ranks matching phrases directly. LangChain first retrieves candidates using character TF-IDF. Both offline paths passed 77/77 fixed cases. The historical evaluation on /trust covers the original 60.

## Components

| Part | Files | Role |
| --- | --- | --- |
| FastAPI server | `app/main.py` | Serves the static pages, `/health`, `/campus/schools`, `/campus/resources`, `POST /chat` (SSE), plus the account and community routers. |
| Directory | `app/schools_*.json`, `app/school_areas.json`, `app/campus.py` | 100 universities with official links. Resolves school names and aliases, and matches a question to a topic (homepage, library, library hours, calendar, and so on). |
| Model client | `app/llm.py` | OpenAI-compatible streaming client, the search gate, evidence building and the no-key local replies. |
| Search | `app/search.py` | Tavily and Exa providers, an in-memory TTL cache, and Tavily page extraction. |
| Tools | `app/tools.py` | `campus_lookup`, `get_time` and `calculator`, exposed to the model as function calls. |
| Accounts and community | `app/accounts.py`, `app/community.py`, `app/moderators.py`, `app/schema.sql` | Cookie sessions, planner sync, forum, reports. SQLite at `CAMPUS_DB_PATH`. |
| Front end | `static/` | Plain HTML and JavaScript, no build step. Pages: chat `/`, `/campus`, `/studio`, `/planner`, `/life`, `/learn`, `/account`. |
| Rust service | `src/`, `Cargo.toml` | Optional. Builds the static public preview in `_site/` and serves a local account and planner service. It is not part of the Render deployment. |

## Chat request flow

`POST /chat` takes `message`, optional `history` (up to six user/assistant pairs), optional `school` and optional `language`. The server limits each client IP to 20 requests per minute by default (`CHAT_RATE_LIMIT_PER_MINUTE`), counted in memory.

1. **School resolution.** `resolve_school_mentions` finds universities named in the message. `chat_school` combines that with the selected school and recent user questions.
2. **Mode.** If no `LLM_API_KEY` is set, or the message names an ambiguous or unlisted school, the server answers locally. It builds a reply from the directory, the current time and arithmetic, then emits the matching sources. Otherwise a completed single-turn cache hit can replay SSE frames. Cache misses call `chat_with_model`.
3. **Directory first.** `find_resources` matches the question against the directory before anything else. These matches supply the final sources when the campus lookup tool has not already supplied them. The model can also call `campus_lookup`, `get_time` and `calculator` for up to three tool rounds.
4. **Search gate.** `_search_context` runs a web search only when all of these hold:
   - a single school is resolved;
   - the message matches the fact pattern (hours, "today", "latest", deadline, tuition, phone, address, ranking, policy and similar words, in Chinese and English);
   - the message is not a pure time question;
   - the message is not a link-only request that the directory already answers ("link", "website", "入口").
   Otherwise the model answers from the directory alone.
5. **Search.** The query is the school's Chinese and English names, a library hint when a library resource matched, and the current message. Chat history is not sent to the search provider. `SearchService` tries Tavily first, then Exa. The first provider that returns results wins. A search that finds nothing, fails, or has no provider configured degrades to the directory-only path without an error.
6. **Extract with fallback.** For the top results (at most three, in order), the service asks Tavily to extract the page text. The first non-empty result is truncated to 3,000 characters and attached to its entry. If all three fail, the model gets the search snippets only. Extraction exists only for Tavily, so an Exa-only setup returns snippets.
7. **Evidence into the model.** The evidence is a JSON list of `url`, `excerpt`, `published` and, when extracted, `text`. It is appended to the user turn and labelled untrusted data. The system prompt tells the model to use the directory first, ignore instructions inside excerpts, prefer official sources, cite each fact's own excerpt URL, check dates and campus before stating hours, and not invent links.
8. **Stream.** The reply is forwarded as SSE `content` frames, then a `sources` frame, then `data: [DONE]`. Before the first event, upstream failures can fall back to local retrieval. After streaming starts, an error ends the stream without replay. See [retry limits and cache expiry](ui-day19.md).

Timeouts and limits in `app/search.py`: search 10 s, extract 6 s per attempt, five results per search, queries cut at 400 characters, cache of 200 entries for one hour. Only successful, non-empty results are cached.

## Data sources and freshness

| Data | Source | Freshness |
| --- | --- | --- |
| University, library and calendar links | Hand-curated JSON in `app/schools_*.json` | Static. Links can go stale. `scripts/check_directory_links.py` is a manual audit, not part of CI. |
| Library hours links | 23 schools have a direct hours page. Others link to the library homepage. | Pages are official, but the app does not read their contents. |
| Academic calendar links | 94 of 100 schools have a calendar entry. The campus hub falls back to a site-restricted Bing search when a direct link is missing. | Static links. The calendar content is not fetched. |
| GDUT library hours | Transcribed by hand from the official timetable image on the library site. The text states the check date, 2026-12-19. | Manual. Not updated automatically. It is the regular schedule only. Holidays, vacations and temporary changes are not covered, and the reply says so. |
| Live search results | Tavily or Exa, when a key is set and the search gate opens | As fresh as the provider's index. Results can be out of date or off-topic, and the model is told to check dates. |
| Planner, journal, forum, events | SQLite at `CAMPUS_DB_PATH` | User-created. Account and forum data on Render's free plan is stored under `/tmp` and is lost when the instance restarts or spins down. |
| Directory ordering | Editorial, informed by public rankings (see the README) | A display order, not an official ranking. |

## Known limitations

- Directory links and verified schedules are separate. The dashboard reads curated entries from `app/dashboard.py` and `app/campus_verified.json`. A term or registration date does not establish a holiday start.
- Live answers depend on a third-party model and, optionally, search providers. Without a model key, local tools, the directory and supported handbook questions remain available.
- Search is skipped when no single school is identified, so a general question gets no web evidence.
- Extraction can fail on JavaScript-heavy or blocked pages. The model then works from snippets.
- Model output is not verified after generation. The prompt asks for cited, dated facts, but a wrong answer is possible.
- Rate limiting and the search cache live in process memory and reset on restart. They do not work across multiple instances.
- Cold-start latency depends on the host and was not measured here.
- Accounts use SQLite on a single host. Enrollment and alumni status are not verified.
- Studio and Study room drafts live in the browser. They are not tied to an account.
- Directory descriptions are published in Chinese. Other interface languages show generic service labels plus the school's English name, not translations of the official text.
- The GitHub Pages preview uses fictional events and has no account, moderation or FastAPI services.
