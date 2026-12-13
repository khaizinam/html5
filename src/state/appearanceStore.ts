import { DEFAULT_APPEARANCE, type CharacterAppearance } from '../three/character/types';

const STORAGE_KEY = 'blocky_tps_appearance_v1';

export function loadSavedAppearance(): CharacterAppearance {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_APPEARANCE };
    const parsed = JSON.parse(raw) as Partial<CharacterAppearance>;
    return { ...DEFAULT_APPEARANCE, ...parsed };
  } catch {
    return { ...DEFAULT_APPEARANCE };
  }
}

export function saveAppearance(appearance: CharacterAppearance): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(appearance));
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}
