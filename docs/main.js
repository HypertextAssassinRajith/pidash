(() => {
  const SHOTS = {
    "home-dark": {
      src: "screenshots/pidash-home-dark.webp",
      width: 1280,
      height: 1117,
      alt: "PiDash Home Board in Dark Mode",
      url: "http://raspberrypi.local:9090 — Home Board",
      tag: "HOME · DARK",
      caption:
        "Clock & uptime, circular CPU/Temp/RAM/Storage gauges, Launchpad tiles, instant Service Switches, rolling heartbeat health monitor, and live Network RX/TX sparkline.",
    },
    "media-dark": {
      src: "screenshots/pidash-media-dark.webp",
      width: 1280,
      height: 2028,
      alt: "PiDash Media Board with Plex, Jellyfin, qBittorrent, and FileBrowser Quantum",
      url: "http://raspberrypi.local:9090 — Media Board",
      tag: "MEDIA · DARK",
      caption:
        "Plex Streams & Activity with posters and HW transcode badges, Plex Libraries with one-click Scan, Recently Added posters, Jellyfin Streams, qBittorrent Downloads, and FileBrowser Quantum.",
    },
    "systems-dark": {
      src: "screenshots/pidash-systems-dark.webp",
      width: 1280,
      height: 1933,
      alt: "PiDash Systems Board with Storage Tree, Hotspot Clients, Tailscale, and Redis",
      url: "http://raspberrypi.local:9090 — Systems Board",
      tag: "SYSTEMS · DARK",
      caption:
        "TreeSize-style expandable Storage Tree, Pi Hotspot Clients with per-device speeds & time-range history, Tailscale Mesh & Peers (Direct/Relay), Uptime Heartbeats, and Redis Cache stats.",
    },
    "home-light": {
      src: "screenshots/pidash-home-light.webp",
      width: 1280,
      height: 1117,
      alt: "PiDash Home Board in Light Mode",
      url: "http://raspberrypi.local:9090 — Home Board (Light Mode)",
      tag: "HOME · LIGHT",
      caption:
        "Crisp daylight theme with one-tap toggle—all gauges, switches, service heartbeats, and network graphs adapt cleanly for bright rooms and mobile screens.",
    },
    "logs-drawer": {
      src: "screenshots/pidash-logs-drawer.webp",
      width: 1280,
      height: 800,
      alt: "PiDash Live System Journal Logs Drawer",
      url: "http://raspberrypi.local:9090 — Live System Logs",
      tag: "LOGS · LIVE SSE",
      caption:
        "Slide-over terminal drawer streaming real-time journalctl or process logs over SSE with Follow, Auto-scroll, Wrap, line count selector, instant filter, and Copy.",
    },
  };

  // Theme persistence
  const root = document.documentElement;
  const savedTheme = localStorage.getItem("pidash-docs-theme");
  if (savedTheme === "light" || savedTheme === "dark") {
    root.setAttribute("data-theme", savedTheme);
  }

  document.getElementById("themeToggle")?.addEventListener("click", () => {
    const next = root.getAttribute("data-theme") === "light" ? "dark" : "light";
    root.setAttribute("data-theme", next);
    localStorage.setItem("pidash-docs-theme", next);
  });

  // Screenshot showcase switcher with background preloading & race-safe swap
  const img = document.getElementById("showcaseImg");
  const shotViewport = document.getElementById("shotTrigger");
  const shotLoader = document.getElementById("shotLoader");
  const browserUrl = document.getElementById("browserUrl");
  const shotTag = document.getElementById("shotTag");
  const shotCaption = document.getElementById("shotCaption");
  const tabs = document.querySelectorAll(".showcase-tab");
  let currentShot = SHOTS["home-dark"];
  let loadToken = 0;

  const preloadCache = new Map();
  function preloadShot(key) {
    const item = SHOTS[key];
    if (!item) return Promise.resolve();
    if (preloadCache.has(key)) return preloadCache.get(key);
    const p = new Promise((resolve) => {
      const pre = new Image();
      pre.decoding = "async";
      const done = () => resolve(pre);
      pre.onload = () => {
        if (typeof pre.decode === "function") {
          pre.decode().then(done, done);
        } else {
          done();
        }
      };
      pre.onerror = done;
      pre.src = item.src;
    });
    preloadCache.set(key, p);
    return p;
  }

  // Mark initial image as preloaded and warm the other boards once browser is idle
  preloadShot("home-dark");
  const warmOthers = () => {
    Object.keys(SHOTS).forEach((k) => {
      if (k !== "home-dark") preloadShot(k);
    });
  };
  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(warmOthers, { timeout: 1200 });
  } else {
    setTimeout(warmOthers, 500);
  }

  function applyShotImage(item) {
    if (!img) return;
    img.width = item.width;
    img.height = item.height;
    img.alt = item.alt;
    img.src = item.src;
    shotViewport?.classList.remove("is-loading");
    shotLoader?.classList.add("hidden");
  }

  function selectShot(key) {
    const item = SHOTS[key];
    if (!item || !img) return;
    currentShot = item;
    const token = ++loadToken;

    tabs.forEach((t) => {
      const active = t.dataset.shot === key;
      t.classList.toggle("active", active);
      t.setAttribute("aria-selected", String(active));
    });
    if (browserUrl) browserUrl.textContent = item.url;
    if (shotTag) shotTag.textContent = item.tag;
    if (shotCaption) shotCaption.textContent = item.caption;

    // Show subtle loader only if the image isn't already ready in cache
    const loaderTimer = setTimeout(() => {
      if (token === loadToken) {
        shotViewport?.classList.add("is-loading");
        shotLoader?.classList.remove("hidden");
      }
    }, 80);

    preloadShot(key).then(() => {
      clearTimeout(loaderTimer);
      if (token !== loadToken) return;
      applyShotImage(item);
    });
  }

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => selectShot(tab.dataset.shot));
    tab.addEventListener("mouseenter", () => preloadShot(tab.dataset.shot));
    tab.addEventListener("focus", () => preloadShot(tab.dataset.shot));
  });

  // Keyboard shortcuts 1/2/3 when not typing in inputs
  document.addEventListener("keydown", (e) => {
    if (e.target && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
    if (e.key === "Escape") closeLightbox();
    if (e.key === "1") selectShot("home-dark");
    if (e.key === "2") selectShot("media-dark");
    if (e.key === "3") selectShot("systems-dark");
  });

  // Lightbox zoom
  const lightbox = document.getElementById("lightbox");
  const lightboxImg = document.getElementById("lightboxImg");
  const lightboxCaption = document.getElementById("lightboxCaption");

  function openLightbox() {
    if (!lightbox || !lightboxImg) return;
    lightboxImg.src = currentShot.src;
    lightboxImg.alt = currentShot.alt;
    if (lightboxCaption) lightboxCaption.textContent = currentShot.caption;
    lightbox.classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }

  function closeLightbox() {
    if (!lightbox) return;
    lightbox.classList.add("hidden");
    document.body.style.overflow = "";
  }

  document.getElementById("btnZoomShot")?.addEventListener("click", openLightbox);
  const shotTrigger = document.getElementById("shotTrigger");
  shotTrigger?.addEventListener("click", openLightbox);
  shotTrigger?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openLightbox();
    }
  });
  document.getElementById("lightboxClose")?.addEventListener("click", closeLightbox);
  lightbox?.addEventListener("click", (e) => {
    if (e.target === lightbox) closeLightbox();
  });

  // Integrations category filter
  const filterPills = document.querySelectorAll(".filter-pill");
  const intCards = document.querySelectorAll(".int-card");
  filterPills.forEach((pill) => {
    pill.addEventListener("click", () => {
      const filter = pill.dataset.filter;
      filterPills.forEach((p) => p.classList.toggle("active", p === pill));
      intCards.forEach((card) => {
        const show = filter === "all" || card.dataset.category === filter;
        card.classList.toggle("hidden", !show);
      });
    });
  });

  // Install tabs
  const installTabs = document.querySelectorAll(".install-tab");
  const installPanels = document.querySelectorAll(".install-panel");
  installTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const target = tab.dataset.install;
      installTabs.forEach((t) => {
        const active = t === tab;
        t.classList.toggle("active", active);
        t.setAttribute("aria-selected", String(active));
      });
      installPanels.forEach((p) => {
        p.classList.toggle("active", p.id === `panel-${target}`);
      });
    });
  });

  // Copy code buttons
  document.querySelectorAll(".copy-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const codeEl = document.getElementById(btn.dataset.copy);
      if (!codeEl) return;
      try {
        await navigator.clipboard.writeText(codeEl.textContent || "");
        const prev = btn.textContent;
        btn.textContent = "Copied!";
        btn.classList.add("copied");
        setTimeout(() => {
          btn.textContent = prev;
          btn.classList.remove("copied");
        }, 1800);
      } catch {
        btn.textContent = "Select & Copy";
      }
    });
  });
})();
