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

// انتخاب فایل‌های صوتی
fileInput.addEventListener("change", (e) => {
  const files = Array.from(e.target.files);
  if (!files.length) return;

  playlist = files;
  currentIndex = 0;
  loadTrack(currentIndex);
  playAudio();
});

function loadTrack(index) {
  const file = playlist[index];
  if (!file) return;

  const url = URL.createObjectURL(file);
  audio.src = url;

  // حذف پسوند فایل از اسم آهنگ
  const cleanName = file.name.replace(/\.[^/.]+$/, "");
  trackTitle.textContent = cleanName;
  trackIndex.textContent = `${index + 1} / ${playlist.length}`;
}

function playAudio() {
  if (!playlist.length) return;
  audio.play();
  document.body.classList.add("playing");
  playIcon.classList.add("hidden");
  pauseIcon.classList.remove("hidden");
}

function pauseAudio() {
  audio.pause();
  document.body.classList.remove("playing");
  playIcon.classList.remove("hidden");
  pauseIcon.classList.add("hidden");
}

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

// آپدیت نوار پیشرفت
audio.addEventListener("timeupdate", () => {
  if (!audio.duration) return;
  const percent = (audio.currentTime / audio.duration) * 100;
  progressBar.value = percent;
  currentTimeEl.textContent = formatTime(audio.currentTime);
});

audio.addEventListener("loadedmetadata", () => {
  durationEl.textContent = formatTime(audio.duration);
});

// جابه‌جایی دستی در آهنگ
progressBar.addEventListener("input", () => {
  if (!audio.duration) return;
  audio.currentTime = (progressBar.value / 100) * audio.duration;
});

// رفتن خودکار به آهنگ بعدی
audio.addEventListener("ended", () => {
  nextBtn.click();
});

function formatTime(sec) {
  if (isNaN(sec)) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

