const MIN_DURATION_SEC = 15;
const STORAGE_KEY = "min_player_library_v8";
const CURRENT_IDX_KEY = "min_player_current_idx_v8";

const welcomeView = document.getElementById("welcome-view");
const appShell = document.getElementById("app-shell");
const nowPlayingView = document.getElementById("now-playing-view");
const allSongsView = document.getElementById("all-songs-view");

const grantPermissionBtn = document.getElementById("grant-permission-btn");
const welcomeStatus = document.getElementById("welcome-status");

const toListBtn = document.getElementById("to-list-btn");
const drawerToggleBtn = document.getElementById("drawer-toggle-btn");
const drawerBackdrop = document.getElementById("drawer-backdrop");
const sideDrawer = document.getElementById("side-drawer");
const themePlaceholderBtn = document.getElementById("theme-placeholder-btn");

const menuRescanBtn = document.getElementById("menu-rescan-btn");
const searchToggleBtn = document.getElementById("search-toggle-btn");
const searchBox = document.getElementById("search-box");
const searchInput = document.getElementById("search-input");
const songListEl = document.getElementById("song-list");

const normalSongsBar = document.getElementById("normal-songs-bar");
const selectionSongsBar = document.getElementById("selection-songs-bar");
const cancelSelectBtn = document.getElementById("cancel-select-btn");
const selectedCountLabel = document.getElementById("selected-count-label");
const deleteSelectedBtn = document.getElementById("delete-selected-btn");

const confirmDeleteModal = document.getElementById("confirm-delete-modal");
const confirmDeleteMsg = document.getElementById("confirm-delete-msg");
const cancelDeleteModalBtn = document.getElementById("cancel-delete-modal-btn");
const confirmDeleteModalBtn = document.getElementById("confirm-delete-modal-btn");

const coverImg = document.getElementById("cover-img");
const npTitle = document.getElementById("np-title");
const npArtist = document.getElementById("np-artist");
const currentTimeEl = document.getElementById("current-time");
const totalTimeEl = document.getElementById("total-time");
const seekSlider = document.getElementById("seek-slider");
const seekFill = document.getElementById("seek-fill");

const prevBtn = document.getElementById("prev-btn");
const playPauseBtn = document.getElementById("play-pause-btn");
const nextBtn = document.getElementById("next-btn");
const iconPlay = document.getElementById("icon-play");
const iconPause = document.getElementById("icon-pause");

const miniOpenBtn = document.getElementById("mini-open-btn");
const miniCover = document.getElementById("mini-cover");
const miniTitle = document.getElementById("mini-title");
const miniArtist = document.getElementById("mini-artist");
const miniPlayBtn = document.getElementById("mini-play-btn");
const miniIconPlay = document.getElementById("mini-icon-play");
const miniIconPause = document.getElementById("mini-icon-pause");

let tracks = [];
let filteredTracks = [];
let currentIndex = -1;
let isPlayingState = false;
let currentPosSec = 0;
let currentDurSec = 0;
let isSeeking = false;
let isScanning = false;
let isHydratingCovers = false;

let isSelectionMode = false;
let selectedIndices = new Set();

const DEFAULT_COVER =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(`
  <svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <defs>
      <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#473382"/>
        <stop offset="50%" stop-color="#1d3557"/>
        <stop offset="100%" stop-color="#09090e"/>
      </linearGradient>
    </defs>
    <rect width="512" height="512" fill="url(#bgGrad)"/>
  </svg>
`);

function getNativeScanner() {
  const cap = window.Capacitor;
  if (!cap || !cap.isNativePlatform || !cap.isNativePlatform()) return null;
  return cap.Plugins && cap.Plugins.MusicScanner ? cap.Plugins.MusicScanner : null;
}

function setSeekVisual(percent) {
  const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
  seekSlider.value = clamped;
  seekFill.style.width = `${clamped}%`;
}

