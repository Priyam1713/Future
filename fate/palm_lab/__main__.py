"""Serve the private inspector, download its pinned model, or predict a local batch."""

import argparse
import json
from hashlib import sha256
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock
from urllib.request import urlopen

ROOT = Path(__file__).parent
DEFAULT_MODEL = Path("tmp/palm-lab/hand_landmarker.task")
ASSETS = {"/": ("reading.html", "text/html"), "/reading.js": ("reading.js", "text/javascript"),
          "/reading.css": ("reading.css", "text/css"), "/annotate": ("index.html", "text/html"),
          "/lab.js": ("lab.js", "text/javascript"), "/lab.css": ("lab.css", "text/css")}


def fetch_model(path, url, expected):
    with urlopen(url, timeout=40) as response:
        model = response.read(9_000_000)
    if sha256(model).hexdigest() != expected:
        raise ValueError("Downloaded model SHA-256 does not match the pin.")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(model)
    print(f"Verified model at {path}")


def serve(port, recognize):
    import cv2 as cv

    from fate.palm_reading import PalmInput, read

    from .recognition import MAX_BYTES, decode, image_url

    lock = Lock()
    hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}

    class Handler(BaseHTTPRequestHandler):
        timeout = 20

        def log_message(self, *_):
            pass

        def respond(self, status, body, content_type="application/json"):
            self.send_response(status)
            self.send_header("Content-Type", f"{content_type}; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("Content-Security-Policy",
                             "default-src 'none'; script-src 'self'; style-src 'self'; "
                             "img-src 'self' data: blob:; connect-src 'self'; media-src 'self' blob:; "
                             "frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
            try:
                self.end_headers()
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def json(self, status, value):
            self.respond(status, json.dumps(value, allow_nan=False).encode())

        def do_GET(self):
            if self.headers.get("Host") not in hosts or self.path not in ASSETS:
                return self.json(404, {"error": "Unknown local resource."})
            filename, content_type = ASSETS[self.path]
            self.respond(200, (ROOT / filename).read_bytes(), content_type)

        def do_POST(self):
            host = self.headers.get("Host")
            if (host not in hosts or self.headers.get("Origin") != f"http://{host}"
                    or self.headers.get("X-Palm-Lab") != "1"):
                return self.json(403, {"error": "Open the inspector from its localhost address."})
            if self.path == "/reading":
                try:
                    length = int(self.headers.get("Content-Length", "0"))
                    if not 0 < length <= 4096:
                        raise ValueError()
                    report = read(PalmInput.model_validate_json(self.rfile.read(length)))
                except (OSError, ValueError):
                    return self.json(400, {"error": "Review the visible details and confirm them before reading."})
                hand = report["native"]["hands"][0]
                return self.json(200, {"narrative": report["narrative"], "source": report["native"]["source"],
                                       "rules": hand["readings"] + report["supplement"]})
            if self.path not in ("/inspect", "/decode"):
                return self.json(404, {"error": "Unknown local resource."})
            surface = self.headers.get("X-Palm-Surface", "unknown")
            mirror = self.headers.get("X-Palm-Mirror", "0")
            if surface not in ("unknown", "palm", "back") or mirror not in ("0", "1"):
                return self.json(400, {"error": "Choose a valid surface and mirror setting."})
            if not lock.acquire(blocking=False):
                return self.json(429, {"error": "The inspector is busy. Try again shortly."})
            try:
                length = int(self.headers.get("Content-Length", "0"))
                if not 0 < length <= MAX_BYTES:
                    raise ValueError("Choose a photo up to 20 MiB.")
                raw = self.rfile.read(length)
                if len(raw) != length:
                    raise ValueError("The upload was incomplete.")
                rgb, metadata = decode(raw)
                if self.path == "/inspect":
                    outcome = recognize.analyze(rgb, metadata, mirrored=mirror == "1",
                                                surface=surface, previews=True,
                                                reading_view=self.headers.get("X-Palm-View") == "reading")
                else:
                    outcome = {"metadata": metadata,
                               "original": image_url(cv.cvtColor(rgb, cv.COLOR_RGB2BGR), "jpeg")}
            except ValueError as exc:
                return self.json(400, {"error": str(exc)})
            except (OSError, RuntimeError, cv.error):
                return self.json(422, {"error": "The local image pipeline could not finish."})
            finally:
                lock.release()
            self.json(200, outcome)

    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    print(f"The Hand in Ink: http://localhost:{port}", flush=True)
    with server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


def predict(manifest, output, operator, recognize):
    from .recognition import MAX_BYTES, MODEL_ID, decode

    entries = json.loads(manifest.read_text(encoding="utf-8"))
    photos = []
    seen = set()
    for entry in entries:
        if entry["id"] in seen:
            raise ValueError("Use unique photo IDs.")
        seen.add(entry["id"])
        if type(entry.get("mirrored", False)) is not bool:
            raise ValueError("The optional mirrored setting must be a JSON boolean.")
        file = manifest.parent / entry["file"]
        with file.open("rb") as stream:
            rgb, metadata = decode(stream.read(MAX_BYTES + 1))
        result = recognize.analyze(rgb, metadata, mirrored=entry.get("mirrored") is True)
        photos.append({"id": entry["id"], "image_sha256": metadata["image_sha256"],
                       "features": result["features"], "quality_failures": result["quality_failures"]})
    with output.open("x", encoding="utf-8") as stream:
        json.dump({"schema_version": 1, "model_id": MODEL_ID, "operator": operator, "photos": photos},
                  stream, indent=2, allow_nan=False)


def main():
    from .recognition import MODEL_HASH, MODEL_URL, Recognizer

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", type=Path, default=DEFAULT_MODEL)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("fetch-model")
    server = commands.add_parser("serve")
    server.add_argument("--port", type=int, default=8014)
    batch = commands.add_parser("predict")
    batch.add_argument("manifest", type=Path)
    batch.add_argument("output", type=Path)
    batch.add_argument("--operator", required=True)
    args = parser.parse_args()
    try:
        if args.command == "fetch-model":
            fetch_model(args.model, MODEL_URL, MODEL_HASH)
        elif args.command == "serve":
            serve(args.port, Recognizer(args.model))
        else:
            predict(args.manifest, args.output, args.operator, Recognizer(args.model))
    except (OSError, ValueError, KeyError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
