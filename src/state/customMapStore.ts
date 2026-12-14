import type { MapDefinition } from '../three/maps/MapSchema';

let activeCustomMap: MapDefinition | null = null;

export function setCustomMapDefinition(map: MapDefinition | null): void {
  activeCustomMap = map;
}

export function getCustomMapDefinition(): MapDefinition | null {
  return activeCustomMap;
}
