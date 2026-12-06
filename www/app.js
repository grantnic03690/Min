const MIN_DURATION_SEC = 15;
const STORAGE_KEY = "min_player_library_v4";
const CURRENT_IDX_KEY = "min_player_current_idx_v4";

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

const DEFAULT_COVER =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(`
  <svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <defs>
      <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#4f29ab"/>
        <stop offset="55%" stop-color="#221247"/>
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

function setSeekVisual(percent) {
  const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
  seekSlider.value = clamped;
  seekFill.style.width = `${clamped}%`;
}

// استخراج ۳ رنگ پرکاربرد واقعی از عکس کاور و ساخت بک‌گراند گرادیانت بلور صرفاً برای صفحه Now Playing
function applyThreeColorGradientFromSrc(src) {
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

      // گروه‌بندی رنگ‌ها در سطل‌های کوانتایزه‌شده (هر کانال در بازه 32 تایی)
      const buckets = new Map();
      for (let i = 0; i < data.length; i += 4) {
        const a = data[i + 3];
        if (a < 128) continue;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];

        const qr = Math.min(224, Math.floor(r / 32) * 32 + 16);
        const qg = Math.min(224, Math.floor(g / 32) * 32 + 16);
        const qb = Math.min(224, Math.floor(b / 32) * 32 + 16);

        const key = `${qr},${qg},${qb}`;
        const entry = buckets.get(key) || { count: 0, rSum: 0, gSum: 0, bSum: 0, r: qr, g: qg, b: qb };
        entry.count += 1;
        entry.rSum += r;
        entry.gSum += g;
        entry.bSum += b;
        buckets.set(key, entry);
      }

      const sorted = Array.from(buckets.values())
        .map((e) => ({
          count: e.count,
          r: Math.round(e.rSum / e.count),
          g: Math.round(e.gSum / e.count),
          b: Math.round(e.bSum / e.count)
        }))
        .sort((a, b) => b.count - a.count);

      // انتخاب ۳ رنگ متمایز از بیشترین تکرارها
      const picked = [];
      for (const cand of sorted) {
        const isDistinct = picked.every((p) => {
          const dist = Math.hypot(p.r - cand.r, p.g - cand.g, p.b - cand.b);
          return dist > 48;
        });
        if (isDistinct) {
          picked.push(cand);
        }
        if (picked.length === 3) break;
      }

      while (picked.length < 3) {
        const fallback = sorted[picked.length] || { r: 78, g: 46, b: 145 };
        picked.push(fallback);
      }

      const [c1, c2, c3] = picked;
      document.documentElement.style.setProperty("--np-c1", `${c1.r}, ${c1.g}, ${c1.b}`);
      document.documentElement.style.setProperty("--np-c2", `${c2.r}, ${c2.g}, ${c2.b}`);
      document.documentElement.style.setProperty("--np-c3", `${c3.r}, ${c3.g}, ${c3.b}`);

      // رنگ شاخص اسلایدر و دکمه‌ها از روشن‌ترین/اشباع‌ترین رنگ انتخاب‌شده
      const brightest = [c1, c2, c3].sort((a, b) => (b.r + b.g + b.b) - (a.r + a.g + a.b))[0];
      const accR = Math.min(255, Math.round(brightest.r * 0.65 + 90));
      const accG = Math.min(255, Math.round(brightest.g * 0.65 + 90));
      const accB = Math.min(255, Math.round(brightest.b * 0.65 + 90));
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
      cover: cover && cover.length < 150000 ? cover : ""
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
      .filter((t) => Number(t.duration || 0) >= MIN_DURATION_SEC && !isOggTrack(t))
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

function smoothShowView(targetEl, hideEl) {
  if (hideEl && !hideEl.classList.contains("hidden")) {
    hideEl.classList.add("hidden");
  }
  targetEl.classList.add("view-enter");
  targetEl.classList.remove("hidden");
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      targetEl.classList.remove("view-enter");
    });
  });
}

function enterApp() {
  if (!welcomeView.classList.contains("hidden")) {
    welcomeView.classList.add("hidden");
  }
  if (appShell.classList.contains("hidden")) {
    smoothShowView(appShell, null);
  }
}

function switchToAllSongs() {
  smoothShowView(allSongsView, nowPlayingView);
  renderSongList();
}

function switchToNowPlaying() {
  smoothShowView(nowPlayingView, allSongsView);
}

function applyArtwork(coverSrc) {
  const src = coverSrc && coverSrc.trim() ? coverSrc : DEFAULT_COVER;
  coverImg.src = src;
  miniCover.src = src;
  applyThreeColorGradientFromSrc(src);
}

// لود کردن عکس تمام آهنگ‌ها بعد از اتمام کامل اسکن و ورود به برنامه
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
          if (i % 6 === 0) {
            saveLibraryToStorage();
            if (!allSongsView.classList.contains("hidden")) {
              renderSongList();
            }
          }
        }
      } catch (_) {}
    }
    if (updatedAny) {
      saveLibraryToStorage();
      if (!allSongsView.classList.contains("hidden")) {
        renderSongList();
      }
    }
  } finally {
    isHydratingCovers = false;
  }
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
    li.className = `song-item${isActive ? " active" : ""}`;
    li.innerHTML = `
      <div class="song-item-left">
        <img class="song-thumb" src="${item.cover || DEFAULT_COVER}" alt="" loading="lazy" />
        <div class="song-texts">
          <div class="song-item-title">${escapeHtml(item.title)}</div>
          <div class="song-item-artist">${escapeHtml(item.artist)}</div>
        </div>
      </div>
      <div class="eq-bars${isActive && isPlayingState ? " animating" : ""}" data-index="${item.originalIndex}">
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

// اسکن سریع آهنگ‌ها بدون لود کاور در مرحله اول
async function scanDeviceMusic(silent = false, hydrateCoversAfter = false) {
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
      minDurationMs: MIN_DURATION_SEC * 1000
    });

    const rawList = res && Array.isArray(res.tracks) ? res.tracks : [];
    const prevCoverByUri = new Map();
    for (const old of tracks) {
      if (old.uri && old.cover) prevCoverByUri.set(old.uri, old.cover);
    }

    tracks = rawList
      .filter((t) => Number(t.duration || 0) >= MIN_DURATION_SEC && !isOggTrack(t))
      .map((t) => ({
        id: t.id,
        title: t.title || "Unknown Track",
        artist: t.artist || "Unknown Artist",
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

// با دادن دسترسی بلافاصله و خودکار اسکن شروع می‌شود
async function requestPermissionAndScan() {
  const scanner = getNativeScanner();
  if (!scanner) {
    enterApp();
    return;
  }

  try {
    welcomeStatus.textContent = "Requesting permission...";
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

function handleBackAction() {
  if (!welcomeView.classList.contains("hidden")) {
    if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App) {
      window.Capacitor.Plugins.App.exitApp();
    }
    return;
  }

  // اگر در صفحه پلیر هستیم، به صفحه All Songs می‌رویم و از برنامه خارج نمی‌شویم
  if (allSongsView.classList.contains("hidden")) {
    switchToAllSongs();
    return;
  }

  // اگر در صفحه All Songs هستیم، از برنامه خارج می‌شویم
  if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App) {
    window.Capacitor.Plugins.App.exitApp();
  } else {
    window.close();
  }
}

window.addEventListener("minNativeBack", handleBackAction);
document.addEventListener("backbutton", (e) => {
  e.preventDefault();
  handleBackAction();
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
