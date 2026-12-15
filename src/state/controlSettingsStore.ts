export type ControlMode = 'keyboard_mouse' | 'touch_joystick';
export type BotDifficulty = 'medium' | 'hard';
export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface ControlSettings {
  controlMode: ControlMode;
  cameraSensitivity: number;
  botDifficulty: BotDifficulty;
  graphicsQuality: GraphicsQuality;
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
    cameraSensitivity: 1.0,
    botDifficulty: 'medium',
    graphicsQuality: 'medium'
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
    const botDifficulty: BotDifficulty =
      parsed.botDifficulty === 'medium' || parsed.botDifficulty === 'hard'
        ? parsed.botDifficulty
        : fallback.botDifficulty;
    const graphicsQuality: GraphicsQuality =
      parsed.graphicsQuality === 'low' ||
      parsed.graphicsQuality === 'medium' ||
      parsed.graphicsQuality === 'high'
        ? parsed.graphicsQuality
        : fallback.graphicsQuality;
    return { controlMode, cameraSensitivity, botDifficulty, graphicsQuality };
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
        cameraSensitivity: clampSensitivity(settings.cameraSensitivity),
        botDifficulty: settings.botDifficulty,
        graphicsQuality: settings.graphicsQuality
      })
    );
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}
