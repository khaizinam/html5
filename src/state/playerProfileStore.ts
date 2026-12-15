export type PlayConnectionMode = 'offline' | 'online';

const NAME_STORAGE_KEY = 'arena_player_name_v1';
const PLAY_MODE_STORAGE_KEY = 'arena_play_mode_v1';
const SERVER_URL_STORAGE_KEY = 'arena_server_url_v1';

export function getDefaultSocketUrl(): string {
  if (typeof window === 'undefined') return 'ws://localhost:8080';
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = window.location.hostname || 'localhost';
  return `${proto}//${host}:8080`;
}

export function loadPlayerName(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (window.localStorage.getItem(NAME_STORAGE_KEY) ?? '').slice(0, 20);
  } catch {
    return '';
  }
}

export function savePlayerName(name: string): string {
  const clean = name.trim().slice(0, 20);
  try {
    if (clean) {
      window.localStorage.setItem(NAME_STORAGE_KEY, clean);
    } else {
      window.localStorage.removeItem(NAME_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
  return clean;
}

export function loadPlayConnectionMode(): PlayConnectionMode {
  if (typeof window === 'undefined') return 'offline';
  try {
    return window.localStorage.getItem(PLAY_MODE_STORAGE_KEY) === 'online' ? 'online' : 'offline';
  } catch {
    return 'offline';
  }
}

export function savePlayConnectionMode(mode: PlayConnectionMode): void {
  try {
    window.localStorage.setItem(PLAY_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage errors
  }
}

export function loadServerUrl(): string {
  if (typeof window === 'undefined') return getDefaultSocketUrl();
  try {
    const saved = window.localStorage.getItem(SERVER_URL_STORAGE_KEY);
    return saved && saved.trim() ? saved.trim() : getDefaultSocketUrl();
  } catch {
    return getDefaultSocketUrl();
  }
}

export function saveServerUrl(url: string): string {
  const clean = url.trim() || getDefaultSocketUrl();
  try {
    window.localStorage.setItem(SERVER_URL_STORAGE_KEY, clean);
  } catch {
    // Ignore storage errors
  }
  return clean;
}
