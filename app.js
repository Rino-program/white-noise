const toggleButton = document.getElementById('toggleButton');
const statusText = document.getElementById('statusText');
const volumeRange = document.getElementById('volumeRange');
const colorRange = document.getElementById('colorRange');
const densityRange = document.getElementById('densityRange');
const volumeValue = document.getElementById('volumeValue');
const colorValue = document.getElementById('colorValue');
const densityValue = document.getElementById('densityValue');
const timerText = document.getElementById('timerText');
const canvas = document.getElementById('noiseCanvas');
const ctx = canvas.getContext('2d', { alpha: true });
const presetButtons = document.querySelectorAll('.preset-button');
const modeButtons = document.querySelectorAll('.mode-button');
const timerButtons = document.querySelectorAll('.timer-button');

let audioContext = null;
let noiseSource = null;
let gainNode = null;
let filterNode = null;
let animationFrame = null;
let running = false;
let activeMode = 'white';
let timerMinutes = 0;
let timerDeadline = 0;
let timerHandle = null;

const colorLabels = ['深い', '中立', '明るい'];
const densityLabels = ['粗め', '中密度', '高密度'];
const modeLabels = {
  white: 'ホワイト',
  pink: 'ピンク',
  rain: '雨音',
};

const modeStyles = {
  white: {
    canvas: [212, 216, 220],
    filterType: 'lowpass',
    baseFrequency: 9000,
    q: 0.6,
    volumeScale: 0.35,
  },
  pink: {
    canvas: [228, 218, 222],
    filterType: 'lowpass',
    baseFrequency: 4800,
    q: 0.9,
    volumeScale: 0.3,
  },
  rain: {
    canvas: [216, 220, 224],
    filterType: 'bandpass',
    baseFrequency: 3000,
    q: 1.4,
    volumeScale: 0.28,
  },
};

function getLabel(value, labels) {
  const normalized = Math.max(0, Math.min(1, value));
  const index = normalized < 0.34 ? 0 : normalized < 0.67 ? 1 : 2;
  return labels[index];
}

function resizeCanvas() {
  const { width, height } = canvas.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.round(width * ratio));
  canvas.height = Math.max(1, Math.round(height * ratio));
  drawNoise();
}

function drawNoise() {
  if (!ctx || !canvas.width || !canvas.height) {
    return;
  }

  const width = canvas.width;
  const height = canvas.height;
  const image = ctx.createImageData(width, height);
  const data = image.data;
  const density = Number(densityRange.value) / 100;
  const tint = Number(colorRange.value) / 100;
  const style = modeStyles[activeMode];
  const colorMix = style.canvas;
  const modeContrast = activeMode === 'pink' ? 0.18 : activeMode === 'rain' ? 0.26 : 0.22;
  const contrast = modeContrast + density * 0.5;

  for (let index = 0; index < data.length; index += 4) {
    const grain = (Math.random() * 255 - 128) * (0.75 + density * 0.7);
    const base = 128 + grain * contrast;
    const modeBias = 8 + tint * 24;

    data[index] = Math.max(0, Math.min(255, base + colorMix[0] * 0.08 + modeBias));
    data[index + 1] = Math.max(0, Math.min(255, base + colorMix[1] * 0.08 + modeBias * 0.82));
    data[index + 2] = Math.max(0, Math.min(255, base + colorMix[2] * 0.08 + modeBias * 1.05));
    data[index + 3] = 255;
  }

  ctx.putImageData(image, 0, 0);
  animationFrame = window.requestAnimationFrame(drawNoise);
}

function ensureAudio() {
  if (audioContext) {
    return audioContext;
  }

  audioContext = new (window.AudioContext || window.webkitAudioContext)();
  gainNode = audioContext.createGain();
  filterNode = audioContext.createBiquadFilter();
  filterNode.type = modeStyles[activeMode].filterType;
  filterNode.frequency.value = modeStyles[activeMode].baseFrequency;
  filterNode.Q.value = modeStyles[activeMode].q;
  gainNode.gain.value = 0;
  filterNode.connect(gainNode);
  gainNode.connect(audioContext.destination);
  return audioContext;
}

function createNoiseBuffer(context) {
  const bufferSize = context.sampleRate * 2;
  const buffer = context.createBuffer(1, bufferSize, context.sampleRate);
  const channel = buffer.getChannelData(0);
  let previous = 0;
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;

  for (let index = 0; index < bufferSize; index += 1) {
    const white = Math.random() * 2 - 1;

    if (activeMode === 'pink') {
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
      channel[index] = pink * 0.11;
    } else if (activeMode === 'rain') {
      previous = previous * 0.96 + white * 0.18;
      channel[index] = (white * 0.72 + previous * 0.28) * 0.7;
    } else {
      channel[index] = white;
    }
  }

  return buffer;
}

function clearTimer() {
  if (timerHandle) {
    window.clearInterval(timerHandle);
    timerHandle = null;
  }
  timerDeadline = 0;
}

