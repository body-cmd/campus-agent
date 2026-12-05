"""Modal first run for campus-agent — DRAFT, not yet tested live.

Uses the $1 unlocked credit on the body-cmd Starter workspace (no card on
file, so nothing can be charged beyond the $1). Demo mode only: no API key,
no Modal Model API (that bills per token from the first call and is NOT
covered by the $1).

Step 1:  modal run modal_app.py::test_demo   (one-off, auto-stops)
Step 2:  modal serve modal_app.py            (temporary endpoint, Ctrl+C stops it)
Do NOT `modal deploy` and leave it running: ~$0.05+/hr for 1 vCPU + 1GB
burns $1 in under a day.
"""

import modal

app = modal.App("campus-agent-demo")

image = (
    modal.Image.debian_slim(python_version="3.12")
    .pip_install(
        "fastapi==0.165.0",
        "uvicorn[standard]==0.34.0",
        "httpx==0.28.1",
        "python-dotenv==1.0.1",
    )
    .add_local_dir(".", remote_path="/root/campus-agent")
)


@app.function(image=image)
def test_demo() -> str:
    """One-off cloud check: run the demo tool calls, then exit."""
    import sys

    sys.path.insert(0, "/root/campus-agent")
    from app.llm import demo_reply

    return demo_reply("现在几点了？再算 128*46")


@app.function(image=image)
@modal.asgi_app()
def fastapi_app():
    """Temporary web endpoint for /health and POST /chat (demo mode)."""
    import sys

    sys.path.insert(0, "/root/campus-agent")
    from app.main import app as fastapi_app

    return fastapi_app
