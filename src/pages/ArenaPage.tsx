import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ScoreboardOverlay } from '../components/ScoreboardOverlay';
import { ShopModal } from '../components/ShopModal';
import { TouchControlsOverlay } from '../components/TouchControlsOverlay';
import {
  clampSensitivity,
  type BotDifficulty,
  type ControlMode,
  type ControlSettings,
  type GraphicsQuality
} from '../state/controlSettingsStore';
import { onlineClient } from '../network/onlineClient';
import { getCustomMapDefinition } from '../state/customMapStore';
import { loadPlayerName } from '../state/playerProfileStore';
import {
  ArenaEngine,
  type GameMode,
  type OnlineMatchConfig,
  type TelemetrySnapshot
} from '../three/ArenaEngine';
import type { CharacterAppearance } from '../three/character/types';
import { loadMapById } from '../three/maps/MapLoader';
import type { MapDefinition } from '../three/maps/MapSchema';
import { WEAPON_CONFIGS, WEAPON_SLOT_LABELS } from '../three/weapons/weaponConfigs';

interface ArenaPageProps {
  appearance: CharacterAppearance;
  defaultMapId?: string;
  controlSettings: ControlSettings;
  onChangeControlSettings: (next: ControlSettings) => void;
}

function formatTime(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const ArenaPage: React.FC<ArenaPageProps> = ({
  appearance,
  defaultMapId,
  controlSettings,
  onChangeControlSettings
}) => {
  const navigate = useNavigate();
  const params = useParams<{ mapId?: string }>();
  const [searchParams] = useSearchParams();
  const targetMapId = params.mapId ?? defaultMapId ?? 'tr_practice';
  const rawModeParam = searchParams.get('mode');
  const queryModeOverride: GameMode | null =
    rawModeParam === 'match' ||
    rawModeParam === 'gungame' ||
    rawModeParam === 'awp' ||
    rawModeParam === 'practice'
      ? rawModeParam
      : null;

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ArenaEngine | null>(null);

  const [loadedMap, setLoadedMap] = useState<MapDefinition | null>(null);
  const [mapLoadError, setMapLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const mode: GameMode =
    loadedMap?.mode ??
    queryModeOverride ??
    (targetMapId === 'tr_practice'
      ? 'practice'
      : targetMapId === 'de_construction'
      ? 'gungame'
      : 'match');
  const isTeamMode = mode === 'match';
  const isFfaMode = mode === 'gungame' || mode === 'awp';

  const cameraPointerId = useRef<number | null>(null);
  const lastPointer = useRef({ x: 0, y: 0 });
  const wasLockedBeforeShopRef = useRef(false);
  const intentionalUnlockRef = useRef(false);
  const isPointerLockedRef = useRef(false);
  const isShopOpenRef = useRef(false);
  const isPauseOpenRef = useRef(false);
  const controlModeRef = useRef<ControlMode>(controlSettings.controlMode);
  const matchPhaseRef = useRef(mode === 'match' ? 'BUY_PHASE' : 'PLAYING');
  const [isPointerLocked, setIsPointerLocked] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isKeyboardLocked, setIsKeyboardLocked] = useState(false);
  const isKeyboardLockedRef = useRef(false);
  const [showCtrlWarning, setShowCtrlWarning] = useState(false);
  const ctrlWarnTimerRef = useRef<number | null>(null);
  const [isShopOpen, setIsShopOpen] = useState(false);
  const [isPauseOpen, setIsPauseOpen] = useState(false);
  const [isTabScoreboardHeld, setIsTabScoreboardHeld] = useState(false);
  const [isScoreboardPinned, setIsScoreboardPinned] = useState(false);
  const isTouchMode = controlSettings.controlMode === 'touch_joystick';
  const showScoreboard =
    (isTabScoreboardHeld || isScoreboardPinned) &&
    !isShopOpen &&
    !isPauseOpen &&
    Boolean(loadedMap);

  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>({
    mode,
    mapId: targetMapId,
    mapName: loadedMap?.name ?? targetMapId,
    yawDeg: 0,
    pitchDeg: 0,
    hitsCount: 0,
    killsCount: 0,
    deathsCount: 0,
    assistsCount: 0,
    playerScore: 0,
    shotsFired: 0,
    weaponId: 'classic',
    weaponName: 'Classic',
    weaponWeightKg: 0.9,
    currentMoveSpeedMs: 6.6,
    activeSlot: 'sidearm',
    meleeWeapon: 'knife',
    sidearmWeapon: 'classic',
    primaryWeapon: null,
    grenadeItem: null,
    flashItem: null,
    c4Item: null,
    canDropActiveWeapon: true,
    nearbyPickup: null,
    creds: mode === 'match' ? 800 : 9000,
    playerHp: 100,
    playerMaxHp: 100,
    playerArmor: 0,
    playerMaxArmor: 0,
    armorTier: 'none',
    playerAlive: true,
    damageFlash: false,
    spectatingBotName: null,
    spectatingBotHp: 0,
    spectatingBotArmor: 0,
    ammoInMag: 12,
    reserveAmmo: 36,
    magazineSize: 12,
    isInfiniteAmmo: mode === 'practice' || mode === 'gungame' || mode === 'awp',
    isMelee: false,
    canAim: false,
    hideHipCrosshair: false,
    hasSniperScope: false,
    hasSniperCrosshair: false,
    zoomMultiplier: 1.25,
    isBoltCycling: false,
    boltCycleProgress: 0,
    isReloading: false,
    reloadProgress: 0,
    crosshairSpreadPx: 5,
    isCrouching: false,
    isWalking: false,
    isAiming: false,
    isAirborne: false,
    makingFootstepNoise: false,
    isMuted: false,
    lastHit: null,
    lastHitTimestamp: 0,
    lastDamageTakenId: 0,
    lastDamageTakenHp: 0,
    viewMode: 'fps',
    matchPhase: mode === 'match' ? 'BUY_PHASE' : 'PLAYING',
    roundNumber: 1,
    maxRounds: 5,
    buyTimeLeftSec: mode === 'match' ? 18 : 0,
    roundTimeLeftSec: 120,
    roundEndTimeLeftSec: 0,
    canOpenShop: true,
    paidThisRoundPrimary: 0,
    paidThisRoundSidearm: 0,
    paidThisRoundArmor: 0,
    allyScore: 0,
    enemyScore: 0,
    allyAliveCount: mode === 'match' ? 10 : 1,
    enemyAliveCount: mode === 'match' ? 10 : 6,
    roundWinner: null,
    roundEndReason: '',
    roundRewardCreds: 0,
    scoreboard: [],
    hoveredAlly: null,
    killFeed: [],
    gunGameLevel: 1,
    gunGameMaxLevel: 9,
    gunGameKillsAtLevel: 0,
    gunGameKillsPerLevel: 4,
    gunGamePlayerPoints: 0,
    gunGameNextWeaponName: 'Glock-18',
    gunGameRankings: [],
    gunGameTop3: [],
    gunGameWinnerName: '',
    gunGameEndReason: '',
    gunGameBannerText: '',
    playerRespawnSec: 0,
    playerInvulnSec: 0
  });

  const [hitFlash, setHitFlash] = useState(false);
  const [damageTakenPopups, setDamageTakenPopups] = useState<
    Array<{ id: number; hpDamage: number; offsetX: number }>
  >([]);

  // Bước 1: Nạp duy nhất file .map.json được chọn (giống CS 1.6 nạp map theo yêu cầu)
  useEffect(() => {
    let cancelled = false;
    setLoadedMap(null);
    setMapLoadError(null);
    setIsShopOpen(false);
    setIsPauseOpen(false);

    if (targetMapId === 'custom') {
      const customMap = getCustomMapDefinition();
      if (!customMap) {
        setMapLoadError('Chưa có file map tùy chỉnh nào được nạp. Hãy chọn file .map.json từ Menu.');
      } else {
        setLoadedMap(customMap);
      }
      return;
    }

    loadMapById(targetMapId)
      .then((mapDef) => {
        if (cancelled) return;
        const effectiveDef: MapDefinition = queryModeOverride
          ? { ...mapDef, mode: queryModeOverride }
          : mapDef;
        setLoadedMap(effectiveDef);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setMapLoadError(
          err instanceof Error ? err.message : `Không thể nạp map "${targetMapId}".`
        );
      });

    return () => {
      cancelled = true;
    };
  }, [targetMapId, queryModeOverride, reloadNonce]);

  // Bước 2: Khi dữ liệu map đã nạp xong, dựng vật thể lên ArenaEngine và giải phóng hoàn toàn khi rời map
  useEffect(() => {
    const el = containerRef.current;
    if (!el || !loadedMap) return;

    const isOnline = searchParams.get('online') === '1';
    const onlineSnap = onlineClient.getSnapshot();
    const onlineConfig: OnlineMatchConfig | null =
      isOnline && onlineSnap.clientId && onlineSnap.room.exists
        ? {
            room: onlineSnap.room,
            clientId: onlineSnap.clientId,
            playerName: loadPlayerName() || 'Người chơi'
          }
        : null;

    const engine = new ArenaEngine(
      el,
      appearance,
      loadedMap,
      setTelemetry,
      controlSettings.botDifficulty,
      onlineConfig,
      controlSettings.graphicsQuality
    );
    engine.setCameraSensitivity(controlSettings.cameraSensitivity);
    engineRef.current = engine;

    return () => {
      intentionalUnlockRef.current = true;
      if (document.pointerLockElement === viewportRef.current) {
        document.exitPointerLock?.();
      }
      if (isOnline) {
        onlineClient.leaveRoom();
      }
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedMap]);

  useEffect(() => {
    engineRef.current?.setAppearance(appearance);
  }, [appearance]);

  useEffect(() => {
    controlModeRef.current = controlSettings.controlMode;
    engineRef.current?.setCameraSensitivity(controlSettings.cameraSensitivity);
    engineRef.current?.setBotDifficulty(controlSettings.botDifficulty);
    engineRef.current?.setGraphicsQuality(controlSettings.graphicsQuality);
  }, [controlSettings]);

  const handleSelectGraphicsQuality = (quality: GraphicsQuality) => {
    if (quality === controlSettings.graphicsQuality) return;
    engineRef.current?.setGraphicsQuality(quality);
    onChangeControlSettings({
      ...controlSettings,
      graphicsQuality: quality
    });
  };

  const handleSelectBotDifficulty = (difficulty: BotDifficulty) => {
    if (difficulty === controlSettings.botDifficulty) return;
    engineRef.current?.setBotDifficulty(difficulty);
    onChangeControlSettings({
      ...controlSettings,
      botDifficulty: difficulty
    });
  };

  const handleSelectControlMode = (nextMode: ControlMode) => {
    if (nextMode === controlSettings.controlMode) return;
    cameraPointerId.current = null;
    if (nextMode === 'touch_joystick') {
      if (document.pointerLockElement === viewportRef.current) {
        intentionalUnlockRef.current = true;
        document.exitPointerLock?.();
      }
      engineRef.current?.setFiring(false);
    } else {
      engineRef.current?.resetTouchInputs();
    }
    onChangeControlSettings({
      ...controlSettings,
      controlMode: nextMode
    });
  };

  const handleToggleControlMode = () => {
    handleSelectControlMode(
      controlSettings.controlMode === 'touch_joystick' ? 'keyboard_mouse' : 'touch_joystick'
    );
  };

  const handleSensitivityChange = (value: number) => {
    const nextSens = clampSensitivity(value);
    engineRef.current?.setCameraSensitivity(nextSens);
    onChangeControlSettings({
      ...controlSettings,
      cameraSensitivity: nextSens
    });
  };

  const lockBrowserKeyboard = async () => {
    const navWithKeyboard = navigator as Navigator & {
      keyboard?: {
        lock?: (keyCodes?: string[]) => Promise<void>;
        unlock?: () => void;
      };
    };
    if (!document.fullscreenElement) {
      navWithKeyboard.keyboard?.unlock?.();
      setIsFullscreen(false);
      setIsKeyboardLocked(false);
      isKeyboardLockedRef.current = false;
      return;
    }
    setIsFullscreen(true);
    try {
      if (navWithKeyboard.keyboard?.lock) {
        await navWithKeyboard.keyboard.lock([
          'KeyW',
          'KeyA',
          'KeyS',
          'KeyD',
          'KeyE',
          'KeyG',
          'KeyQ',
          'KeyR',
          'KeyF',
          'KeyV',
          'KeyB',
          'KeyC',
          'KeyT',
          'KeyN',
          'Digit1',
          'Digit2',
          'Digit3',
          'Digit4',
          'Digit5',
          'Digit6',
          'ControlLeft',
          'ControlRight',
          'ShiftLeft',
          'ShiftRight',
          'Space',
          'Tab'
        ]);
        setIsKeyboardLocked(true);
        isKeyboardLockedRef.current = true;
        setShowCtrlWarning(false);
      }
    } catch {
      setIsKeyboardLocked(false);
      isKeyboardLockedRef.current = false;
    }
  };

  const requestLock = () => {
    if (controlModeRef.current === 'touch_joystick') return;
    const vp = viewportRef.current;
    if (!vp) return;

    // Tự động vào Toàn màn hình + kích hoạt Keyboard Lock API trên Chrome/Edge khi khóa chuột
    // để chặn hoàn toàn Ctrl+W / Ctrl+S / Ctrl+T / Ctrl+R ở tầng hệ điều hành/trình duyệt
    if (!document.fullscreenElement && vp.requestFullscreen) {
      vp.requestFullscreen()
        .then(() => {
          void lockBrowserKeyboard();
        })
        .catch(() => {});
    } else if (document.fullscreenElement) {
      void lockBrowserKeyboard();
    }

    if (document.pointerLockElement === vp) return;
    try {
      const maybePromise = vp.requestPointerLock?.() as unknown;
      if (maybePromise && typeof (maybePromise as Promise<void>).catch === 'function') {
        (maybePromise as Promise<void>).catch(() => {});
      }
    } catch {
      // Ignore browser rejection if user cancels quickly
    }
  };

  useEffect(() => {
    isShopOpenRef.current = isShopOpen;
  }, [isShopOpen]);

  useEffect(() => {
    isPauseOpenRef.current = isPauseOpen;
  }, [isPauseOpen]);

  useEffect(() => {
    matchPhaseRef.current = telemetry.matchPhase;
  }, [telemetry.matchPhase]);

  const openPauseMenu = () => {
    if (matchPhaseRef.current === 'MATCH_END') return;
    if (document.pointerLockElement === viewportRef.current) {
      intentionalUnlockRef.current = true;
      document.exitPointerLock?.();
    }
    engineRef.current?.setPauseMenuOpen(true);
    setIsPauseOpen(true);
  };

  const resumeFromPause = () => {
    engineRef.current?.setPauseMenuOpen(false);
    setIsPauseOpen(false);
    if (controlModeRef.current === 'keyboard_mouse') {
      requestLock();
    }
  };

  const openShop = () => {
    if (isPauseOpenRef.current || !engineRef.current?.canOpenShop()) return;
    const currentlyLocked = document.pointerLockElement === viewportRef.current;
    wasLockedBeforeShopRef.current = currentlyLocked;
    if (currentlyLocked) {
      intentionalUnlockRef.current = true;
      document.exitPointerLock?.();
    }
    engineRef.current?.setShopOpen(true);
    setIsShopOpen(true);
  };

  const closeShop = () => {
    engineRef.current?.setShopOpen(false);
    setIsShopOpen(false);
    if (wasLockedBeforeShopRef.current && controlModeRef.current === 'keyboard_mouse') {
      wasLockedBeforeShopRef.current = false;
      requestLock();
    } else {
      wasLockedBeforeShopRef.current = false;
    }
  };

  useEffect(() => {
    if (isShopOpen && !telemetry.canOpenShop) {
      engineRef.current?.setShopOpen(false);
      setIsShopOpen(false);
      wasLockedBeforeShopRef.current = false;
    }
  }, [isShopOpen, telemetry.canOpenShop]);

  // Bảo vệ chống đóng tab / tải lại trang nhầm khi bấm Ctrl+W / Ctrl+S / Ctrl+R trong lúc chơi
  useEffect(() => {
    const navWithKeyboard = navigator as Navigator & {
      keyboard?: {
        lock?: (keyCodes?: string[]) => Promise<void>;
        unlock?: () => void;
      };
    };

    const handleFullscreenChange = () => {
      void lockBrowserKeyboard();
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      // Hỏi xác nhận thay vì tự đóng tab ngay nếu lỡ bấm Ctrl+W khi chưa khóa được Keyboard Lock
      e.preventDefault();
      e.returnValue = '';
      return '';
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    window.addEventListener('beforeunload', handleBeforeUnload);
    void lockBrowserKeyboard();

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      navWithKeyboard.keyboard?.unlock?.();
      isKeyboardLockedRef.current = false;
      if (ctrlWarnTimerRef.current !== null) {
        window.clearTimeout(ctrlWarnTimerRef.current);
      }
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
    };
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        const target = viewportRef.current ?? document.documentElement;
        await target.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore browser rejection if fullscreen is unavailable
    }
  };

  useEffect(() => {
    const blockedWithModifier = new Set([
      'KeyW',
      'KeyA',
      'KeyS',
      'KeyD',
      'KeyE',
      'KeyQ',
      'KeyR',
      'KeyF',
      'KeyV',
      'KeyB',
      'KeyC',
      'KeyT',
      'KeyN',
      'KeyP',
      'KeyG',
      'KeyH',
      'KeyL',
      'KeyO',
      'KeyU',
      'Digit1',
      'Digit2',
      'Digit3',
      'Digit4',
      'Digit5',
      'Digit6',
      'Space',
      'Tab',
      'ArrowUp',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight'
    ]);

    const onKeyDown = (e: KeyboardEvent) => {
      const isDevToolsShortcut =
        e.ctrlKey && e.shiftKey && (e.code === 'KeyI' || e.code === 'KeyJ' || e.code === 'KeyC');

      const lowerKey = (e.key || '').toLowerCase();
      if (
        (e.ctrlKey || e.metaKey || e.altKey) &&
        !isDevToolsShortcut &&
        (blockedWithModifier.has(e.code) ||
          ['w', 'a', 's', 'd', 'e', 'g', 'q', 'r', 'f', 'v', 'b', 'c', 't', 'n', 'p'].includes(
            lowerKey
          ))
      ) {
        e.preventDefault();
      }

      // Nếu người chơi giữ Ctrl khi trình duyệt/tab nhúng chưa kích hoạt được Keyboard Lock -> nhắc dùng phím [C] để ngồi an toàn
      if (
        (e.code === 'ControlLeft' || e.code === 'ControlRight') &&
        !isKeyboardLockedRef.current &&
        !isShopOpenRef.current &&
        !isPauseOpenRef.current
      ) {
        setShowCtrlWarning(true);
        if (ctrlWarnTimerRef.current !== null) {
          window.clearTimeout(ctrlWarnTimerRef.current);
        }
        ctrlWarnTimerRef.current = window.setTimeout(() => {
          setShowCtrlWarning(false);
        }, 4200);
      }

      if (e.code === 'Tab') {
        e.preventDefault();
        if (!isShopOpenRef.current && !isPauseOpenRef.current) {
          setIsTabScoreboardHeld(true);
        }
        return;
      }
      if (e.code === 'KeyB' && !e.repeat) {
        e.preventDefault();
        if (isPauseOpenRef.current) return;
        setIsTabScoreboardHeld(false);
        setIsScoreboardPinned(false);
        if (isShopOpenRef.current) {
          closeShop();
        } else {
          openShop();
        }
      } else if (e.code === 'Escape' && !e.repeat) {
        e.preventDefault();
        setIsTabScoreboardHeld(false);
        setIsScoreboardPinned(false);
        if (isShopOpenRef.current) {
          closeShop();
        } else if (isPauseOpenRef.current) {
          resumeFromPause();
        } else if (matchPhaseRef.current !== 'MATCH_END') {
          openPauseMenu();
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        e.preventDefault();
        setIsTabScoreboardHeld(false);
      }
    };
    const onWindowBlur = () => {
      setIsTabScoreboardHeld(false);
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown, { capture: true });
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, []);

  useEffect(() => {
    if (!telemetry.lastHitTimestamp) return;
    setHitFlash(true);
    const flashTimer = window.setTimeout(() => setHitFlash(false), 120);
    return () => {
      window.clearTimeout(flashTimer);
    };
  }, [telemetry.lastHitTimestamp]);

  useEffect(() => {
    if (!telemetry.lastDamageTakenId || telemetry.lastDamageTakenHp <= 0) return;
    const popupId = telemetry.lastDamageTakenId;
    const hpDamage = telemetry.lastDamageTakenHp;
    const offsetX = Math.round((Math.random() - 0.5) * 28);
    setDamageTakenPopups((prev) => [...prev.slice(-5), { id: popupId, hpDamage, offsetX }]);
    const timer = window.setTimeout(() => {
      setDamageTakenPopups((prev) => prev.filter((p) => p.id !== popupId));
    }, 850);
    return () => {
      window.clearTimeout(timer);
    };
  }, [telemetry.lastDamageTakenId, telemetry.lastDamageTakenHp]);

  useEffect(() => {
    const handlePointerLockChange = () => {
      const wasLocked = isPointerLockedRef.current;
      const locked = document.pointerLockElement === viewportRef.current;
      isPointerLockedRef.current = locked;
      setIsPointerLocked(locked);
      if (!locked) {
        engineRef.current?.setFiring(false);
        engineRef.current?.setAiming(false);
        // Nếu thoát pointer lock do bấm ESC (không phải chủ động mở Shop hay hết trận) -> mở Menu ESC
        if (
          wasLocked &&
          !intentionalUnlockRef.current &&
          !isShopOpenRef.current &&
          matchPhaseRef.current !== 'MATCH_END'
        ) {
          engineRef.current?.setPauseMenuOpen(true);
          setIsPauseOpen(true);
        }
        intentionalUnlockRef.current = false;
      }
    };

    const handleLockedMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement !== viewportRef.current) return;
      engineRef.current?.rotateCameraByDelta(e.movementX, e.movementY);
    };

    const handleGlobalMouseUp = (e: MouseEvent) => {
      if (e.button === 0 && controlModeRef.current === 'keyboard_mouse') {
        engineRef.current?.setFiring(false);
      }
    };

    const handleLockedMouseDown = (e: MouseEvent) => {
      if (controlModeRef.current !== 'keyboard_mouse') return;
      if (document.pointerLockElement !== viewportRef.current) return;
      if (isShopOpenRef.current || matchPhaseRef.current === 'MATCH_END') return;
      if (e.button === 0) {
        engineRef.current?.setFiring(true);
      } else if (e.button === 2) {
        e.preventDefault();
        engineRef.current?.triggerSecondaryAction();
      }
    };

    document.addEventListener('pointerlockchange', handlePointerLockChange);
    document.addEventListener('mousemove', handleLockedMouseMove);
    window.addEventListener('mousedown', handleLockedMouseDown);
    window.addEventListener('mouseup', handleGlobalMouseUp);

    return () => {
      document.removeEventListener('pointerlockchange', handlePointerLockChange);
      document.removeEventListener('mousemove', handleLockedMouseMove);
      window.removeEventListener('mousedown', handleLockedMouseDown);
      window.removeEventListener('mouseup', handleGlobalMouseUp);
    };
  }, []);

  // Mở khóa chuột khi trận đấu kết thúc để bấm Chơi Lại / Về Menu
  useEffect(() => {
    if (telemetry.matchPhase === 'MATCH_END' && document.pointerLockElement === viewportRef.current) {
      intentionalUnlockRef.current = true;
      document.exitPointerLock?.();
    }
  }, [telemetry.matchPhase]);

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isShopOpen || isPauseOpen || telemetry.matchPhase === 'MATCH_END') return;

    if (controlModeRef.current === 'touch_joystick') {
      if (e.button === 2) {
        e.preventDefault();
        return;
      }
      if (cameraPointerId.current !== null) return;
      cameraPointerId.current = e.pointerId;
      lastPointer.current = { x: e.clientX, y: e.clientY };
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable
      }
      return;
    }

    const isLocked = document.pointerLockElement === viewportRef.current;

    if (e.button === 2) {
      e.preventDefault();
      if (!isLocked) {
        requestLock();
      }
      return;
    }

    if (isLocked) {
      return;
    }

    if (cameraPointerId.current !== null) return;
    cameraPointerId.current = e.pointerId;
    lastPointer.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isShopOpen || isPauseOpen || document.pointerLockElement === viewportRef.current) return;
    if (cameraPointerId.current !== e.pointerId) return;
    const dx = e.clientX - lastPointer.current.x;
    const dy = e.clientY - lastPointer.current.y;
    lastPointer.current = { x: e.clientX, y: e.clientY };
    engineRef.current?.rotateCameraByDelta(dx, dy);
  };

  const handleViewportPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 0 && controlModeRef.current === 'keyboard_mouse') {
      engineRef.current?.setFiring(false);
    }
    if (cameraPointerId.current !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    cameraPointerId.current = null;
  };

  const handleViewportLostPointerCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    if (cameraPointerId.current === e.pointerId) {
      cameraPointerId.current = null;
    }
  };

  const gap = Math.min(34, telemetry.crosshairSpreadPx);

  const isSniperScoped =
    telemetry.playerAlive &&
    telemetry.viewMode === 'fps' &&
    telemetry.hasSniperScope &&
    telemetry.isAiming &&
    !telemetry.isReloading &&
    !telemetry.isBoltCycling &&
    !isShopOpen &&
    !isPauseOpen;

  const showNormalCrosshair =
    telemetry.playerAlive &&
    !isShopOpen &&
    !isPauseOpen &&
    (telemetry.matchPhase === 'PLAYING' || telemetry.matchPhase === 'BUY_PHASE') &&
    !telemetry.isReloading &&
    !telemetry.isBoltCycling &&
    !isSniperScoped &&
    (!telemetry.hideHipCrosshair || telemetry.isAiming);

  const ammoText = telemetry.isMelee
    ? 'DAO'
    : telemetry.isReloading
    ? 'NẠP...'
    : telemetry.isInfiniteAmmo
    ? `${telemetry.ammoInMag} / ∞`
    : telemetry.ammoInMag === 0 && telemetry.reserveAmmo === 0
    ? '0 / 0'
    : `${telemetry.ammoInMag} / ${telemetry.reserveAmmo}`;

  return (
    <div
      ref={viewportRef}
      className="arena-viewport"
      style={{ cursor: isPointerLocked && !isShopOpen && !isPauseOpen ? 'none' : 'default' }}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={handleViewportPointerDown}
      onPointerMove={handleViewportPointerMove}
      onPointerUp={handleViewportPointerEnd}
      onPointerCancel={handleViewportPointerEnd}
      onLostPointerCapture={handleViewportLostPointerCapture}
    >
      {/* Canvas 3D */}
      <div ref={containerRef} style={{ position: 'absolute', inset: 0 }} />

      {/* Màn hình nạp map ngoài kiểu CS 1.6 */}
      {!loadedMap && (
        <div className="map-loading-overlay" onPointerDown={(e) => e.stopPropagation()}>
          <div className="map-loading-card">
            <div className="map-loading-badge">EXTERNAL MAP LOADER</div>
            {mapLoadError ? (
              <>
                <div className="map-loading-title">Lỗi nạp map</div>
                <p className="map-loading-desc">{mapLoadError}</p>
                <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginTop: 16 }}>
                  {targetMapId !== 'custom' && (
                    <button
                      type="button"
                      className="btn-pill btn-primary"
                      onClick={() => setReloadNonce((n) => n + 1)}
                    >
                      Thử nạp lại
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-pill btn-secondary"
                    onClick={() => navigate('/')}
                  >
                    Về Menu chọn Map
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="map-loading-title">Đang nạp map: {targetMapId}</div>
                <p className="map-loading-desc">
                  Đang tải dữ liệu file <code>{targetMapId}.map.json</code>, dựng vật thể 3D &amp; lưới
                  dẫn đường...
                </p>
              </>
            )}
          </div>
        </div>
      )}

      {/* Nháy đỏ nhẹ khi trúng đạn địch */}
      {telemetry.damageFlash && <div className="damage-vignette" />}

      {/* Khiên bất tử 3s sau khi hồi sinh trong chế độ Tăng Cấp */}
      {telemetry.playerAlive && telemetry.playerInvulnSec > 0 && (
        <>
          <div className="invuln-vignette" />
          <div className="invuln-badge">
            🛡️ BẤT TỬ {telemetry.playerInvulnSec.toFixed(1)}s
          </div>
        </>
      )}

      {/* Ống ngắm Sniper Scope (Zoom 1.8x) khi bật nhắm Scout / AWP */}
      {isSniperScoped && (
        <div className="sniper-scope-overlay">
          <div className="sniper-scope-ring">
            <div className="sniper-scope-line-h" />
            <div className="sniper-scope-line-v" />
            <div className="sniper-scope-dot" />
            <div className="sniper-scope-zoom-tag">{telemetry.zoomMultiplier.toFixed(1)}×</div>
          </div>
        </div>
      )}

      {/* Viền tối nhẹ khi đang ADS */}
      {telemetry.playerAlive && telemetry.isAiming && !isSniperScoped && !isShopOpen && (
        <div className="ads-vignette" />
      )}

      {/* Tâm ngắm động — dòng Súng Ngắm (Scout / AWP) có tâm nhắm riêng khi không bật ống ngắm */}
      {showNormalCrosshair &&
        (telemetry.hasSniperCrosshair ? (
          <div className={`sniper-hip-crosshair ${hitFlash ? 'hit' : ''}`}>
            <div className="sniper-hip-ring" />
            <div className="sniper-hip-line-h" />
            <div className="sniper-hip-line-v" />
            <div className="sniper-hip-dot" />
          </div>
        ) : (
          <div className={`tps-crosshair ${hitFlash ? 'hit' : ''}`}>
            <div className="tps-crosshair-dot" />
            <div
              className="tps-crosshair-tick"
              style={{
                left: '50%',
                top: '50%',
                width: 2,
                height: 8,
                transform: `translate(-50%, calc(-100% - ${gap}px))`
              }}
            />
            <div
              className="tps-crosshair-tick"
              style={{
                left: '50%',
                top: '50%',
                width: 2,
                height: 8,
                transform: `translate(-50%, ${gap}px)`
              }}
            />
            <div
              className="tps-crosshair-tick"
              style={{
                left: '50%',
                top: '50%',
                width: 8,
                height: 2,
                transform: `translate(calc(-100% - ${gap}px), -50%)`
              }}
            />
            <div
              className="tps-crosshair-tick"
              style={{
                left: '50%',
                top: '50%',
                width: 8,
                height: 2,
                transform: `translate(${gap}px, -50%)`
              }}
            />
          </div>
        ))}

      {/* Thanh tiến trình nạp đạn / kéo búa / lên đạn */}
      {telemetry.playerAlive && (telemetry.isReloading || telemetry.isBoltCycling) && !isShopOpen && (
        <div
          className="hud-soft-center"
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            transform: 'translate(-50%, -50%)',
            zIndex: 16,
            minWidth: 150,
            textAlign: 'center',
            pointerEvents: 'none'
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 700 }}>
            {telemetry.isReloading
              ? 'Đang nạp đạn...'
              : telemetry.weaponId === 'eagle'
              ? 'Kéo búa lục quay...'
              : 'Lên đạn khóa nòng...'}
          </div>
          <div
            style={{
              marginTop: 5,
              height: 4,
              borderRadius: 999,
              background: 'rgba(255, 255, 255, 0.2)',
              overflow: 'hidden'
            }}
          >
            <div
              style={{
                height: '100%',
                width: `${Math.round(
                  (telemetry.isReloading ? telemetry.reloadProgress : telemetry.boltCycleProgress) *
                    100
                )}%`,
                background: 'rgba(125, 211, 252, 0.9)'
              }}
            />
          </div>
        </div>
      )}

      {/* TRÊN TRÁI: Hướng dẫn B Shop & nút về Menu (màu chữ nhẹ, không che vật thể) */}
      <div
        className="hud-soft-text"
        style={{
          position: 'absolute',
          top: 14,
          left: 16,
          zIndex: 20,
          display: 'flex',
          alignItems: 'center',
          gap: 12
        }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {mode !== 'gungame' && mode !== 'awp' && (
          <button
            type="button"
            className="hud-link-btn"
            disabled={!telemetry.canOpenShop}
            style={!telemetry.canOpenShop ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
            onClick={() => (isShopOpen ? closeShop() : openShop())}
          >
            {telemetry.canOpenShop
              ? mode === 'match'
                ? `[B] Shop (${telemetry.buyTimeLeftSec}s)`
                : '[B] Shop'
              : '[B] Đã khóa Shop'}
          </button>
        )}
        <button
          type="button"
          className="hud-link-btn"
          onClick={() => setIsScoreboardPinned((v) => !v)}
        >
          {isFfaMode ? '[TAB] Xếp hạng' : '[TAB] Bảng điểm'}
        </button>
        <button type="button" className="hud-link-btn" onClick={() => navigate('/')}>
          Menu
        </button>
        {loadedMap && (
          <span style={{ fontSize: 12, fontWeight: 700, opacity: 0.78 }}>
            🗺️ {loadedMap.name}
          </span>
        )}
        {!isTouchMode && !isPointerLocked && !isShopOpen && !isPauseOpen && (
          <span style={{ fontSize: 12, opacity: 0.72 }}>Chuột phải: Khóa chuột</span>
        )}
      </div>

      {/* TRÊN PHẢI: Chuyển nhanh chế độ Phím+Chuột / Cảm ứng Joystick & Mở Cài đặt */}
      {!isShopOpen && telemetry.matchPhase !== 'MATCH_END' && (
        <div
          className="hud-soft-text"
          style={{
            position: 'absolute',
            top: 14,
            right: 16,
            zIndex: 25,
            display: 'flex',
            alignItems: 'center',
            gap: 8
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className={`hud-link-btn ${isFullscreen ? 'hud-mode-pill touch-active' : ''}`}
            title={
              isFullscreen
                ? isKeyboardLocked
                  ? 'Đang khóa tổ hợp Ctrl+W/R/T trên trình duyệt'
                  : 'Thoát toàn màn hình'
                : 'Bật Toàn màn hình để khóa hoàn toàn tổ hợp phím Ctrl+W/R/T của trình duyệt'
            }
            onClick={() => void toggleFullscreen()}
          >
            {isFullscreen
              ? isKeyboardLocked
                ? '🛡️ Đã khóa Ctrl+W'
                : '⛶ Thoát Fullscreen'
              : '⛶ Fullscreen (Khóa Ctrl+W)'}
          </button>
          <button
            type="button"
            className={`hud-link-btn hud-mode-pill ${isTouchMode ? 'touch-active' : ''}`}
            title="Chuyển đổi giữa Phím + Chuột và Cảm ứng Joystick"
            onClick={handleToggleControlMode}
          >
            {isTouchMode ? '🕹️ Joystick' : '⌨️ Phím+Chuột'}
          </button>
          <button
            type="button"
            className="hud-link-btn"
            title="Mở cài đặt & tạm dừng"
            onClick={() => (isPauseOpen ? resumeFromPause() : openPauseMenu())}
          >
            ⚙️ Cài đặt
          </button>
        </div>
      )}

      {/* TRÊN GIỮA (Chế độ Tăng Tiến 5 người • 9 cấp đồng bộ — không giới hạn thời gian) */}
      {mode === 'gungame' && (
        <div
          className="hud-soft-scoreboard"
          style={{
            position: 'absolute',
            top: 12,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 20,
            pointerEvents: 'none',
            borderColor: 'rgba(245, 158, 11, 0.55)'
          }}
        >
          <span style={{ color: '#fbbf24', fontWeight: 900 }}>
            🔥 CẤP {telemetry.gunGameLevel}/{telemetry.gunGameMaxLevel}
          </span>
          <span style={{ fontWeight: 800, color: '#f8fafc' }}>{telemetry.weaponName}</span>
          <span style={{ fontSize: 12, fontWeight: 900, color: '#4ade80' }}>
            ({telemetry.gunGameKillsAtLevel}/{telemetry.gunGameKillsPerLevel} mạng)
          </span>
          <span style={{ opacity: 0.45 }}>|</span>
          <span style={{ fontSize: 12, fontWeight: 900, color: '#fde047' }}>
            ★ {telemetry.gunGamePlayerPoints} điểm
          </span>
          {telemetry.gunGameNextWeaponName ? (
            <>
              <span style={{ opacity: 0.45 }}>•</span>
              <span style={{ fontSize: 12, color: '#93c5fd', fontWeight: 800 }}>
                Tiếp: {telemetry.gunGameNextWeaponName}
              </span>
            </>
          ) : (
            <>
              <span style={{ opacity: 0.45 }}>•</span>
              <span style={{ fontSize: 12, color: '#4ade80', fontWeight: 800 }}>
                Cấp cuối! Đủ 4 mạng kết thúc trận
              </span>
            </>
          )}
        </div>
      )}

      {/* THÔNG BÁO KHI CÓ NGƯỜI ĐẠT MỐC 4 MẠNG (+1 ĐIỂM) & CẢ PHÒNG NÂNG CẤP SÚNG */}
      {mode === 'gungame' &&
        telemetry.gunGameBannerText &&
        !isShopOpen &&
        !isPauseOpen &&
        telemetry.matchPhase === 'PLAYING' && (
          <div
            className="hud-soft-scoreboard"
            style={{
              position: 'absolute',
              top: 56,
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 24,
              pointerEvents: 'none',
              borderColor: 'rgba(250, 204, 21, 0.85)',
              background: 'rgba(15, 23, 42, 0.86)',
              color: '#fef08a',
              fontSize: 13,
              fontWeight: 900,
              padding: '7px 16px'
            }}
          >
            {telemetry.gunGameBannerText}
          </div>
        )}

      {/* TRÊN GIỮA (Chế độ Đấu AWP 1 vs 4): Đồng hồ 1p30, mốc 30 mạng & đạn vô hạn */}
      {mode === 'awp' && (
        <div
          className="hud-soft-scoreboard"
          style={{
            position: 'absolute',
            top: 12,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 20,
            pointerEvents: 'none',
            borderColor: 'rgba(168, 85, 247, 0.6)'
          }}
        >
          <span style={{ color: '#e9d5ff', fontWeight: 900 }}>
            ⏱ {formatTime(telemetry.roundTimeLeftSec)}
          </span>
          <span style={{ opacity: 0.45 }}>|</span>
          <span style={{ color: '#c084fc', fontWeight: 900 }}>🎯 ĐẤU AWP (1 VS 4)</span>
          <span style={{ opacity: 0.45 }}>|</span>
          <span style={{ fontWeight: 900, color: '#fde047' }}>
            {telemetry.killsCount} / 30 mạng
          </span>
          <span style={{ opacity: 0.45 }}>•</span>
          <span style={{ fontSize: 12, fontWeight: 800, color: '#93c5fd' }}>Đạn ∞</span>
        </div>
      )}

      {/* TRÊN PHẢI (dưới nút cài đặt): Bảng Top 3 Trực tiếp chế độ Tăng Tiến & Đấu AWP */}
      {isFfaMode &&
        loadedMap &&
        telemetry.gunGameTop3.length > 0 &&
        !isShopOpen &&
        !isPauseOpen &&
        !showScoreboard &&
        telemetry.matchPhase !== 'MATCH_END' && (
          <div
            className="gg-top3-widget"
            style={
              mode === 'awp' ? { borderColor: 'rgba(168, 85, 247, 0.5)' } : undefined
            }
          >
            <div
              className="gg-top3-title"
              style={mode === 'awp' ? { color: '#d8b4fe' } : undefined}
            >
              {mode === 'awp' ? '🎯 TOP 3 ĐẤU AWP' : '🏆 TOP 3 ĐIỂM CAO NHẤT'}
            </div>
            {telemetry.gunGameTop3.map((entry, idx) => (
              <div
                key={entry.id}
                className={`gg-top3-row ${entry.isPlayer ? 'is-player' : ''}`}
              >
                <span className="gg-top3-medal">{['🥇', '🥈', '🥉'][idx]}</span>
                <span className="gg-top3-name">{entry.name}</span>
                <span className="gg-top3-lvl">
                  {mode === 'awp'
                    ? `${entry.points} mạng`
                    : `★ ${entry.points}đ (${entry.killsAtLevel}/${entry.killsRequired})`}
                </span>
              </div>
            ))}
          </div>
        )}

      {/* TRÊN GIỮA (Chế độ Sinh Tử 10v10): Round, Đồng hồ 2 phút, Số người sống & Tỉ số */}
      {isTeamMode && (
        <div
          className="hud-soft-scoreboard"
          style={{
            position: 'absolute',
            top: 12,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 20,
            pointerEvents: 'none'
          }}
        >
          <span style={{ color: 'rgba(125, 211, 252, 0.88)', fontWeight: 800 }}>
            Ta {telemetry.allyAliveCount}
          </span>
          <span style={{ opacity: 0.55 }}>|</span>
          <span style={{ fontWeight: 800 }}>{telemetry.allyScore}</span>
          <span style={{ opacity: 0.78, fontSize: 12, padding: '0 6px' }}>
            {telemetry.matchPhase === 'BUY_PHASE'
              ? `R${telemetry.roundNumber} (ĐẾN ${telemetry.maxRounds} THẮNG) • MUA ĐỒ ${telemetry.buyTimeLeftSec}s`
              : telemetry.matchPhase === 'ROUND_END'
              ? `R${telemetry.roundNumber} KẾT THÚC • ROUND MỚI SAU ${telemetry.roundEndTimeLeftSec}s`
              : `R${telemetry.roundNumber} (ĐẾN ${telemetry.maxRounds} THẮNG) • ${formatTime(telemetry.roundTimeLeftSec)}`}
          </span>
          <span style={{ fontWeight: 800 }}>{telemetry.enemyScore}</span>
          <span style={{ opacity: 0.55 }}>|</span>
          <span style={{ color: 'rgba(252, 165, 165, 0.88)', fontWeight: 800 }}>
            {telemetry.enemyAliveCount} Địch
          </span>
        </div>
      )}

      {/* DƯỚI TRÁI: Máu & Giáp tối giản màu nhẹ (Chế độ Phím + Chuột) */}
      {!isTouchMode && telemetry.playerAlive && (
        <div
          className="hud-soft-text"
          style={{
            position: 'absolute',
            left: 18,
            bottom: 16,
            zIndex: 20,
            pointerEvents: 'none',
            display: 'flex',
            alignItems: 'baseline',
            gap: 16
          }}
        >
          <span style={{ fontSize: 22, fontWeight: 800, color: 'rgba(134, 239, 172, 0.85)' }}>
            +{telemetry.playerHp}
          </span>
          <span
            style={{
              fontSize: 18,
              fontWeight: 800,
              color:
                telemetry.playerArmor > 0
                  ? 'rgba(125, 211, 252, 0.85)'
                  : 'rgba(226, 232, 240, 0.48)'
            }}
          >
            🛡️ {telemetry.playerArmor}
          </span>
        </div>
      )}

      {/* Nhảy số máu trừ màu đỏ cho người đang điều khiển camera khi gánh chịu sát thương */}
      {damageTakenPopups.length > 0 && (
        <div
          style={{
            position: 'absolute',
            left: 24,
            bottom: 48,
            zIndex: 25,
            pointerEvents: 'none'
          }}
        >
          {damageTakenPopups.map((popup) => (
            <div
              key={popup.id}
              className="player-damage-popup"
              style={{ left: popup.offsetX }}
            >
              -{popup.hpDamage}
            </div>
          ))}
        </div>
      )}

      {/* Cảnh báo ngắn khi giữ Ctrl mà trình duyệt/tab nhúng chưa khóa được Ctrl+W */}
      {showCtrlWarning && !isKeyboardLocked && !isShopOpen && !isPauseOpen && (
        <div
          className="hud-soft-scoreboard"
          style={{
            position: 'absolute',
            top: 90,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 26,
            borderColor: 'rgba(251, 191, 36, 0.7)',
            color: '#fde68a',
            fontSize: 12,
            padding: '6px 14px',
            pointerEvents: 'none'
          }}
        >
          ⚠️ Tab chưa khóa được Ctrl+W: hãy bấm phím <b>[C]</b> để ngồi an toàn hoặc bật Fullscreen trên Chrome/Edge!
        </div>
      )}

      {/* Thông báo nhặt / đổi súng dưới đất khi đứng gần vũ khí rơi */}
      {!isTouchMode &&
        telemetry.playerAlive &&
        telemetry.nearbyPickup &&
        !isShopOpen &&
        !isPauseOpen && (
          <div className="pickup-prompt" onPointerDown={(e) => e.stopPropagation()}>
            <span className="pickup-key">E</span>
            <span>
              {telemetry.nearbyPickup.willSwap ? 'Đổi lấy' : 'Nhặt'}{' '}
              <b>{telemetry.nearbyPickup.weaponName}</b> (Ô {telemetry.nearbyPickup.slotNumber} ·{' '}
              {WEAPON_SLOT_LABELS[telemetry.nearbyPickup.slot]}) • Đạn{' '}
              {telemetry.nearbyPickup.ammoInMag}/{telemetry.nearbyPickup.reserveAmmo}
            </span>
          </div>
        )}

      {/* DƯỚI PHẢI: Số tiền kế bên Số đạn / Băng đạn & Thanh 6 ô trang bị (1..6) */}
      {!isTouchMode && telemetry.playerAlive && (
        <div
          className="hud-soft-text"
          style={{
            position: 'absolute',
            right: 18,
            bottom: 16,
            zIndex: 20,
            textAlign: 'right'
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'flex-end', gap: 14 }}>
            <span style={{ fontSize: 16, fontWeight: 800, color: 'rgba(253, 224, 71, 0.88)' }}>
              {mode === 'gungame'
                ? `★ ${telemetry.gunGamePlayerPoints}đ • LV ${telemetry.gunGameLevel}/${telemetry.gunGameMaxLevel}`
                : mode === 'awp'
                ? `🎯 ${telemetry.killsCount} mạng`
                : `$${telemetry.creds.toLocaleString()}`}
            </span>
            <span
              style={{
                fontSize: 24,
                fontWeight: 900,
                color:
                  !telemetry.isMelee && telemetry.ammoInMag <= 5
                    ? 'rgba(252, 165, 165, 0.92)'
                    : 'rgba(248, 250, 252, 0.82)'
              }}
            >
              {ammoText}
            </span>
          </div>
          <div style={{ fontSize: 12, opacity: 0.78, marginTop: 2 }}>
            <b>{telemetry.weaponName}</b> • [Q] Đổi nhanh
            {telemetry.canDropActiveWeapon ? ' • [G] Vứt súng' : ''}
          </div>
          {mode === 'gungame' || mode === 'awp' ? (
            <div className="hud-slots-bar">
              {telemetry.primaryWeapon && (
                <span
                  className={`hud-slot-chip ${telemetry.activeSlot === 'primary' ? 'active' : ''}`}
                >
                  [1] {WEAPON_CONFIGS[telemetry.primaryWeapon].name}
                </span>
              )}
              {telemetry.sidearmWeapon && (
                <span
                  className={`hud-slot-chip ${telemetry.activeSlot === 'sidearm' ? 'active' : ''}`}
                >
                  [2] {WEAPON_CONFIGS[telemetry.sidearmWeapon].name}
                </span>
              )}
              <span className={`hud-slot-chip ${telemetry.activeSlot === 'melee' ? 'active' : ''}`}>
                [3] Dao
              </span>
            </div>
          ) : (
            <div className="hud-slots-bar">
              <span
                className={`hud-slot-chip ${telemetry.activeSlot === 'primary' ? 'active' : ''} ${
                  !telemetry.primaryWeapon ? 'empty' : ''
                }`}
              >
                [1] {telemetry.primaryWeapon ? WEAPON_CONFIGS[telemetry.primaryWeapon].name : 'Trống'}
              </span>
              <span
                className={`hud-slot-chip ${telemetry.activeSlot === 'sidearm' ? 'active' : ''} ${
                  !telemetry.sidearmWeapon ? 'empty' : ''
                }`}
              >
                [2] {telemetry.sidearmWeapon ? WEAPON_CONFIGS[telemetry.sidearmWeapon].name : 'Trống'}
              </span>
              <span className={`hud-slot-chip ${telemetry.activeSlot === 'melee' ? 'active' : ''}`}>
                [3] Dao
              </span>
              <span className={`hud-slot-chip ${!telemetry.grenadeItem ? 'empty' : ''}`}>
                [4] {telemetry.grenadeItem ?? 'Bom'}
              </span>
              <span className={`hud-slot-chip ${!telemetry.flashItem ? 'empty' : ''}`}>
                [5] {telemetry.flashItem ?? 'Flash'}
              </span>
              <span className={`hud-slot-chip ${!telemetry.c4Item ? 'empty' : ''}`}>
                [6] {telemetry.c4Item ?? 'C4'}
              </span>
            </div>
          )}
        </div>
      )}

      {/* BỘ ĐIỀU KHIỂN CẢM ỨNG JOYSTICK (Cho cả Desktop & Tablet cảm ứng) */}
      {isTouchMode &&
        telemetry.playerAlive &&
        !isShopOpen &&
        !isPauseOpen &&
        (telemetry.matchPhase === 'PLAYING' || telemetry.matchPhase === 'BUY_PHASE') && (
          <TouchControlsOverlay
            telemetry={telemetry}
            onJoystickChange={(x, y) => engineRef.current?.setJoystickInput(x, y)}
            onFireChange={(active) => engineRef.current?.setFiring(active)}
            onRotateCamera={(dx, dy) => engineRef.current?.rotateCameraByDelta(dx, dy)}
            onSecondaryAction={() => engineRef.current?.triggerSecondaryAction()}
            onJump={() => engineRef.current?.tryJump()}
            onReload={() => engineRef.current?.reloadWeapon()}
            onToggleCrouch={() => engineRef.current?.toggleTouchCrouch()}
            onToggleWalk={() => engineRef.current?.toggleTouchWalk()}
            onEquipSlot={(slot) => engineRef.current?.equipSlot(slot)}
            onDropWeapon={() => engineRef.current?.dropActiveWeapon()}
            onPickupWeapon={() => engineRef.current?.pickupNearbyWeapon()}
            onToggleViewMode={() => engineRef.current?.toggleViewMode()}
          />
        )}

      {/* GÓC TRÁI BÊN TRÊN: Dòng Kill Feed chạy khi có người hạ gục địch */}
      {loadedMap && telemetry.killFeed.length > 0 && !isShopOpen && !isPauseOpen && (
        <div className="killfeed-container">
          {telemetry.killFeed.map((item) => (
            <div
              key={item.id}
              className={`killfeed-row ${
                item.killerIsPlayer || item.victimIsPlayer ? 'highlight' : ''
              }`}
            >
              <span className={`kf-name ${item.killerTeam}`}>{item.killerName}</span>
              <span className="kf-weapon">[{item.weaponName}]</span>
              {item.wallbang && (
                <span className="kf-badge wallbang" title="Bắn xuyên tường mỏng">
                  🧱
                </span>
              )}
              {item.isHeadshot && (
                <span className="kf-badge hs" title="Headshot">
                  🎯 HS
                </span>
              )}
              <span className={`kf-name ${item.victimTeam}`}>{item.victimName}</span>
            </div>
          ))}
        </div>
      )}

      {/* GÓC TRÁI GIỮA MÀN HÌNH: Thông tin Đồng Đội khi chĩa súng vào */}
      {loadedMap &&
        telemetry.playerAlive &&
        telemetry.hoveredAlly &&
        !isShopOpen &&
        !isPauseOpen &&
        !showScoreboard && (
          <div className="ally-inspect-card">
            <div className="ally-inspect-header">
              <span className="ally-inspect-name">{telemetry.hoveredAlly.name}</span>
              <span className="ally-inspect-weapon">{telemetry.hoveredAlly.weaponName}</span>
            </div>
            <div className="ally-inspect-stat">
              <span className="ally-stat-label">MÁU</span>
              <div className="ally-bar-track">
                <div
                  className="ally-bar-fill hp"
                  style={{
                    width: `${Math.round(
                      (telemetry.hoveredAlly.hp / Math.max(1, telemetry.hoveredAlly.maxHp)) * 100
                    )}%`
                  }}
                />
              </div>
              <span className="ally-stat-val hp">{telemetry.hoveredAlly.hp}</span>
            </div>
            <div className="ally-inspect-stat">
              <span className="ally-stat-label">GIÁP</span>
              <div className="ally-bar-track">
                <div
                  className="ally-bar-fill armor"
                  style={{
                    width: `${
                      telemetry.hoveredAlly.maxArmor > 0
                        ? Math.round(
                            (telemetry.hoveredAlly.armor / telemetry.hoveredAlly.maxArmor) * 100
                          )
                        : 0
                    }%`
                  }}
                />
              </div>
              <span className="ally-stat-val armor">{telemetry.hoveredAlly.armor}</span>
            </div>
          </div>
        )}

      {/* GIAI ĐOẠN CHUẨN BỊ 18s (Sinh Tử 10v10): Chữ to ở giữa màn hình, tự ẩn khi mở Shop */}
      {isTeamMode &&
        telemetry.matchPhase === 'BUY_PHASE' &&
        !isShopOpen &&
        !isPauseOpen &&
        !showScoreboard && (
          <div className="center-countdown-wrap" onPointerDown={(e) => e.stopPropagation()}>
            <div className="center-countdown-label">CHUẨN BỊ • MỞ CỔNG SAU</div>
            <div className="center-countdown-num buy">{telemetry.buyTimeLeftSec}</div>
            <div className="center-countdown-sub">
              {isTouchMode ? 'Chạm [Shop] để mua súng' : 'Bấm [B] mở Shop mua súng'}
            </div>
            <button
              type="button"
              className="center-countdown-skip"
              onClick={() => engineRef.current?.skipBuyPhase()}
            >
              Vào trận ngay →
            </button>
          </div>
        )}

      {(isTeamMode || mode === 'awp') &&
        telemetry.matchPhase === 'PLAYING' &&
        telemetry.roundTimeLeftSec <= 10 &&
        telemetry.roundTimeLeftSec > 0 &&
        !isShopOpen &&
        !isPauseOpen &&
        !showScoreboard && (
          <div className="center-countdown-wrap danger-only">
            <div className="center-countdown-label danger">
              {mode === 'awp' ? 'SẮP HẾT GIỜ ĐẤU AWP' : 'SẮP HẾT GIỜ ROUND'}
            </div>
            <div className="center-countdown-num danger">{telemetry.roundTimeLeftSec}</div>
          </div>
        )}

      {/* ĐẾM NGƯỢC 3 GIÂY HỒI SINH TRONG CHẾ ĐỘ TĂNG TIẾN & ĐẤU AWP (1 VS 4) */}
      {isFfaMode &&
        !telemetry.playerAlive &&
        telemetry.matchPhase === 'PLAYING' &&
        !isPauseOpen &&
        !showScoreboard && (
          <div className="center-countdown-wrap" style={{ top: '42%' }}>
            <div className="center-countdown-label">BẠN ĐÃ BỊ HẠ • HỒI SINH AN TOÀN SAU</div>
            <div className="center-countdown-num buy">{telemetry.playerRespawnSec}s</div>
            <div className="center-countdown-sub">
              {mode === 'awp' ? (
                <>Hồi sinh vị trí an toàn + 3s bất tử 🛡️ • AWP đạn vô hạn</>
              ) : (
                <>
                  Hồi sinh cùng phòng tại{' '}
                  <b>
                    Cấp {telemetry.gunGameLevel}/{telemetry.gunGameMaxLevel}
                  </b>{' '}
                  (vị trí an toàn + 3s bất tử 🛡️)
                </>
              )}
            </div>
          </div>
        )}

      {/* THANH THEO DÕI BOT KHI CHẾT TRONG ROUND HOẶC CHỜ HỒI SINH 3S */}
      {(isTeamMode || isFfaMode) &&
        !telemetry.playerAlive &&
        telemetry.matchPhase === 'PLAYING' && (
        <div
          className="hud-soft-scoreboard"
          style={{
            position: 'absolute',
            bottom: 22,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 25,
            pointerEvents: 'auto',
            padding: '8px 14px',
            gap: 10
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {telemetry.spectatingBotName ? (
            <>
              <button
                type="button"
                className="hud-link-btn"
                onClick={() => engineRef.current?.cycleSpectateTarget(-1)}
              >
                ◀
              </button>
              <span>
                Đang xem: <b style={{ color: '#7dd3fc' }}>{telemetry.spectatingBotName}</b> (
                {telemetry.spectatingBotHp} Máu | {telemetry.spectatingBotArmor} Giáp)
                {!isTouchMode && ' • Click hoặc A/D để đổi'}
              </span>
              <button
                type="button"
                className="hud-link-btn"
                onClick={() => engineRef.current?.cycleSpectateTarget(1)}
              >
                ▶
              </button>
            </>
          ) : (
            <span>Đang chờ kết thúc round...</span>
          )}
        </div>
      )}

      {/* THÔNG BÁO KẾT THÚC ROUND */}
      {isTeamMode && telemetry.matchPhase === 'ROUND_END' && (
        <div
          className="round-banner"
          style={{
            pointerEvents: 'none',
            borderColor:
              telemetry.roundWinner === 'ally'
                ? 'rgba(56, 189, 248, 0.6)'
                : telemetry.roundWinner === 'enemy'
                ? 'rgba(248, 113, 113, 0.6)'
                : 'rgba(226, 232, 240, 0.4)'
          }}
        >
          <div
            style={{
              fontSize: 22,
              fontWeight: 900,
              color:
                telemetry.roundWinner === 'ally'
                  ? '#7dd3fc'
                  : telemetry.roundWinner === 'enemy'
                  ? '#fca5a5'
                  : '#f8fafc'
            }}
          >
            {telemetry.roundWinner === 'ally'
              ? `PHE TA THẮNG ROUND ${telemetry.roundNumber}!`
              : telemetry.roundWinner === 'enemy'
              ? `PHE ĐỊCH THẮNG ROUND ${telemetry.roundNumber}`
              : `HÒA ROUND ${telemetry.roundNumber}`}
          </div>
          <div style={{ fontSize: 13, color: '#cbd5e1', marginTop: 4 }}>{telemetry.roundEndReason}</div>
          <div style={{ fontSize: 14, fontWeight: 800, color: '#fde047', marginTop: 6 }}>
            +${telemetry.roundRewardCreds.toLocaleString()} cho round tiếp theo
          </div>
          <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 6, fontWeight: 600 }}>
            Round mới sau {telemetry.roundEndTimeLeftSec}s • Vẫn có thể chạy, bắn &amp; nhặt súng [E]
          </div>
        </div>
      )}

      {/* BẢNG XẾP HẠNG TOP 3 CHẾ ĐỘ TĂNG TIẾN & ĐẤU AWP (1 VS 4) */}
      {isFfaMode && telemetry.matchPhase === 'MATCH_END' && (
        <div className="shop-backdrop" onPointerDown={(e) => e.stopPropagation()}>
          <div className="shop-modal" style={{ maxWidth: 560, textAlign: 'center' }}>
            <div
              style={{
                fontSize: 12,
                fontWeight: 800,
                color: mode === 'awp' ? '#c084fc' : '#fbbf24',
                letterSpacing: '0.08em'
              }}
            >
              {mode === 'awp' ? 'KẾT THÚC ĐẤU SÚNG NHẮM AWP' : 'KẾT THÚC CHẾ ĐỘ TĂNG TIẾN'} •{' '}
              {(telemetry.mapName || targetMapId).toUpperCase()}
            </div>
            <div
              style={{
                fontSize: 28,
                fontWeight: 900,
                marginTop: 8,
                color: telemetry.gunGameWinnerName === 'Bạn' ? '#4ade80' : '#fde047'
              }}
            >
              🏆 {telemetry.gunGameWinnerName} CHIẾN THẮNG!
            </div>
            <div style={{ fontSize: 13, color: '#cbd5e1', marginTop: 6 }}>
              {telemetry.gunGameEndReason}
            </div>

            <div className="gg-podium-grid">
              {telemetry.gunGameTop3.map((entry, idx) => (
                <div
                  key={entry.id}
                  className={`gg-podium-card rank-${idx + 1} ${entry.isPlayer ? 'is-player' : ''}`}
                >
                  <div className="gg-podium-medal">{['🥇', '🥈', '🥉'][idx]}</div>
                  <div className="gg-podium-rank">TOP {idx + 1}</div>
                  <div className="gg-podium-name">
                    {entry.name}
                    {entry.isPlayer ? ' (Bạn)' : ''}
                  </div>
                  <div className="gg-podium-level">
                    {mode === 'awp' ? `🎯 ${entry.points} MẠNG` : `★ ${entry.points} ĐIỂM`}
                  </div>
                  <div className="gg-podium-weapon">
                    {mode === 'awp'
                      ? 'AWP • 1 vs 4'
                      : `Cấp cuối ${entry.level}/${entry.maxLevel} • ${entry.killsAtLevel}/${entry.killsRequired} mạng`}
                  </div>
                </div>
              ))}
            </div>

            {(() => {
              const myRankIdx = telemetry.gunGameRankings.findIndex((r) => r.isPlayer);
              if (myRankIdx >= 3) {
                const me = telemetry.gunGameRankings[myRankIdx];
                return (
                  <div style={{ fontSize: 13, color: '#94a3b8', marginTop: 12 }}>
                    Hạng của bạn:{' '}
                    <b style={{ color: '#f8fafc' }}>
                      #{myRankIdx + 1}/{telemetry.gunGameRankings.length}
                    </b>{' '}
                    •{' '}
                    {mode === 'awp' ? (
                      <b style={{ color: '#c084fc' }}>{me.points} mạng hạ gục</b>
                    ) : (
                      <>
                        <b style={{ color: '#fbbf24' }}>★ {me.points} điểm</b> ({me.killsAtLevel}/
                        {me.killsRequired} mạng ở Cấp {me.level}/{me.maxLevel})
                      </>
                    )}
                  </div>
                );
              }
              return null;
            })()}

            <div style={{ display: 'flex', justifyContent: 'center', gap: 12, marginTop: 22 }}>
              <button
                type="button"
                className="btn-pill btn-primary"
                onClick={() => engineRef.current?.restartMatch()}
              >
                {mode === 'awp' ? 'Chơi Lại (1p30 / 30 mạng)' : 'Chơi Lại (9 Cấp)'}
              </button>
              <button
                type="button"
                className="btn-pill btn-secondary"
                onClick={() => navigate('/')}
              >
                Về Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BẢNG TỔNG KẾT SAU 5 ROUND (Sinh Tử 10v10) */}
      {isTeamMode && telemetry.matchPhase === 'MATCH_END' && (
        <div className="shop-backdrop" onPointerDown={(e) => e.stopPropagation()}>
          <div className="shop-modal" style={{ maxWidth: 460, textAlign: 'center' }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: '#38bdf8', letterSpacing: '0.08em' }}>
              SINH TỬ • CHẠM MỐC {telemetry.maxRounds} THẮNG • {(telemetry.mapName || targetMapId).toUpperCase()}
            </div>
            <div
              style={{
                fontSize: 28,
                fontWeight: 900,
                marginTop: 8,
                color:
                  telemetry.allyScore > telemetry.enemyScore
                    ? '#4ade80'
                    : telemetry.enemyScore > telemetry.allyScore
                    ? '#f87171'
                    : '#f8fafc'
              }}
            >
              {telemetry.allyScore > telemetry.enemyScore
                ? 'PHE TA CHIẾN THẮNG!'
                : telemetry.enemyScore > telemetry.allyScore
                ? 'PHE ĐỊCH CHIẾN THẮNG'
                : 'TRẬN ĐẤU HÒA!'}
            </div>
            <div style={{ fontSize: 20, fontWeight: 800, marginTop: 8 }}>
              Tỉ số: {telemetry.allyScore} - {telemetry.enemyScore}
            </div>
            <div style={{ fontSize: 13, color: '#94a3b8', marginTop: 8 }}>
              K / D / A:{' '}
              <b style={{ color: '#f8fafc' }}>
                {telemetry.killsCount} / {telemetry.deathsCount} / {telemetry.assistsCount}
              </b>{' '}
              • Điểm: <b style={{ color: '#fde047' }}>{telemetry.playerScore}</b>
            </div>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 12, marginTop: 22 }}>
              <button
                type="button"
                className="btn-pill btn-primary"
                onClick={() => engineRef.current?.restartMatch()}
              >
                Chơi Lại (Đến {telemetry.maxRounds} Thắng)
              </button>
              <button
                type="button"
                className="btn-pill btn-secondary"
                onClick={() => navigate('/')}
              >
                Về Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Menu ESC & Cài đặt điều khiển */}
      {isPauseOpen && (
        <div
          className="shop-backdrop"
          onPointerDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
        >
          <div
            className="shop-modal"
            style={{
              maxWidth: 460,
              padding: '24px 24px',
              display: 'flex',
              flexDirection: 'column',
              gap: 16
            }}
          >
            <div style={{ textAlign: 'center' }}>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  color: '#38bdf8',
                  letterSpacing: '0.09em'
                }}
              >
                CÀI ĐẶT &amp; TẠM DỪNG
              </div>
              <div style={{ fontSize: 20, fontWeight: 900, marginTop: 4 }}>Chế Độ Điều Khiển</div>
            </div>

            <div className="settings-mode-grid">
              <button
                type="button"
                className={`settings-mode-card ${!isTouchMode ? 'active' : ''}`}
                onClick={() => handleSelectControlMode('keyboard_mouse')}
              >
                <div className="settings-mode-icon">⌨️</div>
                <div className="settings-mode-title">Phím + Chuột</div>
                <div className="settings-mode-sub">
                  WASD di chuyển • Chuột phải khóa tâm/nhắm • Trái bắn
                </div>
              </button>

              <button
                type="button"
                className={`settings-mode-card ${isTouchMode ? 'active' : ''}`}
                onClick={() => handleSelectControlMode('touch_joystick')}
              >
                <div className="settings-mode-icon">🕹️</div>
                <div className="settings-mode-title">Cảm ứng Joystick</div>
                <div className="settings-mode-sub">
                  Joystick ảo &amp; nút bắn/nhắm trên màn hình (Desktop &amp; Tablet)
                </div>
              </button>
            </div>

            <div className="settings-slider-box">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: 13
                }}
              >
                <span style={{ color: '#cbd5e1', fontWeight: 700 }}>Độ nhạy xoay góc nhìn</span>
                <span style={{ color: '#7dd3fc', fontWeight: 800 }}>
                  {controlSettings.cameraSensitivity.toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min={0.4}
                max={2.2}
                step={0.05}
                value={controlSettings.cameraSensitivity}
                onChange={(e) => handleSensitivityChange(Number(e.target.value))}
                className="control-sens-slider"
                style={{ width: '100%', marginTop: 8 }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <button
                type="button"
                className={`tactical-btn ${controlSettings.botDifficulty === 'medium' ? 'active' : ''}`}
                style={{ padding: '10px 12px', borderRadius: 12 }}
                onClick={() => handleSelectBotDifficulty('medium')}
              >
                ⚔️ Bot: Trung bình
              </button>
              <button
                type="button"
                className={`tactical-btn ${controlSettings.botDifficulty === 'hard' ? 'active' : ''}`}
                style={{ padding: '10px 12px', borderRadius: 12 }}
                onClick={() => handleSelectBotDifficulty('hard')}
              >
                🔥 Bot: Khó
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
              <button
                type="button"
                className={`tactical-btn ${controlSettings.graphicsQuality === 'low' ? 'active' : ''}`}
                style={{ padding: '9px 8px', borderRadius: 12, fontSize: 12 }}
                onClick={() => handleSelectGraphicsQuality('low')}
              >
                ⚡ Đồ họa: Thấp
              </button>
              <button
                type="button"
                className={`tactical-btn ${controlSettings.graphicsQuality === 'medium' ? 'active' : ''}`}
                style={{ padding: '9px 8px', borderRadius: 12, fontSize: 12 }}
                onClick={() => handleSelectGraphicsQuality('medium')}
              >
                ⚖️ Trung bình
              </button>
              <button
                type="button"
                className={`tactical-btn ${controlSettings.graphicsQuality === 'high' ? 'active' : ''}`}
                style={{ padding: '9px 8px', borderRadius: 12, fontSize: 12 }}
                onClick={() => handleSelectGraphicsQuality('high')}
              >
                ✨ Cao
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <button
                type="button"
                className="tactical-btn"
                style={{ padding: '10px 12px', borderRadius: 12 }}
                onClick={() => engineRef.current?.toggleViewMode()}
              >
                Góc nhìn: {telemetry.viewMode === 'fps' ? 'FPS' : 'TPS'}
              </button>
              <button
                type="button"
                className={`tactical-btn ${telemetry.isMuted ? 'active' : ''}`}
                style={{ padding: '10px 12px', borderRadius: 12 }}
                onClick={() => engineRef.current?.toggleMute()}
              >
                {telemetry.isMuted ? '🔇 Đã tắt tiếng' : '🔊 Đang bật tiếng'}
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 4 }}>
              <button
                type="button"
                className="btn-pill btn-primary"
                style={{ justifyContent: 'center' }}
                onClick={resumeFromPause}
              >
                Tiếp tục chơi
              </button>
              <button
                type="button"
                className="btn-pill btn-secondary"
                style={{ justifyContent: 'center' }}
                onClick={() => navigate('/')}
              >
                Thoát về Menu chính
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bảng điểm 2 đội K/D/A hoặc Bảng xếp hạng Tăng Cấp khi giữ TAB */}
      {showScoreboard && (
        <ScoreboardOverlay
          mode={mode}
          mapName={telemetry.mapName || loadedMap?.name || targetMapId}
          roundNumber={telemetry.roundNumber}
          maxRounds={telemetry.maxRounds}
          roundTimeLeftSec={telemetry.roundTimeLeftSec}
          allyScore={telemetry.allyScore}
          enemyScore={telemetry.enemyScore}
          allyAliveCount={telemetry.allyAliveCount}
          enemyAliveCount={telemetry.enemyAliveCount}
          entries={telemetry.scoreboard}
          gunGameRankings={telemetry.gunGameRankings}
          isPinnedByClick={isScoreboardPinned && !isTabScoreboardHeld}
          onClose={() => setIsScoreboardPinned(false)}
        />
      )}

      {/* Menu Shop (B) — Chỉ dùng trong chế độ Tập luyện & Sinh Tử */}
      {isShopOpen && (mode === 'practice' || mode === 'match') && (
        <ShopModal
          mode={mode}
          creds={telemetry.creds}
          buyTimeLeftSec={telemetry.buyTimeLeftSec}
          playerHp={telemetry.playerHp}
          playerArmor={telemetry.playerArmor}
          armorTier={telemetry.armorTier}
          primaryWeapon={telemetry.primaryWeapon}
          sidearmWeapon={telemetry.sidearmWeapon}
          paidThisRoundPrimary={telemetry.paidThisRoundPrimary}
          paidThisRoundSidearm={telemetry.paidThisRoundSidearm}
          paidThisRoundArmor={telemetry.paidThisRoundArmor}
          onBuyWeapon={(id) => engineRef.current?.buyWeapon(id)}
          onBuyArmor={(tier) => engineRef.current?.buyArmor(tier)}
          onRefundSlot={(slot) => engineRef.current?.refundWeaponSlot(slot)}
          onRefundArmor={() => engineRef.current?.refundArmor()}
          onRefillCreds={() => engineRef.current?.refillCreds()}
          onClose={closeShop}
        />
      )}
    </div>
  );
};
