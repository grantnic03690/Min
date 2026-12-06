const MIN_DURATION_SEC = 15;
const STORAGE_KEY = "min_player_library_v2";
const CURRENT_IDX_KEY = "min_player_current_idx_v2";

const welcomeView = document.getElementById("welcome-view");
const appShell = document.getElementById("app-shell");
const nowPlayingView = document.getElementById("now-playing-view");
const allSongsView = document.getElementById("all-songs-view");

const grantPermissionBtn = document.getElementById("grant-permission-btn");
const welcomeStatus = document.getElementById("welcome-status");

const toListBtn = document.getElementById("to-list-btn");
const backToPlayerBtn = document.getElementById("back-to-player-btn");
const menuRescanBtn = document.getElementById("menu-rescan-btn");
const searchToggleBtn = document.getElementById("search-toggle-btn");
const searchBox = document.getElementById("search-box");
const searchInput = document.getElementById("search-input");
const songListEl = document.getElementById("song-list");

const bgBlurImg = document.getElementById("bg-blur-img");
const coverImg = document.getElementById("cover-img");
const npTitle = document.getElementById("np-title");
const npArtist = document.getElementById("np-artist");
const currentTimeEl = document.getElementById("current-time");
const totalTimeEl = document.getElementById("total-time");
const seekSlider = document.getElementById("seek-slider");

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

const audio = document.getElementById("audio-engine");

let tracks = [];
let filteredTracks = [];
let currentIndex = -1;
let isSeeking = false;
let isScanning = false;

