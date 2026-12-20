import pytest
from fastapi.testclient import TestClient

from app import main


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(main, "CHAT_RATE_LIMIT_PER_MINUTE", 2)
    main.reset_chat_rate_limit()
    with TestClient(main.app) as test_client:
        yield test_client
    main.reset_chat_rate_limit()


def _ask(client, headers):
    return client.post("/chat", json={"message": "算一下 1+1"}, headers=headers).status_code


def test_rate_limit_keys_on_cloudflare_client_ip_behind_rotating_proxies(client):
    codes = [
        _ask(client, {"cf-connecting-ip": "203.0.113.7", "x-forwarded-for": f"203.0.113.7, 172.68.0.{hop}, 10.0.0.{hop}"})
        for hop in range(3)
    ]
    assert codes == [200, 200, 429]


def test_rate_limit_separates_clients_sharing_a_proxy_hop(client):
    proxy = "203.0.113.200, 172.68.1.1, 10.0.0.1"
    assert _ask(client, {"cf-connecting-ip": "198.51.100.1", "x-forwarded-for": proxy}) == 200
    assert _ask(client, {"cf-connecting-ip": "198.51.100.1", "x-forwarded-for": proxy}) == 200
    assert _ask(client, {"cf-connecting-ip": "198.51.100.2", "x-forwarded-for": proxy}) == 200


def test_rate_limit_without_cloudflare_ignores_client_written_forwarded_entries(client):
    assert _ask(client, {"x-forwarded-for": "1.1.1.1, 192.0.2.9"}) == 200
    assert _ask(client, {"x-forwarded-for": "2.2.2.2, 192.0.2.9"}) == 200
    assert _ask(client, {"x-forwarded-for": "3.3.3.3, 192.0.2.9"}) == 429
