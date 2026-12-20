from fastapi.testclient import TestClient

from app.main import app


def test_favicon_request_is_answered_without_an_error_status():
    with TestClient(app) as client:
        response = client.get("/favicon.ico")
    assert response.status_code == 204
    assert response.content == b""
