export interface EnginePreset {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly strokes: 4;
  readonly cylinders: number;
  readonly rpmMin: number;
  readonly rpmMax: number;
  readonly idleRpm: number;
}

export const ENGINE_PRESETS: readonly EnginePreset[] = [
  {
    id: 'versys-650',
    name: '2018 Versys 650（四行程雙缸）',
    description: '4-stroke twin-cylinder (C=2), 180°/360° firing',
    strokes: 4,
    cylinders: 2,
    rpmMin: 800,
    rpmMax: 12000,
    idleRpm: 1300,
  },
  {
    id: 'four-stroke-single',
    name: '四行程單缸（4-Stroke Single）',
    description: '4-stroke single-cylinder (C=1)',
    strokes: 4,
    cylinders: 1,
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
 * Four-stroke firing frequency:
 * f_fire = RPM * C / 120
 */
export function rpmToFireFrequency(rpm: number, cylinders: number): number {
  return (rpm * cylinders) / 120;
}

/**
 * Inverse four-stroke firing frequency:
 * RPM = 120 * f_fire / C
 */
export function fireFrequencyToRpm(freqHz: number, cylinders: number): number {
  return (120 * freqHz) / cylinders;
}
