"""Short-lived launch grants and strict separation from the Notebook origin."""

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from urllib.parse import urlsplit

from fastapi import HTTPException, Request
from studio.db import DATA_DIR


def secret():
    import tempfile

    path = DATA_DIR / 'notebook-access.key'
    if not path.exists():
        descriptor, temporary = tempfile.mkstemp(dir=DATA_DIR)
        try:
            with os.fdopen(descriptor, 'wb') as stream:
                stream.write(secrets.token_bytes(32))
                stream.flush()
                os.fsync(stream.fileno())
            try:
                os.link(temporary, path)
            except FileExistsError:
                pass
        finally:
            os.unlink(temporary)
    value = path.read_bytes()
    if len(value) != 32:
        raise RuntimeError('Invalid notebook access key')
    return value


def sign(payload):
    value = base64.urlsafe_b64encode(json.dumps(payload).encode()).decode().rstrip('=')
    signature = hmac.new(secret(), value.encode(), hashlib.sha256).hexdigest()
    return f'{value}.{signature}'


def verify(value):
    try:
        payload, signature = value.split('.')
        expected = hmac.new(secret(), payload.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(signature, expected):
            raise ValueError('Invalid grant')
        data = json.loads(base64.urlsafe_b64decode(payload + '=' * (-len(payload) % 4)))
        if data['expires'] < time.time():
            raise ValueError('Expired grant')
        return data
    except (ValueError, KeyError, TypeError) as error:
        raise ValueError('Invalid or expired notebook grant') from error


def browser_origin(request):
    return public_origin(request.headers, request.url.scheme, request.url.netloc)


def public_origin(headers, scheme, host):
    scheme = headers.get('x-forwarded-proto', scheme).split(',')[0].strip()
    host = (
        headers.get('x-forwarded-host', headers.get('host', host)).split(',')[0].strip()
    )
    return f'{scheme}://{host}'


def same_origin(headers, scheme, host, origin):
    if origin == public_origin(headers, scheme, host):
        return True
    # Codespaces rewrites only the target's own Origin to its local HTTP endpoint.
    # Foreign origins retain their original host and must never match this alias.
    transport_host = headers.get('host', host)
    return bool(headers.get('x-forwarded-host')) and origin in {
        f'http://{transport_host}',
        f'https://{transport_host}',
    }


def notebook_origin(studio_origin):
    configured = os.environ.get('STUDIO_NOTEBOOK_ORIGIN')
    if configured:
        return configured.rstrip('/')
    parsed = urlsplit(studio_origin)
    port = os.environ.get('STUDIO_NOTEBOOK_PORT', '3002')
    if parsed.hostname.endswith('.app.github.dev'):
        stem = parsed.hostname.rsplit('-', 1)[0]
        return f'https://{stem}-{port}.app.github.dev'
    return f'{parsed.scheme}://{parsed.hostname}:{port}'


async def separate_notebook_origin(request: Request, call_next):
    origin = request.headers.get('origin')
    cross_site = request.headers.get('sec-fetch-site') == 'cross-site'
    if request.url.path.startswith('/api/') and (
        cross_site
        or (
            origin
            and not same_origin(
                request.headers, request.url.scheme, request.url.netloc, origin
            )
        )
    ):
        from fastapi.responses import JSONResponse

        return JSONResponse(
            {'detail': 'Cross-origin Studio API access is forbidden'}, status_code=403
        )
    return await call_next(request)


def grant(request, record):
    origin = browser_origin(request)
    if origin == notebook_origin(origin):
        raise HTTPException(503, 'Notebook requires a separate browser origin')
    token = sign(
        {
            'project': record.parent_id,
            'notebook': record.id,
            'origin': origin,
            'expires': time.time() + 60,
            'nonce': secrets.token_urlsafe(24),
        }
    )
    return {
        'url': f'{notebook_origin(origin)}/launch?ticket={token}',
        'origin': notebook_origin(origin),
    }