function applyTwoColorGradientFromSrc(src) {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => {
    try {
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      const w = 32;
      const h = 32;
      canvas.width = w;
      canvas.height = h;
      ctx.drawImage(img, 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h).data;

      const buckets = new Map();
      for (let i = 0; i < data.length; i += 4) {
        const a = data[i + 3];
        if (a < 128) continue;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];

        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const sat = max === 0 ? 0 : (max - min) / max;
        const lum = (r + g + b) / 3;

        if (lum < 16) continue;
        const weight = 1 + sat * 2.8;

        const qr = Math.min(224, Math.floor(r / 32) * 32 + 16);
        const qg = Math.min(224, Math.floor(g / 32) * 32 + 16);
        const qb = Math.min(224, Math.floor(b / 32) * 32 + 16);

        const key = `${qr},${qg},${qb}`;
        const entry = buckets.get(key) || { score: 0, count: 0, rSum: 0, gSum: 0, bSum: 0 };
        entry.score += weight;
        entry.count += 1;
        entry.rSum += r;
        entry.gSum += g;
        entry.bSum += b;
        buckets.set(key, entry);
      }

      const sorted = Array.from(buckets.values())
        .map((e) => ({
          score: e.score,
          r: Math.round(e.rSum / e.count),
          g: Math.round(e.gSum / e.count),
          b: Math.round(e.bSum / e.count)
        }))
        .sort((a, b) => b.score - a.score);

      const first = sorted[0] || { r: 118, g: 82, b: 204 };
      let second = sorted.find((c) => Math.hypot(c.r - first.r, c.g - first.g, c.b - first.b) > 44);
      if (!second) {
        second = sorted[1] || {
          r: Math.min(225, Math.round(first.r * 0.65 + 40)),
          g: Math.min(225, Math.round(first.g * 0.65 + 56)),
          b: Math.min(225, Math.round(first.b * 0.65 + 72))
        };
      }

      const boost = (c) => {
        const lum = (c.r + c.g + c.b) / 3;
        const factor = lum < 65 ? 1.55 : 0.96;
        return {
          r: Math.min(235, Math.max(34, Math.round(c.r * factor))),
          g: Math.min(235, Math.max(34, Math.round(c.g * factor))),
          b: Math.min(235, Math.max(42, Math.round(c.b * factor)))
        };
      };

      const d1 = boost(first);
      const d2 = boost(second);

      document.documentElement.style.setProperty("--np-c1", `${d1.r}, ${d1.g}, ${d1.b}`);
      document.documentElement.style.setProperty("--np-c2", `${d2.r}, ${d2.g}, ${d2.b}`);

      const brighter = (d1.r + d1.g + d1.b) >= (d2.r + d2.g + d2.b) ? d1 : d2;
      const accR = Math.min(255, Math.round(brighter.r * 0.65 + 95));
      const accG = Math.min(255, Math.round(brighter.g * 0.65 + 95));
      const accB = Math.min(255, Math.round(brighter.b * 0.65 + 95));
      document.documentElement.style.setProperty("--np-accent", `rgb(${accR}, ${accG}, ${accB})`);
    } catch (_) {}
  };
  img.src = src;
}

function isOggTrack(track) {
  const title = (track.title || "").toLowerCase();
  const uri = (track.uri || track.src || "").toLowerCase();
  return title.endsWith(".ogg") || uri.includes(".ogg");
}

function saveLibraryToStorage() {
  try {
    const slim = tracks.map(({ id, title, artist, duration, uri, cover }) => ({
      id,
      title,
      artist,
      duration,
      uri,
      cover: cover && cover.length < 180000 ? cover : ""
    }));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(slim));
    if (currentIndex >= 0) {
      localStorage.setItem(CURRENT_IDX_KEY, String(currentIndex));
    }
  } catch (_) {}
}

function loadLibraryFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || !parsed.length) return null;
    return parsed
      .filter((t) => !isOggTrack(t) && (Number(t.duration || 0) === 0 || Number(t.duration || 0) >= MIN_DURATION_SEC))
      .map((t) => ({
        id: t.id,
        title: t.title || "Unknown Track",
        artist: t.artist || "Unknown Artist",
        duration: Number(t.duration || 0),
        uri: t.uri || "",
        cover: t.cover || ""
      }));
  } catch (_) {
    return null;
  }
}

function openDrawer() {
  drawerBackdrop.classList.remove("hidden");
  sideDrawer.classList.add("open");
  sideDrawer.setAttribute("aria-hidden", "false");
}

function closeDrawer() {
  sideDrawer.classList.remove("open");
  sideDrawer.setAttribute("aria-hidden", "true");
  drawerBackdrop.classList.add("hidden");
}

function isDrawerOpen() {
  return sideDrawer.classList.contains("open");
}

function showViewDirect(targetEl, hideEl) {
  if (hideEl) {
    hideEl.classList.add("hidden");
    hideEl.classList.remove("view-enter");
  }
  targetEl.classList.remove("hidden");
  targetEl.classList.add("view-enter");
  requestAnimationFrame(() => {
    targetEl.classList.remove("view-enter");
  });
}

