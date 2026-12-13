import React, { useState } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ArenaPage } from './pages/ArenaPage';
import { MenuPage } from './pages/MenuPage';
import { WardrobePage } from './pages/WardrobePage';
import { loadSavedAppearance, saveAppearance } from './state/appearanceStore';
import type { CharacterAppearance } from './three/character/types';

export const App: React.FC = () => {
  const [appearance, setAppearance] = useState<CharacterAppearance>(() => loadSavedAppearance());

  const handleAppearanceChange = (next: CharacterAppearance) => {
    setAppearance(next);
    saveAppearance(next);
  };

  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<MenuPage />} />
        <Route
          path="/play/practice"
          element={<ArenaPage appearance={appearance} mode="practice" />}
        />
        <Route
          path="/play/match"
          element={<ArenaPage appearance={appearance} mode="match" />}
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
