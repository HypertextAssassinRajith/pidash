# PiDash — Simple Home Server Dashboard for Raspberry Pi

**PiDash** is a tiny, fast web dashboard for your **1GB Raspberry Pi**.  
Open it from your phone or laptop to:

- Check your Pi's **RAM, CPU, Temperature, and Storage** at a glance
- **Start, Stop, or Restart** your apps (qBittorrent, Jellyfin, CopyParty, Samba, v2rayA, NetPong, etc.)
- **Read live logs** when something stops working
- **Open each app's Web UI** with one tap

It uses only **~10 MB of RAM**, needs **no Docker, Python, or Node.js** on the Pi, and works great on phones and computers in both **Dark** and **Light** mode.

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

## Install on Your Raspberry Pi (Step-by-Step)

These steps are for a **64-bit Raspberry Pi OS** (Pi 3, Pi 4, Pi 5, or Pi Zero 2 W).

### Step 1 — Build the Pi file on your computer

On your Mac / PC, open Terminal inside the `pidash` folder and run:

```bash
make build-pi
```

*(Using a 32-bit Raspberry Pi OS? Run `make build-pi-arm32` instead.)*

This creates one single file: `dist/pidash-linux-arm64`.

### Step 2 — Find your Raspberry Pi's IP address

On your Raspberry Pi, run:

```bash
hostname -I
```

You will see an address like `192.168.1.50`. Use that in the next step.

### Step 3 — Copy the files to your Raspberry Pi

On your Mac / PC, run (replace `pi` with your Pi username and `192.168.1.50` with your Pi's IP):

```bash
scp dist/pidash-linux-arm64 config.example.json deploy/pidash.service deploy/install.sh pi@192.168.1.50:~/
```

### Step 4 — Install and start PiDash on your Raspberry Pi

Connect to your Pi:

```bash
ssh pi@192.168.1.50
```

Then run the installer (it sets up PiDash to start automatically every time your Pi reboots):

```bash
chmod +x ~/install.sh
sudo ~/install.sh ~/pidash-linux-arm64
```

### Step 5 — Open your dashboard!

Open any browser on your phone or laptop (connected to the same Wi-Fi or VPN) and go to:

```
http://192.168.1.50:9090
```

> **Phone Tip:** In Safari (iPhone) or Chrome (Android), tap **Share / Menu → Add to Home Screen** to use PiDash like a regular mobile app!

---

## Customizing Your Services (`config.json`)

PiDash reads its list of apps from `/etc/pidash/config.json` on your Raspberry Pi.

To edit it:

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

Set `"icon"` to any of these built-in names (or paste an image URL like `"https://.../logo.png"`):

`qbittorrent`, `jellyfin`, `copyparty`, `samba`, `v2raya`, `netpong`, `pihole`, `vpn`, `docker`, `downloads`, `media`, `files`, `network`, `server`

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
