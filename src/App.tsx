import React, { useEffect, useState } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ArenaPage } from './pages/ArenaPage';
import { MenuPage } from './pages/MenuPage';
import { WardrobePage } from './pages/WardrobePage';
import { loadSavedAppearance, saveAppearance } from './state/appearanceStore';
import {
  loadControlSettings,
  saveControlSettings,
  type ControlSettings
} from './state/controlSettingsStore';
import type { CharacterAppearance } from './three/character/types';

export const App: React.FC = () => {
  const [appearance, setAppearance] = useState<CharacterAppearance>(() => loadSavedAppearance());
  const [controlSettings, setControlSettings] = useState<ControlSettings>(() =>
    loadControlSettings()
  );

  const handleAppearanceChange = (next: CharacterAppearance) => {
    setAppearance(next);
    saveAppearance(next);
  };

  const handleControlSettingsChange = (next: ControlSettings) => {
    setControlSettings(next);
    saveControlSettings(next);
  };

  // Chặn phím tắt trình duyệt nguy hiểm (Ctrl+S/W/R/P/D/F/G/Q...) trên toàn bộ ứng dụng,
  // vẫn giữ F12 & Ctrl+Shift+I/J/C để mở DevTools debug.
  useEffect(() => {
    const blockedKeys = new Set([
      'w',
      's',
      'a',
      'd',
      'r',
      'f',
      'g',
      'q',
      'e',
      'b',
      't',
      'n',
      'p',
      '1',
      '2',
      '3',
      '4',
      '5',
      '6'
    ]);
    const blockedCodes = new Set([
      'KeyW',
      'KeyS',
      'KeyA',
      'KeyD',
      'KeyR',
      'KeyF',
      'KeyG',
      'KeyQ',
      'KeyE',
      'KeyB',
      'KeyT',
      'KeyN',
      'KeyP',
      'Digit1',
      'Digit2',
      'Digit3',
      'Digit4',
      'Digit5',
      'Digit6'
    ]);

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey || e.altKey)) return;
      const isDevTools =
        e.ctrlKey && e.shiftKey && (e.code === 'KeyI' || e.code === 'KeyJ' || e.code === 'KeyC');
      if (isDevTools) return;

      const k = (e.key || '').toLowerCase();
      if (blockedCodes.has(e.code) || blockedKeys.has(k)) {
        e.preventDefault();
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown, { capture: true });
    document.addEventListener('keydown', handleGlobalKeyDown, { capture: true });
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown, { capture: true });
      document.removeEventListener('keydown', handleGlobalKeyDown, { capture: true });
    };
  }, []);

  return (
    <HashRouter>
      <Routes>
        <Route
          path="/"
          element={
            <MenuPage
              appearance={appearance}
              controlSettings={controlSettings}
              onChangeControlSettings={handleControlSettingsChange}
            />
          }
        />
        <Route
          path="/play/map/:mapId"
          element={
            <ArenaPage
              appearance={appearance}
              controlSettings={controlSettings}
              onChangeControlSettings={handleControlSettingsChange}
            />
          }
        />
        <Route
          path="/play/custom"
          element={
            <ArenaPage
              appearance={appearance}
              defaultMapId="custom"
              controlSettings={controlSettings}
              onChangeControlSettings={handleControlSettingsChange}
            />
          }
        />
        <Route
          path="/play/practice"
          element={
            <ArenaPage
              appearance={appearance}
              defaultMapId="tr_practice"
              controlSettings={controlSettings}
              onChangeControlSettings={handleControlSettingsChange}
            />
          }
        />
        <Route
          path="/play/match"
          element={
            <ArenaPage
              appearance={appearance}
              defaultMapId="de_frozen"
              controlSettings={controlSettings}
              onChangeControlSettings={handleControlSettingsChange}
            />
          }
        />
        <Route
          path="/play/gungame"
          element={
            <ArenaPage
              appearance={appearance}
              defaultMapId="de_construction"
              controlSettings={controlSettings}
              onChangeControlSettings={handleControlSettingsChange}
            />
          }
        />
        <Route
          path="/wardrobe"
          element={
            <WardrobePage
              appearance={appearance}
              onChangeAppearance={handleAppearanceChange}
            />
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  );
};

export default App;
