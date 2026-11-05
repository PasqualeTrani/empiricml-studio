"""Browser origins include ports and retain forwarded HTTPS in Codespaces."""

import asyncio

from starlette.requests import Request
from studio.notebook_access import (
    browser_origin,
    notebook_origin,
    separate_notebook_origin,
)


def request(origin, host='localhost:3000', protocol='http'):
    headers = [(b'host', host.encode()), (b'x-forwarded-proto', protocol.encode())]
    if origin:
        headers.append((b'origin', origin.encode()))
    return Request(
        {
            'type': 'http',
            'scheme': 'http',
            'path': '/api/v1/projects',
            'headers': headers,
            'server': ('127.0.0.1', 8000),
            'query_string': b'',
            'method': 'POST',
        }
    )


def test_local_ports_and_codespaces_https_are_preserved(monkeypatch):
    monkeypatch.delenv('STUDIO_NOTEBOOK_ORIGIN', raising=False)
    monkeypatch.setenv('STUDIO_NOTEBOOK_PORT', '3002')
    assert browser_origin(request('http://localhost:3000')) == 'http://localhost:3000'
    forwarded = request(
        'https://example-3000.app.github.dev', 'example-3000.app.github.dev', 'https'
    )
    assert browser_origin(forwarded) == 'https://example-3000.app.github.dev'
    assert (
        notebook_origin(browser_origin(forwarded))
        == 'https://example-3002.app.github.dev'
    )


def test_studio_accepts_its_own_origin_and_rejects_notebook_requests():
    async def next_handler(incoming):
        return 'accepted'

    assert (
        asyncio.run(
            separate_notebook_origin(request('http://localhost:3000'), next_handler)
        )
        == 'accepted'
    )
    rejected = asyncio.run(
        separate_notebook_origin(request('http://localhost:3002'), next_handler)
    )
    assert rejected.status_code == 403


def test_codespaces_rewritten_origin_preserves_public_host_and_separation():
    incoming = request('http://localhost:3001', 'localhost:3001', 'https')
    incoming.scope['headers'].append(
        (b'x-forwarded-host', b'example-3001.app.github.dev')
    )
    assert browser_origin(incoming) == 'https://example-3001.app.github.dev'

    async def next_handler(_):
        return 'accepted'

    assert asyncio.run(separate_notebook_origin(incoming, next_handler)) == 'accepted'
    for origin in ['https://example-3003.app.github.dev', 'http://localhost:3003']:
        other = request(origin, 'localhost:3001', 'https')
        other.scope['headers'].append(
            (b'x-forwarded-host', b'example-3001.app.github.dev')
        )
        assert (
            asyncio.run(separate_notebook_origin(other, next_handler)).status_code
            == 403
        )
