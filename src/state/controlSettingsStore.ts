export type ControlMode = 'keyboard_mouse' | 'touch_joystick';

export interface ControlSettings {
  controlMode: ControlMode;
  cameraSensitivity: number;
}

const STORAGE_KEY = 'blocky_tps_control_settings_v1';

export function detectDefaultControlMode(): ControlMode {
  if (typeof window === 'undefined') return 'keyboard_mouse';
  try {
    const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const finePointer = window.matchMedia?.('(pointer: fine)').matches ?? false;
    const hasTouch = 'ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0;
    if (coarsePointer && !finePointer) {
      return 'touch_joystick';
    }
    if (hasTouch && coarsePointer) {
      return 'touch_joystick';
    }
  } catch {
    // Fallback to keyboard + mouse
  }
  return 'keyboard_mouse';
}

export function clampSensitivity(value: number): number {
  if (!Number.isFinite(value)) return 1.0;
  return Math.round(Math.min(2.2, Math.max(0.4, value)) * 100) / 100;
}

export function loadControlSettings(): ControlSettings {
  const fallback: ControlSettings = {
    controlMode: detectDefaultControlMode(),
    cameraSensitivity: 1.0
  };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<ControlSettings>;
    const controlMode: ControlMode =
      parsed.controlMode === 'touch_joystick' || parsed.controlMode === 'keyboard_mouse'
        ? parsed.controlMode
        : fallback.controlMode;
    const cameraSensitivity =
      typeof parsed.cameraSensitivity === 'number'
        ? clampSensitivity(parsed.cameraSensitivity)
        : fallback.cameraSensitivity;
    return { controlMode, cameraSensitivity };
  } catch {
    return fallback;
  }
}

export function saveControlSettings(settings: ControlSettings): void {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        controlMode: settings.controlMode,
        cameraSensitivity: clampSensitivity(settings.cameraSensitivity)
      })
    );
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}
