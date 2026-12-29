from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys
import webbrowser

ROOT = Path(__file__).resolve().parent / "web"

class Site(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    extensions_map = {**SimpleHTTPRequestHandler.extensions_map,
        ".mjs": "text/javascript", ".js": "text/javascript", ".wasm": "application/wasm",
        ".onnx": "application/octet-stream", ".gz": "application/gzip"}
    def end_headers(self):
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Permissions-Policy", "microphone=(self), camera=()")
        self.send_header("Cache-Control", "private, max-age=86400" if self.path.partition("?")[0].endswith((".onnx",".wasm")) else "no-cache")
        super().end_headers()
    def list_directory(self, path):
        self.send_error(404)
    def do_GET(self):
        try:
            super().do_GET()
        except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
            pass

if __name__ == "__main__":
    if not (ROOT / "index.html").is_file():
        sys.exit("Missing web/index.html. Keep the complete Speecheak project together.")
    url = "http://127.0.0.1:8861/"
    try:
        server = ThreadingHTTPServer(("127.0.0.1", 8861), Site)
    except OSError:
        from urllib.request import urlopen
        if b"Speecheak" not in urlopen(url, timeout=2).read(4096):
            raise
        if "--quiet" not in sys.argv:
            webbrowser.open(url)
    else:
        print("Speecheak  " + url, flush=True)
        if "--quiet" not in sys.argv:
            webbrowser.open(url)
        with server:
            server.serve_forever()