function enterApp() {
  if (!welcomeView.classList.contains("hidden")) {
    welcomeView.classList.add("hidden");
  }
  appShell.classList.remove("hidden");
  if (nowPlayingView.classList.contains("hidden") && allSongsView.classList.contains("hidden")) {
    showViewDirect(nowPlayingView, null);
  }
}

function switchToAllSongs() {
  closeDrawer();
  showViewDirect(allSongsView, nowPlayingView);
  renderSongList();
}

function switchToNowPlaying() {
  closeDrawer();
  exitSelectionMode();
  showViewDirect(nowPlayingView, allSongsView);
}

function applyArtwork(coverSrc) {
  const src = coverSrc && coverSrc.trim() ? coverSrc : DEFAULT_COVER;
  coverImg.src = src;
  miniCover.src = src;
  applyTwoColorGradientFromSrc(src);
}

async function hydrateAllCoversAfterEnter() {
  if (isHydratingCovers) return;
  const scanner = getNativeScanner();
  if (!scanner || !scanner.extractSingleCover || !tracks.length) return;

  isHydratingCovers = true;
  try {
    let updatedAny = false;
    for (let i = 0; i < tracks.length; i++) {
      const t = tracks[i];
      if (!t || t.cover || !t.uri) continue;
      try {
        const res = await scanner.extractSingleCover({ uri: t.uri });
        if (res && res.cover) {
          t.cover = res.cover;
          updatedAny = true;
          if (i === currentIndex) {
            applyArtwork(t.cover);
          }
          if (i % 10 === 0) {
            saveLibraryToStorage();
            if (!allSongsView.classList.contains("hidden") && !isSelectionMode) {
              renderSongList();
            }
          }
        }
      } catch (_) {}
      await new Promise((r) => setTimeout(r, 45));
    }
    if (updatedAny) {
      saveLibraryToStorage();
      if (!allSongsView.classList.contains("hidden") && !isSelectionMode) {
        renderSongList();
      }
    }
  } finally {
    isHydratingCovers = false;
  }
}

function updateSelectionBarUI() {
  if (!isSelectionMode) {
    normalSongsBar.classList.remove("hidden");
    selectionSongsBar.classList.add("hidden");
    return;
  }
  normalSongsBar.classList.add("hidden");
  selectionSongsBar.classList.remove("hidden");
  selectedCountLabel.textContent = `${selectedIndices.size} selected`;
}

function enterSelectionMode(initialOriginalIndex) {
  closeDrawer();
  isSelectionMode = true;
  selectedIndices.clear();
  if (typeof initialOriginalIndex === "number" && initialOriginalIndex >= 0) {
    selectedIndices.add(initialOriginalIndex);
  }
  updateSelectionBarUI();
  renderSongList();
}

function exitSelectionMode() {
  isSelectionMode = false;
  selectedIndices.clear();
  updateSelectionBarUI();
  renderSongList();
}

function toggleTrackSelection(originalIndex) {
  if (selectedIndices.has(originalIndex)) {
    selectedIndices.delete(originalIndex);
  } else {
    selectedIndices.add(originalIndex);
  }
  if (selectedIndices.size === 0) {
    exitSelectionMode();
    return;
  }
  updateSelectionBarUI();
  renderSongList();
}

function updatePlayStateUI() {
  document.body.classList.toggle("is-playing", isPlayingState);
  iconPlay.classList.toggle("hidden", isPlayingState);
  iconPause.classList.toggle("hidden", !isPlayingState);
  miniIconPlay.classList.toggle("hidden", isPlayingState);
  miniIconPause.classList.toggle("hidden", !isPlayingState);

  document.querySelectorAll(".eq-bars").forEach((el) => {
    const isCurrent = Number(el.dataset.index) === currentIndex;
    el.classList.toggle("animating", isPlayingState && isCurrent);
  });
}

