// ── Constants ──

const CIRCUMFERENCE = 2 * Math.PI * 90; // ~565.48

const STATE = Object.freeze({ IDLE: 'idle', RUNNING: 'running', PAUSED: 'paused' });
const MODE = Object.freeze({ WORK: 'work', SHORT_BREAK: 'short_break', LONG_BREAK: 'long_break' });

const DEFAULT_MINUTES = {
  [MODE.WORK]: 25,
  [MODE.SHORT_BREAK]: 5,
  [MODE.LONG_BREAK]: 15,
};

const MODE_LABELS = {
  [MODE.WORK]: '专注工作中',
  [MODE.SHORT_BREAK]: '短休息',
  [MODE.LONG_BREAK]: '长休息',
};

const SESSIONS_PER_CYCLE = 4;

const ICON_PLAY =
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';

// ── DOM ──

const $ = (id) => document.getElementById(id);

const dom = {
  time: $('time-display'),
  mode: $('mode-display'),
  progress: $('progress-circle'),
  btnStart: $('btn-start'),
  btnPause: $('btn-pause'),
  btnReset: $('btn-reset'),
  dots: Array.from($('session-dots').querySelectorAll('.dot')),
  completedCount: $('completed-count'),
  workInput: $('work-duration'),
  shortBreakInput: $('short-break-duration'),
  longBreakInput: $('long-break-duration'),
};

// ── State ──

const state = {
  status: STATE.IDLE,
  mode: MODE.WORK,
  totalSec: DEFAULT_MINUTES[MODE.WORK] * 60,
  remainingSec: DEFAULT_MINUTES[MODE.WORK] * 60,
  endAtMs: null,
  rafId: null,
  completed: 0,
  inCycle: 0,
};

// DOM diff cache — render functions only write when the value changes,
// avoiding redundant style recalcs and text node rewrites every frame.
const cache = {
  timeText: '',
  dashOffset: -1,
  mode: '',
  status: '',
  completed: -1,
  dotsKey: '',
  startDisabled: null,
  pauseDisabled: null,
};

// ── Utils ──

/**
 * Clamp a number into `[min, max]`.
 * @param {number} n
 * @param {number} min
 * @param {number} max
 */
const clamp = (n, min, max) => (n < min ? min : n > max ? max : n);

/**
 * Read an integer minute value from a number `<input>`, falling back to a
 * default and clamping to the input's own `min`/`max` attributes.
 * @param {HTMLInputElement} input
 * @param {number} fallback minutes
 */
function readMinutes(input, fallback) {
  const raw = input.valueAsNumber;
  const min = Number.isFinite(input.minAsNumber) ? input.minAsNumber : 1;
  const max = Number.isFinite(input.maxAsNumber) ? input.maxAsNumber : 60;
  if (!Number.isFinite(raw)) return clamp(fallback, min, max);
  return clamp(Math.round(raw), min, max);
}

/** Duration in seconds for the given mode, read from the inputs. */
function durationFor(mode) {
  switch (mode) {
    case MODE.WORK:
      return readMinutes(dom.workInput, DEFAULT_MINUTES[MODE.WORK]) * 60;
    case MODE.SHORT_BREAK:
      return readMinutes(dom.shortBreakInput, DEFAULT_MINUTES[MODE.SHORT_BREAK]) * 60;
    case MODE.LONG_BREAK:
      return readMinutes(dom.longBreakInput, DEFAULT_MINUTES[MODE.LONG_BREAK]) * 60;
    default:
      return DEFAULT_MINUTES[MODE.WORK] * 60;
  }
}

/** Format an integer second count as `MM:SS`. */
function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// ── Audio ──

let audioCtx = null;

/** Lazily create / resume the AudioContext (must run inside a user gesture). */
async function ensureAudio() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') await audioCtx.resume();
  } catch (_) {
    // Autoplay policy / unsupported — silently ignore.
  }
}

/** Play a three-tone alarm without any audio asset. */
function playAlarm() {
  try {
    if (!audioCtx) return;
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    const t0 = audioCtx.currentTime;
    [880, 1100, 660].forEach((freq, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      const start = t0 + i * 0.15;
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.3, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.25);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(start);
      osc.stop(start + 0.25);
    });
  } catch (_) {
    // Ignore audio errors.
  }
}

// ── Render ──

/** Fractional remaining seconds — smooth value when running, integer otherwise. */
function fractionalRemaining() {
  if (state.status === STATE.RUNNING && state.endAtMs != null) {
    return Math.max(0, (state.endAtMs - Date.now()) / 1000);
  }
  return state.remainingSec;
}

function renderTime() {
  const intSec = Math.max(0, Math.ceil(fractionalRemaining()));
  const txt = formatTime(intSec);
  if (txt !== cache.timeText) {
    dom.time.textContent = txt;
    cache.timeText = txt;
  }
}

