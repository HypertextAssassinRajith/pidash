(() => {
  "use strict";

  const POLL_MS = 3000;
  const MAX_DOM_LOG_LINES = 2000;
  const MAX_SPARK_POINTS = 24;
  const RING_CIRCUMFERENCE = 2 * Math.PI * 18; // r=18 -> ~113.097

  const ICONS = {
    play: `<svg class="ic ic-sm" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"></polygon></svg>`,
    stop: `<svg class="ic ic-sm" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="5" width="14" height="14" rx="2.5"></rect></svg>`,
    restart: `<svg class="ic ic-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>`,
    logs: `<svg class="ic ic-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"></polyline><line x1="12" y1="19" x2="20" y2="19"></line></svg>`,
    external: `<svg class="ic ic-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17L17 7"></path><polyline points="7 7 17 7 17 17"></polyline></svg>`,
    spinner: `<svg class="ic ic-sm spinning" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-6.219-8.56"></path></svg>`,
    sun: `<circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>`,
    moon: `<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>`,
  };

  // Built-in brand & category SVG icons (100% offline, zero external requests)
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
    selectedCategory: "All",
    search: "",
    busy: new Set(),
    pollTimer: null,
    history: {
      ram: [],
      cpu: [],
    },
    log: {
      open: false,
      target: null,
      title: "",
      subtitle: "",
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
    if (key && SERVICE_ICONS[key]) {
      return { svg: SERVICE_ICONS[key], key };
    }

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

  // Theme management
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("pidash-theme", theme);
    $("themeIcon").innerHTML = theme === "dark" ? ICONS.sun : ICONS.moon;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#070a12" : "#f4f7fb");
  }

  function initTheme() {
    const saved = localStorage.getItem("pidash-theme");
    applyTheme(saved === "light" ? "light" : "dark");
  }

  // Format helpers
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

  function levelClass(line) {
    const up = line.toUpperCase();
    if (up.includes("ERROR") || up.includes("FATAL") || up.includes("PANIC") || up.includes("OOM") || up.includes("FAILED")) {
      return "lvl-err";
    }
    if (up.includes("WARN")) {
      return "lvl-warn";
    }
    return "";
  }

  function sevClass(pct, warnAt, critAt) {
    if (pct >= critAt) return "crit";
    if (pct >= warnAt) return "warn";
    return "ok";
  }

  function setRing(el, pct, warnAt, critAt) {
    if (!el) return;
    const clamped = Math.max(0, Math.min(100, pct || 0));
    const offset = RING_CIRCUMFERENCE * (1 - clamped / 100);
    el.style.strokeDasharray = String(RING_CIRCUMFERENCE);
    el.style.strokeDashoffset = String(offset);
    el.classList.remove("ok", "warn", "crit");
    el.classList.add(sevClass(clamped, warnAt, critAt));
  }

  function setMiniBar(el, pct, warnAt, critAt) {
    if (!el) return;
    const clamped = Math.max(0, Math.min(100, pct || 0));
    el.style.width = `${clamped}%`;
    el.classList.remove("ok", "warn", "crit");
    el.classList.add(sevClass(clamped, warnAt, critAt));
  }

  function pushHistory(arr, val) {
    arr.push(Math.max(0, Math.min(100, val || 0)));
    if (arr.length > MAX_SPARK_POINTS) arr.shift();
  }

  function renderSparkline(svgEl, points, color) {
    if (!svgEl || points.length === 0) return;
    const w = 120;
    const h = 22;
    const pad = 2;
    const pts = points.length === 1 ? [points[0], points[0]] : points;
    const coords = pts.map((v, idx) => {
      const x = (idx / (pts.length - 1)) * w;
      const y = h - pad - (v / 100) * (h - pad * 2);
      return [x, y];
    });

    const linePath = coords
      .map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`)
      .join(" ");
    const areaPath = `${linePath} L${w},${h} L0,${h} Z`;
    const gradId = `${svgEl.id}-grad`;

    svgEl.innerHTML = `
      <defs>
        <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${color}" stop-opacity="0.32"></stop>
          <stop offset="100%" stop-color="${color}" stop-opacity="0.0"></stop>
        </linearGradient>
      </defs>
      <path d="${areaPath}" fill="url(#${gradId})"></path>
      <path d="${linePath}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path>
    `;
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
      $("connDot").title = "Connected";
      $("appTitle").textContent = data.title || "PiDash";
      document.title = `${data.title || "PiDash"} — Dashboard`;
      $("mockBadge").classList.toggle("hidden", !data.mock);

      state.system = data.system;
      state.services = data.services || [];

      renderSystem(state.system);
      renderCategoryFilters();
      renderServices();
    } catch (err) {
      $("connDot").classList.add("offline");
      $("connDot").title = `Disconnected: ${err.message}`;
      $("hostSubline").textContent = `Offline · ${err.message}`;
    } finally {
      if (manual) setTimeout(() => $("refreshIcon").classList.remove("spinning"), 260);
    }
  }

  function renderSystem(sys) {
    if (!sys) return;
    $("hostSubline").textContent = `${sys.hostname || "host"} · ${sys.os}/${sys.arch} · up ${fmtUptime(sys.uptime_seconds)}`;

    // Memory
    const mem = sys.memory || {};
    if (mem.total_bytes > 0) {
      const pct = mem.used_percent || 0;
      $("ramPct").textContent = `${pct.toFixed(0)}%`;
      setRing($("ramRing"), pct, 75, 88);
      pushHistory(state.history.ram, pct);
      const ramColor = pct >= 88 ? "#f43f5e" : pct >= 75 ? "#f59e0b" : "#10b981";
      renderSparkline($("ramSpark"), state.history.ram, ramColor);

      let meta = `${fmtBytes(mem.used_bytes)} / ${fmtBytes(mem.total_bytes)}`;
      if (mem.swap_total_bytes > 0) {
        meta += ` · Swap ${fmtBytes(mem.swap_used_bytes)}`;
      }
      $("ramMeta").textContent = meta;

      const highRam = pct >= 85;
      $("ramAlert").classList.toggle("hidden", !highRam);
      if (highRam) {
        $("ramAlertText").textContent = `High memory (${pct.toFixed(0)}% — ${fmtBytes(mem.available_bytes)} free). Stop unused services to prevent OOM kills.`;
      }
    } else {
      $("ramPct").textContent = "N/A";
      $("ramMeta").textContent = "Linux /proc/meminfo";
      $("ramAlert").classList.add("hidden");
    }

    // CPU
    const cpu = sys.cpu_percent || 0;
    $("cpuPct").textContent = `${cpu.toFixed(1)}%`;
    setRing($("cpuRing"), cpu, 70, 90);
    pushHistory(state.history.cpu, cpu);
    const cpuColor = cpu >= 90 ? "#f43f5e" : cpu >= 70 ? "#f59e0b" : "#38bdf8";
    renderSparkline($("cpuSpark"), state.history.cpu, cpuColor);
    const load = sys.load_avg || [0, 0, 0];
    $("loadMeta").textContent = `Load ${load[0].toFixed(2)} · ${load[1].toFixed(2)} · ${load[2].toFixed(2)}`;

    // Temp
    if (typeof sys.temp_celsius === "number") {
      const tPct = (sys.temp_celsius / 85) * 100;
      $("tempVal").textContent = `${sys.temp_celsius.toFixed(1)}°C`;
      setRing($("tempRing"), tPct, 75, 88);
      setMiniBar($("tempBar"), tPct, 75, 88);
    } else {
      $("tempVal").textContent = "N/A";
      setRing($("tempRing"), 0, 75, 88);
      setMiniBar($("tempBar"), 0, 75, 88);
    }
    $("uptimeMeta").textContent = `Up ${fmtUptime(sys.uptime_seconds)}`;

    // Disks
    const disks = sys.disks || [];
    if (disks.length > 0) {
      const primary = disks[0];
      $("diskPct").textContent = `${primary.used_percent.toFixed(0)}%`;
      setRing($("diskRing"), primary.used_percent, 80, 92);
      setMiniBar($("diskBar"), primary.used_percent, 80, 92);
      const summary = disks
        .map((d) => `${d.path} ${fmtBytes(d.used_bytes)}/${fmtBytes(d.total_bytes)}`)
        .join(" · ");
      $("diskMeta").textContent = summary;
      $("diskMeta").title = summary;
    } else {
      $("diskPct").textContent = "N/A";
      $("diskMeta").textContent = "No disks";
    }
  }

  function renderCategoryFilters() {
    const cats = ["All"];
    for (const s of state.services) {
      const c = s.category || "General";
      if (!cats.includes(c)) cats.push(c);
    }
    if (!cats.includes(state.selectedCategory)) {
      state.selectedCategory = "All";
    }

    const wrap = $("categoryFilters");
    wrap.innerHTML = "";
    for (const cat of cats) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.role = "tab";
      btn.ariaSelected = String(cat === state.selectedCategory);
      btn.className = `filter-pill${cat === state.selectedCategory ? " active" : ""}`;
      btn.textContent = cat;
      btn.addEventListener("click", () => {
        state.selectedCategory = cat;
        renderCategoryFilters();
        renderServices();
      });
      wrap.appendChild(btn);
    }
  }

  function renderServices() {
    const runningCount = state.services.filter((s) => s.state === "running").length;
    $("serviceSummaryText").textContent = `${runningCount} / ${state.services.length} running`;

    const totalAppMem = state.services.reduce((acc, s) => acc + (s.memory_bytes || 0), 0);
    if (totalAppMem > 0) {
      $("appsRamPill").textContent = `Apps RAM: ${fmtBytes(totalAppMem)}`;
      $("appsRamPill").classList.remove("hidden");
    } else {
      $("appsRamPill").classList.add("hidden");
    }

    const q = state.search.trim().toLowerCase();
    const list = state.services.filter((s) => {
      if (state.selectedCategory !== "All" && (s.category || "General") !== state.selectedCategory) {
        return false;
      }
      if (q) {
        const hay = `${s.name} ${s.id} ${s.description || ""} ${s.unit || ""} ${s.category || ""} ${s.port || ""}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });

    const grid = $("servicesGrid");
    grid.innerHTML = "";

    if (list.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "No services match your filter.";
      grid.appendChild(empty);
      return;
    }

    const hostTotalMem = state.system?.memory?.total_bytes || 0;
    for (const svc of list) {
      grid.appendChild(buildServiceCard(svc, hostTotalMem));
    }
  }

  function makeBtn(cls, iconHtml, label, onClick, disabled = false) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = cls;
    btn.disabled = disabled;
    btn.innerHTML = `${iconHtml}<span></span>`;
    btn.querySelector("span").textContent = label;
    btn.addEventListener("click", onClick);
    return btn;
  }

  function buildServiceCard(svc, hostTotalMem) {
    const card = document.createElement("article");
    const st = svc.state || "unknown";
    card.className = `service-card state-${st}`;

    const isBusy = state.busy.has(svc.id);
    const isRunning = st === "running" || st === "starting";

    // Top row
    const top = document.createElement("div");
    top.className = "card-top";

    const identity = document.createElement("div");
    identity.className = "card-identity";
    identity.appendChild(buildServiceIconEl(svc));

    const titleWrap = document.createElement("div");
    titleWrap.className = "card-title-wrap";

    const title = document.createElement("h3");
    title.className = "card-title";
    title.textContent = svc.name;

    const typeBadge = document.createElement("span");
    typeBadge.className = "badge badge-type";
    typeBadge.textContent = svc.type === "command" ? "cmd" : svc.type;
    title.appendChild(typeBadge);
    titleWrap.appendChild(title);

    if (svc.description) {
      const desc = document.createElement("p");
      desc.className = "card-desc";
      desc.textContent = svc.description;
      titleWrap.appendChild(desc);
    }

    identity.appendChild(titleWrap);

    const statusBadge = document.createElement("span");
    statusBadge.className = `status-badge status-${st}`;
    const dot = document.createElement("span");
    dot.className = "status-dot";
    statusBadge.appendChild(dot);
    statusBadge.appendChild(document.createTextNode(st));

    top.appendChild(identity);
    top.appendChild(statusBadge);
    card.appendChild(top);

    // Telemetry chips + subtle RAM share micro-bar
    const telemetry = document.createElement("div");
    telemetry.className = "card-telemetry";

    const chips = document.createElement("div");
    chips.className = "stat-chips";
    const items = [];
    if (svc.memory_bytes > 0) items.push(["RAM", fmtBytes(svc.memory_bytes)]);
    if (svc.uptime_seconds > 0) items.push(["Up", fmtUptime(svc.uptime_seconds)]);
    if (svc.pid > 0) items.push(["PID", String(svc.pid)]);
    if (svc.port > 0) items.push(["Port", `:${svc.port}`]);
    if (items.length === 0) {
      items.push(["Target", svc.unit || svc.command || svc.id]);
    }
    for (const [k, v] of items) {
      const chip = document.createElement("span");
      chip.className = "stat-chip";
      chip.appendChild(document.createTextNode(`${k} `));
      const strong = document.createElement("strong");
      strong.textContent = v;
      chip.appendChild(strong);
      chips.appendChild(chip);
    }
    telemetry.appendChild(chips);

    if (svc.memory_bytes > 0 && hostTotalMem > 0) {
      const pct = Math.max(2, Math.min(100, (svc.memory_bytes / hostTotalMem) * 100));
      const track = document.createElement("div");
      track.className = "ram-share-track";
      track.title = `${pct.toFixed(1)}% of total Pi RAM`;
      const fill = document.createElement("div");
      fill.className = "ram-share-fill";
      fill.style.width = `${pct.toFixed(1)}%`;
      track.appendChild(fill);
      telemetry.appendChild(track);
    }

    card.appendChild(telemetry);

    if (svc.error) {
      const errBox = document.createElement("div");
      errBox.className = "card-error";
      errBox.textContent = svc.error;
      card.appendChild(errBox);
    }

    // Actions bar
    const actions = document.createElement("div");
    actions.className = "card-actions";

    if (isRunning) {
      actions.appendChild(
        makeBtn(
          "btn btn-stop btn-sm",
          isBusy ? ICONS.spinner : ICONS.stop,
          isBusy ? "Stopping..." : "Stop",
          () => runServiceAction(svc, "stop"),
          isBusy
        )
      );
    } else {
      actions.appendChild(
        makeBtn(
          "btn btn-start btn-sm",
          isBusy ? ICONS.spinner : ICONS.play,
          isBusy ? "Starting..." : "Start",
          () => runServiceAction(svc, "start"),
          isBusy
        )
      );
    }

    actions.appendChild(
      makeBtn(
        "btn btn-sm",
        ICONS.restart,
        "Restart",
        () => runServiceAction(svc, "restart"),
        isBusy
      )
    );

    actions.appendChild(
      makeBtn(
        "btn btn-sm",
        ICONS.logs,
        "Logs",
        () => openLogs(svc.id, svc.name, svc.unit || svc.command || svc.type)
      )
    );

    const url = serviceUrl(svc);
    if (url) {
      const spacer = document.createElement("span");
      spacer.className = "spacer";
      actions.appendChild(spacer);

      const link = document.createElement("a");
      link.className = "btn btn-open btn-sm";
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.innerHTML = `<span>Open</span>${ICONS.external}`;
      actions.appendChild(link);
    }

    card.appendChild(actions);
    return card;
  }

  async function runServiceAction(svc, action) {
    if (state.busy.has(svc.id)) return;
    state.busy.add(svc.id);
    renderServices();

    try {
      const res = await fetch(`/api/services/${encodeURIComponent(svc.id)}/${action}`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok || data.ok === false) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      toast(`${svc.name}: ${action}ed`, "ok");
      await fetchOverview();
    } catch (err) {
      toast(`${svc.name} ${action} failed: ${err.message}`, "err");
    } finally {
      state.busy.delete(svc.id);
      renderServices();
    }
  }

  // Log Drawer
  function openLogs(target, title, subtitle) {
    closeStream();
    state.log.open = true;
    state.log.target = target;
    state.log.title = title;
    state.log.subtitle = subtitle || "";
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
        if (data.warning) {
          state.log.lines.push(`[pidash warning] ${data.warning}`);
        }
        renderAllLogLines();
      } catch (err) {
        state.log.lines = [`[pidash error] ${err.message}`];
        renderAllLogLines();
      }
    }
  }

  function startLogStream(lines) {
    const url = `${logBasePath()}/stream?lines=${encodeURIComponent(lines)}`;
    const es = new EventSource(url);
    state.log.es = es;
    $("liveIndicator").classList.remove("hidden");

    es.addEventListener("log", (ev) => {
      let line = ev.data;
      try {
        line = JSON.parse(ev.data);
      } catch (_) {}
      appendLogLine(line);
    });

    es.addEventListener("stream_error", (ev) => {
      let msg = ev.data;
      try {
        msg = JSON.parse(ev.data);
      } catch (_) {}
      appendLogLine(`[stream error] ${msg}`);
    });

    es.onerror = () => {
      if (es.readyState === EventSource.CLOSED) {
        $("liveIndicator").classList.add("hidden");
      }
    };
  }

  function buildLogLineEl(line) {
    const div = document.createElement("div");
    div.className = `log-line ${levelClass(line)}`;
    // Subtly dim leading ISO or bracketed timestamps so message stands out.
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
    const distFromBottom = term.scrollHeight - term.scrollTop - term.clientHeight;
    $("btnJumpBottom").classList.toggle("hidden", distFromBottom < 80);
  }

  function appendLogLine(line) {
    state.log.lines.push(line);
    if (state.log.lines.length > MAX_DOM_LOG_LINES) {
      state.log.lines.shift();
    }

    const filter = state.log.filter.trim().toLowerCase();
    if (filter && !line.toLowerCase().includes(filter)) {
      return;
    }

    const term = $("logTerminal");
    if (term.firstElementChild && term.firstElementChild.classList.contains("log-empty")) {
      term.innerHTML = "";
    }

    term.appendChild(buildLogLineEl(line));

    while (term.childElementCount > MAX_DOM_LOG_LINES) {
      term.removeChild(term.firstElementChild);
    }

    if ($("chkAutoScroll").checked) {
      scrollLogsToBottom();
    } else {
      updateJumpButton();
    }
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
    for (const line of filtered) {
      frag.appendChild(buildLogLineEl(line));
    }
    term.appendChild(frag);
    if ($("chkAutoScroll").checked) {
      scrollLogsToBottom();
    }
  }

  // Polling lifecycle
  function startPolling() {
    stopPolling();
    state.pollTimer = setInterval(() => {
      if (!document.hidden) fetchOverview();
    }, POLL_MS);
  }

  function stopPolling() {
    if (state.pollTimer) {
      clearInterval(state.pollTimer);
      state.pollTimer = null;
    }
  }

  function init() {
    initTheme();

    $("btnRefresh").addEventListener("click", () => fetchOverview(true));
    $("btnTheme").addEventListener("click", () => {
      const cur = document.documentElement.getAttribute("data-theme");
      applyTheme(cur === "dark" ? "light" : "dark");
    });
    $("btnSystemLogs").addEventListener("click", () => openLogs("system", "System Journal", "journalctl host logs"));
    $("serviceSearch").addEventListener("input", (e) => {
      state.search = e.target.value;
      renderServices();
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
      if (e.key === "Escape" && state.log.open) {
        closeLogs();
      }
    });

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) fetchOverview();
    });

    fetchOverview();
    startPolling();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
