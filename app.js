const CIRCUMFERENCE = 2 * Math.PI * 90; // ~565.48

const STATE = { IDLE: 'idle', RUNNING: 'running', PAUSED: 'paused' };
const MODE = { WORK: 'work', SHORT_BREAK: 'short_break', LONG_BREAK: 'long_break' };

const DEFAULT_MINUTES = {
  [MODE.WORK]: 25,
  [MODE.SHORT_BREAK]: 5,
  [MODE.LONG_BREAK]: 15,
};

const modeLabels = {
  [MODE.WORK]: '专注工作中',
  [MODE.SHORT_BREAK]: '短休息',
  [MODE.LONG_BREAK]: '长休息',
};

const modeColors = {
  [MODE.WORK]: '#e74c3c',
  [MODE.SHORT_BREAK]: '#2ecc71',
  [MODE.LONG_BREAK]: '#3498db',
};

// ── DOM refs ──

const timeDisplay = document.getElementById('time-display');
const modeDisplay = document.getElementById('mode-display');
const progressCircle = document.getElementById('progress-circle');
const btnStart = document.getElementById('btn-start');
const btnPause = document.getElementById('btn-pause');
const btnReset = document.getElementById('btn-reset');
const sessionDots = document.getElementById('session-dots').querySelectorAll('.dot');
const completedCount = document.getElementById('completed-count');
let audioCtx = null;

async function initAudio() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') await audioCtx.resume();
  } catch (_) {
    // Ignore audio errors (autoplay policy, unsupported, etc.)
  }
}

function playAlarm() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    const now = audioCtx.currentTime;
    [0, 0.15, 0.3].forEach((offset, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = i === 0 ? 880 : i === 1 ? 1100 : 660;
      gain.gain.setValueAtTime(0.3, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.25);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.25);
    });
  } catch (_) {}
}

const workInput = document.getElementById('work-duration');
const shortBreakInput = document.getElementById('short-break-duration');
const longBreakInput = document.getElementById('long-break-duration');

// ── State ──

let timerState = STATE.IDLE;
let currentMode = MODE.WORK;
let timeLeft = 25 * 60; // seconds
let totalDuration = 25 * 60;
let intervalId = null;
let endAtMs = null;
let completedSessions = 0;
let sessionsInCycle = 0;

// ── Helpers ──

function clampNumber(n, min, max) {
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

function getMinutesFromInput(input, fallbackMinutes) {
  const raw = input.valueAsNumber;
  const min = Number.isFinite(input.minAsNumber) ? input.minAsNumber : 1;
  const max = Number.isFinite(input.maxAsNumber) ? input.maxAsNumber : 60;

  if (!Number.isFinite(raw)) return clampNumber(fallbackMinutes, min, max);
  return clampNumber(Math.round(raw), min, max);
}

function getDuration(mode) {
  switch (mode) {
    case MODE.WORK: return getMinutesFromInput(workInput, DEFAULT_MINUTES[MODE.WORK]) * 60;
    case MODE.SHORT_BREAK: return getMinutesFromInput(shortBreakInput, DEFAULT_MINUTES[MODE.SHORT_BREAK]) * 60;
    case MODE.LONG_BREAK: return getMinutesFromInput(longBreakInput, DEFAULT_MINUTES[MODE.LONG_BREAK]) * 60;
    default: return DEFAULT_MINUTES[MODE.WORK] * 60;
  }
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// ── UI updates ──

function updateDisplay() {
  timeDisplay.textContent = formatTime(timeLeft);
  const pct = timeLeft / totalDuration;
  progressCircle.style.strokeDashoffset = CIRCUMFERENCE * (1 - pct);
}

function updateModeUI() {
  modeDisplay.textContent = modeLabels[currentMode];
  progressCircle.style.stroke = modeColors[currentMode];

  // Update dots
  sessionDots.forEach((dot, i) => {
    dot.classList.remove('active', 'completed');
    if (currentMode === MODE.WORK) {
      if (i < sessionsInCycle) dot.classList.add('completed');
      if (i === sessionsInCycle) dot.classList.add('active');
    } else {
      if (i < sessionsInCycle) dot.classList.add('completed');
    }
  });

  completedCount.textContent = completedSessions;
}

function updateButtonState() {
  switch (timerState) {
    case STATE.IDLE:
      btnStart.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg> 开始';
      btnStart.disabled = false;
      btnPause.disabled = true;
      break;
    case STATE.RUNNING:
      btnStart.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg> 开始';
      btnStart.disabled = true;
      btnPause.disabled = false;
      break;
    case STATE.PAUSED:
      btnStart.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg> 继续';
      btnStart.disabled = false;
      btnPause.disabled = true;
      break;
  }
}

function refreshAll() {
  updateDisplay();
  updateModeUI();
  updateButtonState();
}

// ── Timer logic ──

function startTimer() {
  if (timerState === STATE.RUNNING) return;

  if (timerState === STATE.IDLE) {
    totalDuration = getDuration(currentMode);
    timeLeft = totalDuration;
  }

  timerState = STATE.RUNNING;
  initAudio(); // unlock/resume audio in a user gesture
  refreshAll();

  endAtMs = Date.now() + timeLeft * 1000;
  let lastShown = timeLeft;

  intervalId = setInterval(() => {
    const remaining = Math.max(0, Math.ceil((endAtMs - Date.now()) / 1000));
    if (remaining !== lastShown) {
      timeLeft = remaining;
      lastShown = remaining;
      updateDisplay();
    }

    if (remaining <= 0) onTimerEnd();
  }, 250);
}

function pauseTimer() {
  if (timerState !== STATE.RUNNING) return;
  clearInterval(intervalId);
  intervalId = null;
  endAtMs = null;
  timerState = STATE.PAUSED;
  refreshAll();
}

function resetTimer() {
  clearInterval(intervalId);
  intervalId = null;
  timerState = STATE.IDLE;
  endAtMs = null;
  totalDuration = getDuration(currentMode);
  timeLeft = totalDuration;
  refreshAll();
}

function onTimerEnd() {
  clearInterval(intervalId);
  intervalId = null;
  endAtMs = null;
  timerState = STATE.IDLE;

  playAlarm();

  if (currentMode === MODE.WORK) {
    completedSessions++;
    sessionsInCycle++;

    if (sessionsInCycle >= 4) {
      currentMode = MODE.LONG_BREAK;
      sessionsInCycle = 0;
    } else {
      currentMode = MODE.SHORT_BREAK;
    }
  } else {
    currentMode = MODE.WORK;
  }

  totalDuration = getDuration(currentMode);
  timeLeft = totalDuration;
  refreshAll();
}

// ── Event handlers ──

btnStart.addEventListener('click', startTimer);
btnPause.addEventListener('click', pauseTimer);
btnReset.addEventListener('click', resetTimer);

// When duration settings change while idle, update display
[workInput, shortBreakInput, longBreakInput].forEach(input => {
  input.addEventListener('change', () => {
    if (timerState === STATE.IDLE) {
      totalDuration = getDuration(currentMode);
      timeLeft = totalDuration;
      updateDisplay();
    }
  });
});

// ── Init ──

refreshAll();
