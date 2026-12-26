import { DISPLAY_MAX_HZ_OPTIONS, FFT_SIZE_OPTIONS, type DisplayMaxHz, type FftSize } from '../config/defaults';
import { ENGINE_PRESETS, type EnginePreset, type FiringMode } from '../config/engine-presets';

export interface ControlState {
  presetId: string;
  fftSize: FftSize;
  displayMaxHz: DisplayMaxHz;
  rpmOffset: number;
  rpmScale: number;
  rpmMin: number;
  rpmMax: number;
  cylinders: number;
  firingMode: FiringMode;
}

export interface ControlCallbacks {
  onStartStop: () => void;
  onFftSizeChange: (size: FftSize) => void;
  onDisplayMaxHzChange: (hz: DisplayMaxHz) => void;
  onEngineChange: (preset: EnginePreset, rpmMin: number, rpmMax: number) => void;
  onCalibrationChange: (offset: number, scale: number) => void;
  onRpmRangeChange: (min: number, max: number) => void;
}

const STORAGE_KEY = 'web-rpm-detector:settings:v1';

function req<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function loadSavedState(): Partial<ControlState> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Partial<ControlState>) : {};
  } catch {
    return {};
  }
}

function saveState(state: ControlState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* ignore storage quota / private mode errors */
  }
}

export class Controls {
  readonly state: ControlState;
  private readonly cb: ControlCallbacks;
  private readonly startBtn: HTMLButtonElement;
  private readonly presetSel: HTMLSelectElement;
  private readonly fftSel: HTMLSelectElement;
  private readonly freqSel: HTMLSelectElement;
  private readonly offsetInput: HTMLInputElement;
  private readonly scaleInput: HTMLInputElement;
  private readonly rpmMinInput: HTMLInputElement;
  private readonly rpmMaxInput: HTMLInputElement;
  private readonly runningNote: HTMLElement;
  private running = false;
  private lockedControls = false;

  constructor(
    initial: { fftSize: FftSize; displayMaxHz: DisplayMaxHz; offset: number; scale: number },
    cb: ControlCallbacks,
  ) {
    this.cb = cb;
    const saved = loadSavedState();
    const preset0 = ENGINE_PRESETS.find((p) => p.id === saved.presetId) ?? ENGINE_PRESETS[0];

    this.state = {
      presetId: preset0.id,
      cylinders: preset0.cylinders,
      firingMode: preset0.firingMode,
      fftSize: saved.fftSize === 16384 ? 16384 : initial.fftSize,
      displayMaxHz: saved.displayMaxHz === 1000 ? 1000 : initial.displayMaxHz,
      rpmOffset: typeof saved.rpmOffset === 'number' ? clamp(saved.rpmOffset, -1000, 1000) : initial.offset,
      rpmScale: typeof saved.rpmScale === 'number' ? clamp(saved.rpmScale, 0.5, 1.5) : initial.scale,
      rpmMin: typeof saved.rpmMin === 'number' ? clamp(saved.rpmMin, 300, 6000) : preset0.rpmMin,
      rpmMax: typeof saved.rpmMax === 'number' ? clamp(saved.rpmMax, 1000, 20000) : preset0.rpmMax,
    };

    this.startBtn = req<HTMLButtonElement>('btn-start');
    this.presetSel = req<HTMLSelectElement>('preset-select');
    this.fftSel = req<HTMLSelectElement>('fft-select');
    this.freqSel = req<HTMLSelectElement>('freq-select');
    this.offsetInput = req<HTMLInputElement>('rpm-offset');
    this.scaleInput = req<HTMLInputElement>('rpm-scale');
    this.rpmMinInput = req<HTMLInputElement>('rpm-min');
    this.rpmMaxInput = req<HTMLInputElement>('rpm-max');
    this.runningNote = req<HTMLElement>('running-note');

    for (const p of ENGINE_PRESETS) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      this.presetSel.appendChild(opt);
    }
    this.presetSel.value = this.state.presetId;

    this.fftSel.innerHTML = '';
    for (const n of FFT_SIZE_OPTIONS) {
      const opt = document.createElement('option');
      opt.value = String(n);
      opt.textContent = `${n}（Δf 依實際取樣率）`;
      this.fftSel.appendChild(opt);
    }
    this.fftSel.value = String(this.state.fftSize);

