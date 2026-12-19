import logging

# Uvicorn only configures its own loggers; without this the INFO diagnostics
# from app.* would be dropped. Output goes to stderr, which Render captures.
_log = logging.getLogger("app")
if not _log.handlers:
    _handler = logging.StreamHandler()
    _handler.setFormatter(logging.Formatter("%(levelname)s %(name)s: %(message)s"))
    _log.addHandler(_handler)
    _log.setLevel(logging.INFO)
