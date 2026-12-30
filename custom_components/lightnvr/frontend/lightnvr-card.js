/* LightNVR card for Home Assistant: live view plus a timeline you can drag. */
const MIN = 60, HOUR = 3600, DAY = 86400;
const ZOOMS = [1, 6, 24];
const SPEEDS = [1, 2, 4, 8, 16];
const CODECS = ["avc1.640029", "avc1.64002A", "avc1.640033", "hvc1.1.6.L153.B0", "mp4a.40.2", "mp4a.40.5", "flac", "opus"];
const ICONS = {
  prev: "M6 5V19M19 6L10 12L19 18Z",
  next: "M18 5V19M5 6L14 12L5 18Z",
  play: "M8 5V19L19 12Z",
  pause: "M7 5H10.5V19H7Z M13.5 5H17V19H13.5Z",
  full: "M4 9V4H9M15 4H20V9M20 15V20H15M9 20H4V15",
  snap: "M4 8H8L9.5 5.5H14.5L16 8H20V19H4Z M12 10.2A3 3 0 1 0 12 16.2A3 3 0 1 0 12 10.2Z",
  muted: "M4 9.5H8L12.5 5.5V18.5L8 14.5H4ZM16 9.5L21 14.5M21 9.5L16 14.5",
  sound: "M4 9.5H8L12.5 5.5V18.5L8 14.5H4ZM16 9A4.5 4.5 0 0 1 16 15M18.5 6.5A8 8 0 0 1 18.5 17.5",
};
const icon = (name, size = 22, fill = false) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" ${fill ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'}><path d="${ICONS[name]}"/></svg>`;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const nowSec = () => Date.now() / 1000;
const dayStart = (t, add = 0) => {
  const d = new Date(t * 1000);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + add).getTime() / 1000;
};

const STYLE = `
:host{display:block}
ha-card{overflow:hidden;color:var(--primary-text-color);--accent:var(--primary-color,#03a9f4);--event:var(--lightnvr-event-color,#ffb74d)}
ha-card:fullscreen{display:flex;flex-direction:column;border-radius:0;background:var(--card-background-color,#111)}
ha-card:fullscreen .stage{flex:1;aspect-ratio:auto!important;min-height:0}
.stage{position:relative;background:#000;overflow:hidden}
.stage video,.stage img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;visibility:hidden}
.stage .show{visibility:visible}
.pill{position:absolute;top:12px;left:12px;height:32px;line-height:32px;padding:0 12px;border-radius:16px;background:rgba(0,0,0,.55);color:#fff;font-size:14px;font-weight:500;max-width:45%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.tools{position:absolute;top:6px;right:6px;display:flex;gap:4px}
.note{position:absolute;left:50%;bottom:16px;transform:translateX(-50%);max-width:86%;box-sizing:border-box;padding:8px 14px;border-radius:18px;background:rgba(0,0,0,.7);color:#fff;font-size:14px;line-height:20px;text-align:center}
.note:empty{display:none}
button{border:0;padding:0;font:500 13px var(--primary-font-family,Roboto,sans-serif);color:inherit;background:transparent;cursor:pointer}
button:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
button:disabled{opacity:.35;cursor:default}
.b{width:44px;height:44px;border-radius:22px;display:flex;align-items:center;justify-content:center;flex:none}
.tools .b{background:rgba(0,0,0,.55);color:#fff}
.soft{background:var(--secondary-background-color)}
.play{background:var(--primary-text-color);color:var(--card-background-color,#111)}
.head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 12px 4px}
.time{font-size:20px;line-height:24px;font-weight:500;font-variant-numeric:tabular-nums}
.date{font-size:13px;line-height:18px;color:var(--secondary-text-color)}
.zoom{display:flex;border-radius:22px;background:var(--secondary-background-color)}
.zoom button{width:48px;height:44px;border-radius:22px;color:var(--secondary-text-color)}
.zoom [aria-pressed=true]{background:var(--divider-color);color:var(--primary-text-color)}
.tape{display:block;position:relative;width:100%;height:112px;margin-top:8px;overflow:hidden;cursor:grab;touch-action:pan-y;user-select:none;-webkit-user-select:none;background:color-mix(in srgb,var(--primary-text-color) 5%,transparent)}
.tape.nostills{height:56px}
.tape:active{cursor:grabbing}
.tape span,.tape i{position:absolute;pointer-events:none}
.thumb{top:8px;height:52px;box-sizing:border-box;border-right:2px solid transparent;background:color-mix(in srgb,var(--primary-text-color) 8%,transparent) center/cover no-repeat content-box}
.nostills .thumb{display:none}
.track{left:0;right:0}
.track,.cover,.mark{bottom:34px;height:12px}
.track{background:color-mix(in srgb,var(--primary-text-color) 12%,transparent)}
.cover{background:var(--accent);opacity:.65}
.mark{background:var(--event);min-width:4px;border-radius:2px}
.tick{bottom:9px;width:90px;margin-left:-45px;text-align:center;font-size:12px;font-weight:400;line-height:20px;color:var(--secondary-text-color)}
.needle{left:50%;top:0;bottom:30px;width:3px;margin-left:-1.5px;background:var(--primary-text-color);box-shadow:0 0 0 1px var(--card-background-color,#111)}
.row{display:flex;align-items:center;justify-content:space-between;padding:8px 12px}
.mid{display:flex;align-items:center;gap:clamp(0px,calc((100cqw - 380px)/8),8px)}
.wrap{container-type:inline-size}
.live{height:44px;min-width:60px;padding:0 12px;border-radius:22px;font-weight:700;letter-spacing:.04em;background:var(--secondary-background-color)}
.live[aria-pressed=true]{background:#d32f2f;color:#fff}
.days{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(44px,1fr);gap:4px;padding:4px 12px 12px;overflow-x:auto}
.days button{height:48px;border-radius:10px;font-weight:400}
.days b{display:block;font-size:15px;line-height:18px;font-weight:500}
.days span{font-size:12px;line-height:16px}
.days [aria-pressed=true]{background:var(--accent);color:var(--text-primary-color,#fff)}
`;

