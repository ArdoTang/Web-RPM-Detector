export interface RpmDisplayInput {
  /** Calibrated RPM from tracker; 0 / NaN when unlocked. */
  rpm: number;
  locked: boolean;
  /** 0..1 confidence from tracker. */
  confidence: number;
}

export type DisplayState = 'idle' | 'listening' | 'locked' | 'low-confidence' | 'no-lock';

const LOW_CONFIDENCE_THRESHOLD = 0.4;

export class RpmDisplay {
  private readonly root: HTMLElement;
  private readonly valueEl: HTMLElement;
  private readonly confidenceFill: HTMLElement;
  private readonly confidenceLabel: HTMLElement;
  private readonly stateBadge: HTMLElement;
  private readonly detailEl: HTMLElement | null;

  constructor(root: HTMLElement) {
    this.root = root;
    const valueEl = root.querySelector<HTMLElement>('[data-role="rpm-value"]');
    const confidenceFill = root.querySelector<HTMLElement>('[data-role="confidence-fill"]');
    const confidenceLabel = root.querySelector<HTMLElement>('[data-role="confidence-label"]');
    const stateBadge = root.querySelector<HTMLElement>('[data-role="rpm-state"]');
    if (!valueEl || !confidenceFill || !confidenceLabel || !stateBadge) {
      throw new Error('RpmDisplay: missing required DOM elements');
    }
    this.valueEl = valueEl;
    this.confidenceFill = confidenceFill;
    this.confidenceLabel = confidenceLabel;
    this.stateBadge = stateBadge;
    this.detailEl = root.querySelector<HTMLElement>('[data-role="rpm-detail"]');
  }

  update(input: RpmDisplayInput): void {
    const { rpm, locked, confidence } = input;
    const conf = Number.isFinite(confidence) ? Math.max(0, Math.min(1, confidence)) : 0;
    this.confidenceFill.style.width = `${Math.round(conf * 100)}%`;
    this.confidenceLabel.textContent = `信心 ${(conf * 100).toFixed(0)}%`;

    let state: DisplayState;
    if (locked && Number.isFinite(rpm) && rpm > 0) {
      state = conf < LOW_CONFIDENCE_THRESHOLD ? 'low-confidence' : 'locked';
    } else {
      state = 'no-lock';
    }

    if (locked && Number.isFinite(rpm) && rpm > 0) {
      this.valueEl.textContent = Math.round(rpm).toString();
      this.valueEl.classList.toggle('low-confidence', state === 'low-confidence');
      this.stateBadge.textContent = state === 'low-confidence' ? '低信心' : '已鎖定';
    } else {
      this.valueEl.textContent = '—';
      this.valueEl.classList.remove('low-confidence');
      this.stateBadge.textContent = '未鎖定';
    }
    this.stateBadge.dataset.state = state;
    this.root.dataset.state = state;
  }

  setStatus(text: string): void {
    if (!this.detailEl) return;
    this.detailEl.textContent = text;
  }
}

