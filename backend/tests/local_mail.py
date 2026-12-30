"""Loopback-only SMTP recorder for browser tests with synthetic accounts."""

from pathlib import Path
from socketserver import StreamRequestHandler, TCPServer
from threading import Thread
from uuid import uuid4


class Capture(StreamRequestHandler):
    def handle(self):
        self.wfile.write(b"220 localhost ready\r\n")
        for line in self.rfile:
            cmd = line.split()[0].upper()
            if cmd == b"QUIT":
                self.wfile.write(b"221 bye\r\n")
                return
            if cmd == b"DATA":
                self.wfile.write(b"354 send mail\r\n")
                content = bytearray()
                for chunk in self.rfile:
                    if chunk == b".\r\n":
                        break
                    content.extend(chunk)
                path = self.server.folder / uuid4().hex
                path.write_bytes(content)
                path.rename(path.with_suffix(".eml"))
            self.wfile.write(b"250 ok\r\n")


def start(folder):
    server = TCPServer(("127.0.0.1", 0), Capture)
    server.folder = Path(folder)
    Thread(target=server.serve_forever, daemon=True).start()
    return server
