#!/usr/bin/env bash
set -euo pipefail

# Run this script ON your Raspberry Pi after copying the built binary & deploy files.
# Usage: sudo ./install.sh [path/to/pidash-linux-arm64]

BIN_SRC="${1:-./pidash-linux-arm64}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

if [[ $EUID -ne 0 ]]; then
  echo "Please run as root: sudo $0 $BIN_SRC"
  exit 1
fi

if [[ ! -f "$BIN_SRC" ]]; then
  echo "Binary not found at: $BIN_SRC"
  exit 1
fi

install -m 0755 "$BIN_SRC" /usr/local/bin/pidash
mkdir -p /etc/pidash

if [[ ! -f /etc/pidash/config.json ]]; then
  if [[ -f "$SCRIPT_DIR/../config.example.json" ]]; then
    cp "$SCRIPT_DIR/../config.example.json" /etc/pidash/config.json
  else
    /usr/local/bin/pidash -init-config -config /etc/pidash/config.json
  fi
  echo "Created /etc/pidash/config.json — edit it to match your exact systemd units & paths."
else
  echo "Keeping existing /etc/pidash/config.json"
fi

install -m 0644 "$SCRIPT_DIR/pidash.service" /etc/systemd/system/pidash.service
systemctl daemon-reload
systemctl enable --now pidash.service
systemctl status pidash.service --no-pager

echo ""
echo "PiDash installed! Open http://$(hostname -I | awk '{print $1}'):8090"
