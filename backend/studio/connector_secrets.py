"""Encrypt credentials at rest; public records never contain secret values."""

import fcntl
import json
import os

from cryptography.fernet import Fernet, InvalidToken
from studio.db import DATA_DIR


def cipher():
    path = DATA_DIR / 'connector.key'
    descriptor = os.open(path, os.O_RDWR | os.O_CREAT, 0o600)
    with os.fdopen(descriptor, 'r+b') as handle:
        fcntl.flock(handle, fcntl.LOCK_EX)
        key = handle.read()
        if not key:
            key = Fernet.generate_key()
            handle.write(key)
            handle.flush()
            os.fsync(handle.fileno())
    return Fernet(key)


def encrypt(values):
    return cipher().encrypt(json.dumps(values).encode()).decode()


def decrypt(record):
    return json.loads(cipher().decrypt(record['encryptedSecrets'].encode()))


def public_connector(record):
    return {key: value for key, value in record.items() if key != 'encryptedSecrets'}


def safe_error(error, connectors):
    """Scrub known credentials before persisting any external-driver failure."""
    from urllib.parse import quote, unquote, urlsplit

    message = str(error)
    values = []
    for record in connectors.values():
        try:
            secrets = decrypt(record)
        except (InvalidToken, ValueError, KeyError):
            return 'ETL operation failed; stored credentials could not be decrypted'
        values.extend(secrets.values())
        if secrets.get('uri'):
            try:
                uri = urlsplit(secrets['uri'])
                values.extend(value for value in [uri.username, uri.password] if value)
            except ValueError:
                return 'ETL operation failed; connector URI is invalid'
        values.extend(service_account_values(secrets))
    for value in sorted(set(values), key=len, reverse=True):
        if value:
            for representation in {value, unquote(value), quote(value, safe='')}:
                message = message.replace(representation, '[redacted]')
    return message


def service_account_values(secrets):
    if not secrets.get('serviceAccount'):
        return []
    try:
        return [
            value
            for value in json.loads(secrets['serviceAccount']).values()
            if isinstance(value, str)
        ]
    except (ValueError, AttributeError):
        return []
