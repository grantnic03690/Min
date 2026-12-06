const MIN_DURATION_SECONDS = 15;
const AUDIO_EXTENSIONS = [
  ".mp3", ".m4a", ".aac", ".ogg", ".wav",
  ".flac", ".opus", ".wma", ".amr", ".3gp", ".aiff"
];

const welcomeScreen = document.getElementById("welcome-screen");
const playerScreen = document.getElementById("player-screen");
const grantBtn = document.getElementById("grant-btn");
const fallbackPickerBtn = document.getElementById("fallback-picker-btn");
const rescanBtn = document.getElementById("rescan-btn");

const fileInput = document.getElementById("file-input");
const audio = document.getElementById("audio");
const playBtn = document.getElementById("play-btn");
const playIcon = document.getElementById("play-icon");
const pauseIcon = document.getElementById("pause-icon");
const prevBtn = document.getElementById("prev-btn");
const nextBtn = document.getElementById("next-btn");
const progressBar = document.getElementById("progress-bar");
const currentTimeEl = document.getElementById("current-time");
const durationEl = document.getElementById("duration");
const trackTitle = document.getElementById("track-title");
const trackIndex = document.getElementById("track-index");

let playlist = [];
let currentIndex = 0;
let isScanning = false;

function getCapacitorPlugins() {
  const cap = window.Capacitor;
  if (!cap || !cap.isNativePlatform || !cap.isNativePlatform()) {
    return null;
  }
  const plugins = cap.Plugins || {};
  return {
    Filesystem: plugins.Filesystem
  };
}

function hasAudioExtension(filename = "") {
  const lower = filename.toLowerCase();
  return AUDIO_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function cleanTrackName(filename = "") {
  return filename.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " ").trim() || "بدون نام";
}

function getAudioDurationFromUrl(src) {
  return new Promise((resolve) => {
    const probe = new Audio();
    probe.preload = "metadata";
    const timer = setTimeout(() => {
      probe.src = "";
      resolve(0);
    }, 3500);

    probe.onloadedmetadata = () => {
      clearTimeout(timer);
      const dur = Number.isFinite(probe.duration) ? probe.duration : 0;
      resolve(dur);
    };

    probe.onerror = () => {
      clearTimeout(timer);
      resolve(0);
    };

    probe.src = src;
  });
}

function showPlayer() {
  welcomeScreen.classList.add("hidden");
  playerScreen.classList.remove("hidden");
}

function showWelcome() {
  playerScreen.classList.add("hidden");
  welcomeScreen.classList.remove("hidden");
}

// درخواست دسترسی و شروع اسکن در اندروید
async function requestAccessAndScan() {
  if (isScanning) return;
  const plugins = getCapacitorPlugins();

  if (!plugins || !plugins.Filesystem) {
    // اگر در مرورگر باز شده بود، مستقیم وارد پلیر شود و انتخاب فایل بدهد
    showPlayer();
    trackTitle.textContent = "آهنگی انتخاب نشده";
    trackIndex.textContent = "برای انتخاب فایل + را بزنید";
    return;
  }

  try {
    const perm = await plugins.Filesystem.requestPermissions();
    const status = perm?.publicStorage;
    if (status !== "granted") {
      trackIndex.textContent = "دسترسی به فایل‌ها داده نشد";
      return;
    }

    localStorage.setItem("min_permission_granted", "1");
    showPlayer();
    await scanAllMusic(plugins.Filesystem);
  } catch (err) {
    console.error(err);
    showPlayer();
    trackTitle.textContent = "خطا در دسترسی به حافظه";
    trackIndex.textContent = "می‌توانید از دکمه + فایل انتخاب کنید";
  }
}

// پیمایش بازگشتی پوشه‌ها برای پیدا کردن تمام فرمت‌های صوتی
async function collectAudioFilesRecursively(Filesystem, path, directory, results, depth = 0) {
  if (depth > 8) return;

  try {
    const res = await Filesystem.readdir({
      path,
      directory
    });

    for (const entry of res.files || []) {
      const name = entry.name || "";
      if (name.startsWith(".")) continue;

      const fullPath = path ? `${path}/${name}` : name;

      if (entry.type === "directory") {
        await collectAudioFilesRecursively(Filesystem, fullPath, directory, results, depth + 1);
      } else if (entry.type === "file" && hasAudioExtension(name)) {
        results.push({ name, path: fullPath, directory });
      }
    }
  } catch (_) {
    // برخی زیرپوشه‌های سیستمی ممکن است قابل خواندن نباشند؛ رد می‌شویم
  }
}

