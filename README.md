# PiDash

Ultra-lightweight home server dashboard built specifically for a **1GB Raspberry Pi**.

Single static Go binary (~8–15 MB RAM, zero dependencies, embedded dark web UI) to monitor Pi vitals, start/stop/restart services, and inspect live logs remotely from your phone or laptop.

## Features

- **1GB Pi Vitals**: Live RAM + Swap (with color warnings before OOM), CPU % & Load average, CPU temperature, Disk usage, and Uptime — read directly from Linux `/proc` & `/sys` with zero shell overhead.
- **3 Service Types**:
  - `systemd`: Controls units via `systemctl` and streams logs via `journalctl` (`qbittorrent-nox`, `jellyfin`, `smbd`, `v2raya`, etc.).
  - `command`: Directly supervises standalone binaries/scripts (`copyparty`, `netpong`, etc.), tracks RSS memory & uptime, captures stdout/stderr in a bounded ring buffer, and cleanly stops the whole process group.
  - `script`: Custom `start_cmd`, `stop_cmd`, `status_cmd`, and optional `log_file` tailing for legacy init scripts or tmux/screen setups.
- **Live Log Viewer**: Slide-over terminal drawer with SSE live streaming (`Follow`), line count selector, instant search filter, error/warning highlighting, copy button, and host **System Journal** logs (great for spotting OOM events).
- **Dynamic Quick Links**: Clicking **Open ↗** opens `http://<current-hostname>:<port>` automatically — works seamlessly over LAN IP, `.local`, or Tailscale/WireGuard IP.
- **Mock Mode**: Preview and test the entire UI locally on macOS/Linux before deploying to your Pi.

## Quick Preview (Local Mac / Dev)

```bash
make dev
```

Then open [http://127.0.0.1:8090](http://127.0.0.1:8090).

## Build & Deploy to Raspberry Pi (64-bit ARM64)

1. Cross-compile on your Mac:

```bash
make build-pi
```

2. Copy the binary and deployment files to your Pi (replace `pi@raspberrypi.local` with your Pi user/IP):

```bash
scp dist/pidash-linux-arm64 config.example.json deploy/pidash.service deploy/install.sh pi@raspberrypi.local:~/
```

3. Install and start as a systemd service on the Pi:

```bash
ssh pi@raspberrypi.local
chmod +x ~/install.sh
sudo ~/install.sh ~/pidash-linux-arm64
```

4. Edit `/etc/pidash/config.json` to match your exact systemd unit names and binary paths:

```bash
sudo nano /etc/pidash/config.json
sudo systemctl restart pidash
```

> **Tip — Checking your exact systemd unit names on the Pi:**
> ```bash
> systemctl list-unit-files --type=service | grep -iE 'qbit|jellyfin|smb|v2ray|copy|netpong'
> ```
> Common unit names: `qbittorrent-nox.service` (or `qbittorrent-nox@pi.service`), `jellyfin.service`, `smbd.service`, `v2raya.service`.

## Configuration Reference (`config.json`)

| Field | Description |
| --- | --- |
| `listen` | Bind address, e.g. `"0.0.0.0:8090"` or your Tailscale IP `"100.x.y.z:8090"`. Default port is `8090` to avoid colliding with qBittorrent (`8080`). |
| `title` | Dashboard heading shown in header and browser tab. |
| `disks` | Mount paths to monitor, e.g. `["/", "/mnt/media"]`. |
| `use_sudo` | Set `true` if running PiDash as a non-root user with passwordless `sudo` for `systemctl`/`journalctl`. |
| `log_buffer_lines` | Max lines kept in memory per `command` service (default `500`, max `5000`). |

### Service Types

- **`systemd`**: requires `"unit"`. Optional `"port"`, `"url_path"`, `"url"`.
- **`command`**: requires `"command"`. Optional `"args"`, `"workdir"`, `"env"`, `"auto_start"`.
- **`script`**: requires `"start_cmd"` and `"stop_cmd"`. Optional `"restart_cmd"`, `"status_cmd"`, `"log_file"`.

## Remote Access Note

PiDash intentionally has **no built-in authentication** for minimal overhead. Keep it on your private LAN or expose it strictly over a private VPN mesh such as **Tailscale** or **WireGuard** (you can bind `"listen": "<tailscale-ip>:8090"` in `config.json`).
