export type FiringMode = 'even' | 'twin-180';

export interface EnginePreset {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly strokes: 4;
  readonly cylinders: number;
  readonly firingMode: FiringMode;
  readonly rpmMin: number;
  readonly rpmMax: number;
  readonly idleRpm: number;
}

export const ENGINE_PRESETS: readonly EnginePreset[] = [
  {
    id: 'versys-650',
    name: '2018 Versys 650（四行程 180° 雙缸）',
    description: '4-stroke 180° parallel-twin (C=2, 180°/540° uneven firing; f_cycle = RPM/120)',
    strokes: 4,
    cylinders: 2,
    firingMode: 'twin-180',
    rpmMin: 800,
    rpmMax: 12000,
    idleRpm: 1300,
  },
  {
    id: 'four-stroke-single',
    name: '四行程單缸（4-Stroke Single）',
    description: '4-stroke single-cylinder (C=1, even firing; f_fire = RPM/120)',
    strokes: 4,
    cylinders: 1,
    firingMode: 'even',
    rpmMin: 800,
    rpmMax: 12000,
    idleRpm: 1400,
  },
] as const;

export const DEFAULT_ENGINE_PRESET: EnginePreset = ENGINE_PRESETS[0];

export function getEnginePresetById(id: string): EnginePreset {
  return ENGINE_PRESETS.find((p) => p.id === id) ?? DEFAULT_ENGINE_PRESET;
}

/**
 * Fundamental cycle frequency (Hz) for harmonic comb search:
 * - Even firing: f_fire = RPM * C / 120
 * - 180° parallel twin (180°/540° uneven firing): true 720° cycle fundamental f_cycle = RPM / 120
 */
export function rpmToCycleFrequency(
  rpm: number,
  cylinders: number,
  firingMode: FiringMode = 'even',
): number {
  if (firingMode === 'twin-180') {
    return rpm / 120;
  }
  return (rpm * cylinders) / 120;
}

/**
 * Inverse fundamental cycle frequency to RPM:
 * - Even firing: RPM = 120 * f_fire / C
 * - 180° parallel twin (180°/540° uneven firing): RPM = 120 * f_cycle
 */
export function cycleFrequencyToRpm(
  freqHz: number,
  cylinders: number,
  firingMode: FiringMode = 'even',
): number {
  if (firingMode === 'twin-180') {
    return 120 * freqHz;
  }
  return (120 * freqHz) / cylinders;
}

/**
 * Four-stroke even firing frequency:
 * f_fire = RPM * C / 120
 */
export function rpmToFireFrequency(rpm: number, cylinders: number): number {
  return (rpm * cylinders) / 120;
}

/**
 * Inverse four-stroke even firing frequency:
 * RPM = 120 * f_fire / C
 */
export function fireFrequencyToRpm(freqHz: number, cylinders: number): number {
  return (120 * freqHz) / cylinders;
}