/* A function, so HTMLElement is looked up when the card registers (see below). */
const makeCard = () => class LightNVRCard extends HTMLElement {
  static async getStubConfig(hass) {
    try {
      const cameras = await hass.callApi("GET", "lightnvr/default/cameras");
      return { camera: cameras[0]?.name ?? "" };
    } catch {
      return { camera: "" };
    }
  }

  static getConfigForm() {
    return {
      schema: [
        { name: "camera", required: true, selector: { text: {} } },
        { name: "title", selector: { text: {} } },
        { name: "days", selector: { number: { min: 1, max: 31, mode: "box" } } },
        { name: "hours", selector: { select: { mode: "dropdown", options: ZOOMS.map((z) => ({ value: String(z), label: `${z} h` })) } } },
        { name: "stills", selector: { boolean: {} } },
      ],
      computeLabel: (s) =>
        ({ camera: "Camera name in LightNVR", title: "Title", days: "Days to show", hours: "Timeline width", stills: "Preview pictures" })[s.name],
    };
  }

  setConfig(config) {
    if (config.camera === undefined) throw new Error("Set 'camera' to a camera name from LightNVR");
    this._stop();
    this._config = { days: 7, stills: true, ...config };
    this._hours = ZOOMS.includes(Number(config.hours)) ? Number(config.hours) : 6;
    this._entry = encodeURIComponent(config.entry_id || "default");
    this._cam = null;
    this._chunks = new Map();
    this._segs = [];
    this._events = [];
    this._pics = new Map();
    this._jobs = [];
    this._running = 0;
    this._mode = "live";
    this._t = nowSec();
    this._speed = 1;
    this._muted = true;
    this._stillsOn = this._config.stills !== false;
    this._build();
    if (this.isConnected) this._start();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first && this.isConnected) this._start();
  }

  getCardSize() { return 11; }
  getGridOptions() { return { columns: 12, min_columns: 6 }; }

  connectedCallback() {
    this._onVis = () => (document.hidden ? this._stop() : this._start());
    document.addEventListener("visibilitychange", this._onVis);
    this._start();
  }

  disconnectedCallback() {
    document.removeEventListener("visibilitychange", this._onVis);
    this._stop();
    for (const p of this._pics?.values() ?? []) if (p.url) URL.revokeObjectURL(p.url);
    this._pics?.clear();
  }

  /* ---------- layout ---------- */

  _build() {
    const root = this.shadowRoot ?? this.attachShadow({ mode: "open" });
    const zooms = ZOOMS.map((z) => `<button data-zoom="${z}" aria-label="Show ${z} hour${z > 1 ? "s" : ""}">${z}h</button>`).join("");
    root.innerHTML = `<style>${STYLE}</style><ha-card></ha-card>`;
    const card = root.querySelector("ha-card");
    card.innerHTML = `
      <div class="stage"><video class="lv" muted autoplay playsinline></video><video class="p0" playsinline preload="auto"></video><video class="p1" playsinline preload="auto"></video><img alt="">
        <div class="pill"></div>
        <div class="tools"><button class="b" data-do="mute"></button><button class="b" data-do="snap" aria-label="Save snapshot">${icon("snap", 20)}</button><button class="b" data-do="full" aria-label="Full screen">${icon("full", 20)}</button></div>
        <div class="note" role="status"></div></div>
      <div class="wrap">
        <div class="head"><div><div class="time"></div><div class="date"></div></div><div class="zoom">${zooms}</div></div>
        <button class="tape" aria-label="Timeline. Drag, tap, or use the left and right arrow keys to move through recordings"><span class="layer"></span><span class="needle"></span></button>
        <div class="row"><button class="b soft" data-do="speed"></button>
          <div class="mid"><button class="b" data-do="prev" aria-label="Previous event">${icon("prev")}</button><button class="b" data-do="back" aria-label="Back 10 seconds">−10</button><button class="b play" data-do="play"></button><button class="b" data-do="fwd" aria-label="Forward 10 seconds">+10</button><button class="b" data-do="next" aria-label="Next event">${icon("next")}</button></div>
          <button class="live" data-do="live">LIVE</button></div>
        <div class="days"></div></div>`;
    const $ = (s) => card.querySelector(s);
    this._el = { card, stage: $(".stage"), live: $(".lv"), vids: [$(".p0"), $(".p1")], img: $("img"), pill: $(".pill"), note: $(".note"), time: $(".time"), date: $(".date"), tape: $(".tape"), layer: $(".layer"), days: $(".days") };
    this._el.layer.style.cssText = "inset:0";
    this._el.pill.textContent = this._config.title || this._config.camera;
    this._el.stage.style.aspectRatio = this._config.aspect_ratio || "16 / 9";
    this._el.tape.classList.toggle("nostills", !this._stillsOn);
    this._act = 0;
    this._vid = [{}, {}];
    this._thumbs = new Map();
    card.addEventListener("click", (e) => this._click(e));
    this._bindTape();
    this._el.vids.forEach((v, i) => this._bindVideo(v, i));
    this._sync();
    this._paint();
  }

  _click(e) {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.zoom) {
      this._hours = Number(b.dataset.zoom);
      this._need();
      this._sync();
      return this._paint();
    }
    if (b.dataset.day) {
      const into = this._t - dayStart(this._t);
      return this._seek(clamp(Number(b.dataset.day) + into, this._oldest(), nowSec() - 1));
    }
    const t = this._t;
    ({
      play: () => this._toggle(),
      back: () => this._seek(t - 10),
      fwd: () => (this._mode === "live" ? null : this._seek(t + 10)),
      live: () => this._goLive(),
      prev: () => { const ev = this._events.filter((x) => x.start < t - 5).pop(); if (ev) this._seek(ev.start - 2); },
      next: () => { const ev = this._events.find((x) => x.start - 2 > t + 1); if (ev) this._seek(ev.start - 2); else this._goLive(); },
      speed: () => { this._speed = SPEEDS[(SPEEDS.indexOf(this._speed) + 1) % SPEEDS.length]; this._el.vids.forEach((v) => (v.playbackRate = this._speed)); this._sync(); },
      mute: () => { this._muted = !this._muted; this._sync(); },
      snap: () => this._snapshot(),
      full: () => this._fullscreen(),
    })[b.dataset.do]?.();
  }

  /* Update buttons and labels that depend on state, not on time. */
  _sync() {
    const c = this._el.card, live = this._mode === "live";
    const set = (name, html, label) => { const b = c.querySelector(`[data-do=${name}]`); if (b.dataset.v !== label) { b.innerHTML = html; b.dataset.v = label; b.setAttribute("aria-label", label); } };
    const playing = live || this._playing;
    set("play", icon(playing ? "pause" : "play", 26, true), playing ? "Pause" : "Play");
    set("mute", icon(this._muted ? "muted" : "sound", 20), this._muted ? "Turn sound on" : "Turn sound off");
    set("speed", `${this._speed}×`, `Playback speed ${this._speed}×`);
    c.querySelector(".live").setAttribute("aria-pressed", String(live));
    c.querySelector("[data-do=fwd]").disabled = live;
    c.querySelectorAll("[data-zoom]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.zoom) === this._hours)));
    this._el.live.muted = this._muted || !live;
    this._el.vids.forEach((v, i) => (v.muted = this._muted || live || i !== this._act));
  }

  _note(text = "") { if (this._el.note.textContent !== text) this._el.note.textContent = text; }

  _show(el) {
    for (const x of [this._el.live, ...this._el.vids, this._el.img]) x.classList.toggle("show", x === el);
  }

  /* ---------- server ---------- */

  _path(rest) { return `lightnvr/${this._entry}/${rest}`; }

  async _sign(rest) {
    const { path } = await this._hass.callWS({ type: "auth/sign_path", path: `/api/${this._path(rest)}`, expires: 6 * HOUR });
    return this._hass.hassUrl ? this._hass.hassUrl(path) : path;
  }

  async _start() {
    if (this._on || !this._hass || !this._config || !this.isConnected || document.hidden) return;
    this._on = true;
    const run = (this._run = {});
    this._tick = setInterval(() => this._second(), 1000);
    while (this._run === run && !this._cam) {
      try {
        const cams = await this._hass.callApi("GET", this._path("cameras"));
        if (this._run !== run) return;
        const want = String(this._config.camera).trim().toLowerCase();
        this._cam = cams.find((c) => c.id === this._config.camera || c.name.toLowerCase() === want);
        if (!this._cam) {
          this._note(cams.length ? `No camera called “${this._config.camera}”. LightNVR has: ${cams.map((c) => c.name).join(", ")}` : "LightNVR has no cameras this API key can see");
          return;
        }
        if (!this._config.aspect_ratio && this._cam.width && this._cam.height) this._el.stage.style.aspectRatio = `${this._cam.width} / ${this._cam.height}`;
      } catch {
        if (this._run !== run) return;
        this._note("Can’t reach LightNVR. Trying again…");
        await new Promise((r) => setTimeout(r, 5000));
      }
    }
    if (this._run !== run) return;
    this._note();
    this._need();
    if (this._mode === "live") this._goLive();
  }

  _stop() {
    this._on = false;
    this._run = null;
    clearInterval(this._tick);
    if (!this._el) return;
    this._closeLive();
    this._el.vids.forEach((v) => v.pause());
    if (this._mode !== "live") { this._playing = false; this._sync(); }
  }

  _second() {
    if (this._mode === "live") {
      this._t = nowSec();
      this._paint();
    }
    if (nowSec() - (this._fresh ?? 0) > 10) this._need(true);
  }

  _oldest() { return dayStart(nowSec(), 1 - this._config.days); }

  /* Load every day the timeline can see. Today is refreshed as files finish. */
  _need(refresh = false) {
    if (!this._cam || !this._on) return;
    const half = (this._hours * HOUR) / 2, today = dayStart(nowSec());
    if (refresh) this._fresh = nowSec();
    const days = new Set([dayStart(this._t - half), dayStart(this._t), dayStart(Math.min(this._t + half, nowSec()))]);
    if (refresh) days.add(today);
    for (const day of days) {
      if (day < this._oldest()) continue;
      const have = this._chunks.get(day);
      // Yesterday's list can gain its last file just after midnight.
      const settled = have?.at > dayStart(day, 1) + HOUR;
      if (have?.busy || (have?.at && (settled || !refresh))) continue;
      if (have?.failed && nowSec() - have.failed < 5) continue;
      this._load(day, have);
    }
  }

  async _load(day, old = {}) {
    const chunk = { ...old, busy: true };
    const chunks = this._chunks;
    chunks.set(day, chunk);
    try {
      const at = nowSec();
      const data = await this._hass.callApi("GET", this._path(`timeline/${this._cam.id}?start=${day}&end=${dayStart(day, 1)}`));
      Object.assign(chunk, data, { at, failed: 0 });
    } catch {
      chunk.failed = nowSec();
    }
    chunk.busy = false;
    if (chunks !== this._chunks) return;
    const segs = new Map(), events = new Map();
    for (const [, c] of [...chunks].sort((a, b) => a[0] - b[0])) {
      for (const s of c.segments ?? []) segs.set(s.id, s);
      for (const e of c.events ?? []) events.set(e.start, e);
    }
    this._segs = [...segs.values()].sort((a, b) => a.start - b.start);
    // Files flagged by LightNVR stand in when it has no detailed detections.
    if (!events.size) for (const s of this._segs) if (s.event) events.set(s.start, { start: s.start, end: s.end, labels: [] });
    this._events = [...events.values()].sort((a, b) => a.start - b.start);
    this._paint();
    if (this._waiting) { const w = this._waiting; this._waiting = null; this._seek(w.t, w.play); }
  }

  _segAt(t) {
    let best = null;
    for (const s of this._segs) {
      if (s.start > t) break;
      if (t < s.end || (!s.ready && t <= nowSec() + 1)) best = s;
    }
    return best;
  }

  _after(seg) { return this._segs.find((s) => s.start > seg.start && s.end > seg.end - 1); }

  /* ---------- live ---------- */

  _goLive() {
    this._mode = "live";
    this._playing = false;
    this._seekId = {};
    this._t = nowSec();
    this._el.vids.forEach((v) => v.pause());
    this._need();
    this._sync();
    this._paint();
    if (this._cam && this._on) this._openLive();
  }

  _closeLive() {
    clearTimeout(this._retry);
    const l = this._lv;
    this._lv = null;
    if (!l) return;
    l.ws?.close();
    if (l.url) URL.revokeObjectURL(l.url);
    this._el.live.removeAttribute("src");
    this._el.live.srcObject = null;
    this._el.live.load();
  }

  async _openLive() {
    this._closeLive();
    const v = this._el.live, MS = window.ManagedMediaSource || window.MediaSource;
    if (!MS) return this._note("This browser can’t show live video. Recordings still work.");
    const l = (this._lv = {});
    this._note("Connecting…");
    const again = () => {
      if (this._lv !== l) return;
      this._closeLive();
      this._note("Live video dropped. Reconnecting…");
      this._retry = setTimeout(() => this._mode === "live" && this._on && this._openLive(), 3000);
    };
    try {
      const signed = await this._sign(`live/${this._cam.id}`);
      if (this._lv !== l) return;
      const url = new URL(signed, location.href);
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      const ms = new MS();
      if (window.ManagedMediaSource) { v.disableRemotePlayback = true; v.srcObject = ms; }
      else v.src = l.url = URL.createObjectURL(ms);
      const opened = new Promise((r) => ms.addEventListener("sourceopen", r, { once: true }));
      const ws = (l.ws = new WebSocket(url));
      ws.binaryType = "arraybuffer";
      const queue = [];
      let sb;
      const pump = () => {
        if (!sb || sb.updating || this._lv !== l) return;
        try {
          if (sb.buffered.length) {
            const end = sb.buffered.end(sb.buffered.length - 1), start = sb.buffered.start(0);
            if (end - v.currentTime > 4 || v.currentTime < start) v.currentTime = Math.max(start, end - 0.5);
            v.playbackRate = end - v.currentTime > 1.5 ? 1.15 : 1;
            if (end - start > 30) return sb.remove(start, end - 10);
          }
          if (queue.length) sb.appendBuffer(queue.shift());
        } catch { again(); }
      };
      ws.onopen = async () => {
        await opened;
        if (ws.readyState === 1) ws.send(JSON.stringify({ type: "mse", value: CODECS.filter((c) => MS.isTypeSupported(`video/mp4; codecs="${c}"`)).join() }));
      };
      ws.onmessage = (m) => {
        if (typeof m.data !== "string") { queue.push(m.data); return pump(); }
        const msg = JSON.parse(m.data);
        if (msg.type === "mse" && !sb) {
          sb = ms.addSourceBuffer(msg.value);
          sb.mode = "segments";
          sb.addEventListener("updateend", pump);
          pump();
          v.play().catch(() => {});
        } else if (msg.type === "error") ws.close();
      };
      ws.onclose = ws.onerror = again;
      v.onplaying = () => { if (this._lv === l && this._mode === "live") { this._note(); this._show(v); } };
    } catch { again(); }
  }

  /* ---------- playback ---------- */

  _bindVideo(v, i) {
    v.addEventListener("timeupdate", () => {
      const seg = this._vid[i].seg;
      if (i !== this._act || this._mode !== "play" || this._drag || v.seeking || !seg || !this._vid[i].ready || v.paused) return;
      this._t = Math.min(seg.start + v.currentTime, seg.end);
      this._paint();
      if (v.duration - v.currentTime < 8 * this._speed) this._preload(seg);
    });
    v.addEventListener("ended", () => { if (i === this._act && this._mode === "play" && this._playing && !this._drag) this._advance(); });
    v.addEventListener("error", () => this._videoError(i));
  }

  async _put(i, seg, extra = "") {
    const v = this._el.vids[i], slot = (this._vid[i] = { seg, ready: false });
    const url = await this._sign(`play/${seg.id}${extra}`);
    if (this._vid[i] !== slot) return null;
    slot.converted = Boolean(extra);
    v.src = url;
    v.playbackRate = v.defaultPlaybackRate = this._speed;
    await new Promise((res) => {
      slot.done = res;
      v.addEventListener("loadedmetadata", () => { slot.ready = this._vid[i] === slot; res(); }, { once: true });
    });
    return this._vid[i] === slot ? slot : null;
  }

  /* Browsers that can't decode H.265 get LightNVR's converted copy instead. */
  async _videoError(i) {
    const v = this._el.vids[i], slot = this._vid[i], code = v.error?.code;
    if (!slot.seg || !code || !v.getAttribute("src")) return;
    const main = i === this._act && this._mode === "play";
    if (code < 3 || slot.converted) {
      if (main) { this._playing = false; this._sync(); this._note(code === 2 ? "Lost the connection to this recording. Press play to retry." : "This recording can’t be played"); }
      this._vid[i] = {};
      return slot.done?.();
    }
    const { seg } = slot, t = this._t;
    if (!main) { this._vid[i] = {}; return slot.done?.(); }
    this._note("Converting this recording so your browser can play it…");
    try {
      const url = await this._sign(`play/${seg.id}?prepare=1&transcode=1`);
      for (;;) {
        const r = await fetch(url, { cache: "no-store" });
        if (this._vid[i] !== slot) return;
        if (r.status === 200) break;
        if (r.status !== 202) throw new Error("failed");
        await new Promise((ok) => setTimeout(ok, 2000));
        if (this._vid[i] !== slot) return;
      }
      if (!(await this._put(i, seg, "?transcode=1"))) return;
      v.currentTime = clamp(t - seg.start, 0, v.duration || 0);
      this._note();
      this._show(v);
      if (this._playing) v.play().catch(() => {});
    } catch {
      this._note("LightNVR couldn’t convert this recording");
    }
  }

  async _seek(t, play = this._mode === "live" ? true : this._playing) {
    if (!this._cam) return;
    t = Math.max(t, this._oldest());
    if (t >= nowSec() - 1) return this._goLive();
    const id = (this._seekId = {});
    this._closeLive();
    this._mode = "play";
    this._playing = play;
    this._t = t;
    this._el.live.pause();
    this._sync();
    this._need();
    this._paint();
    const seg = this._segAt(t);
    if (!seg) {
      this._el.vids.forEach((v) => v.pause());
      const c = this._chunks.get(dayStart(t));
      if (!c?.at) { this._waiting = { t, play }; return this._note(c?.failed && !c.busy ? "Can’t load recordings from LightNVR" : "Loading recordings…"); }
      this._show(null);
      const next = this._segs.find((s) => s.start > t);
      if (play && next && dayStart(next.start) === dayStart(t)) return this._jump(next, id);
      return this._note("No recording at this time");
    }
    if (!seg.ready) {
      this._el.vids.forEach((v) => v.pause());
      this._playing = false;
      this._sync();
      this._show(null);
      return this._note("LightNVR is still saving this part. Try again shortly, or go live.");
    }
    let i = this._vid.findIndex((s) => s.seg?.id === seg.id && s.ready);
    if (i < 0) {
      i = this._act;
      this._el.vids[i].pause();
      this._still(seg, t, 0, (url) => { if (this._seekId === id && !this._vid[i].ready) { this._el.img.src = url; this._show(this._el.img); } });
      const slow = setTimeout(() => this._seekId === id && this._note("Loading…"), 700);
      const ok = await this._put(i, seg).catch(() => null);
      clearTimeout(slow);
      if (!ok || this._seekId !== id) return;
    }
    if (i !== this._act) this._el.vids[this._act].pause();
    this._act = i;
    const v = this._el.vids[i];
    v.playbackRate = this._speed;
    const reveal = () => { if (this._seekId === id && this._mode === "play" && !this._drag) { this._note(); this._show(v); } };
    v.addEventListener("seeked", reveal, { once: true });
    v.currentTime = clamp(t - seg.start, 0, Math.max(0, (v.duration || seg.end - seg.start) - 0.05));
    this._sync();
    if (this._playing) v.play().catch(() => { if (this._seekId === id) { this._playing = false; this._sync(); } });
  }

  _jump(seg, id = this._seekId) {
    if (this._seekId !== id) return;
    return seg.ready ? this._seek(seg.start, true) : this._goLive();
  }

  _preload(seg) {
    const next = this._after(seg), j = 1 - this._act;
    if (next?.ready && this._vid[j].seg?.id !== next.id) this._put(j, next).catch(() => {});
  }

  _advance() {
    const seg = this._vid[this._act].seg, next = seg && this._after(seg), j = 1 - this._act;
    if (!next?.ready) return this._goLive();
    if (this._vid[j].seg?.id !== next.id || !this._vid[j].ready) return this._seek(next.start, true);
    const v = this._el.vids[j];
    this._act = j;
    this._t = next.start;
    v.playbackRate = this._speed;
    v.play().then(() => { if (this._act === j && this._mode === "play") this._show(v); }).catch(() => {});
    this._sync();
  }

  _toggle() {
    if (this._mode === "live") return this._seekPause();
    if (this._playing) {
      this._playing = false;
      this._el.vids[this._act].pause();
      return this._sync();
    }
    this._seek(this._t, true);
  }

  /* Pausing live freezes the last frame; play then resumes from recordings. */
  _seekPause() {
    this._el.live.pause();
    this._lv?.ws && (this._lv.ws.onclose = this._lv.ws.onerror = null);
    this._lv?.ws?.close();
    this._mode = "play";
    this._playing = false;
    this._t = nowSec();
    this._note();
    this._sync();
  }

  /* ---------- timeline ---------- */

  _bindTape() {
    const tape = this._el.tape;
    const move = (t) => { this._t = clamp(t, this._oldest(), nowSec()); this._need(); this._paint(); this._scrub(); };
    tape.addEventListener("pointerdown", (e) => {
      if (e.button || !this._cam) return;
      tape.setPointerCapture(e.pointerId);
      this._drag = { x: e.clientX, t: this._t, w: tape.clientWidth, was: this._mode === "live" || this._playing, moved: false };
    });
    tape.addEventListener("pointermove", (e) => {
      const d = this._drag;
      if (!d) return;
      const dx = e.clientX - d.x;
      if (!d.moved) {
        if (Math.abs(dx) < 5) return;
        d.moved = true;
        this._seekId = {};
        this._el.vids.forEach((v) => v.pause());
        this._closeLive();
        this._mode = "play";
        this._sync();
      }
      move(d.t - (dx / d.w) * this._hours * HOUR);
    });
    const done = (e) => {
      const d = this._drag;
      if (!d) return;
      this._drag = null;
      if (!d.moved) {
        if (e.type === "pointerup") {
          const r = tape.getBoundingClientRect();
          this._seek(this._t + ((e.clientX - r.left) / r.width - 0.5) * this._hours * HOUR, d.was);
        }
        return;
      }
      if (nowSec() - this._t < this._hours * HOUR * 0.01) return this._goLive();
      this._seek(this._t, d.was);
    };
    tape.addEventListener("pointerup", done);
    tape.addEventListener("pointercancel", done);
    tape.addEventListener("keydown", (e) => {
      const dir = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!dir) return;
      e.preventDefault();
      this._seek(this._t + dir * this._hours * MIN * (e.shiftKey ? 5 : 1));
    });
    tape.addEventListener("wheel", (e) => {
      const dx = e.shiftKey ? e.deltaY || e.deltaX : e.deltaX;
      if (!this._cam || Math.abs(dx) <= Math.abs(e.shiftKey ? 0 : e.deltaY)) return;
      e.preventDefault();
      if (!this._wheel) { this._wasPlaying = this._mode === "live" || this._playing; this._seekId = {}; this._el.vids.forEach((v) => v.pause()); this._closeLive(); this._mode = "play"; this._sync(); }
      clearTimeout(this._wheel);
      move(this._t + (dx / tape.clientWidth) * this._hours * HOUR);
      this._wheel = setTimeout(() => { this._wheel = null; this._seek(this._t, this._wasPlaying); }, 200);
    }, { passive: false });
  }

  /* While dragging: move inside the loaded file, otherwise show a still. */
  _scrub() {
    const t = this._t, seg = this._segAt(t);
    if (!seg?.ready) { this._show(null); return this._note(seg ? "Still being saved" : this._chunks.get(dayStart(t))?.at ? "No recording at this time" : "Loading recordings…"); }
    this._note();
    const slot = this._vid[this._act], v = this._el.vids[this._act];
    if (slot.ready && slot.seg.id === seg.id) {
      this._show(v);
      if (!v.seeking) v.currentTime = clamp(t - seg.start, 0, (v.duration || 1) - 0.05);
      return;
    }
    const near = this._nearest(seg, t);
    if (near) { this._el.img.src = near; this._show(this._el.img); }
    this._want = t;
    if (this._stillBusy || !this._stillsOn) return;
    this._stillBusy = true;
    this._still(seg, t, 0, (url) => {
      this._stillBusy = false;
      if (!this._drag && !this._wheel) return;
      if (url) { this._el.img.src = url; this._show(this._el.img); }
      if (this._want !== t) this._scrub();
    }, true);
  }

  _nearest(seg, t) {
    let best = null, gap = Infinity;
    for (const p of this._pics.values()) {
      const g = p.url && p.seg === seg.id ? Math.abs(p.t - t) : Infinity;
      if (g < gap) { gap = g; best = p.url; }
    }
    return best;
  }

  /* Fetch a still. Lower `rank` goes first; two run at a time. */
  _still(seg, t, rank, cb, always = false) {
    const off = Math.floor(clamp(t - seg.start, 0, Math.max(0, seg.end - seg.start - 1)));
    const key = `${seg.id}/${off}`, hit = this._pics.get(key);
    if (hit?.url) { this._pics.delete(key); this._pics.set(key, hit); return cb(hit.url); }
    if (!this._stillsOn || (hit?.failed && nowSec() - hit.failed < 30)) return always && cb(null);
    if (hit) { hit.cbs.push({ cb, always }); hit.rank = Math.min(hit.rank, rank); return; }
    const pic = { key, seg: seg.id, t: seg.start + off, rank, cbs: [{ cb, always }] };
    this._pics.set(key, pic);
    this._jobs.push(pic);
    this._work();
  }

  async _work() {
    if (this._running >= 2 || !this._jobs.length) return;
    this._jobs.sort((a, b) => a.rank - b.rank);
    // Drop filmstrip requests that scrolled out of view before they started.
    const half = this._hours * HOUR * 0.7, pic = this._jobs.shift();
    if (pic.rank && Math.abs(pic.t - this._t) > half) { this._pics.delete(pic.key); return this._work(); }
    this._running++;
    this._work();
    const pics = this._pics;
    try {
      let r;
      for (let n = 0; n < 4; n++) {
        r = await this._hass.fetchWithAuth(`/api/${this._path(`still/${pic.key}`)}`);
        if (r.status !== 503) break;
        await new Promise((ok) => setTimeout(ok, 1500));
      }
      if (r.status === 403) {
        this._stillsOn = false;
        this._el.tape.classList.add("nostills");
      }
      if (!r.ok) throw new Error(String(r.status));
      pic.url = URL.createObjectURL(await r.blob());
    } catch {
      pic.failed = nowSec();
    }
    this._running--;
    for (const { cb, always } of pic.cbs) if (pic.url || always) cb(pic.url ?? null);
    pic.cbs = [];
    if (pics === this._pics) {
      const spare = [...pics.values()].filter((p) => p.url);
      for (const p of spare.slice(0, Math.max(0, spare.length - 240))) { URL.revokeObjectURL(p.url); pics.delete(p.key); }
    }
    this._work();
  }

  _paint() {
    if (this._frame) return;
    this._frame = requestAnimationFrame(() => { this._frame = 0; this._draw(); });
  }

  _draw() {
    const t = this._t, now = nowSec(), W = this._hours * HOUR, from = t - W / 2, to = t + W / 2;
    const { time, date, layer, days } = this._el, lang = this._hass?.locale?.language || undefined;
    const h12 = { 12: true, 24: false }[this._hass?.locale?.time_format];
    const fmt = (x, o) => new Date(x * 1000).toLocaleString(lang, { hour12: h12, ...o });
    const today = dayStart(now), here = dayStart(t), long = { weekday: "short", month: "short", day: "numeric" };
    time.textContent = fmt(t, { hour: "numeric", minute: "2-digit", second: "2-digit" });
    date.textContent = here === today ? "Today" : fmt(t, long);
    const pct = (x) => ((x - from) / W) * 100;
    const out = [];
    const add = (cls, a, b, text) => {
      const s = document.createElement("span");
      s.className = cls;
      s.style.left = `${pct(a)}%`;
      if (b !== null) s.style.width = `${((b - a) / W) * 100}%`;
      if (text) s.textContent = text;
      out.push(s);
    };
    const track = document.createElement("span");
    track.className = "track";
    out.push(track);
    let run = null;
    for (const s of this._segs) {
      const end = s.ready ? s.end : now;
      if (end < from || s.start > to) continue;
      if (run && s.start - run[1] <= 3) run[1] = Math.max(run[1], end);
      else { if (run) add("cover", ...run); run = [s.start, end]; }
    }
    if (run) add("cover", ...run);
    for (const e of this._events) if (e.end > from && e.start < to) add("mark", e.start, e.end);
    const stepH = { 1: 1 / 6, 6: 1, 24: 4 }[this._hours], first = dayStart(from), oldest = this._oldest();
    for (let d = first; d < to; d = dayStart(d, 1)) {
      for (let k = 0; k < 24 / stepH; k++) {
        const base = new Date(d * 1000);
        const x = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 0, Math.round(k * stepH * 60)).getTime() / 1000;
        if (x < from - W * 0.1 || x > to + W * 0.1 || x > now || x < oldest) continue;
        add("tick", x, null, k === 0 ? fmt(x, long) : fmt(x, this._hours === 1 ? { hour: "numeric", minute: "2-digit" } : h12 === false ? { hour: "2-digit", minute: "2-digit" } : { hour: "numeric" }));
      }
    }
    // Pictures keep their elements between frames so they don't flicker.
    const step = W / 6, keep = new Set();
    if (this._stillsOn) {
      for (let k = Math.floor(from / step); k * step < to; k++) {
        const id = `${this._hours}:${k}`, mid = (k + 0.5) * step;
        keep.add(id);
        let el = this._thumbs.get(id);
        if (!el) {
          el = document.createElement("span");
          el.className = "thumb";
          el.style.width = `${100 / 6}%`;
          this._thumbs.set(id, el);
        }
        el.style.left = `${pct(k * step)}%`;
        if (!el.dataset.ok) {
          const seg = this._thumbSeg(k * step, mid, step);
          if (seg) this._still(seg.seg, seg.t, 1 + Math.abs(mid - t) / W, (url) => { el.style.backgroundImage = `url(${url})`; el.dataset.ok = "1"; });
        }
        out.unshift(el);
      }
    }
    for (const id of this._thumbs.keys()) if (!keep.has(id)) this._thumbs.delete(id);
    layer.replaceChildren(...out);
    const sig = `${today}/${here}/${lang}`;
    if (this._daySig !== sig || !days.childElementCount) {
      this._daySig = sig;
      days.replaceChildren(...Array.from({ length: this._config.days }, (_, i) => {
        const d = dayStart(now, i + 1 - this._config.days), b = document.createElement("button");
        b.dataset.day = d;
        b.setAttribute("aria-pressed", String(d === here));
        b.innerHTML = "<span></span><b></b>";
        b.firstChild.textContent = d === today ? "Today" : fmt(d, { weekday: "short" });
        b.lastChild.textContent = new Date(d * 1000).getDate();
        return b;
      }));
    }
  }

  /* The finished recording nearest the middle of a filmstrip cell. */
  _thumbSeg(a, mid, step) {
    let best = null, gap = Infinity;
    for (const s of this._segs) {
      if (!s.ready || s.end <= a || s.start >= a + step) continue;
      const x = clamp(mid, s.start, s.end - 1), g = Math.abs(x - mid);
      if (g < gap) { gap = g; best = { seg: s, t: x }; }
    }
    return best;
  }

  /* ---------- extras ---------- */

  _snapshot() {
    const src = [this._el.live, ...this._el.vids, this._el.img].find((x) => x.classList.contains("show"));
    const w = src?.videoWidth || src?.naturalWidth, h = src?.videoHeight || src?.naturalHeight;
    if (!w) return;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    c.getContext("2d").drawImage(src, 0, 0);
    const d = new Date(this._t * 1000), p = (n) => String(n).padStart(2, "0");
    c.toBlob((blob) => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${this._cam.name.replace(/[^\w-]+/g, "_")}_${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}.jpg`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }, "image/jpeg", 0.92);
  }

  _fullscreen() {
    if (document.fullscreenElement) return document.exitFullscreen();
    if (this._el.card.requestFullscreen) return this._el.card.requestFullscreen().catch(() => {});
    // iPhones can only make the video itself full screen.
    (this._mode === "live" ? this._el.live : this._el.vids[this._act]).webkitEnterFullscreen?.();
  }
};

/* Home Assistant replaces the browser's element registry while it starts. A card
   registered before that is lost, so wait until Home Assistant's own app exists. */
const began = Date.now();
(function register() {
  if (!customElements.get("home-assistant") && Date.now() - began < 10000) return setTimeout(register, 30);
  if (customElements.get("lightnvr-card")) return;
  customElements.define("lightnvr-card", makeCard());
  (window.customCards = window.customCards || []).push({
    type: "lightnvr-card",
    name: "LightNVR",
    description: "Live view and a timeline you can drag through LightNVR recordings",
  });
})();
