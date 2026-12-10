(() => {
  "use strict";

  const LIVE_POLL_MS = 1000;
  const POLL_MS = 3000;
  const INTEG_POLL_MS = 4000;
  const MAX_DOM_LOG_LINES = 2000;
  const MAX_HISTORY_TICKS = 20;
  const MAX_NET_HISTORY_TICKS = 30;
  const FAST_INTEG_TYPES = new Set(["plex", "jellyfin", "qbittorrent", "redis", "pihole"]);
  const SYSTEM_WIDGET_TYPES = new Set(["system_rings", "network_io", "clock"]);
  const SERVICE_WIDGET_TYPES = new Set(["service_switches", "launchpad", "health_monitor"]);
  const WIDTH_STEPS = [2, 3, 4, 5, 6, 8, 9, 12];
  const MIN_ROWS = 1;
  const MAX_ROWS = 6;
  const GRID_ROW_UNIT = 146; // 132px row + 14px gap

  const ICONS = {
    restart: `<svg class="ic-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>`,
    logs: `<svg class="ic-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"></polyline><line x1="12" y1="19" x2="20" y2="19"></line></svg>`,
    edit: `<svg class="ic-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>`,
    external: `<svg class="ic-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>`,
    gear: `<svg class="ic-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>`,
    clock: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15.5 14"></polyline></svg>`,
    activity: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline></svg>`,
    switches: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="7"></rect><circle cx="15" cy="12" r="3" fill="currentColor"></circle></svg>`,
    launchpad: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"></rect><rect x="14" y="3" width="7" height="7" rx="1.5"></rect><rect x="3" y="14" width="7" height="7" rx="1.5"></rect><rect x="14" y="14" width="7" height="7" rx="1.5"></rect></svg>`,
    shield: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-3z"></path></svg>`,
    network: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.55a11 11 0 0 1 14.08 0"></path><path d="M1.42 9a16 16 0 0 1 21.16 0"></path><path d="M8.53 16.11a6 6 0 0 1 6.95 0"></path><circle cx="12" cy="20" r="1"></circle></svg>`,
    hotspot: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2.2" fill="currentColor"></circle><path d="M16.24 7.76a6 6 0 0 1 0 8.48"></path><path d="M7.76 16.24a6 6 0 0 1 0-8.48"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path><path d="M4.93 19.07a10 10 0 0 1 0-14.14"></path></svg>`,
    download: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>`,
    media: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"></rect><polygon points="10 9 15 12 10 15 10 9" fill="currentColor"></polygon></svg>`,
    plex: `<svg class="ic" viewBox="0 0 24 24" fill="currentColor"><path d="M8.5 4h4.2l5.8 8-5.8 8H8.5l5.8-8L8.5 4z"></path></svg>`,
    library: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg>`,
    recent: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"></rect><line x1="7" y1="4" x2="7" y2="20"></line><line x1="17" y1="4" x2="17" y2="20"></line><line x1="2" y1="12" x2="22" y2="12"></line></svg>`,
    database: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"></ellipse><path d="M4.5 5.5v13c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8v-13"></path></svg>`,
    tailscale: `<svg class="ic" viewBox="0 0 24 24" fill="currentColor"><circle cx="5.5" cy="5.5" r="2" opacity="0.35"></circle><circle cx="12" cy="5.5" r="2" opacity="0.35"></circle><circle cx="18.5" cy="5.5" r="2" opacity="0.35"></circle><circle cx="5.5" cy="12" r="2"></circle><circle cx="12" cy="12" r="2"></circle><circle cx="18.5" cy="12" r="2"></circle><circle cx="5.5" cy="18.5" r="2" opacity="0.35"></circle><circle cx="12" cy="18.5" r="2"></circle><circle cx="18.5" cy="18.5" r="2" opacity="0.35"></circle></svg>`,
    filebrowser: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4.2l2 2H19a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"></path><circle cx="12" cy="13" r="2.2"></circle><path d="M12 10.8V9.5M12 16.5v-1.3M9.8 13H8.5M15.5 13h-1.3"></path></svg>`,
    share: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line></svg>`,
    diskTree: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6z"></path><line x1="7" y1="12" x2="17" y2="12"></line><line x1="7" y1="16" x2="13" y2="16"></line></svg>`,
    folder: `<svg class="ic-xs" viewBox="0 0 24 24" fill="currentColor"><path d="M3 6a2 2 0 0 1 2-2h4.2l2 2H19a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6z"></path></svg>`,
    file: `<svg class="ic-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>`,
    chevronRight: `<svg class="ic-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>`,
    note: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="8" y1="13" x2="16" y2="13"></line><line x1="8" y1="17" x2="13" y2="17"></line></svg>`,
  };

  const SERVICE_ICONS = {
    qbittorrent: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="12" r="3.5"></circle><path d="M11.5 8.5v9.5"></path><path d="M14.5 6v12"></path><path d="M14.5 12c0-2 1.4-3.5 3.3-3.5s3.2 1.5 3.2 3.5-1.3 3.5-3.2 3.5-3.3-1.5-3.3-3.5z"></path></svg>`,
    jellyfin: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 2.5C9.2 2.5 3.3 14.5 4.7 17.5c1.4 3 13.2 3 14.6 0 1.4-3-4.5-15-7.3-15z"></path><path d="M12 8.2c-1.4 0-4.2 5.6-3.5 7 .7 1.4 6.3 1.4 7 0 .7-1.4-2.1-7-3.5-7z" fill="currentColor" stroke="none" opacity="0.92"></path></svg>`,
    plex: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8.5 4h4.2l5.8 8-5.8 8H8.5l5.8-8L8.5 4z"></path></svg>`,
    copyparty: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4.2l2 2H19a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"></path><path d="M12 16v-5"></path><path d="M9.5 13.5 12 11l2.5 2.5"></path></svg>`,
    filebrowser: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4.2l2 2H19a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"></path><circle cx="12" cy="13" r="2.2"></circle><path d="M12 10.8V9.5M12 16.5v-1.3M9.8 13H8.5M15.5 13h-1.3"></path></svg>`,
    samba: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="6" rx="1.8"></rect><line x1="7" y1="7" x2="7.01" y2="7"></line><path d="M12 10v4"></path><path d="M6 17h12"></path><circle cx="6" cy="18.5" r="2"></circle><circle cx="12" cy="18.5" r="2"></circle><circle cx="18" cy="18.5" r="2"></circle></svg>`,
    v2raya: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 6.5 12 19.5 19.5 6.5"></path><path d="M8.5 6.5 12 12.5 15.5 6.5"></path><circle cx="12" cy="5" r="1.4" fill="currentColor" stroke="none"></circle></svg>`,
    netpong: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"></circle><path d="M16.24 7.76a6 6 0 0 1 0 8.48"></path><path d="M7.76 16.24a6 6 0 0 1 0-8.48"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path><path d="M4.93 19.07a10 10 0 0 1 0-14.14"></path></svg>`,
    ntopng: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h4l2.5-6 4 12 2.5-6H21"></path><circle cx="12" cy="12" r="9" opacity="0.35"></circle></svg>`,
    redis: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 3 21 7.5 12 12 3 7.5 12 3"></polygon><polyline points="3 12 12 16.5 21 12"></polyline><polyline points="3 16.5 12 21 21 16.5"></polyline></svg>`,
    database: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"></ellipse><path d="M4.5 5.5v13c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8v-13"></path><path d="M4.5 12c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8"></path></svg>`,
    monitoring: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline></svg>`,
    proxy: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 3 21 3 21 8"></polyline><line x1="4" y1="20" x2="21" y2="3"></line><polyline points="21 16 21 21 16 21"></polyline><line x1="15" y1="15" x2="21" y2="21"></line><line x1="4" y1="4" x2="9" y2="9"></line></svg>`,
    pihole: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-3z"></path><path d="M9.5 12.5 11.2 14.2 15 10"></path></svg>`,
    tailscale: `<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5.5" cy="5.5" r="2" opacity="0.35"></circle><circle cx="12" cy="5.5" r="2" opacity="0.35"></circle><circle cx="18.5" cy="5.5" r="2" opacity="0.35"></circle><circle cx="5.5" cy="12" r="2"></circle><circle cx="12" cy="12" r="2"></circle><circle cx="18.5" cy="12" r="2"></circle><circle cx="5.5" cy="18.5" r="2" opacity="0.35"></circle><circle cx="12" cy="18.5" r="2"></circle><circle cx="18.5" cy="18.5" r="2" opacity="0.35"></circle></svg>`,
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
    { key: "plex", label: "Plex" },
    { key: "filebrowser", label: "FileBrowser" },
    { key: "copyparty", label: "CopyParty" },
    { key: "samba", label: "Samba" },
    { key: "v2raya", label: "v2rayA" },
    { key: "netpong", label: "NetPong" },
    { key: "ntopng", label: "Ntopng" },
    { key: "redis", label: "Redis" },
    { key: "database", label: "Database" },
    { key: "docker", label: "Docker" },
    { key: "pihole", label: "Pi-hole" },
    { key: "tailscale", label: "Tailscale" },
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

  const WIDGET_CATALOG = [
    { type: "service_switches", title: "Server Control Switches", desc: "Toggle services on/off, restart, open Web UI & view logs", defaultCols: 12, defaultRows: 2, icon: "switches", supportsCategory: true },
    { type: "system_rings", title: "System Vitals & Storage", desc: "Circular gauges for CPU, Temp, RAM, Swap & Disk mount bars", defaultCols: 6, defaultRows: 2, icon: "activity" },
    { type: "launchpad", title: "App Launchpad", desc: "Quick-launch tiles with live online status dots", defaultCols: 4, defaultRows: 2, icon: "launchpad", supportsCategory: true },
    { type: "health_monitor", title: "Service Health Monitor", desc: "Uptime status summary and rolling heartbeat bar strip", defaultCols: 6, defaultRows: 3, icon: "shield" },
    { type: "network_io", title: "Network Throughput", desc: "Live host RX/TX bandwidth speeds & sparkline", defaultCols: 6, defaultRows: 2, icon: "network" },
    { type: "hotspot", title: "Pi Hotspot Clients", desc: "Connected Wi-Fi hotspot devices with live upload & download speeds", defaultCols: 6, defaultRows: 3, icon: "hotspot", supportsInterface: true },
    { type: "disk_tree", title: "Storage Tree (TreeSize)", desc: "Expandable folder size tree to find what is using disk space", defaultCols: 12, defaultRows: 3, icon: "diskTree", supportsPath: true },
    { type: "qbittorrent", title: "qBittorrent Downloads", desc: "Live torrent queue, progress bars & DL/UL speed", defaultCols: 6, defaultRows: 3, icon: "download", integrationKind: "qbittorrent" },
    { type: "jellyfin", title: "Jellyfin Streams", desc: "Now playing sessions, transcode status & library counts", defaultCols: 6, defaultRows: 3, icon: "media", integrationKind: "jellyfin" },
    { type: "plex", title: "Plex Streams & Activity", desc: "Now playing posters, LAN/WAN bandwidth & HW transcode status", defaultCols: 6, defaultRows: 3, icon: "plex", integrationKind: "plex" },
    { type: "plex_libraries", title: "Plex Libraries & Scan", desc: "Movies, TV shows & music counts with one-click library scans", defaultCols: 6, defaultRows: 3, icon: "library", integrationKind: "plex" },
    { type: "plex_recent", title: "Plex Recently Added", desc: "Poster grid of newly added movies, episodes & albums", defaultCols: 12, defaultRows: 2, icon: "recent", integrationKind: "plex" },
    { type: "filebrowser", title: "FileBrowser Quantum", desc: "Indexed storage sources, file counts, shares & users overview", defaultCols: 6, defaultRows: 3, icon: "filebrowser", integrationKind: "filebrowser" },
    { type: "filebrowser_shares", title: "FileBrowser Shares & Files", desc: "Active share links (copy URL), recent files & quick file search", defaultCols: 6, defaultRows: 3, icon: "share", integrationKind: "filebrowser" },
    { type: "redis", title: "Redis Cache Stats", desc: "Memory used, total keys, clients & cache hit rate", defaultCols: 6, defaultRows: 2, icon: "database", integrationKind: "redis" },
    { type: "pihole", title: "Pi-hole DNS Stats", desc: "Queries today, ads blocked & blocklist size", defaultCols: 6, defaultRows: 2, icon: "shield", integrationKind: "pihole" },
    { type: "tailscale", title: "Tailscale Mesh & Peers", desc: "This Pi's Tailscale IP, MagicDNS, exit node & peer connectivity", defaultCols: 6, defaultRows: 3, icon: "tailscale", integrationKind: "tailscale" },
    { type: "clock", title: "Clock & Uptime", desc: "Clean Homarr-style local clock, date & host uptime", defaultCols: 3, defaultRows: 2, icon: "clock" },
    { type: "notes", title: "Quick Notes Banner", desc: "Editable homelab welcome memo or quick reminders", defaultCols: 12, defaultRows: 1, icon: "note", supportsText: true },
  ];

  function defaultWidgets() {
    return [
      // Home tab (1)
      { id: "w-clock", type: "clock", title: "Clock", tab: "home", cols: 3, rows: 2 },
      { id: "w-sys-home", type: "system_rings", title: "System Vitals", tab: "home", cols: 5, rows: 2 },
      { id: "w-launch-home", type: "launchpad", title: "Launchpad", tab: "home", cols: 4, rows: 2 },
      { id: "w-switches-home", type: "service_switches", title: "Server Controls", tab: "home", cols: 12, rows: 2 },
      { id: "w-health-home", type: "health_monitor", title: "Service Health", tab: "home", cols: 6, rows: 3 },
      { id: "w-net-home", type: "network_io", title: "Network Traffic", tab: "home", cols: 6, rows: 3 },

      // Media tab (2)
      { id: "w-launch-media", type: "launchpad", title: "Apps & Media", tab: "media", cols: 12, rows: 1 },
      { id: "w-plex", type: "plex", title: "Plex Streams & Activity", tab: "media", cols: 6, rows: 3, service_id: "auto" },
      { id: "w-plex-libs", type: "plex_libraries", title: "Plex Libraries & Scan", tab: "media", cols: 6, rows: 3, service_id: "auto" },
      { id: "w-plex-recent", type: "plex_recent", title: "Plex Recently Added", tab: "media", cols: 12, rows: 2, service_id: "auto" },
      { id: "w-jellyfin", type: "jellyfin", title: "Jellyfin Streams", tab: "media", cols: 6, rows: 3, service_id: "auto" },
      { id: "w-qbit", type: "qbittorrent", title: "qBittorrent Downloads", tab: "media", cols: 6, rows: 3, service_id: "auto" },
      { id: "w-filebrowser", type: "filebrowser", title: "FileBrowser Quantum", tab: "media", cols: 6, rows: 3, service_id: "auto" },
      { id: "w-filebrowser-shares", type: "filebrowser_shares", title: "FileBrowser Shares & Files", tab: "media", cols: 6, rows: 3, service_id: "auto" },
      { id: "w-switches-media", type: "service_switches", title: "Media & Download Switches", tab: "media", cols: 12, rows: 2 },

      // Systems tab (3)
      { id: "w-sys-full", type: "system_rings", title: "System & Storage", tab: "systems", cols: 8, rows: 2 },
      { id: "w-net-sys", type: "network_io", title: "Network Interfaces", tab: "systems", cols: 4, rows: 2 },
      { id: "w-disktree-sys", type: "disk_tree", title: "Storage Tree (TreeSize)", tab: "systems", cols: 12, rows: 3 },
      { id: "w-hotspot-sys", type: "hotspot", title: "Pi Hotspot Clients", tab: "systems", cols: 6, rows: 3 },
      { id: "w-tailscale-sys", type: "tailscale", title: "Tailscale Mesh", tab: "systems", cols: 6, rows: 3, service_id: "auto" },
      { id: "w-health-sys", type: "health_monitor", title: "Uptime & Service Health", tab: "systems", cols: 6, rows: 3 },
      { id: "w-redis-sys", type: "redis", title: "Redis Cache", tab: "systems", cols: 6, rows: 3, service_id: "auto" },
      { id: "w-switches-sys", type: "service_switches", title: "All Services", tab: "systems", cols: 12, rows: 2 },
    ];
  }

  const state = {
    services: [],
    system: null,
    search: "",
    activeBoard: localStorage.getItem("pidash-board") || "home",
    editMode: false,
    widgets: defaultWidgets(),
    hasCustomLayout: false,
    switchCategoryByWidget: new Map(),
    busy: new Set(),
    plexScanning: new Set(),
    heartbeatHistory: new Map(), // serviceId -> Array<'up'|'stopped'|'down'>
    netHistory: [], // Array<rxBytesPerSec>
    integrations: new Map(), // widgetId -> { loading, res }
    diskTrees: new Map(), // widgetId -> { path, loading, error, data, expanded: Set, loadingPaths: Set }
    hotspots: new Map(), // widgetId -> HotspotStatus
    hotspotSort: new Map(), // widgetId -> "name" | "total" | "speed" | "signal"
    hotspotRange: new Map(), // widgetId -> { range: "live"|"1h"|"1d"|"7d"|"30d"|"custom", from: "", to: "", openCustom: false }
    fbWidgetState: new Map(), // widgetId -> { tab: "shares"|"recent"|"search", query: "", searching: false, results: null, error: "" }
    widgetRenderSig: new Map(), // widgetId -> last rendered payload signature for unchanged-skip
    lastSystemPollAt: 0,
    inFlight: { overview: false, system: false, hotspot: false, fastInteg: false, slowInteg: false },
    liveTimer: null,
    pollTimer: null,
    integTimer: null,
    clockTimer: null,
    dragWidgetId: null,
    log: { open: false, target: null, lines: [], es: null, filter: "" },
    cfg: { open: false, tab: "visual", data: null, path: "", persisted: false, restartRequired: false },
    modal: { open: false, kind: null, editId: null, idTouched: false, editWidgetId: null },
    systemdUnits: null,
  };

  const $ = (id) => document.getElementById(id);

  // ============================================================
  // Formatting & Icon Helpers
  // ============================================================
  function fmtBytes(bytes) {
    if (!bytes || bytes <= 0) return "0 B";
    const units = ["B", "KB", "MB", "GB", "TB"];
    let i = 0;
    let v = bytes;
    while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
    return `${v >= 100 || i === 0 ? v.toFixed(0) : v.toFixed(1)} ${units[i]}`;
  }

  function fmtRate(bps) {
    if (!bps || bps < 1) return "0 B/s";
    return `${fmtBytes(bps)}/s`;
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

  function pctLevel(pct, warnAt, critAt) {
    if (pct >= critAt) return "crit";
    if (pct >= warnAt) return "warn";
    return "ok";
  }

  function resolveServiceIcon(svc) {
    const raw = (svc.icon || "").trim();
    if (raw.startsWith("http://") || raw.startsWith("https://") || raw.startsWith("/") || raw.startsWith("data:image/")) {
      return { url: raw, key: "custom" };
    }
    const key = raw.toLowerCase();
    if (key && SERVICE_ICONS[key]) return { svg: SERVICE_ICONS[key], key };

    const hay = `${svc.id || ""} ${svc.name || ""} ${svc.unit || ""} ${svc.category || ""}`.toLowerCase();
    if (hay.includes("qbit") || hay.includes("torrent") || hay.includes("transmission")) return { svg: SERVICE_ICONS.qbittorrent, key: "qbittorrent" };
    if (hay.includes("plex")) return { svg: SERVICE_ICONS.plex, key: "plex" };
    if (hay.includes("jellyfin") || hay.includes("emby")) return { svg: SERVICE_ICONS.jellyfin, key: "jellyfin" };
    if (hay.includes("copyparty")) return { svg: SERVICE_ICONS.copyparty, key: "copyparty" };
    if (hay.includes("filebrowser") || hay.includes("quantum")) return { svg: SERVICE_ICONS.filebrowser, key: "filebrowser" };
    if (hay.includes("smb") || hay.includes("samba")) return { svg: SERVICE_ICONS.samba, key: "samba" };
    if (hay.includes("v2ray") || hay.includes("xray") || hay.includes("clash") || hay.includes("sing-box")) return { svg: SERVICE_ICONS.v2raya, key: "v2raya" };
    if (hay.includes("ntop")) return { svg: SERVICE_ICONS.ntopng, key: "ntopng" };
    if (hay.includes("netpong") || hay.includes("ping") || hay.includes("pong")) return { svg: SERVICE_ICONS.netpong, key: "netpong" };
    if (hay.includes("redis")) return { svg: SERVICE_ICONS.redis, key: "redis" };
    if (hay.includes("postgres") || hay.includes("mysql") || hay.includes("mariadb") || hay.includes("mongo") || hay.includes("sqlite") || hay.includes("database")) return { svg: SERVICE_ICONS.database, key: "database" };
    if (hay.includes("pihole") || hay.includes("adguard")) return { svg: SERVICE_ICONS.pihole, key: "pihole" };
    if (hay.includes("tailscale")) return { svg: SERVICE_ICONS.tailscale, key: "tailscale" };
    if (hay.includes("wireguard") || hay.includes("vpn")) return { svg: SERVICE_ICONS.vpn, key: "vpn" };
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
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        onClick();
      });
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

  function toast(msg, kind = "ok") {
    const container = $("toastContainer");
    const el = document.createElement("div");
    el.className = `toast ${kind}`;
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => el.remove(), 3500);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("pidash-theme", theme);
  }

  function syncBodyScroll() {
    const locked = state.log.open || state.cfg.open || state.modal.open;
    document.body.style.overflow = locked ? "hidden" : "";
  }

  function filteredServices(categoryFilter = "") {
    const q = state.search.trim().toLowerCase();
    const catF = (categoryFilter || "").trim().toLowerCase();
    return state.services.filter((s) => {
      if (catF && (s.category || "General").toLowerCase() !== catF) return false;
      if (!q) return true;
      const hay = `${s.name} ${s.id} ${s.description || ""} ${s.unit || ""} ${s.category || ""} ${s.port || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }

  // ============================================================
  // Data Fetching (1s Live Telemetry + Overview + Lazy Integrations)
  // ============================================================
  function applySystemMetrics(sys, recordNetSample = true) {
    if (!sys) return;
    state.system = sys;
    $("connDot").classList.remove("offline");
    $("hostSubline").textContent = `${sys.hostname || "host"} · ${sys.os}/${sys.arch}`;
    if (recordNetSample) {
      const rx = (sys.network && sys.network.rx_bytes_per_sec) || 0;
      state.netHistory.push(rx);
      if (state.netHistory.length > MAX_NET_HISTORY_TICKS) state.netHistory.shift();
      state.lastSystemPollAt = Date.now();
    }
  }

  async function fetchSystem(force = false) {
    if ((!force && document.hidden) || state.dragWidgetId || state.inFlight.system) return;
    const hasSysWidget = state.widgets.some((w) => (w.tab || "home") === state.activeBoard && SYSTEM_WIDGET_TYPES.has(w.type));
    if (!force && !hasSysWidget && state.system) return;

    state.inFlight.system = true;
    try {
      const res = await fetch("/api/system", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const sys = await res.json();
      applySystemMetrics(sys, true);
      updateVisibleWidgets((w) => SYSTEM_WIDGET_TYPES.has(w.type));
    } catch (err) {
      $("connDot").classList.add("offline");
      $("hostSubline").textContent = `Offline · ${err.message}`;
    } finally {
      state.inFlight.system = false;
    }
  }

  async function fetchOverview(manual = false) {
    if (state.dragWidgetId) return; // avoid re-rendering mid-drag
    if (!manual && state.inFlight.overview) return;
    state.inFlight.overview = true;
    if (manual) $("refreshIcon").classList.add("spinning");
    try {
      const res = await fetch("/api/overview", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();

      $("connDot").classList.remove("offline");
      $("appTitle").textContent = data.title || "PiDash";
      document.title = `${data.title || "PiDash"} — PiDash`;
      $("mockBadge").classList.toggle("hidden", !data.mock);

      const needNetTick = state.netHistory.length === 0 || (Date.now() - state.lastSystemPollAt) >= 850;
      applySystemMetrics(data.system, needNetTick);
      state.services = data.services || [];

      let layoutChanged = false;
      if (data.dashboard && Array.isArray(data.dashboard.widgets) && data.dashboard.widgets.length > 0) {
        if (!state.editMode) {
          const prevSig = JSON.stringify(state.widgets);
          const nextSig = JSON.stringify(data.dashboard.widgets);
          if (prevSig !== nextSig) {
            state.widgets = data.dashboard.widgets;
            layoutChanged = true;
          }
          state.hasCustomLayout = true;
        }
      }

      const runningCount = state.services.filter((s) => s.state === "running").length;
      $("serviceSummaryText").textContent = `${runningCount} / ${state.services.length} online`;

      // Record lightweight heartbeat ticks in browser memory
      for (const svc of state.services) {
        let hist = state.heartbeatHistory.get(svc.id);
        if (!hist) {
          hist = [];
          state.heartbeatHistory.set(svc.id, hist);
        }
        const tick = svc.state === "running" ? "up" : (svc.state === "failed" ? "down" : "stopped");
        hist.push(tick);
        if (hist.length > MAX_HISTORY_TICKS) hist.shift();
      }

      const grid = $("widgetGrid");
      const hasCards = Boolean(grid && grid.querySelector(".widget-card"));
      if (layoutChanged || !hasCards) {
        renderBoard();
      } else {
        updateVisibleWidgets((w) => SERVICE_WIDGET_TYPES.has(w.type) || SYSTEM_WIDGET_TYPES.has(w.type));
      }
      if (manual) pollVisibleHotspots(true);
    } catch (err) {
      $("connDot").classList.add("offline");
      $("hostSubline").textContent = `Offline · ${err.message}`;
    } finally {
      state.inFlight.overview = false;
      if (manual) setTimeout(() => $("refreshIcon").classList.remove("spinning"), 250);
    }
  }

  function integrationKindForWidget(type) {
    const entry = WIDGET_CATALOG.find((c) => c.type === type);
    return (entry && entry.integrationKind) || "";
  }

  function isIntegrationWidget(type) {
    return Boolean(integrationKindForWidget(type));
  }

  function integrationPayloadSig(w, res) {
    if (!res) return "null";
    if (!res.ok) return `err:${res.error || ""}`;
    const d = res.data || {};
    switch (w.type) {
      case "plex_recent":
        return JSON.stringify(d.recently_added || []);
      case "plex_libraries":
        return JSON.stringify([d.libraries || [], d.server && d.server.name]);
      default:
        return "";
    }
  }

  async function pollVisibleIntegrations(force = false, tier = "all") {
    if ((!force && document.hidden) || state.dragWidgetId) return;
    const allVisible = state.widgets.filter((w) => (w.tab || "home") === state.activeBoard && isIntegrationWidget(w.type));
    if (allVisible.length === 0) return;

    const keyOf = (w) => `${w.service_id || "auto"}::${integrationKindForWidget(w.type) || w.type}`;
    const fastKeys = new Set(allVisible.filter((w) => FAST_INTEG_TYPES.has(w.type)).map(keyOf));

    let targets;
    let lockKey = null;
    if (tier === "fast") {
      targets = allVisible.filter((w) => FAST_INTEG_TYPES.has(w.type));
      lockKey = "fastInteg";
    } else if (tier === "slow") {
      // Skip slow widgets that share a backend request with an active 1s fast widget on the same board
      targets = allVisible.filter((w) => !FAST_INTEG_TYPES.has(w.type) && !fastKeys.has(keyOf(w)));
      lockKey = "slowInteg";
    } else {
      targets = allVisible;
    }

    if (targets.length === 0) return;
    if (lockKey && !force && state.inFlight[lockKey]) return;
    if (lockKey) state.inFlight[lockKey] = true;

    try {
      // Deduplicate identical integration requests (e.g. multiple Plex widgets sharing one backend fetch).
      const inflight = new Map();
      const fetchedByKey = new Map();
      await Promise.all(targets.map(async (w) => {
        const targetId = w.service_id || "auto";
        const kind = integrationKindForWidget(w.type) || w.type;
        const reqKey = `${targetId}::${kind}`;
        if (!inflight.has(reqKey)) {
          inflight.set(reqKey, (async () => {
            try {
              const res = await fetch(`/api/integrations/${encodeURIComponent(targetId)}?kind=${encodeURIComponent(kind)}`, { cache: "no-store" });
              return await res.json();
            } catch (err) {
              return { ok: false, error: err.message };
            }
          })());
        }
        const data = await inflight.get(reqKey);
        fetchedByKey.set(reqKey, data);
      }));

      // Apply results to all visible widgets matching each fetched key (including Plex sibling widgets)
      const toRender = [];
      for (const w of allVisible) {
        const reqKey = keyOf(w);
        if (!fetchedByKey.has(reqKey)) continue;
        const data = fetchedByKey.get(reqKey);
        const hadEntry = state.integrations.has(w.id);
        state.integrations.set(w.id, { loading: false, res: data });

        // For piggybacked slow widgets (e.g. plex_recent / plex_libraries during 1s plex poll),
        // skip DOM replacement unless their relevant data actually changed to avoid poster flicker.
        const sig = integrationPayloadSig(w, data);
        if (sig) {
          const prevSig = state.widgetRenderSig.get(w.id);
          if (hadEntry && prevSig === sig) continue;
          state.widgetRenderSig.set(w.id, sig);
        }
        toRender.push(w);
      }

      if (!state.dragWidgetId && toRender.length > 0) {
        const renderIds = new Set(toRender.map((w) => w.id));
        updateVisibleWidgets((w) => renderIds.has(w.id));
      }
    } finally {
      if (lockKey) state.inFlight[lockKey] = false;
    }
  }

  // ============================================================
  // Board Switching, Edit Mode & Layout Persistence
  // ============================================================
  function switchBoard(board) {
    state.activeBoard = board;
    localStorage.setItem("pidash-board", board);
    for (const btn of document.querySelectorAll(".board-tab")) {
      btn.classList.toggle("active", btn.dataset.board === board);
    }
    renderBoard();
    fetchSystem(true);
    pollVisibleIntegrations(true, "all");
    pollVisibleHotspots(true);
    loadVisibleDiskTrees();
  }

  function setEditMode(on) {
    state.editMode = on;
    document.body.classList.toggle("edit-mode", on);
    $("btnEditBoard").classList.toggle("active", on);
    $("editModeBar").classList.toggle("hidden", !on);
    renderBoard();
  }

  async function persistDashboardLayout(msg = "") {
    try {
      const res = await fetch("/api/dashboard", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ widgets: state.widgets }),
      });
      const data = await res.json();
      if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);
      state.hasCustomLayout = true;
      if (data.dashboard && Array.isArray(data.dashboard.widgets)) {
        state.widgets = data.dashboard.widgets;
      }
      if (msg) toast(msg, "ok");
    } catch (err) {
      toast(`Could not save layout: ${err.message}`, "err");
    }
  }

  function widgetRows(w) {
    if (w.rows && w.rows >= MIN_ROWS && w.rows <= MAX_ROWS) return w.rows;
    const meta = catalogEntry(w.type);
    return meta.defaultRows || 2;
  }

  function stepWidgetCols(widgetId, delta) {
    const w = state.widgets.find((x) => x.id === widgetId);
    if (!w) return;
    const cur = w.cols || 6;
    let idx = WIDTH_STEPS.findIndex((s) => s >= cur);
    if (idx < 0) idx = WIDTH_STEPS.length - 1;
    const nextIdx = Math.max(0, Math.min(WIDTH_STEPS.length - 1, idx + delta));
    if (WIDTH_STEPS[nextIdx] === cur) return;
    w.cols = WIDTH_STEPS[nextIdx];
    renderBoard();
    persistDashboardLayout();
  }

  function stepWidgetRows(widgetId, delta) {
    const w = state.widgets.find((x) => x.id === widgetId);
    if (!w) return;
    const cur = widgetRows(w);
    const next = Math.max(MIN_ROWS, Math.min(MAX_ROWS, cur + delta));
    if (next === cur) return;
    w.rows = next;
    renderBoard();
    persistDashboardLayout();
  }

  function reorderWidgets(srcId, dstId) {
    if (!srcId || !dstId || srcId === dstId) return;
    const srcIdx = state.widgets.findIndex((w) => w.id === srcId);
    const dstIdx = state.widgets.findIndex((w) => w.id === dstId);
    if (srcIdx < 0 || dstIdx < 0) return;
    const [moved] = state.widgets.splice(srcIdx, 1);
    state.widgets.splice(dstIdx, 0, moved);
    renderBoard();
    persistDashboardLayout("Widget order saved");
  }

  function attachCornerResize(handleEl, cardEl, widget) {
    handleEl.addEventListener("pointerdown", (e) => {
      if (!state.editMode) return;
      e.preventDefault();
      e.stopPropagation();
      const grid = $("widgetGrid");
      const gridRect = grid.getBoundingClientRect();
      const colWidth = gridRect.width / 12;
      const startX = e.clientX;
      const startY = e.clientY;
      const startCols = widget.cols || 6;
      const startRows = widgetRows(widget);
      let latestCols = startCols;
      let latestRows = startRows;

      cardEl.draggable = false;
      cardEl.classList.add("resizing");
      state.dragWidgetId = widget.id; // pause poll re-render while resizing

      const onMove = (ev) => {
        const diffCols = Math.round((ev.clientX - startX) / colWidth);
        const diffRows = Math.round((ev.clientY - startY) / GRID_ROW_UNIT);
        const nextCols = Math.max(2, Math.min(12, startCols + diffCols));
        const nextRows = Math.max(MIN_ROWS, Math.min(MAX_ROWS, startRows + diffRows));
        if (nextCols !== latestCols || nextRows !== latestRows) {
          latestCols = nextCols;
          latestRows = nextRows;
          widget.cols = nextCols;
          widget.rows = nextRows;
          cardEl.style.setProperty("--cols", String(nextCols));
          cardEl.style.setProperty("--rows", String(nextRows));
          const lbl = cardEl.querySelector(".w-cols-lbl");
          if (lbl) lbl.textContent = `${nextCols}×${nextRows}`;
        }
      };

      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        state.dragWidgetId = null;
        cardEl.classList.remove("resizing");
        if (state.editMode) cardEl.draggable = true;
        if (latestCols !== startCols || latestRows !== startRows) {
          renderBoard();
          persistDashboardLayout(`Resized to ${latestCols}×${latestRows}`);
        }
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    });
  }

  // ============================================================
  // Board & Widget Renderers
  // ============================================================
  function catalogEntry(type) {
    return WIDGET_CATALOG.find((c) => c.type === type) || WIDGET_CATALOG[0];
  }

  function isEditingInside(el) {
    const active = document.activeElement;
    if (!active || !el || !el.contains(active)) return false;
    const tag = active.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
  }

  function updateWidgetCard(w) {
    if (state.dragWidgetId) return false;
    const grid = $("widgetGrid");
    if (!grid) return false;
    let card = null;
    for (const child of grid.children) {
      if (child.dataset && child.dataset.widgetId === w.id) {
        card = child;
        break;
      }
    }
    if (!card) return false;
    // Never interrupt typing inside an input/date-picker within this card
    if (isEditingInside(card)) return true;

    const metaSlot = card.querySelector(".widget-meta-slot");
    const body = card.querySelector(".widget-body");
    if (!metaSlot || !body) return false;

    const bodyScroll = body.scrollTop;
    const scrollMap = new Map();
    for (const el of body.querySelectorAll("[class]")) {
      if (el.scrollTop > 0) scrollMap.set(el.className, el.scrollTop);
    }

    metaSlot.innerHTML = "";
    body.className = "widget-body";
    body.innerHTML = "";
    renderWidgetBody(w, body, metaSlot);

    if (bodyScroll > 0) body.scrollTop = bodyScroll;
    for (const [cls, top] of scrollMap) {
      const target = body.getElementsByClassName(cls)[0];
      if (target) target.scrollTop = top;
    }
    return true;
  }

  function updateVisibleWidgets(predicate) {
    if (state.dragWidgetId) return;
    const tabWidgets = state.widgets.filter((w) => (w.tab || "home") === state.activeBoard);
    for (const w of tabWidgets) {
      if (!predicate(w)) continue;
      if (!updateWidgetCard(w)) {
        renderBoard();
        return;
      }
    }
  }

  function renderBoard() {
    const grid = $("widgetGrid");
    const tabWidgets = state.widgets.filter((w) => (w.tab || "home") === state.activeBoard);
    state.widgetRenderSig.clear();
    grid.innerHTML = "";

    if (tabWidgets.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.style.gridColumn = "span 12";
      empty.innerHTML = `<div>No widgets on this board tab yet.</div>`;
      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.className = "btn-primary btn-sm";
      addBtn.style.marginTop = "10px";
      addBtn.textContent = "+ Add Widget";
      addBtn.addEventListener("click", () => {
        if (!state.editMode) setEditMode(true);
        openAddWidgetModal();
      });
      empty.appendChild(addBtn);
      grid.appendChild(empty);
      return;
    }

    for (const w of tabWidgets) {
      grid.appendChild(buildWidgetCard(w));
    }
  }

  function buildWidgetCard(w) {
    const meta = catalogEntry(w.type);
    const card = document.createElement("section");
    card.className = `widget-card widget-${w.type}`;
    card.dataset.widgetId = w.id;
    const colsVal = w.cols || meta.defaultCols || 6;
    const rowsVal = widgetRows(w);
    card.style.setProperty("--cols", String(colsVal));
    card.style.setProperty("--rows", String(rowsVal));

    if (state.editMode) {
      card.draggable = true;
      card.addEventListener("dragstart", (e) => {
        state.dragWidgetId = w.id;
        card.classList.add("dragging");
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", w.id);
      });
      card.addEventListener("dragend", () => {
        state.dragWidgetId = null;
        card.classList.remove("dragging");
        for (const el of document.querySelectorAll(".widget-card.drag-over")) {
          el.classList.remove("drag-over");
        }
      });
      card.addEventListener("dragover", (e) => {
        if (!state.dragWidgetId || state.dragWidgetId === w.id) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        card.classList.add("drag-over");
      });
      card.addEventListener("dragleave", () => card.classList.remove("drag-over"));
      card.addEventListener("drop", (e) => {
        e.preventDefault();
        card.classList.remove("drag-over");
        const srcId = state.dragWidgetId || e.dataTransfer.getData("text/plain");
        reorderWidgets(srcId, w.id);
      });
    }

    // Header
    const head = document.createElement("div");
    head.className = "widget-head";

    const titleWrap = document.createElement("div");
    titleWrap.className = "widget-title-wrap";
    const ic = document.createElement("span");
    ic.className = "widget-title-icon";
    ic.innerHTML = ICONS[meta.icon] || ICONS.activity;
    titleWrap.appendChild(ic);
    const h2 = document.createElement("h2");
    h2.className = "widget-title";
    h2.textContent = w.title || meta.title;
    titleWrap.appendChild(h2);
    head.appendChild(titleWrap);

    const headRight = document.createElement("div");
    headRight.className = "widget-head-right";

    const metaSlot = document.createElement("span");
    metaSlot.className = "widget-meta-slot";
    headRight.appendChild(metaSlot);

    // Edit Mode controls
    const editCtrls = document.createElement("div");
    editCtrls.className = "widget-edit-controls";

    const grip = document.createElement("span");
    grip.className = "w-drag-grip";
    grip.title = "Drag to reorder";
    grip.textContent = "⠿";
    editCtrls.appendChild(grip);

    const decW = document.createElement("button");
    decW.type = "button";
    decW.className = "w-ctrl-btn";
    decW.title = "Narrower (width)";
    decW.textContent = "◀";
    decW.addEventListener("click", (e) => { e.stopPropagation(); stepWidgetCols(w.id, -1); });
    editCtrls.appendChild(decW);

    const incW = document.createElement("button");
    incW.type = "button";
    incW.className = "w-ctrl-btn";
    incW.title = "Wider (width)";
    incW.textContent = "▶";
    incW.addEventListener("click", (e) => { e.stopPropagation(); stepWidgetCols(w.id, 1); });
    editCtrls.appendChild(incW);

    const decH = document.createElement("button");
    decH.type = "button";
    decH.className = "w-ctrl-btn";
    decH.title = "Shorter (height)";
    decH.textContent = "▲";
    decH.addEventListener("click", (e) => { e.stopPropagation(); stepWidgetRows(w.id, -1); });
    editCtrls.appendChild(decH);

    const incH = document.createElement("button");
    incH.type = "button";
    incH.className = "w-ctrl-btn";
    incH.title = "Taller (height)";
    incH.textContent = "▼";
    incH.addEventListener("click", (e) => { e.stopPropagation(); stepWidgetRows(w.id, 1); });
    editCtrls.appendChild(incH);

    const colsLbl = document.createElement("span");
    colsLbl.className = "w-cols-lbl widget-meta-pill";
    colsLbl.title = "Width × Height";
    colsLbl.textContent = `${colsVal}×${rowsVal}`;
    editCtrls.appendChild(colsLbl);

    const cfgBtn = document.createElement("button");
    cfgBtn.type = "button";
    cfgBtn.className = "w-ctrl-btn";
    cfgBtn.title = "Widget settings";
    cfgBtn.innerHTML = ICONS.gear;
    cfgBtn.addEventListener("click", (e) => { e.stopPropagation(); openEditWidgetModal(w.id); });
    editCtrls.appendChild(cfgBtn);

    const rmBtn = document.createElement("button");
    rmBtn.type = "button";
    rmBtn.className = "w-ctrl-btn danger";
    rmBtn.title = "Remove widget";
    rmBtn.textContent = "×";
    rmBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      state.widgets = state.widgets.filter((x) => x.id !== w.id);
      renderBoard();
      persistDashboardLayout("Widget removed");
    });
    editCtrls.appendChild(rmBtn);

    headRight.appendChild(editCtrls);
    head.appendChild(headRight);
    card.appendChild(head);

    // Body
    const body = document.createElement("div");
    body.className = "widget-body";
    renderWidgetBody(w, body, metaSlot);
    card.appendChild(body);

    // Resize handle
    const resizer = document.createElement("div");
    resizer.className = "widget-resize-handle";
    resizer.title = "Drag to resize width & height";
    attachCornerResize(resizer, card, w);
    card.appendChild(resizer);

    return card;
  }

  function renderWidgetBody(w, body, metaSlot) {
    switch (w.type) {
      case "clock":
        renderClockWidget(body, metaSlot);
        break;
      case "system_rings":
        renderSystemRingsWidget(body, metaSlot);
        break;
      case "service_switches":
        renderServiceSwitchesWidget(w, body, metaSlot);
        break;
      case "launchpad":
        renderLaunchpadWidget(w, body, metaSlot);
        break;
      case "health_monitor":
        renderHealthMonitorWidget(body, metaSlot);
        break;
      case "network_io":
        renderNetworkWidget(body, metaSlot);
        break;
      case "hotspot":
        renderHotspotWidget(w, body, metaSlot);
        break;
      case "disk_tree":
        renderDiskTreeWidget(w, body, metaSlot);
        break;
      case "qbittorrent":
        renderQbitWidget(w, body, metaSlot);
        break;
      case "jellyfin":
        renderJellyfinWidget(w, body, metaSlot);
        break;
      case "plex":
        renderPlexStreamsWidget(w, body, metaSlot);
        break;
      case "plex_libraries":
        renderPlexLibrariesWidget(w, body, metaSlot);
        break;
      case "plex_recent":
        renderPlexRecentWidget(w, body, metaSlot);
        break;
      case "filebrowser":
        renderFileBrowserWidget(w, body, metaSlot);
        break;
      case "filebrowser_shares":
        renderFileBrowserSharesWidget(w, body, metaSlot);
        break;
      case "redis":
        renderRedisWidget(w, body, metaSlot);
        break;
      case "pihole":
        renderPiholeWidget(w, body, metaSlot);
        break;
      case "tailscale":
        renderTailscaleWidget(w, body, metaSlot);
        break;
      case "notes":
        renderNotesWidget(w, body);
        break;
      default:
        body.textContent = `Unknown widget type: ${w.type}`;
    }
  }

  function renderClockWidget(body, metaSlot) {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    const dateStr = now.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
    const up = state.system ? `Up ${fmtUptime(state.system.uptime_seconds)}` : "Connecting...";
    if (state.system && state.system.hostname) {
      metaSlot.innerHTML = `<span class="widget-meta-pill">${escapeHtml(state.system.hostname)}</span>`;
    }
    body.classList.add("clock-widget-body");
    body.innerHTML = `
      <div class="clock-time" data-clock-time>${hh}:${mm}</div>
      <div class="clock-date" data-clock-date>${escapeHtml(dateStr)}</div>
      <div class="clock-uptime">${escapeHtml(up)}</div>
    `;
  }

  function buildRingSVG(pct, valText, label, subText, warnAt, critAt) {
    const clamped = Math.max(0, Math.min(100, pct || 0));
    const r = 27;
    const circ = 2 * Math.PI * r;
    const offset = circ - (clamped / 100) * circ;
    const lvl = pctLevel(clamped, warnAt, critAt);
    return `
      <div class="ring-tile">
        <div class="ring-wrap">
          <svg class="ring-svg" viewBox="0 0 68 68">
            <circle class="ring-track" cx="34" cy="34" r="${r}"></circle>
            <circle class="ring-progress ${lvl}" cx="34" cy="34" r="${r}" stroke-dasharray="${circ.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}"></circle>
          </svg>
          <div class="ring-center">
            <span class="ring-val">${escapeHtml(valText)}</span>
          </div>
        </div>
        <div class="ring-lbl">${escapeHtml(label)}</div>
        <div class="ring-sub" title="${escapeHtml(subText)}">${escapeHtml(subText)}</div>
      </div>
    `;
  }

  function renderSystemRingsWidget(body, metaSlot) {
    const sys = state.system;
    if (!sys) {
      body.innerHTML = `<div class="integ-empty">Waiting for system telemetry...</div>`;
      return;
    }

    const mem = sys.memory || {};
    const cpu = sys.cpu_percent || 0;
    const load = sys.load_avg || [0, 0, 0];
    const hasTemp = typeof sys.temp_celsius === "number";
    const tempPct = hasTemp ? (sys.temp_celsius / 85) * 100 : 0;
    const disks = sys.disks || [];
    const d0 = disks[0];

    const swapTotal = mem.swap_total_bytes || 0;
    const swapUsed = mem.swap_used_bytes || 0;
    const swapFree = Math.max(0, swapTotal - swapUsed);
    const swapPct = typeof mem.swap_percent === "number"
      ? mem.swap_percent
      : (swapTotal > 0 ? (swapUsed / swapTotal) * 100 : 0);

    const memWarn = mem.used_percent >= 85;
    const swapWarn = swapTotal > 0 && swapPct >= 85;
    metaSlot.innerHTML = memWarn
      ? `<span class="widget-meta-pill warn">High RAM</span>`
      : swapWarn
        ? `<span class="widget-meta-pill warn">High Swap</span>`
        : `<span class="widget-meta-pill">Load ${load[0].toFixed(2)}</span>`;

    const ringsHTML = `
      <div class="rings-grid">
        ${buildRingSVG(cpu, `${cpu.toFixed(0)}%`, "CPU", `Load ${load[0].toFixed(2)} ${load[1].toFixed(2)}`, 70, 90)}
        ${buildRingSVG(tempPct, hasTemp ? `${sys.temp_celsius.toFixed(0)}°C` : "N/A", "Temp", hasTemp ? (sys.temp_celsius >= 70 ? "Warm" : "Normal") : "SoC", 75, 88)}
        ${buildRingSVG(mem.used_percent || 0, mem.total_bytes > 0 ? `${mem.used_percent.toFixed(0)}%` : "N/A", "Memory", mem.total_bytes > 0 ? `${fmtBytes(mem.used_bytes)}/${fmtBytes(mem.total_bytes)}` : "N/A", 75, 88)}
        ${buildRingSVG(d0 ? d0.used_percent : 0, d0 ? `${d0.used_percent.toFixed(0)}%` : "N/A", "Storage", d0 ? `${fmtBytes(d0.free_bytes)} free` : "No disks", 80, 92)}
      </div>
    `;

    const barRows = [];
    if (swapTotal > 0) {
      const swapLvl = pctLevel(swapPct, 70, 85);
      const swapBarW = Math.max(0, Math.min(100, swapPct)).toFixed(1);
      barRows.push(`
        <div class="disk-bar-row swap-bar-row">
          <div class="disk-bar-top">
            <span class="disk-path">Swap</span>
            <span class="disk-pct">${swapPct.toFixed(0)}%</span>
          </div>
          <div class="bar-track"><div class="bar-fill ${swapLvl}" style="width:${swapBarW}%"></div></div>
          <div class="disk-bar-foot">
            <span>Used ${fmtBytes(swapUsed)} / ${fmtBytes(swapTotal)}</span>
            <span>${fmtBytes(swapFree)} Free</span>
          </div>
        </div>
      `);
    } else if (mem.total_bytes > 0) {
      barRows.push(`
        <div class="disk-bar-row swap-bar-row swap-off">
          <div class="disk-bar-top">
            <span class="disk-path">Swap</span>
            <span class="disk-pct">Off</span>
          </div>
        </div>
      `);
    }

    for (const d of disks) {
      const lvl = pctLevel(d.used_percent, 80, 92);
      barRows.push(`
        <div class="disk-bar-row">
          <div class="disk-bar-top">
            <span class="disk-path">${escapeHtml(d.path)}</span>
            <span class="disk-pct">${d.used_percent.toFixed(0)}%</span>
          </div>
          <div class="bar-track"><div class="bar-fill ${lvl}" style="width:${Math.min(100, d.used_percent).toFixed(1)}%"></div></div>
          <div class="disk-bar-foot">
            <span>Used ${fmtBytes(d.used_bytes)}</span>
            <span>${fmtBytes(d.free_bytes)} Available</span>
          </div>
        </div>
      `);
    }

    const barsHTML = barRows.length > 0
      ? `<div class="disk-bars-list">${barRows.join("")}</div>`
      : "";

    body.innerHTML = ringsHTML + barsHTML;
  }

  function renderServiceSwitchesWidget(w, body, metaSlot) {
    const baseList = filteredServices(w.category || "");
    const categories = [];
    const seen = new Set();
    for (const s of baseList) {
      const c = s.category || "General";
      if (!seen.has(c)) { seen.add(c); categories.push(c); }
    }

    const activeCat = state.switchCategoryByWidget.get(w.id) || "All";
    const visible = activeCat === "All"
      ? baseList
      : baseList.filter((s) => (s.category || "General") === activeCat);

    const runningCount = visible.filter((s) => s.state === "running").length;
    metaSlot.innerHTML = `<span class="widget-meta-pill ${runningCount > 0 ? "ok" : ""}">${runningCount}/${visible.length} active</span>`;

    // Category pill bar (when multiple categories exist and widget isn't locked to one)
    if (!w.category && categories.length > 1) {
      const catBar = document.createElement("div");
      catBar.className = "switch-cat-bar";
      for (const cat of ["All", ...categories]) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = `cat-chip ${activeCat === cat ? "active" : ""}`;
        chip.textContent = cat;
        chip.addEventListener("click", () => {
          state.switchCategoryByWidget.set(w.id, cat);
          renderBoard();
        });
        catBar.appendChild(chip);
      }
      body.appendChild(catBar);
    }

    if (visible.length === 0) {
      const empty = document.createElement("div");
      empty.className = "integ-empty";
      empty.textContent = "No matching services.";
      body.appendChild(empty);
      return;
    }

    const grid = document.createElement("div");
    grid.className = "switches-grid";

    for (const svc of visible) {
      const st = svc.state || "unknown";
      const isRunning = st === "running" || st === "starting";
      const isBusy = state.busy.has(svc.id);
      const url = serviceUrl(svc);

      const tile = document.createElement("article");
      tile.className = `switch-tile state-${st}`;

      const top = document.createElement("div");
      top.className = "switch-top";

      const ident = document.createElement("div");
      ident.className = "switch-ident";
      ident.appendChild(buildServiceIconEl(svc, () => openServiceModal(svc.id)));

      const meta = document.createElement("div");
      meta.className = "switch-meta";
      if (url) {
        const a = document.createElement("a");
        a.className = "switch-name";
        a.href = url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = svc.name;
        meta.appendChild(a);
      } else {
        const sp = document.createElement("span");
        sp.className = "switch-name";
        sp.textContent = svc.name;
        meta.appendChild(sp);
      }

      const subParts = [];
      if (svc.memory_bytes > 0) subParts.push(fmtBytes(svc.memory_bytes));
      if (svc.uptime_seconds > 0) subParts.push(`up ${fmtUptime(svc.uptime_seconds)}`);
      if (svc.port > 0) subParts.push(`:${svc.port}`);
      const sub = document.createElement("div");
      sub.className = "switch-sub";
      sub.textContent = subParts.length > 0 ? subParts.join(" · ") : (svc.description || svc.unit || svc.type);
      meta.appendChild(sub);

      ident.appendChild(meta);
      top.appendChild(ident);

      // Homarr-style Power Toggle Switch
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = `power-switch ${isRunning ? "on" : ""}`;
      toggle.disabled = isBusy;
      toggle.setAttribute("role", "switch");
      toggle.setAttribute("aria-checked", String(isRunning));
      toggle.title = isRunning ? `Stop ${svc.name}` : `Start ${svc.name}`;
      toggle.setAttribute("aria-label", toggle.title);
      toggle.addEventListener("click", () => runServiceAction(svc, isRunning ? "stop" : "start"));
      top.appendChild(toggle);

      tile.appendChild(top);

      if (svc.error) {
        const err = document.createElement("div");
        err.className = "card-error";
        err.textContent = svc.error;
        tile.appendChild(err);
      }

      const bottom = document.createElement("div");
      bottom.className = "switch-bottom";

      const badge = document.createElement("span");
      badge.className = `switch-state-badge status-${st}`;
      badge.innerHTML = `<span class="status-dot"></span><span>${isBusy ? "working..." : (st === "running" ? "online" : st)}</span>`;
      bottom.appendChild(badge);

      const actions = document.createElement("div");
      actions.className = "switch-actions";

      const rstBtn = document.createElement("button");
      rstBtn.type = "button";
      rstBtn.className = "sw-btn";
      rstBtn.disabled = isBusy;
      rstBtn.title = "Restart";
      rstBtn.innerHTML = `${ICONS.restart}`;
      rstBtn.addEventListener("click", () => runServiceAction(svc, "restart"));
      actions.appendChild(rstBtn);

      const logBtn = document.createElement("button");
      logBtn.type = "button";
      logBtn.className = "sw-btn";
      logBtn.title = "View Logs";
      logBtn.innerHTML = `${ICONS.logs}<span>Logs</span>`;
      logBtn.addEventListener("click", () => openLogs(svc.id, svc.name, svc.unit || svc.command || svc.type));
      actions.appendChild(logBtn);

      if (url) {
        const openA = document.createElement("a");
        openA.className = "sw-btn sw-open";
        openA.href = url;
        openA.target = "_blank";
        openA.rel = "noopener noreferrer";
        openA.title = `Open ${url}`;
        openA.innerHTML = `${ICONS.external}<span>Open</span>`;
        actions.appendChild(openA);
      }

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "sw-btn";
      editBtn.title = "Edit service & icon";
      editBtn.innerHTML = ICONS.edit;
      editBtn.addEventListener("click", () => openServiceModal(svc.id));
      actions.appendChild(editBtn);

      bottom.appendChild(actions);
      tile.appendChild(bottom);
      grid.appendChild(tile);
    }

    body.appendChild(grid);
  }

  function renderLaunchpadWidget(w, body, metaSlot) {
    const list = filteredServices(w.category || "");
    metaSlot.innerHTML = `<span class="widget-meta-pill">${list.length} apps</span>`;
    if (list.length === 0) {
      body.innerHTML = `<div class="integ-empty">No services to launch.</div>`;
      return;
    }

    const grid = document.createElement("div");
    grid.className = "launchpad-grid";

    for (const svc of list) {
      const url = serviceUrl(svc);
      const tile = document.createElement(url ? "a" : "button");
      tile.className = "launch-tile";
      if (url) {
        tile.href = url;
        tile.target = "_blank";
        tile.rel = "noopener noreferrer";
      } else {
        tile.type = "button";
        tile.addEventListener("click", () => openServiceModal(svc.id));
      }

      tile.appendChild(buildServiceIconEl(svc));

      const info = document.createElement("div");
      info.className = "launch-info";
      info.innerHTML = `
        <div class="launch-name">${escapeHtml(svc.name)}</div>
        <div class="launch-port">${svc.port ? `:${svc.port}` : escapeHtml(svc.category || svc.type)}</div>
      `;
      tile.appendChild(info);

      const dot = document.createElement("span");
      dot.className = `launch-dot ${svc.state || ""}`;
      dot.title = svc.state || "unknown";
      tile.appendChild(dot);

      grid.appendChild(tile);
    }

    body.appendChild(grid);
  }

  function renderHealthMonitorWidget(body, metaSlot) {
    const list = filteredServices("");
    const upCount = list.filter((s) => s.state === "running").length;
    const downCount = list.length - upCount;

    metaSlot.innerHTML = downCount === 0 && list.length > 0
      ? `<span class="widget-meta-pill ok">All healthy</span>`
      : `<span class="widget-meta-pill warn">${upCount} Up · ${downCount} Off</span>`;

    const summary = document.createElement("div");
    summary.className = "health-summary";
    summary.innerHTML = `
      <div class="health-counts">
        <span class="health-up">● ${upCount} Up</span>
        <span class="health-down">● ${downCount} Stopped/Down</span>
      </div>
      <span>Live poll (${POLL_MS / 1000}s)</span>
    `;
    body.appendChild(summary);

    const rows = document.createElement("div");
    rows.className = "health-rows";

    for (const svc of list) {
      const st = svc.state || "unknown";
      const row = document.createElement("div");
      row.className = "health-row";

      const left = document.createElement("div");
      left.className = "health-row-left";
      left.innerHTML = `
        <span class="status-dot ${st === "running" ? "" : ""}" style="background:${st === "running" ? "var(--green-soft)" : (st === "failed" ? "var(--red)" : "#6c727f")}"></span>
        <span class="health-row-name">${escapeHtml(svc.name)}</span>
        <span class="health-row-state">${svc.memory_bytes > 0 ? fmtBytes(svc.memory_bytes) : escapeHtml(st)}</span>
      `;
      row.appendChild(left);

      const right = document.createElement("div");
      right.className = "health-row-right";

      const strip = document.createElement("div");
      strip.className = "heartbeat-strip";
      const hist = state.heartbeatHistory.get(svc.id) || [];
      const pad = Math.max(0, 14 - hist.length);
      for (let i = 0; i < pad; i++) {
        const b = document.createElement("span");
        b.className = "hb-bar";
        strip.appendChild(b);
      }
      for (const tick of hist.slice(-14)) {
        const b = document.createElement("span");
        b.className = `hb-bar ${tick}`;
        strip.appendChild(b);
      }
      right.appendChild(strip);

      const logBtn = document.createElement("button");
      logBtn.type = "button";
      logBtn.className = "sw-btn";
      logBtn.innerHTML = ICONS.logs;
      logBtn.title = `Logs for ${svc.name}`;
      logBtn.addEventListener("click", () => openLogs(svc.id, svc.name, svc.unit || svc.command || svc.type));
      right.appendChild(logBtn);

      row.appendChild(right);
      rows.appendChild(row);
    }

    body.appendChild(rows);
  }

  function renderNetworkWidget(body, metaSlot) {
    const net = (state.system && state.system.network) || {};
    const iface = net.interface || "eth0";
    metaSlot.innerHTML = `<span class="widget-meta-pill">${escapeHtml(iface)}</span>`;

    const samples = state.netHistory.length > 1 ? state.netHistory : [0, net.rx_bytes_per_sec || 0];
    const maxVal = Math.max(1024, ...samples);
    const pts = samples.map((v, i) => {
      const x = (i / Math.max(1, samples.length - 1)) * 200;
      const y = 40 - (v / maxVal) * 34;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(" ");

    body.innerHTML = `
      <div class="net-stats-grid">
        <div class="stat-tile accent-green">
          <div class="stat-tile-val">↓ ${escapeHtml(fmtRate(net.rx_bytes_per_sec))}</div>
          <div class="stat-tile-lbl">Download (RX)</div>
        </div>
        <div class="stat-tile accent-red">
          <div class="stat-tile-val">↑ ${escapeHtml(fmtRate(net.tx_bytes_per_sec))}</div>
          <div class="stat-tile-lbl">Upload (TX)</div>
        </div>
      </div>
      <div class="sparkline-box">
        <svg class="sparkline-svg" viewBox="0 0 200 44" preserveAspectRatio="none">
          <polyline fill="none" stroke="var(--accent-bright)" stroke-width="2" stroke-linejoin="round" points="${pts}"></polyline>
        </svg>
        <div class="net-foot">
          <span>Total RX: ${escapeHtml(fmtBytes(net.rx_total_bytes))}</span>
          <span>Total TX: ${escapeHtml(fmtBytes(net.tx_total_bytes))}</span>
        </div>
      </div>
    `;
  }

  // ============================================================
  // Pi Hotspot Clients Widget (Connected Devices DL / UL + History)
  // ============================================================
  const HOTSPOT_RANGES = [
    { key: "live", label: "Live" },
    { key: "1h", label: "1h" },
    { key: "1d", label: "1d" },
    { key: "7d", label: "7d" },
    { key: "30d", label: "30d" },
    { key: "custom", label: "Custom" },
  ];

  function toDatetimeLocalValue(date) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function getHotspotSort(widgetId) {
    if (state.hotspotSort.has(widgetId)) return state.hotspotSort.get(widgetId);
    const saved = localStorage.getItem(`pidash-hs-sort:${widgetId}`);
    const val = (saved === "name" || saved === "total" || saved === "speed" || saved === "signal") ? saved : "name";
    state.hotspotSort.set(widgetId, val);
    return val;
  }

  function setHotspotSort(widgetId, mode) {
    state.hotspotSort.set(widgetId, mode);
    localStorage.setItem(`pidash-hs-sort:${widgetId}`, mode);
  }

  function getHotspotRange(widgetId) {
    if (state.hotspotRange.has(widgetId)) return state.hotspotRange.get(widgetId);
    let obj = { range: "live", from: "", to: "", openCustom: false };
    try {
      const raw = localStorage.getItem(`pidash-hs-range:${widgetId}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.range === "string") {
          obj = {
            range: parsed.range || "live",
            from: parsed.from || "",
            to: parsed.to || "",
            openCustom: parsed.range === "custom" && (!parsed.from || !parsed.to),
          };
        }
      }
    } catch (_) {}
    state.hotspotRange.set(widgetId, obj);
    return obj;
  }

  function saveHotspotRange(widgetId, obj) {
    state.hotspotRange.set(widgetId, obj);
    localStorage.setItem(`pidash-hs-range:${widgetId}`, JSON.stringify({
      range: obj.range,
      from: obj.from,
      to: obj.to,
    }));
  }

  function hotspotApiUrl(w) {
    const iface = (w.interface || "").trim();
    const rg = getHotspotRange(w.id);
    const q = new URLSearchParams();
    if (iface) q.set("iface", iface);
    if (rg.range && rg.range !== "live") {
      if (rg.range === "custom") {
        if (rg.from) {
          q.set("range", "custom");
          q.set("from", new Date(rg.from).toISOString());
          if (rg.to) q.set("to", new Date(rg.to).toISOString());
        } else {
          q.set("range", "1d");
        }
      } else {
        q.set("range", rg.range);
      }
    }
    const qs = q.toString();
    return qs ? `/api/system/hotspot?${qs}` : "/api/system/hotspot";
  }

  async function pollVisibleHotspots(force = false) {
    if ((!force && document.hidden) || state.dragWidgetId) return;
    const visible = state.widgets.filter((w) => (w.tab || "home") === state.activeBoard && w.type === "hotspot");
    if (visible.length === 0) return;
    if (!force && state.inFlight.hotspot) return;

    state.inFlight.hotspot = true;
    try {
      const inflight = new Map();
      await Promise.all(visible.map(async (w) => {
        const url = hotspotApiUrl(w);
        if (!inflight.has(url)) {
          inflight.set(url, (async () => {
            try {
              const res = await fetch(url, { cache: "no-store" });
              const data = await res.json();
              if (!res.ok || data.ok === false) {
                return { active: false, warning: data.error || `HTTP ${res.status}`, clients: [] };
              }
              return data;
            } catch (err) {
              return { active: false, warning: err.message, clients: [] };
            }
          })());
        }
        const data = await inflight.get(url);
        state.hotspots.set(w.id, data);
      }));

      if (!state.dragWidgetId) updateVisibleWidgets((w) => w.type === "hotspot");
    } finally {
      state.inFlight.hotspot = false;
    }
  }

  function renderHotspotWidget(w, body, metaSlot) {
    const data = state.hotspots.get(w.id);
    const sortMode = getHotspotSort(w.id);
    const rg = getHotspotRange(w.id);
    const isHistoryMode = rg.range !== "live" && data && data.range && data.range !== "live";

    // Header meta pills: SSID/iface + client count
    metaSlot.innerHTML = "";
    if (data && (data.ssid || data.interface)) {
      const apPill = document.createElement("span");
      apPill.className = "widget-meta-pill";
      apPill.textContent = data.ssid ? `${data.ssid} · ${data.interface || "AP"}` : data.interface;
      metaSlot.appendChild(apPill);
    }
    if (data) {
      const cntPill = document.createElement("span");
      cntPill.className = `widget-meta-pill ${data.active ? "ok" : "warn"}`;
      const onlineN = data.online_clients ?? (data.clients || []).filter((c) => c.online !== false).length;
      const totalN = (data.clients || []).length;
      cntPill.textContent = isHistoryMode && totalN > onlineN
        ? `${onlineN} online · ${totalN} total`
        : `${onlineN} ${onlineN === 1 ? "device" : "devices"}`;
      metaSlot.appendChild(cntPill);
    }

    // History Range Filter Bar (Live | 1h | 1d | 7d | 30d | Custom)
    const filterBar = document.createElement("div");
    filterBar.className = "hs-filter-bar";

    const pills = document.createElement("div");
    pills.className = "hs-range-pills";
    for (const opt of HOTSPOT_RANGES) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = `hs-range-chip ${rg.range === opt.key ? "active" : ""}`;
      chip.textContent = opt.label;
      chip.addEventListener("click", () => {
        if (opt.key === "custom") {
          const now = new Date();
          const dayAgo = new Date(now.getTime() - 24 * 3600 * 1000);
          const next = {
            range: "custom",
            from: rg.from || toDatetimeLocalValue(dayAgo),
            to: rg.to || toDatetimeLocalValue(now),
            openCustom: rg.range === "custom" ? !rg.openCustom : true,
          };
          saveHotspotRange(w.id, next);
          renderBoard();
          if (!next.openCustom) pollVisibleHotspots(true);
          return;
        }
        saveHotspotRange(w.id, { range: opt.key, from: rg.from, to: rg.to, openCustom: false });
        renderBoard();
        pollVisibleHotspots(true);
      });
      pills.appendChild(chip);
    }
    filterBar.appendChild(pills);

    if (rg.range === "custom" && rg.from && !rg.openCustom) {
      const editRangeBtn = document.createElement("button");
      editRangeBtn.type = "button";
      editRangeBtn.className = "sw-btn";
      editRangeBtn.textContent = "Edit dates";
      editRangeBtn.addEventListener("click", () => {
        rg.openCustom = true;
        renderBoard();
      });
      filterBar.appendChild(editRangeBtn);
    }
    body.appendChild(filterBar);

    // Inline Custom Date/Time Picker when Custom is active & expanded
    if (rg.range === "custom" && rg.openCustom) {
      const customBar = document.createElement("div");
      customBar.className = "hs-custom-bar";

      const fromWrap = document.createElement("label");
      fromWrap.className = "hs-custom-field";
      fromWrap.innerHTML = `<span>From</span>`;
      const fromIn = document.createElement("input");
      fromIn.type = "datetime-local";
      fromIn.className = "hs-dt-input";
      fromIn.value = rg.from || toDatetimeLocalValue(new Date(Date.now() - 24 * 3600 * 1000));
      fromWrap.appendChild(fromIn);

      const toWrap = document.createElement("label");
      toWrap.className = "hs-custom-field";
      toWrap.innerHTML = `<span>To</span>`;
      const toIn = document.createElement("input");
      toIn.type = "datetime-local";
      toIn.className = "hs-dt-input";
      toIn.value = rg.to || toDatetimeLocalValue(new Date());
      toWrap.appendChild(toIn);

      const applyBtn = document.createElement("button");
      applyBtn.type = "button";
      applyBtn.className = "btn-primary btn-sm";
      applyBtn.textContent = "Apply";
      applyBtn.addEventListener("click", () => {
        if (!fromIn.value || !toIn.value) {
          toast("Select both From and To dates", "err");
          return;
        }
        if (new Date(toIn.value) <= new Date(fromIn.value)) {
          toast("'To' time must be after 'From' time", "err");
          return;
        }
        saveHotspotRange(w.id, { range: "custom", from: fromIn.value, to: toIn.value, openCustom: false });
        renderBoard();
        pollVisibleHotspots(true);
      });

      customBar.appendChild(fromWrap);
      customBar.appendChild(toWrap);
      customBar.appendChild(applyBtn);
      body.appendChild(customBar);
    }

    if (!data) {
      const loading = document.createElement("div");
      loading.className = "integ-empty";
      loading.textContent = "Scanning Pi hotspot clients...";
      body.appendChild(loading);
      return;
    }

    if (data.warning) {
      const warn = document.createElement("div");
      warn.className = "ts-health-warn";
      warn.textContent = data.warning;
      body.appendChild(warn);
    }

    const clients = [...(data.clients || [])];
    const dlTotalOf = (c) => isHistoryMode ? (c.period_down_bytes || 0) : (c.down_total_bytes || 0);
    const ulTotalOf = (c) => isHistoryMode ? (c.period_up_bytes || 0) : (c.up_total_bytes || 0);

    if (sortMode === "total") {
      clients.sort((a, b) => (dlTotalOf(b) + ulTotalOf(b)) - (dlTotalOf(a) + ulTotalOf(a)));
    } else if (sortMode === "speed") {
      clients.sort((a, b) => ((b.down_bytes_per_sec || 0) + (b.up_bytes_per_sec || 0)) - ((a.down_bytes_per_sec || 0) + (a.up_bytes_per_sec || 0)));
    } else if (sortMode === "signal") {
      clients.sort((a, b) => (b.signal_percent || 0) - (a.signal_percent || 0));
    } else {
      // Default: stable alphabetical sort by device name (prevents rows jumping on refresh)
      clients.sort((a, b) => {
        const na = (a.hostname || a.ip || a.mac || "").toLowerCase();
        const nb = (b.hostname || b.ip || b.mac || "").toLowerCase();
        if (na !== nb) return na.localeCompare(nb);
        return (a.mac || "").localeCompare(b.mac || "");
      });
    }

    // Total Download & Upload Summary Strip
    const sumGrid = document.createElement("div");
    sumGrid.className = "hs-summary-grid";
    if (isHistoryMode) {
      const rangeLabel = rg.range === "custom" ? "custom" : rg.range;
      sumGrid.innerHTML = `
        <div class="hs-stat-tile dl">
          <span class="hs-stat-speed dl">↓ ${escapeHtml(fmtBytes(data.period_down_bytes))}</span>
          <span class="hs-stat-tot">${escapeHtml(rangeLabel)} · ${escapeHtml(fmtRate(data.total_down_bytes_per_sec))}</span>
        </div>
        <div class="hs-stat-tile ul">
          <span class="hs-stat-speed ul">↑ ${escapeHtml(fmtBytes(data.period_up_bytes))}</span>
          <span class="hs-stat-tot">${escapeHtml(rangeLabel)} · ${escapeHtml(fmtRate(data.total_up_bytes_per_sec))}</span>
        </div>
      `;
    } else {
      sumGrid.innerHTML = `
        <div class="hs-stat-tile dl">
          <span class="hs-stat-speed dl">↓ ${escapeHtml(fmtRate(data.total_down_bytes_per_sec))}</span>
          <span class="hs-stat-tot">${escapeHtml(fmtBytes(data.total_down_bytes))}</span>
        </div>
        <div class="hs-stat-tile ul">
          <span class="hs-stat-speed ul">↑ ${escapeHtml(fmtRate(data.total_up_bytes_per_sec))}</span>
          <span class="hs-stat-tot">${escapeHtml(fmtBytes(data.total_up_bytes))}</span>
        </div>
      `;
    }
    body.appendChild(sumGrid);

    if (clients.length === 0) {
      const empty = document.createElement("div");
      empty.className = "integ-empty";
      empty.textContent = isHistoryMode
        ? `No recorded hotspot usage for the selected ${rg.range} period yet.`
        : (data.active ? "No devices currently connected to the Pi hotspot." : "Hotspot AP is inactive or no clients detected.");
      body.appendChild(empty);
    } else {
      const list = document.createElement("div");
      list.className = "hs-client-list";

      const maxMetric = isHistoryMode
        ? Math.max(1024, ...clients.map((c) => dlTotalOf(c) + ulTotalOf(c)))
        : Math.max(1024, ...clients.map((c) => (c.down_bytes_per_sec || 0) + (c.up_bytes_per_sec || 0)));

      for (const cl of clients) {
        const isOnline = cl.online !== false;
        const row = document.createElement("div");
        row.className = `hs-client-row ${isOnline ? "" : "offline"}`;

        const top = document.createElement("div");
        top.className = "hs-client-top";

        const ident = document.createElement("div");
        ident.className = "hs-client-ident";

        const nameRow = document.createElement("div");
        nameRow.className = "hs-client-name-row";

        const dot = document.createElement("span");
        dot.className = `ts-peer-dot ${isOnline ? "online" : ""}`;
        dot.title = isOnline ? "Connected" : "Offline";
        nameRow.appendChild(dot);

        const nameEl = document.createElement("span");
        nameEl.className = "hs-client-name";
        nameEl.textContent = cl.hostname || cl.ip || cl.mac;
        nameEl.title = `${cl.hostname || ""} (${cl.mac})`;
        nameRow.appendChild(nameEl);

        if (isOnline && typeof cl.signal_dbm === "number") {
          const sig = document.createElement("span");
          const sigCls = cl.signal_dbm >= -58 ? "good" : (cl.signal_dbm >= -70 ? "mid" : "weak");
          sig.className = `hs-sig-pill ${sigCls}`;
          sig.textContent = `${cl.signal_dbm} dBm`;
          sig.title = cl.link_mbps ? `Signal ${cl.signal_percent}% · ${cl.link_mbps} Mbps link` : `Signal ${cl.signal_percent}%`;
          nameRow.appendChild(sig);
        } else if (!isOnline) {
          const off = document.createElement("span");
          off.className = "state-tag paused";
          off.textContent = cl.last_seen > 0 ? `offline · ${fmtTimeAgo(cl.last_seen)}` : "OFFLINE";
          nameRow.appendChild(off);
        }
        ident.appendChild(nameRow);

        const sub = document.createElement("div");
        sub.className = "hs-client-sub";
        if (cl.ip) {
          const ipBtn = document.createElement("button");
          ipBtn.type = "button";
          ipBtn.className = "ts-peer-ip";
          ipBtn.textContent = cl.ip;
          ipBtn.title = `Copy IP · MAC ${cl.mac}`;
          ipBtn.addEventListener("click", () => copyTextWithToast(cl.ip, cl.hostname || "device IP"));
          sub.appendChild(ipBtn);
        } else {
          const macEl = document.createElement("span");
          macEl.textContent = cl.mac;
          sub.appendChild(macEl);
        }
        if (isOnline && cl.connected_seconds > 0) {
          const upEl = document.createElement("span");
          upEl.textContent = `· ${fmtUptime(cl.connected_seconds)}`;
          sub.appendChild(upEl);
        }
        if (isOnline && cl.link_mbps > 0) {
          const linkEl = document.createElement("span");
          linkEl.textContent = `· ${cl.link_mbps} Mbps`;
          sub.appendChild(linkEl);
        }
        ident.appendChild(sub);
        top.appendChild(ident);

        // DL / UL display: live speeds in Live mode, period totals in History mode
        const rates = document.createElement("div");
        rates.className = "hs-rates";
        if (isHistoryMode) {
          rates.innerHTML = `
            <div class="hs-rate-col">
              <span class="hs-rate-live dl">↓ ${escapeHtml(fmtBytes(dlTotalOf(cl)))}</span>
              <span class="hs-rate-total">${isOnline ? escapeHtml(fmtRate(cl.down_bytes_per_sec)) : "—"}</span>
            </div>
            <div class="hs-rate-col">
              <span class="hs-rate-live ul">↑ ${escapeHtml(fmtBytes(ulTotalOf(cl)))}</span>
              <span class="hs-rate-total">${isOnline ? escapeHtml(fmtRate(cl.up_bytes_per_sec)) : "—"}</span>
            </div>
          `;
        } else {
          rates.innerHTML = `
            <div class="hs-rate-col">
              <span class="hs-rate-live dl">↓ ${escapeHtml(fmtRate(cl.down_bytes_per_sec))}</span>
              <span class="hs-rate-total">${escapeHtml(fmtBytes(cl.down_total_bytes))}</span>
            </div>
            <div class="hs-rate-col">
              <span class="hs-rate-live ul">↑ ${escapeHtml(fmtRate(cl.up_bytes_per_sec))}</span>
              <span class="hs-rate-total">${escapeHtml(fmtBytes(cl.up_total_bytes))}</span>
            </div>
          `;
        }
        top.appendChild(rates);
        row.appendChild(top);

        // Proportional share bar (period bytes in history mode, live speed in live mode)
        const dlVal = isHistoryMode ? dlTotalOf(cl) : (cl.down_bytes_per_sec || 0);
        const ulVal = isHistoryMode ? ulTotalOf(cl) : (cl.up_bytes_per_sec || 0);
        const dlPct = Math.min(100, (dlVal / maxMetric) * 100);
        const ulPct = Math.min(100 - dlPct, (ulVal / maxMetric) * 100);
        const bar = document.createElement("div");
        bar.className = "hs-share-bar";
        bar.innerHTML = `
          <div class="hs-share-dl" style="width:${dlPct.toFixed(1)}%"></div>
          <div class="hs-share-ul" style="width:${ulPct.toFixed(1)}%"></div>
        `;
        row.appendChild(bar);

        list.appendChild(row);
      }
      body.appendChild(list);
    }

    // Footer with AP info + Sort switcher
    const foot = document.createElement("div");
    foot.className = "integ-footer";
    const metaParts = [data.interface, data.channel, data.ip].filter(Boolean);
    if (data.mock) metaParts.push("Demo");
    const leftSpan = document.createElement("span");
    leftSpan.textContent = metaParts.join(" · ") || "Pi Hotspot";
    foot.appendChild(leftSpan);

    const sortBtn = document.createElement("button");
    sortBtn.type = "button";
    sortBtn.className = "sw-btn";
    const labels = { name: "Sort: Name", total: "Sort: Total", speed: "Sort: Speed", signal: "Sort: Signal" };
    sortBtn.textContent = labels[sortMode] || "Sort: Name";
    sortBtn.title = "Switch client sort order (saved)";
    sortBtn.addEventListener("click", () => {
      const order = ["name", "total", "speed", "signal"];
      const next = order[(order.indexOf(sortMode) + 1) % order.length];
      setHotspotSort(w.id, next);
      renderBoard();
    });
    foot.appendChild(sortBtn);
    body.appendChild(foot);
  }

  // ============================================================
  // TreeSize-style Storage Tree Widget
  // ============================================================
  function getDiskTreeState(w) {
    let st = state.diskTrees.get(w.id);
    if (!st) {
      st = {
        path: w.path || "",
        loading: false,
        error: "",
        data: null,
        expanded: new Set(),
        loadingPaths: new Set(),
      };
      state.diskTrees.set(w.id, st);
    }
    return st;
  }

  function loadVisibleDiskTrees(force = false) {
    const visible = state.widgets.filter((w) => (w.tab || "home") === state.activeBoard && w.type === "disk_tree");
    for (const w of visible) {
      const st = getDiskTreeState(w);
      if (!st.loading && (force || !st.data)) {
        loadDiskTree(w, st.path || w.path || "", force);
      }
    }
  }

  async function loadDiskTree(w, targetPath = "", force = false) {
    const st = getDiskTreeState(w);
    st.path = targetPath;
    st.loading = true;
    st.error = "";
    renderBoard();

    try {
      const q = new URLSearchParams();
      if (targetPath) q.set("path", targetPath);
      q.set("depth", "2");
      if (force) q.set("refresh", "1");

      const res = await fetch(`/api/system/storage/tree?${q.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);

      st.data = data;
      st.path = (data.root && data.root.path) || targetPath || "/";
      st.expanded = new Set();
      // Auto-expand the single largest top-level folder on first load for immediate TreeSize insight
      if (data.root && Array.isArray(data.root.children) && data.root.children.length > 0) {
        const biggest = data.root.children[0];
        if (biggest && biggest.is_dir && Array.isArray(biggest.children) && biggest.children.length > 0) {
          st.expanded.add(biggest.path);
        }
      }
    } catch (err) {
      st.error = err.message;
    } finally {
      st.loading = false;
      renderBoard();
    }
  }

  function findTreeNodeByPath(node, path) {
    if (!node) return null;
    if (node.path === path) return node;
    if (Array.isArray(node.children)) {
      for (const ch of node.children) {
        const found = findTreeNodeByPath(ch, path);
        if (found) return found;
      }
    }
    return null;
  }

  async function toggleDiskTreeNode(w, node) {
    const st = getDiskTreeState(w);
    if (!node || !node.is_dir || !node.path) return;

    if (st.expanded.has(node.path)) {
      st.expanded.delete(node.path);
      renderBoard();
      return;
    }

    // If children are already loaded, expand immediately.
    if (Array.isArray(node.children) && node.children.length > 0) {
      st.expanded.add(node.path);
      renderBoard();
      return;
    }

    // Otherwise lazy-load deeper children from backend.
    if (st.loadingPaths.has(node.path)) return;
    st.loadingPaths.add(node.path);
    renderBoard();

    try {
      const q = new URLSearchParams({ path: node.path, depth: "2" });
      const res = await fetch(`/api/system/storage/tree?${q.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);

      if (st.data && st.data.root && data.root) {
        const target = findTreeNodeByPath(st.data.root, node.path);
        if (target) {
          target.children = data.root.children || [];
          target.size_bytes = data.root.size_bytes;
          target.file_count = data.root.file_count;
          target.dir_count = data.root.dir_count;
          target.has_children = target.children.length > 0;
        }
      }
      st.expanded.add(node.path);
    } catch (err) {
      toast(`Could not scan ${node.path}: ${err.message}`, "err");
    } finally {
      st.loadingPaths.delete(node.path);
      renderBoard();
    }
  }

  function buildPathBreadcrumbs(fullPath) {
    if (!fullPath || fullPath === "/") return [{ label: "/", path: "/" }];
    const parts = fullPath.split("/").filter(Boolean);
    const crumbs = [{ label: "/", path: "/" }];
    let acc = "";
    for (const p of parts) {
      acc += "/" + p;
      crumbs.push({ label: p, path: acc });
    }
    return crumbs;
  }

  function renderDiskTreeWidget(w, body, metaSlot) {
    const st = getDiskTreeState(w);
    const data = st.data;
    const root = data && data.root;

    // Header meta: total scanned size + Rescan button
    metaSlot.innerHTML = "";
    if (root) {
      const sizePill = document.createElement("span");
      sizePill.className = "widget-meta-pill";
      sizePill.textContent = fmtBytes(root.size_bytes);
      metaSlot.appendChild(sizePill);
    }
    const rescanBtn = document.createElement("button");
    rescanBtn.type = "button";
    rescanBtn.className = "sw-btn";
    rescanBtn.disabled = st.loading;
    rescanBtn.title = "Rescan directory sizes";
    rescanBtn.innerHTML = `${ICONS.restart}<span>${st.loading ? "Scanning..." : "Rescan"}</span>`;
    rescanBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      loadDiskTree(w, st.path || w.path || "", true);
    });
    metaSlot.appendChild(rescanBtn);

    if (st.loading && !root) {
      body.innerHTML = `<div class="integ-empty">Scanning filesystem storage tree...</div>`;
      return;
    }

    if (st.error && !root) {
      const wrap = document.createElement("div");
      wrap.className = "integ-empty";
      const msg = document.createElement("div");
      msg.textContent = st.error;
      wrap.appendChild(msg);
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "ctrl-btn";
      retry.textContent = "Retry Scan";
      retry.addEventListener("click", () => loadDiskTree(w, st.path || w.path || "", true));
      wrap.appendChild(retry);
      body.appendChild(wrap);
      return;
    }

    if (!root) {
      body.innerHTML = `<div class="integ-empty">Waiting to scan storage...</div>`;
      return;
    }

    // Top toolbar: configured disks + clickable breadcrumb trail
    const toolbar = document.createElement("div");
    toolbar.className = "dtree-toolbar";

    const navLeft = document.createElement("div");
    navLeft.className = "dtree-nav-left";

    const disks = (data && data.disks) || ["/"];
    if (disks.length > 1) {
      const diskWrap = document.createElement("div");
      diskWrap.className = "dtree-disks";
      for (const d of disks) {
        const chip = document.createElement("button");
        chip.type = "button";
        const isActive = root.path === d || (d !== "/" && root.path.startsWith(d + "/"));
        chip.className = `dtree-disk-chip ${isActive ? "active" : ""}`;
        chip.textContent = d;
        chip.addEventListener("click", () => loadDiskTree(w, d, false));
        diskWrap.appendChild(chip);
      }
      navLeft.appendChild(diskWrap);
    }

    const crumbs = buildPathBreadcrumbs(root.path);
    const crumbWrap = document.createElement("div");
    crumbWrap.className = "dtree-crumbs";
    crumbs.forEach((c, idx) => {
      if (idx > 0) {
        const sep = document.createElement("span");
        sep.className = "dtree-crumb-sep";
        sep.textContent = "›";
        crumbWrap.appendChild(sep);
      }
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `dtree-crumb ${idx === crumbs.length - 1 ? "current" : ""}`;
      btn.textContent = c.label;
      if (idx < crumbs.length - 1) {
        btn.title = `Open ${c.path}`;
        btn.addEventListener("click", () => loadDiskTree(w, c.path, false));
      } else {
        btn.disabled = true;
      }
      crumbWrap.appendChild(btn);
    });
    navLeft.appendChild(crumbWrap);
    toolbar.appendChild(navLeft);

    if (crumbs.length > 1) {
      const parentPath = crumbs[crumbs.length - 2].path;
      const upBtn = document.createElement("button");
      upBtn.type = "button";
      upBtn.className = "sw-btn";
      upBtn.textContent = "↑ Up";
      upBtn.title = `Go to ${parentPath}`;
      upBtn.addEventListener("click", () => loadDiskTree(w, parentPath, false));
      toolbar.appendChild(upBtn);
    }
    body.appendChild(toolbar);

    // Column Header
    const headRow = document.createElement("div");
    headRow.className = "dtree-head-row";
    headRow.innerHTML = `
      <span>Folder / File</span>
      <span>Share</span>
      <span class="r">Size</span>
      <span class="r">%</span>
      <span class="r dtree-hide-sm">Items</span>
    `;
    body.appendChild(headRow);

    // Expandable Tree Rows
    const list = document.createElement("div");
    list.className = "dtree-list";

    const children = root.children || [];
    if (children.length === 0) {
      const empty = document.createElement("div");
      empty.className = "integ-empty";
      empty.textContent = "Directory is empty or unreadable.";
      list.appendChild(empty);
    } else {
      const rootBytes = root.size_bytes || 1;

      const appendRows = (nodes, depth) => {
        for (const node of nodes) {
          const row = document.createElement("div");
          row.className = `dtree-row ${node.synthetic ? "synthetic" : ""}`;

          // Name cell with tree indentation + chevron + icon
          const nameCell = document.createElement("div");
          nameCell.className = "dtree-name-cell";
          nameCell.style.paddingLeft = `${depth * 18}px`;

          const isExpanded = st.expanded.has(node.path);
          const isLoadingSub = st.loadingPaths.has(node.path);
          const canExpand = node.is_dir && !node.synthetic && (node.has_children || (Array.isArray(node.children) && node.children.length > 0));

          if (canExpand) {
            const tog = document.createElement("button");
            tog.type = "button";
            tog.className = `dtree-toggle ${isExpanded ? "expanded" : ""}`;
            tog.title = isExpanded ? "Collapse folder" : "Expand folder";
            tog.innerHTML = isLoadingSub ? "…" : ICONS.chevronRight;
            tog.addEventListener("click", () => toggleDiskTreeNode(w, node));
            nameCell.appendChild(tog);
          } else {
            const sp = document.createElement("span");
            sp.className = "dtree-toggle-spacer";
            nameCell.appendChild(sp);
          }

          if (!node.synthetic) {
            const ic = document.createElement("span");
            ic.className = `dtree-ic ${node.is_dir ? "dir" : "file"}`;
            ic.innerHTML = node.is_dir ? ICONS.folder : ICONS.file;
            nameCell.appendChild(ic);
          }

          if (node.is_dir && !node.synthetic && node.path) {
            const nameBtn = document.createElement("button");
            nameBtn.type = "button";
            nameBtn.className = "dtree-name-btn";
            nameBtn.textContent = node.name;
            nameBtn.title = `Drill into ${node.path}`;
            nameBtn.addEventListener("click", () => loadDiskTree(w, node.path, false));
            nameCell.appendChild(nameBtn);
          } else {
            const nameSpan = document.createElement("span");
            nameSpan.className = "dtree-file-name";
            nameSpan.textContent = node.name;
            nameSpan.title = node.path || node.name;
            nameCell.appendChild(nameSpan);
          }
          row.appendChild(nameCell);

          // Share bar (relative to current root so nested sizes compare visually like TreeSize)
          const sharePct = Math.max(0, Math.min(100, (node.size_bytes / rootBytes) * 100));
          const barTrack = document.createElement("div");
          barTrack.className = "dtree-bar-track";
          const barFill = document.createElement("div");
          let barCls = "low";
          if (!node.is_dir) barCls = "file";
          else if (sharePct >= 45) barCls = "high";
          else if (sharePct >= 18) barCls = "med";
          barFill.className = `dtree-bar-fill ${barCls}`;
          barFill.style.width = `${sharePct.toFixed(1)}%`;
          barTrack.appendChild(barFill);
          row.appendChild(barTrack);

          // Size
          const sizeCell = document.createElement("span");
          sizeCell.className = "dtree-cell-size";
          sizeCell.textContent = fmtBytes(node.size_bytes);
          row.appendChild(sizeCell);

          // Percent of current root
          const pctCell = document.createElement("span");
          pctCell.className = "dtree-cell-pct";
          pctCell.textContent = `${sharePct >= 10 ? sharePct.toFixed(0) : sharePct.toFixed(1)}%`;
          row.appendChild(pctCell);

          // Item count
          const itemsCell = document.createElement("span");
          itemsCell.className = "dtree-cell-items dtree-hide-sm";
          if (node.is_dir || node.synthetic) {
            const cnt = node.file_count || 0;
            itemsCell.textContent = cnt === 1 ? "1 file" : `${cnt.toLocaleString()} files`;
          } else {
            itemsCell.textContent = "file";
          }
          row.appendChild(itemsCell);

          list.appendChild(row);

          if (isExpanded && Array.isArray(node.children) && node.children.length > 0) {
            appendRows(node.children, depth + 1);
          }
        }
      };

      appendRows(children, 0);
    }

    body.appendChild(list);

    // Footer
    const foot = document.createElement("div");
    foot.className = "integ-footer";
    const leftParts = [
      `${Number(data.total_files || 0).toLocaleString()} files`,
      `${Number(data.total_dirs || 0).toLocaleString()} folders`,
    ];
    if (data.skipped_count > 0) leftParts.push(`${data.skipped_count} restricted skipped`);
    if (data.truncated) leftParts.push("partial (cap hit)");
    const rightTxt = data.mock ? "Demo Filesystem" : `Scanned in ${data.duration_ms || 0}ms`;
    foot.innerHTML = `<span>${escapeHtml(leftParts.join(" · "))}</span><span>${escapeHtml(rightTxt)}</span>`;
    body.appendChild(foot);
  }

  function renderIntegrationError(w, body, res) {
    const wrap = document.createElement("div");
    wrap.className = "integ-empty";
    const msg = document.createElement("div");
    msg.textContent = (res && res.error) ? res.error : "Loading integration...";
    wrap.appendChild(msg);

    const svcMatch = findLinkedService(w);
    if (svcMatch) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ctrl-btn";
      btn.textContent = `Configure ${svcMatch.name} Integration`;
      btn.addEventListener("click", () => openServiceModal(svcMatch.id));
      wrap.appendChild(btn);
    }
    body.appendChild(wrap);
  }

  function findLinkedService(w) {
    if (w.service_id && w.service_id !== "auto") {
      return state.services.find((s) => s.id === w.service_id) || null;
    }
    const kind = integrationKindForWidget(w.type) || w.type;
    return state.services.find((s) => {
      if (s.integration && s.integration.kind && s.integration.kind.toLowerCase() === kind) return true;
      const hay = `${s.id} ${s.name} ${s.icon || ""} ${s.unit || ""}`.toLowerCase();
      return hay.includes(kind);
    }) || null;
  }

  function renderQbitWidget(w, body, metaSlot) {
    const entry = state.integrations.get(w.id);
    if (!entry) {
      body.innerHTML = `<div class="integ-empty">Connecting to qBittorrent...</div>`;
      return;
    }
    const res = entry.res;
    if (!res || !res.ok) {
      metaSlot.innerHTML = `<span class="widget-meta-pill err">Offline</span>`;
      renderIntegrationError(w, body, res);
      return;
    }

    const d = res.data || {};
    const torrents = d.torrents || [];
    metaSlot.innerHTML = `<span class="widget-meta-pill ${res.mock ? "" : "ok"}">${res.mock ? "Demo" : `${torrents.length} active`}</span>`;

    if (torrents.length === 0) {
      body.innerHTML = `<div class="integ-empty">No active torrents in qBittorrent.</div>`;
    } else {
      const rows = torrents.slice(0, 6).map((t) => {
        const stLower = String(t.state || "").toLowerCase();
        const barCls = stLower === "leeching" ? "dl" : (stLower === "stalled" ? "warn" : "");
        return `
          <tr>
            <td class="torrent-name" title="${escapeHtml(t.name)}">${escapeHtml(t.name)}</td>
            <td>
              <div class="mini-prog">
                <span>${t.progress}%</span>
                <div class="mini-prog-track"><div class="mini-prog-fill ${barCls}" style="width:${t.progress}%"></div></div>
              </div>
            </td>
            <td>${t.dl_speed > 0 ? escapeHtml(fmtRate(t.dl_speed)) : "—"}</td>
            <td><span class="state-tag ${stLower}">${escapeHtml(t.state)}</span></td>
          </tr>
        `;
      }).join("");

      body.innerHTML = `
        <table class="integ-table">
          <thead><tr><th>Name</th><th>Progress</th><th>Down</th><th>State</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      `;
    }

    const foot = document.createElement("div");
    foot.className = "integ-footer";
    foot.innerHTML = `
      <span>↓ ${escapeHtml(fmtRate(d.dl_speed))} · ↑ ${escapeHtml(fmtRate(d.up_speed))}</span>
      <span>${torrents.length} torrents</span>
    `;
    body.appendChild(foot);
  }

  function renderJellyfinWidget(w, body, metaSlot) {
    const entry = state.integrations.get(w.id);
    if (!entry) {
      body.innerHTML = `<div class="integ-empty">Connecting to Jellyfin...</div>`;
      return;
    }
    const res = entry.res;
    if (!res || !res.ok) {
      metaSlot.innerHTML = `<span class="widget-meta-pill err">Offline</span>`;
      renderIntegrationError(w, body, res);
      return;
    }

    const d = res.data || {};
    const streams = d.streams || [];
    const counts = d.counts || {};
    metaSlot.innerHTML = `<span class="widget-meta-pill ${streams.length > 0 ? "ok" : ""}">${streams.length} streaming</span>`;

    if (streams.length === 0) {
      body.innerHTML = `<div class="integ-empty">No active Jellyfin streams right now.</div>`;
    } else {
      const list = document.createElement("div");
      list.className = "stream-list";
      for (const s of streams.slice(0, 5)) {
        const isTranscode = String(s.play_method || "").toLowerCase().includes("transcode");
        const row = document.createElement("div");
        row.className = "stream-row";
        row.innerHTML = `
          <div class="stream-user">
            <div class="stream-user-name">${escapeHtml(s.user || "User")}</div>
            <div class="stream-device">${escapeHtml(s.device || "")}</div>
          </div>
          <div class="stream-now">
            <div class="stream-title">${escapeHtml(s.title || "")} ${s.paused ? `<span class="state-tag paused">PAUSED</span>` : ""}</div>
            <div class="mini-prog">
              <div class="mini-prog-track"><div class="mini-prog-fill ${s.paused ? "warn" : "dl"}" style="width:${s.progress || 0}%"></div></div>
              <span>${s.progress || 0}%</span>
            </div>
          </div>
          <div class="stream-badges">
            <span class="state-tag ${isTranscode ? "transcode" : "direct"}">${isTranscode ? "TRANSCODE" : "DIRECT PLAY"}</span>
            <span class="stream-device">${escapeHtml(s.resolution || "")}</span>
          </div>
        `;
        list.appendChild(row);
      }
      body.appendChild(list);
    }

    const foot = document.createElement("div");
    foot.className = "integ-footer";
    foot.innerHTML = `
      <div class="lib-counts">
        <span>Movies: <strong>${counts.movies || 0}</strong></span>
        <span>Series: <strong>${counts.series || 0}</strong></span>
        <span>Episodes: <strong>${counts.episodes || 0}</strong></span>
      </div>
      <span>${res.mock ? "Demo Integration" : `${res.latency_ms || 0}ms`}</span>
    `;
    body.appendChild(foot);
  }

  const PLEX_LIB_ICONS = {
    movie: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"></rect><line x1="7" y1="4" x2="7" y2="20"></line><line x1="17" y1="4" x2="17" y2="20"></line><line x1="2" y1="12" x2="22" y2="12"></line></svg>`,
    show: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2"></rect><polyline points="17 2 12 7 7 2"></polyline></svg>`,
    artist: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>`,
    photo: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>`,
    default: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4.2l2 2H19a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"></path></svg>`,
  };

  function fmtBandwidthKbps(kbps) {
    if (!kbps || kbps <= 0) return "0 Mbps";
    if (kbps < 1000) return `${kbps} kbps`;
    return `${(kbps / 1000).toFixed(1)} Mbps`;
  }

  function fmtDurationMs(ms) {
    if (!ms || ms <= 0) return "0:00";
    const totalSec = Math.floor(ms / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
  }

  function fmtTimeAgo(unixSec) {
    if (!unixSec || unixSec <= 0) return "";
    const diff = Math.max(0, Math.floor(Date.now() / 1000) - unixSec);
    if (diff < 60) return "just now";
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    const days = Math.floor(diff / 86400);
    if (days === 1) return "yesterday";
    if (days < 30) return `${days}d ago`;
    return `${Math.floor(days / 30)}mo ago`;
  }

  function plexTargetId(w) {
    return (w && w.service_id) ? w.service_id : "auto";
  }

  function plexThumbUrl(w, thumbPath, width, height) {
    return `/api/integrations/${encodeURIComponent(plexTargetId(w))}/plex/thumb?path=${encodeURIComponent(thumbPath)}&w=${width}&h=${height}`;
  }

  function plexWebBase(d) {
    if (!d) return "";
    if (d.web_url) return d.web_url;
    if (d.web_port) {
      const scheme = d.web_scheme || "http";
      return `${scheme}://${window.location.hostname}:${d.web_port}/web`;
    }
    return "";
  }

  function plexItemUrl(d, ratingKey) {
    const base = plexWebBase(d);
    if (!base) return "";
    const mid = d.server && d.server.machine_id;
    if (!mid || !ratingKey) return base;
    return `${base}/#!/server/${encodeURIComponent(mid)}/details?key=${encodeURIComponent(`/library/metadata/${ratingKey}`)}`;
  }

  async function scanPlexSection(w, sectionKey, label) {
    const targetId = plexTargetId(w);
    const busyKey = `${targetId}:${sectionKey}`;
    if (state.plexScanning.has(busyKey)) return;
    state.plexScanning.add(busyKey);
    renderBoard();

    try {
      const res = await fetch(`/api/integrations/${encodeURIComponent(targetId)}/plex/scan?section=${encodeURIComponent(sectionKey)}`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);
      toast(`Plex: scanning ${label}`, "ok");
      if (data.integration) {
        for (const wid of state.widgets) {
          if (integrationKindForWidget(wid.type) === "plex" && plexTargetId(wid) === targetId) {
            state.integrations.set(wid.id, { loading: false, res: data.integration });
          }
        }
      } else {
        await pollVisibleIntegrations(true);
      }
    } catch (err) {
      toast(`Plex scan failed: ${err.message}`, "err");
    } finally {
      state.plexScanning.delete(busyKey);
      renderBoard();
    }
  }

  function renderPlexStreamsWidget(w, body, metaSlot) {
    const entry = state.integrations.get(w.id);
    if (!entry) {
      body.innerHTML = `<div class="integ-empty">Connecting to Plex...</div>`;
      return;
    }
    const res = entry.res;
    if (!res || !res.ok) {
      metaSlot.innerHTML = `<span class="widget-meta-pill err">Offline</span>`;
      renderIntegrationError(w, body, res);
      return;
    }

    const d = res.data || {};
    const streams = d.streams || [];
    const sum = d.summary || {};
    const counts = d.counts || {};
    const bwText = sum.total_bandwidth_kbps > 0 ? ` · ${fmtBandwidthKbps(sum.total_bandwidth_kbps)}` : "";
    metaSlot.innerHTML = `<span class="widget-meta-pill ${streams.length > 0 ? "ok" : ""}">${streams.length} streaming${escapeHtml(bwText)}</span>`;

    if (streams.length === 0) {
      const empty = document.createElement("div");
      empty.className = "integ-empty";
      empty.textContent = "No active Plex streams right now.";
      body.appendChild(empty);
    } else {
      const list = document.createElement("div");
      list.className = "plex-stream-list";

      for (const s of streams) {
        const row = document.createElement("div");
        row.className = "plex-stream-row";

        const poster = document.createElement("div");
        poster.className = "plex-poster";
        if (s.thumb_path) {
          const img = document.createElement("img");
          img.src = plexThumbUrl(w, s.thumb_path, 120, 180);
          img.alt = "";
          img.loading = "lazy";
          poster.appendChild(img);
        } else {
          poster.innerHTML = ICONS.plex;
        }
        row.appendChild(poster);

        const main = document.createElement("div");
        main.className = "plex-stream-main";

        const head = document.createElement("div");
        head.className = "plex-stream-head";

        const link = plexItemUrl(d, s.rating_key);
        const titleEl = document.createElement(link ? "a" : "span");
        titleEl.className = "plex-stream-title";
        if (link) {
          titleEl.href = link;
          titleEl.target = "_blank";
          titleEl.rel = "noopener noreferrer";
        }
        titleEl.textContent = s.subtitle ? `${s.title} · ${s.subtitle}` : (s.title || "Untitled");
        titleEl.title = titleEl.textContent;
        head.appendChild(titleEl);

        const tags = document.createElement("div");
        tags.className = "plex-stream-tags";
        if (s.paused) {
          const pTag = document.createElement("span");
          pTag.className = "state-tag paused";
          pTag.textContent = "PAUSED";
          tags.appendChild(pTag);
        }
        const decTag = document.createElement("span");
        if (s.stream_decision === "transcode") {
          decTag.className = "state-tag transcode";
          decTag.textContent = s.hw_transcode ? "TRANSCODE HW" : "TRANSCODE";
        } else if (s.stream_decision === "direct_stream") {
          decTag.className = "state-tag direct";
          decTag.textContent = "DIRECT STREAM";
        } else {
          decTag.className = "state-tag direct";
          decTag.textContent = "DIRECT PLAY";
        }
        tags.appendChild(decTag);
        head.appendChild(tags);
        main.appendChild(head);

        const metaParts = [s.user, s.device];
        if (s.location) metaParts.push(String(s.location).toUpperCase());
        if (s.resolution) metaParts.push(s.resolution);
        if (s.bandwidth_kbps > 0) metaParts.push(fmtBandwidthKbps(s.bandwidth_kbps));
        const meta = document.createElement("div");
        meta.className = "plex-stream-meta";
        meta.textContent = metaParts.filter(Boolean).join(" · ");
        main.appendChild(meta);

        const prog = document.createElement("div");
        prog.className = "mini-prog";
        const pct = Math.max(0, Math.min(100, Number(s.progress || 0)));
        const track = document.createElement("div");
        track.className = "mini-prog-track";
        const fill = document.createElement("div");
        fill.className = `mini-prog-fill ${s.paused ? "warn" : "plex"}`;
        fill.style.width = `${pct}%`;
        track.appendChild(fill);
        prog.appendChild(track);

        const timeLbl = document.createElement("span");
        timeLbl.className = "stream-device";
        timeLbl.textContent = s.duration_ms > 0
          ? `${fmtDurationMs(s.view_offset_ms)} / ${fmtDurationMs(s.duration_ms)}`
          : `${pct}%`;
        prog.appendChild(timeLbl);
        main.appendChild(prog);

        row.appendChild(main);
        list.appendChild(row);
      }
      body.appendChild(list);
    }

    const foot = document.createElement("div");
    foot.className = "integ-footer";
    const srv = d.server || {};
    const leftHtml = `
      <div class="lib-counts">
        <span>LAN <strong>${escapeHtml(fmtBandwidthKbps(sum.lan_bandwidth_kbps))}</strong></span>
        <span>WAN <strong>${escapeHtml(fmtBandwidthKbps(sum.wan_bandwidth_kbps))}</strong></span>
        <span>Movies <strong>${counts.movies || 0}</strong></span>
        <span>Shows <strong>${counts.shows || 0}</strong></span>
      </div>
    `;
    const rightTxt = res.mock ? `Demo · v${srv.version || "?"}` : `v${srv.version || "?"} · ${res.latency_ms || 0}ms`;
    foot.innerHTML = `${leftHtml}<span>${escapeHtml(rightTxt)}</span>`;
    body.appendChild(foot);
  }

  function renderPlexLibrariesWidget(w, body, metaSlot) {
    const entry = state.integrations.get(w.id);
    if (!entry) {
      body.innerHTML = `<div class="integ-empty">Connecting to Plex...</div>`;
      return;
    }
    const res = entry.res;
    if (!res || !res.ok) {
      metaSlot.innerHTML = `<span class="widget-meta-pill err">Offline</span>`;
      renderIntegrationError(w, body, res);
      return;
    }

    const d = res.data || {};
    const libs = d.libraries || [];
    const srv = d.server || {};
    const targetId = plexTargetId(w);
    const scanningAll = state.plexScanning.has(`${targetId}:all`);

    metaSlot.innerHTML = "";
    const countPill = document.createElement("span");
    countPill.className = "widget-meta-pill";
    countPill.textContent = `${libs.length} libraries`;
    metaSlot.appendChild(countPill);

    const scanAllBtn = document.createElement("button");
    scanAllBtn.type = "button";
    scanAllBtn.className = "sw-btn plex-scan-btn";
    scanAllBtn.disabled = scanningAll;
    scanAllBtn.innerHTML = `${ICONS.restart}<span>${scanningAll ? "Scanning..." : "Scan All"}</span>`;
    scanAllBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      scanPlexSection(w, "all", "all libraries");
    });
    metaSlot.appendChild(scanAllBtn);

    if (libs.length === 0) {
      const empty = document.createElement("div");
      empty.className = "integ-empty";
      empty.textContent = "No Plex libraries found.";
      body.appendChild(empty);
    } else {
      const list = document.createElement("div");
      list.className = "plex-lib-list";

      for (const lib of libs) {
        const row = document.createElement("div");
        row.className = "plex-lib-row";

        const left = document.createElement("div");
        left.className = "plex-lib-left";

        const ic = document.createElement("div");
        ic.className = "plex-lib-icon";
        ic.innerHTML = PLEX_LIB_ICONS[lib.type] || PLEX_LIB_ICONS.default;
        left.appendChild(ic);

        const info = document.createElement("div");
        info.className = "plex-lib-info";
        const name = document.createElement("div");
        name.className = "plex-lib-title";
        name.textContent = lib.title || "Library";
        info.appendChild(name);

        const parts = [];
        if (lib.type === "movie") parts.push(`${Number(lib.count || 0).toLocaleString()} movies`);
        else if (lib.type === "show") parts.push(`${Number(lib.count || 0).toLocaleString()} shows`);
        else if (lib.type === "artist") parts.push(`${Number(lib.count || 0).toLocaleString()} artists`);
        else parts.push(`${Number(lib.count || 0).toLocaleString()} items`);
        if (lib.child_count > 0 && lib.child_label) {
          parts.push(`${Number(lib.child_count).toLocaleString()} ${lib.child_label}`);
        }
        if (lib.scanned_at > 0) {
          parts.push(`scanned ${fmtTimeAgo(lib.scanned_at)}`);
        }
        const sub = document.createElement("div");
        sub.className = "plex-lib-sub";
        sub.textContent = parts.join(" · ");
        info.appendChild(sub);

        left.appendChild(info);
        row.appendChild(left);

        const busy = scanningAll || state.plexScanning.has(`${targetId}:${lib.key}`);
        if (lib.refreshing || busy) {
          const tag = document.createElement("span");
          tag.className = "state-tag plex";
          tag.textContent = "SCANNING...";
          row.appendChild(tag);
        } else {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "sw-btn plex-scan-btn";
          btn.innerHTML = `${ICONS.restart}<span>Scan</span>`;
          btn.addEventListener("click", () => scanPlexSection(w, lib.key, lib.title || `library ${lib.key}`));
          row.appendChild(btn);
        }

        list.appendChild(row);
      }
      body.appendChild(list);
    }

    const foot = document.createElement("div");
    foot.className = "integ-footer";
    const srvMeta = [srv.name || "Plex", srv.platform].filter(Boolean).join(" · ");
    const webBase = plexWebBase(d);
    foot.innerHTML = `<span>${escapeHtml(srvMeta)}</span>`;
    if (webBase) {
      const a = document.createElement("a");
      a.className = "sw-btn sw-open";
      a.href = webBase;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.innerHTML = `${ICONS.external}<span>Open Plex</span>`;
      foot.appendChild(a);
    }
    body.appendChild(foot);
  }

  function renderPlexRecentWidget(w, body, metaSlot) {
    const entry = state.integrations.get(w.id);
    if (!entry) {
      body.innerHTML = `<div class="integ-empty">Connecting to Plex...</div>`;
      return;
    }
    const res = entry.res;
    if (!res || !res.ok) {
      metaSlot.innerHTML = `<span class="widget-meta-pill err">Offline</span>`;
      renderIntegrationError(w, body, res);
      return;
    }

    const d = res.data || {};
    const recent = d.recently_added || [];
    metaSlot.innerHTML = `<span class="widget-meta-pill">${recent.length} items</span>`;

    if (recent.length === 0) {
      const empty = document.createElement("div");
      empty.className = "integ-empty";
      empty.textContent = "No recently added Plex media.";
      body.appendChild(empty);
      return;
    }

    const grid = document.createElement("div");
    grid.className = "plex-recent-grid";

    for (const item of recent) {
      const link = plexItemUrl(d, item.rating_key);
      const tile = document.createElement(link ? "a" : "div");
      tile.className = "plex-recent-tile";
      if (link) {
        tile.href = link;
        tile.target = "_blank";
        tile.rel = "noopener noreferrer";
      }

      const poster = document.createElement("div");
      poster.className = "plex-recent-poster";
      if (item.thumb_path) {
        const img = document.createElement("img");
        img.src = plexThumbUrl(w, item.thumb_path, 220, 330);
        img.alt = item.title || "";
        img.loading = "lazy";
        poster.appendChild(img);
      } else {
        poster.innerHTML = ICONS.plex;
      }
      if (item.library) {
        const badge = document.createElement("span");
        badge.className = "plex-recent-lib";
        badge.textContent = item.library;
        poster.appendChild(badge);
      }
      tile.appendChild(poster);

      const meta = document.createElement("div");
      meta.className = "plex-recent-meta";

      const title = document.createElement("div");
      title.className = "plex-recent-title";
      title.textContent = item.title || "Untitled";
      title.title = item.title || "";
      meta.appendChild(title);

      if (item.subtitle) {
        const sub = document.createElement("div");
        sub.className = "plex-recent-sub";
        sub.textContent = item.subtitle;
        sub.title = item.subtitle;
        meta.appendChild(sub);
      }

      if (item.added_at > 0) {
        const age = document.createElement("div");
        age.className = "plex-recent-age";
        age.textContent = `Added ${fmtTimeAgo(item.added_at)}`;
        meta.appendChild(age);
      }

      tile.appendChild(meta);
      grid.appendChild(tile);
    }

    body.appendChild(grid);
  }

  // ============================================================
  // FileBrowser Quantum Widgets (Sources Overview + Shares/Search)
  // ============================================================
  function fileBrowserWebBase(d) {
    if (!d) return "";
    if (d.web_url) return d.web_url;
    if (d.web_port) {
      const scheme = d.web_scheme || "http";
      return `${scheme}://${window.location.hostname}:${d.web_port}`;
    }
    return "";
  }

  function fileBrowserSourceUrl(d, sourceName, path = "/") {
    const base = fileBrowserWebBase(d);
    if (!base) return "";
    const cleanPath = String(path || "/").replace(/^\/+/, "");
    const encPath = cleanPath.split("/").filter(Boolean).map(encodeURIComponent).join("/");
    if (sourceName) {
      return `${base}/files/${encodeURIComponent(sourceName)}${encPath ? "/" + encPath : ""}`;
    }
    return `${base}/files${encPath ? "/" + encPath : ""}`;
  }

  function fileBrowserShareUrl(d, hash) {
    const base = fileBrowserWebBase(d);
    if (!base || !hash) return "";
    return `${base}/public/share/${encodeURIComponent(hash)}`;
  }

  function fmtExpiry(unixSec) {
    if (!unixSec || unixSec <= 0) return "Permanent";
    const diff = unixSec - Math.floor(Date.now() / 1000);
    if (diff <= 0) return "Expired";
    if (diff < 3600) return `${Math.max(1, Math.floor(diff / 60))}m left`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h left`;
    return `${Math.floor(diff / 86400)}d left`;
  }

  function getFBWidgetState(widgetId) {
    let st = state.fbWidgetState.get(widgetId);
    if (!st) {
      st = { tab: "shares", query: "", searching: false, results: null, error: "" };
      state.fbWidgetState.set(widgetId, st);
    }
    return st;
  }

  async function searchFileBrowserWidget(w, query) {
    const st = getFBWidgetState(w.id);
    st.query = query.trim();
    if (!st.query) {
      st.tab = "shares";
      st.results = null;
      st.error = "";
      renderBoard();
      return;
    }
    st.tab = "search";
    st.searching = true;
    st.error = "";
    renderBoard();

    try {
      const targetId = (w && w.service_id) ? w.service_id : "auto";
      const res = await fetch(`/api/integrations/${encodeURIComponent(targetId)}/filebrowser/search?q=${encodeURIComponent(st.query)}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);
      st.results = data.items || [];
    } catch (err) {
      st.error = err.message;
      st.results = [];
    } finally {
      st.searching = false;
      renderBoard();
    }
  }

  function renderFileBrowserWidget(w, body, metaSlot) {
    const entry = state.integrations.get(w.id);
    if (!entry) {
      body.innerHTML = `<div class="integ-empty">Connecting to FileBrowser Quantum...</div>`;
      return;
    }
    const res = entry.res;
    if (!res || !res.ok) {
      metaSlot.innerHTML = `<span class="widget-meta-pill err">Offline</span>`;
      renderIntegrationError(w, body, res);
      return;
    }

    const d = res.data || {};
    const sum = d.summary || {};
    const sources = d.sources || [];
    const webBase = fileBrowserWebBase(d);

    metaSlot.innerHTML = "";
    const stPill = document.createElement("span");
    stPill.className = `widget-meta-pill ${d.healthy ? "ok" : "warn"}`;
    stPill.textContent = d.healthy ? "Online" : "Checking";
    metaSlot.appendChild(stPill);
    if (d.version) {
      const vPill = document.createElement("span");
      vPill.className = "widget-meta-pill";
      vPill.textContent = `v${d.version}`;
      metaSlot.appendChild(vPill);
    }

    // 4-tile KPI summary
    const kpi = document.createElement("div");
    kpi.className = "fb-kpi-grid";
    kpi.innerHTML = `
      <div class="fb-kpi-tile">
        <div class="fb-kpi-val">${sum.source_count || sources.length}</div>
        <div class="fb-kpi-lbl">Sources</div>
      </div>
      <div class="fb-kpi-tile">
        <div class="fb-kpi-val">${Number(sum.total_files || 0).toLocaleString()}</div>
        <div class="fb-kpi-lbl">Indexed Files</div>
      </div>
      <div class="fb-kpi-tile">
        <div class="fb-kpi-val">${sum.share_count || 0}</div>
        <div class="fb-kpi-lbl">Active Shares</div>
      </div>
      <div class="fb-kpi-tile">
        <div class="fb-kpi-val">${sum.user_count > 0 ? sum.user_count : (sum.used_bytes > 0 ? escapeHtml(fmtBytes(sum.used_bytes)) : "—")}</div>
        <div class="fb-kpi-lbl">${sum.user_count > 0 ? "Users" : "Used Space"}</div>
      </div>
    `;
    body.appendChild(kpi);

    if (sources.length === 0) {
      const empty = document.createElement("div");
      empty.className = "integ-empty";
      empty.textContent = "No FileBrowser Quantum sources reported.";
      body.appendChild(empty);
    } else {
      const list = document.createElement("div");
      list.className = "fb-list";

      for (const src of sources) {
        const row = document.createElement("div");
        row.className = "fb-source-row";

        const top = document.createElement("div");
        top.className = "fb-source-top";

        const href = fileBrowserSourceUrl(d, src.name, "/");
        const nameEl = document.createElement(href ? "a" : "span");
        nameEl.className = "fb-source-name";
        nameEl.textContent = src.name || src.path || "Source";
        if (href) {
          nameEl.href = href;
          nameEl.target = "_blank";
          nameEl.rel = "noopener noreferrer";
        }
        top.appendChild(nameEl);

        const badge = document.createElement("span");
        const isIndexing = String(src.status || "").includes("index");
        badge.className = `state-tag ${isIndexing ? "stalled" : "direct"}`;
        badge.textContent = (src.status || "ready").toUpperCase();
        top.appendChild(badge);
        row.appendChild(top);

        if (src.total_bytes > 0) {
          const pct = Math.min(100, (src.used_bytes / src.total_bytes) * 100);
          const lvl = pctLevel(pct, 80, 92);
          const track = document.createElement("div");
          track.className = "bar-track";
          const fill = document.createElement("div");
          fill.className = `bar-fill ${lvl}`;
          fill.style.width = `${pct.toFixed(1)}%`;
          track.appendChild(fill);
          row.appendChild(track);
        }

        const sub = document.createElement("div");
        sub.className = "fb-source-sub";
        const leftParts = [];
        if (src.path) leftParts.push(src.path);
        if (src.files > 0) leftParts.push(`${Number(src.files).toLocaleString()} files`);
        if (src.folders > 0) leftParts.push(`${Number(src.folders).toLocaleString()} dirs`);
        const rightText = src.total_bytes > 0
          ? `${fmtBytes(src.used_bytes)} / ${fmtBytes(src.total_bytes)}`
          : (src.used_bytes > 0 ? fmtBytes(src.used_bytes) : (src.last_indexed > 0 ? `indexed ${fmtTimeAgo(src.last_indexed)}` : ""));
        sub.innerHTML = `<span>${escapeHtml(leftParts.join(" · "))}</span><span>${escapeHtml(rightText)}</span>`;
        row.appendChild(sub);

        list.appendChild(row);
      }
      body.appendChild(list);
    }

    const foot = document.createElement("div");
    foot.className = "integ-footer";
    const leftSpan = document.createElement("span");
    leftSpan.textContent = sum.total_bytes > 0
      ? `Total: ${fmtBytes(sum.used_bytes)} / ${fmtBytes(sum.total_bytes)}`
      : (res.mock ? "Demo Integration" : `${res.latency_ms || 0}ms`);
    foot.appendChild(leftSpan);

    if (webBase) {
      const a = document.createElement("a");
      a.className = "sw-btn sw-open";
      a.href = webBase;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.innerHTML = `${ICONS.external}<span>Open Quantum</span>`;
      foot.appendChild(a);
    }
    body.appendChild(foot);
  }

  function renderFileBrowserSharesWidget(w, body, metaSlot) {
    const entry = state.integrations.get(w.id);
    if (!entry) {
      body.innerHTML = `<div class="integ-empty">Connecting to FileBrowser Quantum...</div>`;
      return;
    }
    const res = entry.res;
    if (!res || !res.ok) {
      metaSlot.innerHTML = `<span class="widget-meta-pill err">Offline</span>`;
      renderIntegrationError(w, body, res);
      return;
    }

    const d = res.data || {};
    const shares = d.shares || [];
    const recent = d.recent || [];
    const st = getFBWidgetState(w.id);

    metaSlot.innerHTML = `<span class="widget-meta-pill">${shares.length} ${shares.length === 1 ? "share" : "shares"}</span>`;

    // Controls: Shares / Files tabs + Quick Search input
    const ctrlBar = document.createElement("div");
    ctrlBar.className = "fb-controls-bar";

    const tabs = document.createElement("div");
    tabs.className = "hs-range-pills";
    for (const t of [
      { key: "shares", label: `Shares (${shares.length})` },
      { key: "recent", label: `Files (${recent.length})` },
    ]) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `hs-range-chip ${st.tab === t.key ? "active" : ""}`;
      btn.textContent = t.label;
      btn.addEventListener("click", () => {
        st.tab = t.key;
        renderBoard();
      });
      tabs.appendChild(btn);
    }
    ctrlBar.appendChild(tabs);

    const form = document.createElement("form");
    form.className = "fb-search-form";
    const inp = document.createElement("input");
    inp.type = "search";
    inp.className = "fb-search-input";
    inp.placeholder = "Search files...";
    inp.value = st.query || "";
    const goBtn = document.createElement("button");
    goBtn.type = "submit";
    goBtn.className = "sw-btn";
    goBtn.textContent = st.searching ? "…" : "Go";
    form.appendChild(inp);
    form.appendChild(goBtn);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      searchFileBrowserWidget(w, inp.value);
    });
    ctrlBar.appendChild(form);
    body.appendChild(ctrlBar);

    const list = document.createElement("div");
    list.className = "fb-list";

    if (st.tab === "shares") {
      if (shares.length === 0) {
        const empty = document.createElement("div");
        empty.className = "integ-empty";
        empty.textContent = "No active share links in FileBrowser Quantum.";
        list.appendChild(empty);
      } else {
        for (const sh of shares) {
          const row = document.createElement("div");
          row.className = "fb-item-row";

          const left = document.createElement("div");
          left.className = "fb-item-left";
          const info = document.createElement("div");
          info.className = "fb-item-info";

          const shareUrl = fileBrowserShareUrl(d, sh.hash);
          const title = document.createElement(shareUrl ? "a" : "span");
          title.className = "fb-item-title";
          title.textContent = sh.source ? `${sh.source}:${sh.path}` : (sh.path || sh.hash);
          title.title = title.textContent;
          if (shareUrl) {
            title.href = shareUrl;
            title.target = "_blank";
            title.rel = "noopener noreferrer";
          }
          info.appendChild(title);

          const meta = document.createElement("div");
          meta.className = "fb-item-meta";
          const typeTag = document.createElement("span");
          typeTag.className = `state-tag ${sh.share_type === "upload" ? "leeching" : "direct"}`;
          typeTag.textContent = sh.share_type === "upload" ? "UPLOAD" : "VIEW";
          meta.appendChild(typeTag);

          if (sh.has_password) {
            const pTag = document.createElement("span");
            pTag.className = "state-tag stalled";
            pTag.textContent = "LOCKED";
            meta.appendChild(pTag);
          }

          const metaTxt = [];
          metaTxt.push(fmtExpiry(sh.expire));
          if (sh.downloads > 0 || sh.downloads_limit > 0) {
            metaTxt.push(sh.downloads_limit > 0 ? `${sh.downloads}/${sh.downloads_limit} ↓` : `${sh.downloads} ↓`);
          }
          if (sh.username) metaTxt.push(`by ${sh.username}`);
          const txtEl = document.createElement("span");
          txtEl.textContent = metaTxt.join(" · ");
          meta.appendChild(txtEl);

          info.appendChild(meta);
          left.appendChild(info);
          row.appendChild(left);

          const actions = document.createElement("div");
          actions.className = "fb-item-actions";
          if (shareUrl) {
            const copyBtn = document.createElement("button");
            copyBtn.type = "button";
            copyBtn.className = "sw-btn";
            copyBtn.textContent = "Copy";
            copyBtn.title = "Copy share link";
            copyBtn.addEventListener("click", () => copyTextWithToast(shareUrl, "share link"));
            actions.appendChild(copyBtn);

            const openA = document.createElement("a");
            openA.className = "sw-btn sw-open";
            openA.href = shareUrl;
            openA.target = "_blank";
            openA.rel = "noopener noreferrer";
            openA.innerHTML = ICONS.external;
            openA.title = "Open share link";
            actions.appendChild(openA);
          }
          row.appendChild(actions);
          list.appendChild(row);
        }
      }
    } else {
      const items = st.tab === "search" ? (st.results || []) : recent;
      if (st.tab === "search" && st.searching) {
        list.innerHTML = `<div class="integ-empty">Searching "${escapeHtml(st.query)}"...</div>`;
      } else if (st.tab === "search" && st.error) {
        list.innerHTML = `<div class="integ-empty">${escapeHtml(st.error)}</div>`;
      } else if (items.length === 0) {
        const empty = document.createElement("div");
        empty.className = "integ-empty";
        empty.textContent = st.tab === "search" ? `No files matched "${st.query}".` : "No recent files found.";
        list.appendChild(empty);
      } else {
        for (const it of items) {
          const row = document.createElement("div");
          row.className = "fb-item-row";

          const left = document.createElement("div");
          left.className = "fb-item-left";

          const ic = document.createElement("span");
          ic.className = `dtree-ic ${it.is_dir ? "dir" : "file"}`;
          ic.innerHTML = it.is_dir ? ICONS.folder : ICONS.file;
          left.appendChild(ic);

          const info = document.createElement("div");
          info.className = "fb-item-info";

          const href = fileBrowserSourceUrl(d, it.source, it.path);
          const title = document.createElement(href ? "a" : "span");
          title.className = "fb-item-title";
          title.textContent = it.name || it.path || "File";
          title.title = it.path || it.name || "";
          if (href) {
            title.href = href;
            title.target = "_blank";
            title.rel = "noopener noreferrer";
          }
          info.appendChild(title);

          const metaParts = [];
          if (it.source) metaParts.push(it.source);
          if (it.size > 0) metaParts.push(fmtBytes(it.size));
          if (it.modified > 0) metaParts.push(fmtTimeAgo(it.modified));
          const meta = document.createElement("div");
          meta.className = "fb-item-meta";
          meta.textContent = metaParts.join(" · ");
          info.appendChild(meta);

          left.appendChild(info);
          row.appendChild(left);
          list.appendChild(row);
        }
      }
    }

    body.appendChild(list);

    const foot = document.createElement("div");
    foot.className = "integ-footer";
    foot.innerHTML = `<span>${st.tab === "search" ? `Search: "${escapeHtml(st.query)}"` : "FileBrowser Quantum"}</span><span>${res.mock ? "Demo Integration" : `${res.latency_ms || 0}ms`}</span>`;
    body.appendChild(foot);
  }

  function renderRedisWidget(w, body, metaSlot) {
    const entry = state.integrations.get(w.id);
    if (!entry) {
      body.innerHTML = `<div class="integ-empty">Connecting to Redis...</div>`;
      return;
    }
    const res = entry.res;
    if (!res || !res.ok) {
      metaSlot.innerHTML = `<span class="widget-meta-pill err">Offline</span>`;
      renderIntegrationError(w, body, res);
      return;
    }

    const d = res.data || {};
    metaSlot.innerHTML = `<span class="widget-meta-pill ok">v${escapeHtml(d.version || "?")}</span>`;
    body.innerHTML = `
      <div class="stats-4-grid">
        <div class="stat-tile accent-red">
          <div class="stat-tile-val">${escapeHtml(d.used_memory_human || "0B")}</div>
          <div class="stat-tile-lbl">Memory Used</div>
        </div>
        <div class="stat-tile">
          <div class="stat-tile-val">${Number(d.total_keys || 0).toLocaleString()}</div>
          <div class="stat-tile-lbl">Total Keys</div>
        </div>
        <div class="stat-tile accent-green">
          <div class="stat-tile-val">${d.hit_rate_percent || 0}%</div>
          <div class="stat-tile-lbl">Cache Hit Rate</div>
        </div>
        <div class="stat-tile">
          <div class="stat-tile-val">${d.connected_clients || 0} <span style="font-size:12px;color:var(--muted)">(${d.ops_per_sec || 0} ops/s)</span></div>
          <div class="stat-tile-lbl">Clients / Throughput</div>
        </div>
      </div>
      <div class="integ-footer">
        <span>Redis Uptime: ${escapeHtml(fmtUptime(d.uptime_seconds))}</span>
        <span>${res.mock ? "Demo Integration" : `${res.latency_ms || 0}ms`}</span>
      </div>
    `;
  }

  function renderPiholeWidget(w, body, metaSlot) {
    const entry = state.integrations.get(w.id);
    if (!entry) {
      body.innerHTML = `<div class="integ-empty">Connecting to Pi-hole...</div>`;
      return;
    }
    const res = entry.res;
    if (!res || !res.ok) {
      metaSlot.innerHTML = `<span class="widget-meta-pill err">Offline</span>`;
      renderIntegrationError(w, body, res);
      return;
    }

    const d = res.data || {};
    metaSlot.innerHTML = `<span class="widget-meta-pill ok">${Number(d.percent_blocked || 0).toFixed(1)}% blocked</span>`;
    body.innerHTML = `
      <div class="stats-4-grid">
        <div class="stat-tile accent-red">
          <div class="stat-tile-val">${Number(d.blocked_today || 0).toLocaleString()}</div>
          <div class="stat-tile-lbl">Blocked Today</div>
        </div>
        <div class="stat-tile accent-red">
          <div class="stat-tile-val">${Number(d.percent_blocked || 0).toFixed(1)}%</div>
          <div class="stat-tile-lbl">Percent Blocked</div>
        </div>
        <div class="stat-tile">
          <div class="stat-tile-val">${Number(d.queries_today || 0).toLocaleString()}</div>
          <div class="stat-tile-lbl">Queries Today</div>
        </div>
        <div class="stat-tile">
          <div class="stat-tile-val">${Number(d.domains_on_blocklist || 0).toLocaleString()}</div>
          <div class="stat-tile-lbl">Domains on Blocklist</div>
        </div>
      </div>
    `;
  }

  async function copyTextWithToast(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      toast(`Copied ${label}: ${text}`, "ok");
    } catch (_) {
      toast("Could not copy to clipboard", "err");
    }
  }

  function renderTailscaleWidget(w, body, metaSlot) {
    const entry = state.integrations.get(w.id);
    if (!entry) {
      body.innerHTML = `<div class="integ-empty">Connecting to Tailscale...</div>`;
      return;
    }
    const res = entry.res;
    if (!res || !res.ok) {
      metaSlot.innerHTML = `<span class="widget-meta-pill err">Offline</span>`;
      renderIntegrationError(w, body, res);
      return;
    }

    const d = res.data || {};
    const self = d.self || {};
    const peers = d.peers || [];
    const sum = d.summary || {};
    const health = d.health || [];
    const backendState = d.backend_state || "Unknown";
    const isRunning = backendState.toLowerCase() === "running";

    metaSlot.innerHTML = "";
    const statePill = document.createElement("span");
    statePill.className = `widget-meta-pill ${isRunning ? "ok" : "warn"}`;
    statePill.textContent = isRunning ? "Connected" : backendState;
    metaSlot.appendChild(statePill);

    const peerPill = document.createElement("span");
    peerPill.className = "widget-meta-pill";
    peerPill.textContent = `${sum.online_peers || 0}/${sum.total_peers || peers.length} online`;
    metaSlot.appendChild(peerPill);

    // Self Node Banner (when running locally via tailscaled socket/CLI)
    if (self.name || self.hostname || self.ip) {
      const banner = document.createElement("div");
      banner.className = "ts-self-banner";

      const left = document.createElement("div");
      left.className = "ts-self-left";

      const hostRow = document.createElement("div");
      hostRow.className = "ts-self-host";
      const dot = document.createElement("span");
      dot.className = `ts-peer-dot ${self.online ? "active" : ""}`;
      hostRow.appendChild(dot);
      hostRow.appendChild(document.createTextNode(self.name || self.hostname || "This Host"));

      if (self.exit_node_option) {
        const tag = document.createElement("span");
        tag.className = "state-tag direct";
        tag.textContent = "EXIT NODE";
        hostRow.appendChild(tag);
      }
      if (self.subnet_router) {
        const tag = document.createElement("span");
        tag.className = "state-tag leeching";
        tag.textContent = "SUBNET";
        hostRow.appendChild(tag);
      }
      if (d.exit_node_active) {
        const tag = document.createElement("span");
        tag.className = "state-tag plex";
        tag.textContent = `VIA ${d.exit_node_active}`;
        hostRow.appendChild(tag);
      }
      left.appendChild(hostRow);

      if (self.dns_name) {
        const dns = document.createElement("div");
        dns.className = "ts-self-dns";
        dns.textContent = self.dns_name;
        dns.title = self.dns_name;
        left.appendChild(dns);
      }
      banner.appendChild(left);

      const right = document.createElement("div");
      right.className = "ts-self-right";
      if (self.ip) {
        const ipBtn = document.createElement("button");
        ipBtn.type = "button";
        ipBtn.className = "ts-ip-btn";
        ipBtn.textContent = self.ip;
        ipBtn.title = "Click to copy Tailscale IP";
        ipBtn.addEventListener("click", () => copyTextWithToast(self.ip, "Tailscale IP"));
        right.appendChild(ipBtn);
      }
      if (self.relay) {
        const derp = document.createElement("span");
        derp.className = "ts-os-pill";
        derp.textContent = `DERP ${self.relay}`;
        right.appendChild(derp);
      }
      banner.appendChild(right);
      body.appendChild(banner);
    }

    if (health.length > 0) {
      const warn = document.createElement("div");
      warn.className = "ts-health-warn";
      warn.textContent = health[0];
      body.appendChild(warn);
    }

    // Peers list
    if (peers.length === 0) {
      const empty = document.createElement("div");
      empty.className = "integ-empty";
      empty.textContent = "No Tailscale peers found on this tailnet.";
      body.appendChild(empty);
    } else {
      const list = document.createElement("div");
      list.className = "ts-peer-list";

      for (const p of peers) {
        const row = document.createElement("div");
        row.className = `ts-peer-row ${p.online ? "" : "offline"}`;

        const left = document.createElement("div");
        left.className = "ts-peer-left";

        const dot = document.createElement("span");
        dot.className = `ts-peer-dot ${p.active ? "active" : (p.online ? "online" : "")}`;
        dot.title = p.active ? "Active traffic" : (p.online ? "Online" : "Offline");
        left.appendChild(dot);

        const info = document.createElement("div");
        info.className = "ts-peer-info";

        const displayName = p.name || (p.dns_name ? p.dns_name.split(".")[0] : "") || p.hostname || "Peer";
        const nameLine = document.createElement("div");
        nameLine.className = "ts-peer-name-line";
        const nameEl = document.createElement("span");
        nameEl.className = "ts-peer-name";
        nameEl.textContent = displayName;
        const hostDiffers = p.hostname && p.hostname.toLowerCase() !== displayName.toLowerCase();
        nameEl.title = hostDiffers
          ? `${p.dns_name || displayName} (Host: ${p.hostname})`
          : (p.dns_name || p.hostname || "");
        nameLine.appendChild(nameEl);

        if (p.os) {
          const osEl = document.createElement("span");
          osEl.className = "ts-os-pill";
          osEl.textContent = p.os;
          nameLine.appendChild(osEl);
        }
        if (p.exit_node) {
          const ex = document.createElement("span");
          ex.className = "state-tag plex";
          ex.textContent = "EXIT";
          nameLine.appendChild(ex);
        }
        info.appendChild(nameLine);

        const sub = document.createElement("div");
        sub.className = "ts-peer-sub";
        if (p.ip) {
          const ipBtn = document.createElement("button");
          ipBtn.type = "button";
          ipBtn.className = "ts-peer-ip";
          ipBtn.textContent = p.ip;
          ipBtn.title = "Copy IP";
          ipBtn.addEventListener("click", () => copyTextWithToast(p.ip, displayName || "peer IP"));
          sub.appendChild(ipBtn);
        }
        if (p.rx_bytes > 0 || p.tx_bytes > 0) {
          const traffic = document.createElement("span");
          traffic.textContent = `↓ ${fmtBytes(p.rx_bytes)} · ↑ ${fmtBytes(p.tx_bytes)}`;
          sub.appendChild(traffic);
        }
        info.appendChild(sub);

        left.appendChild(info);
        row.appendChild(left);

        const right = document.createElement("div");
        right.className = "ts-peer-right";
        if (p.online) {
          const conn = document.createElement("span");
          if (p.direct) {
            conn.className = "state-tag direct";
            conn.textContent = "DIRECT";
          } else if (p.relay) {
            conn.className = "state-tag stalled";
            conn.textContent = `RELAY ${p.relay}`;
          } else {
            conn.className = "state-tag direct";
            conn.textContent = "ONLINE";
          }
          right.appendChild(conn);
        } else {
          const off = document.createElement("span");
          off.className = "state-tag paused";
          off.textContent = p.last_seen > 0 ? fmtTimeAgo(p.last_seen) : "OFFLINE";
          right.appendChild(off);
        }
        row.appendChild(right);
        list.appendChild(row);
      }
      body.appendChild(list);
    }

    const foot = document.createElement("div");
    foot.className = "integ-footer";
    const leftParts = [];
    if (d.tailnet) leftParts.push(d.tailnet);
    if (d.magic_dns_enabled) leftParts.push("MagicDNS");
    if (sum.total_rx_bytes > 0 || sum.total_tx_bytes > 0) {
      leftParts.push(`↓ ${fmtBytes(sum.total_rx_bytes)} · ↑ ${fmtBytes(sum.total_tx_bytes)}`);
    }
    const srcLbl = res.mock
      ? `Demo · v${d.version || "?"}`
      : `${d.source === "cloud_api" ? "Cloud API" : "Local"}${d.version ? ` · v${d.version}` : ""}`;
    foot.innerHTML = `<span>${escapeHtml(leftParts.join(" · ") || "Tailscale")}</span><span>${escapeHtml(srcLbl)}</span>`;
    body.appendChild(foot);
  }

  function renderNotesWidget(w, body) {
    const div = document.createElement("div");
    div.className = "notes-text";
    div.textContent = w.text || "Click the pencil icon in the top bar to edit this note or drag & resize widgets.";
    body.appendChild(div);
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // ============================================================
  // Service Start / Stop / Restart
  // ============================================================
  async function runServiceAction(svc, action) {
    if (state.busy.has(svc.id)) return;
    state.busy.add(svc.id);
    renderBoard();

    try {
      const res = await fetch(`/api/services/${encodeURIComponent(svc.id)}/${action}`, { method: "POST" });
      const data = await res.json();
      if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);
      toast(`${svc.name}: ${action}ed`, "ok");
      await fetchOverview();
      pollVisibleIntegrations(true);
    } catch (err) {
      toast(`${svc.name} ${action} failed: ${err.message}`, "err");
    } finally {
      state.busy.delete(svc.id);
      renderBoard();
    }
  }

  // ============================================================
  // Widget Gallery & Widget Settings Modals
  // ============================================================
  function closeAllModals() {
    state.modal.open = false;
    state.modal.kind = null;
    state.modal.editId = null;
    state.modal.editWidgetId = null;
    $("modalBackdrop").classList.add("hidden");
    $("serviceModal").classList.add("hidden");
    $("addWidgetModal").classList.add("hidden");
    $("editWidgetModal").classList.add("hidden");
    syncBodyScroll();
  }

  function openAddWidgetModal() {
    closeAllModals();
    state.modal.open = true;
    state.modal.kind = "addWidget";

    const gallery = $("widgetGallery");
    gallery.innerHTML = "";
    for (const item of WIDGET_CATALOG) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "gallery-card";
      btn.innerHTML = `
        <div class="gallery-ic">${ICONS[item.icon] || ICONS.activity}</div>
        <div>
          <div class="gallery-title">${escapeHtml(item.title)}</div>
          <div class="gallery-desc">${escapeHtml(item.desc)}</div>
        </div>
      `;
      btn.addEventListener("click", () => {
        const newW = {
          id: `w-${item.type}-${Date.now().toString(36)}`,
          type: item.type,
          title: item.title,
          tab: state.activeBoard,
          cols: item.defaultCols,
          rows: item.defaultRows || 2,
        };
        if (item.integrationKind) newW.service_id = "auto";
        if (item.supportsText) newW.text = "Homelab notes & reminders...";
        state.widgets.push(newW);
        closeAllModals();
        renderBoard();
        persistDashboardLayout(`Added "${item.title}" widget`);
        if (isIntegrationWidget(newW.type)) pollVisibleIntegrations(true);
        if (newW.type === "disk_tree") loadDiskTree(newW, newW.path || "", false);
        if (newW.type === "hotspot") pollVisibleHotspots();
      });
      gallery.appendChild(btn);
    }

    $("modalBackdrop").classList.remove("hidden");
    $("addWidgetModal").classList.remove("hidden");
    syncBodyScroll();
  }

  function openEditWidgetModal(widgetId) {
    const w = state.widgets.find((x) => x.id === widgetId);
    if (!w) return;
    closeAllModals();
    state.modal.open = true;
    state.modal.kind = "editWidget";
    state.modal.editWidgetId = widgetId;

    const meta = catalogEntry(w.type);
    $("editWidgetModalTitle").textContent = `Edit ${meta.title}`;
    $("widTitle").value = w.title || meta.title;
    $("widTab").value = w.tab || "home";
    $("widCols").value = String(w.cols || meta.defaultCols || 6);
    $("widRows").value = String(widgetRows(w));

    // Linked service dropdown for integration widgets
    const isInteg = isIntegrationWidget(w.type);
    $("widServiceField").classList.toggle("hidden", !isInteg);
    if (isInteg) {
      const sel = $("widServiceId");
      sel.innerHTML = `<option value="auto">Auto-detect matching service</option>`;
      for (const s of state.services) {
        const opt = document.createElement("option");
        opt.value = s.id;
        opt.textContent = `${s.name} (${s.id})`;
        sel.appendChild(opt);
      }
      sel.value = w.service_id || "auto";
    }

    $("widCategoryField").classList.toggle("hidden", !meta.supportsCategory);
    $("widCategory").value = w.category || "";

    $("widPathField").classList.toggle("hidden", !meta.supportsPath);
    $("widPath").value = w.path || "";

    $("widIfaceField").classList.toggle("hidden", !meta.supportsInterface);
    $("widIface").value = w.interface || "";

    $("widTextField").classList.toggle("hidden", !meta.supportsText);
    $("widText").value = w.text || "";

    $("modalBackdrop").classList.remove("hidden");
    $("editWidgetModal").classList.remove("hidden");
    syncBodyScroll();
  }

  // ============================================================
  // Log Drawer
  // ============================================================
  function levelClass(line) {
    const up = line.toUpperCase();
    if (up.includes("ERROR") || up.includes("FATAL") || up.includes("PANIC") || up.includes("OOM") || up.includes("FAILED")) return "lvl-err";
    if (up.includes("WARN")) return "lvl-warn";
    return "";
  }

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
    if (state.log.es) { state.log.es.close(); state.log.es = null; }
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
    if (term.firstElementChild && term.firstElementChild.classList.contains("log-empty")) term.innerHTML = "";
    term.appendChild(buildLogLineEl(line));
    while (term.childElementCount > MAX_DOM_LOG_LINES) term.removeChild(term.firstElementChild);
    if ($("chkAutoScroll").checked) scrollLogsToBottom();
    else updateJumpButton();
  }

  function renderAllLogLines() {
    const term = $("logTerminal");
    const filter = state.log.filter.trim().toLowerCase();
    const filtered = filter ? state.log.lines.filter((l) => l.toLowerCase().includes(filter)) : state.log.lines;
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
  // Config Drawer & Service CRUD Modal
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
      if (cat && !seen.has(cat.toLowerCase())) { seen.add(cat.toLowerCase()); all.push(cat); }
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
    if (!state.cfg.persisted) msgs.push("Demo mode: edits apply live in memory until PiDash runs with a config.json file.");
    if (state.cfg.restartRequired) msgs.push("Listen address changed — restart PiDash for the new port/address to take effect.");
    if (msgs.length > 0) { el.textContent = msgs.join(" "); el.classList.remove("hidden"); }
    else el.classList.add("hidden");
  }

  function renderConfigDrawer() {
    const cfg = state.cfg.data;
    if (!cfg) return;
    $("cfgPathSub").textContent = state.cfg.path || "In-memory config (Demo mode)";
    renderConfigNotice();

    $("cfgTitle").value = cfg.title || "";
    $("cfgListen").value = cfg.listen || "0.0.0.0:9090";
    $("cfgDisks").value = (cfg.disks || ["/"]).join(", ");
    $("cfgLogLines").value = String(cfg.log_buffer_lines || 500);
    $("cfgUseSudo").checked = Boolean(cfg.use_sudo);
    $("generalFormError").classList.add("hidden");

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
      editBtn.textContent = "Edit";
      editBtn.addEventListener("click", () => openServiceModal(svc.id));
      actions.appendChild(editBtn);

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "mini-icon-btn danger";
      delBtn.textContent = "×";
      delBtn.disabled = services.length <= 1;
      delBtn.addEventListener("click", () => deleteServiceById(svc.id, svc.name || svc.id));
      actions.appendChild(delBtn);

      row.appendChild(actions);
      listEl.appendChild(row);
    });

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
    if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);
    state.cfg.data = data.config;
    state.cfg.persisted = Boolean(data.persisted);
    state.cfg.restartRequired = Boolean(data.restart_required);
    updateCategoryPresets();
    if (state.cfg.open) renderConfigDrawer();
    await fetchOverview();
    pollVisibleIntegrations(true);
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
      const disks = $("cfgDisks").value.split(/[,\n]+/).map((d) => d.trim()).filter(Boolean);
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

  // Service Editor Modal
  function slugifyId(name) {
    return (name || "").toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^[^a-z0-9]+/, "").replace(/-+$/, "").slice(0, 64);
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
    previewWrap.appendChild(buildServiceIconEl({ id: idVal, name: nameVal, category: catVal, unit: unitVal, icon: iconVal }));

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
        $("svcIconCustom").value = canvas.toDataURL("image/png");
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
    closeAllModals();

    const isEdit = Boolean(editId);
    const svc = isEdit ? (state.cfg.data.services || []).find((s) => s.id === editId) : null;
    if (isEdit && !svc) {
      toast(`Service "${editId}" not found`, "err");
      return;
    }

    state.modal.open = true;
    state.modal.kind = "service";
    state.modal.editId = editId;
    state.modal.idTouched = isEdit;

    $("svcModalTitle").textContent = isEdit ? `Edit Service — ${svc.name || svc.id}` : "Add Service";
    $("btnSaveSvc").textContent = isEdit ? "Save Changes" : "Add Service";

    const delBtn = $("btnDeleteSvc");
    delBtn.classList.toggle("hidden", !isEdit);
    const isOnly = (state.cfg.data.services || []).length <= 1;
    delBtn.disabled = isEdit && isOnly;

    $("svcName").value = svc ? (svc.name || "") : "";
    $("svcId").value = svc ? (svc.id || "") : "";
    $("svcCategory").value = svc ? (svc.category || "") : "";
    $("svcDesc").value = svc ? (svc.description || "") : "";
    $("svcIconCustom").value = svc ? (svc.icon || "") : "";
    $("svcType").value = svc ? (svc.type || "systemd") : "systemd";

    $("svcUnit").value = svc ? (svc.unit || "") : "";
    $("svcCommand").value = svc ? (svc.command || "") : "";
    $("svcWorkDir").value = svc ? (svc.workdir || "") : "";
    $("svcArgs").value = svc && Array.isArray(svc.args) ? svc.args.join("\n") : "";
    $("svcEnv").value = svc && svc.env ? Object.entries(svc.env).map(([k, v]) => `${k}=${v}`).join("\n") : "";
    $("svcAutoStart").checked = Boolean(svc && svc.auto_start);

    $("svcStartCmd").value = svc ? (svc.start_cmd || "") : "";
    $("svcStopCmd").value = svc ? (svc.stop_cmd || "") : "";
    $("svcRestartCmd").value = svc ? (svc.restart_cmd || "") : "";
    $("svcStatusCmd").value = svc ? (svc.status_cmd || "") : "";
    $("svcLogFile").value = svc ? (svc.log_file || "") : "";

    $("svcPort").value = svc && svc.port ? String(svc.port) : "";
    $("svcUrlScheme").value = svc && svc.url_scheme ? svc.url_scheme : "http";
    $("svcUrlPath").value = svc && svc.url_path ? svc.url_path : "/";
    $("svcUrl").value = svc ? (svc.url || "") : "";

    const integ = (svc && svc.integration) || {};
    $("svcIntKind").value = integ.kind || "";
    $("svcIntUrl").value = integ.url || "";
    $("svcIntUser").value = integ.username || "";
    $("svcIntPass").value = integ.password || "";
    $("svcIntApiKey").value = integ.api_key || "";

    syncServiceTypeFields();
    $("modalBackdrop").classList.remove("hidden");
    $("serviceModal").classList.remove("hidden");
    syncBodyScroll();
    setTimeout(() => $("svcName").focus(), 20);
  }

  function collectServiceFormData() {
    const type = $("svcType").value;
    const payload = { id: $("svcId").value.trim(), name: $("svcName").value.trim(), type };
    const desc = $("svcDesc").value.trim(); if (desc) payload.description = desc;
    const cat = $("svcCategory").value.trim(); if (cat) payload.category = cat;
    const icon = $("svcIconCustom").value.trim(); if (icon) payload.icon = icon;

    const portRaw = $("svcPort").value.trim();
    if (portRaw !== "") {
      const portNum = parseInt(portRaw, 10);
      if (Number.isNaN(portNum) || portNum < 0 || portNum > 65535) throw new Error("Port must be between 0 and 65535");
      if (portNum > 0) payload.port = portNum;
    }

    const scheme = $("svcUrlScheme").value.trim(); if (scheme && scheme !== "http") payload.url_scheme = scheme;
    const urlPath = $("svcUrlPath").value.trim(); if (urlPath && urlPath !== "/") payload.url_path = urlPath;
    const fullUrl = $("svcUrl").value.trim(); if (fullUrl) payload.url = fullUrl;

    if (type === "systemd") {
      payload.unit = $("svcUnit").value.trim();
      if (!payload.unit) throw new Error("Systemd unit name is required");
    } else if (type === "command") {
      payload.command = $("svcCommand").value.trim();
      if (!payload.command) throw new Error("Command binary or script path is required");
      const args = $("svcArgs").value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (args.length > 0) payload.args = args;
      const workdir = $("svcWorkDir").value.trim(); if (workdir) payload.workdir = workdir;
      const envLines = $("svcEnv").value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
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
      if (!payload.start_cmd || !payload.stop_cmd) throw new Error("Start Command and Stop Command are required");
      const r = $("svcRestartCmd").value.trim(); if (r) payload.restart_cmd = r;
      const st = $("svcStatusCmd").value.trim(); if (st) payload.status_cmd = st;
      const lf = $("svcLogFile").value.trim(); if (lf) payload.log_file = lf;
    }

    const intObj = {};
    const ik = $("svcIntKind").value.trim(); if (ik) intObj.kind = ik;
    const iu = $("svcIntUrl").value.trim(); if (iu) intObj.url = iu;
    const iusr = $("svcIntUser").value.trim(); if (iusr) intObj.username = iusr;
    const ipw = $("svcIntPass").value; if (ipw) intObj.password = ipw;
    const iak = $("svcIntApiKey").value.trim(); if (iak) intObj.api_key = iak;
    if (Object.keys(intObj).length > 0) payload.integration = intObj;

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
    const url = isEdit ? `/api/services/${encodeURIComponent(state.modal.editId)}` : "/api/services";
    const btn = $("btnSaveSvc");
    btn.disabled = true;
    try {
      const res = await fetch(url, {
        method: isEdit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);
      state.cfg.data = data.config;
      updateCategoryPresets();
      closeAllModals();
      if (state.cfg.open) renderConfigDrawer();
      await fetchOverview();
      pollVisibleIntegrations(true);
      toast(isEdit ? `Updated ${payload.name || payload.id}` : `Added ${payload.name || payload.id}`, "ok");
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    } finally {
      btn.disabled = false;
    }
  }

  // ============================================================
  // Timers & Initialization
  // ============================================================
  function startTimers() {
    if (state.liveTimer) clearInterval(state.liveTimer);
    state.liveTimer = setInterval(() => {
      if (document.hidden) return;
      fetchSystem();
      pollVisibleHotspots();
      pollVisibleIntegrations(false, "fast");
    }, LIVE_POLL_MS);

    if (state.pollTimer) clearInterval(state.pollTimer);
    state.pollTimer = setInterval(() => {
      if (!document.hidden) fetchOverview();
    }, POLL_MS);

    if (state.integTimer) clearInterval(state.integTimer);
    state.integTimer = setInterval(() => {
      if (!document.hidden) pollVisibleIntegrations(false, "slow");
    }, INTEG_POLL_MS);

    if (state.clockTimer) clearInterval(state.clockTimer);
    state.clockTimer = setInterval(() => {
      if (document.hidden) return;
      const el = document.querySelector("[data-clock-time]");
      if (!el) return;
      const now = new Date();
      el.textContent = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    }, 5000);
  }

  function init() {
    applyTheme(localStorage.getItem("pidash-theme") === "light" ? "light" : "dark");

    // Board tabs
    for (const btn of document.querySelectorAll(".board-tab")) {
      btn.classList.toggle("active", btn.dataset.board === state.activeBoard);
      btn.addEventListener("click", () => switchBoard(btn.dataset.board));
    }

    // Topbar & Footer buttons
    $("btnRefresh").addEventListener("click", () => {
      fetchOverview(true);
      pollVisibleHotspots(true);
      pollVisibleIntegrations(true, "all");
    });
    $("btnTheme").addEventListener("click", () => {
      const cur = document.documentElement.getAttribute("data-theme");
      applyTheme(cur === "dark" ? "light" : "dark");
    });

    const openSysLogs = () => openLogs("system", "System Journal", "journalctl host logs");
    $("btnSystemLogs").addEventListener("click", openSysLogs);
    $("btnFooterLogs").addEventListener("click", openSysLogs);

    $("btnEditBoard").addEventListener("click", () => setEditMode(!state.editMode));
    $("btnDoneEditBoard").addEventListener("click", () => setEditMode(false));
    $("btnFooterEditBoard").addEventListener("click", () => setEditMode(true));
    $("btnOpenAddWidget").addEventListener("click", openAddWidgetModal);
    $("btnResetLayout").addEventListener("click", () => {
      if (!window.confirm("Reset all board tabs to the default Homarr widget layout?")) return;
      state.widgets = defaultWidgets();
      state.diskTrees.clear();
      renderBoard();
      persistDashboardLayout("Board layout reset to defaults");
      pollVisibleIntegrations(true);
      loadVisibleDiskTrees();
    });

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
      try { await fetchConfig(); renderConfigDrawer(); toast("Reloaded config.json", "ok"); }
      catch (err) { toast(`Reload failed: ${err.message}`, "err"); }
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

    // Modals
    buildIconPickerGrid();
    $("modalBackdrop").addEventListener("click", closeAllModals);
    $("btnCloseSvcModal").addEventListener("click", closeAllModals);
    $("btnCancelSvc").addEventListener("click", closeAllModals);
    $("btnCloseAddWidget").addEventListener("click", closeAllModals);
    $("btnCloseEditWidget").addEventListener("click", closeAllModals);
    $("btnCancelEditWidget").addEventListener("click", closeAllModals);

    $("svcForm").addEventListener("submit", submitServiceForm);
    $("svcType").addEventListener("change", syncServiceTypeFields);
    $("svcName").addEventListener("input", () => {
      if (!state.modal.editId && !state.modal.idTouched) $("svcId").value = slugifyId($("svcName").value);
      syncServiceModalPreview();
    });
    $("svcId").addEventListener("input", () => { state.modal.idTouched = true; syncServiceModalPreview(); });
    for (const id of ["svcCategory", "svcIconCustom", "svcUnit", "svcPort"]) {
      $(id).addEventListener("input", syncServiceModalPreview);
    }
    $("btnIconAuto").addEventListener("click", () => { $("svcIconCustom").value = ""; syncServiceModalPreview(); });
    $("svcIconFile").addEventListener("change", (e) => {
      handleIconFileUpload(e.target.files && e.target.files[0]);
      e.target.value = "";
    });
    $("btnDeleteSvc").addEventListener("click", async () => {
      if (!state.modal.editId) return;
      const ok = await deleteServiceById(state.modal.editId, $("svcName").value.trim() || state.modal.editId);
      if (ok) closeAllModals();
    });

    // Edit Widget modal submit/delete
    $("editWidgetForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const w = state.widgets.find((x) => x.id === state.modal.editWidgetId);
      if (!w) return;
      w.title = $("widTitle").value.trim();
      w.tab = $("widTab").value;
      w.cols = parseInt($("widCols").value, 10) || 6;
      w.rows = parseInt($("widRows").value, 10) || 2;
      if (isIntegrationWidget(w.type)) w.service_id = $("widServiceId").value || "auto";
      const meta = catalogEntry(w.type);
      if (meta.supportsCategory) w.category = $("widCategory").value.trim();
      if (meta.supportsPath) {
        const nextPath = $("widPath").value.trim();
        if (nextPath !== (w.path || "")) {
          w.path = nextPath;
          state.diskTrees.delete(w.id);
        }
      }
      if (meta.supportsInterface) {
        w.interface = $("widIface").value.trim();
      }
      if (meta.supportsText) w.text = $("widText").value;
      closeAllModals();
      renderBoard();
      persistDashboardLayout("Widget updated");
      if (isIntegrationWidget(w.type)) pollVisibleIntegrations(true);
      if (w.type === "disk_tree") loadDiskTree(w, w.path || "", false);
      if (w.type === "hotspot") pollVisibleHotspots();
    });

    $("btnDeleteWidget").addEventListener("click", () => {
      if (!state.modal.editWidgetId) return;
      state.widgets = state.widgets.filter((x) => x.id !== state.modal.editWidgetId);
      closeAllModals();
      renderBoard();
      persistDashboardLayout("Widget removed");
    });

    // Search
    $("serviceSearch").addEventListener("input", (e) => {
      state.search = e.target.value;
      renderBoard();
    });

    // Logs drawer
    $("btnCloseLogs").addEventListener("click", closeLogs);
    $("drawerBackdrop").addEventListener("click", () => {
      if (state.log.open) closeLogs();
      if (state.cfg.open) closeConfigDrawer();
    });
    $("chkFollow").addEventListener("change", loadLogs);
    $("selLines").addEventListener("change", loadLogs);
    $("btnLogRefresh").addEventListener("click", loadLogs);
    $("chkWrap").addEventListener("change", (e) => $("logTerminal").classList.toggle("wrap", e.target.checked));
    $("logFilter").addEventListener("input", (e) => { state.log.filter = e.target.value; renderAllLogLines(); });
    $("logTerminal").addEventListener("scroll", updateJumpButton, { passive: true });
    $("btnJumpBottom").addEventListener("click", () => { $("chkAutoScroll").checked = true; scrollLogsToBottom(); });
    $("btnLogCopy").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(state.log.lines.join("\n")); toast("Logs copied to clipboard", "ok"); }
      catch (_) { toast("Could not copy logs", "err"); }
    });

    // Keyboard shortcuts (Escape + 1/2/3 board switch)
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (state.modal.open) closeAllModals();
        else if (state.cfg.open) closeConfigDrawer();
        else if (state.log.open) closeLogs();
        else if (state.editMode) setEditMode(false);
        return;
      }
      const tag = (e.target && e.target.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.ctrlKey || e.metaKey || e.altKey) return;
      if (state.modal.open || state.cfg.open || state.log.open) return;
      if (e.key === "1") switchBoard("home");
      else if (e.key === "2") switchBoard("media");
      else if (e.key === "3") switchBoard("systems");
    });

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) {
        fetchSystem(true);
        fetchOverview();
        pollVisibleHotspots(true);
        pollVisibleIntegrations(true, "all");
      }
    });

    fetchOverview().then(() => {
      pollVisibleHotspots(true);
      pollVisibleIntegrations(true, "all");
      loadVisibleDiskTrees();
    });
    startTimers();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
