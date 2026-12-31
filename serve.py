"""Local server for Blunder Trainer: static files, plus a relay to chess.com's public API.

The page talks to chess.com directly when it can. If Cloudflare refuses the browser,
it falls back to /chesscom/<path> here, which only forwards player game lists.
"""
import re
import sys
import urllib.error
import urllib.request
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ALLOWED = re.compile(r"/chesscom(/pub/player/[\w%-]+/games/(?:archives|\d{4}/\d{2}))")


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if not self.path.startswith("/chesscom/"):
            return super().do_GET()
        match = ALLOWED.fullmatch(self.path)
        if not match:
            return self.send_error(404)
        request = urllib.request.Request(
            "https://api.chess.com" + match[1],
            headers={"User-Agent": "chess-blunder-trainer/0.1 (personal local tool)"},
        )
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                status, body = response.status, response.read()
        except urllib.error.HTTPError as error:
            status, body = error.code, b"{}"
        except OSError as error:
            print("chess.com request failed:", error, file=sys.stderr)
            status, body = 502, b"{}"
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a != "--no-open"]
    port = int(args[0]) if args else 8321
    ThreadingHTTPServer.request_queue_size = 64  # the default of 5 can drop files while a page loads
    server = ThreadingHTTPServer(("127.0.0.1", port), partial(Handler, directory=str(Path(__file__).parent)))
    print(f"Blunder Trainer is running at http://localhost:{port} (Ctrl-C to stop)")
    if "--no-open" not in sys.argv:
        webbrowser.open(f"http://localhost:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
