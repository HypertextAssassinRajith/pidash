# PiDash
### Simple Home Server Dashboard for Raspberry Pi

> **Project Website:** [hypertextassassinrajith.github.io/pidash](https://hypertextassassinrajith.github.io/pidash/) · **Prebuilt Releases:** [Latest ARM64 Release](https://github.com/HypertextAssassinRajith/pidash/releases/latest)

**PiDash** is a tiny, fast web dashboard for your **1GB Raspberry Pi**.  
Open it from your phone or laptop to:

- Check your Pi's **RAM, CPU, Temperature, and Storage** at a glance — including a **TreeSize-style Storage Tree** widget and a **Pi Hotspot Clients** monitor showing per-device live upload & download speeds
- Monitor **Plex Media Server** (Now Playing streams, bandwidth, library scan triggers & recently added posters), **FileBrowser Quantum** (multi-source storage, active share links & quick file search), **Tailscale** (mesh status, MagicDNS, exit nodes & peers), Jellyfin, qBittorrent, Redis, and Pi-hole with draggable, resizable widgets
- **Start, Stop, or Restart** your apps (qBittorrent, Jellyfin, Plex, CopyParty, Samba, v2rayA, NetPong, etc.)
- **Add, Edit, Reorder, or Delete services & customize icons** right from the dashboard — including a built-in **`config.json` editor** with live hot-reload (no SSH/terminal needed!)
- **Read live logs** when something stops working
- **Open each app's Web UI** with one tap

It uses only **~10 MB of RAM**, needs **no Docker, Python, or Node.js** on the Pi, and works great on phones and computers in both **Dark** and **Light** mode.

### Dashboard Preview

![PiDash Home Board (Dark Mode)](docs/screenshots/pidash-home-dark.webp)

| Media Board (Plex · Jellyfin · qBittorrent · FileBrowser Quantum) | Systems Board (Storage Tree · Hotspot Clients · Tailscale · Redis) |
|---|---|
| ![PiDash Media Board](docs/screenshots/pidash-media-dark.webp) | ![PiDash Systems Board](docs/screenshots/pidash-systems-dark.webp) |

| Light Mode | Live System & Service Logs |
|---|---|
| ![PiDash Light Mode](docs/screenshots/pidash-home-light.webp) | ![PiDash Live Logs](docs/screenshots/pidash-logs-drawer.webp) |

---

## Try It First on Your Computer (No Raspberry Pi Needed)

Want to see how it looks before installing it on your Pi?

1. Install [Go](https://go.dev/dl/) (version 1.22 or newer) if you don't have it.
2. Open Terminal and run:
   ```bash
   git clone https://github.com/HypertextAssassinRajith/pidash.git
   cd pidash
   make dev
   ```
3. Open your web browser and go to:
   **`http://127.0.0.1:9090`**

This runs in **Demo (Mock) mode** with fake services so you can click Start, Stop, Restart, and Logs safely.  
Press `Ctrl + C` in Terminal when you want to stop it.

---

## Easy Install on Raspberry Pi 3B+ (Debian 13 ARM64 — Prebuilt)

You do **not** need to install Go or build anything. Prebuilt static binaries for **Raspberry Pi 3B+ / 4 / 5 (Debian 13 Trixie ARM64)** are published automatically on [GitHub Releases](https://github.com/HypertextAssassinRajith/pidash/releases/latest).

### Step 1 — Run these 3 lines on your Raspberry Pi

Connect to your Pi via SSH (or open Terminal on the Pi) and paste:

```bash
mkdir -p ~/pidash-install && cd ~/pidash-install
curl -fL https://github.com/HypertextAssassinRajith/pidash/releases/latest/download/pidash-linux-arm64.tar.gz | tar -xz
sudo ./deploy/install.sh ./pidash-linux-arm64
```

This downloads the prebuilt ARM64 binary, creates `/etc/pidash/config.json`, and sets up PiDash to start automatically every time your Pi reboots.

### Step 2 — Open your dashboard!

Find your Pi's IP address by running `hostname -I` (e.g. `192.168.1.50`), then open any browser on your phone or laptop and go to:

```
http://192.168.1.50:9090
```

> **Phone Tip:** In Safari (iPhone) or Chrome (Android), tap **Share / Menu → Add to Home Screen** to use PiDash like a regular mobile app!

---

<details>
<summary><strong>Alternative: Build from Source on Your Computer</strong></summary>

1. Build the Pi binary on your Mac / PC:
   ```bash
   make build-pi
   ```
   *(Using a 32-bit Raspberry Pi OS? Run `make build-pi-arm32` instead.)*

2. Copy the files to your Raspberry Pi (replace `pi` and `192.168.1.50`):
   ```bash
   scp dist/pidash-linux-arm64 config.example.json deploy/pidash.service deploy/install.sh pi@192.168.1.50:~/
   ```

3. Install on the Pi:
   ```bash
   ssh pi@192.168.1.50
   chmod +x ~/install.sh
   sudo ~/install.sh ~/pidash-linux-arm64
   ```

</details>

---

## Customizing Your Services (`config.json`)

You can manage everything **directly from the PiDash web UI** — no SSH or terminal required:

- Click **+ Add Service** in the top navigation bar to add a new `systemd`, `command`, or `script` service (with auto-detected systemd unit suggestions on your Pi).
- Click any service's **icon** or **Edit (pencil) button** to change its icon (pick from built-in icons, paste an image URL, or upload an image), update its port/URL, or delete it.
- Click **Config** in the top navigation bar to update server settings (title, monitored disks, log buffer, `use_sudo`), reorder services, or edit **`config.json`** directly with live JSON validation and instant hot-reload.

<details>
<summary><strong>Or edit <code>/etc/pidash/config.json</code> via terminal</strong></summary>

PiDash reads its list of apps from `/etc/pidash/config.json` on your Raspberry Pi.

To edit it manually:

```bash
sudo nano /etc/pidash/config.json
```

When you are done editing:
1. Press `Ctrl + O`, then `Enter` to save
2. Press `Ctrl + X` to exit
3. Restart PiDash to apply your changes:
   ```bash
   sudo systemctl restart pidash
   ```

</details>

### How to find your exact service names on the Pi

Not sure what a service is named on your Pi? Run this command on the Pi:

```bash
systemctl list-unit-files --type=service | grep -iE 'qbit|jellyfin|smb|v2ray|copy|netpong'
```

You'll see the exact `.service` names (for example `qbittorrent-nox@pi.service` or `jellyfin.service`). Put that exact name in `"unit"` inside `config.json`.

### Example `config.json`

PiDash supports **3 easy ways** to control an app:

1. **`systemd`** — for normal Linux services (qBittorrent, Jellyfin, Samba, v2rayA)
2. **`command`** — for standalone apps or Python scripts (CopyParty, NetPong)
3. **`script`** — if you have custom start/stop shell commands and a log file

```json
{
  "listen": "0.0.0.0:9090",
  "title": "Pi Home Server",
  "disks": ["/"],
  "services": [
    {
      "id": "qbittorrent",
      "name": "qBittorrent-nox",
      "description": "BitTorrent downloads",
      "category": "Downloads",
      "icon": "qbittorrent",
      "type": "systemd",
      "unit": "qbittorrent-nox.service",
      "port": 8080
    },
    {
      "id": "jellyfin",
      "name": "Jellyfin",
      "description": "Movies & TV streaming",
      "category": "Media",
      "icon": "jellyfin",
      "type": "systemd",
      "unit": "jellyfin.service",
      "port": 8090
    },
    {
      "id": "copyparty",
      "name": "CopyParty",
      "description": "File sharing server",
      "category": "Files",
      "icon": "copyparty",
      "type": "command",
      "command": "python3",
      "args": ["/opt/copyparty/copyparty-sfx.py", "-p", "3923"],
      "workdir": "/srv/files",
      "auto_start": false,
      "port": 3923
    },
    {
      "id": "samba",
      "name": "Samba (SMB)",
      "description": "Shared network folders",
      "category": "Files",
      "icon": "samba",
      "type": "systemd",
      "unit": "smbd.service"
    },
    {
      "id": "v2raya",
      "name": "v2rayA",
      "description": "Proxy & routing client",
      "category": "Network",
      "icon": "v2raya",
      "type": "systemd",
      "unit": "v2raya.service",
      "port": 2017
    },
    {
      "id": "netpong",
      "name": "NetPong",
      "description": "Network utility",
      "category": "Network",
      "icon": "netpong",
      "type": "command",
      "command": "/usr/local/bin/netpong"
    }
  ]
}
```

### Adding an external USB drive to Storage monitoring

If you have a USB hard drive mounted at `/mnt/media`, just add it to `"disks"`:

```json
"disks": ["/", "/mnt/media"]
```

### Built-in Icons

Pick any built-in icon from the dashboard's Icon Picker, upload a custom image, or set `"icon"` to any of these keys (or paste an image URL like `"https://.../logo.png"`):

`qbittorrent`, `jellyfin`, `plex`, `filebrowser`, `copyparty`, `samba`, `v2raya`, `netpong`, `ntopng`, `redis`, `database`, `docker`, `pihole`, `tailscale`, `vpn`, `proxy`, `monitoring`, `home`, `cloud`, `music`, `terminal`, `code`, `camera`, `book`, `mail`, `router`, `downloads`, `media`, `files`, `network`, `server`

---

## Supported Integrations & Widgets

PiDash includes **8 built-in live service integrations** plus **built-in Raspberry Pi system widgets** — all draggable and resizable across the **Home (`1`)**, **Media (`2`)**, and **Systems (`3`)** boards via **Edit Board → + Add Widget**.

### Service Integrations

| Integration | `kind` | Widgets | Live Metrics & Actions | Auth / Setup |
| --- | --- | --- | --- | --- |
| **Plex Media Server** | `plex` | `Plex Streams & Activity`, `Plex Libraries & Scan`, `Plex Recently Added` | Now Playing posters, user/client, LAN/WAN bandwidth, Direct Play vs. HW/SW transcode badges, library counts with one-click **Scan / Scan All**, and recently added poster grid | `X-Plex-Token` in **API Key / Token** (or `$PLEX_TOKEN`) · Default port `32400` |
| **Jellyfin** | `jellyfin` | `Jellyfin Streams` | Active playback sessions (user, device, title, progress bar, DirectPlay/Transcode, resolution) and library totals (Movies, Series, Episodes, Songs) | Jellyfin API Key (`X-Emby-Token`) in **API Key / Token** · Default port `8096` (or configured port) |
| **qBittorrent** | `qbittorrent` | `qBittorrent Downloads` | Live download/upload speeds, connection status, and recent torrent queue with progress bars & states (`LEECHING`, `SEEDING`, `STALLED`, `PAUSED`) | Optional **Username** + **Password** (Web UI `/api/v2`) · Default port `8080` |
| **FileBrowser Quantum** | `filebrowser` | `FileBrowser Quantum`, `FileBrowser Shares & Files` | Multi-source storage usage bars, indexed file/folder counts, index status (`READY` / `INDEXING`), active share links (one-click Copy URL, lock/expiry), recent files & live quick search | Developer API Token in **API Key / Token** (or `$FILEBROWSER_TOKEN`), **or** **Username** + **Password** · Default port `8080` / `8085` |
| **Tailscale** | `tailscale` | `Tailscale Mesh & Peers` | This Pi's Tailscale IP (click to copy), MagicDNS hostname, Exit Node & Subnet Router badges, DERP relay region, health warnings, and peer connectivity (`DIRECT` / `RELAY`) with RX/TX traffic | **Zero-config local mode** via `/var/run/tailscale/tailscaled.sock` (or `tailscale status --json`); optional Cloud API key (`tskey-api-...` or `$TAILSCALE_API_KEY`) + Tailnet |
| **Redis** | `redis` | `Redis Cache Stats` | Redis version, memory usage, total keys across DBs, connected clients, ops/sec, cache hit rate %, and uptime (direct TCP RESP `INFO`) | Optional **Password** (`AUTH`) · Default port `6379` |
| **Pi-hole** | `pihole` | `Pi-hole DNS Stats` | DNS queries today, ads blocked today, percentage blocked, and total domains on blocklist | Optional Pi-hole API token in **API Key / Token** · Default port `80` |
| **HTTP Probe** | `http` | *(Auto fallback for any service)* | Checks any service URL via HTTP `GET`, reporting status code, reachability, and latency | Any service `port` or custom `url` |

> **Tip:** Set **Integration Type** to **Auto-detect** (default) and PiDash will automatically match `qbittorrent`, `jellyfin`, `plex`, `filebrowser`, `redis`, `pihole`, or `tailscale` from your service's ID, name, icon, or systemd unit.

### Built-in System & Dashboard Widgets (No External API Needed)

- **System Vitals & Storage** — circular ring gauges for CPU, SoC temperature, RAM + swap, and per-mount storage bars
- **Storage Tree (TreeSize)** — expandable folder-size explorer with percentage bars to pinpoint large directories on your SD card or USB drives
- **Pi Hotspot Clients** — monitors Raspberry Pi Wi-Fi hotspot AP clients (`wlan0` / `ap0` / `uap0`) with live per-device upload/download speeds, signal strength, and persisted usage history (`Live`, `1h`, `1d`, `7d`, `30d`, `Custom`)
- **Network Throughput** — live host RX/TX bandwidth speeds & rolling sparkline
- **Server Control Switches** — Start, Stop, Restart, open Web UI, edit icon/config, and view live logs for `systemd`, `command`, and `script` services
- **Service Health Monitor** — rolling uptime heartbeat bar strip across all managed services
- **App Launchpad**, **Clock & Uptime**, and **Quick Notes Banner**

### Integration Setup Notes

#### Plex Media Server
Poster artwork is resized and proxied server-side (`/api/integrations/{id}/plex/thumb`) so your `X-Plex-Token` is **never exposed to the browser**. To connect your Plex server, click **+ Service** (or edit an existing Plex service), set **Integration Type** to `Plex`, and enter your `X-Plex-Token` in **API Key / Token** (or set `"api_key": "$PLEX_TOKEN"` and export `PLEX_TOKEN` in the systemd environment).

#### Tailscale
- **Zero-config local mode (default):** automatically reads the local `tailscaled` Unix socket (`/var/run/tailscale/tailscaled.sock`) or falls back to `tailscale status --json` — no API key needed when Tailscale is installed on your Pi.
- **Optional Tailscale Cloud API mode:** add/edit a Tailscale service, select **Integration Type → Tailscale**, and set **API Key / Token** to your `tskey-api-...` key (or `"$TAILSCALE_API_KEY"`) and optionally your tailnet name in **Username / Tailnet**.

#### FileBrowser Quantum
To connect your FileBrowser Quantum instance, add/edit the service, select **Integration Type → FileBrowser Quantum**, and enter either a **Developer API Token** in **API Key / Token** (or `"$FILEBROWSER_TOKEN"`) or your **Username** and **Password**.

#### Jellyfin, qBittorrent, Redis & Pi-hole
- **Jellyfin:** create an API key in Jellyfin (**Dashboard → API Keys**) and paste it into **API Key / Token**.
- **qBittorrent:** works automatically if localhost auth bypass is enabled, or set **Username** and **Password** in the service's Integration settings.
- **Redis:** connects over TCP to `127.0.0.1:6379` (or your configured port / Integration URL); add **Password** if `requirepass` is enabled.
- **Pi-hole:** connects to `http://127.0.0.1:80/admin/api.php` (or your configured port / Integration URL); add your web API token in **API Key / Token** if required.

---

## Accessing Your Pi Away From Home (Safely)

PiDash does **not** have a login screen (so it stays super fast and light on a 1GB Pi).  
**Do not port-forward port `9090` directly to the public internet.**

Instead, install **[Tailscale](https://tailscale.com/)** (free for personal use) on your Raspberry Pi and your phone:

1. Install Tailscale on your Pi and phone.
2. Open `http://<your-pi-tailscale-ip>:9090` from anywhere in the world — all the **Open** buttons for Jellyfin, qBittorrent, CopyParty, and v2rayA will automatically work over Tailscale too!

---

## Everyday Commands (On Your Raspberry Pi)

| What you want to do | Command |
| --- | --- |
| Check if PiDash is running | `sudo systemctl status pidash` |
| Restart PiDash after editing config | `sudo systemctl restart pidash` |
| Stop PiDash | `sudo systemctl stop pidash` |
| View PiDash's own logs | `sudo journalctl -u pidash -n 50` |
| Uninstall PiDash | `sudo systemctl disable --now pidash && sudo rm /etc/systemd/system/pidash.service /usr/local/bin/pidash` |

---

## Troubleshooting

- **Can't open `http://<pi-ip>:9090` in the browser?**
  - Run `sudo systemctl status pidash` on the Pi to make sure it says `active (running)`.
  - If you use `ufw` firewall, allow port 9090: `sudo ufw allow 9090/tcp`.
- **A service shows `unknown` or `unit not found`?**
  - The `"unit"` name in `/etc/pidash/config.json` doesn't match your Pi. Run `systemctl list-unit-files --type=service` to find the exact name, update `config.json`, and run `sudo systemctl restart pidash`.
- **Port `9090` is already in use?**
  - Change `"listen": "0.0.0.0:9090"` in `/etc/pidash/config.json` to another port like `"0.0.0.0:9091"` and restart PiDash.
- **Pi feels slow or apps keep closing?**
  - Check the **Memory** card at the top of PiDash and click **System Logs** to check for `OOM` (Out of Memory) messages. Stop heavy services like Jellyfin when you aren't watching media to free up RAM on a 1GB Pi.