// کاور مربعی مینیمال تیره/بنفش (بدون دایره توخالی)
const DEFAULT_COVER =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(`
  <svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <defs>
      <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#3a1f75"/>
        <stop offset="50%" stop-color="#191133"/>
        <stop offset="100%" stop-color="#0b0914"/>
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
      cover: cover && cover.length < 140000 ? cover : ""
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
    const cap = window.Capacitor;
    return parsed
      .filter((t) => Number(t.duration || 0) >= MIN_DURATION_SEC && !isOggTrack(t))
      .map((t) => ({
        id: t.id,
        title: t.title || "Unknown Track",
        artist: t.artist || "Unknown Artist",
        duration: Number(t.duration || 0),
        uri: t.uri,
        src: cap && cap.convertFileSrc && t.uri ? cap.convertFileSrc(t.uri) : t.uri,
        cover: t.cover || ""
      }));
  } catch (_) {
    return null;
  }
}

function enterApp() {
  welcomeView.classList.add("hidden");
  appShell.classList.remove("hidden");
}

function switchToAllSongs() {
  nowPlayingView.classList.add("hidden");
  allSongsView.classList.remove("hidden");
  renderSongList();
}

function switchToNowPlaying() {
  allSongsView.classList.add("hidden");
  nowPlayingView.classList.remove("hidden");
}

function applyArtwork(coverSrc) {
  const src = coverSrc && coverSrc.trim() ? coverSrc : DEFAULT_COVER;
  coverImg.src = src;
  miniCover.src = src;
  bgBlurImg.style.backgroundImage = `url("${src}")`;
}

async function ensureCoverForTrack(index) {
  const track = tracks[index];
  if (!track || track.cover || !track.uri) return;
  const scanner = getNativeScanner();
  if (!scanner || !scanner.extractSingleCover) return;
  try {
    const res = await scanner.extractSingleCover({ uri: track.uri });
    if (res && res.cover) {
      track.cover = res.cover;
      if (index === currentIndex) {
        applyArtwork(track.cover);
      }
      saveLibraryToStorage();
      renderSongList();
    }
  } catch (_) {}
}

async function syncForegroundService() {
  const scanner = getNativeScanner();
  if (!scanner || !scanner.setPlaybackForeground) return;
  const active = !audio.paused && !!audio.src && currentIndex >= 0 && tracks[currentIndex];
  const current = active ? tracks[currentIndex] : null;
  try {
    await scanner.setPlaybackForeground({
      active,
      title: current ? current.title : "Min Player",
      artist: current ? current.artist : "Offline Playback"
    });
  } catch (_) {}
}

function updatePlayStateUI() {
  const playing = !audio.paused && !!audio.src;
  document.body.classList.toggle("is-playing", playing);

  iconPlay.classList.toggle("hidden", playing);
  iconPause.classList.toggle("hidden", !playing);

  miniIconPlay.classList.toggle("hidden", playing);
  miniIconPause.classList.toggle("hidden", !playing);

  document.querySelectorAll(".eq-bars").forEach((el) => {
    const isCurrent = Number(el.dataset.index) === currentIndex;
    el.classList.toggle("animating", playing && isCurrent);
  });

  syncForegroundService();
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
    li.className = `song-item${isActive ? " active" : ""}`;
    li.innerHTML = `
      <div class="song-item-left">
        <img class="song-thumb" src="${item.cover || DEFAULT_COVER}" alt="" loading="lazy" />
        <div class="song-texts">
          <div class="song-item-title">${escapeHtml(item.title)}</div>
          <div class="song-item-artist">${escapeHtml(item.artist)}</div>
        </div>
      </div>
      <div class="eq-bars${isActive && !audio.paused ? " animating" : ""}" data-index="${item.originalIndex}">
        <span></span><span></span><span></span>
      </div>
    `;
    li.addEventListener("click", () => {
      playTrackAt(item.originalIndex);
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

  npTitle.textContent = track.title;
  npArtist.textContent = track.artist;
  miniTitle.textContent = track.title;
  miniArtist.textContent = track.artist;
  applyArtwork(track.cover);
  ensureCoverForTrack(index);

  audio.src = track.src;
  seekSlider.value = 0;
  currentTimeEl.textContent = "0:00";
  totalTimeEl.textContent = formatTime(track.duration);

  renderSongList();

  if (autoPlay) {
    audio.play().then(updatePlayStateUI).catch(updatePlayStateUI);
  } else {
    updatePlayStateUI();
  }
}

function playTrackAt(index) {
  loadTrackAt(index, true);
}

function togglePlayPause() {
  if (!tracks.length) return;
  if (currentIndex === -1) {
    loadTrackAt(0, true);
    return;
  }
  if (audio.paused) {
    audio.play().then(updatePlayStateUI).catch(updatePlayStateUI);
  } else {
    audio.pause();
    updatePlayStateUI();
  }
}

async function scanDeviceMusic(silent = false, includeCovers = false) {
  if (isScanning) return;
  const scanner = getNativeScanner();
  if (!scanner) {
    enterApp();
    return;
  }

  isScanning = true;
  if (!silent) {
    welcomeStatus.textContent = "Scanning device audio...";
  }

  try {
    const res = await scanner.scanAudioFiles({
      minDurationMs: MIN_DURATION_SEC * 1000,
      includeCovers
    });

    const rawList = res && Array.isArray(res.tracks) ? res.tracks : [];
    const cap = window.Capacitor;

    // حفظ کاورهای قبلی برای جلوگیری از از بین رفتن کاورها در اسکن‌های بعدی
    const prevCoverByUri = new Map();
    for (const old of tracks) {
      if (old.uri && old.cover) prevCoverByUri.set(old.uri, old.cover);
    }

    const nextTracks = rawList
      .filter((t) => Number(t.duration || 0) >= MIN_DURATION_SEC && !isOggTrack(t))
      .map((t) => ({
        id: t.id,
        title: t.title || "Unknown Track",
        artist: t.artist || "Unknown Artist",
        duration: Number(t.duration || 0),
        uri: t.uri,
        src: cap.convertFileSrc ? cap.convertFileSrc(t.uri) : t.uri,
        cover: t.cover || prevCoverByUri.get(t.uri) || ""
      }));

    tracks = nextTracks;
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
    const perm = await scanner.checkAndRequestPermission();
    if (perm && perm.granted) {
      await scanDeviceMusic(false, true);
    } else {
      welcomeStatus.textContent = "Audio permission was denied.";
    }
  } catch (err) {
    welcomeStatus.textContent = "Could not request permission.";
    console.error(err);
  }
}

document.addEventListener("backbutton", (e) => {
  e.preventDefault();
  if (!allSongsView.classList.contains("hidden")) {
    switchToNowPlaying();
    return;
  }
  if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App) {
    window.Capacitor.Plugins.App.minimizeApp();
  }
}, false);

grantPermissionBtn.addEventListener("click", requestPermissionAndScan);

toListBtn.addEventListener("click", switchToAllSongs);
backToPlayerBtn.addEventListener("click", switchToNowPlaying);
miniOpenBtn.addEventListener("click", switchToNowPlaying);
menuRescanBtn.addEventListener("click", () => scanDeviceMusic(false, true));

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
miniPlayBtn.addEventListener("click", togglePlayPause);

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

audio.addEventListener("timeupdate", () => {
  if (isSeeking || !audio.duration) return;
  seekSlider.value = (audio.currentTime / audio.duration) * 100;
  currentTimeEl.textContent = formatTime(audio.currentTime);
});

audio.addEventListener("loadedmetadata", () => {
  if (Number.isFinite(audio.duration) && audio.duration > 0) {
    totalTimeEl.textContent = formatTime(audio.duration);
  }
});

seekSlider.addEventListener("input", () => {
  isSeeking = true;
  if (audio.duration) {
    currentTimeEl.textContent = formatTime((seekSlider.value / 100) * audio.duration);
  }
});

seekSlider.addEventListener("change", () => {
  if (audio.duration) {
    audio.currentTime = (seekSlider.value / 100) * audio.duration;
  }
  isSeeking = false;
});

audio.addEventListener("play", updatePlayStateUI);
audio.addEventListener("pause", updatePlayStateUI);
audio.addEventListener("ended", () => {
  if (!tracks.length) return;
  const nextIdx = (currentIndex + 1) % tracks.length;
  playTrackAt(nextIdx);
});

function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

(async function init() {
  applyArtwork("");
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
      await scanDeviceMusic(true, !(cached && cached.length > 0));
    }
  }
})();
