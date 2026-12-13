# Contributing to campus-agent

Thanks for stopping by! This is a student project (Guangdong University of Technology, Automation), built in public while learning AI application development. Contributions, issues, and questions are all welcome.

## Run it first

Demo mode looks up official campus links, checks the current time and evaluates basic arithmetic without an API key:

```bash
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Open http://localhost:8000 for the chat UI, http://localhost:8000/docs for the API.

## Run the tests

```bash
pip install -r requirements-dev.txt
python -m pytest -q
node --test "tests/*.test.mjs"
```

CI runs both suites with Python 3.13 and Node.js 24 on pushes to main and on pull requests.

## Good first contributions

- **Add a university or campus resource** in the corresponding `app/schools_*.json` file. Give each university a distinct ID, Chinese and English names, a region and common aliases. Include official HTTPS homepage and library links for each university. Add a test when introducing a new kind of lookup.
- **Add a tool** by registering a plain Python function and its parameter schema in `app/tools.py` (`TOOLS`). Keep tools side-effect free and add a test.
- **Improve the web UI** — `static/index.html` is a single file with no build step. Keep it that way.
- **Docs** — clearer setup notes, translations, or a screenshot/GIF for the README.
- **Bug reports** — include the exact message you sent, whether you were in demo or live mode, and what you expected.

## Ground rules

- Keep the demo mode working without an API key; it's how most people first try the project.
- No `eval`/`exec` on user input. The calculator parses an AST with size limits — follow that pattern for anything that evaluates expressions.
- Small, focused pull requests with a test where it makes sense.
