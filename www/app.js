const MIN_DURATION_SEC = 15;

const welcomeView = document.getElementById("welcome-view");
const appShell = document.getElementById("app-shell");
const nowPlayingView = document.getElementById("now-playing-view");
const allSongsView = document.getElementById("all-songs-view");

const grantPermissionBtn = document.getElementById("grant-permission-btn");
const manualPickBtn = document.getElementById("manual-pick-btn");
const welcomeStatus = document.getElementById("welcome-status");

const toListBtn = document.getElementById("to-list-btn");
const backToPlayerBtn = document.getElementById("back-to-player-btn");
const menuRescanBtn = document.getElementById("menu-rescan-btn");
const searchToggleBtn = document.getElementById("search-toggle-btn");
const searchBox = document.getElementById("search-box");
const searchInput = document.getElementById("search-input");
const filePicker = document.getElementById("file-picker");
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

// کاور پیش‌فرض مینیمال تیره/بنفش (SVG Data URI)
const DEFAULT_COVER =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(`
  <svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <defs>
      <radialGradient id="g1" cx="50%" cy="35%" r="65%">
        <stop offset="0%" stop-color="#6b46c1"/>
        <stop offset="55%" stop-color="#241646"/>
        <stop offset="100%" stop-color="#0b0914"/>
      </radialGradient>
    </defs>
    <rect width="512" height="512" fill="url(#g1)"/>
    <circle cx="256" cy="240" r="110" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="2"/>
    <circle cx="256" cy="240" r="56" fill="rgba(157,123,255,0.16)"/>
  </svg>
`);

function getNativeScanner() {
  const cap = window.Capacitor;
  if (!cap || !cap.isNativePlatform || !cap.isNativePlatform()) return null;
  return cap.Plugins && cap.Plugins.MusicScanner ? cap.Plugins.MusicScanner : null;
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
    empty.innerHTML = `<div class="song-texts"><div class="song-item-title">No songs found</div><div class="song-item-artist">Tracks under 15s are filtered out</div></div>`;
    songListEl.appendChild(empty);
    return;
  }

  for (const item of filteredTracks) {
    const li = document.createElement("li");
    const isActive = item.originalIndex === currentIndex;
    li.className = `song-item${isActive ? " active" : ""}`;
    li.innerHTML = `
      <div class="song-item-left">
        <img class="song-thumb" src="${item.cover || DEFAULT_COVER}" alt="" />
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
  const track = tracks[index];

  npTitle.textContent = track.title;
  npArtist.textContent = track.artist;
  miniTitle.textContent = track.title;
  miniArtist.textContent = track.artist;
  applyArtwork(track.cover);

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
  if (!tracks.length) {
    filePicker.click();
    return;
  }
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

async function scanDeviceMusic() {
  const scanner = getNativeScanner();
  if (!scanner) {
    enterApp();
    return;
  }

  welcomeStatus.textContent = "Scanning device audio...";
  try {
    const res = await scanner.scanAudioFiles({
      minDurationMs: MIN_DURATION_SEC * 1000
    });

    const rawList = res && Array.isArray(res.tracks) ? res.tracks : [];
    const cap = window.Capacitor;

    tracks = rawList
      .filter((t) => Number(t.duration || 0) >= MIN_DURATION_SEC)
      .map((t) => ({
        title: t.title || "Unknown Track",
        artist: t.artist || "Unknown Artist",
        duration: Number(t.duration || 0),
        src: cap.convertFileSrc ? cap.convertFileSrc(t.uri) : t.uri,
        cover: t.cover || ""
      }));

    localStorage.setItem("min_player_permitted", "1");
    enterApp();

    if (tracks.length > 0) {
      loadTrackAt(0, false);
    } else {
      npTitle.textContent = "No Songs >= 15s Found";
      npArtist.textContent = "Tap + to add audio files";
      renderSongList();
    }
  } catch (err) {
    welcomeStatus.textContent = "Scan failed. You can pick files manually.";
    console.error(err);
  }
}

async function requestPermissionAndScan() {
  const scanner = getNativeScanner();
  if (!scanner) {
    enterApp();
    filePicker.click();
    return;
  }

  try {
    const perm = await scanner.checkAndRequestPermission();
    if (perm && perm.granted) {
      await scanDeviceMusic();
    } else {
      welcomeStatus.textContent = "Audio permission was denied.";
    }
  } catch (err) {
    welcomeStatus.textContent = "Could not request permission.";
    console.error(err);
  }
}

function getDurationFromBlobUrl(url) {
  return new Promise((resolve) => {
    const probe = new Audio();
    probe.preload = "metadata";
    const timeout = setTimeout(() => {
      probe.src = "";
      resolve(0);
    }, 3500);

    probe.onloadedmetadata = () => {
      clearTimeout(timeout);
      resolve(Number.isFinite(probe.duration) ? probe.duration : 0);
    };
    probe.onerror = () => {
      clearTimeout(timeout);
      resolve(0);
    };
    probe.src = url;
  });
}

filePicker.addEventListener("change", async (e) => {
  const files = Array.from(e.target.files || []);
  if (!files.length) return;

  const added = [];
  for (const file of files) {
    const url = URL.createObjectURL(file);
    const dur = await getDurationFromBlobUrl(url);
    if (dur >= MIN_DURATION_SEC) {
      const cleanName = file.name.replace(/\.[^/.]+$/, "");
      added.push({
        title: cleanName,
        artist: "Local Audio",
        duration: dur,
        src: url,
        cover: ""
      });
    } else {
      URL.revokeObjectURL(url);
    }
  }

  if (added.length) {
    tracks = added;
    enterApp();
    loadTrackAt(0, true);
  }
});

grantPermissionBtn.addEventListener("click", requestPermissionAndScan);
manualPickBtn.addEventListener("click", () => {
  enterApp();
  filePicker.click();
});

toListBtn.addEventListener("click", switchToAllSongs);
backToPlayerBtn.addEventListener("click", switchToNowPlaying);
miniOpenBtn.addEventListener("click", switchToNowPlaying);
menuRescanBtn.addEventListener("click", scanDeviceMusic);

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
  const scanner = getNativeScanner();
  if (scanner && localStorage.getItem("min_player_permitted") === "1") {
    await scanDeviceMusic();
  }
})();
