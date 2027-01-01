(() => {
  "use strict";

  const STORAGE_KEY = "bw-star-memories-v1";
  const DATA_SCHEMA = 8;
  const MAX_IMAGE_EDGE = 2400;
  const IMAGE_QUALITY = 0.93;
  const ASSET_DIR = "assets/notes/";
  const AUDIO_DIR = "audio/";
  const VIDEO_DIR = "assets/videos/";
  const PAGE_DEFAULTS = {
    brandName: "黑白",
    brandMeta: "blackwhite",
    footerTitle: "世界只剩黑白",
    footerMetaLeft: "blackwhite",
    footerMetaRight: "2026",
    bgmTracks: "audio/bgm/first-snow.mp3 | audio/bgm/night-lamp.mp3 | audio/bgm/rain.mp3"
  };
  const ASSET_DB_NAME = "bw-star-memories-assets";
  const ASSET_STORE_NAME = "assets";
  const STAR_PATH = "M12 2.5c.9 5.1 3.9 8.1 9 9-5.1.9-8.1 3.9-9 9-.9-5.1-3.9-8.1-9-9 5.1-.9 8.1-3.9 9-9Z";

  const fileData = window.STAR_MEMORIES && typeof window.STAR_MEMORIES === "object"
    ? window.STAR_MEMORIES
    : { people: [] };

  function displayName(person) {
    return (person.name && String(person.name).trim()) || "未署名";
  }

  function normalizeSongs(rawSongs) {
    const list = Array.isArray(rawSongs) ? rawSongs : [];
    return list.map((song, index) => {
      const s = song && typeof song === "object" ? song : {};
      return {
        id: s.id ? String(s.id) : "song-" + (index + 1),
        title: s.title != null ? String(s.title) : "",
        artist: s.artist != null ? String(s.artist) : "",
        note: s.note != null ? String(s.note) : "",
        audio: s.audio != null ? String(s.audio) : "",
        link: s.link != null ? String(s.link) : ""
      };
    });
  }

  function normalizeVideos(rawVideos) {
    const list = Array.isArray(rawVideos) ? rawVideos : [];
    return list.map((video, index) => {
      const v = video && typeof video === "object" ? video : {};
      return {
        id: v.id ? String(v.id) : "video-" + (index + 1),
        title: v.title != null ? String(v.title) : "",
        note: v.note != null ? String(v.note) : "",
        category: v.category != null ? String(v.category) : "",
        src: v.src != null ? String(v.src) : "",
        cover: v.cover != null ? String(v.cover) : "",
        link: v.link != null ? String(v.link) : ""
      };
    });
  }

  function uniqueId(base, used) {
    let id = base;
    let n = 2;
    while (used.has(id)) {
      id = base + "-" + n;
      n += 1;
    }
    used.add(id);
    return id;
  }

  function normalizeBlocks(rawBlocks) {
    const list = Array.isArray(rawBlocks) ? rawBlocks : [];
    const blocks = [];
    list.forEach((raw) => {
      if (!raw || typeof raw !== "object") return;
      const type = raw.type === "image" || raw.type === "video" || raw.type === "text"
        ? raw.type
        : (raw.src !== undefined || raw.image !== undefined || raw.video !== undefined ? (raw.video !== undefined || raw.type === "video" ? "video" : "image") : (raw.text !== undefined ? "text" : ""));
      if (type === "image") {
        const src = String(raw.src != null ? raw.src : (raw.image != null ? raw.image : "")).trim();
        if (!src) return;
        const block = { type: "image", src };
        if (raw.alt) block.alt = String(raw.alt);
        if (raw.caption) block.caption = String(raw.caption);
        if (raw.large === true) block.large = true;
        blocks.push(block);
      } else if (type === "video") {
        const src = String(raw.src != null ? raw.src : (raw.video != null ? raw.video : "")).trim();
        if (!src) return;
        const block = { type: "video", src };
        if (raw.caption) block.caption = String(raw.caption);
        if (raw.quality === "360" || raw.quality === "480" || raw.quality === "720") block.quality = raw.quality;
        blocks.push(block);
      } else if (type === "text") {
        const text = String(raw.text != null ? raw.text : "");
        if (!text) return;
        blocks.push({ type: "text", text });
      }
    });
    return blocks;
  }

  function legacyBlocks(source) {
    const blocks = [];
    if (source.image) {
      const block = { type: "image", src: String(source.image) };
      if (source.alt) block.alt = String(source.alt);
      if (source.caption) block.caption = String(source.caption);
      blocks.push(block);
    }
    if (source.text) blocks.push({ type: "text", text: String(source.text) });
    return blocks;
  }

  function normalizeNotes(rawNotes) {
    const list = Array.isArray(rawNotes) ? rawNotes : [];
    const used = new Set();
    return list.map((note, index) => {
      const n = note && typeof note === "object" ? note : {};
      const result = {
        id: uniqueId(n.id ? String(n.id) : "note-" + (index + 1), used),
        title: n.title != null ? String(n.title) : "",
        blocks: Array.isArray(n.blocks) ? normalizeBlocks(n.blocks) : legacyBlocks(n),
        background: n.background != null ? String(n.background) : ""
      };
      if (n.sample) result.sample = true;
      if (n.uncounted === true) result.uncounted = true;
      return result;
    });
  }

  function normalizeEntries(rawEntries) {
    const list = Array.isArray(rawEntries) ? rawEntries : [];
    const used = new Set();
    return list.map((entry, index) => {
      const e = entry && typeof entry === "object" ? entry : {};
      const result = {
        id: uniqueId(e.id ? String(e.id) : "e-" + (index + 1), used),
        blocks: Array.isArray(e.blocks) ? normalizeBlocks(e.blocks) : legacyBlocks(e)
      };
      ["title", "date"].forEach((key) => {
        if (e[key] !== undefined && e[key] !== null && String(e[key]) !== "") {
          result[key] = String(e[key]);
        }
      });
      if (e.wide) result.wide = true;
      if (e.uncounted === true) result.uncounted = true;
      return result;
    });
  }

  function entryToken(id) {
    return "e:" + id;
  }

  function noteToken(id) {
    return "n:" + id;
  }

  function normalizeOrder(rawOrder, entries, notes) {
    const valid = new Set();
    entries.forEach((entry) => valid.add(entryToken(entry.id)));
    notes.forEach((note) => valid.add(noteToken(note.id)));
    const order = [];
    const used = new Set();
    (Array.isArray(rawOrder) ? rawOrder : []).forEach((token) => {
      const t = String(token || "");
      if (valid.has(t) && !used.has(t)) {
        used.add(t);
        order.push(t);
      }
    });
    entries.forEach((entry) => {
      const t = entryToken(entry.id);
      if (!used.has(t)) {
        used.add(t);
        order.push(t);
      }
    });
    notes.forEach((note) => {
      const t = noteToken(note.id);
      if (!used.has(t)) {
        used.add(t);
        order.push(t);
      }
    });
    return order;
  }

  function syncPersonArraysFromOrder(person) {
    if (!person || !Array.isArray(person.order)) return;
    const entryMap = new Map((person.entries || []).map((entry) => [entry.id, entry]));
    const noteMap = new Map((person.notes || []).map((note) => [note.id, note]));
    const entries = [];
    const notes = [];
    person.order.forEach((token) => {
      if (token.slice(0, 2) === "e:") {
        const entry = entryMap.get(token.slice(2));
        if (entry) {
          entries.push(entry);
          entryMap.delete(token.slice(2));
        }
      } else if (token.slice(0, 2) === "n:") {
        const note = noteMap.get(token.slice(2));
        if (note) {
          notes.push(note);
          noteMap.delete(token.slice(2));
        }
      }
    });
    person.entries = entries.concat(Array.from(entryMap.values()));
    person.notes = notes.concat(Array.from(noteMap.values()));
  }

  function normalizePreface(rawPreface) {
    const p = rawPreface && typeof rawPreface === "object" ? rawPreface : {};
    return { blocks: Array.isArray(p.blocks) ? normalizeBlocks(p.blocks) : [] };
  }

  function normalizeTags(rawTags) {
    const list = Array.isArray(rawTags) ? rawTags : (typeof rawTags === "string" ? rawTags.split(/[,，、;；\n]+/) : []);
    const seen = new Set();
    const out = [];
    list.forEach((raw) => {
      const tag = String(raw == null ? "" : raw).trim().slice(0, 24);
      if (!tag || seen.has(tag)) return;
      seen.add(tag);
      out.push(tag);
    });
    return out.slice(0, 16);
  }

  function normalizePage(raw) {
    const source = raw && typeof raw === "object" ? raw : {};
    const out = {};
    Object.keys(PAGE_DEFAULTS).forEach((key) => {
      out[key] = source[key] != null ? String(source[key]) : PAGE_DEFAULTS[key];
    });
    return out;
  }

  function normalizeData(raw) {
    const source = raw && typeof raw === "object" ? raw : {};
    const rawPeople = Array.isArray(source.people) ? source.people : [];
    const rawSongs = Array.isArray(source.songs) ? source.songs : [];
    return {
      sample: Boolean(source.sample),
      page: normalizePage(source.page),
      preface: normalizePreface(source.preface),
      people: rawPeople.map((person, index) => {
        const p = person && typeof person === "object" ? person : {};
        const entries = normalizeEntries(p.entries);
        const notes = normalizeNotes(p.notes);
        const result = {
          id: p.id ? String(p.id) : "person-" + (index + 1),
          name: p.name != null ? String(p.name) : "",
          note: p.note != null ? String(p.note) : "",
          tags: normalizeTags(p.tags),
          entries,
          notes,
          order: normalizeOrder(p.order, entries, notes)
        };
        syncPersonArraysFromOrder(result);
        return result;
      }),
      songs: normalizeSongs(rawSongs),
      videos: normalizeVideos(source.videos)
    };
  }

  let localData = null;
  let localSchema = 0;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && Array.isArray(parsed.people)) {
        localData = normalizeData(parsed, fileData.songs);
        localSchema = Number(parsed.schema) || 0;
      }
    }
  } catch (error) {
    localData = null;
  }

  let state = localData || normalizeData(fileData);
  const pendingAssets = new Map();

  // 旧版本地存档没有 schema：把后来加进 memories.js 的歌、音频和示例批注补进来，已有的改动保留。
  if (localData && localSchema < 2) {
    normalizeSongs(fileData.songs).forEach((seed) => {
      const existing = state.songs.find((song) => song.id === seed.id);
      if (existing) {
        if (!existing.audio && seed.audio) existing.audio = seed.audio;
      } else {
        state.songs.push(seed);
      }
    });
  }

  if (localData && localSchema < 8) {
    const fileVideos = normalizeVideos(fileData.videos).filter((video) => video.src || video.title || video.note || video.cover || video.link);
    if (fileVideos.length) {
      const existing = new Map((state.videos || []).map((video) => [video.id, video]));
      fileVideos.forEach((seed) => existing.set(seed.id, seed));
      state.videos = Array.from(existing.values()).filter((video) => video.src || video.title || video.note || video.cover || video.link);
    }
  }

  if (localData && localSchema < 4) {
    const filePeople = Array.isArray(fileData.people) ? fileData.people : [];
    filePeople.forEach((rawPerson) => {
      if (!rawPerson || typeof rawPerson !== "object") return;
      const seedNotes = normalizeNotes(rawPerson.notes);
      if (!seedNotes.length) return;
      const person = state.people.find((item) => item.id === String(rawPerson.id || ""));
      if (!person) return;
      seedNotes.forEach((seed) => {
        if (!person.notes.some((note) => note.id === seed.id)) {
          person.notes.push(seed);
          if (!Array.isArray(person.order)) person.order = [];
          person.order.push(noteToken(seed.id));
        }
      });
    });
  }

  let editing = false;
  let indexOpen = false;
  let expandedPeople = new Set();
  const expandedVideoCategories = new Set();
  let footerRotateTimer = 0;
  let footerFadeTimer = 0;
  let footerLines = [];
  let footerLineIndex = 0;
  let brandRotateTimer = 0;
  let brandFadeTimer = 0;
  let brandNameLines = [];
  let brandMetaLines = [];
  let brandNameIndex = 0;
  let brandMetaIndex = 0;
  let bgmTracks = [];
  let bgmIndex = 0;
  let bgmWanted = false;
  let saveTimer = 0;
  let dragState = null;
  let activeNotePerson = "";
  let activeNoteId = "";
  let noteAnchor = null;

  const indexToggle = document.getElementById("index-toggle");
  const indexToggleLabel = document.getElementById("index-toggle-label");
  const indexCount = document.getElementById("index-count");
  const indexPanel = document.getElementById("people-index");
  const indexGrid = document.getElementById("people-index-grid");
  const listEl = document.getElementById("people-list");
  const statusEl = document.getElementById("memory-status");
  const tagEl = document.getElementById("sample-tag");
  const editToggle = document.getElementById("edit-toggle");
  const editToggleLabel = document.getElementById("edit-toggle-label");
  const editorBar = document.getElementById("editor-bar");
  const editorStatus = document.getElementById("editor-status");
  const addPersonBtn = document.getElementById("add-person-btn");
  const exportBtn = document.getElementById("export-btn");
  const resetBtn = document.getElementById("reset-btn");
  const phonePackageBtn = document.getElementById("phone-package-btn");
  const phonePackageFullBtn = document.getElementById("phone-package-full-btn");
  const pageCopyBtn = document.getElementById("page-copy-btn");
  const pageCopyEditor = document.getElementById("page-copy-editor");
  const pageCopyClose = document.getElementById("page-copy-close");
  const pageBrandNameInput = document.getElementById("page-brand-name");
  const pageBrandMetaInput = document.getElementById("page-brand-meta");
  const pageFooterTitleInput = document.getElementById("page-footer-title");
  const pageFooterMetaLeftInput = document.getElementById("page-footer-meta-left");
  const pageFooterMetaRightInput = document.getElementById("page-footer-meta-right");
  const pageBgmTracksInput = document.getElementById("page-bgm-tracks");
  const bgmUploadBtn = document.getElementById("bgm-upload-btn");
  const bgmUploadInput = document.getElementById("bgm-upload-input");
  const bgmTrackList = document.getElementById("bgm-track-list");
  const bgmAudio = document.getElementById("bgm-audio");
  const bgmToggle = document.getElementById("bgm-toggle");
  const bgmVolume = document.getElementById("bgm-volume");
  const bgmDock = document.getElementById("bgm-dock");
  const atmosphereCanvas = document.getElementById("atmosphere");
  const brandNameEl = document.getElementById("brand-name");
  const brandMetaEl = document.getElementById("brand-meta");
  const footerTitleEl = document.getElementById("footer-title");
  const footerMetaLeftEl = document.getElementById("footer-meta-left");
  const footerMetaRightEl = document.getElementById("footer-meta-right");
  const workspaceEl = document.getElementById("workspace");
  const railEl = document.getElementById("side-rail");
  const songsEl = document.getElementById("song-list");
  const addSongBtn = document.getElementById("add-song-btn");
  const videoSection = document.getElementById("video-section");
  const videosEl = document.getElementById("video-list");
  const addVideoBtn = document.getElementById("add-video-btn");
  const notePopover = document.getElementById("note-popover");
  const noteBg = document.getElementById("note-bg");
  const noteTitle = document.getElementById("note-title");
  const noteTag = document.getElementById("note-tag");
  const noteBody = document.getElementById("note-body");
  const noteClose = document.getElementById("note-close");
  const imageViewer = document.getElementById("image-viewer");
  const imageViewerImg = document.getElementById("image-viewer-img");
  const imageViewerCaption = document.getElementById("image-viewer-caption");
  const imageViewerClose = document.getElementById("image-viewer-close");
  let imageViewerTrigger = null;
  const videoViewer = document.getElementById("video-viewer");
  const videoViewerPlayer = document.getElementById("video-viewer-player");
  const videoViewerCaption = document.getElementById("video-viewer-caption");
  const videoViewerClose = document.getElementById("video-viewer-close");
  let videoViewerTrigger = null;
  const prefaceEl = document.getElementById("preface");
  const prefaceFlow = document.getElementById("preface-flow");
  const prefaceBlank = document.getElementById("preface-blank");
  const prefaceEditor = document.getElementById("preface-editor");
  const prefaceEditBtn = document.getElementById("preface-edit-btn");
  const prefaceStartBtn = document.getElementById("preface-start-btn");

  const params = new URLSearchParams(window.location.search);
  const canEdit = !window.__PHONE_BUNDLE__ && (
    window.location.protocol === "file:" ||
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1" ||
    params.get("edit") === "1");
  if (editToggle) editToggle.hidden = !canEdit;

  const localSavePort = Number(params.get("localSave") || 0);
  let localSaveBase = "";
  let localSaveReady = false;
  let localSyncRunning = false;
  let localSyncAgain = false;
  const localSyncedAssets = new Set();

  function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function makeStar() {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", STAR_PATH);
    path.setAttribute("fill", "currentColor");
    svg.appendChild(path);
    return svg;
  }

  function totalEntries() {
    return state.people.reduce((sum, person) => sum + person.entries.length, 0);
  }

  function updateSampleTag() {
    if (tagEl) tagEl.hidden = !state.sample;
  }

  function setEditorStatus(text, isError) {
    if (!editorStatus) return;
    editorStatus.textContent = text;
    editorStatus.classList.toggle("is-error", Boolean(isError));
  }

  function localSaveRequest(pathname, options) {
    const headers = Object.assign({ "X-Local-Editor": "1" }, options && options.headers ? options.headers : {});
    return fetch(localSaveBase + pathname, Object.assign({}, options, { headers, cache: "no-store" }));
  }

  function localPageRoot() {
    try {
      const pathname = decodeURIComponent(window.location.pathname || "");
      const dir = pathname.slice(0, pathname.lastIndexOf("/"));
      return dir.replace(/^\/+/, "").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
    } catch (error) {
      return "";
    }
  }

  async function connectLocalSave() {
    if (!canEdit) return false;
    const ports = localSavePort ? [localSavePort] : [4173, 4174, 4175, 4176, 4177, 4178];
    const pageRoot = localPageRoot();
    for (const port of ports) {
      const base = "http://127.0.0.1:" + port;
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 700);
      try {
        const res = await fetch(base + "/__save/ping", { cache: "no-store", signal: controller.signal });
        if (!res.ok) continue;
        const info = await res.json().catch(() => null);
        if (!info || info.ok !== true || info.app !== "blackwhite-local-save") continue;
        if (pageRoot && info.root && String(info.root).replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase() !== pageRoot) continue;
        localSaveBase = base;
        localSaveReady = true;
        return true;
      } catch (error) {
        /* try the next port */
      } finally {
        window.clearTimeout(timer);
      }
    }
    return false;
  }

  async function syncLocalAssets() {
    const used = collectAssetPaths();
    for (const [path, asset] of pendingAssets) {
      if (!used.has(path) || localSyncedAssets.has(path)) continue;
      if (!asset || !(asset.blob instanceof Blob)) continue;
      const res = await localSaveRequest("/__save/asset?path=" + encodeURIComponent(path), {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: asset.blob
      });
      if (!res.ok) {
        let message = "";
        try { const info = await res.json(); message = info && info.error ? String(info.error) : ""; } catch (error) {}
        throw new Error(message || "HTTP " + res.status);
      }
      localSyncedAssets.add(path);
    }
  }

  async function saveStateToLocal() {
    if (!localSaveReady) return;
    if (localSyncRunning) {
      localSyncAgain = true;
      return;
    }
    localSyncRunning = true;
    try {
      do {
        localSyncAgain = false;
        await syncLocalAssets();
        const data = normalizeData({ sample: state.sample, page: state.page, preface: state.preface, people: state.people, songs: state.songs, videos: state.videos });
        const res = await localSaveRequest("/__save/state", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data)
        });
        if (!res.ok) {
          let message = "";
          try { const info = await res.json(); message = info && info.error ? String(info.error) : ""; } catch (error) {}
          throw new Error(message || "HTTP " + res.status);
        }
        setEditorStatus("已直接写进网站文件（memories.js）");
      } while (localSyncAgain);
    } catch (error) {
      setEditorStatus("写进网站文件失败：" + (error && error.message ? error.message : "本地保存窗口可能关了") + "；草稿还在浏览器里", true);
    } finally {
      localSyncRunning = false;
    }
  }

  function saveState() {
    if (!canEdit) return false;
    window.clearTimeout(saveTimer);
    saveTimer = 0;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ schema: DATA_SCHEMA, sample: state.sample, page: state.page, preface: state.preface, people: state.people, songs: state.songs, videos: state.videos }));
      if (localSaveReady) {
        setEditorStatus("已保存在浏览器草稿，正在写进网站文件…");
        void saveStateToLocal();
      } else {
        setEditorStatus("已保存在这台电脑的浏览器里");
      }
      return true;
    } catch (error) {
      setEditorStatus("浏览器存储满了，改动还没保存；先导出网站文件包吧", true);
      return false;
    }
  }

  function scheduleSave() {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(saveState, 280);
  }

  function markDirty() {
    if (state.sample) {
      state.sample = false;
      updateSampleTag();
    }
    scheduleSave();
  }

  function setField(entry, key, value) {
    if (value === "") delete entry[key];
    else entry[key] = value;
  }

  function makeEntryHead(entry) {
    const head = make("div", "memory__head");
    if (entry.title) head.appendChild(make("h4", "memory__title", entry.title));
    if (entry.date) head.appendChild(make("time", "memory__date", entry.date));
    return head;
  }

  function openImageViewer(block, trigger) {
    if (!imageViewer || !imageViewerImg) return;
    const src = resolveImageSrc(block.src);
    if (!src) return;
    imageViewerTrigger = trigger || null;
    imageViewerImg.src = src;
    imageViewerImg.alt = block.alt || "";
    const caption = String(block.caption || "").trim();
    imageViewerCaption.textContent = caption;
    imageViewerCaption.hidden = !caption;
    imageViewer.style.width = "";
    imageViewer.hidden = false;
    sizeImageViewer();
    positionImageViewer();
    if (imageViewerClose) imageViewerClose.focus({ preventScroll: true });
  }

  function closeImageViewer(restoreFocus) {
    if (!imageViewer || imageViewer.hidden) return;
    imageViewer.hidden = true;
    imageViewer.dataset.placement = "";
    imageViewer.style.width = "";
    imageViewerImg.removeAttribute("src");
    imageViewerImg.alt = "";
    const back = imageViewerTrigger;
    imageViewerTrigger = null;
    if (restoreFocus !== false && back && back.isConnected) back.focus({ preventScroll: true });
  }

  function sizeImageViewer() {
    if (!imageViewer || imageViewer.hidden || !imageViewerImg) return;
    const nw = imageViewerImg.naturalWidth;
    const nh = imageViewerImg.naturalHeight;
    if (!nw || !nh) return;
    const maxPanel = Math.min(544, window.innerWidth - 24);
    const maxImgW = Math.max(120, maxPanel - 20);
    const maxImgH = Math.min(window.innerHeight * 0.68, 620);
    const scale = Math.min(1, maxImgW / nw, maxImgH / nh);
    const showW = Math.max(1, Math.round(nw * scale));
    const width = Math.max(160, Math.min(maxPanel, showW + 20));
    imageViewer.style.width = width + "px";
  }

  function positionImageViewer() {
    if (!imageViewer || imageViewer.hidden) return;
    const anchor = imageViewerTrigger;
    if (!anchor || !anchor.isConnected) {
      closeImageViewer(false);
      return;
    }
    const rect = anchor.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (!rect.width && !rect.height) {
      closeImageViewer(false);
      return;
    }
    if (rect.bottom < -2 || rect.top > vh + 2 || rect.right < -2 || rect.left > vw + 2) {
      closeImageViewer(false);
      return;
    }
    const gap = 10;
    const margin = 12;
    const pw = imageViewer.offsetWidth;
    const ph = imageViewer.offsetHeight;
    let placement = "below";
    let top = rect.bottom + gap;
    if (top + ph > vh - margin) {
      if (rect.top - gap - ph >= margin) {
        placement = "above";
        top = rect.top - gap - ph;
      } else if (vh - rect.bottom >= rect.top) {
        placement = "below";
        top = Math.min(rect.bottom + gap, vh - margin - ph);
        top = Math.max(margin, top);
      } else {
        placement = "above";
        top = Math.max(margin, rect.top - gap - ph);
      }
    }
    top = Math.max(margin, Math.min(top, vh - margin - ph));
    const center = rect.left + rect.width / 2;
    let left = center - pw / 2;
    left = Math.max(margin, Math.min(left, vw - margin - pw));
    imageViewer.dataset.placement = placement;
    imageViewer.style.left = Math.round(left) + "px";
    imageViewer.style.top = Math.round(top) + "px";
    const arrowX = Math.max(24, Math.min(center - left, pw - 24));
    imageViewer.style.setProperty("--image-arrow-x", Math.round(arrowX) + "px");
  }

  function ordinalText(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function makeOrdinalBadge(n) {
    const badge = make("span", "memory__ordinal", ordinalText(n));
    badge.setAttribute("aria-hidden", "true");
    return badge;
  }

  // 序号按 person.order 标；uncounted 的卡片不标号，也不占号。
  function addDisplayOrdinal(node, n) {
    if (!node) return;
    const badge = makeOrdinalBadge(n);
    if (node.classList.contains("note-pin")) {
      node.appendChild(badge);
    } else if (node.classList.contains("memory--has-image")) {
      const flow = node.querySelector(".memory__flow");
      if (flow) flow.insertBefore(badge, flow.firstChild);
      else node.insertBefore(badge, node.firstChild);
    } else {
      const body = node.querySelector(".memory__body");
      if (body) body.insertBefore(badge, body.firstChild);
      else node.insertBefore(badge, node.firstChild);
    }
  }

  function addEditOrdinal(node, n) {
    const badge = makeOrdinalBadge(n);
    const body = node.querySelector(".memory__edit-body");
    if (body) {
      body.insertBefore(badge, body.firstChild);
      return;
    }
    const tools = node.querySelector(".note-edit__tools");
    if (tools) {
      tools.insertBefore(badge, tools.firstChild);
      return;
    }
    node.insertBefore(badge, node.firstChild);
  }

  function applyEditOrdinals(panel, person) {
    const cardByToken = new Map();
    panel.querySelectorAll(".memory--edit, .note-edit").forEach((node) => {
      if (node.dataset.entry) cardByToken.set("e:" + node.dataset.entry, node);
      else if (node.dataset.note) cardByToken.set("n:" + node.dataset.note, node);
    });
    const hidden = new Set();
    (person.entries || []).forEach((entry) => { if (entry.uncounted === true) hidden.add("e:" + entry.id); });
    (person.notes || []).forEach((note) => { if (note.uncounted === true) hidden.add("n:" + note.id); });
    let ordinal = 0;
    (Array.isArray(person.order) ? person.order : []).forEach((token) => {
      const node = cardByToken.get(token);
      if (!node || hidden.has(token)) return;
      ordinal += 1;
      addEditOrdinal(node, ordinal);
    });
  }

  function renderEntry(entry, personName) {
    const blocks = (Array.isArray(entry.blocks) ? entry.blocks : []).filter((block) =>
      block && ((block.type === "image" || block.type === "video") ? Boolean(block.src) : Boolean(block.text && String(block.text).trim()))
    );
    const imageCount = blocks.filter((block) => block.type === "image").length;
    const hasImage = blocks.some((block) => block.type === "image" || block.type === "video");
    const hasBodyText = blocks.some((block) => block.type === "text");
    const hasHead = Boolean(
      (entry.title && String(entry.title).trim()) ||
      (entry.date && String(entry.date).trim())
    );
    if (!hasImage && !hasBodyText) return null;

    const article = make("article", "memory");
    if (entry.wide) article.classList.add("memory--wide");
    if (hasImage) article.classList.add("memory--has-image");
    if (imageCount > 1) article.classList.add("memory--gallery");
    if (hasImage && !hasHead && !hasBodyText) article.classList.add("memory--image-only");
    if (hasHead || hasBodyText) article.classList.add("memory--has-body");

    const flow = make("div", "memory__flow");
    const makeFigure = (block) => {
      if (block.type === "video") {
        const figure = make("figure", "memory__media memory__media--video");
        const video = document.createElement("video");
        video.className = "memory__video";
        video.src = resolveImageSrc(block.src);
        video.controls = true;
        video.preload = "metadata";
        video.playsInline = true;
        video.addEventListener("loadedmetadata", scheduleMasonry);
        video.addEventListener("play", () => {
          document.querySelectorAll("video").forEach((other) => { if (other !== video && !other.paused) other.pause(); });
        });
        figure.appendChild(video);
        if (block.caption) figure.appendChild(make("figcaption", "memory__caption", block.caption));
        return figure;
      }
      const large = block.large === true;
      const figure = make("figure", "memory__media " + (large ? "memory__media--direct" : "memory__media--preview"));
      const img = document.createElement("img");
      img.src = resolveImageSrc(block.src);
      img.alt = block.alt || "";
      img.loading = "lazy";
      img.decoding = "async";
      img.addEventListener("load", scheduleMasonry);
      img.addEventListener("error", scheduleMasonry);
      if (large) {
        figure.appendChild(img);
      } else {
        const thumb = make("button", "memory__thumb");
        thumb.type = "button";
        thumb.title = "点击查看大图";
        thumb.setAttribute("aria-label", "查看大图：" + (block.alt || block.caption || "图片"));
        thumb.appendChild(img);
        const mark = make("span", "memory__thumb-mark", "看大图");
        mark.setAttribute("aria-hidden", "true");
        thumb.appendChild(mark);
        thumb.addEventListener("click", () => openImageViewer(block, thumb));
        figure.appendChild(thumb);
      }
      if (block.caption) figure.appendChild(make("figcaption", "memory__caption", block.caption));
      return figure;
    };

    if (!hasImage) {
      const body = make("div", "memory__body");
      if (hasHead) body.appendChild(makeEntryHead(entry));
      blocks.forEach((block) => body.appendChild(make("p", "memory__text", block.text)));
      flow.appendChild(body);
    } else {
      if (hasHead) {
        const headBody = make("div", "memory__body memory__body--head");
        headBody.appendChild(makeEntryHead(entry));
        flow.appendChild(headBody);
      }
      let index = 0;
      let leadGalleryUsed = false;
      let textBeforeGallery = false;
      while (index < blocks.length) {
        const block = blocks[index];
        if (block.type === "video") {
          flow.appendChild(makeFigure(block));
          index += 1;
          continue;
        }
        if (block.type === "image") {
          const gallery = make("div", "memory__gallery");
          let groupCount = 0;
          let singleLarge = false;
          while (index < blocks.length && blocks[index].type === "image") {
            if (blocks[index].large === true) singleLarge = true;
            gallery.appendChild(makeFigure(blocks[index]));
            groupCount += 1;
            index += 1;
          }
          if (!leadGalleryUsed && groupCount === 1 && !singleLarge && !textBeforeGallery) {
            gallery.classList.add("memory__gallery--lead");
            leadGalleryUsed = true;
          }
          flow.appendChild(gallery);
          continue;
        }
        const body = make("div", "memory__body memory__body--text");
        body.appendChild(make("p", "memory__text", block.text));
        flow.appendChild(body);
        textBeforeGallery = true;
        index += 1;
      }
    }
    article.appendChild(flow);
    article.setAttribute("aria-label", personName + " · 一段记忆");
    return article;
  }

  function ensureOrder(person) {
    if (!Array.isArray(person.order)) person.order = [];
    return person.order;
  }

  function removeOrderToken(person, token) {
    if (!Array.isArray(person.order)) return;
    const index = person.order.indexOf(token);
    if (index >= 0) person.order.splice(index, 1);
  }

  function clearDragMarks() {
    listEl.querySelectorAll(".is-dragging, .is-drop-before, .is-drop-after").forEach((node) => {
      node.classList.remove("is-dragging", "is-drop-before", "is-drop-after");
    });
  }

  function focusPersonHandle(personId) {
    const card = Array.from(listEl.querySelectorAll(".person-card")).find((node) => node.dataset.person === personId);
    const handle = card && card.querySelector(".drag-handle");
    if (handle) {
      handle.scrollIntoView({ block: "nearest", behavior: "auto" });
      handle.focus();
    }
  }

  function movePerson(dragId, targetId, after) {
    if (dragId === targetId) return false;
    const from = state.people.findIndex((person) => person.id === dragId);
    if (from < 0) return false;
    const [moved] = state.people.splice(from, 1);
    let to = state.people.findIndex((person) => person.id === targetId);
    if (to < 0) {
      state.people.splice(from, 0, moved);
      return false;
    }
    if (after) to += 1;
    if (to === from) {
      state.people.splice(from, 0, moved);
      return false;
    }
    state.people.splice(to, 0, moved);
    return true;
  }

  function makeGripSvg() {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 12 20");
    svg.setAttribute("aria-hidden", "true");
    [[3, 4], [9, 4], [3, 10], [9, 10], [3, 16], [9, 16]].forEach(([cx, cy]) => {
      const dot = document.createElementNS(ns, "circle");
      dot.setAttribute("cx", cx);
      dot.setAttribute("cy", cy);
      dot.setAttribute("r", 1.25);
      dot.setAttribute("fill", "currentColor");
      svg.appendChild(dot);
    });
    return svg;
  }

  function newId(prefix) {
    return prefix + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  }

  function entryHasContent(entry) {
    if (!entry || !Array.isArray(entry.blocks)) return false;
    return entry.blocks.some((block) => (block.type === "image" || block.type === "video") ? Boolean(block.src) : Boolean(block.text && block.text.trim()));
  }

  function attachDrag(card, handle, personId) {
    handle.addEventListener("dragstart", (event) => {
      if (editing || !canEdit) {
        event.preventDefault();
        return;
      }
      dragState = { type: "person", id: personId };
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", personId);
      }
      window.setTimeout(() => {
        if (dragState && dragState.type === "person" && dragState.id === personId) card.classList.add("is-dragging");
      }, 0);
    });

    handle.addEventListener("dragend", () => {
      dragState = null;
      clearDragMarks();
    });

    handle.addEventListener("keydown", (event) => {
      if (editing || !canEdit) return;
      if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
      event.preventDefault();
      const index = state.people.findIndex((person) => person.id === personId);
      if (index < 0) return;
      const next = event.key === "ArrowUp" ? index - 1 : index + 1;
      if (next < 0 || next >= state.people.length) return;
      [state.people[index], state.people[next]] = [state.people[next], state.people[index]];
      markDirty();
      renderAll();
      focusPersonHandle(personId);
    });

    card.addEventListener("dragover", (event) => {
      if (!dragState || dragState.type !== "person" || dragState.id === personId) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      const rect = card.getBoundingClientRect();
      const before = event.clientY < rect.top + rect.height / 2;
      card.classList.toggle("is-drop-before", before);
      card.classList.toggle("is-drop-after", !before);
    });

    card.addEventListener("dragleave", (event) => {
      if (event.relatedTarget && card.contains(event.relatedTarget)) return;
      card.classList.remove("is-drop-before", "is-drop-after");
    });

    card.addEventListener("drop", (event) => {
      if (!dragState || dragState.type !== "person" || dragState.id === personId) return;
      event.preventDefault();
      const rect = card.getBoundingClientRect();
      const after = event.clientY >= rect.top + rect.height / 2;
      const movedId = dragState.id;
      const changed = movePerson(movedId, personId, after);
      dragState = null;
      clearDragMarks();
      if (changed) {
        markDirty();
        renderAll();
        focusPersonHandle(movedId);
      }
    });
  }

  function makeDragHandle(person, card) {
    const handle = make("button", "drag-handle");
    handle.type = "button";
    handle.draggable = true;
    handle.title = "拖动排序（聚焦后也可以按 ↑ ↓）";
    handle.setAttribute("aria-label", "拖动排序：" + displayName(person));
    handle.appendChild(makeGripSvg());
    attachDrag(card, handle, person.id);
    return handle;
  }

  function itemToken(kind, id) {
    return kind === "entry" ? entryToken(id) : noteToken(id);
  }

  function moveItemByStep(personId, kind, id, direction) {
    const person = state.people.find((item) => item.id === personId);
    if (!person || !Array.isArray(person.order)) return false;
    const token = itemToken(kind, id);
    const index = person.order.indexOf(token);
    if (index < 0) return false;
    const next = index + direction;
    if (next < 0 || next >= person.order.length) return false;
    [person.order[index], person.order[next]] = [person.order[next], person.order[index]];
    syncPersonArraysFromOrder(person);
    return true;
  }

  function moveItem(personId, dragKind, dragId, targetKind, targetId, after) {
    const person = state.people.find((item) => item.id === personId);
    if (!person || !Array.isArray(person.order)) return false;
    const dragToken = itemToken(dragKind, dragId);
    const targetToken = itemToken(targetKind, targetId);
    if (dragToken === targetToken) return false;
    const from = person.order.indexOf(dragToken);
    if (from < 0) return false;
    const snapshot = person.order.slice();
    person.order.splice(from, 1);
    let to = person.order.indexOf(targetToken);
    if (to < 0) {
      person.order.splice(from, 0, dragToken);
      return false;
    }
    if (after) to += 1;
    person.order.splice(to, 0, dragToken);
    if (person.order.every((token, index) => token === snapshot[index])) return false;
    syncPersonArraysFromOrder(person);
    return true;
  }

  function focusItemHandle(personId, kind, id) {
    const item = Array.from(listEl.querySelectorAll(".panel-item")).find((node) =>
      node.dataset.person === personId && node.dataset.kind === kind && node.dataset.id === id
    );
    const handle = item && item.querySelector(".item-drag-handle");
    if (handle) {
      handle.scrollIntoView({ block: "nearest", behavior: "auto" });
      handle.focus();
    }
  }

  function attachItemDrag(handle, personId, kind, id) {
    handle.addEventListener("dragstart", (event) => {
      if (editing || !canEdit) {
        event.preventDefault();
        return;
      }
      dragState = { type: "item", personId, kind, id };
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", kind + ":" + id);
      }
      const item = handle.closest(".panel-item");
      window.setTimeout(() => {
        if (dragState && dragState.type === "item" && dragState.personId === personId && dragState.kind === kind && dragState.id === id && item) {
          item.classList.add("is-dragging");
        }
      }, 0);
    });

    handle.addEventListener("dragend", () => {
      dragState = null;
      clearDragMarks();
    });

    handle.addEventListener("keydown", (event) => {
      if (editing || !canEdit) return;
      if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
      event.preventDefault();
      if (!moveItemByStep(personId, kind, id, event.key === "ArrowUp" ? -1 : 1)) return;
      markDirty();
      renderAll();
      focusItemHandle(personId, kind, id);
    });
  }

  function makeItemDragHandle(person, kind, id, label) {
    const handle = make("button", "item-drag-handle");
    handle.type = "button";
    handle.draggable = true;
    handle.title = "拖动排序（聚焦后也可以按 ↑ ↓）";
    handle.setAttribute("aria-label", "拖动排序：" + label);
    handle.appendChild(makeGripSvg());
    attachItemDrag(handle, person.id, kind, id);
    return handle;
  }

  function attachItemDrop(item, personId, kind, id) {
    item.addEventListener("dragover", (event) => {
      if (!dragState || dragState.type !== "item" || dragState.personId !== personId) return;
      if (dragState.kind === kind && dragState.id === id) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      const rect = item.getBoundingClientRect();
      const before = event.clientY < rect.top + rect.height / 2;
      item.classList.toggle("is-drop-before", before);
      item.classList.toggle("is-drop-after", !before);
    });

    item.addEventListener("dragleave", (event) => {
      if (event.relatedTarget && item.contains(event.relatedTarget)) return;
      item.classList.remove("is-drop-before", "is-drop-after");
    });

    item.addEventListener("drop", (event) => {
      if (!dragState || dragState.type !== "item" || dragState.personId !== personId) return;
      if (dragState.kind === kind && dragState.id === id) return;
      event.preventDefault();
      event.stopPropagation();
      const rect = item.getBoundingClientRect();
      const after = event.clientY >= rect.top + rect.height / 2;
      const dragged = dragState;
      const changed = moveItem(personId, dragged.kind, dragged.id, kind, id, after);
      dragState = null;
      clearDragMarks();
      if (changed) {
        markDirty();
        renderAll();
        focusItemHandle(personId, dragged.kind, dragged.id);
      }
    });
  }

  function makeNotePin(person, note) {
    const pin = make("button", "note-pin");
    pin.type = "button";
    pin.dataset.person = person.id;
    pin.dataset.note = note.id;
    pin.setAttribute("aria-haspopup", "dialog");
    pin.setAttribute("aria-controls", "note-popover");
    pin.setAttribute("aria-expanded", "false");
    const title = String(note.title || "").trim();
    if (!title) pin.classList.add("note-pin--untitled");
    pin.setAttribute("aria-label", displayName(person) + " 的批注：" + (title || "无标题"));

    const head = make("span", "note-pin__head");
    const icon = make("span", "note-pin__icon");
    icon.setAttribute("aria-hidden", "true");
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    const path1 = document.createElementNS(ns, "path");
    path1.setAttribute("d", "M4 20h4l10.5-10.5-4-4L4 16v4Z");
    path1.setAttribute("fill", "none");
    path1.setAttribute("stroke", "currentColor");
    path1.setAttribute("stroke-width", "1.8");
    path1.setAttribute("stroke-linejoin", "round");
    const path2 = document.createElementNS(ns, "path");
    path2.setAttribute("d", "m13.8 5.8 4 4");
    path2.setAttribute("fill", "none");
    path2.setAttribute("stroke", "currentColor");
    path2.setAttribute("stroke-width", "1.8");
    path2.setAttribute("stroke-linecap", "round");
    svg.appendChild(path1);
    svg.appendChild(path2);
    icon.appendChild(svg);
    head.appendChild(icon);
    if (note.sample) head.appendChild(make("span", "note-pin__sample", "示例"));
    pin.appendChild(head);
    pin.appendChild(make("span", "note-pin__title", title || "无标题"));
    pin.addEventListener("click", () => toggleNote(person.id, note.id, pin));
    return pin;
  }

  function makePanelItem(person, item) {
    const wrap = make("div", "panel-item");
    wrap.dataset.person = person.id;
    wrap.dataset.kind = item.kind;
    wrap.dataset.id = item.id;
    if (item.wide) wrap.classList.add("panel-item--wide");
    if (item.kind === "note") wrap.classList.add("panel-item--note");
    wrap.appendChild(item.node);
    attachItemDrop(wrap, person.id, item.kind, item.id);
    if (canEdit) {
      wrap.appendChild(makeItemDragHandle(person, item.kind, item.id, item.label));
      wrap.classList.add("has-item-drag");
    }
    return wrap;
  }

  function makePersonTags(person) {
    if (!person.tags || !person.tags.length) return null;
    const list = make("span", "person-card__tags");
    person.tags.forEach((tag) => list.appendChild(make("span", "person-tag", tag)));
    return list;
  }

  let revealObserver = null;

  function initReveal() {
    if (typeof IntersectionObserver !== "function") return;
    revealObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const el = entry.target;
        revealObserver.unobserve(el);
        el.classList.add("is-revealed");
        const clear = () => el.classList.remove("reveal-pending", "is-revealed");
        el.addEventListener("animationend", clear, { once: true });
        window.setTimeout(clear, 1000);
      });
    }, { rootMargin: "0px 0px -6% 0px", threshold: 0.06 });
  }

  function armReveals() {
    if (!revealObserver || editing) return;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    document.querySelectorAll(".section-head, .person-card, .video-group, .site-end__inner").forEach((el) => {
      if (el.dataset.revealArmed) return;
      el.dataset.revealArmed = "1";
      const rect = el.getBoundingClientRect();
      if (rect.top > window.innerHeight * 0.92) {
        el.classList.add("reveal-pending");
        revealObserver.observe(el);
      }
    });
  }

  function animateExpand(el, open, done) {
    if (!el) return;
    if (open === !el.hidden && !el._expandAnim) {
      if (open && done) done();
      return;
    }
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (el._expandAnim) {
      try { el._expandAnim.cancel(); } catch (error) {}
      el._expandAnim = null;
    }
    if (reduce) {
      el.hidden = !open;
      el.style.height = "";
      el.style.overflow = "";
      el.style.opacity = "";
      if (open && done) done();
      return;
    }
    if (open) {
      el.hidden = false;
      el.style.overflow = "hidden";
      const target = el.scrollHeight;
      const anim = el.animate(
        [{ height: "0px", opacity: 0 }, { height: target + "px", opacity: 1 }],
        { duration: 360, easing: "cubic-bezier(0.22, 0.8, 0.25, 1)" }
      );
      el._expandAnim = anim;
      anim.onfinish = () => {
        if (el._expandAnim !== anim) return;
        el._expandAnim = null;
        el.style.overflow = "";
        el.style.height = "";
        el.style.opacity = "";
        if (done) done();
      };
      anim.oncancel = () => { if (el._expandAnim === anim) el._expandAnim = null; };
    } else {
      const start = el.scrollHeight;
      el.style.overflow = "hidden";
      const anim = el.animate(
        [{ height: start + "px", opacity: 1 }, { height: "0px", opacity: 0 }],
        { duration: 240, easing: "cubic-bezier(0.4, 0, 0.2, 1)" }
      );
      el._expandAnim = anim;
      anim.onfinish = () => {
        if (el._expandAnim !== anim) return;
        el._expandAnim = null;
        el.hidden = true;
        el.style.overflow = "";
        el.style.height = "";
        el.style.opacity = "";
        if (done) done();
      };
      anim.oncancel = () => { if (el._expandAnim === anim) el._expandAnim = null; };
    }
  }

  function renderPerson(person, index) {
    const entriesById = new Map((person.entries || []).map((entry) => [entry.id, entry]));
    const notesById = new Map((person.notes || []).map((note) => [note.id, note]));
    const items = [];
    const seen = new Set();
    const tokens = [];
    const addToken = (token) => {
      if (seen.has(token)) return;
      seen.add(token);
      tokens.push(token);
    };
    (Array.isArray(person.order) ? person.order : []).forEach(addToken);
    (person.entries || []).forEach((entry) => addToken(entryToken(entry.id)));
    (person.notes || []).forEach((note) => addToken(noteToken(note.id)));
    tokens.forEach((token) => {
      if (token.slice(0, 2) === "e:") {
        const entry = entriesById.get(token.slice(2));
        if (!entry) return;
        const node = renderEntry(entry, displayName(person));
        if (!node) return;
        items.push({ kind: "entry", id: entry.id, node, wide: Boolean(entry.wide), label: entry.title || "一段记忆", uncounted: entry.uncounted === true });
      } else if (token.slice(0, 2) === "n:") {
        const note = notesById.get(token.slice(2));
        if (!note) return;
        items.push({ kind: "note", id: note.id, node: makeNotePin(person, note), wide: false, label: "批注：" + noteTitleText(note), uncounted: note.uncounted === true });
      }
    });
    let ordinal = 0;
    items.forEach((item) => {
      if (item.uncounted) return;
      ordinal += 1;
      addDisplayOrdinal(item.node, ordinal);
    });
    const hasContent = items.length > 0;
    const isOpen = hasContent && expandedPeople.has(person.id);
    const card = make("section", "person-card glass");
    if (hasContent) {
      card.classList.add("person-card--has-entries", "person-card--has-content");
      if (isOpen) card.classList.add("is-open");
    } else {
      card.classList.add("person-card--empty");
    }
    card.dataset.person = person.id;
    card.setAttribute("aria-label", displayName(person));

    const head = make("header", "person-card__head");
    const titleline = make("div", "person-card__titleline");
    const nameWrap = make("span", "person-card__name-wrap");
    const star = make("span", "person-card__star");
    star.appendChild(makeStar());
    nameWrap.appendChild(star);
    nameWrap.appendChild(make("span", "person-card__name", displayName(person)));

    const side = make("div", "person-card__side");
    let panel = null;

    if (hasContent) {
      const panelId = "person-panel-" + index;
      const heading = make("h3", "person-card__heading");
      const toggle = make("button", "person-card__toggle");
      toggle.type = "button";
      toggle.setAttribute("aria-expanded", isOpen ? "true" : "false");
      toggle.setAttribute("aria-controls", panelId);
      toggle.appendChild(nameWrap);
      const nameTags = makePersonTags(person);
      if (nameTags) toggle.appendChild(nameTags);

      const toggleMeta = make("span", "person-card__toggle-meta");
      const chevron = make("span", "person-card__chevron");
      chevron.setAttribute("aria-hidden", "true");
      const ns = "http://www.w3.org/2000/svg";
      const chevronSvg = document.createElementNS(ns, "svg");
      chevronSvg.setAttribute("viewBox", "0 0 24 24");
      const chevronPath = document.createElementNS(ns, "path");
      chevronPath.setAttribute("d", "m6 9 6 6 6-6");
      chevronPath.setAttribute("fill", "none");
      chevronPath.setAttribute("stroke", "currentColor");
      chevronPath.setAttribute("stroke-width", "1.5");
      chevronPath.setAttribute("stroke-linecap", "round");
      chevronPath.setAttribute("stroke-linejoin", "round");
      chevronSvg.appendChild(chevronPath);
      chevron.appendChild(chevronSvg);
      toggleMeta.appendChild(chevron);
      toggle.appendChild(toggleMeta);

      panel = make("div", "person-card__panel");
      panel.id = panelId;
      panel.hidden = !isOpen;
      const grid = make("div", "memory-grid");
      items.forEach((item) => grid.appendChild(makePanelItem(person, item)));
      panel.appendChild(grid);

      toggle.addEventListener("click", () => {
        const nextOpen = !card.classList.contains("is-open");
        if (!nextOpen && activeNotePerson === person.id) closeNote(false);
        toggle.setAttribute("aria-expanded", nextOpen ? "true" : "false");
        card.classList.toggle("is-open", nextOpen);
        if (nextOpen) expandedPeople.add(person.id);
        else expandedPeople.delete(person.id);
        animateExpand(panel, nextOpen, nextOpen ? scheduleMasonry : null);
        if (nextOpen) scheduleMasonry();
      });

      heading.appendChild(toggle);
      titleline.appendChild(heading);
    } else {
      titleline.appendChild(nameWrap);
      const nameTags = makePersonTags(person);
      if (nameTags) titleline.appendChild(nameTags);
    }

    if (canEdit) side.appendChild(makeDragHandle(person, card));
    if (side.childNodes.length) titleline.appendChild(side);
    head.appendChild(titleline);

    if (person.note) {
      head.appendChild(make("p", "person-card__note", person.note));
    }
    card.appendChild(head);
    if (panel) card.appendChild(panel);
    return card;
  }

  function createInput(className, value, placeholder, onInput) {
    const input = document.createElement("input");
    input.type = "text";
    input.className = "edit-field" + (className ? " " + className : "");
    input.value = value || "";
    input.placeholder = placeholder || "";
    input.autocomplete = "off";
    input.addEventListener("input", () => onInput(input.value));
    return input;
  }

  function createTextarea(value, placeholder, onInput) {
    const area = document.createElement("textarea");
    area.className = "edit-field edit-textarea";
    area.rows = 3;
    area.value = value || "";
    area.placeholder = placeholder || "";
    area.addEventListener("input", () => onInput(area.value));
    return area;
  }

  function labeled(labelText, control, extraClass) {
    const label = make("label", "edit-label" + (extraClass ? " " + extraClass : ""));
    label.appendChild(make("span", "edit-label__text", labelText));
    label.appendChild(control);
    return label;
  }

  function discardBlocksAssets(blocks) {
    (Array.isArray(blocks) ? blocks : []).forEach((block) => {
      if (block && (block.type === "image" || block.type === "video") && block.src) discardAssetIfUnused(block.src);
    });
  }

  function createBlocksEditor(owner, options) {
    const opts = options || {};
    const onChange = opts.onChange || (() => {});
    const container = make("div", "blocks-editor");
    let focusState = null;
    let videoQuality = "720";

    const getBlocks = () => {
      if (!Array.isArray(owner.blocks)) owner.blocks = [];
      return owner.blocks;
    };

    function setBlockStatus(text, isError) {
      setEditorStatus(text, isError);
    }

    function moveBlock(index, delta) {
      const blocks = getBlocks();
      const next = index + delta;
      if (next < 0 || next >= blocks.length) return;
      const moved = blocks.splice(index, 1)[0];
      blocks.splice(next, 0, moved);
      focusState = { index: next, place: "keep" };
      onChange();
      rerender();
    }

    function removeBlock(index) {
      const blocks = getBlocks();
      const removed = blocks.splice(index, 1)[0];
      if (removed && (removed.type === "image" || removed.type === "video") && removed.src) discardAssetIfUnused(removed.src);
      onChange();
      rerender();
    }

    function insertText(index) {
      const blocks = getBlocks();
      blocks.splice(index, 0, { type: "text", text: "" });
      focusState = { index, place: "end" };
      onChange();
      rerender();
    }

    async function uploadImagesAt(fileList, index) {
      const files = Array.from(fileList || []);
      if (!files.length) return;
      const blocks = getBlocks();
      let at = index;
      let added = 0;
      let failed = 0;
      for (const file of files) {
        try {
          setBlockStatus("正在处理图片…");
          const assetPath = await importImageFile(file);
          const block = { type: "image", src: assetPath };
          const name = String(file.name || "").replace(/\.[^.]+$/, "");
          if (name) block.alt = name;
          blocks.splice(at, 0, block);
          at += 1;
          added += 1;
          onChange();
          rerender();
        } catch (error) {
          failed += 1;
        }
      }
      if (added) setBlockStatus("图片已放进草稿（" + added + " 张）；导出网站文件包时会一起带上");
      if (failed) setBlockStatus("有 " + failed + " 张图片没能读进来，换一张试试", true);
    }

    function makeVideoQualitySelect() {
      const select = document.createElement("select");
      select.className = "video-quality-select";
      select.title = "上传视频时压缩到哪一档";
      select.setAttribute("aria-label", "视频压缩清晰度");
      [["720", "720p"], ["480", "480p"], ["360", "360p"]].forEach((item) => {
        const option = document.createElement("option");
        option.value = item[0];
        option.textContent = item[1];
        select.appendChild(option);
      });
      select.value = videoQuality;
      select.addEventListener("change", () => { videoQuality = select.value; });
      return select;
    }

    async function uploadVideosAt(fileList, index) {
      const files = Array.from(fileList || []);
      if (!files.length) return;
      const blocks = getBlocks();
      const quality = videoQuality === "480" ? "480" : "720";
      let at = index;
      let added = 0;
      let failed = 0;
      for (const file of files) {
        try {
          setBlockStatus("正在压缩视频到 " + quality + "p…（越大越慢，先别关页面）");
          const result = await importVideoFile(file, quality);
          const block = { type: "video", src: result.path, quality: result.quality || quality };
          blocks.splice(at, 0, block);
          at += 1;
          added += 1;
          onChange();
          rerender();
          setBlockStatus(result.compressed
            ? "视频已压缩到 " + quality + "p 并放进草稿（" + formatBytes(result.originalBytes) + " → " + formatBytes(result.bytes) + "）；导出网站文件包时会一起带上"
            : "视频已放进草稿（没连上本地保存服务，所以这次没有压缩）；导出网站文件包时会一起带上");
        } catch (error) {
          failed += 1;
          setBlockStatus("这个视频没能处理：" + (error && error.message ? error.message : "换一个试试"), true);
        }
      }
      if (failed && added) setBlockStatus("有 " + failed + " 个视频没能处理，其余已经放好", true);
    }

    function makeFileInput(onFiles, accept, multiple) {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = accept || "image/*";
      input.multiple = multiple !== false;
      input.hidden = true;
      input.addEventListener("change", () => {
        const files = Array.from(input.files || []);
        input.value = "";
        onFiles(files);
      });
      return input;
    }

    function renderTextBlock(block, index, blocks) {
      const wrap = make("div", "blocks-block blocks-block--text");
      wrap.dataset.blockIndex = String(index);
      const head = make("div", "blocks-block__head");
      head.appendChild(make("span", "blocks-block__label", "文字"));
      const tools = make("div", "blocks-block__tools");
      const upBtn = make("button", "tiny-btn", "上移");
      upBtn.type = "button";
      upBtn.disabled = index <= 0;
      upBtn.addEventListener("click", () => moveBlock(index, -1));
      tools.appendChild(upBtn);
      const downBtn = make("button", "tiny-btn", "下移");
      downBtn.type = "button";
      downBtn.disabled = index >= blocks.length - 1;
      downBtn.addEventListener("click", () => moveBlock(index, 1));
      tools.appendChild(downBtn);
      const delBtn = make("button", "tiny-btn tiny-btn--del", "删掉");
      delBtn.type = "button";
      delBtn.addEventListener("click", () => removeBlock(index));
      tools.appendChild(delBtn);
      head.appendChild(tools);
      wrap.appendChild(head);

      const area = createTextarea(block.text || "", "写点什么…", (value) => {
        block.text = value;
        onChange();
      });
      area.classList.add("blocks-text");
      area.rows = 3;
      wrap.appendChild(area);

      const insert = make("div", "blocks-block__insert");
      const splitBtn = make("button", "tiny-btn", "在光标处插图");
      splitBtn.type = "button";
      wrap.appendChild(insert);

      let pendingSplit = null;
      const splitPicker = makeFileInput(async (files) => {
        const file = files[0];
        if (!file || !pendingSplit) return;
        const split = pendingSplit;
        pendingSplit = null;
        const pos = Math.max(0, Math.min(split.pos, split.text.length));
        try {
          setBlockStatus("正在处理图片…");
          const assetPath = await importImageFile(file);
          const list = getBlocks();
          if (list[split.index] !== block) return;
          const before = split.text.slice(0, pos);
          const after = split.text.slice(pos);
          const replacement = [];
          if (before) replacement.push({ type: "text", text: before });
          const imgBlock = { type: "image", src: assetPath };
          const name = String(file.name || "").replace(/\.[^.]+$/, "");
          if (name) imgBlock.alt = name;
          replacement.push(imgBlock);
          if (after) replacement.push({ type: "text", text: after });
          list.splice(split.index, 1, ...replacement);
          focusState = after ? { index: split.index + replacement.length - 1, place: "start" } : null;
          onChange();
          rerender();
          setBlockStatus("图片已放进草稿；导出网站文件包时会一起带上");
        } catch (error) {
          setBlockStatus("这张图片没能读进来，换一张试试", true);
        }
      });
      splitBtn.addEventListener("click", () => {
        pendingSplit = {
          index,
          pos: area.selectionStart == null ? (block.text || "").length : area.selectionStart,
          text: block.text || ""
        };
        splitPicker.value = "";
        splitPicker.click();
      });
      insert.appendChild(splitBtn);

      const addText = make("button", "tiny-btn", "后面加文字");
      addText.type = "button";
      addText.addEventListener("click", () => insertText(index + 1));
      insert.appendChild(addText);

      const addImg = make("button", "tiny-btn", "后面加图片");
      addImg.type = "button";
      const tailPicker = makeFileInput((files) => uploadImagesAt(files, index + 1));
      addImg.addEventListener("click", () => tailPicker.click());
      insert.append(addImg, splitPicker, tailPicker);
      wrap.appendChild(insert);
      return wrap;
    }

    function renderImageBlock(block, index, blocks) {
      const wrap = make("div", "blocks-block blocks-block--image");
      wrap.dataset.blockIndex = String(index);
      const head = make("div", "blocks-block__head");
      head.appendChild(make("span", "blocks-block__label", "图片"));
      const tools = make("div", "blocks-block__tools");
      const upBtn = make("button", "tiny-btn", "上移");
      upBtn.type = "button";
      upBtn.disabled = index <= 0;
      upBtn.addEventListener("click", () => moveBlock(index, -1));
      tools.appendChild(upBtn);
      const downBtn = make("button", "tiny-btn", "下移");
      downBtn.type = "button";
      downBtn.disabled = index >= blocks.length - 1;
      downBtn.addEventListener("click", () => moveBlock(index, 1));
      tools.appendChild(downBtn);
      const delBtn = make("button", "tiny-btn tiny-btn--del", "删掉");
      delBtn.type = "button";
      delBtn.addEventListener("click", () => removeBlock(index));
      tools.appendChild(delBtn);
      head.appendChild(tools);
      wrap.appendChild(head);

      if (block.src) {
        const img = document.createElement("img");
        img.className = "blocks-image__preview";
        img.src = resolveImageSrc(block.src);
        img.alt = block.alt || "";
        wrap.appendChild(img);
      } else {
        wrap.appendChild(make("div", "memory__edit-noimg", "还没有图片"));
      }

      const fields = make("div", "blocks-image__fields");
      fields.appendChild(labeled("图片说明", createInput("", block.alt, "不写也行；图片加载失败时会显示它", (value) => {
        setField(block, "alt", value);
        onChange();
      })));
      fields.appendChild(labeled("图下小字", createInput("", block.caption, "图片下面的一行小字（可留空）", (value) => {
        setField(block, "caption", value);
        onChange();
      })));
      wrap.appendChild(fields);

      const modeLabel = make("label", "edit-check blocks-image__mode");
      const modeCheck = document.createElement("input");
      modeCheck.type = "checkbox";
      modeCheck.checked = block.large === true;
      modeCheck.title = "不勾：小预览，点开看大图；勾上：原图直显，不缩成小预览";
      modeCheck.addEventListener("change", () => {
        if (modeCheck.checked) block.large = true;
        else delete block.large;
        onChange();
      });
      modeLabel.appendChild(modeCheck);
      modeLabel.appendChild(document.createTextNode("原图直显（不缩成小预览）"));
      wrap.appendChild(modeLabel);

      const insert = make("div", "blocks-block__insert");
      const addText = make("button", "tiny-btn", "后面加文字");
      addText.type = "button";
      addText.addEventListener("click", () => insertText(index + 1));
      insert.appendChild(addText);

      const addImg = make("button", "tiny-btn", "后面加图片");
      addImg.type = "button";
      const tailPicker = makeFileInput((files) => uploadImagesAt(files, index + 1));
      addImg.addEventListener("click", () => tailPicker.click());
      insert.appendChild(addImg);

      const replaceBtn = make("button", "tiny-btn", "换一张图片");
      replaceBtn.type = "button";
      const replacePicker = makeFileInput(async (files) => {
        const file = files[0];
        if (!file) return;
        try {
          setBlockStatus("正在处理图片…");
          const previous = block.src;
          const assetPath = await importImageFile(file);
          block.src = assetPath;
          if (!block.alt) {
            const name = String(file.name || "").replace(/\.[^.]+$/, "");
            if (name) block.alt = name;
          }
          if (previous && previous !== assetPath) discardAssetIfUnused(previous);
          onChange();
          rerender();
          setBlockStatus("图片已放进草稿；导出网站文件包时会一起带上");
        } catch (error) {
          setBlockStatus("这张图片没能读进来，换一张试试", true);
        }
      });
      replaceBtn.addEventListener("click", () => replacePicker.click());
      insert.append(replaceBtn, tailPicker, replacePicker);
      wrap.appendChild(insert);
      return wrap;
    }

    function renderVideoBlock(block, index, blocks) {
      const wrap = make("div", "blocks-block blocks-block--video");
      wrap.dataset.blockIndex = String(index);
      const head = make("div", "blocks-block__head");
      head.appendChild(make("span", "blocks-block__label", "视频" + (block.quality ? " · " + block.quality + "p" : "")));
      const tools = make("div", "blocks-block__tools");
      const upBtn = make("button", "tiny-btn", "上移");
      upBtn.type = "button";
      upBtn.disabled = index <= 0;
      upBtn.addEventListener("click", () => moveBlock(index, -1));
      tools.appendChild(upBtn);
      const downBtn = make("button", "tiny-btn", "下移");
      downBtn.type = "button";
      downBtn.disabled = index >= blocks.length - 1;
      downBtn.addEventListener("click", () => moveBlock(index, 1));
      tools.appendChild(downBtn);
      const delBtn = make("button", "tiny-btn tiny-btn--del", "删掉");
      delBtn.type = "button";
      delBtn.addEventListener("click", () => removeBlock(index));
      tools.appendChild(delBtn);
      head.appendChild(tools);
      wrap.appendChild(head);

      if (block.src) {
        const video = document.createElement("video");
        video.className = "blocks-video__preview";
        video.src = resolveImageSrc(block.src);
        video.controls = true;
        video.preload = "metadata";
        video.playsInline = true;
        wrap.appendChild(video);
      } else {
        wrap.appendChild(make("div", "memory__edit-noimg", "还没有视频"));
      }

      const fields = make("div", "blocks-image__fields");
      fields.appendChild(labeled("视频下小字", createInput("", block.caption, "视频下面的一行小字（可留空）", (value) => {
        setField(block, "caption", value);
        onChange();
      })));
      wrap.appendChild(fields);

      const insert = make("div", "blocks-block__insert");
      const addText = make("button", "tiny-btn", "后面加文字");
      addText.type = "button";
      addText.addEventListener("click", () => insertText(index + 1));
      insert.appendChild(addText);
      const addImg = make("button", "tiny-btn", "后面加图片");
      addImg.type = "button";
      const tailImgPicker = makeFileInput((files) => uploadImagesAt(files, index + 1));
      addImg.addEventListener("click", () => tailImgPicker.click());
      insert.appendChild(addImg);

      const replaceBtn = make("button", "tiny-btn", "换一个视频");
      replaceBtn.type = "button";
      const replacePicker = makeFileInput(async (files) => {
        const file = files[0];
        if (!file) return;
        try {
          setBlockStatus("正在压缩视频到 " + videoQuality + "p…（越大越慢，先别关页面）");
          const result = await importVideoFile(file, videoQuality);
          const previous = block.src;
          block.src = result.path;
          block.quality = result.quality || videoQuality;
          if (previous && previous !== result.path) discardAssetIfUnused(previous);
          onChange();
          rerender();
          setBlockStatus(result.compressed
            ? "视频已压缩到 " + (result.quality || videoQuality) + "p 并换好（" + formatBytes(result.originalBytes) + " → " + formatBytes(result.bytes) + "）；导出网站文件包时会一起带上"
            : "视频已放进草稿（未压缩）；导出网站文件包时会一起带上");
        } catch (error) {
          setBlockStatus("这个视频没能换好：" + (error && error.message ? error.message : "换一个试试"), true);
        }
      }, "video/*", false);
      replaceBtn.addEventListener("click", () => replacePicker.click());
      insert.append(replaceBtn, tailImgPicker, replacePicker);
      wrap.appendChild(insert);
      return wrap;
    }

    function rerender() {
      container.textContent = "";
      const blocks = getBlocks();
      const focus = focusState;
      focusState = null;

      if (!blocks.length) {
        const empty = make("div", "blocks-editor__empty");
        empty.appendChild(make("p", "blocks-editor__empty-text", opts.emptyText || "还没有内容。文字和图片可以按任意顺序排。"));
        const actions = make("div", "blocks-editor__empty-actions");
        const addTextBtn = make("button", "tiny-btn", "＋ 文字");
        addTextBtn.type = "button";
        addTextBtn.addEventListener("click", () => insertText(0));
        actions.appendChild(addTextBtn);
        const addImgBtn = make("button", "tiny-btn", "＋ 图片");
        addImgBtn.type = "button";
        const picker = makeFileInput((files) => uploadImagesAt(files, 0));
        addImgBtn.addEventListener("click", () => picker.click());
        const addVideoBtn = make("button", "tiny-btn", "＋ 视频");
        addVideoBtn.type = "button";
        const videoPicker = makeFileInput((files) => uploadVideosAt(files, 0), "video/*");
        addVideoBtn.addEventListener("click", () => videoPicker.click());
        const qualitySelect = makeVideoQualitySelect();
        actions.append(addImgBtn, picker, addVideoBtn, qualitySelect, videoPicker);
        empty.appendChild(actions);
        container.appendChild(empty);
        return;
      }

      blocks.forEach((block, index) => {
        if (block.type === "image") container.appendChild(renderImageBlock(block, index, blocks));
        else if (block.type === "video") container.appendChild(renderVideoBlock(block, index, blocks));
        else container.appendChild(renderTextBlock(block, index, blocks));
      });

      const tail = make("div", "blocks-editor__tail");
      const tailText = make("button", "tiny-btn", "＋ 文字");
      tailText.type = "button";
      tailText.addEventListener("click", () => insertText(blocks.length));
      tail.appendChild(tailText);
      const tailImg = make("button", "tiny-btn", "＋ 图片");
      tailImg.type = "button";
      const tailPicker = makeFileInput((files) => uploadImagesAt(files, getBlocks().length));
      tailImg.addEventListener("click", () => tailPicker.click());
      const tailVideo = make("button", "tiny-btn", "＋ 视频");
      tailVideo.type = "button";
      const tailVideoPicker = makeFileInput((files) => uploadVideosAt(files, getBlocks().length), "video/*");
      tailVideo.addEventListener("click", () => tailVideoPicker.click());
      const tailQuality = makeVideoQualitySelect();
      tail.append(tailImg, tailPicker, tailVideo, tailQuality, tailVideoPicker);
      container.appendChild(tail);

      if (focus && focus.index != null) {
        const blockEl = container.querySelector('.blocks-block[data-block-index="' + focus.index + '"]');
        const area = blockEl && blockEl.querySelector("textarea.blocks-text");
        if (area) {
          area.focus();
          if (focus.place === "end") area.selectionStart = area.selectionEnd = area.value.length;
          else if (focus.place === "start") area.selectionStart = area.selectionEnd = 0;
        }
      }
    }

    const hasFileDrag = (event) => {
      const types = event.dataTransfer && event.dataTransfer.types;
      return Boolean(types && Array.from(types).includes("Files"));
    };
    container.addEventListener("dragover", (event) => {
      if (!hasFileDrag(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
      container.classList.add("is-over");
    });
    container.addEventListener("dragleave", (event) => {
      if (event.relatedTarget && container.contains(event.relatedTarget)) return;
      container.classList.remove("is-over");
    });
    container.addEventListener("drop", (event) => {
      if (!hasFileDrag(event)) return;
      event.preventDefault();
      container.classList.remove("is-over");
      const files = Array.from((event.dataTransfer && event.dataTransfer.files) || []);
      const images = files.filter((file) => String(file.type || "").toLowerCase().startsWith("image/") || /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(String(file.name || "")));
      if (!images.length) {
        setBlockStatus("拖进来的不是图片；图片收 png / jpg / webp / gif / svg", true);
        return;
      }
      void uploadImagesAt(images, getBlocks().length);
    });

    rerender();
    container.refreshBlocksEditor = rerender;
    return container;
  }

  function renderEditEntry(person, personIndex, entry, entryIndex) {
    const card = make("article", "memory memory--edit");
    card.dataset.entry = entry.id;
    if (entry.wide) card.classList.add("memory--wide");

    const body = make("div", "memory__edit-body");
    const row = make("div", "edit-row");
    row.appendChild(labeled("标题", createInput("edit-title", entry.title, "标题（可留空）", (value) => {
      setField(entry, "title", value);
      markDirty();
    }), "edit-label--grow"));
    row.appendChild(labeled("日期", createInput("edit-date", entry.date, "如 2025.06", (value) => {
      setField(entry, "date", value);
      markDirty();
    }), "edit-label--date"));
    body.appendChild(row);

    const blocksWrap = make("div", "memory__edit-blocks");
    blocksWrap.appendChild(make("div", "edit-label__text", "内容（文字和图片按顺序排）"));
    blocksWrap.appendChild(createBlocksEditor(entry, {
      onChange: () => markDirty(),
      emptyText: "还没有内容。点下面的按钮加一段文字或一张图片；加进来以后可以任意调顺序，把图片插在文字中间。"
    }));
    body.appendChild(blocksWrap);

    const foot = make("div", "memory__edit-foot");
    const opts = make("div", "memory__edit-opts");
    const wideLabel = make("label", "edit-check");
    const check = document.createElement("input");
    check.type = "checkbox";
    check.checked = Boolean(entry.wide);
    check.addEventListener("change", () => {
      if (check.checked) entry.wide = true;
      else delete entry.wide;
      card.classList.toggle("memory--wide", check.checked);
      markDirty();
    });
    wideLabel.appendChild(check);
    wideLabel.appendChild(document.createTextNode("占整行"));
    opts.appendChild(wideLabel);

    const ordinalLabel = make("label", "edit-check");
    const ordinalCheck = document.createElement("input");
    ordinalCheck.type = "checkbox";
    ordinalCheck.checked = entry.uncounted !== true;
    ordinalCheck.title = "关掉后这张卡片不标序号，也不占序号";
    ordinalCheck.addEventListener("change", () => {
      if (ordinalCheck.checked) delete entry.uncounted;
      else entry.uncounted = true;
      markDirty();
      renderAll();
    });
    ordinalLabel.title = ordinalCheck.title;
    ordinalLabel.appendChild(ordinalCheck);
    ordinalLabel.appendChild(document.createTextNode("显示序号"));
    opts.appendChild(ordinalLabel);
    foot.appendChild(opts);

    const tools = make("div", "memory__edit-tools");
    const orderPos = ensureOrder(person).indexOf(entryToken(entry.id));
    const upBtn = make("button", "tiny-btn", "上移");
    upBtn.type = "button";
    upBtn.disabled = orderPos <= 0;
    upBtn.addEventListener("click", () => {
      if (!moveItemByStep(person.id, "entry", entry.id, -1)) return;
      markDirty();
      renderAll();
      focusEntryTitle(person.id, entry.id);
    });
    tools.appendChild(upBtn);

    const downBtn = make("button", "tiny-btn", "下移");
    downBtn.type = "button";
    downBtn.disabled = orderPos < 0 || orderPos >= person.order.length - 1;
    downBtn.addEventListener("click", () => {
      if (!moveItemByStep(person.id, "entry", entry.id, 1)) return;
      markDirty();
      renderAll();
      focusEntryTitle(person.id, entry.id);
    });
    tools.appendChild(downBtn);

    const delBtn = make("button", "tiny-btn tiny-btn--del", "删掉这张");
    delBtn.type = "button";
    delBtn.addEventListener("click", () => {
      if (!window.confirm("删掉这张卡片？")) return;
      const blocks = entry.blocks;
      person.entries.splice(entryIndex, 1);
      removeOrderToken(person, entryToken(entry.id));
      syncPersonArraysFromOrder(person);
      discardBlocksAssets(blocks);
      markDirty();
      renderAll();
    });
    tools.appendChild(delBtn);
    foot.appendChild(tools);
    body.appendChild(foot);

    card.appendChild(body);
    return card;
  }

  function renderEditPerson(person, personIndex) {
    const card = make("section", "person-card person-card--edit glass");
    card.dataset.person = person.id;
    card.setAttribute("aria-label", "编辑 " + displayName(person));
    const isOpen = expandedPeople.has(person.id);
    if (isOpen) card.classList.add("is-open");

    const head = make("header", "person-card__head");
    const line = make("div", "person-card__edit-line");
    const idBox = make("div", "person-card__edit-id");
    const star = make("span", "person-card__star");
    star.appendChild(makeStar());
    idBox.appendChild(star);
    const nameInput = createInput("edit-name", person.name, "这个人的名字", (value) => {
      person.name = value;
      markDirty();
    });
    nameInput.setAttribute("aria-label", "名字");
    idBox.appendChild(nameInput);
    line.appendChild(idBox);

    const editActions = make("div", "person-card__edit-actions");
    const foldBtn = make("button", "tiny-btn person-card__fold", isOpen ? "收起" : "展开");
    foldBtn.type = "button";
    foldBtn.setAttribute("aria-expanded", isOpen ? "true" : "false");
    foldBtn.setAttribute("aria-label", (isOpen ? "收起" : "展开") + " " + displayName(person) + " 的编辑");
    editActions.appendChild(foldBtn);
    const upPerson = make("button", "tiny-btn", "上移");
    upPerson.type = "button";
    upPerson.disabled = personIndex === 0;
    upPerson.setAttribute("aria-label", "上移 " + displayName(person));
    upPerson.addEventListener("click", () => {
      if (personIndex <= 0) return;
      [state.people[personIndex - 1], state.people[personIndex]] = [state.people[personIndex], state.people[personIndex - 1]];
      markDirty();
      renderAll();
      focusPersonEditName(person.id);
    });
    editActions.appendChild(upPerson);

    const downPerson = make("button", "tiny-btn", "下移");
    downPerson.type = "button";
    downPerson.disabled = personIndex === state.people.length - 1;
    downPerson.setAttribute("aria-label", "下移 " + displayName(person));
    downPerson.addEventListener("click", () => {
      if (personIndex >= state.people.length - 1) return;
      [state.people[personIndex + 1], state.people[personIndex]] = [state.people[personIndex], state.people[personIndex + 1]];
      markDirty();
      renderAll();
      focusPersonEditName(person.id);
    });
    editActions.appendChild(downPerson);

    const delPerson = make("button", "tiny-btn tiny-btn--del", "删除人物");
    delPerson.type = "button";
    delPerson.addEventListener("click", () => {
      if (!window.confirm("删掉「" + displayName(person) + "」和这里的全部卡片？")) return;
      state.people.splice(personIndex, 1);
      markDirty();
      renderAll();
    });
    editActions.appendChild(delPerson);
    line.appendChild(editActions);
    head.appendChild(line);
    card.appendChild(head);

    const panel = make("div", "person-card__edit-panel");
    panel.hidden = !isOpen;

    const noteInput = createInput("edit-note", person.note, "名字下面的一行小字（可留空）", (value) => {
      person.note = value;
      markDirty();
    });
    noteInput.setAttribute("aria-label", "一行小字");
    panel.appendChild(labeled("一行小字", noteInput, "edit-label--grow"));

    const tagsInput = createInput("edit-tags", (person.tags || []).join("、"), "用逗号或顿号隔开，比如：画画、旧识、很温柔", (value) => {
      person.tags = normalizeTags(value);
      markDirty();
    });
    tagsInput.setAttribute("aria-label", "人物标签");
    panel.appendChild(labeled("标签", tagsInput, "edit-label--grow"));

    foldBtn.addEventListener("click", () => {
      const nextOpen = panel.hidden;
      panel.hidden = !nextOpen;
      card.classList.toggle("is-open", nextOpen);
      foldBtn.setAttribute("aria-expanded", nextOpen ? "true" : "false");
      foldBtn.textContent = nextOpen ? "收起" : "展开";
      foldBtn.setAttribute("aria-label", (nextOpen ? "收起" : "展开") + " " + displayName(person) + " 的编辑");
      if (nextOpen) expandedPeople.add(person.id);
      else expandedPeople.delete(person.id);
    });

    if (person.entries.length) {
      const grid = make("div", "memory-grid");
      person.entries.forEach((entry, entryIndex) => {
        grid.appendChild(renderEditEntry(person, personIndex, entry, entryIndex));
      });
      panel.appendChild(grid);
    }

    const addEntry = make("button", "add-entry-btn", "＋ 添加一张卡片");
    addEntry.type = "button";
    addEntry.addEventListener("click", () => {
      const entry = { id: newId("e"), blocks: [] };
      person.entries.push(entry);
      ensureOrder(person).push(entryToken(entry.id));
      markDirty();
      renderAll();
      focusLastEntry(person.id);
    });
    const addWrap = make("div", "person-card__add");
    addWrap.appendChild(addEntry);
    panel.appendChild(addWrap);
    panel.appendChild(renderPersonNotesEditor(person));
    applyEditOrdinals(panel, person);
    card.appendChild(panel);
    return card;
  }


  function focusPersonEditName(personId) {
    const card = Array.from(listEl.querySelectorAll(".person-card")).find((node) => node.dataset.person === personId);
    const input = card && card.querySelector(".edit-name");
    if (input) {
      input.scrollIntoView({ block: "nearest", behavior: "auto" });
      input.focus();
    }
  }

  function focusEntryTitle(personId, entryId) {
    const owner = Array.from(listEl.querySelectorAll(".person-card")).find((node) => node.dataset.person === personId);
    const card = owner && Array.from(owner.querySelectorAll(".memory--edit")).find((node) => node.dataset.entry === entryId);
    const input = card && card.querySelector(".edit-title");
    if (input) {
      input.scrollIntoView({ block: "nearest", behavior: "auto" });
      input.focus();
    }
  }

  function safeLink(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    if (/^https?:\/\//i.test(raw)) return raw;
    if (/^(\.\.?\/|\/|assets\/)/i.test(raw)) return raw;
    if (/^[^\s/:]+\.[a-z]{2,}(\/[^\s]*)?$/i.test(raw)) return "https://" + raw;
    return "";
  }

  function safeAudio(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    if (/^(https?:|data:audio\/)/i.test(raw)) return raw;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(raw)) return raw;
    return "";
  }

  function safeImage(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    if (/^(https?:\/\/|data:image\/|data:video\/)/i.test(raw)) return raw;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(raw)) return raw;
    return "";
  }

  function resolveImageSrc(value) {
    const raw = safeImage(value);
    if (!raw) return "";
    const pending = pendingAssets.get(raw);
    return pending ? pending.url : raw;
  }

  function imageExtFromType(type) {
    const mime = String(type || "").toLowerCase();
    if (mime.includes("jpeg") || mime.includes("jpg")) return "jpg";
    if (mime.includes("png")) return "png";
    if (mime.includes("webp")) return "webp";
    if (mime.includes("gif")) return "gif";
    if (mime.includes("svg")) return "svg";
    if (mime.includes("avif")) return "avif";
    return "img";
  }

  function audioExtFromFile(file) {
    const name = String((file && file.name) || "");
    const match = /\.([a-z0-9]{2,5})$/i.exec(name);
    if (match) {
      const ext = match[1].toLowerCase();
      if (["mp3", "flac", "wav", "m4a", "ogg", "aac", "opus", "weba", "webm"].includes(ext)) return ext;
    }
    const type = String((file && file.type) || "").toLowerCase();
    if (type.includes("mpeg")) return "mp3";
    if (type.includes("flac")) return "flac";
    if (type.includes("wav")) return "wav";
    if (type.includes("mp4") || type.includes("m4a")) return "m4a";
    if (type.includes("ogg")) return "ogg";
    if (type.includes("aac")) return "aac";
    if (type.includes("opus")) return "opus";
    if (type.includes("webm")) return "webm";
    return "";
  }

  function isAudioFile(file) {
    const type = String((file && file.type) || "").toLowerCase();
    return type.startsWith("audio/") || Boolean(audioExtFromFile(file));
  }

  function audioPathForFile(file) {
    const ext = audioExtFromFile(file) || "mp3";
    let base = String((file && file.name) || "").replace(/\.[^.]+$/, "").trim();
    base = base.replace(/[\\/:*?"<>|\s]+/g, "-").replace(/-+/g, "-").replace(/^[-.]+|[-.]+$/g, "").slice(0, 60);
    if (!base) base = "music-" + Date.now().toString(36);
    const used = new Set(state.songs.map((song) => String(song.audio || "").trim()));
    let path = AUDIO_DIR + base + "." + ext;
    let n = 2;
    while (pendingAssets.has(path) || used.has(path)) {
      path = AUDIO_DIR + base + "-" + n + "." + ext;
      n += 1;
    }
    return path;
  }

  function resolveAudioSrc(value) {
    const raw = safeAudio(value);
    if (!raw) return "";
    const pending = pendingAssets.get(raw);
    return pending ? pending.url : raw;
  }

  function openAssetStore() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        reject(new Error("indexedDB unavailable"));
        return;
      }
      const request = window.indexedDB.open(ASSET_DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(ASSET_STORE_NAME)) {
          db.createObjectStore(ASSET_STORE_NAME, { keyPath: "path" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("asset db open failed"));
    });
  }

  async function idbGetAllAssets() {
    const db = await openAssetStore();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(ASSET_STORE_NAME, "readonly");
      const req = tx.objectStore(ASSET_STORE_NAME).getAll();
      req.onsuccess = () => { db.close(); resolve(req.result || []); };
      req.onerror = () => { db.close(); reject(req.error || new Error("asset read failed")); };
    });
  }

  async function idbPutAsset(record) {
    const db = await openAssetStore();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(ASSET_STORE_NAME, "readwrite");
      tx.objectStore(ASSET_STORE_NAME).put(record);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error || new Error("asset save failed")); };
      tx.onabort = () => { db.close(); reject(tx.error || new Error("asset save aborted")); };
    });
  }

  async function idbDeleteAsset(path) {
    const db = await openAssetStore();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(ASSET_STORE_NAME, "readwrite");
      tx.objectStore(ASSET_STORE_NAME).delete(path);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error || new Error("asset delete failed")); };
      tx.onabort = () => { db.close(); reject(tx.error || new Error("asset delete aborted")); };
    });
  }

  async function idbClearAssets() {
    const db = await openAssetStore();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(ASSET_STORE_NAME, "readwrite");
      tx.objectStore(ASSET_STORE_NAME).clear();
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error || new Error("asset clear failed")); };
      tx.onabort = () => { db.close(); reject(tx.error || new Error("asset clear aborted")); };
    });
  }

  async function putPendingAsset(blob) {
    const ext = imageExtFromType(blob.type);
    const path = ASSET_DIR + newId("img") + "." + ext;
    const record = {
      path,
      blob,
      type: blob.type || "image/" + ext,
      updated: Date.now()
    };
    await idbPutAsset(record);
    const url = URL.createObjectURL(blob);
    pendingAssets.set(path, { blob, url });
    return path;
  }

  async function importImageFile(file) {
    const blob = await compressImage(file);
    return putPendingAsset(blob);
  }

  function formatBytes(n) {
    const value = Number(n) || 0;
    if (value >= 1048576) return (value / 1048576).toFixed(1) + " MB";
    if (value >= 1024) return Math.round(value / 1024) + " KB";
    return value + " B";
  }

  function videoExtFromFile(file) {
    const name = String((file && file.name) || "");
    const match = /\.([a-z0-9]{2,5})$/i.exec(name);
    if (match) {
      const ext = match[1].toLowerCase();
      if (["mp4", "m4v", "webm", "mov", "mkv", "avi", "ogv"].includes(ext)) return ext;
    }
    const type = String((file && file.type) || "").toLowerCase();
    if (type.includes("mp4")) return "mp4";
    if (type.includes("webm")) return "webm";
    if (type.includes("quicktime")) return "mov";
    return "mp4";
  }

  function isVideoFile(file) {
    const type = String((file && file.type) || "").toLowerCase();
    return type.startsWith("video/") || /\.(mp4|m4v|webm|mov|mkv|avi|ogv)$/i.test(String((file && file.name) || ""));
  }

  function videoPathForFile(file) {
    const ext = videoExtFromFile(file) || "mp4";
    let base = String((file && file.name) || "").replace(/\.[^.]+$/, "").trim();
    base = base.replace(/[\\/:*?"<>|\s]+/g, "-").replace(/-+/g, "-").replace(/^[-.]+|[-.]+$/g, "").slice(0, 48);
    if (!base) base = "video-" + Date.now().toString(36);
    const used = new Set();
    pendingAssets.forEach((value, key) => used.add(key));
    state.people.forEach((person) => {
      (person.entries || []).forEach((entry) => (entry.blocks || []).forEach((block) => {
        if (block && block.type === "video" && block.src) used.add(String(block.src));
      }));
      (person.notes || []).forEach((note) => (note.blocks || []).forEach((block) => {
        if (block && block.type === "video" && block.src) used.add(String(block.src));
      }));
    });
    let path = VIDEO_DIR + base + "." + ext;
    let n = 2;
    while (used.has(path)) { path = VIDEO_DIR + base + "-" + n + "." + ext; n += 1; }
    return path;
  }

  async function putVideoBlob(path, blob) {
    const type = blob.type || "video/mp4";
    const record = { path, blob, type, updated: Date.now() };
    await idbPutAsset(record);
    const previous = pendingAssets.get(path);
    if (previous && previous.url) URL.revokeObjectURL(previous.url);
    pendingAssets.set(path, { blob, url: URL.createObjectURL(blob) });
    return path;
  }

  async function importVideoFile(file, quality) {
    if (!isVideoFile(file)) throw new Error("不是视频文件");
    const maxSide = quality === "360" ? "360" : (quality === "480" ? "480" : "720");
    if (localSaveReady) {
      let res;
      try {
        res = await localSaveRequest("/__save/video?name=" + encodeURIComponent(file.name || "video.mp4") + "&quality=" + maxSide, {
          method: "POST",
          headers: { "Content-Type": file.type || "application/octet-stream" },
          body: file
        });
      } catch (error) {
        throw new Error("没连上本地保存窗口，视频没能送过去压缩");
      }
      if (!res.ok) {
        let message = "";
        try { const info = await res.json(); message = info && info.error ? String(info.error) : ""; } catch (error) {}
        if (res.status === 404) message = "本地保存窗口还是旧版，关掉它重新双击「启动网站编辑.bat」再试";
        throw new Error(message || "HTTP " + res.status);
      }
      const path = res.headers.get("X-Compressed-Path") || "";
      if (!path || !/^assets\/videos\/[^/]+$/.test(path)) throw new Error("本地保存窗口没有返回压缩后的视频路径");
      const blob = await res.blob();
      await putVideoBlob(path, blob);
      localSyncedAssets.add(path);
      const originalBytes = Number(res.headers.get("X-Original-Bytes")) || file.size || 0;
      const bytes = blob.size || Number(res.headers.get("X-Compressed-Bytes")) || 0;
      return { path, compressed: true, originalBytes, bytes, quality: maxSide };
    }
    const path = videoPathForFile(file);
    const ext = videoExtFromFile(file) || "mp4";
    const blob = file.slice(0, file.size, file.type || "video/" + ext);
    await putVideoBlob(path, blob);
    return { path, compressed: false, originalBytes: file.size || blob.size || 0, bytes: blob.size || 0, quality: maxSide };
  }

  async function putPendingAudio(file) {
    if (!isAudioFile(file)) throw new Error("not audio");
    const ext = audioExtFromFile(file) || "mp3";
    const type = file.type || "audio/" + (ext === "mp3" ? "mpeg" : ext);
    const path = audioPathForFile(file);
    const record = { path, blob: file, type, updated: Date.now() };
    await idbPutAsset(record);
    const url = URL.createObjectURL(file);
    pendingAssets.set(path, { blob: file, url });
    return path;
  }

  function collectAssetPaths() {
    const used = new Set();
    const noteAsset = (value) => {
      const raw = safeImage(value);
      if (raw && pendingAssets.has(raw)) used.add(raw);
    };
    const noteBlocks = (blocks) => {
      (Array.isArray(blocks) ? blocks : []).forEach((block) => {
        if (block && (block.type === "image" || block.type === "video")) noteAsset(block.src);
      });
    };
    if (state.preface && Array.isArray(state.preface.blocks)) noteBlocks(state.preface.blocks);
    state.people.forEach((person) => {
      (person.entries || []).forEach((entry) => noteBlocks(entry.blocks));
      (person.notes || []).forEach((note) => {
        noteBlocks(note.blocks);
        noteAsset(note.background);
      });
    });
    state.songs.forEach((song) => {
      const raw = safeAudio(song.audio);
      if (raw && pendingAssets.has(raw)) used.add(raw);
    });
    (state.videos || []).forEach((video) => {
      const raw = safeImage(video && video.src);
      if (raw && pendingAssets.has(raw)) used.add(raw);
      const coverRaw = safeImage(video && video.cover);
      if (coverRaw && pendingAssets.has(coverRaw)) used.add(coverRaw);
    });
    if (state.page && state.page.bgmTracks) {
      String(state.page.bgmTracks).split(/[|｜\n]+/).forEach((item) => {
        const raw = item.trim();
        if (raw && pendingAssets.has(raw)) used.add(raw);
      });
    }
    return used;
  }

  function discardAssetIfUnused(value) {
    const raw = String(value || "").trim();
    if (!raw || !pendingAssets.has(raw)) return;
    if (collectAssetPaths().has(raw)) return;
    const asset = pendingAssets.get(raw);
    pendingAssets.delete(raw);
    if (asset && asset.url) URL.revokeObjectURL(asset.url);
    idbDeleteAsset(raw).catch(() => {});
  }

  async function migrateEmbeddedImages() {
    const cache = new Map();
    let migrated = 0;
    let failed = false;
    const convert = async (owner, key) => {
      const value = owner && owner[key];
      if (typeof value !== "string" || !/^data:image\//i.test(value)) return;
      try {
        let path = cache.get(value);
        if (!path) {
          const blob = await (await fetch(value)).blob();
          path = await putPendingAsset(blob);
          cache.set(value, path);
        }
        owner[key] = path;
        migrated += 1;
      } catch (error) {
        failed = true;
      }
    };
    const convertBlocks = async (blocks) => {
      for (const block of Array.isArray(blocks) ? blocks : []) {
        if (block && block.type === "image") await convert(block, "src");
      }
    };
    if (state.preface && Array.isArray(state.preface.blocks)) await convertBlocks(state.preface.blocks);
    for (const person of state.people) {
      for (const entry of person.entries || []) await convertBlocks(entry.blocks);
      for (const note of person.notes || []) {
        await convertBlocks(note.blocks);
        await convert(note, "background");
      }
    }
    return { migrated, failed };
  }

  async function hydrateDraftAssets() {
    if (!canEdit) return false;
    try {
      const records = await idbGetAllAssets();
      records.forEach((record) => {
        if (!record || !record.path || !(record.blob instanceof Blob)) return;
        const existing = pendingAssets.get(record.path);
        if (existing && existing.url) URL.revokeObjectURL(existing.url);
        pendingAssets.set(record.path, { blob: record.blob, url: URL.createObjectURL(record.blob) });
      });
    } catch (error) {
      /* 没有 IndexedDB 时旧图仍是 data URL，照常显示 */
    }
    const result = await migrateEmbeddedImages();
    if (result.migrated > 0) saveState();
    const used = collectAssetPaths();
    for (const path of Array.from(pendingAssets.keys())) {
      if (used.has(path)) continue;
      const asset = pendingAssets.get(path);
      pendingAssets.delete(path);
      if (asset && asset.url) URL.revokeObjectURL(asset.url);
      idbDeleteAsset(path).catch(() => {});
    }
    if (result.failed) setEditorStatus("有一张旧图没能搬进草稿，先照原样保留；导出前留意一下", true);
    return result.migrated > 0 || pendingAssets.size > 0;
  }

  function crc32(bytes) {
    if (!crc32.table) {
      const table = new Uint32Array(256);
      for (let i = 0; i < 256; i += 1) {
        let c = i;
        for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        table[i] = c >>> 0;
      }
      crc32.table = table;
    }
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i += 1) crc = crc32.table[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function buildZip(files) {
    const encoder = new TextEncoder();
    const now = new Date();
    const dosTime = ((now.getHours() & 31) << 11) | ((now.getMinutes() & 63) << 5) | (Math.floor(now.getSeconds() / 2) & 31);
    const dosDate = (((Math.max(1980, now.getFullYear()) - 1980) & 127) << 9) | (((now.getMonth() + 1) & 15) << 5) | (now.getDate() & 31);
    const chunks = [];
    const central = [];
    let offset = 0;
    files.forEach((file) => {
      const nameBytes = encoder.encode(file.name);
      const data = file.data instanceof Uint8Array ? file.data : new Uint8Array(file.data);
      const crc = crc32(data);
      const local = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true);
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      local.set(nameBytes, 30);
      chunks.push(local, data);
      const cd = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(cd.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      cd.set(nameBytes, 46);
      central.push(cd);
      offset += local.length + data.length;
    });
    const cdSize = central.reduce((sum, part) => sum + part.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);
    return new Blob(chunks.concat(central, [eocd]), { type: "application/zip" });
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function renderSong(song) {
    const title = (song.title || "").trim();
    const artist = (song.artist || "").trim();
    const note = (song.note || "").trim();
    const audioSrc = resolveAudioSrc(song.audio);
    const linkUrl = safeLink(song.link);
    if (!title && !artist && !note && !audioSrc && !linkUrl) return null;

    const item = make("article", "song-item");
    item.dataset.song = song.id;
    const disc = make("span", "song-disc");
    disc.setAttribute("aria-hidden", "true");
    disc.appendChild(makeStar());
    item.appendChild(disc);

    const main = make("div", "song-main");
    main.appendChild(make("h3", "song-title", title || "未命名"));
    if (artist) main.appendChild(make("p", "song-artist", artist));
    if (note) main.appendChild(make("p", "song-note", note));
    if (audioSrc) {
      const audio = document.createElement("audio");
      audio.controls = true;
      audio.preload = "metadata";
      audio.className = "song-audio";
      audio.src = audioSrc;
      audio.addEventListener("play", () => {
        songsEl.querySelectorAll("audio").forEach((other) => {
          if (other !== audio) other.pause();
        });
      });
      main.appendChild(audio);
    }
    if (linkUrl) {
      const link = document.createElement("a");
      link.className = "song-link";
      link.href = linkUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "去听 ↗";
      main.appendChild(link);
    }
    item.appendChild(main);
    return item;
  }

  function focusSongTitle(songId) {
    const card = Array.from(songsEl.querySelectorAll(".song-edit")).find((node) => node.dataset.song === songId);
    const input = card && card.querySelector(".edit-song-title");
    if (input) {
      input.scrollIntoView({ block: "nearest", behavior: "auto" });
      input.focus();
    }
  }

  function renderEditSong(song, songIndex) {
    const card = make("article", "song-edit");
    card.dataset.song = song.id;
    const fields = make("div", "song-edit__fields");
    fields.appendChild(labeled("歌名", createInput("edit-song-title", song.title, "歌名", (value) => {
      song.title = value;
      markDirty();
    })));
    fields.appendChild(labeled("歌手", createInput("edit-song-artist", song.artist, "歌手 / 作者（可留空）", (value) => {
      song.artist = value;
      markDirty();
    })));
    fields.appendChild(labeled("一句小字", createInput("edit-song-note", song.note, "想写的一句话（可留空）", (value) => {
      song.note = value;
      markDirty();
    })));
    fields.appendChild(labeled("音频地址", createInput("edit-song-audio", song.audio, "audio/歌.mp3 或音频链接（可留空）", (value) => {
      const old = song.audio;
      song.audio = value;
      if (old && old !== value) discardAssetIfUnused(old);
      markDirty();
    })));
    fields.appendChild(labeled("链接", createInput("edit-song-link", song.link, "歌曲页面链接（可留空）", (value) => {
      song.link = value;
      markDirty();
    })));
    card.appendChild(fields);

    const upload = make("div", "song-upload");
    upload.tabIndex = 0;
    upload.setAttribute("role", "button");
    upload.setAttribute("aria-label", "上传音频文件");
    upload.appendChild(make("span", "song-upload__label", "拖音频文件到这里，或点一下选择"));
    const storedAudio = String(song.audio || "").trim();
    upload.appendChild(make("span", "song-upload__hint",
      pendingAssets.has(storedAudio) ? "已放进草稿：" + storedAudio.replace(AUDIO_DIR, "") : "会存进网站的 " + AUDIO_DIR + " 文件夹，导出网站文件包时一起带上"));
    const audioInput = document.createElement("input");
    audioInput.type = "file";
    audioInput.accept = "audio/*,.mp3,.flac,.wav,.m4a,.ogg,.aac,.opus,.weba,.webm";
    audioInput.className = "song-upload__input";
    audioInput.hidden = true;
    let uploading = false;
    const acceptAudio = async (file) => {
      if (!file || uploading) return;
      uploading = true;
      try {
        setEditorStatus("正在把音频存进草稿…");
        const old = song.audio;
        const path = await putPendingAudio(file);
        song.audio = path;
        if (old && old !== path) discardAssetIfUnused(old);
        markDirty();
        renderAll();
        setEditorStatus("音频已放进草稿（" + path + "）；导出网站文件包时会一起带上");
      } catch (error) {
        setEditorStatus("这个音频没能存进草稿：可能不是音频文件，或者浏览器空间不够", true);
      } finally {
        uploading = false;
      }
    };
    audioInput.addEventListener("change", () => {
      const file = audioInput.files && audioInput.files[0];
      audioInput.value = "";
      if (file) void acceptAudio(file);
    });
    upload.addEventListener("click", (event) => {
      if (event.target !== audioInput) audioInput.click();
    });
    upload.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      audioInput.click();
    });
    upload.addEventListener("dragover", (event) => {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
      upload.classList.add("is-over");
    });
    upload.addEventListener("dragleave", (event) => {
      event.preventDefault();
      upload.classList.remove("is-over");
    });
    upload.addEventListener("drop", (event) => {
      event.preventDefault();
      upload.classList.remove("is-over");
      const files = event.dataTransfer && event.dataTransfer.files;
      const file = files && files[0];
      if (!file) return;
      if (!isAudioFile(file)) {
        setEditorStatus("拖进来的不是音频；收 mp3 / flac / wav / m4a / ogg 这些", true);
        return;
      }
      void acceptAudio(file);
    });
    card.appendChild(upload);
    card.appendChild(audioInput);

    const tools = make("div", "song-edit__tools");
    const upBtn = make("button", "tiny-btn", "上移");
    upBtn.type = "button";
    upBtn.disabled = songIndex === 0;
    upBtn.addEventListener("click", () => {
      if (songIndex <= 0) return;
      [state.songs[songIndex - 1], state.songs[songIndex]] = [state.songs[songIndex], state.songs[songIndex - 1]];
      markDirty();
      renderAll();
      focusSongTitle(song.id);
    });
    tools.appendChild(upBtn);

    const downBtn = make("button", "tiny-btn", "下移");
    downBtn.type = "button";
    downBtn.disabled = songIndex === state.songs.length - 1;
    downBtn.addEventListener("click", () => {
      if (songIndex >= state.songs.length - 1) return;
      [state.songs[songIndex + 1], state.songs[songIndex]] = [state.songs[songIndex], state.songs[songIndex + 1]];
      markDirty();
      renderAll();
      focusSongTitle(song.id);
    });
    tools.appendChild(downBtn);

    const delBtn = make("button", "tiny-btn tiny-btn--del", "删掉这首歌");
    delBtn.type = "button";
    delBtn.addEventListener("click", () => {
      if (!window.confirm("删掉这首歌？")) return;
      const audioToDrop = song.audio;
      state.songs.splice(songIndex, 1);
      markDirty();
      renderAll();
      discardAssetIfUnused(audioToDrop);
      setEditorStatus("已删除；完成后点「完成」并导出网站文件包");
    });
    tools.appendChild(delBtn);
    card.appendChild(tools);
    return card;
  }

  function renderRail() {
    if (!railEl || !songsEl) return;
    songsEl.textContent = "";
    if (editing) {
      state.songs.forEach((song, index) => songsEl.appendChild(renderEditSong(song, index)));
      if (!state.songs.length) songsEl.appendChild(make("p", "song-empty", "还没有放歌，点下面加一首。"));
    } else {
      state.songs.forEach((song) => {
        const node = renderSong(song);
        if (node) songsEl.appendChild(node);
      });
    }
    const hasVisible = editing || songsEl.children.length > 0;
    railEl.hidden = !hasVisible;
    if (workspaceEl) workspaceEl.classList.toggle("no-rail", !hasVisible);
    if (addSongBtn) addSongBtn.hidden = !editing;
  }

  const videoCoverAttempts = new Set();

  function generateVideoCover(video) {
    return new Promise((resolve) => {
      const raw = video && video.src ? String(video.src).trim() : "";
      if (!raw) { resolve(""); return; }
      const captureFrom = (src, objectUrl) => {
        const el = document.createElement("video");
        el.preload = "metadata";
        el.muted = true;
        el.playsInline = true;
        let settled = false;
        let timer = 0;
        const finish = (result) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          try { el.pause(); el.removeAttribute("src"); el.load(); } catch (error) {}
          if (objectUrl) URL.revokeObjectURL(objectUrl);
          resolve(result || "");
        };
        timer = window.setTimeout(() => finish(""), 15000);
        el.addEventListener("error", () => finish(""), { once: true });
        el.addEventListener("loadedmetadata", () => {
          const duration = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0;
          const target = duration > 0 ? Math.min(Math.max(1.2, duration * 0.1), Math.max(0.5, duration - 0.2), 4) : 0.1;
          try { el.currentTime = target; } catch (error) { finish(""); }
        }, { once: true });
        el.addEventListener("seeked", async () => {
          try {
            const w = el.videoWidth || 1280;
            const h = el.videoHeight || 720;
            const scale = Math.min(1, 960 / w);
            const canvas = document.createElement("canvas");
            canvas.width = Math.max(2, Math.round(w * scale));
            canvas.height = Math.max(2, Math.round(h * scale));
            const ctx = canvas.getContext("2d");
            if (!ctx) { finish(""); return; }
            ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
            const blob = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.86));
            if (!blob) { finish(""); return; }
            const path = await putPendingAsset(blob);
            finish(path);
          } catch (error) { finish(""); }
        }, { once: true });
        el.src = src;
      };
      const start = async () => {
        let src = resolveImageSrc(raw);
        let objectUrl = "";
        if (!/^(https?:|data:|blob:)/i.test(src) && !pendingAssets.has(raw) && localSaveReady) {
          try {
            const blob = await fetchPhoneSiteFile(raw);
            objectUrl = URL.createObjectURL(blob);
            src = objectUrl;
          } catch (error) {}
        }
        captureFrom(src, objectUrl);
      };
      void start();
    });
  }

  async function autofillVideoCovers() {
    if (!canEdit || !Array.isArray(state.videos) || !state.videos.length) return;
    let changed = false;
    for (const video of state.videos) {
      if (!video || !video.src || video.cover) continue;
      const key = String(video.id || "") + "|" + String(video.src || "");
      if (videoCoverAttempts.has(key)) continue;
      videoCoverAttempts.add(key);
      const path = await generateVideoCover(video);
      if (path) {
        video.cover = path;
        changed = true;
        renderVideos();
      }
    }
    if (changed) {
      markDirty();
      renderAll();
    }
  }

  function openVideoViewer(video, trigger) {
    if (!videoViewer || !videoViewerPlayer) return;
    const src = video && video.src ? resolveImageSrc(video.src) : "";
    if (!src) return;
    videoViewerTrigger = trigger || null;
    const title = String((video && video.title) || "").trim();
    const note = String((video && video.note) || "").trim();
    videoViewerPlayer.src = src;
    videoViewerPlayer.setAttribute("aria-label", title ? "播放：" + title : "播放视频");
    const caption = [title, note].filter(Boolean).join(" · ");
    if (videoViewerCaption) {
      videoViewerCaption.textContent = caption;
      videoViewerCaption.hidden = !caption;
    }
    videoViewer.hidden = false;
    if (videoViewerClose) videoViewerClose.focus({ preventScroll: true });
    const attempt = videoViewerPlayer.play();
    if (attempt && typeof attempt.catch === "function") attempt.catch(() => {});
  }

  function closeVideoViewer(restoreFocus) {
    if (!videoViewer || videoViewer.hidden) return;
    videoViewer.hidden = true;
    try { videoViewerPlayer.pause(); } catch (error) {}
    videoViewerPlayer.removeAttribute("src");
    try { videoViewerPlayer.load(); } catch (error) {}
    if (videoViewerCaption) {
      videoViewerCaption.textContent = "";
      videoViewerCaption.hidden = true;
    }
    const back = videoViewerTrigger;
    videoViewerTrigger = null;
    if (restoreFocus && back && back.isConnected && typeof back.focus === "function") back.focus({ preventScroll: true });
  }

  function renderVideoItem(video) {
    const title = String(video.title || "").trim();
    const note = String(video.note || "").trim();
    const src = video.src ? resolveImageSrc(video.src) : "";
    const cover = video.cover ? resolveImageSrc(video.cover) : "";
    const link = safeLink(video.link);
    if (!title && !note && !src && !link && !cover) return null;
    const item = make("article", "video-item");
    const frame = make("div", "video-frame");
    if (cover) {
      const img = document.createElement("img");
      img.className = "video-item__cover";
      img.src = cover;
      img.alt = title || "视频封面";
      img.loading = "lazy";
      img.addEventListener("error", () => {
        img.remove();
        frame.classList.add("video-frame--nocover");
      });
      frame.appendChild(img);
    } else {
      frame.classList.add("video-frame--nocover");
    }
    if (src) {
      const playBtn = make("button", "video-play");
      playBtn.type = "button";
      playBtn.setAttribute("aria-label", "播放" + (title ? "：" + title : "视频"));
      const ns = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(ns, "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("aria-hidden", "true");
      const path = document.createElementNS(ns, "path");
      path.setAttribute("d", "M8 5.5v13l10.5-6.5L8 5.5Z");
      path.setAttribute("fill", "currentColor");
      svg.appendChild(path);
      playBtn.appendChild(svg);
      playBtn.addEventListener("click", (event) => { event.stopPropagation(); openVideoViewer(video, playBtn); });
      frame.appendChild(playBtn);
      frame.addEventListener("click", () => openVideoViewer(video, playBtn));
    }
    item.appendChild(frame);
    if (title) item.appendChild(make("h3", "video-item__title", title));
    if (note) item.appendChild(make("p", "video-item__note", note));
    if (link) {
      const a = make("a", "video-item__link", "去看看 ↗");
      a.href = link;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      item.appendChild(a);
    }
    return item;
  }

  function focusVideoTitle(videoId) {
    if (!videosEl) return;
    const card = Array.from(videosEl.querySelectorAll(".video-edit")).find((node) => node.dataset.video === videoId);
    const input = card && card.querySelector(".edit-video-title");
    if (input) {
      input.scrollIntoView({ block: "nearest", behavior: "auto" });
      input.focus();
    }
  }

  function renderEditVideo(video, index) {
    const card = make("article", "video-edit");
    card.dataset.video = video.id;
    const fields = make("div", "video-edit__fields");
    fields.appendChild(labeled("标题", createInput("edit-video-title", video.title, "视频标题（可留空）", (value) => {
      video.title = value;
      markDirty();
    })));
    fields.appendChild(labeled("一句小字", createInput("edit-video-note", video.note, "想写的一句话（可留空）", (value) => {
      video.note = value;
      markDirty();
    })));
    fields.appendChild(labeled("分类", createInput("edit-video-category", video.category, "比如：教程、剪辑、手书（可留空）", (value) => {
      video.category = value;
      markDirty();
    })));
    fields.appendChild(labeled("视频地址", createInput("edit-video-src", video.src, "assets/videos/… 或视频链接（可留空）", (value) => {
      const old = video.src;
      video.src = value;
      if (old && old !== value) discardAssetIfUnused(old);
      markDirty();
    })));
    fields.appendChild(labeled("封面地址", createInput("edit-video-cover", video.cover, "assets/notes/… 或图片链接（可留空）", (value) => {
      const old = video.cover;
      video.cover = value;
      if (old && old !== value) discardAssetIfUnused(old);
      markDirty();
    })));
    fields.appendChild(labeled("链接", createInput("edit-video-link", video.link, "视频页面链接（可留空）", (value) => {
      video.link = value;
      markDirty();
    })));
    card.appendChild(fields);

    const coverRow = make("div", "video-cover-edit");
    const coverPreview = make("div", "video-cover__preview");
    if (video.cover) {
      const img = document.createElement("img");
      img.src = resolveImageSrc(video.cover);
      img.alt = "视频封面";
      coverPreview.appendChild(img);
    } else {
      coverPreview.classList.add("is-empty");
      coverPreview.appendChild(make("span", "video-cover__empty", "还没有封面"));
    }
    coverRow.appendChild(coverPreview);
    const coverActions = make("div", "video-cover__actions");
    const coverBtn = make("button", "tiny-btn", video.cover ? "换一张封面" : "上传封面");
    coverBtn.type = "button";
    const coverInput = document.createElement("input");
    coverInput.type = "file";
    coverInput.accept = "image/*";
    coverInput.hidden = true;
    let coverUploading = false;
    coverInput.addEventListener("change", async () => {
      const file = coverInput.files && coverInput.files[0];
      coverInput.value = "";
      if (!file || coverUploading) return;
      coverUploading = true;
      try {
        setEditorStatus("正在处理封面…");
        const old = video.cover;
        const path = await importImageFile(file);
        video.cover = path;
        if (old && old !== path) discardAssetIfUnused(old);
        markDirty();
        renderAll();
        setEditorStatus("封面上传好了；导出和打包时会一起带上");
      } catch (error) {
        setEditorStatus("封面没能读进来，换一张试试", true);
      } finally {
        coverUploading = false;
      }
    });
    coverBtn.addEventListener("click", () => coverInput.click());
    coverActions.appendChild(coverBtn);
    const captureBtn = make("button", "tiny-btn", "从视频截取封面");
    captureBtn.type = "button";
    if (!video.src) captureBtn.disabled = true;
    let capturingCover = false;
    captureBtn.addEventListener("click", async () => {
      if (!video.src || capturingCover) return;
      capturingCover = true;
      try {
        setEditorStatus("正在从视频里截一张封面…");
        const old = video.cover;
        const path = await generateVideoCover(video);
        if (!path) {
          setEditorStatus("这个视频没能截出封面，可以手动传一张", true);
          return;
        }
        video.cover = path;
        if (old && old !== path) discardAssetIfUnused(old);
        markDirty();
        renderAll();
        setEditorStatus("封面截好了");
      } finally {
        capturingCover = false;
      }
    });
    coverActions.appendChild(captureBtn);
    coverActions.appendChild(make("span", "video-cover__hint", "预览显示封面，点播放后才加载视频"));
    coverRow.appendChild(coverActions);
    coverRow.appendChild(coverInput);
    card.appendChild(coverRow);

    const upload = make("div", "video-upload");
    upload.tabIndex = 0;
    upload.setAttribute("role", "button");
    upload.setAttribute("aria-label", "上传视频文件");
    upload.appendChild(make("span", "video-upload__label", "拖视频文件到这里，或点一下选择"));
    upload.appendChild(make("span", "video-upload__hint", "压缩到 720p / 480p，存进 " + VIDEO_DIR + "；导出时一起带上。也可以只填上面的视频链接。"));
    const qualitySelect = document.createElement("select");
    qualitySelect.className = "video-quality-select";
    qualitySelect.setAttribute("aria-label", "视频压缩清晰度");
    [["720", "720p"], ["480", "480p"], ["360", "360p"]].forEach((pair) => {
      const option = document.createElement("option");
      option.value = pair[0];
      option.textContent = pair[1];
      qualitySelect.appendChild(option);
    });
    qualitySelect.value = "720";
    qualitySelect.addEventListener("click", (event) => event.stopPropagation());
    upload.appendChild(qualitySelect);
    card.appendChild(upload);

    const input = document.createElement("input");
    input.type = "file";
    input.accept = "video/*";
    input.className = "video-upload__input";
    input.hidden = true;
    let uploading = false;
    const acceptVideo = async (file) => {
      if (!file || uploading) return;
      uploading = true;
      try {
        setEditorStatus("正在压缩视频到 " + qualitySelect.value + "p…（越大越慢，先别关页面）");
        const old = video.src;
        const result = await importVideoFile(file, qualitySelect.value);
        video.src = result.path;
        if (old && old !== result.path) discardAssetIfUnused(old);
        if (!video.cover) {
          const coverPath = await generateVideoCover(video);
          if (coverPath) video.cover = coverPath;
        }
        markDirty();
        renderAll();
        setEditorStatus(result.compressed
          ? "视频已压缩到 " + (result.quality || qualitySelect.value) + "p 并放进草稿（" + formatBytes(result.originalBytes) + " → " + formatBytes(result.bytes) + "）；导出时一起带上"
          : "视频已放进草稿（没连上本地服务，未压缩）；导出时一起带上");
      } catch (error) {
        setEditorStatus("这个视频没能存进草稿：" + (error && error.message ? error.message : "换一个试试"), true);
      } finally {
        uploading = false;
      }
    };
    input.addEventListener("change", () => {
      const file = input.files && input.files[0];
      input.value = "";
      if (file) void acceptVideo(file);
    });
    upload.addEventListener("click", (event) => {
      if (event.target === qualitySelect) return;
      input.click();
    });
    upload.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      input.click();
    });
    upload.addEventListener("dragover", (event) => {
      event.preventDefault();
      upload.classList.add("is-over");
    });
    upload.addEventListener("dragleave", () => upload.classList.remove("is-over"));
    upload.addEventListener("drop", (event) => {
      event.preventDefault();
      upload.classList.remove("is-over");
      const files = event.dataTransfer && event.dataTransfer.files;
      const file = files && files[0];
      if (file) void acceptVideo(file);
    });
    card.appendChild(input);

    const tools = make("div", "video-edit__tools");
    const upBtn = make("button", "tiny-btn", "上移");
    upBtn.type = "button";
    upBtn.disabled = index === 0;
    upBtn.addEventListener("click", () => {
      if (index <= 0) return;
      [state.videos[index - 1], state.videos[index]] = [state.videos[index], state.videos[index - 1]];
      markDirty();
      renderAll();
      focusVideoTitle(video.id);
    });
    tools.appendChild(upBtn);
    const downBtn = make("button", "tiny-btn", "下移");
    downBtn.type = "button";
    downBtn.disabled = index === state.videos.length - 1;
    downBtn.addEventListener("click", () => {
      if (index >= state.videos.length - 1) return;
      [state.videos[index + 1], state.videos[index]] = [state.videos[index], state.videos[index + 1]];
      markDirty();
      renderAll();
      focusVideoTitle(video.id);
    });
    tools.appendChild(downBtn);
    const delBtn = make("button", "tiny-btn tiny-btn--del", "删掉");
    delBtn.type = "button";
    delBtn.addEventListener("click", () => {
      state.videos.splice(index, 1);
      discardAssetIfUnused(video.src);
      discardAssetIfUnused(video.cover);
      markDirty();
      renderAll();
    });
    tools.appendChild(delBtn);
    card.appendChild(tools);
    return card;
  }

  function updateRailFade(grid) {
    if (!grid || !grid.classList.contains("video-grid--rail")) return;
    const max = grid.scrollWidth - grid.clientWidth;
    grid.classList.toggle("is-fade-left", grid.scrollLeft > 4);
    grid.classList.toggle("is-fade-right", max - grid.scrollLeft > 4);
  }

  if (typeof window !== "undefined" && !window.__railFadeResize) {
    window.__railFadeResize = true;
    window.addEventListener("resize", () => {
      if (!videosEl) return;
      videosEl.querySelectorAll(".video-grid--rail").forEach(updateRailFade);
    }, { passive: true });
  }

  function renderVideos() {
    if (!videoSection || !videosEl) return;
    videosEl.textContent = "";
    if (!Array.isArray(state.videos)) state.videos = [];
    const groups = [];
    const groupMap = new Map();
    state.videos.forEach((video, index) => {
      const category = String(video.category || "").trim() || "未分类";
      let group = groupMap.get(category);
      if (!group) {
        group = { title: category, items: [] };
        groupMap.set(category, group);
        groups.push(group);
      }
      if (editing) {
        group.items.push(renderEditVideo(video, index));
      } else {
        const node = renderVideoItem(video);
        if (node) group.items.push(node);
      }
    });
    if (editing && !state.videos.length) {
      videosEl.appendChild(make("p", "video-empty", "还没有放作品，点下面加一个。"));
    }
    groups.forEach((group) => {
      if (!group.items.length) return;
      const block = make("section", "video-group");
      const head = make("div", "video-group__head");
      head.appendChild(make("h3", "video-group__title", group.title));
      const key = group.title;
      let isCollapsed = !expandedVideoCategories.has(key);
      const toggle = make("button", "video-group__toggle", isCollapsed ? "展开" : "收起");
      toggle.type = "button";
      toggle.setAttribute("aria-expanded", isCollapsed ? "false" : "true");
      const grid = make("div", "video-grid" + (!editing && group.items.length > 3 ? " video-grid--rail" : ""));
      grid.hidden = isCollapsed;
      if (isCollapsed) block.classList.add("is-collapsed");
      toggle.addEventListener("click", () => {
        isCollapsed = !isCollapsed;
        if (isCollapsed) expandedVideoCategories.delete(key);
        else expandedVideoCategories.add(key);
        grid.hidden = isCollapsed;
        block.classList.toggle("is-collapsed", isCollapsed);
        toggle.textContent = isCollapsed ? "展开" : "收起";
        toggle.setAttribute("aria-expanded", isCollapsed ? "false" : "true");
        requestAnimationFrame(() => updateRailFade(grid));
      });
      head.appendChild(toggle);
      block.appendChild(head);
      group.items.forEach((node) => grid.appendChild(node));
      if (grid.classList.contains("video-grid--rail")) {
        grid.addEventListener("scroll", () => updateRailFade(grid), { passive: true });
      }
      block.appendChild(grid);
      videosEl.appendChild(block);
      requestAnimationFrame(() => updateRailFade(grid));
    });
    const hasVisible = editing || groups.some((group) => group.items.length > 0);
    videoSection.hidden = !hasVisible;
    if (addVideoBtn) addVideoBtn.hidden = !editing;
  }


  function findNote(personId, noteId) {
    const person = state.people.find((item) => item.id === personId);
    const note = person && person.notes ? person.notes.find((item) => item.id === noteId) : null;
    return note ? { person, note } : null;
  }

  function noteTitleText(note) {
    return (note.title || "").trim() || "无标题";
  }

  function clearNoteSample(note) {
    if (note && note.sample) delete note.sample;
  }

  function findNoteTrigger(personId, noteId) {
    const nodes = listEl.querySelectorAll(".note-pin, .note-preview-btn");
    for (const node of nodes) {
      if (node.dataset.person === personId && node.dataset.note === noteId) return node;
    }
    return null;
  }

  function syncNoteTriggers() {
    listEl.querySelectorAll(".note-pin, .note-preview-btn").forEach((node) => {
      const on = Boolean(activeNoteId) && node.dataset.person === activeNotePerson && node.dataset.note === activeNoteId;
      node.setAttribute("aria-expanded", on ? "true" : "false");
    });
  }

  function renderNotePopover() {
    if (!notePopover || !noteTitle || !noteBody) return;
    const found = activeNoteId ? findNote(activeNotePerson, activeNoteId) : null;
    if (!found) {
      if (activeNoteId) {
        activeNotePerson = "";
        activeNoteId = "";
        noteAnchor = null;
      }
      notePopover.hidden = true;
      notePopover.classList.remove("has-background");
      notePopover.dataset.placement = "";
      if (noteBg) noteBg.style.backgroundImage = "";
      return;
    }
    const note = found.note;
    const bg = safeImage(note.background);
    const title = noteTitleText(note);
    noteTitle.textContent = title;
    notePopover.classList.toggle("has-background", Boolean(bg));
    if (noteBg) noteBg.style.backgroundImage = bg ? "url(" + JSON.stringify(resolveImageSrc(bg)) + ")" : "";
    if (noteTag) noteTag.hidden = !note.sample;
    noteBody.textContent = "";
    noteBody.scrollTop = 0;
    const visibleBlocks = (Array.isArray(note.blocks) ? note.blocks : []).filter((block) =>
      block && ((block.type === "image" || block.type === "video") ? Boolean(block.src) : Boolean(block.text && String(block.text).trim()))
    );
    visibleBlocks.forEach((block) => {
      if (block.type === "text") {
        const text = String(block.text || "").replace(/\r\n/g, "\n");
        noteBody.appendChild(make("p", "note-popover__text", text));
        return;
      }
      if (block.type === "video") {
        const videoSrc = resolveImageSrc(block.src);
        if (!videoSrc) return;
        const figure = make("figure", "note-popover__media");
        const video = document.createElement("video");
        video.className = "note-popover__video";
        video.src = videoSrc;
        video.controls = true;
        video.preload = "metadata";
        video.playsInline = true;
        figure.appendChild(video);
        if (block.caption) figure.appendChild(make("figcaption", "note-popover__caption", block.caption));
        noteBody.appendChild(figure);
        updatePopoverPosition();
        return;
      }
      const image = safeImage(block.src);
      if (!image) return;
      const figure = make("figure", "note-popover__media");
      const img = document.createElement("img");
      img.className = "note-popover__image";
      img.src = resolveImageSrc(image);
      img.alt = block.alt || title;
      img.loading = "lazy";
      img.decoding = "async";
      img.addEventListener("error", () => {
        const missing = make("p", "note-popover__missing", /^data:/i.test(image) ? "配图没能加载出来" : "配图没能加载出来：" + image);
        img.replaceWith(missing);
        updatePopoverPosition();
      });
      img.addEventListener("load", updatePopoverPosition);
      figure.appendChild(img);
      if (block.caption) figure.appendChild(make("figcaption", "note-popover__caption", block.caption));
      noteBody.appendChild(figure);
    });
    if (!visibleBlocks.length) {
      noteBody.appendChild(make("p", "note-popover__text note-popover__text--empty", "这条批注里还没有内容。"));
    }
    notePopover.hidden = false;
    updatePopoverPosition();
  }

  function updatePopoverPosition() {
    if (!notePopover || notePopover.hidden || !activeNoteId) return;
    let anchor = noteAnchor;
    if (!anchor || !anchor.isConnected) anchor = findNoteTrigger(activeNotePerson, activeNoteId);
    if (!anchor) {
      closeNote(false);
      return;
    }
    noteAnchor = anchor;
    const rect = anchor.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (!rect.width && !rect.height) {
      closeNote(false);
      return;
    }
    if (rect.bottom < -2 || rect.top > vh + 2 || rect.right < -2 || rect.left > vw + 2) {
      closeNote(false);
      return;
    }
    const gap = 10;
    const margin = 12;
    const pw = notePopover.offsetWidth;
    const ph = notePopover.offsetHeight;
    let placement = "below";
    let top = rect.bottom + gap;
    if (top + ph > vh - margin) {
      if (rect.top - gap - ph >= margin) {
        placement = "above";
        top = rect.top - gap - ph;
      } else if (vh - rect.bottom >= rect.top) {
        placement = "below";
        top = Math.min(rect.bottom + gap, vh - margin - ph);
        top = Math.max(margin, top);
      } else {
        placement = "above";
        top = Math.max(margin, rect.top - gap - ph);
      }
    }
    top = Math.max(margin, Math.min(top, vh - margin - ph));
    const center = rect.left + rect.width / 2;
    let left = center - pw / 2;
    left = Math.max(margin, Math.min(left, vw - margin - pw));
    notePopover.dataset.placement = placement;
    notePopover.style.left = Math.round(left) + "px";
    notePopover.style.top = Math.round(top) + "px";
    const arrowX = Math.max(24, Math.min(center - left, pw - 24));
    notePopover.style.setProperty("--note-arrow-x", Math.round(arrowX) + "px");
  }

  function openNote(personId, noteId, trigger, focus) {
    const found = findNote(personId, noteId);
    if (!found) return;
    activeNotePerson = personId;
    activeNoteId = noteId;
    noteAnchor = trigger || findNoteTrigger(personId, noteId);
    renderNotePopover();
    syncNoteTriggers();
    if (focus && noteClose) noteClose.focus({ preventScroll: true });
  }

  function closeNote(restoreFocus) {
    const prevPerson = activeNotePerson;
    const prevNote = activeNoteId;
    let target = noteAnchor;
    if (restoreFocus && (!target || !target.isConnected)) target = findNoteTrigger(prevPerson, prevNote);
    activeNotePerson = "";
    activeNoteId = "";
    noteAnchor = null;
    if (notePopover) {
      notePopover.hidden = true;
      notePopover.classList.remove("has-background");
      notePopover.dataset.placement = "";
    }
    if (noteBg) noteBg.style.backgroundImage = "";
    syncNoteTriggers();
    if (restoreFocus && target && target.isConnected) target.focus({ preventScroll: true });
  }

  function toggleNote(personId, noteId, trigger) {
    if (activeNoteId === noteId && activeNotePerson === personId) closeNote(true);
    else openNote(personId, noteId, trigger, true);
  }

  function focusNoteTitle(personId, noteId) {
    const card = Array.from(listEl.querySelectorAll(".note-edit")).find((node) => node.dataset.note === noteId && node.dataset.person === personId);
    const input = card && card.querySelector(".edit-note-title");
    if (input) {
      input.scrollIntoView({ block: "nearest", behavior: "auto" });
      input.focus();
    }
  }

  function renderNoteField(person, note, fields, key, labelText, className, placeholder, multiline, rows) {
    const onInput = (value) => {
      note[key] = value;
      clearNoteSample(note);
      markDirty();
      if (activeNotePerson === person.id && activeNoteId === note.id) renderNotePopover();
    };
    let control;
    if (multiline) {
      control = createTextarea(note[key], placeholder, onInput);
      control.rows = rows || 6;
      if (className) control.classList.add(className);
    } else {
      control = createInput(className, note[key], placeholder, onInput);
    }
    const wrap = labeled(labelText, control);
    fields.appendChild(wrap);
  }

  function renderNoteMedia(person, note, fields, key, labelText, className, buttonText, placeholder) {
    const wrap = make("div", "edit-label note-edit__media-field");
    wrap.appendChild(make("span", "edit-label__text", labelText));
    const row = make("div", "note-edit__media-row");
    const thumbWrap = make("div", "note-edit__thumb-wrap");
    const refresh = () => {
      if (activeNotePerson === person.id && activeNoteId === note.id) renderNotePopover();
    };
    const updateThumb = () => {
      const src = resolveImageSrc(note[key]);
      thumbWrap.textContent = "";
      thumbWrap.hidden = !src;
      if (src) {
        const img = document.createElement("img");
        img.className = "note-edit__thumb";
        img.src = src;
        img.alt = labelText;
        thumbWrap.appendChild(img);
      }
      removeBtn.disabled = !String(note[key] || "").trim();
    };
    const input = createInput("edit-" + className, "", placeholder, (value) => {
      note[key] = value;
      clearNoteSample(note);
      markDirty();
      updateThumb();
      refresh();
    });
    const storedAsData = /^data:/i.test(note[key] || "");
    input.value = storedAsData ? "" : (note[key] || "");
    if (storedAsData) input.placeholder = "已上传的图片；想换路径就直接填";
    row.appendChild(input);

    const pickBtn = make("button", "tiny-btn", buttonText);
    pickBtn.type = "button";
    const fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.accept = "image/*";
    fileInput.hidden = true;
    fileInput.addEventListener("change", async () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      try {
        const previous = note[key];
        const assetPath = await importImageFile(file);
        note[key] = assetPath;
        clearNoteSample(note);
        input.value = assetPath;
        input.placeholder = placeholder;
        discardAssetIfUnused(previous);
        markDirty();
        updateThumb();
        refresh();
        setEditorStatus("图片已放进草稿；导出网站文件包时会一起带上");
      } catch (error) {
        setEditorStatus("这张图读不出来，换一张试试", true);
      }
      fileInput.value = "";
    });
    pickBtn.addEventListener("click", () => fileInput.click());
    row.appendChild(pickBtn);

    const removeBtn = make("button", "tiny-btn", "移除");
    removeBtn.type = "button";
    removeBtn.addEventListener("click", () => {
      const previous = note[key];
      note[key] = "";
      clearNoteSample(note);
      input.value = "";
      input.placeholder = placeholder;
      discardAssetIfUnused(previous);
      markDirty();
      updateThumb();
      refresh();
    });
    row.appendChild(removeBtn);
    wrap.appendChild(row);
    wrap.appendChild(thumbWrap);
    wrap.appendChild(fileInput);
    updateThumb();
    fields.appendChild(wrap);
  }

  function renderEditNote(person, note, index) {
    const card = make("article", "note-edit");
    card.dataset.note = note.id;
    card.dataset.person = person.id;
    const fields = make("div", "note-edit__fields");

    renderNoteField(person, note, fields, "title", "标题", "edit-note-title", "批注的标题（可留空）", false, 0);
    const blocksWrap = make("div", "note-edit__blocks");
    blocksWrap.appendChild(make("div", "edit-label__text", "正文与配图（按顺序排，图片可以插在文字中间）"));
    blocksWrap.appendChild(createBlocksEditor(note, {
      onChange: () => {
        clearNoteSample(note);
        markDirty();
        if (activeNotePerson === person.id && activeNoteId === note.id) renderNotePopover();
      },
      emptyText: "还没有内容。加文字或图片都行，放进来以后可以任意调顺序。"
    }));
    fields.appendChild(blocksWrap);
    renderNoteMedia(person, note, fields, "background", "背景（可选，自带一圈细框和暗底）", "note-bg", "上传背景", "assets/notes/…、assets/背景.jpg 或图片链接（可留空）");
    card.appendChild(fields);

    const tools = make("div", "note-edit__tools");
    const countLabel = make("label", "edit-check note-edit__count");
    const countCheck = document.createElement("input");
    countCheck.type = "checkbox";
    countCheck.checked = note.uncounted !== true;
    countCheck.title = "关掉后这条批注不标序号，也不占序号";
    countCheck.addEventListener("change", () => {
      if (countCheck.checked) delete note.uncounted;
      else note.uncounted = true;
      markDirty();
      renderAll();
    });
    countLabel.title = countCheck.title;
    countLabel.appendChild(countCheck);
    countLabel.appendChild(document.createTextNode("显示序号"));
    tools.appendChild(countLabel);
    const previewBtn = make("button", "tiny-btn tiny-btn--preview note-preview-btn", "预览");
    previewBtn.type = "button";
    previewBtn.dataset.person = person.id;
    previewBtn.dataset.note = note.id;
    previewBtn.setAttribute("aria-haspopup", "dialog");
    previewBtn.setAttribute("aria-controls", "note-popover");
    previewBtn.setAttribute("aria-expanded", "false");
    previewBtn.addEventListener("click", () => {
      if (activeNotePerson === person.id && activeNoteId === note.id) closeNote(true);
      else openNote(person.id, note.id, previewBtn, true);
    });
    tools.appendChild(previewBtn);

    const orderPos = ensureOrder(person).indexOf(noteToken(note.id));
    const upBtn = make("button", "tiny-btn", "上移");
    upBtn.type = "button";
    upBtn.disabled = orderPos <= 0;
    upBtn.addEventListener("click", () => {
      if (!moveItemByStep(person.id, "note", note.id, -1)) return;
      markDirty();
      renderAll();
      focusNoteTitle(person.id, note.id);
    });
    tools.appendChild(upBtn);

    const downBtn = make("button", "tiny-btn", "下移");
    downBtn.type = "button";
    downBtn.disabled = orderPos < 0 || orderPos >= person.order.length - 1;
    downBtn.addEventListener("click", () => {
      if (!moveItemByStep(person.id, "note", note.id, 1)) return;
      markDirty();
      renderAll();
      focusNoteTitle(person.id, note.id);
    });
    tools.appendChild(downBtn);

    const delBtn = make("button", "tiny-btn tiny-btn--del", "删掉这条批注");
    delBtn.type = "button";
    delBtn.addEventListener("click", () => {
      if (!window.confirm("删掉这条批注？")) return;
      if (activeNotePerson === person.id && activeNoteId === note.id) closeNote(false);
      const blocks = note.blocks;
      const background = note.background;
      person.notes.splice(index, 1);
      removeOrderToken(person, noteToken(note.id));
      syncPersonArraysFromOrder(person);
      discardBlocksAssets(blocks);
      if (background) discardAssetIfUnused(background);
      markDirty();
      renderAll();
      setEditorStatus("已删除；完成后点「完成」并导出网站文件包");
    });
    tools.appendChild(delBtn);
    card.appendChild(tools);
    return card;
  }

  function renderPersonNotesEditor(person) {
    const wrap = make("section", "person-notes-editor");
    const head = make("div", "person-notes-editor__head");
    const intro = make("div", "person-notes-editor__intro");
    intro.appendChild(make("h4", "person-notes-editor__title", "批注小窗"));
    intro.appendChild(make("p", "person-notes-editor__hint", "像页边批注一样挂在这个人的栏目卡上；点「预览」看看弹出的样子。不写标题时显示「无标题」。"));
    head.appendChild(intro);
    const addBtn = make("button", "tiny-btn", "＋ 添加批注");
    addBtn.type = "button";
    addBtn.addEventListener("click", () => {
      const id = newId("n");
      if (!Array.isArray(person.notes)) person.notes = [];
      person.notes.push({ id, title: "", blocks: [], background: "" });
      ensureOrder(person).push(noteToken(id));
      markDirty();
      renderAll();
      focusNoteTitle(person.id, id);
    });
    head.appendChild(addBtn);
    wrap.appendChild(head);
    const list = make("div", "note-edit-list");
    if (!person.notes || !person.notes.length) {
      list.appendChild(make("p", "note-edit-empty", "还没有批注。点「＋ 添加批注」给这个人写一条。"));
    } else {
      person.notes.forEach((note, index) => list.appendChild(renderEditNote(person, note, index)));
    }
    wrap.appendChild(list);
    return wrap;
  }

  function focusLastEntry(personId) {
    const card = Array.from(listEl.querySelectorAll(".person-card")).find((node) => node.dataset.person === personId);
    if (!card) return;
    const entries = card.querySelectorAll(".memory--edit");
    const last = entries[entries.length - 1];
    if (!last) return;
    const input = last.querySelector(".edit-title");
    if (input) {
      input.scrollIntoView({ block: "nearest", behavior: "auto" });
      input.focus();
    }
  }

  function closeIndex(restoreFocus, instant) {
    indexOpen = false;
    if (indexPanel) {
      if (instant) {
        if (indexPanel._expandAnim) {
          try { indexPanel._expandAnim.cancel(); } catch (error) {}
          indexPanel._expandAnim = null;
        }
        indexPanel.hidden = true;
        indexPanel.style.height = "";
        indexPanel.style.overflow = "";
        indexPanel.style.opacity = "";
      } else {
        animateExpand(indexPanel, false);
      }
    }
    if (indexToggle) indexToggle.setAttribute("aria-expanded", "false");
    if (indexToggleLabel) indexToggleLabel.textContent = "索引";
    if (restoreFocus && indexToggle && !indexToggle.hidden) indexToggle.focus();
  }

  function setIndexOpen(next) {
    indexOpen = Boolean(next);
    if (indexPanel) animateExpand(indexPanel, indexOpen);
    if (indexToggle) indexToggle.setAttribute("aria-expanded", indexOpen ? "true" : "false");
    if (indexToggleLabel) indexToggleLabel.textContent = indexOpen ? "收起索引" : "索引";
  }

  function focusPersonCard(personId) {
    renderAll();
    closeIndex(false, true);
    const card = Array.from(listEl.querySelectorAll(".person-card")).find((node) => node.dataset.person === personId);
    if (!card) return;
    const target = card.querySelector(".person-card__toggle") || card;
    if (target === card) card.tabIndex = -1;
    target.focus({ preventScroll: true });
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    card.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    card.classList.remove("is-index-target");
    void card.offsetWidth;
    card.classList.add("is-index-target");
    window.setTimeout(() => card.classList.remove("is-index-target"), 1600);
  }

  function updateStatus() {
    if (!statusEl) return;
    if (editing) {
      statusEl.textContent = "正在编辑";
      return;
    }
    statusEl.textContent = state.people.length + " 人";
  }

  function renderIndex() {
    if (!indexGrid || !indexToggle) return;
    indexGrid.textContent = "";
    state.people.forEach((person) => {
      const btn = make("button", "index-person");
      btn.type = "button";
      btn.appendChild(make("span", "index-person__name", displayName(person)));
      const hasAny = person.entries.some(entryHasContent) || Boolean(person.notes && person.notes.length);
      btn.addEventListener("click", () => {
        if (hasAny) expandedPeople.add(person.id);
        focusPersonCard(person.id);
      });
      indexGrid.appendChild(btn);
    });
    if (indexCount) indexCount.textContent = String(state.people.length);
    indexToggle.hidden = editing || state.people.length === 0;
    if (editing) closeIndex(false);
  }

  function getPrefaceBlocks() {
    if (!state.preface || typeof state.preface !== "object") state.preface = { blocks: [] };
    if (!Array.isArray(state.preface.blocks)) state.preface.blocks = [];
    return state.preface.blocks;
  }

  function prefaceBlockHasContent(block) {
    if (!block || typeof block !== "object") return false;
    if (block.type === "image" || block.type === "video") return Boolean(block.src);
    if (block.type === "text") return Boolean(block.text && String(block.text).trim());
    return false;
  }

  function renderPreface() {
    if (!prefaceEl || !prefaceFlow || !prefaceEditor || !prefaceBlank) return;
    const blocks = getPrefaceBlocks().filter(prefaceBlockHasContent);
    const hasContent = blocks.length > 0;
    prefaceEl.hidden = !hasContent && !editing && !canEdit;
    if (prefaceEl.hidden) return;
    prefaceFlow.textContent = "";
    prefaceEditor.textContent = "";
    prefaceBlank.hidden = true;
    prefaceFlow.hidden = editing || !hasContent;
    prefaceEditor.hidden = !editing;
    if (prefaceEditBtn) prefaceEditBtn.hidden = !canEdit || editing || !hasContent;

    if (editing) {
      prefaceEditor.appendChild(createBlocksEditor(state.preface, {
        onChange: () => markDirty(),
        emptyText: "序还没有落笔。写几段话，放几张照片，它会按你排的顺序摊在页面上，不装进卡片里。"
      }));
      return;
    }

    if (!hasContent) {
      prefaceBlank.hidden = false;
      return;
    }

    let leadUsed = false;
    let imageUsed = 0;
    blocks.forEach((block) => {
      if (block.type === "video") {
        const figure = make("figure", "preface__figure preface__figure--wide");
        imageUsed += 1;
        const video = document.createElement("video");
        video.className = "preface__video";
        video.src = resolveImageSrc(block.src);
        video.controls = true;
        video.preload = "metadata";
        video.playsInline = true;
        figure.appendChild(video);
        if (block.caption) figure.appendChild(make("figcaption", "preface__caption", block.caption));
        prefaceFlow.appendChild(figure);
        return;
      }
      if (block.type === "image") {
        const figure = make("figure", "preface__figure " + (imageUsed % 2 === 0 ? "preface__figure--wide" : "preface__figure--inset"));
        imageUsed += 1;
        const img = document.createElement("img");
        img.src = resolveImageSrc(block.src);
        img.alt = block.alt || "";
        img.loading = "lazy";
        img.decoding = "async";
        figure.appendChild(img);
        if (block.caption) figure.appendChild(make("figcaption", "preface__caption", block.caption));
        prefaceFlow.appendChild(figure);
        return;
      }
      const p = make("p", "preface__text", block.text);
      if (!leadUsed) {
        p.classList.add("preface__text--lead");
        leadUsed = true;
      }
      prefaceFlow.appendChild(p);
    });
  }

  function focusPrefaceEditor() {
    if (!prefaceEl) return;
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    prefaceEl.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
    window.requestAnimationFrame(() => {
      if (!prefaceEditor) return;
      const target = prefaceEditor.querySelector("textarea.blocks-text, .blocks-editor__tail .tiny-btn, .blocks-editor__empty .tiny-btn");
      if (target) target.focus({ preventScroll: true });
    });
  }

  function editPreface() {
    if (!canEdit) return;
    if (!editing) setEditing(true);
    focusPrefaceEditor();
  }

  let masonryFrame = 0;

  function layoutMasonry() {
    const isEditingView = listEl.classList.contains("is-editing");
    listEl.querySelectorAll(".memory-grid").forEach((grid) => {
      const items = Array.from(grid.children).filter((el) => el.classList.contains("panel-item"));
      items.forEach((item) => { item.style.gridRowEnd = ""; });
      if (isEditingView) {
        grid.classList.remove("is-masonry");
        return;
      }
      grid.classList.add("is-masonry");
      if (!grid.clientWidth) return;
      items.forEach((item) => {
        const height = item.getBoundingClientRect().height;
        if (!height) return;
        item.style.gridRowEnd = "span " + Math.max(1, Math.ceil(height + 16));
      });
    });
  }

  function scheduleMasonry() {
    if (masonryFrame) return;
    masonryFrame = window.requestAnimationFrame(() => {
      masonryFrame = 0;
      layoutMasonry();
    });
  }

  function stopFooterRotation() {
    if (footerRotateTimer) { window.clearInterval(footerRotateTimer); footerRotateTimer = 0; }
    if (footerFadeTimer) { window.clearTimeout(footerFadeTimer); footerFadeTimer = 0; }
    if (brandRotateTimer) { window.clearInterval(brandRotateTimer); brandRotateTimer = 0; }
    if (brandFadeTimer) { window.clearTimeout(brandFadeTimer); brandFadeTimer = 0; }
  }

  function parseBgmTracks() {
    if (!state.page) state.page = normalizePage();
    return String(state.page.bgmTracks || "").split(/[|｜\n]+/).map((item) => item.trim()).filter(Boolean);
  }

  function bgmVolumeValue() {
    const raw = bgmVolume ? Number(bgmVolume.value) : 10;
    if (!Number.isFinite(raw)) return 0.1;
    return Math.max(0, Math.min(0.6, raw / 100));
  }

  function updateBgmButton() {
    if (!bgmToggle) return;
    const playing = Boolean(bgmAudio && !bgmAudio.paused && bgmWanted);
    bgmToggle.textContent = playing ? "♫" : "♪";
    bgmToggle.setAttribute("aria-pressed", playing ? "true" : "false");
    bgmToggle.setAttribute("aria-label", playing ? "暂停背景音乐" : "播放背景音乐");
    bgmToggle.title = playing ? "暂停背景音乐" : "播放背景音乐（默认音量很小）";
  }

  function applyBgmTracks() {
    bgmTracks = parseBgmTracks();
    if (!bgmAudio) return;
    bgmAudio.volume = bgmVolumeValue();
    if (!bgmTracks.length) {
      bgmWanted = false;
      bgmAudio.pause();
      bgmAudio.removeAttribute("src");
      if (bgmDock) bgmDock.hidden = true;
      updateBgmButton();
      return;
    }
    if (bgmDock) bgmDock.hidden = false;
    if (bgmIndex >= bgmTracks.length) bgmIndex = 0;
    if (!bgmAudio.getAttribute("src")) {
      bgmAudio.src = resolveAudioSrc(bgmTracks[bgmIndex]) || bgmTracks[bgmIndex];
    }
    if (bgmAudio.paused) bgmWanted = false;
    updateBgmButton();
  }

  function loadBgmTrack(index) {
    if (!bgmAudio || !bgmTracks.length) return;
    bgmIndex = ((index % bgmTracks.length) + bgmTracks.length) % bgmTracks.length;
    bgmAudio.src = resolveAudioSrc(bgmTracks[bgmIndex]) || bgmTracks[bgmIndex];
    bgmAudio.volume = bgmVolumeValue();
  }

  async function startBgm() {
    if (!bgmAudio || !bgmTracks.length) return;
    bgmWanted = true;
    if (!bgmAudio.getAttribute("src")) loadBgmTrack(bgmIndex);
    bgmAudio.volume = bgmVolumeValue();
    try {
      await bgmAudio.play();
    } catch (error) {
      bgmWanted = false;
    }
    updateBgmButton();
  }

  function initAtmosphere() {
    if (!atmosphereCanvas) return;
    const context = atmosphereCanvas.getContext && atmosphereCanvas.getContext("2d");
    if (!context) return;
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let width = 0;
    let height = 0;
    let flakes = [];
    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      atmosphereCanvas.width = Math.max(1, Math.floor(width * ratio));
      atmosphereCanvas.height = Math.max(1, Math.floor(height * ratio));
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      const count = Math.max(26, Math.min(90, Math.round((width * height) / 22000)));
      flakes = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: 0.7 + Math.random() * 1.8,
        speed: 8 + Math.random() * 20,
        drift: 4 + Math.random() * 14,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.18 + Math.random() * 0.4
      }));
    };
    const draw = (time) => {
      context.clearRect(0, 0, width, height);
      flakes.forEach((flake) => {
        if (!reduce) {
          flake.y += flake.speed / 60;
          flake.x += (Math.sin(time / 2600 + flake.phase) * flake.drift) / 60;
          if (flake.y > height + 8) { flake.y = -8; flake.x = Math.random() * width; }
          if (flake.x > width + 12) flake.x = -10;
          if (flake.x < -12) flake.x = width + 10;
        }
        context.beginPath();
        context.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2);
        context.fillStyle = "rgba(220, 229, 240, " + flake.alpha + ")";
        context.fill();
      });
    };
    let frame = 0;
    const tick = (time) => { draw(time); frame = window.requestAnimationFrame(tick); };
    resize();
    window.addEventListener("resize", resize);
    if (reduce) {
      draw(0);
    } else {
      frame = window.requestAnimationFrame(tick);
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
          if (frame) { window.cancelAnimationFrame(frame); frame = 0; }
        } else if (!frame) {
          frame = window.requestAnimationFrame(tick);
        }
      });
    }
  }

  function renderBgmTrackList() {
    if (!bgmTrackList) return;
    bgmTrackList.textContent = "";
    const tracks = parseBgmTracks();
    if (!tracks.length) {
      bgmTrackList.appendChild(make("p", "bgm-editor__empty", "还没有背景音乐。"));
      return;
    }
    tracks.forEach((track, index) => {
      const row = make("div", "bgm-track");
      row.appendChild(make("span", "bgm-track__name", String(track).split("/").pop() || track));
      const tools = make("span", "bgm-track__tools");
      const moveBtn = (label, delta) => {
        const button = make("button", "tiny-btn", label);
        button.type = "button";
        button.disabled = delta < 0 ? index === 0 : index === tracks.length - 1;
        button.addEventListener("click", () => {
          const list = parseBgmTracks();
          const to = index + delta;
          if (to < 0 || to >= list.length) return;
          [list[index], list[to]] = [list[to], list[index]];
          state.page.bgmTracks = list.join(" | ");
          markDirty();
          renderPageCopy();
          applyBgmTracks();
        });
        return button;
      };
      tools.appendChild(moveBtn("上移", -1));
      tools.appendChild(moveBtn("下移", 1));
      const del = make("button", "tiny-btn tiny-btn--del", "删掉");
      del.type = "button";
      del.addEventListener("click", () => {
        const list = parseBgmTracks();
        const [removed] = list.splice(index, 1);
        state.page.bgmTracks = list.join(" | ");
        if (removed) discardAssetIfUnused(removed);
        markDirty();
        renderPageCopy();
        applyBgmTracks();
      });
      tools.appendChild(del);
      row.appendChild(tools);
      bgmTrackList.appendChild(row);
    });
  }

  function splitPageLines(value) {
    return String(value == null ? "" : value).split(/[|｜\n]+/).map((line) => line.trim()).filter(Boolean);
  }

  function fitFooterTitle() {
    if (!footerTitleEl) return;
    footerTitleEl.style.fontSize = "";
    const parent = footerTitleEl.parentElement;
    const avail = Math.max(120, (parent ? parent.clientWidth : window.innerWidth) - 24);
    const base = parseFloat(window.getComputedStyle(footerTitleEl).fontSize) || 44;
    const width = footerTitleEl.scrollWidth;
    if (width > avail) footerTitleEl.style.fontSize = Math.max(13, Math.floor(base * avail / width * 10) / 10) + "px";
  }

  function fitBrandName() {
    if (!brandNameEl) return;
    brandNameEl.style.fontSize = "";
    const base = parseFloat(window.getComputedStyle(brandNameEl).fontSize) || 27;
    const max = Math.max(90, Math.min(window.innerWidth * 0.5, 320));
    const width = brandNameEl.scrollWidth;
    if (width > max) brandNameEl.style.fontSize = Math.max(14, Math.floor(base * max / width * 10) / 10) + "px";
  }

  function renderPageCopy() {
    if (!state.page) state.page = normalizePage();
    const page = state.page;
    brandNameLines = splitPageLines(page.brandName);
    if (!brandNameLines.length) brandNameLines = ["黑白"];
    brandMetaLines = splitPageLines(page.brandMeta);
    if (!brandMetaLines.length) brandMetaLines = [""];
    footerLines = splitPageLines(page.footerTitle);
    if (!footerLines.length) footerLines = [""];
    stopFooterRotation();
    if (brandNameEl) {
      brandNameEl.classList.remove("is-fading");
      brandNameEl.textContent = brandNameLines[0];
    }
    if (brandMetaEl) {
      brandMetaEl.classList.remove("is-fading");
      brandMetaEl.textContent = brandMetaLines[0];
    }
    if (footerMetaLeftEl) footerMetaLeftEl.textContent = page.footerMetaLeft;
    if (footerMetaRightEl) footerMetaRightEl.textContent = page.footerMetaRight;
    if (footerTitleEl) {
      footerTitleEl.classList.remove("is-fading");
      footerTitleEl.textContent = footerLines[0];
    }
    if (!editing) {
      if (footerLines.length > 1 && footerTitleEl) {
        footerLineIndex = 0;
        footerRotateTimer = window.setInterval(() => {
          if (editing || footerLines.length < 2 || !footerTitleEl) return;
          footerTitleEl.classList.add("is-fading");
          footerFadeTimer = window.setTimeout(() => {
            if (editing || footerLines.length < 2 || !footerTitleEl) return;
            footerLineIndex = (footerLineIndex + 1) % footerLines.length;
            footerTitleEl.textContent = footerLines[footerLineIndex];
            fitFooterTitle();
            footerTitleEl.classList.remove("is-fading");
          }, 1000);
        }, 7000);
      }
      brandNameIndex = 0;
      brandMetaIndex = 0;
      if (brandNameLines.length > 1 || brandMetaLines.length > 1) {
        brandRotateTimer = window.setInterval(() => {
          if (editing) return;
          const animatedName = brandNameLines.length > 1 ? brandNameEl : null;
          const animatedMeta = brandMetaLines.length > 1 ? brandMetaEl : null;
          if (!animatedName && !animatedMeta) return;
          if (animatedName) animatedName.classList.add("is-fading");
          if (animatedMeta) animatedMeta.classList.add("is-fading");
          brandFadeTimer = window.setTimeout(() => {
            if (editing) return;
            if (animatedName) {
              brandNameIndex = (brandNameIndex + 1) % brandNameLines.length;
              animatedName.textContent = brandNameLines[brandNameIndex];
              fitBrandName();
              animatedName.classList.remove("is-fading");
            }
            if (animatedMeta) {
              brandMetaIndex = (brandMetaIndex + 1) % brandMetaLines.length;
              animatedMeta.textContent = brandMetaLines[brandMetaIndex];
              animatedMeta.classList.remove("is-fading");
            }
          }, 700);
        }, 6400);
      }
    }
    fitFooterTitle();
    fitBrandName();
    const brand = document.querySelector(".brand");
    if (brand) brand.setAttribute("aria-label", (brandNameLines[0] || "黑白") + "，回到顶部");
    [[pageBrandNameInput, page.brandName], [pageBrandMetaInput, page.brandMeta], [pageFooterTitleInput, page.footerTitle], [pageFooterMetaLeftInput, page.footerMetaLeft], [pageFooterMetaRightInput, page.footerMetaRight], [pageBgmTracksInput, page.bgmTracks]].forEach((pair) => {
      if (pair[0] && document.activeElement !== pair[0]) pair[0].value = pair[1];
    });
    renderBgmTrackList();
  }

  [[pageBrandNameInput, "brandName"], [pageBrandMetaInput, "brandMeta"], [pageFooterTitleInput, "footerTitle"], [pageFooterMetaLeftInput, "footerMetaLeft"], [pageFooterMetaRightInput, "footerMetaRight"], [pageBgmTracksInput, "bgmTracks"]].forEach((pair) => {
    if (!pair[0]) return;
    pair[0].addEventListener("input", () => {
      if (!state.page) state.page = normalizePage();
      state.page[pair[1]] = pair[0].value;
      renderPageCopy();
      if (pair[1] === "bgmTracks") applyBgmTracks();
      markDirty();
    });
  });
  if (pageCopyBtn) pageCopyBtn.addEventListener("click", () => {
    if (!editing || !pageCopyEditor) return;
    pageCopyEditor.hidden = !pageCopyEditor.hidden;
    if (!pageCopyEditor.hidden) renderPageCopy();
  });
  if (pageCopyClose) pageCopyClose.addEventListener("click", () => { if (pageCopyEditor) pageCopyEditor.hidden = true; });
  if (bgmUploadBtn && bgmUploadInput) {
    bgmUploadBtn.addEventListener("click", () => bgmUploadInput.click());
    bgmUploadInput.addEventListener("change", async () => {
      const files = Array.from(bgmUploadInput.files || []);
      bgmUploadInput.value = "";
      if (!files.length) return;
      let added = 0;
      for (const file of files) {
        if (!isAudioFile(file)) {
          setEditorStatus("拖进来的不是音频；请选 mp3 / flac / wav / m4a / ogg", true);
          continue;
        }
        try {
          setEditorStatus("正在把背景音乐存进草稿…");
          const path = await putPendingAudio(file);
          if (!state.page) state.page = normalizePage();
          const existing = parseBgmTracks();
          if (!existing.includes(path)) existing.push(path);
          state.page.bgmTracks = existing.join(" | ");
          added += 1;
          markDirty();
          renderPageCopy();
          applyBgmTracks();
        } catch (error) {
          setEditorStatus("这首音乐没能存进草稿：" + (error && error.message ? error.message : "换一个试试"), true);
        }
      }
      if (added) setEditorStatus("背景音乐已放进草稿（" + added + " 首）；导出网站文件包时会一起带上");
    });
  }

  function renderAll() {
    renderPageCopy();
    if (activeNoteId) closeNote(false);
    renderPreface();
    listEl.textContent = "";
    if (editing && state.people.length === 0) {
      listEl.appendChild(make("p", "people-empty", "还没有人物。点上面的「＋ 添加人物」开始。"));
    }
    state.people.forEach((person, index) => {
      listEl.appendChild(editing ? renderEditPerson(person, index) : renderPerson(person, index));
    });
    listEl.classList.toggle("is-editing", editing);
    updateStatus();
    renderIndex();
    renderRail();
    renderVideos();
    updateSampleTag();
    scheduleMasonry();
    armReveals();
  }

  function setEditing(next) {
    if (!canEdit || editing === next) return;
    editing = next;
    if (editing) {
      closeIndex(false, true);
      closeNote(false);
      closeImageViewer(false);
      closeVideoViewer(false);
    }
    editorBar.hidden = !editing;
    if (!editing && pageCopyEditor) pageCopyEditor.hidden = true;
    editToggle.setAttribute("aria-pressed", editing ? "true" : "false");
    editToggleLabel.textContent = editing ? "完成" : "编辑";
    document.body.classList.toggle("is-editing", editing);
    if (editing) setEditorStatus(localSaveReady
      ? "编辑模式：本地保存已连接，改完会自动写进网站文件（memories.js、图片、音频）。完成后点「完成」。"
      : "编辑模式：改点东西；最上面的「序」也能写文字、放照片；人物、卡片和批注都能用「上移 / 下移」排，歌在「声隅」里改。完成后点「完成」。");
    renderAll();
  }

  function canvasToBlob(canvas, type, quality) {
    return new Promise((resolve, reject) => {
      try {
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error("encode failed"));
        }, type, quality);
      } catch (error) {
        reject(error);
      }
    });
  }

  function compressImage(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("read failed"));
      reader.onload = () => {
        const img = new Image();
        img.onload = async () => {
          try {
            const srcW = img.naturalWidth || img.width;
            const srcH = img.naturalHeight || img.height;
            if (!srcW || !srcH) throw new Error("empty image");
            const tall = srcH / srcW >= 2.5 && srcH > MAX_IMAGE_EDGE;
            let w;
            let h;
            if (tall) {
              // 长截图（聊天记录之类）：按宽度缩放，不按长边压成一条细线
              const maxW = Math.min(1600, srcW);
              let scale = Math.min(1, maxW / srcW);
              w = Math.max(1, Math.round(srcW * scale));
              h = Math.max(1, Math.round(srcH * scale));
              const maxTallHeight = 30000;
              if (h > maxTallHeight) {
                const shrink = maxTallHeight / h;
                w = Math.max(1, Math.round(w * shrink));
                h = maxTallHeight;
              }
            } else {
              const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(srcW, srcH));
              w = Math.max(1, Math.round(srcW * scale));
              h = Math.max(1, Math.round(srcH * scale));
            }
            const canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0, w, h);
            let blob = null;
            if (tall) {
              // webp 单边上限 16383，长截图用 jpg 存才不会被压小
              try {
                blob = await canvasToBlob(canvas, "image/jpeg", 0.92);
              } catch (error) {
                blob = null;
              }
              if (!blob || blob.type !== "image/jpeg") {
                blob = await canvasToBlob(canvas, "image/png");
              }
            } else {
              try {
                blob = await canvasToBlob(canvas, "image/webp", IMAGE_QUALITY);
              } catch (error) {
                blob = null;
              }
              if (!blob || blob.type !== "image/webp") {
                blob = await canvasToBlob(canvas, "image/png");
              }
            }
            resolve(blob);
          } catch (error) {
            reject(error);
          }
        };
        img.onerror = () => reject(new Error("decode failed"));
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });
  }

  if (indexToggle) {
    indexToggle.addEventListener("click", () => setIndexOpen(!indexOpen));
  }

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (imageViewer && !imageViewer.hidden) {
      event.preventDefault();
      closeImageViewer(true);
      return;
    }
    if (indexOpen) {
      event.preventDefault();
      closeIndex(true);
      return;
    }
    if (activeNoteId) {
      event.preventDefault();
      closeNote(true);
    }
  });

  editToggle.addEventListener("click", () => {
    if (editing) {
      saveState();
      setEditing(false);
    } else {
      setEditing(true);
    }
  });

  if (prefaceEditBtn) prefaceEditBtn.addEventListener("click", editPreface);
  if (prefaceStartBtn) prefaceStartBtn.addEventListener("click", editPreface);

  addPersonBtn.addEventListener("click", () => {
    if (!editing) return;
    const id = "p-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    state.people.push({ id, name: "", note: "", tags: [], entries: [], notes: [], order: [] });
    expandedPeople.add(id);
    state.sample = false;
    markDirty();
    renderAll();
    const card = Array.from(listEl.querySelectorAll(".person-card")).find((node) => node.dataset.person === id);
    const input = card && card.querySelector(".edit-name");
    if (input) {
      input.scrollIntoView({ block: "nearest", behavior: "auto" });
      input.focus();
    }
  });

  if (addSongBtn) {
    addSongBtn.addEventListener("click", () => {
      if (!editing) return;
      const id = "s-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      state.songs.push({ id, title: "", artist: "", note: "", audio: "", link: "" });
      markDirty();
      renderAll();
      focusSongTitle(id);
    });
  }

  if (addVideoBtn) {
    addVideoBtn.addEventListener("click", () => {
      if (!editing) return;
      const id = "v-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      if (!Array.isArray(state.videos)) state.videos = [];
      state.videos.push({ id, title: "", note: "", category: "", src: "", link: "" });
      expandedVideoCategories.add("未分类");
      markDirty();
      renderAll();
      focusVideoTitle(id);
    });
  }

  if (noteClose) {
    noteClose.addEventListener("click", () => closeNote(true));
  }

  if (imageViewerClose) {
    imageViewerClose.addEventListener("click", () => closeImageViewer(true));
  }
  if (videoViewerClose) videoViewerClose.addEventListener("click", () => closeVideoViewer(true));
  if (videoViewer) videoViewer.addEventListener("click", (event) => { if (event.target === videoViewer) closeVideoViewer(false); });
  if (videoViewerPlayer) {
    videoViewerPlayer.addEventListener("play", () => {
      document.querySelectorAll("video").forEach((other) => { if (other !== videoViewerPlayer && !other.paused) other.pause(); });
    });
  }
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && videoViewer && !videoViewer.hidden) {
      event.preventDefault();
      closeVideoViewer(true);
    }
  });
  if (imageViewerImg) {
    imageViewerImg.addEventListener("load", () => {
      if (imageViewer && !imageViewer.hidden) {
        sizeImageViewer();
        positionImageViewer();
      }
    });
  }

  document.addEventListener("click", (event) => {
    if (!imageViewer || imageViewer.hidden) return;
    const target = event.target;
    if (target instanceof Element && target.closest("#image-viewer, .memory__thumb")) return;
    closeImageViewer(false);
  });

  document.addEventListener("click", (event) => {
    if (!activeNoteId) return;
    const target = event.target;
    if (target instanceof Element && target.closest("#note-popover, .note-pin, .note-preview-btn")) return;
    closeNote(false);
  });

  window.addEventListener("scroll", () => {
    if (activeNoteId) updatePopoverPosition();
    if (imageViewer && !imageViewer.hidden) positionImageViewer();
  }, true);

  window.addEventListener("resize", () => {
    if (activeNoteId) updatePopoverPosition();
    if (imageViewer && !imageViewer.hidden) {
      sizeImageViewer();
      positionImageViewer();
    }
    fitFooterTitle();
    fitBrandName();
    scheduleMasonry();
  });

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(reader.error || new Error("读文件失败"));
      reader.readAsDataURL(blob);
    });
  }

  async function fetchPhoneSiteFile(rel) {
    if (!localSaveReady) throw new Error("先用「启动网站编辑.bat」打开页面，等本地保存连上再打包");
    let res;
    try {
      res = await localSaveRequest("/__save/file?path=" + encodeURIComponent(rel));
    } catch (error) {
      throw new Error("没连上本地保存窗口");
    }
    if (!res.ok) {
      if (res.status === 404 && ["index.html", "style.css", "site.js"].includes(rel)) {
        throw new Error("本地保存窗口还是旧版，关掉重开一次「启动网站编辑.bat」，刷新页面再打包");
      }
      throw new Error("读不到网站文件：" + rel);
    }
    return res.blob();
  }

  async function buildPhoneHtml(mode) {
    const siteText = async (rel) => (await fetchPhoneSiteFile(rel)).text();
    const [indexHtml, cssText, jsText] = await Promise.all([siteText("index.html"), siteText("style.css"), siteText("site.js")]);
    let faviconData = "";
    try { faviconData = await blobToDataUrl(await fetchPhoneSiteFile("favicon.svg")); } catch (error) {}
    const data = normalizeData({ sample: state.sample, page: state.page, preface: state.preface, people: state.people, songs: state.songs, videos: state.videos });
    if (mode !== "full") {
      const stripVideoBlocks = (blocks) => {
        if (!Array.isArray(blocks)) return;
        for (let i = blocks.length - 1; i >= 0; i -= 1) {
          if (blocks[i] && blocks[i].type === "video") blocks.splice(i, 1);
        }
      };
      stripVideoBlocks(data.preface && data.preface.blocks);
      for (const person of data.people) {
        for (const entry of person.entries || []) stripVideoBlocks(entry.blocks);
        for (const note of person.notes || []) stripVideoBlocks(note.blocks);
      }
      for (const song of data.songs || []) song.audio = "";
      for (const video of data.videos || []) video.src = "";
      if (data.page) data.page.bgmTracks = "";
    }
    const cache = new Map();
    const getAssetBlob = async (rel) => {
      const raw = String(rel || "").trim();
      if (!raw) return null;
      if (pendingAssets.has(raw)) return pendingAssets.get(raw).blob;
      try { return await fetchPhoneSiteFile(raw); } catch (error) { return null; }
    };
    const inlineAsset = async (raw) => {
      const value = String(raw || "").trim();
      if (!value || /^(https?:|data:|blob:)/i.test(value)) return value;
      if (cache.has(value)) return cache.get(value);
      const promise = (async () => {
        const blob = await getAssetBlob(value);
        if (!blob) return value;
        return await blobToDataUrl(blob);
      })();
      cache.set(value, promise);
      return promise;
    };
    const inlineBlocks = async (blocks) => {
      for (const block of Array.isArray(blocks) ? blocks : []) {
        if (block && (block.type === "image" || block.type === "video") && block.src) block.src = await inlineAsset(block.src);
      }
    };
    await inlineBlocks(data.preface && data.preface.blocks);
    for (const person of data.people) {
      for (const entry of person.entries || []) await inlineBlocks(entry.blocks);
      for (const note of person.notes || []) {
        await inlineBlocks(note.blocks);
        if (note.background) note.background = await inlineAsset(note.background);
      }
    }
    for (const song of data.songs || []) {
      if (song.audio) song.audio = await inlineAsset(song.audio);
    }
    for (const video of data.videos || []) {
      if (video.src) video.src = await inlineAsset(video.src);
      if (video.cover) video.cover = await inlineAsset(video.cover);
    }
    if (data.page) {
      const bgmList = String(data.page.bgmTracks || "").split(/[|｜\n]+/).map((item) => item.trim()).filter(Boolean);
      const inlinedBgm = [];
      for (const track of bgmList) inlinedBgm.push(await inlineAsset(track));
      data.page.bgmTracks = inlinedBgm.join(" | ");
    }
    const urlSet = new Set();
    cssText.replace(/url\((["']?)([^)"']+)\1\)/g, (match, quote, value) => { urlSet.add(value); return match; });
    let cssOut = cssText;
    for (const rel of urlSet) {
      if (/^(https?:|data:|blob:|#)/i.test(rel)) continue;
      const dataUrl = await inlineAsset(rel);
      if (dataUrl && dataUrl !== rel) cssOut = cssOut.split(rel).join(dataUrl);
    }
    const escapedJson = JSON.stringify(data, null, 2).replace(/<\/script/gi, "<\\/script");
    const escapedJs = jsText.replace(/<\/script/gi, "<\\/script");
    const memoriesTag = '<script>window.__PHONE_BUNDLE__ = true; window.STAR_MEMORIES = ' + escapedJson + ';</script>';
    let html = indexHtml;
    html = html.replace(/<link rel="stylesheet" href="style\.css">/, "<style>\n" + cssOut.replace(/<\/style/gi, "<\\/style") + "\n</style>");
    if (faviconData) html = html.replace(/<link rel="icon"[^>]*>/, '<link rel="icon" type="image/svg+xml" href="' + faviconData + '">');
    const scriptPattern = /<script src="memories\.js"><\/script>\s*<script src="site\.js"><\/script>/;
    if (!scriptPattern.test(html)) throw new Error("index.html 里找不到 memories.js / site.js 的引用");
    html = html.replace(scriptPattern, memoriesTag + "\n  <script>\n" + escapedJs + "\n  </script>");
    return { html, bytes: new Blob([html], { type: "text/html;charset=utf-8" }).size };
  }

  let packaging = false;
  async function packageForPhone(mode) {
    if (packaging) return;
    packaging = true;
    if (phonePackageBtn) phonePackageBtn.disabled = true;
    if (phonePackageFullBtn) phonePackageFullBtn.disabled = true;
    try {
      if (saveTimer) saveState();
      setEditorStatus(mode === "full"
        ? "正在把整站（含音视频）打包成一个文件…（视频多的话要等一会儿）"
        : "正在把文字、图片和封面打包成一个轻量手机文件…");
      const result = await buildPhoneHtml(mode);
      const blob = new Blob([result.html], { type: "text/html;charset=utf-8" });
      downloadBlob(blob, mode === "full" ? "记忆失星馆-手机-完整.html" : "记忆失星馆-手机.html");
      setEditorStatus((mode === "full" ? "已打包完整手机版：记忆失星馆-手机-完整.html（" : "已打包轻量手机版：记忆失星馆-手机.html（") + formatBytes(result.bytes) + "）" + (mode === "full" ? " · 含音视频，手机打开会比较吃力" : " · 不含音频和视频，发到手机用浏览器打开就行"));
    } catch (error) {
      setEditorStatus("打包失败：" + (error && error.message ? error.message : "再试一次"), true);
    } finally {
      packaging = false;
      if (phonePackageBtn) phonePackageBtn.disabled = false;
      if (phonePackageFullBtn) phonePackageFullBtn.disabled = false;
    }
  }
  if (phonePackageBtn) phonePackageBtn.addEventListener("click", () => { void packageForPhone("lite"); });
  if (phonePackageFullBtn) phonePackageFullBtn.addEventListener("click", () => { void packageForPhone("full"); });

  let exporting = false;
  exportBtn.addEventListener("click", async () => {
    if (exporting) return;
    exporting = true;
    exportBtn.disabled = true;
    try {
      if (saveTimer) saveState();
      setEditorStatus("正在整理网站文件包…");
      const migrated = await migrateEmbeddedImages();
      if (migrated.migrated > 0) saveState();
      const data = normalizeData({ sample: state.sample, page: state.page, preface: state.preface, people: state.people, songs: state.songs, videos: state.videos });
      const content = "// 记忆失星馆 · 内容文件（由页面里的编辑模式导出）\nwindow.STAR_MEMORIES = " +
        JSON.stringify(data, null, 2) + ";\n";
      const files = [{ name: "memories.js", data: new TextEncoder().encode(content) }];
      const used = collectAssetPaths();
      let imageCount = 0;
      let videoCount = 0;
      let audioCount = 0;
      for (const [path, asset] of pendingAssets) {
        if (!used.has(path)) continue;
        const blobType = String(asset.blob.type || "").toLowerCase();
        if (blobType.startsWith("audio/") || path.startsWith(AUDIO_DIR)) audioCount += 1;
        else if (blobType.startsWith("video/") || path.startsWith(VIDEO_DIR)) videoCount += 1;
        else imageCount += 1;
        files.push({ name: path, data: new Uint8Array(await asset.blob.arrayBuffer()) });
      }
      downloadBlob(buildZip(files), "blackwhite-files.zip");
      const parts = [];
      if (imageCount) parts.push(imageCount + " 张图片");
      if (videoCount) parts.push(videoCount + " 个视频");
      if (audioCount) parts.push(audioCount + " 个音频");
      parts.push("memories.js");
      setEditorStatus("已导出网站文件包（" + parts.join(" + ") + "）· 解压覆盖进 blackwhite 文件夹");
      if (migrated.migrated > 0) renderAll();
    } catch (error) {
      setEditorStatus("导出失败了，再点一次试试；图片、视频和音频还在这台电脑的草稿里", true);
    } finally {
      exporting = false;
      exportBtn.disabled = false;
    }
  });

  resetBtn.addEventListener("click", async () => {
    if (!window.confirm(localSaveReady ? "清空浏览器草稿并重新读取网站文件？已经写进网站文件的内容不会丢。" : "放弃这台电脑上保存的修改，恢复成 memories.js 里原来的内容？")) return;
    window.clearTimeout(saveTimer);
    saveTimer = 0;
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch (error) {
      /* ignore */
    }
    pendingAssets.forEach((asset) => {
      if (asset && asset.url) URL.revokeObjectURL(asset.url);
    });
    pendingAssets.clear();
    try {
      await idbClearAssets();
    } catch (error) {
      /* ignore */
    }
    if (localSaveReady) {
      window.location.reload();
      return;
    }
    state = normalizeData(fileData);
    expandedPeople.clear();
    activeNotePerson = "";
    activeNoteId = "";
    noteAnchor = null;
    if (notePopover) {
      notePopover.hidden = true;
      notePopover.classList.remove("has-background");
    }
    closeImageViewer(false);
    closeIndex(false);
    renderAll();
    setEditorStatus("已恢复成 memories.js 里的内容");
  });

  window.addEventListener("beforeunload", () => {
    if (saveTimer) saveState();
  });

  if (bgmAudio) {
    bgmAudio.addEventListener("ended", () => {
      if (!bgmWanted || !bgmTracks.length) return;
      loadBgmTrack(bgmIndex + 1);
      bgmAudio.volume = bgmVolumeValue();
      const attempt = bgmAudio.play();
      if (attempt && typeof attempt.catch === "function") attempt.catch(() => {});
      updateBgmButton();
    });
    bgmAudio.addEventListener("play", updateBgmButton);
    bgmAudio.addEventListener("pause", updateBgmButton);
  }
  if (bgmToggle) {
    bgmToggle.addEventListener("click", () => {
      if (!bgmAudio || !bgmTracks.length) return;
      if (bgmAudio.paused || !bgmWanted) void startBgm();
      else { bgmWanted = false; bgmAudio.pause(); updateBgmButton(); }
    });
  }
  if (bgmVolume) {
    bgmVolume.addEventListener("input", () => {
      if (bgmAudio) bgmAudio.volume = bgmVolumeValue();
    });
  }
  const startBgmOnGesture = (event) => {
    if (event && event.target instanceof Element && event.target.closest("#bgm-dock")) return;
    if (!bgmWanted && bgmTracks.length) {
      void startBgm();
      document.removeEventListener("pointerdown", startBgmOnGesture);
      document.removeEventListener("keydown", startBgmOnGesture);
    }
  };
  document.addEventListener("pointerdown", startBgmOnGesture);
  document.addEventListener("keydown", startBgmOnGesture);
  window.setTimeout(() => {
    if (bgmAudio && bgmTracks.length && !bgmWanted && bgmAudio.paused) void startBgm();
  }, 900);

  initReveal();
  renderAll();
  applyBgmTracks();
  initAtmosphere();
  window.setTimeout(() => { void autofillVideoCovers(); }, 500);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { scheduleMasonry(); fitFooterTitle(); fitBrandName(); }).catch(() => {});
  if (canEdit && params.get("edit") === "1") setEditing(true);
  if (canEdit) {
    hydrateDraftAssets().then(async (changed) => {
      if (changed) renderAll();
      const connected = await connectLocalSave();
      if (connected) {
        document.body.classList.add("has-local-save");
        if (editing) setEditorStatus("编辑模式：本地保存已连接，改完会自动写进网站文件（memories.js、图片、音频）。完成后点「完成」。");
        if (localData || pendingAssets.size > 0) saveState();
      }
    }).catch(() => {});
  }
})();