async function scanAllMusic(Filesystem) {
  if (isScanning) return;
  isScanning = true;
  pauseAudio();

  trackTitle.textContent = "در حال اسکن موسیقی‌ها...";
  trackIndex.textContent = "فیلتر فایل‌های زیر ۱۵ ثانیه فعال است";

  const candidates = [];
  const roots = ["Music", "Download", "Downloads", "Podcasts", "Audio", ""];

  for (const root of roots) {
    await collectAudioFilesRecursively(Filesystem, root, "EXTERNAL_STORAGE", candidates, 0);
  }

  // حذف تکراری‌ها بر اساس مسیر
  const uniqueMap = new Map();
  for (const item of candidates) {
    uniqueMap.set(`${item.directory}:${item.path}`, item);
  }
  const uniqueCandidates = Array.from(uniqueMap.values());

  const validTracks = [];
  for (let i = 0; i < uniqueCandidates.length; i++) {
    const item = uniqueCandidates[i];
    trackIndex.textContent = `بررسی ${i + 1} از ${uniqueCandidates.length}...`;

    try {
      const uriRes = await Filesystem.getUri({
        path: item.path,
        directory: item.directory
      });
      const webSrc = window.Capacitor.convertFileSrc(uriRes.uri);
      const duration = await getAudioDurationFromUrl(webSrc);

      if (duration >= MIN_DURATION_SECONDS) {
        validTracks.push({
          title: cleanTrackName(item.name),
          src: webSrc,
          duration
        });
      }
    } catch (_) {
      // فایل خراب یا غیرقابل پخش نادیده گرفته می‌شود
    }
  }

  isScanning = false;
  playlist = validTracks;

  if (!playlist.length) {
    trackTitle.textContent = "موسیقی بالای ۱۵ ثانیه پیدا نشد";
    trackIndex.textContent = "با دکمه + فایل اضافه کنید یا دوباره اسکن بزنید";
    return;
  }

  currentIndex = 0;
  loadTrack(0);
}

function loadTrack(index) {
  const track = playlist[index];
  if (!track) return;

  audio.src = track.src;
  trackTitle.textContent = track.title;
  trackIndex.textContent = `${index + 1} / ${playlist.length}`;
  progressBar.value = 0;
  currentTimeEl.textContent = "0:00";
  durationEl.textContent = track.duration ? formatTime(track.duration) : "0:00";
}

function playAudio() {
  if (!playlist.length || !audio.src) return;
  audio.play().then(() => {
    document.body.classList.add("playing");
    playIcon.classList.add("hidden");
    pauseIcon.classList.remove("hidden");
  }).catch(() => {});
}

function pauseAudio() {
  audio.pause();
  document.body.classList.remove("playing");
  playIcon.classList.remove("hidden");
  pauseIcon.classList.add("hidden");
}

// انتخاب دستی فایل‌ها (همچنان با فیلتر ۱۵ ثانیه)
fileInput.addEventListener("change", async (e) => {
  const files = Array.from(e.target.files || []);
  if (!files.length) return;

  trackTitle.textContent = "بررسی مدت‌زمان فایل‌ها...";
  trackIndex.textContent = "فقط فایل‌های ۱۵ ثانیه به بالا اضافه می‌شوند";

  const filtered = [];
  for (const file of files) {
    const url = URL.createObjectURL(file);
    const duration = await getAudioDurationFromUrl(url);
    if (duration >= MIN_DURATION_SECONDS) {
      filtered.push({
        title: cleanTrackName(file.name),
        src: url,
        duration
      });
    } else {
      URL.revokeObjectURL(url);
    }
  }

  if (!filtered.length) {
    trackTitle.textContent = "همه فایل‌ها زیر ۱۵ ثانیه بودند";
    trackIndex.textContent = "فایل موسیقی طولانی‌تری انتخاب کنید";
    return;
  }

  playlist = filtered;
  currentIndex = 0;
  loadTrack(0);
  playAudio();
});

grantBtn.addEventListener("click", requestAccessAndScan);

fallbackPickerBtn.addEventListener("click", () => {
  showPlayer();
  trackTitle.textContent = "آهنگی انتخاب نشده";
  trackIndex.textContent = "برای انتخاب فایل + را لمس کنید";
  fileInput.click();
});

rescanBtn.addEventListener("click", async () => {
  const plugins = getCapacitorPlugins();
  if (plugins && plugins.Filesystem) {
    await scanAllMusic(plugins.Filesystem);
  } else {
    fileInput.click();
  }
});

playBtn.addEventListener("click", () => {
  if (!playlist.length) {
    fileInput.click();
    return;
  }
  audio.paused ? playAudio() : pauseAudio();
});

prevBtn.addEventListener("click", () => {
  if (!playlist.length) return;
  currentIndex = (currentIndex - 1 + playlist.length) % playlist.length;
  loadTrack(currentIndex);
  playAudio();
});

nextBtn.addEventListener("click", () => {
  if (!playlist.length) return;
  currentIndex = (currentIndex + 1) % playlist.length;
  loadTrack(currentIndex);
  playAudio();
});

audio.addEventListener("timeupdate", () => {
  if (!audio.duration) return;
  const percent = (audio.currentTime / audio.duration) * 100;
  progressBar.value = percent;
  currentTimeEl.textContent = formatTime(audio.currentTime);
});

audio.addEventListener("loadedmetadata", () => {
  if (audio.duration) {
    durationEl.textContent = formatTime(audio.duration);
  }
});

progressBar.addEventListener("input", () => {
  if (!audio.duration) return;
  audio.currentTime = (progressBar.value / 100) * audio.duration;
});

audio.addEventListener("ended", () => {
  nextBtn.click();
});

function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

// شروع اولیه اپ
(async function init() {
  const plugins = getCapacitorPlugins();
  if (plugins && plugins.Filesystem && localStorage.getItem("min_permission_granted") === "1") {
    showPlayer();
    await scanAllMusic(plugins.Filesystem);
  } else {
    showWelcome();
  }
})();
