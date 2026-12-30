"""Reads a picture of a handwritten formula as LaTeX, with TexTeller, on the CPU.

    POST /warm   someone has a board open: load the model, or keep it loaded
    POST /read   a PNG in, {"latex": ...} out
    GET  /health {"loaded": bool}

The model holds about 700 MB, so it lives in a child process that is ended once
nobody has called for a while: that hands every byte back, which freeing the
model inside this process would not.
"""

import json
import multiprocessing
import os
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import model  # Its heavy imports wait until the child process runs it.

# The whiteboard calls /warm every minute while a board is open (handwriting.ts).
IDLE_SECONDS = int(os.environ.get("IDLE_SECONDS", "300"))
READ_TIMEOUT_SECONDS = 30
MAX_PICTURE_BYTES = 2 * 1024 * 1024
MAX_WAITING = 8


class Reader:
    """The model's process: started on demand, ended when idle or stuck."""

    def __init__(self):
        self.lock = threading.Lock()
        self.process = self.pipe = None
        self.last_wanted = 0.0
        self.waiting = threading.BoundedSemaphore(MAX_WAITING)

    def loaded(self):
        process = self.process
        return process is not None and process.is_alive()

    def _start(self):
        if self.loaded():
            return
        self.pipe, theirs = multiprocessing.Pipe()
        self.process = multiprocessing.Process(target=model.run, args=(theirs,), daemon=True)
        self.process.start()
        theirs.close()
        print("model loading", flush=True)

    def _stop(self, why):
        self.process.kill()
        self.process.join()
        self.pipe.close()
        self.process = self.pipe = None
        print(f"model unloaded: {why}", flush=True)

    def warm(self):
        self.last_wanted = time.monotonic()
        # A held lock means it is reading, and so loaded: nothing to wait for.
        if self.lock.acquire(blocking=False):
            try:
                self._start()
            finally:
                self.lock.release()

    def read(self, picture):
        with self.lock:
            self.last_wanted = time.monotonic()
            self._start()
            try:
                self.pipe.send_bytes(picture)
                if not self.pipe.poll(READ_TIMEOUT_SECONDS):
                    raise TimeoutError("no answer from the model")
                return self.pipe.recv()
            except (EOFError, OSError) as error:
                self._stop(repr(error))
                raise

    def reap(self):
        while True:
            time.sleep(min(10, IDLE_SECONDS))
            with self.lock:
                if self.process and time.monotonic() - self.last_wanted > IDLE_SECONDS:
                    self._stop("idle")


reader = Reader()


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.reply(200, {"loaded": reader.loaded()})

    def do_POST(self):
        if self.path == "/warm":
            reader.warm()
            return self.reply(200, {"loaded": True})
        if self.path != "/read":
            return self.reply(404, {"error": "Not found"})
        size = int(self.headers.get("content-length") or 0)
        if not 0 < size <= MAX_PICTURE_BYTES:
            return self.reply(413, {"error": "Bad picture size"})
        picture = self.rfile.read(size)
        if not reader.waiting.acquire(blocking=False):
            return self.reply(503, {"error": "Too many at once, try again"})
        started = time.monotonic()
        try:
            result = reader.read(picture)
        except (EOFError, OSError) as error:
            print(f"reading failed: {error!r}", flush=True)
            return self.reply(500, {"error": "Reading failed, try again"})
        finally:
            reader.waiting.release()
        print(f"read in {time.monotonic() - started:.1f}s", flush=True)
        self.reply(200 if "latex" in result else 422, result)

    def reply(self, status, body):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    multiprocessing.set_start_method("spawn")
    threading.Thread(target=reader.reap, daemon=True).start()
    print("handwriting reader on :8000", flush=True)
    ThreadingHTTPServer(("0.0.0.0", 8000), Handler).serve_forever()
