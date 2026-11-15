"""Loopback proxy transport; destination policy lives outside the script container."""

import socket
import threading
from socketserver import BaseRequestHandler, ThreadingTCPServer

from studio_datascript.proxy import relay


class Forwarder(BaseRequestHandler):
    def handle(self):
        try:
            with socket.socket(socket.AF_UNIX) as remote:
                remote.settimeout(30)
                remote.connect('/channel/egress.sock')
                relay(self.request, remote)
        except OSError:
            return


def start():
    server = ThreadingTCPServer(('127.0.0.1', 8080), Forwarder)
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server