function renderSongList() {
  const q = (searchInput.value || "").trim().toLowerCase();
  filteredTracks = tracks
    .map((t, idx) => ({ ...t, originalIndex: idx }))
    .filter((t) => !q || t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q));

  songListEl.innerHTML = "";
  if (!filteredTracks.length) {
    const empty = document.createElement("li");
    empty.className = "song-item";
    empty.innerHTML = `<div class="song-texts"><div class="song-item-title">No songs found</div><div class="song-item-artist">Tracks under 15s and .ogg are excluded</div></div>`;
    songListEl.appendChild(empty);
    return;
  }

  for (const item of filteredTracks) {
    const li = document.createElement("li");
    const isActive = item.originalIndex === currentIndex;
    const isSelected = selectedIndices.has(item.originalIndex);
    li.className = `song-item${isActive ? " active" : ""}${isSelected ? " selected" : ""}`;

    const rightMarkup = isSelectionMode
      ? `<div class="select-check">${isSelected ? "✓" : ""}</div>`
      : `<div class="eq-bars${isActive && isPlayingState ? " animating" : ""}" data-index="${item.originalIndex}"><span></span><span></span><span></span></div>`;

    li.innerHTML = `
      <div class="song-item-left">
        <img class="song-thumb" src="${item.cover || DEFAULT_COVER}" alt="" loading="lazy" />
        <div class="song-texts">
          <div class="song-item-title">${escapeHtml(item.title)}</div>
          <div class="song-item-artist">${escapeHtml(item.artist)}</div>
        </div>
      </div>
      ${rightMarkup}
    `;

    let pressTimer = null;
    let longPressTriggered = false;

    const startPress = () => {
      longPressTriggered = false;
      pressTimer = setTimeout(() => {
        longPressTriggered = true;
        if (!isSelectionMode) {
          enterSelectionMode(item.originalIndex);
        } else {
          toggleTrackSelection(item.originalIndex);
        }
      }, 420);
    };

    const cancelPress = () => {
      if (pressTimer) {
        clearTimeout(pressTimer);
        pressTimer = null;
      }
    };

    li.addEventListener("pointerdown", startPress);
    li.addEventListener("pointerup", cancelPress);
    li.addEventListener("pointercancel", cancelPress);
    li.addEventListener("pointerleave", cancelPress);

    li.addEventListener("click", () => {
      if (longPressTriggered) {
        longPressTriggered = false;
        return;
      }
      if (isSelectionMode) {
        toggleTrackSelection(item.originalIndex);
      } else {
        playTrackAt(item.originalIndex);
      }
    });

    songListEl.appendChild(li);
  }
}

function escapeHtml(str = "") {
  return str
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function loadTrackAt(index, autoPlay = false) {
  if (index < 0 || index >= tracks.length) return;
  currentIndex = index;
  try { localStorage.setItem(CURRENT_IDX_KEY, String(currentIndex)); } catch (_) {}

  const track = tracks[index];
  currentPosSec = 0;
  currentDurSec = track.duration || 0;

  npTitle.textContent = track.title;
  npArtist.textContent = track.artist;
  miniTitle.textContent = track.title;
  miniArtist.textContent = track.artist;
  applyArtwork(track.cover);

  setSeekVisual(0);
  currentTimeEl.textContent = "0:00";
  totalTimeEl.textContent = formatTime(currentDurSec);
  renderSongList();

  const scanner = getNativeScanner();
  if (autoPlay && scanner && scanner.nativePlay) {
    isPlayingState = true;
    updatePlayStateUI();
    scanner.nativePlay({
      uri: track.uri,
      title: track.title,
      artist: track.artist
    }).catch(() => {});
  } else {
    isPlayingState = false;
    updatePlayStateUI();
  }
}

function playTrackAt(index) {
  loadTrackAt(index, true);
}

async function togglePlayPause() {
  if (!tracks.length) return;
  const scanner = getNativeScanner();
  if (!scanner) return;

  if (currentIndex === -1) {
    loadTrackAt(0, true);
    return;
  }

  if (!isPlayingState && currentPosSec === 0 && scanner.nativePlay) {
    const track = tracks[currentIndex];
    isPlayingState = true;
    updatePlayStateUI();
    await scanner.nativePlay({
      uri: track.uri,
      title: track.title,
      artist: track.artist
    });
  } else if (scanner.nativeToggle) {
    await scanner.nativeToggle();
  }
}

async function scanDeviceMusic(silent = false, hydrateCoversAfter = false) {
  if (isScanning) return;
  const scanner = getNativeScanner();
  if (!scanner) {
    enterApp();
    return;
  }

  isScanning = true;
  if (!silent) {
    welcomeStatus.textContent = "Scanning all folders...";
  }

  try {
    const res = await scanner.scanAudioFiles({
      minDurationMs: MIN_DURATION_SEC * 1000
    });

    const rawList = res && Array.isArray(res.tracks) ? res.tracks : [];
    const prevCoverByUri = new Map();
    for (const old of tracks) {
      if (old.uri && old.cover) prevCoverByUri.set(old.uri, old.cover);
    }

    tracks = rawList
      .filter((t) => {
        const hasTitle = !!(t.title && String(t.title).trim().length > 0);
        const dur = Number(t.duration || 0);
        return hasTitle && !isOggTrack(t) && (dur === 0 || dur >= MIN_DURATION_SEC);
      })
      .map((t) => ({
        id: t.id,
        title: String(t.title).trim(),
        artist: (t.artist && String(t.artist).trim()) || "Unknown Artist",
        duration: Number(t.duration || 0),
        uri: t.uri || "",
        cover: prevCoverByUri.get(t.uri) || ""
      }));

    saveLibraryToStorage();
    enterApp();

    if (tracks.length > 0) {
      const savedIdx = Number(localStorage.getItem(CURRENT_IDX_KEY) || "0");
      const targetIdx = savedIdx >= 0 && savedIdx < tracks.length ? savedIdx : 0;
      if (currentIndex < 0 || currentIndex >= tracks.length) {
        loadTrackAt(targetIdx, false);
      } else {
        renderSongList();
      }

      if (hydrateCoversAfter) {
        hydrateAllCoversAfterEnter();
      }
    } else {
      npTitle.textContent = "No Songs >= 15s Found";
      npArtist.textContent = "Tap rescan to check again";
      renderSongList();
    }
  } catch (err) {
    if (!silent) {
      welcomeStatus.textContent = "Scan failed. Please check permission.";
    }
    console.error(err);
  } finally {
    isScanning = false;
  }
}

async function requestPermissionAndScan() {
  const scanner = getNativeScanner();
  if (!scanner) {
    enterApp();
    return;
  }

  try {
    welcomeStatus.textContent = "Requesting permission...";
    const perm = await scanner.checkAndRequestPermission();
    let granted = !!(perm && perm.granted);
    if (!granted && scanner.hasPermission) {
      const check = await scanner.hasPermission();
      granted = !!(check && check.granted);
    }
    if (granted) {
      await scanDeviceMusic(false, true);
    } else {
      welcomeStatus.textContent = "Permission not granted.";
    }
  } catch (err) {
    welcomeStatus.textContent = "Could not request permission.";
    console.error(err);
  }
}

async function exitAppNow() {
  const scanner = getNativeScanner();
  if (scanner && scanner.exitAppNative) {
    try {
      await scanner.exitAppNative();
      return;
    } catch (_) {}
  }
  if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App) {
    window.Capacitor.Plugins.App.exitApp();
  } else {
    window.close();
  }
}