function formatRemaining(milliseconds) {
  const remaining = Math.max(0, Math.ceil(milliseconds / 1000));
  const minutes = Math.floor(remaining / 60);
  const seconds = remaining % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function updateTimerDisplay() {
  if (!timerMinutes) {
    timerText.textContent = 'スリープタイマー: オフ';
    return;
  }

  if (!running || !timerDeadline) {
    timerText.textContent = `スリープタイマー: ${timerMinutes}分`;
    return;
  }

  const remaining = timerDeadline - Date.now();
  if (remaining <= 0) {
    timerText.textContent = 'スリープタイマー: 終了';
    return;
  }

  timerText.textContent = `スリープタイマー: ${formatRemaining(remaining)}`;
}

function setTimer(minutes) {
  timerMinutes = minutes;
  clearTimer();

  if (minutes > 0) {
    timerDeadline = Date.now() + minutes * 60 * 1000;
    if (running) {
      timerHandle = window.setInterval(() => {
        updateTimerDisplay();
        if (Date.now() >= timerDeadline) {
          stopNoise();
        }
      }, 1000);
    }
  }

  updateTimerDisplay();
  timerButtons.forEach((button) => {
    button.classList.toggle('is-active', Number(button.dataset.timer) === minutes);
  });
}

function updateMode(mode) {
  activeMode = mode;
  modeButtons.forEach((button) => {
    button.classList.toggle('is-active', button.dataset.mode === mode);
  });
  updateAudioTone();
  drawNoise();
}

async function startNoise() {
  const context = ensureAudio();

  if (context.state === 'suspended') {
    await context.resume();
  }

  if (noiseSource) {
    noiseSource.stop();
    noiseSource.disconnect();
  }

  noiseSource = context.createBufferSource();
  noiseSource.buffer = createNoiseBuffer(context);
  noiseSource.loop = true;
  noiseSource.connect(filterNode);

  updateAudioTone();
  updateVolume();
  updateTimerDisplay();

  if (timerMinutes > 0) {
    clearTimer();
    timerDeadline = Date.now() + timerMinutes * 60 * 1000;
    timerHandle = window.setInterval(() => {
      updateTimerDisplay();
      if (Date.now() >= timerDeadline) {
        stopNoise(true);
      }
    }, 1000);
  }

  noiseSource.start(0);
  running = true;
  toggleButton.textContent = '停止する';
  statusText.textContent = '再生中';
  updateTimerDisplay();
}

function stopNoise(expired = false) {
  if (noiseSource) {
    try {
      noiseSource.stop();
    } catch {
      // Ignore repeated stop calls.
    }
    noiseSource.disconnect();
    noiseSource = null;
  }

  if (gainNode) {
    gainNode.gain.value = 0;
  }

  clearTimer();
  if (expired) {
    timerMinutes = 0;
  }

  running = false;
  toggleButton.textContent = '再生する';
  statusText.textContent = '停止中';
  updateTimerDisplay();
}

function updateVolume() {
  const volume = Number(volumeRange.value) / 100;
  volumeValue.textContent = `${Math.round(volume * 100)}%`;

  if (gainNode) {
    gainNode.gain.setTargetAtTime(volume * modeStyles[activeMode].volumeScale, audioContext.currentTime, 0.015);
  }
}

function updateAudioTone() {
  const color = Number(colorRange.value) / 100;
  const style = modeStyles[activeMode];
  const frequency = style.baseFrequency * (0.45 + color * 0.85);
  const q = style.q + color * 1.2;

  colorValue.textContent = getLabel(color, colorLabels);
  densityValue.textContent = getLabel(Number(densityRange.value) / 100, densityLabels);

  if (filterNode) {
    filterNode.type = style.filterType;
    filterNode.frequency.setTargetAtTime(frequency, audioContext.currentTime, 0.02);
    filterNode.Q.setTargetAtTime(q, audioContext.currentTime, 0.02);
  }
}

function applyPreset(event) {
  const button = event.currentTarget;
  volumeRange.value = button.dataset.volume;
  colorRange.value = button.dataset.color;
  densityRange.value = button.dataset.density;
  updateVolume();
  updateAudioTone();
}

async function handleToggle() {
  if (running) {
    stopNoise();
    return;
  }

  await startNoise();
}

function bindEvents() {
  toggleButton.addEventListener('click', handleToggle);
  volumeRange.addEventListener('input', updateVolume);
  colorRange.addEventListener('input', updateAudioTone);
  densityRange.addEventListener('input', updateAudioTone);
  presetButtons.forEach((button) => button.addEventListener('click', applyPreset));
  modeButtons.forEach((button) => {
    button.addEventListener('click', () => {
      updateMode(button.dataset.mode);
      if (running) {
        startNoise();
      }
    });
  });
  timerButtons.forEach((button) => {
    button.addEventListener('click', () => setTimer(Number(button.dataset.timer)));
  });
  window.addEventListener('resize', resizeCanvas);
  window.addEventListener('pointerdown', () => {
    if (running) {
      updateVolume();
      updateAudioTone();
    }
  });
}

resizeCanvas();
bindEvents();
updateMode('white');
setTimer(0);
updateVolume();
updateAudioTone();
updateTimerDisplay();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Ignore service worker registration failures in unsupported contexts.
    });
  });
}
