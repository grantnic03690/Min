const MIN_DURATION_SEC = 15;
const STORAGE_KEY = "nox_player_library_v1";
const CURRENT_IDX_KEY = "nox_player_current_idx_v1";

const welcomeView = document.getElementById("welcome-view");
const appShell = document.getElementById("app-shell");
const allSongsView = document.getElementById("all-songs-view");
const nowPlayingView = document.getElementById("now-playing-view");

const grantPermissionBtn = document.getElementById("grant-permission-btn");
const welcomeStatus = document.getElementById("welcome-status");

const listMenuBtn = document.getElementById("list-menu-btn");
const drawerBackdrop = document.getElementById("drawer-backdrop");
const sideDrawer = document.getElementById("side-drawer");
const themePlaceholderBtn = document.getElementById("theme-placeholder-btn");

const searchToggleBtn = document.getElementById("search-toggle-btn");
const searchBox = document.getElementById("search-box");
const searchInput = document.getElementById("search-input");
const songListEl = document.getElementById("song-list");
songListEl.addEventListener("scroll", () => {}, { passive: true });

const selectionSongsBar = document.getElementById("selection-songs-bar");
const cancelSelectBtn = document.getElementById("cancel-select-btn");
const selectedCountLabel = document.getElementById("selected-count-label");
const deleteSelectedBtn = document.getElementById("delete-selected-btn");

const confirmDeleteModal = document.getElementById("confirm-delete-modal");
const confirmDeleteMsg = document.getElementById("confirm-delete-msg");
const cancelDeleteModalBtn = document.getElementById("cancel-delete-modal-btn");
const confirmDeleteModalBtn = document.getElementById("confirm-delete-modal-btn");

const pillEq = document.getElementById("pill-eq");
const pillOpenPlayer = document.getElementById("pill-open-player");
const pillTitle = document.getElementById("pill-title");
const pillArtist = document.getElementById("pill-artist");
const pillPlayBtn = document.getElementById("pill-play-btn");
const pillIconPlay = document.getElementById("pill-icon-play");
const pillIconPause = document.getElementById("pill-icon-pause");

const navHomeBtn = document.getElementById("nav-home-btn");
const navRescanBtn = document.getElementById("nav-rescan-btn");
const navPlayerBtn = document.getElementById("nav-player-btn");

const npBackBtn = document.getElementById("np-back-btn");
const npMoreBtn = document.getElementById("np-more-btn");
const npCoverBg = document.getElementById("np-cover-bg");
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
const shuffleBtn = document.getElementById("shuffle-btn");
const repeatBtn = document.getElementById("repeat-btn");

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
let isShuffle = false;
let isRepeat = false;