deleteSelectedBtn.addEventListener("click", () => {
  if (!selectedIndices.size) return;
  const count = selectedIndices.size;
  confirmDeleteMsg.textContent =
    count === 1
      ? "Do you want to permanently delete this song from your device?"
      : `Do you want to permanently delete these ${count} songs from your device?`;
  confirmDeleteModal.classList.remove("hidden");
});

cancelDeleteModalBtn.addEventListener("click", () => {
  confirmDeleteModal.classList.add("hidden");
});

confirmDeleteModalBtn.addEventListener("click", async () => {
  confirmDeleteModal.classList.add("hidden");
  if (!selectedIndices.size) return;

  const indicesToDelete = Array.from(selectedIndices);
  const urisToDelete = indicesToDelete
    .map((idx) => tracks[idx] && tracks[idx].uri)
    .filter(Boolean);

  const scanner = getNativeScanner();
  if (scanner && scanner.deleteTracksPermanently && urisToDelete.length) {
    try {
      await scanner.deleteTracksPermanently({ uris: urisToDelete });
    } catch (_) {}
  }

  const removeSet = new Set(indicesToDelete);
  const currentUri = currentIndex >= 0 && tracks[currentIndex] ? tracks[currentIndex].uri : "";
  tracks = tracks.filter((_, idx) => !removeSet.has(idx));

  saveLibraryToStorage();
  exitSelectionMode();

  if (!tracks.length) {
    currentIndex = -1;
    npTitle.textContent = "No Songs Left";
    npArtist.textContent = "Min Player";
    miniTitle.textContent = "No Song Selected";
    miniArtist.textContent = "Min Player";
    applyArtwork("");
    setSeekVisual(0);
    return;
  }

  const newIdx = currentUri ? tracks.findIndex((t) => t.uri === currentUri) : 0;
  loadTrackAt(newIdx >= 0 ? newIdx : 0, false);
});