    this.freqSel.innerHTML = '';
    for (const hz of DISPLAY_MAX_HZ_OPTIONS) {
      const opt = document.createElement('option');
      opt.value = String(hz);
      opt.textContent = `0 – ${hz} Hz`;
      this.freqSel.appendChild(opt);
    }
    this.freqSel.value = String(this.state.displayMaxHz);

    this.offsetInput.value = String(this.state.rpmOffset);
    this.scaleInput.value = this.state.rpmScale.toFixed(2);
    this.rpmMinInput.value = String(this.state.rpmMin);
    this.rpmMaxInput.value = String(this.state.rpmMax);

    this.startBtn.addEventListener('click', () => this.cb.onStartStop());
    this.fftSel.addEventListener('change', () => {
      const n = Number(this.fftSel.value) === 16384 ? 16384 : 8192;
      this.state.fftSize = n;
      saveState(this.state);
      this.cb.onFftSizeChange(n);
    });
    this.freqSel.addEventListener('change', () => {
      const hz = Number(this.freqSel.value) === 1000 ? 1000 : 500;
      this.state.displayMaxHz = hz;
      saveState(this.state);
      this.cb.onDisplayMaxHzChange(hz);
    });
    this.presetSel.addEventListener('change', () => {
      const preset = ENGINE_PRESETS.find((p) => p.id === this.presetSel.value) ?? ENGINE_PRESETS[0];
      this.state.presetId = preset.id;
      this.state.cylinders = preset.cylinders;
      this.state.firingMode = preset.firingMode;
      this.state.rpmMin = preset.rpmMin;
      this.state.rpmMax = preset.rpmMax;
      this.rpmMinInput.value = String(preset.rpmMin);
      this.rpmMaxInput.value = String(preset.rpmMax);
      saveState(this.state);
      this.cb.onEngineChange(preset, preset.rpmMin, preset.rpmMax);
    });

    const commitCalibration = () => {
      const offset = clamp(Number.isFinite(Number(this.offsetInput.value)) ? Number(this.offsetInput.value) : 0, -1000, 1000);
      const scaleRaw = Number(this.scaleInput.value);
      const scale = clamp(Number.isFinite(scaleRaw) ? scaleRaw : 1, 0.5, 1.5);
      this.state.rpmOffset = offset;
      this.state.rpmScale = scale;
      saveState(this.state);
      this.cb.onCalibrationChange(offset, scale);
    };
    this.offsetInput.addEventListener('change', () => {
      this.offsetInput.value = String(clamp(Math.round(Number(this.offsetInput.value) || 0), -1000, 1000));
      commitCalibration();
    });
    this.scaleInput.addEventListener('change', () => {
      commitCalibration();
      this.scaleInput.value = this.state.rpmScale.toFixed(2);
    });

    const commitRange = () => {
      const rawMin = Number(this.rpmMinInput.value) || 800;
      const rawMax = Number(this.rpmMaxInput.value) || 12000;
      const min = clamp(Math.round(rawMin / 50) * 50, 300, 6000);
      const max = clamp(Math.round(rawMax / 100) * 100, Math.max(min + 500, 1000), 20000);
      this.state.rpmMin = min;
      this.state.rpmMax = max;
      this.rpmMinInput.value = String(min);
      this.rpmMaxInput.value = String(max);
      saveState(this.state);
      this.cb.onRpmRangeChange(min, max);
    };
    this.rpmMinInput.addEventListener('change', commitRange);
    this.rpmMaxInput.addEventListener('change', commitRange);
  }

  setRunning(running: boolean): void {
    this.running = running;
    this.startBtn.textContent = running ? '停止收音' : '開始收音';
    this.startBtn.classList.toggle('running', running);
    this.startBtn.setAttribute('aria-pressed', String(running));
    this.presetSel.disabled = running || this.lockedControls;
    this.runningNote.textContent = running ? '引擎預設需先停止收音才能切換' : '';
  }

  setBusy(busy: boolean, label?: string): void {
    this.lockedControls = busy;
    this.startBtn.disabled = busy;
    if (busy) {
      this.startBtn.textContent = label ?? '啟動中…';
    } else {
      this.setRunning(this.running);
    }
  }
}

