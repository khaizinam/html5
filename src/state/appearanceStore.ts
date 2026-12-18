import {
  SOLDIER_VARIANTS,
  type SoldierVariantId
} from '../three/character/TacticalSoldier';
import { DEFAULT_APPEARANCE, type CharacterAppearance } from '../three/character/types';

const STORAGE_KEY = 'blocky_tps_appearance_v1';
const VARIANT_STORAGE_KEY = 'polystrike_soldier_variant_v1';

export function loadSavedSoldierVariant(): SoldierVariantId {
  try {
    const raw = window.localStorage.getItem(VARIANT_STORAGE_KEY);
    if (raw && (SOLDIER_VARIANTS as readonly string[]).includes(raw)) {
      return raw as SoldierVariantId;
    }
  } catch {
    // Ignore storage errors
  }
  return 'seal';
}

export function saveSoldierVariant(variant: SoldierVariantId): void {
  try {
    window.localStorage.setItem(VARIANT_STORAGE_KEY, variant);
  } catch {
    // Ignore storage errors
  }
}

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
