"""A static server that answers as GitHub Pages does, for the browser suite's service-worker checks.

serve(release_dirs, max_age, delay_ms) serves one of several stamped copies of the app at a time (release_dirs maps
a release name to its folder; the first is served first) on 127.0.0.1, at a port the system picks. Every response
carries `Cache-Control: max-age=<max_age>` and an ETag, as Pages sends them, so the browser's HTTP cache keeps files
the way it does for a quilter. Each request served is logged as one JSON line under out/; the log is the evidence of
which file reached the browser from the network, from which release, and how late.
"""
import contextlib
import datetime
import hashlib
import http.server
import json
import mimetypes
import pathlib
import threading
import time
import urllib.parse

OUT = pathlib.Path(__file__).resolve().parent / "out"
TYPES = {".js": "text/javascript", ".webmanifest": "application/manifest+json"}


class PagesServer(http.server.ThreadingHTTPServer):
    """The running server. Set `release` to switch which copy is served, and `delay_ms` to hold every answer back.
    `path_delays` (path without query -> ms) holds back only the paths it names, instead of `delay_ms`. `worker_release`,
    when set, keeps serving that release's sw.js: the window after a deploy before the browser picks up the new worker.
    `worker_suffix`, when set, is script appended to the sw.js served, so a check can break the worker without a test
    hook in the shipped file."""

    # Closing waits for requests still held back by delay_ms, so their answers reach the log. Each connection serves
    # one request (HTTP/1.0), so no thread waits on an idle keep-alive connection.
    daemon_threads = False

    def __init__(self, release_dirs, max_age, delay_ms, log_path):
        super().__init__(("127.0.0.1", 0), PagesHandler)
        self.release_dirs = {name: pathlib.Path(folder).resolve() for name, folder in release_dirs.items()}
        self.release = next(iter(self.release_dirs))
        self.max_age = max_age
        self.delay_ms = delay_ms
        self.path_delays = {}
        self.worker_release = None
        self.worker_suffix = ""
        self.log_path = log_path
        self.entries = []
        self._log_lock = threading.Lock()
        self._hold = None

    @contextlib.contextmanager
    def hold_responses(self, *paths):
        """Keep matching requests pending until the caller observes the cache result or exits on error."""
        resume = threading.Event()
        self._hold = paths, resume
        try:
            yield
        finally:
            self._hold = None
            resume.set()

    @property
    def url(self):
        return f"http://127.0.0.1:{self.server_address[1]}/"

    def log(self, entry):
        with self._log_lock:
            self.entries.append(entry)
            with self.log_path.open("a", encoding="utf-8") as f:
                f.write(json.dumps(entry, ensure_ascii=False) + "\n")


class PagesHandler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.0"
    timeout = 10  # seconds: a connection the browser opens ahead and never uses must not hold up server_close()

    def do_GET(self):
        started = time.monotonic()
        server = self.server
        route = urllib.parse.urlsplit(self.path).path
        release = server.worker_release if route == "/sw.js" and server.worker_release else server.release
        delay_ms = server.path_delays.get(route, server.delay_ms)
        hold = server._hold
        if hold and (not hold[0] or route in hold[0]):
            hold[1].wait()
        time.sleep(delay_ms / 1000)
        path = self.file_for(server.release_dirs[release])
        if path is None and route == "/favicon.ico":
            # Chromium probes the host root when the storage test opens a raw
            # manifest in another tab. No page icon is associated with that tab.
            status, body, headers = 204, b"", {}
        elif path is None:
            status, body, headers = 404, b"<!doctype html><title>404</title>File not found", {"Content-Type": "text/html"}
        else:
            body = path.read_bytes()
            if route == "/sw.js":
                body += server.worker_suffix.encode("utf-8")
            etag = '"' + hashlib.sha1(body).hexdigest()[:16] + '"'
            # Pages revalidates by ETag. No Last-Modified: both releases are written in the same second, and a date
            # check would answer 304 for a file that changed.
            headers = {"Content-Type": content_type(path), "Cache-Control": f"max-age={server.max_age}", "ETag": etag}
            status = 304 if self.headers.get("If-None-Match") == etag else 200
        self.send_response(status)
        for name, value in headers.items():
            self.send_header(name, value)
        if status != 304:
            self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if status != 304:
            self.wfile.write(body)
        server.log({"t": datetime.datetime.now().isoformat(timespec="milliseconds"), "method": "GET", "path": self.path,
                    "status": status, "release": release, "delay_ms": delay_ms,
                    "cache_control": self.headers.get("Cache-Control"),
                    "ms": round((time.monotonic() - started) * 1000, 1)})

    def file_for(self, root):
        """The file the request path names inside `root` (a folder means its index.html), or None."""
        rel = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path).lstrip("/")
        path = (root / rel).resolve()
        if path.is_dir():
            path = path / "index.html"
        return path if path.is_file() and path.is_relative_to(root) else None

    def log_message(self, *args):
        pass  # every request goes to the JSON log instead


def content_type(path):
    return TYPES.get(path.suffix) or mimetypes.guess_type(path.name)[0] or "application/octet-stream"


@contextlib.contextmanager
def serve(release_dirs, max_age=600, delay_ms=0):
    """Serves the first of `release_dirs` until the caller sets `.release`; stops when the block ends, also on error."""
    OUT.mkdir(exist_ok=True)
    log_path = OUT / f"pages-server-{datetime.datetime.now().strftime('%Y%m%d-%H%M%S')}.jsonl"
    server = PagesServer(release_dirs, max_age, delay_ms, log_path)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield server
    finally:
        server.shutdown()
        server.server_close()
