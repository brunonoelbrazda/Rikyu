#!/bin/sh
# Double-click, or run ./start.command [port]. Ctrl-C stops it.
cd "$(dirname "$0")" && exec python3 serve.py "$@"