function renderProgress() {
  const remaining = fractionalRemaining();
  const pct = state.totalSec > 0 ? remaining / state.totalSec : 0;
  const offset = CIRCUMFERENCE * (1 - pct);
  // Skip sub-pixel writes; CSS stroke-dasharray is at most ~565.48.
  if (Math.abs(offset - cache.dashOffset) >= 0.5) {
    dom.progress.style.strokeDashoffset = offset.toFixed(2);
    cache.dashOffset = offset;
  }
}

function renderMode() {
  if (state.mode !== cache.mode) {
    dom.mode.textContent = MODE_LABELS[state.mode];
    dom.progress.dataset.mode = state.mode; // color handled by CSS
    cache.mode = state.mode;
  }

  const key = `${state.mode}|${state.inCycle}`;
  if (key !== cache.dotsKey) {
    dom.dots.forEach((dot, i) => {
      const isWork = state.mode === MODE.WORK;
      const completed = i < state.inCycle;
      const active = isWork && i === state.inCycle;
      dot.classList.toggle('completed', completed);
      dot.classList.toggle('active', active);
      if (active) dot.setAttribute('aria-current', 'step');
      else dot.removeAttribute('aria-current');
    });
    cache.dotsKey = key;
  }

  if (state.completed !== cache.completed) {
    dom.completedCount.textContent = String(state.completed);
    cache.completed = state.completed;
  }
}

function renderControls() {
  if (state.status !== cache.status) {
    const label = state.status === STATE.PAUSED ? '继续' : '开始';
    dom.btnStart.innerHTML = `${ICON_PLAY} ${label}`;
    dom.btnStart.setAttribute('aria-label', label);
    cache.status = state.status;
  }

  const startDisabled = state.status === STATE.RUNNING;
  const pauseDisabled = state.status !== STATE.RUNNING;
  if (startDisabled !== cache.startDisabled) {
    dom.btnStart.disabled = startDisabled;
    cache.startDisabled = startDisabled;
  }
  if (pauseDisabled !== cache.pauseDisabled) {
    dom.btnPause.disabled = pauseDisabled;
    cache.pauseDisabled = pauseDisabled;
  }
}

function render() {
  renderTime();
  renderProgress();
  renderMode();
  renderControls();
}

// ── Timer ──

function startTimer() {
  if (state.status === STATE.RUNNING) return;

  if (state.status === STATE.IDLE) {
    state.totalSec = durationFor(state.mode);
    state.remainingSec = state.totalSec;
  }

  state.status = STATE.RUNNING;
  state.endAtMs = Date.now() + state.remainingSec * 1000;
  ensureAudio(); // unlock audio inside this user gesture

  loop();
  render();
}

/** rAF loop: drives smooth progress + per-second text updates while RUNNING. */
function loop() {
  if (state.status !== STATE.RUNNING) return;

  const remainingMs = state.endAtMs - Date.now();
  if (remainingMs <= 0) {
    state.remainingSec = 0;
    onTimerEnd();
    return;
  }
  state.remainingSec = Math.ceil(remainingMs / 1000);
  renderTime();
  renderProgress();
  state.rafId = requestAnimationFrame(loop);
}

function pauseTimer() {
  if (state.status !== STATE.RUNNING) return;
  if (state.rafId != null) cancelAnimationFrame(state.rafId);
  state.rafId = null;
  state.remainingSec = Math.max(0, Math.ceil((state.endAtMs - Date.now()) / 1000));
  state.endAtMs = null;
  state.status = STATE.PAUSED;
  render();
}

function resetTimer() {
  if (state.rafId != null) cancelAnimationFrame(state.rafId);
  state.rafId = null;
  state.status = STATE.IDLE;
  state.endAtMs = null;
  state.totalSec = durationFor(state.mode);
  state.remainingSec = state.totalSec;
  render();
}

function onTimerEnd() {
  if (state.rafId != null) cancelAnimationFrame(state.rafId);
  state.rafId = null;
  state.endAtMs = null;
  state.status = STATE.IDLE;

  playAlarm();

  if (state.mode === MODE.WORK) {
    state.completed += 1;
    state.inCycle += 1;
    if (state.inCycle >= SESSIONS_PER_CYCLE) {
      state.mode = MODE.LONG_BREAK;
      state.inCycle = 0;
    } else {
      state.mode = MODE.SHORT_BREAK;
    }
  } else {
    state.mode = MODE.WORK;
  }

  state.totalSec = durationFor(state.mode);
  state.remainingSec = state.totalSec;
  render();
}

// ── Events ──

dom.btnStart.addEventListener('click', startTimer);
dom.btnPause.addEventListener('click', pauseTimer);
dom.btnReset.addEventListener('click', resetTimer);

[dom.workInput, dom.shortBreakInput, dom.longBreakInput].forEach((input) => {
  input.addEventListener('change', () => {
    if (state.status === STATE.IDLE) {
      state.totalSec = durationFor(state.mode);
      state.remainingSec = state.totalSec;
      renderTime();
      renderProgress();
    }
  });
});

// ── Init ──

render();
