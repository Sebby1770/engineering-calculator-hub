"""Serve a Pages export at the project subpath for browser tests on loopback."""

import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory


class Preview(ThreadingHTTPServer):
    # Chromium opens connections for HTML, fonts and JS concurrently on a cold load.
    request_queue_size = 128


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=4316)
    args = parser.parse_args()
    output = Path(__file__).resolve().parents[2] / "out"
    if not (output / "workbench" / "index.html").is_file():
        parser.error("Run npm run build:pages first")
    with TemporaryDirectory() as root:
        (Path(root) / "engineering-calculator-hub").symlink_to(output, target_is_directory=True)
        handler = partial(SimpleHTTPRequestHandler, directory=root)
        with Preview(("127.0.0.1", args.port), handler) as httpd:
            httpd.serve_forever()


if __name__ == "__main__":
    main()