const DEFAULT_COVER =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(`
  <svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <defs>
      <linearGradient id="noxGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#3c3759"/>
        <stop offset="55%" stop-color="#1a1829"/>
        <stop offset="100%" stop-color="#07070b"/>
      </linearGradient>
    </defs>
    <rect width="512" height="512" fill="url(#noxGrad)"/>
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
      cover: cover || ""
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

function enterApp() {
  welcomeView.classList.add("hidden");
  appShell.classList.remove("hidden");
  allSongsView.classList.remove("hidden");
  nowPlayingView.classList.add("hidden");
}

function switchToAllSongs() {
  closeDrawer();
  nowPlayingView.classList.add("hidden");
  allSongsView.classList.add("view-enter");
  allSongsView.classList.remove("hidden");
  navHomeBtn.classList.add("active");
  navPlayerBtn.classList.remove("active");
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      allSongsView.classList.remove("view-enter");
    });
  });
  renderSongList();
}

function switchToNowPlaying() {
  closeDrawer();
  exitSelectionMode();
  allSongsView.classList.add("hidden");
  nowPlayingView.classList.add("view-enter");
  nowPlayingView.classList.remove("hidden");
  navHomeBtn.classList.remove("active");
  navPlayerBtn.classList.add("active");
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      nowPlayingView.classList.remove("view-enter");
    });
  });
}

function applyArtwork(coverSrc) {
  const src = coverSrc && coverSrc.trim() ? coverSrc : DEFAULT_COVER;
  npCoverBg.src = src;
}

async function hydrateAllCoversAfterEnter() {
  if (isHydratingCovers) return;
  const scanner = getNativeScanner();
  if (!scanner || !scanner.extractSingleCover || !tracks.length) return;

  isHydratingCovers = true;
  try {
    let updatedAny = false;
    const batchSize = 6;
    const missingIndices = [];
    for (let i = 0; i < tracks.length; i++) {
      if (tracks[i] && !tracks[i].cover && tracks[i].uri) {
        missingIndices.push(i);
      }
    }

    for (let b = 0; b < missingIndices.length; b += batchSize) {
      const batch = missingIndices.slice(b, b + batchSize);
      await Promise.all(
        batch.map(async (idx) => {
          const t = tracks[idx];
          if (!t || !t.uri) return;
          try {
            const res = await scanner.extractSingleCover({ uri: t.uri });
            if (res && res.cover) {
              t.cover = res.cover;
              updatedAny = true;
              if (idx === currentIndex) {
                applyArtwork(t.cover);
              }
            }
          } catch (_) {}
        })
      );

      if (updatedAny) {
        for (const idx of batch) {
          const thumbEl = songListEl.querySelector(`img.song-thumb[data-track-index="${idx}"]`);
          if (thumbEl && tracks[idx] && tracks[idx].cover) {
            thumbEl.src = tracks[idx].cover;
          }
        }
        if (b % (batchSize * 4) === 0 || b + batchSize >= missingIndices.length) {
          saveLibraryToStorage();
        }
      }
      await new Promise((r) => setTimeout(r, 20));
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
    selectionSongsBar.classList.add("hidden");
    return;
  }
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
  pillIconPlay.classList.toggle("hidden", isPlayingState);
  pillIconPause.classList.toggle("hidden", !isPlayingState);
  pillEq.classList.toggle("animating", isPlayingState);

  document.querySelectorAll(".mini-bars").forEach((el) => {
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
      : `
        <div class="song-right-indicator">
          ${isActive ? `<div class="mini-bars${isPlayingState ? " animating" : ""}" data-index="${item.originalIndex}"><span></span><span></span><span></span></div>` : ""}
          <button type="button" class="row-more-btn" data-more-index="${item.originalIndex}" aria-label="Options">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
              <circle cx="12" cy="5" r="1.8"></circle>
              <circle cx="12" cy="12" r="1.8"></circle>
              <circle cx="12" cy="19" r="1.8"></circle>
            </svg>
          </button>
        </div>
      `;

    li.innerHTML = `
      <div class="song-item-left">
        <img class="song-thumb" data-track-index="${item.originalIndex}" src="${item.cover || DEFAULT_COVER}" alt="" loading="eager" />
        <div class="song-texts">
          <div class="song-item-title">${escapeHtml(item.title)}</div>
          <div class="song-item-artist">${escapeHtml(item.artist)}</div>
        </div>
      </div>
      ${rightMarkup}
    `;

    let pressTimer = null;
    let longPressTriggered = false;
    let startX = 0;
    let startY = 0;

    const cancelPress = () => {
      if (pressTimer) {
        clearTimeout(pressTimer);
        pressTimer = null;
      }
    };

    const startPress = (ev) => {
      if (ev.button !== undefined && ev.button !== 0) return;
      longPressTriggered = false;
      startX = ev.clientX || 0;
      startY = ev.clientY || 0;
      cancelPress();
      pressTimer = setTimeout(() => {
        longPressTriggered = true;
        if (!isSelectionMode) {
          enterSelectionMode(item.originalIndex);
        } else {
          toggleTrackSelection(item.originalIndex);
        }
      }, 520);
    };

    const movePress = (ev) => {
      if (!pressTimer) return;
      const dx = Math.abs((ev.clientX || 0) - startX);
      const dy = Math.abs((ev.clientY || 0) - startY);
      if (dx > 8 || dy > 8) {
        cancelPress();
      }
    };

    li.addEventListener("pointerdown", startPress);
    li.addEventListener("pointermove", movePress);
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

    const moreBtn = li.querySelector(".row-more-btn");
    if (moreBtn) {
      moreBtn.addEventListener("pointerdown", (ev) => ev.stopPropagation());
      moreBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        openRowMenuForIndex(item.originalIndex, ev.clientY);
      });
    }
    songListEl.appendChild(li);
  }
}


const rowMenuBackdrop = document.getElementById("row-menu-backdrop");
const rowMenuCard = document.getElementById("row-menu-card");
const rowMenuSelectBtn = document.getElementById("row-menu-select-btn");
const rowMenuDeleteBtn = document.getElementById("row-menu-delete-btn");
let rowMenuTargetIndex = -1;

function openRowMenuForIndex(idx, clientY) {
  rowMenuTargetIndex = idx;
  const maxTop = window.innerHeight - 165;
  const topPx = Math.max(70, Math.min(maxTop, (clientY || 320) - 20));
  rowMenuCard.style.top = `${topPx}px`;
  rowMenuCard.style.bottom = "auto";
  rowMenuBackdrop.classList.remove("hidden");
}

function closeRowMenu() {
  rowMenuBackdrop.classList.add("hidden");
  rowMenuTargetIndex = -1;
}

rowMenuBackdrop.addEventListener("click", (e) => {
  if (e.target === rowMenuBackdrop) closeRowMenu();
});

rowMenuSelectBtn.addEventListener("click", () => {
  const idx = rowMenuTargetIndex;
  closeRowMenu();
  if (idx >= 0) enterSelectionMode(idx);
});

rowMenuDeleteBtn.addEventListener("click", () => {
  const idx = rowMenuTargetIndex;
  closeRowMenu();
  if (idx >= 0) {
    selectedIndices.clear();
    selectedIndices.add(idx);
    deleteSelectedBtn.click();
  }
});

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
  pillTitle.textContent = track.title;
  pillArtist.textContent = track.artist;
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

function pickNextIndex() {
  if (!tracks.length) return -1;
  if (isShuffle && tracks.length > 1) {
    let next = Math.floor(Math.random() * tracks.length);
    if (next === currentIndex) next = (currentIndex + 1) % tracks.length;
    return next;
  }
  return (currentIndex + 1) % tracks.length;
}

function pickPrevIndex() {
  if (!tracks.length) return -1;
  if (isShuffle && tracks.length > 1) {
    let prev = Math.floor(Math.random() * tracks.length);
    if (prev === currentIndex) prev = (currentIndex - 1 + tracks.length) % tracks.length;
    return prev;
  }
  return (currentIndex - 1 + tracks.length) % tracks.length;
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
      pillTitle.textContent = "No Songs >= 15s Found";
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
    pillTitle.textContent = "No Song Selected";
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
listMenuBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  isDrawerOpen() ? closeDrawer() : openDrawer();
});
drawerBackdrop.addEventListener("click", closeDrawer);
themePlaceholderBtn.addEventListener("click", () => {});

pillOpenPlayer.addEventListener("click", switchToNowPlaying);
pillPlayBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  togglePlayPause();
});

navHomeBtn.addEventListener("click", switchToAllSongs);
navRescanBtn.addEventListener("click", () => scanDeviceMusic(false, true));
navPlayerBtn.addEventListener("click", switchToNowPlaying);

npBackBtn.addEventListener("click", switchToAllSongs);
npMoreBtn.addEventListener("click", () => scanDeviceMusic(false, true));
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

prevBtn.addEventListener("click", () => {
  if (!tracks.length) return;
  playTrackAt(pickPrevIndex());
});

nextBtn.addEventListener("click", () => {
  if (!tracks.length) return;
  playTrackAt(pickNextIndex());
});

shuffleBtn.addEventListener("click", () => {
  isShuffle = !isShuffle;
  shuffleBtn.classList.toggle("active", isShuffle);
});

repeatBtn.addEventListener("click", () => {
  isRepeat = !isRepeat;
  repeatBtn.classList.toggle("active", isRepeat);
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
    if (isRepeat && currentIndex >= 0) {
      playTrackAt(currentIndex);
      return;
    }
    playTrackAt(pickNextIndex());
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
