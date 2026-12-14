import React, { useState } from 'react';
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

  return (
    <HashRouter>
      <Routes>
        <Route
          path="/"
          element={
            <MenuPage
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
              mode="practice"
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
              mode="match"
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