function handleBackAction() {
  if (!confirmDeleteModal.classList.contains("hidden")) {
    confirmDeleteModal.classList.add("hidden");
    return;
  }

  if (isDrawerOpen()) {
    closeDrawer();
    return;
  }

  if (isSelectionMode) {
    exitSelectionMode();
    return;
  }

  if (!welcomeView.classList.contains("hidden")) {
    exitAppNow();
    return;
  }

  if (!nowPlayingView.classList.contains("hidden")) {
    switchToAllSongs();
    return;
  }

  exitAppNow();
}

window.addEventListener("minNativeBack", handleBackAction);
document.addEventListener("backbutton", (e) => {
  e.preventDefault();
  handleBackAction();
}, false);

grantPermissionBtn.addEventListener("click", requestPermissionAndScan);
toListBtn.addEventListener("click", switchToAllSongs);
drawerToggleBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  if (isDrawerOpen()) {
    closeDrawer();
  } else {
    openDrawer();
  }
});
drawerBackdrop.addEventListener("click", closeDrawer);
themePlaceholderBtn.addEventListener("click", () => {});

miniOpenBtn.addEventListener("click", () => {
  switchToNowPlaying();
});

menuRescanBtn.addEventListener("click", () => scanDeviceMusic(false, true));
cancelSelectBtn.addEventListener("click", exitSelectionMode);

searchToggleBtn.addEventListener("click", () => {
  searchBox.classList.toggle("hidden");
  if (!searchBox.classList.contains("hidden")) {
    searchInput.focus();
  } else {
    searchInput.value = "";
    renderSongList();
  }
});

searchInput.addEventListener("input", renderSongList);

playPauseBtn.addEventListener("click", togglePlayPause);
miniPlayBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  togglePlayPause();
});

prevBtn.addEventListener("click", () => {
  if (!tracks.length) return;
  const prevIdx = (currentIndex - 1 + tracks.length) % tracks.length;
  playTrackAt(prevIdx);
});

nextBtn.addEventListener("click", () => {
  if (!tracks.length) return;
  const nextIdx = (currentIndex + 1) % tracks.length;
  playTrackAt(nextIdx);
});

seekSlider.addEventListener("input", () => {
  isSeeking = true;
  const pct = Number(seekSlider.value) || 0;
  setSeekVisual(pct);
  if (currentDurSec > 0) {
    currentTimeEl.textContent = formatTime((pct / 100) * currentDurSec);
  }
});

seekSlider.addEventListener("change", async () => {
  const pct = Number(seekSlider.value) || 0;
  setSeekVisual(pct);
  if (currentDurSec > 0) {
    const targetSec = (pct / 100) * currentDurSec;
    currentPosSec = targetSec;
    const scanner = getNativeScanner();
    if (scanner && scanner.nativeSeek) {
      await scanner.nativeSeek({ positionSec: targetSec });
    }
  }
  isSeeking = false;
});

function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

function setupNativeListeners() {
  const scanner = getNativeScanner();
  if (!scanner || !scanner.addListener) return;

  scanner.addListener("playbackState", (data) => {
    if (!data) return;
    isPlayingState = !!data.isPlaying;
    updatePlayStateUI();

    if (typeof data.durationSec === "number" && data.durationSec > 0) {
      currentDurSec = data.durationSec;
      totalTimeEl.textContent = formatTime(currentDurSec);
    }

    if (!isSeeking && typeof data.positionSec === "number" && data.positionSec >= 0) {
      currentPosSec = data.positionSec;
      currentTimeEl.textContent = formatTime(currentPosSec);
      if (currentDurSec > 0) {
        setSeekVisual((currentPosSec / currentDurSec) * 100);
      }
    }
  });

  scanner.addListener("trackCompleted", () => {
    if (!tracks.length) return;
    const nextIdx = (currentIndex + 1) % tracks.length;
    playTrackAt(nextIdx);
  });
}

(async function init() {
  applyArtwork("");
  setupNativeListeners();

  const cached = loadLibraryFromStorage();
  if (cached && cached.length > 0) {
    tracks = cached;
    enterApp();
    const savedIdx = Number(localStorage.getItem(CURRENT_IDX_KEY) || "0");
    loadTrackAt(savedIdx >= 0 && savedIdx < tracks.length ? savedIdx : 0, false);
  }

  const scanner = getNativeScanner();
  if (scanner) {
    let hasPerm = cached && cached.length > 0;
    if (!hasPerm && scanner.hasPermission) {
      try {
        const p = await scanner.hasPermission();
        hasPerm = !!(p && p.granted);
      } catch (_) {}
    }
    if (hasPerm) {
      await scanDeviceMusic(true, true);
    }
  }
})();
