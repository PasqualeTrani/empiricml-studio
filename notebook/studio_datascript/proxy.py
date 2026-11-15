"""HTTP egress proxy: resolve and pin public addresses before opening sockets."""

import ipaddress
import os
import select
import socket
from http.server import BaseHTTPRequestHandler
from socketserver import ThreadingMixIn, UnixStreamServer
from urllib.parse import urlsplit


def public_destination(host, port):
    host = (host or '').lower().rstrip('.')
    if (
        not host
        or host.endswith(('.app.github.dev', '.githubpreview.dev'))
        or host == '168.63.129.16'
    ):
        raise ValueError('Infrastructure endpoints are forbidden')
    addresses = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    if not addresses or any(
        not ipaddress.ip_address(item[4][0]).is_global for item in addresses
    ):
        raise ValueError(
            'External requests cannot reach private or infrastructure addresses'
        )
    # Connect to the validated numeric address, never resolve the hostname again.
    family, kind, protocol, _, address = addresses[0]
    connection = socket.socket(family, kind, protocol)
    connection.settimeout(30)
    try:
        connection.connect(address)
    except BaseException:
        connection.close()
        raise
    return connection


def relay(first, second):
    while True:
        readable, _, _ = select.select([first, second], [], [], 30)
        if not readable:
            return
        for source in readable:
            chunk = source.recv(65536)
            if not chunk:
                return
            (second if source is first else first).sendall(chunk)


class Handler(BaseHTTPRequestHandler):
    # Unbuffered reads avoid losing tunneled bytes after the request headers.
    rbufsize = 0
    timeout = 30

    def do_CONNECT(self):
        try:
            target = urlsplit('//' + self.path)
            if target.port != 443:
                raise ValueError('HTTPS egress requires port 443')
            with public_destination(target.hostname, 443) as upstream:
                self.send_response(200)
                self.end_headers()
                relay(self.connection, upstream)
        except (OSError, ValueError):
            self.send_error(403, 'External destination unavailable or forbidden')

    def forward(self):
        try:
            target = urlsplit(self.path)
            if (
                target.scheme != 'http'
                or target.port not in {None, 80}
                or not target.hostname
            ):
                raise ValueError('HTTP egress requires port 80')
            with public_destination(target.hostname, 80) as upstream:
                path = target.path or '/'
                if target.query:
                    path += '?' + target.query
                upstream.sendall(f'{self.command} {path} HTTP/1.1\r\n'.encode())
                for name, value in self.headers.items():
                    if name.lower() not in {
                        'proxy-connection',
                        'proxy-authorization',
                        'connection',
                        'host',
                    }:
                        upstream.sendall(f'{name}: {value}\r\n'.encode())
                upstream.sendall(
                    f'Host: {target.hostname}\r\nConnection: close\r\n\r\n'.encode()
                )
                relay(self.connection, upstream)
        except (OSError, ValueError):
            self.send_error(403, 'External destination unavailable or forbidden')

    do_GET = forward
    do_POST = forward
    do_PUT = forward
    do_PATCH = forward
    do_DELETE = forward
    do_HEAD = forward
    do_OPTIONS = forward

    def log_message(self, *_):
        pass


class Server(ThreadingMixIn, UnixStreamServer):
    daemon_threads = True


def main():
    with Server('/channel/egress.sock', Handler) as server:
        os.chmod('/channel/egress.sock', 0o600)
        server.serve_forever()


if __name__ == '__main__':
    main()
