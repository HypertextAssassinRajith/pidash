(() => {
  "use strict";

  const POLL_MS = 3000;
  const MAX_DOM_LOG_LINES = 2000;

  const ICONS = {
    play: `<svg class="ic-xs" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"></polygon></svg>`,
    stop: `<svg class="ic-xs" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="5" width="14" height="14" rx="2"></rect></svg>`,
    restart: `<svg class="ic-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>`,
    logs: `<svg class="ic-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"></polyline><line x1="12" y1="19" x2="20" y2="19"></line></svg>`,
    edit: `<svg class="ic-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>`,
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
    database: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="8" ry="3"></ellipse><path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5"></path><path d="M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3"></path></svg>`,
    monitoring: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline></svg>`,
    "smart home": `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"></path><path d="M5 9.5V20h14V9.5"></path><path d="M9.5 20v-6h5v6"></path></svg>`,
    cloud: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"></path></svg>`,
    tools: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"></path></svg>`,
    system: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="6" rx="1.8"></rect><rect x="3" y="14" width="18" height="6" rx="1.8"></rect></svg>`,
    default: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>`,
  };

  const SERVICE_ICONS = {
    qbittorrent: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="12" r="3.5"></circle><path d="M11.5 8.5v9.5"></path><path d="M14.5 6v12"></path><path d="M14.5 12c0-2 1.4-3.5 3.3-3.5s3.2 1.5 3.2 3.5-1.3 3.5-3.2 3.5-3.3-1.5-3.3-3.5z"></path></svg>`,
    jellyfin: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 2.5C9.2 2.5 3.3 14.5 4.7 17.5c1.4 3 13.2 3 14.6 0 1.4-3-4.5-15-7.3-15z"></path><path d="M12 8.2c-1.4 0-4.2 5.6-3.5 7 .7 1.4 6.3 1.4 7 0 .7-1.4-2.1-7-3.5-7z" fill="currentColor" stroke="none" opacity="0.92"></path></svg>`,
    copyparty: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4.2l2 2H19a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"></path><path d="M12 16v-5"></path><path d="M9.5 13.5 12 11l2.5 2.5"></path></svg>`,
    samba: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="6" rx="1.8"></rect><line x1="7" y1="7" x2="7.01" y2="7"></line><path d="M12 10v4"></path><path d="M6 17h12"></path><circle cx="6" cy="18.5" r="2"></circle><circle cx="12" cy="18.5" r="2"></circle><circle cx="18" cy="18.5" r="2"></circle></svg>`,
    v2raya: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 6.5 12 19.5 19.5 6.5"></path><path d="M8.5 6.5 12 12.5 15.5 6.5"></path><circle cx="12" cy="5" r="1.4" fill="currentColor" stroke="none"></circle></svg>`,
    netpong: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"></circle><path d="M16.24 7.76a6 6 0 0 1 0 8.48"></path><path d="M7.76 16.24a6 6 0 0 1 0-8.48"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path><path d="M4.93 19.07a10 10 0 0 1 0-14.14"></path></svg>`,
    ntopng: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h4l2.5-6 4 12 2.5-6H21"></path><circle cx="12" cy="12" r="9" opacity="0.35"></circle></svg>`,
    redis: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 3 21 7.5 12 12 3 7.5 12 3"></polygon><polyline points="3 12 12 16.5 21 12"></polyline><polyline points="3 16.5 12 21 21 16.5"></polyline></svg>`,
    database: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"></ellipse><path d="M4.5 5.5v13c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8v-13"></path><path d="M4.5 12c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8"></path></svg>`,
    monitoring: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline></svg>`,
    proxy: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 3 21 3 21 8"></polyline><line x1="4" y1="20" x2="21" y2="3"></line><polyline points="21 16 21 21 16 21"></polyline><line x1="15" y1="15" x2="21" y2="21"></line><line x1="4" y1="4" x2="9" y2="9"></line></svg>`,
    pihole: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-3z"></path><path d="M9.5 12.5 11.2 14.2 15 10"></path></svg>`,
    vpn: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="9" rx="2"></rect><path d="M8 11V7a4 4 0 0 1 8 0v4"></path></svg>`,
    docker: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="9" width="4" height="4" rx="0.6"></rect><rect x="9" y="9" width="4" height="4" rx="0.6"></rect><rect x="14" y="9" width="4" height="4" rx="0.6"></rect><rect x="9" y="4.5" width="4" height="4" rx="0.6"></rect><path d="M2.5 14h18.5c-.5 3.8-3.6 6-8.5 6-5.2 0-9-2.2-10-6z"></path></svg>`,
    home: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"></path><path d="M5 9.5V20h14V9.5"></path><path d="M9.5 20v-5.5h5V20"></path></svg>`,
    cloud: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"></path></svg>`,
    music: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>`,
    terminal: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"></polyline><line x1="12" y1="19" x2="20" y2="19"></line></svg>`,
    code: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"></polyline><polyline points="8 6 2 12 8 18"></polyline></svg>`,
    camera: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path><circle cx="12" cy="13" r="4"></circle></svg>`,
    book: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg>`,
    mail: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"></rect><polyline points="3 7 12 13 21 7"></polyline></svg>`,
    router: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="13" width="18" height="7" rx="2"></rect><line x1="7" y1="16.5" x2="7.01" y2="16.5"></line><line x1="11" y1="16.5" x2="11.01" y2="16.5"></line><path d="M8.5 9.5a5 5 0 0 1 7 0"></path><path d="M5.5 6.5a9.2 9.2 0 0 1 13 0"></path></svg>`,
    downloads: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>`,
    media: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="6 4 20 12 6 20 6 4"></polygon></svg>`,
    files: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4.2l2 2H19a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"></path></svg>`,
    network: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><line x1="3" y1="12" x2="21" y2="12"></line><path d="M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"></path></svg>`,
    server: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="6" rx="1.8"></rect><rect x="3" y="14" width="18" height="6" rx="1.8"></rect><line x1="7" y1="7" x2="7.01" y2="7"></line><line x1="7" y1="17" x2="7.01" y2="17"></line></svg>`,
  };

  const ICON_PICKER_OPTIONS = [
    { key: "server", label: "Server" },
    { key: "qbittorrent", label: "qBittorrent" },
    { key: "jellyfin", label: "Jellyfin" },
    { key: "copyparty", label: "CopyParty" },
    { key: "samba", label: "Samba" },
    { key: "v2raya", label: "v2rayA" },
    { key: "netpong", label: "NetPong" },
    { key: "ntopng", label: "Ntopng" },
    { key: "redis", label: "Redis" },
    { key: "database", label: "Database" },
    { key: "docker", label: "Docker" },
    { key: "pihole", label: "Pi-hole" },
    { key: "vpn", label: "VPN" },
    { key: "proxy", label: "Proxy" },
    { key: "monitoring", label: "Monitor" },
    { key: "home", label: "Home" },
    { key: "cloud", label: "Cloud" },
    { key: "music", label: "Music" },
    { key: "terminal", label: "Terminal" },
    { key: "code", label: "Code" },
    { key: "camera", label: "Camera" },
    { key: "book", label: "Books" },
    { key: "mail", label: "Mail" },
    { key: "router", label: "Router" },
    { key: "downloads", label: "Downloads" },
    { key: "media", label: "Media" },
    { key: "files", label: "Files" },
    { key: "network", label: "Network" },
  ];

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
    cfg: {
      open: false,
      tab: "visual",
      data: null,
      path: "",
      persisted: false,
      restartRequired: false,
    },
    modal: {
      open: false,
      editId: null,
      idTouched: false,
    },
    systemdUnits: null,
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
    if (hay.includes("ntop")) return { svg: SERVICE_ICONS.ntopng, key: "ntopng" };
    if (hay.includes("netpong") || hay.includes("ping") || hay.includes("pong")) return { svg: SERVICE_ICONS.netpong, key: "netpong" };
    if (hay.includes("redis")) return { svg: SERVICE_ICONS.redis, key: "redis" };
    if (hay.includes("postgres") || hay.includes("mysql") || hay.includes("mariadb") || hay.includes("mongo") || hay.includes("sqlite") || hay.includes("database")) return { svg: SERVICE_ICONS.database, key: "database" };
    if (hay.includes("pihole") || hay.includes("adguard")) return { svg: SERVICE_ICONS.pihole, key: "pihole" };
    if (hay.includes("wireguard") || hay.includes("tailscale") || hay.includes("vpn")) return { svg: SERVICE_ICONS.vpn, key: "vpn" };
    if (hay.includes("docker") || hay.includes("portainer")) return { svg: SERVICE_ICONS.docker, key: "docker" };
    if (hay.includes("nginx") || hay.includes("caddy") || hay.includes("traefik") || hay.includes("haproxy") || hay.includes("proxy")) return { svg: SERVICE_ICONS.proxy, key: "proxy" };
    if (hay.includes("grafana") || hay.includes("prometheus") || hay.includes("uptime") || hay.includes("netdata") || hay.includes("monitor")) return { svg: SERVICE_ICONS.monitoring, key: "monitoring" };
    if (hay.includes("homeassistant") || hay.includes("hass") || hay.includes("zigbee") || hay.includes("mqtt") || hay.includes("smart home")) return { svg: SERVICE_ICONS.home, key: "home" };
    if (hay.includes("nextcloud") || hay.includes("owncloud") || hay.includes("syncthing") || hay.includes("immich") || hay.includes("cloud")) return { svg: SERVICE_ICONS.cloud, key: "cloud" };
    if (hay.includes("navidrome") || hay.includes("mpd") || hay.includes("music") || hay.includes("audio")) return { svg: SERVICE_ICONS.music, key: "music" };
    if (hay.includes("gitea") || hay.includes("forgejo") || hay.includes("gitlab") || hay.includes("code")) return { svg: SERVICE_ICONS.code, key: "code" };
    if (hay.includes("frigate") || hay.includes("motion") || hay.includes("camera")) return { svg: SERVICE_ICONS.camera, key: "camera" };
    if (hay.includes("calibre") || hay.includes("wiki") || hay.includes("book")) return { svg: SERVICE_ICONS.book, key: "book" };
    if (hay.includes("mail") || hay.includes("smtp")) return { svg: SERVICE_ICONS.mail, key: "mail" };
    if (hay.includes("ssh") || hay.includes("tty") || hay.includes("terminal")) return { svg: SERVICE_ICONS.terminal, key: "terminal" };
    if (hay.includes("router") || hay.includes("wifi") || hay.includes("gateway")) return { svg: SERVICE_ICONS.router, key: "router" };
    if (hay.includes("download")) return { svg: SERVICE_ICONS.downloads, key: "downloads" };
    if (hay.includes("media")) return { svg: SERVICE_ICONS.media, key: "media" };
    if (hay.includes("file")) return { svg: SERVICE_ICONS.files, key: "files" };
    if (hay.includes("net")) return { svg: SERVICE_ICONS.network, key: "network" };
    return { svg: SERVICE_ICONS.server, key: "server" };
  }

  function buildServiceIconEl(svc, onClick = null) {
    const info = resolveServiceIcon(svc);
    const el = document.createElement(onClick ? "button" : "div");
    if (onClick) {
      el.type = "button";
      el.className = `svc-icon svc-icon-btn ic-${info.key}`;
      el.title = `Edit ${svc.name || svc.id} & icon`;
      el.setAttribute("aria-label", `Edit ${svc.name || svc.id}`);
      el.addEventListener("click", onClick);
    } else {
      el.className = `svc-icon ic-${info.key}`;
      el.setAttribute("aria-hidden", "true");
    }
    if (info.url) {
      const img = document.createElement("img");
      img.src = info.url;
      img.alt = "";
      img.loading = "lazy";
      img.onerror = () => {
        el.classList.remove("ic-custom");
        el.classList.add("ic-server");
        el.innerHTML = SERVICE_ICONS.server;
      };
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
    main.appendChild(buildServiceIconEl(svc, () => openServiceModal(svc.id)));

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

    const titleRight = document.createElement("div");
    titleRight.className = "card-title-right";

    const status = document.createElement("span");
    status.className = `status-inline status-${st}`;
    const dot = document.createElement("span");
    dot.className = "status-dot";
    status.appendChild(dot);
    status.appendChild(document.createTextNode(st === "running" ? "online" : st));
    titleRight.appendChild(status);

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "card-edit-btn";
    editBtn.title = "Edit service & icon";
    editBtn.setAttribute("aria-label", `Edit ${svc.name}`);
    editBtn.innerHTML = ICONS.edit;
    editBtn.addEventListener("click", () => openServiceModal(svc.id));
    titleRight.appendChild(editBtn);

    titleLine.appendChild(titleRight);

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

  function syncBodyScroll() {
    const locked = state.log.open || state.cfg.open || state.modal.open;
    document.body.style.overflow = locked ? "hidden" : "";
  }

  // Log Drawer
  function openLogs(target, title, subtitle) {
    if (state.cfg.open) closeConfigDrawer();
    closeStream();
    state.log.open = true;
    state.log.target = target;
    state.log.lines = [];

    $("logTitle").textContent = `${title} Logs`;
    $("logSubtitle").textContent = subtitle || "";
    $("drawerBackdrop").classList.remove("hidden");
    $("logDrawer").classList.remove("hidden");
    syncBodyScroll();
    loadLogs();
  }

  function closeLogs() {
    closeStream();
    state.log.open = false;
    state.log.target = null;
    $("logDrawer").classList.add("hidden");
    if (!state.cfg.open) $("drawerBackdrop").classList.add("hidden");
    $("btnJumpBottom").classList.add("hidden");
    syncBodyScroll();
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

  // ============================================================
  // Configuration Drawer & Add/Edit Service Modal
  // ============================================================

  async function fetchConfig() {
    const res = await fetch("/api/config", { cache: "no-store" });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    state.cfg.data = data.config;
    state.cfg.path = data.config_path || "";
    state.cfg.persisted = Boolean(data.persisted);
    state.cfg.restartRequired = Boolean(data.restart_required);
    updateCategoryPresets();
    return data;
  }

  function updateCategoryPresets() {
    const dl = $("categoryPresets");
    if (!dl || !state.cfg.data) return;
    const base = ["Downloads", "Media", "Files", "Network", "Database", "Monitoring", "Smart Home", "Tools", "General"];
    const seen = new Set(base.map((c) => c.toLowerCase()));
    const all = [...base];
    for (const s of state.cfg.data.services || []) {
      const cat = (s.category || "").trim();
      if (cat && !seen.has(cat.toLowerCase())) {
        seen.add(cat.toLowerCase());
        all.push(cat);
      }
    }
    dl.innerHTML = "";
    for (const cat of all) {
      const opt = document.createElement("option");
      opt.value = cat;
      dl.appendChild(opt);
    }
  }

  async function ensureSystemdUnitsLoaded() {
    if (state.systemdUnits !== null) return;
    try {
      const res = await fetch("/api/system/units", { cache: "no-store" });
      const data = await res.json();
      state.systemdUnits = Array.isArray(data.units) ? data.units : [];
      const dl = $("systemdUnitsList");
      dl.innerHTML = "";
      for (const u of state.systemdUnits) {
        const opt = document.createElement("option");
        opt.value = u;
        dl.appendChild(opt);
      }
      if (state.systemdUnits.length > 0) {
        $("unitsHint").textContent = `Exact systemd unit name (${state.systemdUnits.length} units detected on host).`;
      }
    } catch (_) {
      state.systemdUnits = [];
    }
  }

  function renderConfigNotice() {
    const el = $("cfgModeNotice");
    const msgs = [];
    if (!state.cfg.persisted) {
      msgs.push("Demo mode: edits apply live in memory (start PiDash with a config.json file to persist changes to disk).");
    }
    if (state.cfg.restartRequired) {
      msgs.push("Listen address was changed — restart PiDash for the new port/address to take effect.");
    }
    if (msgs.length > 0) {
      el.textContent = msgs.join(" ");
      el.classList.remove("hidden");
    } else {
      el.classList.add("hidden");
    }
  }

  function renderConfigDrawer() {
    const cfg = state.cfg.data;
    if (!cfg) return;

    $("cfgPathSub").textContent = state.cfg.path || "In-memory config (Demo mode)";
    renderConfigNotice();

    // General Settings fields
    $("cfgTitle").value = cfg.title || "";
    $("cfgListen").value = cfg.listen || "0.0.0.0:9090";
    $("cfgDisks").value = (cfg.disks || ["/"]).join(", ");
    $("cfgLogLines").value = String(cfg.log_buffer_lines || 500);
    $("cfgUseSudo").checked = Boolean(cfg.use_sudo);
    $("generalFormError").classList.add("hidden");

    // Managed Services list
    const services = cfg.services || [];
    $("cfgServicesCount").textContent = `(${services.length})`;
    const listEl = $("cfgServicesList");
    listEl.innerHTML = "";

    services.forEach((svc, idx) => {
      const row = document.createElement("div");
      row.className = "cfg-svc-row";
      row.appendChild(buildServiceIconEl(svc));

      const info = document.createElement("div");
      info.className = "cfg-svc-info";
      const nameEl = document.createElement("div");
      nameEl.className = "cfg-svc-name";
      nameEl.textContent = svc.name || svc.id;
      const metaParts = [svc.category || "General", svc.type];
      if (svc.unit) metaParts.push(svc.unit);
      else if (svc.command) metaParts.push(svc.command);
      if (svc.port) metaParts.push(`:${svc.port}`);
      const metaEl = document.createElement("div");
      metaEl.className = "cfg-svc-meta";
      metaEl.textContent = metaParts.join(" · ");
      info.appendChild(nameEl);
      info.appendChild(metaEl);
      row.appendChild(info);

      const actions = document.createElement("div");
      actions.className = "cfg-svc-actions";

      const upBtn = document.createElement("button");
      upBtn.type = "button";
      upBtn.className = "mini-icon-btn";
      upBtn.title = "Move up";
      upBtn.textContent = "↑";
      upBtn.disabled = idx === 0;
      upBtn.addEventListener("click", () => moveService(idx, idx - 1));
      actions.appendChild(upBtn);

      const downBtn = document.createElement("button");
      downBtn.type = "button";
      downBtn.className = "mini-icon-btn";
      downBtn.title = "Move down";
      downBtn.textContent = "↓";
      downBtn.disabled = idx === services.length - 1;
      downBtn.addEventListener("click", () => moveService(idx, idx + 1));
      actions.appendChild(downBtn);

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "mini-icon-btn";
      editBtn.title = "Edit service & icon";
      editBtn.textContent = "Edit";
      editBtn.addEventListener("click", () => openServiceModal(svc.id));
      actions.appendChild(editBtn);

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "mini-icon-btn danger";
      delBtn.title = services.length <= 1 ? "At least one service is required" : "Delete service";
      delBtn.textContent = "×";
      delBtn.disabled = services.length <= 1;
      delBtn.addEventListener("click", () => deleteServiceById(svc.id, svc.name || svc.id));
      actions.appendChild(delBtn);

      row.appendChild(actions);
      listEl.appendChild(row);
    });

    // Raw JSON editor
    $("rawConfigEditor").value = JSON.stringify(cfg, null, 2) + "\n";
    $("rawConfigError").classList.add("hidden");
    validateRawJsonIndicator();
  }

  function switchConfigTab(tab) {
    state.cfg.tab = tab;
    const isVisual = tab === "visual";
    $("tabBtnVisual").classList.toggle("active", isVisual);
    $("tabBtnVisual").setAttribute("aria-selected", String(isVisual));
    $("tabBtnRaw").classList.toggle("active", !isVisual);
    $("tabBtnRaw").setAttribute("aria-selected", String(!isVisual));
    $("cfgTabVisual").classList.toggle("hidden", !isVisual);
    $("cfgTabRaw").classList.toggle("hidden", isVisual);
  }

  async function openConfigDrawer(tab = "visual") {
    if (state.log.open) closeLogs();
    state.cfg.open = true;
    switchConfigTab(tab);
    $("drawerBackdrop").classList.remove("hidden");
    $("configDrawer").classList.remove("hidden");
    syncBodyScroll();

    try {
      await fetchConfig();
      renderConfigDrawer();
    } catch (err) {
      toast(`Failed to load config: ${err.message}`, "err");
    }
  }

  function closeConfigDrawer() {
    state.cfg.open = false;
    $("configDrawer").classList.add("hidden");
    if (!state.log.open) $("drawerBackdrop").classList.add("hidden");
    syncBodyScroll();
  }

  async function saveFullConfig(newCfg, successMsg = "Configuration saved & applied") {
    const res = await fetch("/api/config", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newCfg),
    });
    const data = await res.json();
    if (!res.ok || data.ok === false) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    state.cfg.data = data.config;
    state.cfg.persisted = Boolean(data.persisted);
    state.cfg.restartRequired = Boolean(data.restart_required);
    updateCategoryPresets();
    if (state.cfg.open) renderConfigDrawer();
    await fetchOverview();
    toast(data.restart_required ? `${successMsg} (restart PiDash for listen address)` : successMsg, "ok");
    return data;
  }

  async function saveGeneralSettings(e) {
    e.preventDefault();
    const errEl = $("generalFormError");
    errEl.classList.add("hidden");
    if (!state.cfg.data) return;

    const btn = $("btnSaveGeneral");
    btn.disabled = true;
    try {
      const disks = $("cfgDisks").value
        .split(/[,\n]+/)
        .map((d) => d.trim())
        .filter(Boolean);
      const logLines = parseInt($("cfgLogLines").value, 10) || 500;
      const updated = {
        ...state.cfg.data,
        title: $("cfgTitle").value.trim(),
        listen: $("cfgListen").value.trim(),
        disks: disks.length > 0 ? disks : ["/"],
        log_buffer_lines: logLines,
        use_sudo: $("cfgUseSudo").checked,
      };
      await saveFullConfig(updated, "Server settings saved");
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    } finally {
      btn.disabled = false;
    }
  }

  async function moveService(fromIdx, toIdx) {
    if (!state.cfg.data) return;
    const list = [...(state.cfg.data.services || [])];
    if (toIdx < 0 || toIdx >= list.length) return;
    const [item] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, item);
    try {
      await saveFullConfig({ ...state.cfg.data, services: list }, "Service order updated");
    } catch (err) {
      toast(`Reorder failed: ${err.message}`, "err");
    }
  }

  async function deleteServiceById(id, name) {
    if (!window.confirm(`Remove "${name}" from config.json?`)) return false;
    try {
      const res = await fetch(`/api/services/${encodeURIComponent(id)}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);
      state.cfg.data = data.config;
      updateCategoryPresets();
      if (state.cfg.open) renderConfigDrawer();
      await fetchOverview();
      toast(`Removed ${name}`, "ok");
      return true;
    } catch (err) {
      toast(`Delete failed: ${err.message}`, "err");
      return false;
    }
  }

  function validateRawJsonIndicator() {
    const statusEl = $("rawJsonStatus");
    try {
      JSON.parse($("rawConfigEditor").value);
      statusEl.textContent = "Valid JSON";
      statusEl.className = "json-status ok";
      return true;
    } catch (err) {
      statusEl.textContent = err.message;
      statusEl.className = "json-status err";
      return false;
    }
  }

  async function saveRawConfig() {
    const errEl = $("rawConfigError");
    errEl.classList.add("hidden");

    let parsed;
    try {
      parsed = JSON.parse($("rawConfigEditor").value);
    } catch (err) {
      errEl.textContent = `JSON syntax error: ${err.message}`;
      errEl.classList.remove("hidden");
      return;
    }

    const btn = $("btnRawSave");
    btn.disabled = true;
    try {
      await saveFullConfig(parsed, "config.json saved & reloaded");
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    } finally {
      btn.disabled = false;
    }
  }

  // Icon Picker & Service Modal
  function slugifyId(name) {
    return (name || "")
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^[^a-z0-9]+/, "")
      .replace(/-+$/, "")
      .slice(0, 64);
  }

  function buildIconPickerGrid() {
    const grid = $("iconPickerGrid");
    grid.innerHTML = "";
    for (const opt of ICON_PICKER_OPTIONS) {
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = "icon-tile";
      tile.dataset.iconKey = opt.key;
      tile.title = opt.label;
      tile.appendChild(buildServiceIconEl({ icon: opt.key }));
      const lbl = document.createElement("span");
      lbl.className = "icon-tile-label";
      lbl.textContent = opt.label;
      tile.appendChild(lbl);
      tile.addEventListener("click", () => {
        $("svcIconCustom").value = opt.key;
        syncServiceModalPreview();
      });
      grid.appendChild(tile);
    }
  }

  function syncServiceTypeFields() {
    const t = $("svcType").value;
    $("fieldsSystemd").classList.toggle("hidden", t !== "systemd");
    $("fieldsCommand").classList.toggle("hidden", t !== "command");
    $("fieldsScript").classList.toggle("hidden", t !== "script");
    syncServiceModalPreview();
  }

  function syncServiceModalPreview() {
    const iconVal = $("svcIconCustom").value.trim();
    const nameVal = $("svcName").value.trim() || "New Service";
    const idVal = $("svcId").value.trim();
    const catVal = $("svcCategory").value.trim() || "General";
    const typeVal = $("svcType").value;
    const unitVal = $("svcUnit").value.trim();
    const portVal = parseInt($("svcPort").value, 10) || 0;

    const previewWrap = $("svcIconPreviewWrap");
    previewWrap.innerHTML = "";
    previewWrap.appendChild(
      buildServiceIconEl({
        id: idVal,
        name: nameVal,
        category: catVal,
        unit: unitVal,
        icon: iconVal,
      })
    );

    $("svcPreviewName").textContent = nameVal;
    const subParts = [catVal, typeVal];
    if (portVal > 0) subParts.push(`:${portVal}`);
    $("svcPreviewSub").textContent = subParts.join(" · ");

    const lowerIcon = iconVal.toLowerCase();
    for (const tile of $("iconPickerGrid").querySelectorAll(".icon-tile")) {
      tile.classList.toggle("selected", tile.dataset.iconKey === lowerIcon);
    }
  }

  function handleIconFileUpload(file) {
    if (!file) return;
    const errEl = $("svcFormError");
    errEl.classList.add("hidden");

    if (file.type === "image/svg+xml" && file.size <= 16 * 1024) {
      const reader = new FileReader();
      reader.onload = () => {
        $("svcIconCustom").value = String(reader.result || "");
        syncServiceModalPreview();
        toast("Custom SVG icon loaded", "ok");
      };
      reader.readAsDataURL(file);
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 96;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        const scale = Math.max(size / img.width, size / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        const dataUrl = canvas.toDataURL("image/png");
        $("svcIconCustom").value = dataUrl;
        syncServiceModalPreview();
        toast("Custom icon resized & ready to save", "ok");
      };
      img.onerror = () => {
        errEl.textContent = "Could not read selected image file.";
        errEl.classList.remove("hidden");
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  }

  async function openServiceModal(editId = null) {
    $("svcFormError").classList.add("hidden");
    try {
      await fetchConfig();
    } catch (err) {
      toast(`Failed to load config: ${err.message}`, "err");
      return;
    }
    ensureSystemdUnitsLoaded();

    state.modal.open = true;
    state.modal.editId = editId;
    state.modal.idTouched = Boolean(editId);

    const isEdit = Boolean(editId);
    const svc = isEdit
      ? (state.cfg.data.services || []).find((s) => s.id === editId)
      : null;

    if (isEdit && !svc) {
      toast(`Service "${editId}" not found`, "err");
      state.modal.open = false;
      return;
    }

    $("svcModalTitle").textContent = isEdit ? `Edit Service — ${svc.name || svc.id}` : "Add Service";
    $("btnSaveSvc").textContent = isEdit ? "Save Changes" : "Add Service";

    const delBtn = $("btnDeleteSvc");
    delBtn.classList.toggle("hidden", !isEdit);
    const isOnlyService = (state.cfg.data.services || []).length <= 1;
    delBtn.disabled = isEdit && isOnlyService;
    delBtn.title = isOnlyService ? "At least one service must remain in config.json" : "";

    $("svcName").value = svc ? (svc.name || "") : "";
    $("svcId").value = svc ? (svc.id || "") : "";
    $("svcCategory").value = svc ? (svc.category || "") : "";
    $("svcDesc").value = svc ? (svc.description || "") : "";
    $("svcIconCustom").value = svc ? (svc.icon || "") : "";
    $("svcType").value = svc ? (svc.type || "systemd") : "systemd";

    // Type-specific fields
    $("svcUnit").value = svc ? (svc.unit || "") : "";
    $("svcCommand").value = svc ? (svc.command || "") : "";
    $("svcWorkDir").value = svc ? (svc.workdir || "") : "";
    $("svcArgs").value = svc && Array.isArray(svc.args) ? svc.args.join("\n") : "";
    $("svcEnv").value = svc && svc.env
      ? Object.entries(svc.env).map(([k, v]) => `${k}=${v}`).join("\n")
      : "";
    $("svcAutoStart").checked = Boolean(svc && svc.auto_start);

    $("svcStartCmd").value = svc ? (svc.start_cmd || "") : "";
    $("svcStopCmd").value = svc ? (svc.stop_cmd || "") : "";
    $("svcRestartCmd").value = svc ? (svc.restart_cmd || "") : "";
    $("svcStatusCmd").value = svc ? (svc.status_cmd || "") : "";
    $("svcLogFile").value = svc ? (svc.log_file || "") : "";

    // Web UI fields
    $("svcPort").value = svc && svc.port ? String(svc.port) : "";
    $("svcUrlScheme").value = svc && svc.url_scheme ? svc.url_scheme : "http";
    $("svcUrlPath").value = svc && svc.url_path ? svc.url_path : "/";
    $("svcUrl").value = svc ? (svc.url || "") : "";

    syncServiceTypeFields();

    $("modalBackdrop").classList.remove("hidden");
    $("serviceModal").classList.remove("hidden");
    syncBodyScroll();
    setTimeout(() => $("svcName").focus(), 20);
  }

  function closeServiceModal() {
    state.modal.open = false;
    state.modal.editId = null;
    $("modalBackdrop").classList.add("hidden");
    $("serviceModal").classList.add("hidden");
    syncBodyScroll();
  }

  function collectServiceFormData() {
    const type = $("svcType").value;
    const payload = {
      id: $("svcId").value.trim(),
      name: $("svcName").value.trim(),
      type,
    };

    const desc = $("svcDesc").value.trim();
    if (desc) payload.description = desc;
    const cat = $("svcCategory").value.trim();
    if (cat) payload.category = cat;
    const icon = $("svcIconCustom").value.trim();
    if (icon) payload.icon = icon;

    const portRaw = $("svcPort").value.trim();
    if (portRaw !== "") {
      const portNum = parseInt(portRaw, 10);
      if (Number.isNaN(portNum) || portNum < 0 || portNum > 65535) {
        throw new Error("Port must be a number between 0 and 65535");
      }
      if (portNum > 0) payload.port = portNum;
    }

    const scheme = $("svcUrlScheme").value.trim();
    if (scheme && scheme !== "http") payload.url_scheme = scheme;
    const urlPath = $("svcUrlPath").value.trim();
    if (urlPath && urlPath !== "/") payload.url_path = urlPath;
    const fullUrl = $("svcUrl").value.trim();
    if (fullUrl) payload.url = fullUrl;

    if (type === "systemd") {
      payload.unit = $("svcUnit").value.trim();
      if (!payload.unit) throw new Error("Systemd unit name is required (e.g. redis-server.service)");
    } else if (type === "command") {
      payload.command = $("svcCommand").value.trim();
      if (!payload.command) throw new Error("Command binary or script path is required");
      const args = $("svcArgs").value
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0);
      if (args.length > 0) payload.args = args;
      const workdir = $("svcWorkDir").value.trim();
      if (workdir) payload.workdir = workdir;
      const envLines = $("svcEnv").value
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0);
      if (envLines.length > 0) {
        const envObj = {};
        for (const line of envLines) {
          const eq = line.indexOf("=");
          if (eq <= 0) throw new Error(`Invalid env entry "${line}" (use KEY=VALUE)`);
          envObj[line.slice(0, eq).trim()] = line.slice(eq + 1);
        }
        payload.env = envObj;
      }
      if ($("svcAutoStart").checked) payload.auto_start = true;
    } else if (type === "script") {
      payload.start_cmd = $("svcStartCmd").value.trim();
      payload.stop_cmd = $("svcStopCmd").value.trim();
      if (!payload.start_cmd || !payload.stop_cmd) {
        throw new Error("Both Start Command and Stop Command are required for script services");
      }
      const restartCmd = $("svcRestartCmd").value.trim();
      if (restartCmd) payload.restart_cmd = restartCmd;
      const statusCmd = $("svcStatusCmd").value.trim();
      if (statusCmd) payload.status_cmd = statusCmd;
      const logFile = $("svcLogFile").value.trim();
      if (logFile) payload.log_file = logFile;
    }

    return payload;
  }

  async function submitServiceForm(e) {
    e.preventDefault();
    const errEl = $("svcFormError");
    errEl.classList.add("hidden");

    let payload;
    try {
      payload = collectServiceFormData();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
      return;
    }

    const isEdit = Boolean(state.modal.editId);
    const url = isEdit
      ? `/api/services/${encodeURIComponent(state.modal.editId)}`
      : "/api/services";
    const method = isEdit ? "PUT" : "POST";

    const btn = $("btnSaveSvc");
    btn.disabled = true;
    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || data.ok === false) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      state.cfg.data = data.config;
      updateCategoryPresets();
      closeServiceModal();
      if (state.cfg.open) renderConfigDrawer();
      await fetchOverview();
      toast(isEdit ? `Updated ${payload.name || payload.id}` : `Added ${payload.name || payload.id}`, "ok");
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    } finally {
      btn.disabled = false;
    }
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

    $("btnAddService").addEventListener("click", () => openServiceModal(null));
    $("btnCfgAddService").addEventListener("click", () => openServiceModal(null));
    $("btnOpenConfig").addEventListener("click", () => openConfigDrawer("visual"));
    $("btnFooterConfig").addEventListener("click", () => openConfigDrawer("raw"));
    $("btnCloseConfig").addEventListener("click", closeConfigDrawer);

    $("tabBtnVisual").addEventListener("click", () => switchConfigTab("visual"));
    $("tabBtnRaw").addEventListener("click", () => switchConfigTab("raw"));
    $("generalSettingsForm").addEventListener("submit", saveGeneralSettings);

    $("rawConfigEditor").addEventListener("input", validateRawJsonIndicator);
    $("rawConfigEditor").addEventListener("keydown", (e) => {
      if (e.key === "Tab") {
        e.preventDefault();
        const ta = e.target;
        const start = ta.selectionStart;
        const end = ta.selectionEnd;
        ta.value = ta.value.slice(0, start) + "  " + ta.value.slice(end);
        ta.selectionStart = ta.selectionEnd = start + 2;
      }
    });
    $("btnRawFormat").addEventListener("click", () => {
      try {
        const parsed = JSON.parse($("rawConfigEditor").value);
        $("rawConfigEditor").value = JSON.stringify(parsed, null, 2) + "\n";
        $("rawConfigError").classList.add("hidden");
        validateRawJsonIndicator();
      } catch (err) {
        $("rawConfigError").textContent = `Cannot format invalid JSON: ${err.message}`;
        $("rawConfigError").classList.remove("hidden");
      }
    });
    $("btnRawReload").addEventListener("click", async () => {
      try {
        await fetchConfig();
        renderConfigDrawer();
        toast("Reloaded config.json from server", "ok");
      } catch (err) {
        toast(`Reload failed: ${err.message}`, "err");
      }
    });
    $("btnRawDownload").addEventListener("click", () => {
      const blob = new Blob([$("rawConfigEditor").value], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "config.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    $("btnRawSave").addEventListener("click", saveRawConfig);

    buildIconPickerGrid();
    $("btnCloseSvcModal").addEventListener("click", closeServiceModal);
    $("btnCancelSvc").addEventListener("click", closeServiceModal);
    $("modalBackdrop").addEventListener("click", closeServiceModal);
    $("svcForm").addEventListener("submit", submitServiceForm);
    $("svcType").addEventListener("change", syncServiceTypeFields);
    $("svcName").addEventListener("input", () => {
      if (!state.modal.editId && !state.modal.idTouched) {
        $("svcId").value = slugifyId($("svcName").value);
      }
      syncServiceModalPreview();
    });
    $("svcId").addEventListener("input", () => {
      state.modal.idTouched = true;
      syncServiceModalPreview();
    });
    for (const id of ["svcCategory", "svcIconCustom", "svcUnit", "svcPort"]) {
      $(id).addEventListener("input", syncServiceModalPreview);
    }
    $("btnIconAuto").addEventListener("click", () => {
      $("svcIconCustom").value = "";
      syncServiceModalPreview();
    });
    $("svcIconFile").addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      handleIconFileUpload(file);
      e.target.value = "";
    });
    $("btnDeleteSvc").addEventListener("click", async () => {
      if (!state.modal.editId) return;
      const ok = await deleteServiceById(state.modal.editId, $("svcName").value.trim() || state.modal.editId);
      if (ok) closeServiceModal();
    });

    $("serviceSearch").addEventListener("input", (e) => {
      state.search = e.target.value;
      renderServiceGroups();
    });

    $("btnCloseLogs").addEventListener("click", closeLogs);
    $("drawerBackdrop").addEventListener("click", () => {
      if (state.log.open) closeLogs();
      if (state.cfg.open) closeConfigDrawer();
    });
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
      if (e.key !== "Escape") return;
      if (state.modal.open) closeServiceModal();
      else if (state.cfg.open) closeConfigDrawer();
      else if (state.log.open) closeLogs();
    });

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) fetchOverview();
    });

    fetchOverview();
    startPolling();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
