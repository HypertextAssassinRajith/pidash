(() => {
  "use strict";

  const POLL_MS = 3000;
  const MAX_DOM_LOG_LINES = 2000;

  const ICONS = {
    play: `<svg class="ic-xs" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"></polygon></svg>`,
    stop: `<svg class="ic-xs" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="5" width="14" height="14" rx="2"></rect></svg>`,
    restart: `<svg class="ic-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>`,
    logs: `<svg class="ic-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"></polyline><line x1="12" y1="19" x2="20" y2="19"></line></svg>`,
    external: `<svg class="ic-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>`,
    spinner: `<svg class="ic-xs spinning" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-6.219-8.56"></path></svg>`,
    grid: `<rect x="3" y="4" width="7" height="7" rx="1"></rect><rect x="14" y="4" width="7" height="7" rx="1"></rect><rect x="3" y="13" width="7" height="7" rx="1"></rect><rect x="14" y="13" width="7" height="7" rx="1"></rect>`,
    list: `<line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line>`,
  };

  const CATEGORY_ICONS = {
    downloads: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>`,
    media: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"></rect><polygon points="10 9 15 12 10 15 10 9" fill="currentColor"></polygon></svg>`,
    files: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4.2l2 2H19a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"></path></svg>`,
    network: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><line x1="3" y1="12" x2="21" y2="12"></line><path d="M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"></path></svg>`,
    default: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>`,
  };

  const SERVICE_ICONS = {
    qbittorrent: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="12" r="3.5"></circle><path d="M11.5 8.5v9.5"></path><path d="M14.5 6v12"></path><path d="M14.5 12c0-2 1.4-3.5 3.3-3.5s3.2 1.5 3.2 3.5-1.3 3.5-3.2 3.5-3.3-1.5-3.3-3.5z"></path></svg>`,
    jellyfin: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 2.5C9.2 2.5 3.3 14.5 4.7 17.5c1.4 3 13.2 3 14.6 0 1.4-3-4.5-15-7.3-15z"></path><path d="M12 8.2c-1.4 0-4.2 5.6-3.5 7 .7 1.4 6.3 1.4 7 0 .7-1.4-2.1-7-3.5-7z" fill="currentColor" stroke="none" opacity="0.92"></path></svg>`,
    copyparty: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4.2l2 2H19a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"></path><path d="M12 16v-5"></path><path d="M9.5 13.5 12 11l2.5 2.5"></path></svg>`,
    samba: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="6" rx="1.8"></rect><line x1="7" y1="7" x2="7.01" y2="7"></line><path d="M12 10v4"></path><path d="M6 17h12"></path><circle cx="6" cy="18.5" r="2"></circle><circle cx="12" cy="18.5" r="2"></circle><circle cx="18" cy="18.5" r="2"></circle></svg>`,
    v2raya: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 6.5 12 19.5 19.5 6.5"></path><path d="M8.5 6.5 12 12.5 15.5 6.5"></path><circle cx="12" cy="5" r="1.4" fill="currentColor" stroke="none"></circle></svg>`,
    netpong: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"></circle><path d="M16.24 7.76a6 6 0 0 1 0 8.48"></path><path d="M7.76 16.24a6 6 0 0 1 0-8.48"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path><path d="M4.93 19.07a10 10 0 0 1 0-14.14"></path></svg>`,
    pihole: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-3z"></path><path d="M9.5 12.5 11.2 14.2 15 10"></path></svg>`,
    vpn: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="9" rx="2"></rect><path d="M8 11V7a4 4 0 0 1 8 0v4"></path></svg>`,
    docker: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="9" width="4" height="4" rx="0.6"></rect><rect x="9" y="9" width="4" height="4" rx="0.6"></rect><rect x="14" y="9" width="4" height="4" rx="0.6"></rect><rect x="9" y="4.5" width="4" height="4" rx="0.6"></rect><path d="M2.5 14h18.5c-.5 3.8-3.6 6-8.5 6-5.2 0-9-2.2-10-6z"></path></svg>`,
    downloads: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>`,
    media: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="6 4 20 12 6 20 6 4"></polygon></svg>`,
    files: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4.2l2 2H19a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"></path></svg>`,
    network: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><line x1="3" y1="12" x2="21" y2="12"></line><path d="M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"></path></svg>`,
    server: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="6" rx="1.8"></rect><rect x="3" y="14" width="18" height="6" rx="1.8"></rect><line x1="7" y1="7" x2="7.01" y2="7"></line><line x1="7" y1="17" x2="7.01" y2="17"></line></svg>`,
  };

  const state = {
    services: [],
    system: null,
    search: "",
    busy: new Set(),
    pollTimer: null,
    log: {
      open: false,
      target: null,
      lines: [],
      es: null,
      filter: "",
    },
  };

  const $ = (id) => document.getElementById(id);

  function resolveServiceIcon(svc) {
    const raw = (svc.icon || "").trim();
    if (raw.startsWith("http://") || raw.startsWith("https://") || raw.startsWith("/") || raw.startsWith("data:image/")) {
      return { url: raw, key: "custom" };
    }
    const key = raw.toLowerCase();
    if (key && SERVICE_ICONS[key]) return { svg: SERVICE_ICONS[key], key };

    const hay = `${svc.id || ""} ${svc.name || ""} ${svc.unit || ""} ${svc.category || ""}`.toLowerCase();
    if (hay.includes("qbit") || hay.includes("torrent") || hay.includes("transmission")) return { svg: SERVICE_ICONS.qbittorrent, key: "qbittorrent" };
    if (hay.includes("jellyfin") || hay.includes("plex") || hay.includes("emby")) return { svg: SERVICE_ICONS.jellyfin, key: "jellyfin" };
    if (hay.includes("copyparty")) return { svg: SERVICE_ICONS.copyparty, key: "copyparty" };
    if (hay.includes("smb") || hay.includes("samba")) return { svg: SERVICE_ICONS.samba, key: "samba" };
    if (hay.includes("v2ray") || hay.includes("xray") || hay.includes("clash") || hay.includes("sing-box")) return { svg: SERVICE_ICONS.v2raya, key: "v2raya" };
    if (hay.includes("netpong") || hay.includes("ping") || hay.includes("pong")) return { svg: SERVICE_ICONS.netpong, key: "netpong" };
    if (hay.includes("pihole") || hay.includes("adguard")) return { svg: SERVICE_ICONS.pihole, key: "pihole" };
    if (hay.includes("wireguard") || hay.includes("tailscale") || hay.includes("vpn")) return { svg: SERVICE_ICONS.vpn, key: "vpn" };
    if (hay.includes("docker")) return { svg: SERVICE_ICONS.docker, key: "docker" };
    if (hay.includes("download")) return { svg: SERVICE_ICONS.downloads, key: "downloads" };
    if (hay.includes("media")) return { svg: SERVICE_ICONS.media, key: "media" };
    if (hay.includes("file")) return { svg: SERVICE_ICONS.files, key: "files" };
    if (hay.includes("net")) return { svg: SERVICE_ICONS.network, key: "network" };
    return { svg: SERVICE_ICONS.server, key: "server" };
  }

  function buildServiceIconEl(svc) {
    const info = resolveServiceIcon(svc);
    const el = document.createElement("div");
    el.className = `svc-icon ic-${info.key}`;
    el.setAttribute("aria-hidden", "true");
    if (info.url) {
      const img = document.createElement("img");
      img.src = info.url;
      img.alt = "";
      img.loading = "lazy";
      el.appendChild(img);
    } else {
      el.innerHTML = info.svg;
    }
    return el;
  }

  function categoryIcon(name) {
    const key = (name || "").toLowerCase();
    return CATEGORY_ICONS[key] || CATEGORY_ICONS.default;
  }

  // Theme & Layout
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("pidash-theme", theme);
  }

  function applyLayout(listMode) {
    document.body.classList.toggle("layout-list", listMode);
    localStorage.setItem("pidash-layout", listMode ? "list" : "grid");
    $("layoutIcon").innerHTML = listMode ? ICONS.grid : ICONS.list;
  }

  // Formatting
  function fmtBytes(bytes) {
    if (!bytes || bytes <= 0) return "0 B";
    const units = ["B", "KB", "MB", "GB", "TB"];
    let i = 0;
    let v = bytes;
    while (v >= 1024 && i < units.length - 1) {
      v /= 1024;
      i++;
    }
    return `${v >= 100 || i === 0 ? v.toFixed(0) : v.toFixed(1)} ${units[i]}`;
  }

  function fmtUptime(sec) {
    if (!sec || sec < 1) return "—";
    const d = Math.floor(sec / 86400);
    const h = Math.floor((sec % 86400) / 3600);
    const m = Math.floor((sec % 3600) / 60);
    if (d > 0) return `${d}d ${h}h`;
    if (h > 0) return `${h}h ${m}m`;
    return `${Math.max(1, m)}m`;
  }

  function serviceUrl(svc) {
    if (svc.url) return svc.url;
    if (!svc.port) return "";
    const scheme = svc.url_scheme || "http";
    const path = svc.url_path || "/";
    return `${scheme}://${window.location.hostname}:${svc.port}${path}`;
  }

  function setBar(el, pct, warnAt, critAt) {
    const clamped = Math.max(0, Math.min(100, pct || 0));
    el.style.width = `${clamped}%`;
    el.classList.remove("ok", "warn", "crit");
    if (clamped >= critAt) el.classList.add("crit");
    else if (clamped >= warnAt) el.classList.add("warn");
    else el.classList.add("ok");
  }

  function levelClass(line) {
    const up = line.toUpperCase();
    if (up.includes("ERROR") || up.includes("FATAL") || up.includes("PANIC") || up.includes("OOM") || up.includes("FAILED")) {
      return "lvl-err";
    }
    if (up.includes("WARN")) return "lvl-warn";
    return "";
  }

  function toast(msg, kind = "ok") {
    const container = $("toastContainer");
    const el = document.createElement("div");
    el.className = `toast ${kind}`;
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => el.remove(), 3500);
  }

  // Fetch & render overview
  async function fetchOverview(manual = false) {
    if (manual) $("refreshIcon").classList.add("spinning");
    try {
      const res = await fetch("/api/overview", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();

      $("connDot").classList.remove("offline");
      $("appTitle").textContent = data.title || "PiDash";
      document.title = `${data.title || "PiDash"} — PiDash`;
      $("mockBadge").classList.toggle("hidden", !data.mock);

      state.system = data.system;
      state.services = data.services || [];

      renderSystem(state.system);
      renderServiceGroups();
    } catch (err) {
      $("connDot").classList.add("offline");
      $("hostSubline").textContent = `Offline · ${err.message}`;
    } finally {
      if (manual) setTimeout(() => $("refreshIcon").classList.remove("spinning"), 250);
    }
  }

  function renderSystem(sys) {
    if (!sys) return;
    $("hostSubline").textContent = `${sys.hostname || "host"} · ${sys.os}/${sys.arch}`;
    $("uptimeMeta").textContent = `Uptime: ${fmtUptime(sys.uptime_seconds)}`;

    const mem = sys.memory || {};
    if (mem.total_bytes > 0) {
      $("ramPct").textContent = `${mem.used_percent.toFixed(0)}%`;
      setBar($("ramBar"), mem.used_percent, 75, 88);
      let meta = `${fmtBytes(mem.used_bytes)} / ${fmtBytes(mem.total_bytes)}`;
      if (mem.swap_total_bytes > 0) meta += ` · Swap ${fmtBytes(mem.swap_used_bytes)}`;
      $("ramMeta").textContent = meta;
      $("ramAlert").classList.toggle("hidden", mem.used_percent < 85);
    } else {
      $("ramPct").textContent = "N/A";
      $("ramMeta").textContent = "Linux /proc/meminfo";
      $("ramAlert").classList.add("hidden");
    }

    const cpu = sys.cpu_percent || 0;
    $("cpuPct").textContent = `${cpu.toFixed(1)}%`;
    setBar($("cpuBar"), cpu, 70, 90);
    const load = sys.load_avg || [0, 0, 0];
    $("loadMeta").textContent = `Load: ${load[0].toFixed(2)}  ${load[1].toFixed(2)}  ${load[2].toFixed(2)}`;

    if (typeof sys.temp_celsius === "number") {
      $("tempVal").textContent = `${sys.temp_celsius.toFixed(1)}°C`;
      setBar($("tempBar"), (sys.temp_celsius / 85) * 100, 75, 88);
      $("tempSub").textContent = sys.temp_celsius >= 70 ? "Running warm" : "Normal thermal range";
    } else {
      $("tempVal").textContent = "N/A";
      setBar($("tempBar"), 0, 75, 88);
    }

    const disks = sys.disks || [];
    if (disks.length > 0) {
      const d0 = disks[0];
      $("diskPct").textContent = `${d0.used_percent.toFixed(0)}%`;
      setBar($("diskBar"), d0.used_percent, 80, 92);
      const summary = disks.map((d) => `${d.path} ${fmtBytes(d.used_bytes)}/${fmtBytes(d.total_bytes)}`).join(" · ");
      $("diskMeta").textContent = summary;
      $("diskMeta").title = summary;
    } else {
      $("diskPct").textContent = "N/A";
      $("diskMeta").textContent = "No disks";
    }
  }

  function renderServiceGroups() {
    const runningCount = state.services.filter((s) => s.state === "running").length;
    $("serviceSummaryText").textContent = `${runningCount} / ${state.services.length} online`;

    const q = state.search.trim().toLowerCase();
    const filtered = state.services.filter((s) => {
      if (!q) return true;
      const hay = `${s.name} ${s.id} ${s.description || ""} ${s.unit || ""} ${s.category || ""} ${s.port || ""}`.toLowerCase();
      return hay.includes(q);
    });

    const container = $("serviceGroups");
    container.innerHTML = "";

    if (filtered.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "No services match your search.";
      container.appendChild(empty);
      return;
    }

    // Group services by category while preserving config order
    const groups = new Map();
    for (const svc of filtered) {
      const cat = svc.category || "Services";
      if (!groups.has(cat)) groups.set(cat, []);
      groups.get(cat).push(svc);
    }

    for (const [cat, list] of groups.entries()) {
      const section = document.createElement("section");
      section.className = "group-section";

      const heading = document.createElement("h2");
      heading.className = "group-heading";

      const icSpan = document.createElement("span");
      icSpan.className = "group-icon";
      icSpan.innerHTML = categoryIcon(cat);
      heading.appendChild(icSpan);

      heading.appendChild(document.createTextNode(cat));

      const countSpan = document.createElement("span");
      countSpan.className = "group-count";
      countSpan.textContent = `(${list.length})`;
      heading.appendChild(countSpan);

      section.appendChild(heading);

      const grid = document.createElement("div");
      grid.className = "cards-grid";
      for (const svc of list) {
        grid.appendChild(buildServiceCard(svc));
      }
      section.appendChild(grid);
      container.appendChild(section);
    }
  }

  function makeTagBtn(cls, iconHtml, label, onClick, disabled = false) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `tag-btn ${cls}`;
    btn.disabled = disabled;
    btn.innerHTML = `${iconHtml}<span></span>`;
    btn.querySelector("span").textContent = label;
    btn.addEventListener("click", onClick);
    return btn;
  }

  function buildServiceCard(svc) {
    const card = document.createElement("article");
    const st = svc.state || "unknown";
    card.className = `service-card state-${st}`;

    const isBusy = state.busy.has(svc.id);
    const isRunning = st === "running" || st === "starting";
    const url = serviceUrl(svc);

    const main = document.createElement("div");
    main.className = "card-main";
    main.appendChild(buildServiceIconEl(svc));

    const info = document.createElement("div");
    info.className = "card-info";

    const titleLine = document.createElement("div");
    titleLine.className = "card-title-line";

    if (url) {
      const a = document.createElement("a");
      a.className = "card-name";
      a.href = url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = svc.name;
      titleLine.appendChild(a);
    } else {
      const span = document.createElement("span");
      span.className = "card-name";
      span.textContent = svc.name;
      titleLine.appendChild(span);
    }

    const status = document.createElement("span");
    status.className = `status-inline status-${st}`;
    const dot = document.createElement("span");
    dot.className = "status-dot";
    status.appendChild(dot);
    status.appendChild(document.createTextNode(st === "running" ? "online" : st));
    titleLine.appendChild(status);

    info.appendChild(titleLine);

    // Compact Homer smart-card telemetry line
    const sub = document.createElement("div");
    sub.className = "card-sub";
    const parts = [];
    if (svc.memory_bytes > 0) parts.push(fmtBytes(svc.memory_bytes));
    if (svc.uptime_seconds > 0) parts.push(`up ${fmtUptime(svc.uptime_seconds)}`);
    if (svc.port > 0) parts.push(`:${svc.port}`);
    if (parts.length > 0) {
      parts.forEach((p, idx) => {
        if (idx > 0) {
          const sep = document.createElement("span");
          sep.className = "sep";
          sep.textContent = "|";
          sub.appendChild(sep);
        }
        sub.appendChild(document.createTextNode(p));
      });
    } else {
      sub.textContent = svc.description || svc.unit || svc.command || svc.type;
    }
    info.appendChild(sub);

    main.appendChild(info);
    card.appendChild(main);

    if (svc.error) {
      const errBox = document.createElement("div");
      errBox.className = "card-error";
      errBox.textContent = svc.error;
      card.appendChild(errBox);
    }

    // Compact Homer-style action tag strip
    const tags = document.createElement("div");
    tags.className = "card-tags";

    if (isRunning) {
      tags.appendChild(
        makeTagBtn(
          "tag-stop",
          isBusy ? ICONS.spinner : ICONS.stop,
          isBusy ? "Stopping..." : "Stop",
          () => runServiceAction(svc, "stop"),
          isBusy
        )
      );
    } else {
      tags.appendChild(
        makeTagBtn(
          "tag-start",
          isBusy ? ICONS.spinner : ICONS.play,
          isBusy ? "Starting..." : "Start",
          () => runServiceAction(svc, "start"),
          isBusy
        )
      );
    }

    tags.appendChild(
      makeTagBtn("tag-restart", ICONS.restart, "Restart", () => runServiceAction(svc, "restart"), isBusy)
    );

    tags.appendChild(
      makeTagBtn("tag-logs", ICONS.logs, "Logs", () => openLogs(svc.id, svc.name, svc.unit || svc.command || svc.type))
    );

    if (url) {
      const link = document.createElement("a");
      link.className = "tag-btn tag-open";
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.innerHTML = `${ICONS.external}<span>Open</span>`;
      tags.appendChild(link);
    }

    card.appendChild(tags);
    return card;
  }

  async function runServiceAction(svc, action) {
    if (state.busy.has(svc.id)) return;
    state.busy.add(svc.id);
    renderServiceGroups();

    try {
      const res = await fetch(`/api/services/${encodeURIComponent(svc.id)}/${action}`, { method: "POST" });
      const data = await res.json();
      if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);
      toast(`${svc.name}: ${action}ed`, "ok");
      await fetchOverview();
    } catch (err) {
      toast(`${svc.name} ${action} failed: ${err.message}`, "err");
    } finally {
      state.busy.delete(svc.id);
      renderServiceGroups();
    }
  }

  // Log Drawer
  function openLogs(target, title, subtitle) {
    closeStream();
    state.log.open = true;
    state.log.target = target;
    state.log.lines = [];

    $("logTitle").textContent = `${title} Logs`;
    $("logSubtitle").textContent = subtitle || "";
    $("drawerBackdrop").classList.remove("hidden");
    $("logDrawer").classList.remove("hidden");
    document.body.style.overflow = "hidden";
    loadLogs();
  }

  function closeLogs() {
    closeStream();
    state.log.open = false;
    state.log.target = null;
    $("drawerBackdrop").classList.add("hidden");
    $("logDrawer").classList.add("hidden");
    $("btnJumpBottom").classList.add("hidden");
    document.body.style.overflow = "";
  }

  function closeStream() {
    if (state.log.es) {
      state.log.es.close();
      state.log.es = null;
    }
    $("liveIndicator").classList.add("hidden");
  }

  function logBasePath() {
    if (state.log.target === "system") return "/api/system/logs";
    return `/api/services/${encodeURIComponent(state.log.target)}/logs`;
  }

  async function loadLogs() {
    if (!state.log.open || !state.log.target) return;
    closeStream();

    const lines = $("selLines").value || "250";
    const follow = $("chkFollow").checked;
    state.log.lines = [];
    renderAllLogLines();

    if (follow) {
      startLogStream(lines);
    } else {
      try {
        const res = await fetch(`${logBasePath()}?lines=${encodeURIComponent(lines)}`, { cache: "no-store" });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        state.log.lines = data.lines || [];
        if (data.warning) state.log.lines.push(`[pidash warning] ${data.warning}`);
        renderAllLogLines();
      } catch (err) {
        state.log.lines = [`[pidash error] ${err.message}`];
        renderAllLogLines();
      }
    }
  }

  function startLogStream(lines) {
    const es = new EventSource(`${logBasePath()}/stream?lines=${encodeURIComponent(lines)}`);
    state.log.es = es;
    $("liveIndicator").classList.remove("hidden");

    es.addEventListener("log", (ev) => {
      let line = ev.data;
      try { line = JSON.parse(ev.data); } catch (_) {}
      appendLogLine(line);
    });

    es.addEventListener("stream_error", (ev) => {
      let msg = ev.data;
      try { msg = JSON.parse(ev.data); } catch (_) {}
      appendLogLine(`[stream error] ${msg}`);
    });

    es.onerror = () => {
      if (es.readyState === EventSource.CLOSED) $("liveIndicator").classList.add("hidden");
    };
  }

  function buildLogLineEl(line) {
    const div = document.createElement("div");
    div.className = `log-line ${levelClass(line)}`;
    const match = line.match(/^(\[?\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}[^\s\]]*\]?|\[\d{2}:\d{2}:\d{2}\])(\s+)(.*)$/);
    if (match) {
      const ts = document.createElement("span");
      ts.className = "log-ts";
      ts.textContent = match[1] + match[2];
      div.appendChild(ts);
      div.appendChild(document.createTextNode(match[3]));
    } else {
      div.textContent = line;
    }
    return div;
  }

  function scrollLogsToBottom() {
    const term = $("logTerminal");
    term.scrollTop = term.scrollHeight;
    $("btnJumpBottom").classList.add("hidden");
  }

  function updateJumpButton() {
    const term = $("logTerminal");
    const dist = term.scrollHeight - term.scrollTop - term.clientHeight;
    $("btnJumpBottom").classList.toggle("hidden", dist < 80);
  }

  function appendLogLine(line) {
    state.log.lines.push(line);
    if (state.log.lines.length > MAX_DOM_LOG_LINES) state.log.lines.shift();

    const filter = state.log.filter.trim().toLowerCase();
    if (filter && !line.toLowerCase().includes(filter)) return;

    const term = $("logTerminal");
    if (term.firstElementChild && term.firstElementChild.classList.contains("log-empty")) {
      term.innerHTML = "";
    }
    term.appendChild(buildLogLineEl(line));
    while (term.childElementCount > MAX_DOM_LOG_LINES) term.removeChild(term.firstElementChild);

    if ($("chkAutoScroll").checked) scrollLogsToBottom();
    else updateJumpButton();
  }

  function renderAllLogLines() {
    const term = $("logTerminal");
    const filter = state.log.filter.trim().toLowerCase();
    const filtered = filter
      ? state.log.lines.filter((l) => l.toLowerCase().includes(filter))
      : state.log.lines;

    term.innerHTML = "";
    if (filtered.length === 0) {
      const empty = document.createElement("div");
      empty.className = "log-empty";
      empty.textContent = state.log.es ? "Waiting for log output..." : "No log lines.";
      term.appendChild(empty);
      return;
    }

    const frag = document.createDocumentFragment();
    for (const line of filtered) frag.appendChild(buildLogLineEl(line));
    term.appendChild(frag);
    if ($("chkAutoScroll").checked) scrollLogsToBottom();
  }

  function startPolling() {
    if (state.pollTimer) clearInterval(state.pollTimer);
    state.pollTimer = setInterval(() => {
      if (!document.hidden) fetchOverview();
    }, POLL_MS);
  }

  function init() {
    applyTheme(localStorage.getItem("pidash-theme") === "light" ? "light" : "dark");
    applyLayout(localStorage.getItem("pidash-layout") === "list");

    $("btnRefresh").addEventListener("click", () => fetchOverview(true));
    $("btnTheme").addEventListener("click", () => {
      const cur = document.documentElement.getAttribute("data-theme");
      applyTheme(cur === "dark" ? "light" : "dark");
    });
    $("btnLayout").addEventListener("click", () => {
      applyLayout(!document.body.classList.contains("layout-list"));
    });

    const openSysLogs = () => openLogs("system", "System Journal", "journalctl host logs");
    $("btnSystemLogs").addEventListener("click", openSysLogs);
    $("btnFooterLogs").addEventListener("click", openSysLogs);

    $("serviceSearch").addEventListener("input", (e) => {
      state.search = e.target.value;
      renderServiceGroups();
    });

    $("btnCloseLogs").addEventListener("click", closeLogs);
    $("drawerBackdrop").addEventListener("click", closeLogs);
    $("chkFollow").addEventListener("change", loadLogs);
    $("selLines").addEventListener("change", loadLogs);
    $("btnLogRefresh").addEventListener("click", loadLogs);
    $("chkWrap").addEventListener("change", (e) => {
      $("logTerminal").classList.toggle("wrap", e.target.checked);
    });
    $("logFilter").addEventListener("input", (e) => {
      state.log.filter = e.target.value;
      renderAllLogLines();
    });
    $("logTerminal").addEventListener("scroll", updateJumpButton, { passive: true });
    $("btnJumpBottom").addEventListener("click", () => {
      $("chkAutoScroll").checked = true;
      scrollLogsToBottom();
    });
    $("btnLogCopy").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(state.log.lines.join("\n"));
        toast("Logs copied to clipboard", "ok");
      } catch (_) {
        toast("Could not copy logs", "err");
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && state.log.open) closeLogs();
    });

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) fetchOverview();
    });

    fetchOverview();
    startPolling();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
