# Contributing to campus-agent

Thanks for stopping by! This is a student project (Guangdong University of Technology, Automation), built in public while learning AI application development. Contributions, issues, and questions are all welcome.

## Run it first

No API key needed — demo mode exercises the full tool-calling path with canned model replies:

```bash
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Open http://localhost:8000 for the chat UI, http://localhost:8000/docs for the API.

## Run the tests

```bash
pip install -r requirements-dev.txt
python -m pytest -q
```

CI runs the same suite on every push.

## Good first contributions

- **Add a campus tool** — tools live in `app/tools.py`. A tool is a plain Python function plus an OpenAI-style schema in `TOOL_SCHEMAS`, registered in `TOOL_FUNCTIONS`. Ideas: deadline countdown, GPA calculator, unit conversion. Keep tools deterministic and side-effect free, and add a test.
- **Improve the web UI** — `static/index.html` is a single file with no build step. Keep it that way.
- **Docs** — clearer setup notes, translations, or a screenshot/GIF for the README.
- **Bug reports** — include the exact message you sent, whether you were in demo or live mode, and what you expected.

## Ground rules

- Keep the demo mode working without an API key; it's how most people first try the project.
- No `eval`/`exec` on user input. The calculator parses an AST with size limits — follow that pattern for anything that evaluates expressions.
- Small, focused pull requests with a test where it makes sense.
