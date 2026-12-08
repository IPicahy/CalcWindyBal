import React, { Suspense, lazy, useState, useEffect, useRef, useCallback } from 'react';
import {
  GameId,
  GroupMissionOrder,
  Language,
  MortarProfile,
  TacticalGroupId,
  TargetLog,
  TotSyncState,
  UnitType,
  WeaponProfile,
  WindParams,
} from './types/ballistics';
import {
  loadSavedMortarProfiles,
  loadSavedProfiles,
  saveMortarProfiles,
  saveProfiles,
} from './engine/profiles';
import {
  GAME_CONFIGS,
  doesMortarMatchGame,
  doesWeaponMatchGame,
  isGameId,
  isTacticalGroupId,
} from './engine/games';
import {
  ARMA_MAP_PRESETS,
  MapSessionState,
  MeasureMode,
  SniperPresetSnapshot,
  createInitialMapSession,
} from './engine/mapPresets';
import { Header } from './components/Header';
import { Navigation } from './components/Navigation';
import { NotFoundPage } from './components/NotFoundPage';
import {
  PageKey,
  getPagePath,
  getPageTitle,
  isPageKey,
  normalizePathname,
  resolveRoute,
} from './routes';
import { LandingPage } from './components/LandingPage';
import type { SharePayload } from './components/ShareToCommunityModal';
import type { GuideSectionId } from './components/GuideModal';
import { User } from './types/community';
import {
  fetchCurrentUser,
  clearAuthSession,
  fetchRifleProfiles,
  saveRifleProfile,
  fetchMortarProfiles,
  saveMortarProfile,
  fetchTargets,
  syncTargetToDb,
  deleteTargetFromDb,
  TacticalRoomSocket,
  TacticalRoomRole,
  TacticalRoomState,
  generateTacticalRoomCode,
} from './services/api';

const SniperTab = lazy(() => import('./components/tabs/SniperTab').then((m) => ({ default: m.SniperTab })));
const MortarTab = lazy(() => import('./components/tabs/MortarTab').then((m) => ({ default: m.MortarTab })));
const MapMeasureTab = lazy(() => import('./components/tabs/MapMeasureTab').then((m) => ({ default: m.MapMeasureTab })));
const EditorTab = lazy(() => import('./components/tabs/EditorTab').then((m) => ({ default: m.EditorTab })));
const NetworkTab = lazy(() => import('./components/tabs/NetworkTab').then((m) => ({ default: m.NetworkTab })));
const CommunityTab = lazy(() => import('./components/tabs/CommunityTab').then((m) => ({ default: m.CommunityTab })));
const ShareToCommunityModal = lazy(() => import('./components/ShareToCommunityModal').then((m) => ({ default: m.ShareToCommunityModal })));
const ShooterHUDModal = lazy(() => import('./components/tabs/ShooterHUDModal').then((m) => ({ default: m.ShooterHUDModal })));
const AuthModal = lazy(() => import('./components/AuthModal').then((m) => ({ default: m.AuthModal })));
const GuideModal = lazy(() => import('./components/GuideModal').then((m) => ({ default: m.GuideModal })));

function renderSafePiPContent(doc: Document, target: TargetLog | null): void {
  const body = doc.body;
  if (!body) return;
  body.className = 'bg-[#0f1118] text-slate-100 p-4 font-mono select-none m-0 overflow-hidden';
  body.replaceChildren();

  const root = doc.createElement('div');
  root.style.cssText =
    'font-family: system-ui, sans-serif; display: flex; flex-direction: column; justify-content: space-between; height: 100%;';

  const header = doc.createElement('div');
  header.style.cssText =
    'display: flex; justify-content: space-between; border-bottom: 1px solid #2e3344; padding-bottom: 4px; font-size: 11px;';
  const titleSpan = doc.createElement('span');
  titleSpan.style.cssText = 'font-weight: bold; color: #38bdf8;';
  titleSpan.textContent = 'WINDY CALC HUD';
  const metaSpan = doc.createElement('span');
  metaSpan.style.color = '#94a3b8';
  metaSpan.textContent = target ? `${target.distance}м | ${target.azimuth}°` : 'NO TARGET';
  header.append(titleSpan, metaSpan);

  const center = doc.createElement('div');
  center.style.cssText = 'margin: 10px 0; text-align: center;';
  const yDiv = doc.createElement('div');
  yDiv.style.cssText = 'font-size: 26px; font-weight: 900; color: #38bdf8; margin-bottom: 4px;';
  yDiv.textContent = target ? target.hud_y : '↕ 0.0';
  const xDiv = doc.createElement('div');
  xDiv.style.cssText = 'font-size: 26px; font-weight: 900; color: #f59e0b;';
  xDiv.textContent = target ? target.hud_x : '↔ 0.0';
  center.append(yDiv, xDiv);

  const footer = doc.createElement('div');
  footer.style.cssText = 'display: flex; justify-content: space-between; font-size: 11px; color: #10b981;';
  const tofSpan = doc.createElement('span');
  tofSpan.textContent = `t=${target ? target.time_of_flight.toFixed(2) + 's' : '0.0s'}`;
  const nameSpan = doc.createElement('span');
  nameSpan.textContent = target ? target.name : '';
  footer.append(tofSpan, nameSpan);

  root.append(header, center, footer);
  body.appendChild(root);
}

/** Syncs canonical link and Open Graph / Twitter tags with the active SPA route. */
function syncDocumentSeoMeta(title: string, activePage: PageKey, isNotFound: boolean): void {
  const origin = window.location.origin;
  const canonicalPath = isNotFound
    ? window.location.pathname
    : window.location.pathname === '/'
    ? '/'
    : getPagePath(activePage);
  const canonicalUrl = `${origin}${canonicalPath}`;
  const isLocal =
    window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  const ogImageUrl =
    window.location.protocol === 'https:' || isLocal
      ? `${origin}/og-image.png`
      : `https://wsrv.nl/?url=${window.location.host}/og-image.png`;

  const canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (canonicalLink) {
    canonicalLink.href = canonicalUrl;
  }

  const updateMeta = (selector: string, content: string) => {
    const el = document.querySelector<HTMLMetaElement>(selector);
    if (el) {
      el.content = content;
    }
  };

  updateMeta('meta[property="og:url"]', canonicalUrl);
  updateMeta('meta[property="og:title"]', title);
  updateMeta('meta[name="twitter:title"]', title);
  updateMeta('meta[property="og:image"]', ogImageUrl);
  updateMeta('meta[property="og:image:secure_url"]', ogImageUrl);
  updateMeta('meta[name="twitter:image"]', ogImageUrl);
}

export const App: React.FC = () => {
  // Active Selected Game (header switcher)
  const [activeGame, setActiveGame] = useState<GameId>(() => {
    try {
      const saved = localStorage.getItem('windy_calc_active_game');
      if (isGameId(saved)) return saved;
    } catch {
      // Ignore storage errors
    }
    return 'arma_reforger';
  });

  // Tactical group in multiplayer session ('command' | 'mortar-1..4' | 'sniper-1..4')
  const [myGroupId, setMyGroupId] = useState<TacticalGroupId>(() => {
    const params = new URLSearchParams(window.location.search);
    const urlGroup = params.get('group');
    if (isTacticalGroupId(urlGroup)) return urlGroup;
    try {
      const saved = localStorage.getItem('windy_calc_group_id');
      if (isTacticalGroupId(saved)) return saved;
    } catch {
      // Ignore storage errors
    }
    return 'command';
  });

  const handleChangeMyGroupId = useCallback((gid: TacticalGroupId) => {
    setMyGroupId(gid);
    try {
      localStorage.setItem('windy_calc_group_id', gid);
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Profiles
  const [profiles, setProfiles] = useState<Record<string, WeaponProfile>>(() => loadSavedProfiles());
  const [mortarProfiles, setMortarProfiles] = useState<Record<string, MortarProfile>>(() => loadSavedMortarProfiles());
  const [activeProfileKey, setActiveProfileKey] = useState<string>(() => Object.keys(profiles)[0] || '');
  const [activeMortarKey, setActiveMortarKey] = useState<string>(() => Object.keys(mortarProfiles)[0] || '');
  const [sniperPresetsFromMap, setSniperPresetsFromMap] = useState<SniperPresetSnapshot[]>([]);

  // User Accounts & Community Hub
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [customMapData, setCustomMapData] = useState<{ src: string; scalePxPerKm: number; name: string } | null>(null);
  const [sharePayload, setSharePayload] = useState<SharePayload | null>(null);
  const [shareToast, setShareToast] = useState<string | null>(null);

  // Interactive User Guides Modal
  const [isGuideOpen, setIsGuideOpen] = useState<boolean>(false);
  const [guideInitialSection, setGuideInitialSection] = useState<GuideSectionId>('quickstart');
  const [hasSeenGuide, setHasSeenGuide] = useState<boolean>(() => {
    try {
      return localStorage.getItem('windy_calc_guide_seen') === 'true';
    } catch {
      return false;
    }
  });

  const handleOpenGuide = (section?: GuideSectionId) => {
    const targetSection: GuideSectionId =
      section ?? (activePage === 'landing' || isNotFound ? 'quickstart' : activePage);
    setGuideInitialSection(targetSection);
    setIsGuideOpen(true);
    if (!hasSeenGuide) {
      setHasSeenGuide(true);
      try {
        localStorage.setItem('windy_calc_guide_seen', 'true');
      } catch {
        // Ignore storage errors in restricted environments
      }
    }
  };

  // Page Routing State (Dedicated URLs for every page)
  const [initialRoute] = useState(() =>
    resolveRoute(window.location.pathname, window.location.search, window.location.hash, true)
  );
  const [activePage, setActivePage] = useState<PageKey>(() => initialRoute.page);
  const [isNotFound, setIsNotFound] = useState<boolean>(() => initialRoute.notFound);
  const [notFoundPath, setNotFoundPath] = useState<string>(() => initialRoute.canonicalPath);

  // Global settings
  const [lang, setLang] = useState<Language>('ru');
  const [unitType, setUnitType] = useState<UnitType>('MRAD');

  // Primary firing parameters
  const [distance, setDistance] = useState<number>(1000);
  const [azimuth, setAzimuth] = useState<number>(180);
  const [azimuthOffset, setAzimuthOffset] = useState<number>(8);
  const [cant, setCant] = useState<number>(0);
  const [deltaH, setDeltaH] = useState<number>(0);
  const [selectedTargetId, setSelectedTargetId] = useState<string>('');
  const [mapSession, setMapSession] = useState<MapSessionState>(() =>
    createInitialMapSession(activeGame)
  );

  // Wind
  const [windParams, setWindParams] = useState<WindParams>({
    tab: 'meteo',
    wind_speed: 4.0,
    wind_dir: 105,
    cw_speed: 3.0,
    cw_dir: 'LEFT',
    kac_cross: 2.0,
    kac_cross_dir: 'LEFT',
    kac_head: 1.0,
    kac_head_dir: 'HEAD',
  });

  // Target history / logs
  const [targets, setTargets] = useState<TargetLog[]>([]);
  const [activeShooterHUD, setActiveShooterHUD] = useState<boolean>(
    () => new URLSearchParams(window.location.search).get('role') === 'shooter'
  );
  const [remoteMessage, setRemoteMessage] = useState<string | null>(null);

  // =========================================================================
  // Persistent Tactical Network Room State (Generates unique code every visit)
  // =========================================================================
  const [clientId] = useState<string>(
    () => `cid_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  );
  const [roomCode, setRoomCode] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    const urlRoom = params.get('room');
    if (urlRoom && urlRoom.trim().length >= 3) {
      return urlRoom.trim().toUpperCase();
    }
    return generateTacticalRoomCode();
  });
  const [roomRole, setRoomRole] = useState<TacticalRoomRole>(() => {
    const params = new URLSearchParams(window.location.search);
    const urlRole = params.get('role');
    if (urlRole === 'shooter' || urlRole === 'spotter' || urlRole === 'mortar' || urlRole === 'commander') {
      return urlRole;
    }
    return 'spotter';
  });
  const [guestCallsign, setGuestCallsign] = useState<string>(
    () => `Боец-${Math.floor(100 + Math.random() * 900)}`
  );
  const [isRoomConnected, setIsRoomConnected] = useState<boolean>(false);
  const [autoBroadcastTargets, setAutoBroadcastTargets] = useState<boolean>(true);
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(0);
  const [localGroupOrders, setLocalGroupOrders] = useState<Record<string, GroupMissionOrder>>({});
  const [localTotSync, setLocalTotSync] = useState<TotSyncState | null>(null);
  const [roomState, setRoomState] = useState<TacticalRoomState>({
    code: roomCode,
    members: [],
    targets: [],
    messages: [],
    sharedEnv: {},
    groupMissions: {},
    totSync: null,
  });

  const roomSocketRef = useRef<TacticalRoomSocket | null>(null);

  const effectiveCallsign = currentUser?.username || guestCallsign;
  const effectiveClanTag = currentUser?.clan_tag || '';

  // Picture-in-Picture
  const [isPiPActive, setIsPiPActive] = useState<boolean>(false);
  const pipWindowRef = useRef<Window | null>(null);

  // Fetch current user, latest profiles, and targets from SQLite database on mount
  useEffect(() => {
    fetchCurrentUser().then((u) => {
      setCurrentUser(u);
      if (u?.username) {
        setGuestCallsign(u.username);
      }
    });

    fetchRifleProfiles().then((p) => {
      if (p && Object.keys(p).length > 0) {
        setProfiles(p);
        setActiveProfileKey((curr) => (curr && p[curr] ? curr : Object.keys(p)[0]));
      }
    });

    fetchMortarProfiles().then((m) => {
      if (m && Object.keys(m).length > 0) {
        setMortarProfiles(m);
        setActiveMortarKey((curr) => (curr && m[curr] ? curr : Object.keys(m)[0]));
      }
    });

    fetchTargets(roomCode).then((t) => {
      if (Array.isArray(t) && t.length > 0) {
        setTargets(t);
      }
    });
  }, []);

  const navigateTo = useCallback(
    (target: PageKey, options?: { replace?: boolean; preserveSearch?: boolean }) => {
      const targetPath = getPagePath(target);
      const currentNorm = normalizePathname(window.location.pathname);
      const nextUrl = options?.preserveSearch ? `${targetPath}${window.location.search}` : targetPath;

      if (options?.replace) {
        window.history.replaceState({ page: target }, '', nextUrl);
      } else if (currentNorm !== targetPath || isNotFound) {
        window.history.pushState({ page: target }, '', nextUrl);
      }

      setIsNotFound(false);
      setActivePage(target);
      window.scrollTo(0, 0);
    },
    [isNotFound]
  );

  // Normalize initial route URL (e.g. legacy hashes, skip-landing redirect, room invites)
  useEffect(() => {
    const currentNorm = normalizePathname(window.location.pathname);

    if (!initialRoute.notFound) {
      const legacyHash = ['#app', '#calculator', '#about', '#landing'].includes(
        window.location.hash.toLowerCase()
      );
      if (initialRoute.canonicalPath !== currentNorm || legacyHash) {
        const nextHash = legacyHash ? '' : window.location.hash;
        window.history.replaceState(
          { page: initialRoute.page },
          '',
          `${initialRoute.canonicalPath}${window.location.search}${nextHash}`
        );
      }
    }
  }, [initialRoute]);

  // Browser Back / Forward navigation (popstate)
  useEffect(() => {
    const handlePopState = () => {
      const resolved = resolveRoute(
        window.location.pathname,
        window.location.search,
        window.location.hash,
        false
      );
      if (resolved.notFound) {
        setIsNotFound(true);
        setNotFoundPath(resolved.canonicalPath);
      } else {
        setIsNotFound(false);
        setActivePage(resolved.page);
      }

      const params = new URLSearchParams(window.location.search);
      const urlRoom = params.get('room');
      if (urlRoom && urlRoom.trim().length >= 3) {
        setRoomCode(urlRoom.trim().toUpperCase());
      }
      const urlRole = params.get('role');
      if (urlRole === 'shooter' || urlRole === 'spotter' || urlRole === 'mortar' || urlRole === 'commander') {
        setRoomRole(urlRole);
      }
      const urlGroup = params.get('group');
      if (isTacticalGroupId(urlGroup)) {
        handleChangeMyGroupId(urlGroup);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [handleChangeMyGroupId]);

  const handleChangeGame = useCallback(
    (game: GameId) => {
      setActiveGame(game);
      try {
        localStorage.setItem('windy_calc_active_game', game);
      } catch {
        // Ignore storage errors
      }
      const cfg = GAME_CONFIGS[game];
      if (!cfg.supportsMortar && activePage === 'mortar') {
        navigateTo(cfg.supportsSniper ? 'sniper' : 'map');
      } else if (
        !cfg.supportsSniper &&
        (activePage === 'sniper' || activePage === 'editor')
      ) {
        navigateTo(cfg.supportsMortar ? 'mortar' : 'map');
      }
      if (!cfg.supportsMortar) {
        if (roomRole === 'mortar') {
          setRoomRole(cfg.supportsSniper ? 'shooter' : 'commander');
        }
        if (myGroupId.startsWith('mortar-')) {
          handleChangeMyGroupId(cfg.supportsSniper ? 'sniper-1' : 'command');
        }
      }
      if (!cfg.supportsSniper && myGroupId.startsWith('sniper-')) {
        handleChangeMyGroupId(cfg.supportsMortar ? 'mortar-1' : 'command');
      }
      setActiveProfileKey((curr) => {
        const currProfile = profiles[curr];
        if (currProfile && doesWeaponMatchGame(currProfile, game)) return curr;
        const match = Object.keys(profiles).find((k) => doesWeaponMatchGame(profiles[k], game));
        return match || curr;
      });
      setActiveMortarKey((curr) => {
        const currMortar = mortarProfiles[curr];
        if (currMortar && doesMortarMatchGame(currMortar, game)) return curr;
        const match = Object.keys(mortarProfiles).find((k) => doesMortarMatchGame(mortarProfiles[k], game));
        return match || curr;
      });
      setCustomMapData(null);
      setMapSession(createInitialMapSession(game));
    },
    [activePage, myGroupId, handleChangeMyGroupId, mortarProfiles, navigateTo, profiles, roomRole]
  );

  const syncMapVectorTo = useCallback(
    (distM: number, azDeg: number) => {
      setMapSession((prev) => {
        const baseA = prev.pointA || prev.shooterPos;
        if (!baseA || !prev.scalePxPerKm || prev.scalePxPerKm <= 0 || distM <= 0) {
          return prev;
        }
        const rad = ((azDeg + azimuthOffset) * Math.PI) / 180;
        const distPx = (distM / 1000) * prev.scalePxPerKm;
        const nextB = {
          x: baseA.x + distPx * Math.sin(rad),
          y: baseA.y - distPx * Math.cos(rad),
        };
        return {
          ...prev,
          pointA: baseA,
          pointB: nextB,
        };
      });
    },
    [azimuthOffset]
  );

  const handleDistanceFromSniper = useCallback(
    (nextDist: number) => {
      setDistance(nextDist);
      syncMapVectorTo(nextDist, azimuth);
    },
    [azimuth, syncMapVectorTo]
  );

  const handleAzimuthFromSniper = useCallback(
    (nextAz: number) => {
      setAzimuth(nextAz);
      syncMapVectorTo(distance, nextAz);
    },
    [distance, syncMapVectorTo]
  );

  const handleOpenMapTool = useCallback(
    (toolMode: MeasureMode) => {
      setMapSession((prev) => ({
        ...prev,
        mode: toolMode,
        touchTool:
          toolMode === 'distance' && GAME_CONFIGS[activeGame].supportsSniper && prev.shooterPos
            ? 'tap_target'
            : 'draw_line',
        ...(toolMode === 'scale' ? { pointA: null, pointB: null } : {}),
      }));
    },
    [activeGame]
  );

  // Sync browser document.title, canonical/OG meta, and send SPA page hits to Yandex.Metrika
  const lastMetrikaUrlRef = useRef<string>(window.location.href);
  useEffect(() => {
    const title = getPageTitle(activePage, lang, isNotFound);
    document.title = title;
    syncDocumentSeoMeta(title, activePage, isNotFound);

    const currentUrl = window.location.href;
    if (currentUrl !== lastMetrikaUrlRef.current) {
      const prevUrl = lastMetrikaUrlRef.current;
      lastMetrikaUrlRef.current = currentUrl;
      const ymFn = (window as unknown as { ym?: (...args: unknown[]) => void }).ym;
      if (typeof ymFn === 'function') {
        ymFn(114533282, 'hit', currentUrl, { title, referer: prevUrl });
      }
    }
  }, [activePage, lang, isNotFound, notFoundPath]);

  // Receive remote target callback
  const handleReceiveRemoteTarget = useCallback((remoteTgt: TargetLog) => {
    setTargets((prev) => {
      const exists = prev.some((t) => t.id === remoteTgt.id);
      if (exists) {
        return prev.map((t) => (t.id === remoteTgt.id ? remoteTgt : t));
      }
      return [remoteTgt, ...prev];
    });
    setDistance(remoteTgt.distance);
    setAzimuth(remoteTgt.azimuth);
  }, []);

  // Persistent Room Socket Connection across all tabs
  useEffect(() => {
    const socket = new TacticalRoomSocket(
      roomCode,
      roomRole,
      {
        clientId,
        callsign: effectiveCallsign,
        clanTag: effectiveClanTag,
        groupId: myGroupId,
        activeGame,
      },
      {
        onTarget: (target) => {
          handleReceiveRemoteTarget(target);
        },
        onMessage: (msg) => {
          setRemoteMessage(`${msg.sender}: ${msg.text}`);
        },
        onEnv: (env) => {
          if (env.windSpeed !== undefined || env.windDir !== undefined) {
            setWindParams((prev) => ({
              ...prev,
              wind_speed: env.windSpeed ?? prev.wind_speed,
              wind_dir: env.windDir ?? prev.wind_dir,
            }));
          }
        },
        onGroupDispatch: (orders, totSync) => {
          setLocalGroupOrders((prev) => {
            const next = { ...prev };
            for (const o of orders) next[o.groupId] = o;
            return next;
          });
          if (totSync !== undefined) {
            setLocalTotSync(totSync);
          }
          const mine = orders.find((o) => o.groupId === myGroupId);
          if (mine && myGroupId !== 'command') {
            setDistance(mine.distance);
            setAzimuth(mine.azimuth);
            setRemoteMessage(mine.summaryText);
          }
        },
        onTotSync: (tot) => {
          setLocalTotSync(tot);
        },
        onStateChange: (state) => {
          setRoomState(state);
          if (state.serverNow) {
            setClockOffsetMs(state.serverNow - Date.now());
          }
        },
        onConnectionChange: (connected) => {
          setIsRoomConnected(connected);
        },
      }
    );

    roomSocketRef.current = socket;

    return () => {
      socket.destroy();
    };
  }, [roomCode, roomRole, clientId, effectiveCallsign, effectiveClanTag, myGroupId, activeGame, handleReceiveRemoteTarget]);

  const handleDispatchGroupMissions = useCallback(
    (
      orders: GroupMissionOrder[],
      startTot?: { maxTofSec: number; weaponKind: 'mortar' | 'sniper'; groups: string[] },
      summaryMessage?: string
    ) => {
      setLocalGroupOrders((prev) => {
        const next = { ...prev };
        for (const o of orders) next[o.groupId] = o;
        return next;
      });
      if (startTot) {
        setLocalTotSync({
          id: `local_tot_${Date.now()}`,
          active: true,
          issuedAtServerMs: Date.now() + clockOffsetMs,
          maxTofSec: startTot.maxTofSec,
          weaponKind: startTot.weaponKind,
          groups: startTot.groups,
          commanderName: effectiveCallsign,
        });
      }
      if (summaryMessage) {
        setRemoteMessage(summaryMessage);
      }
      roomSocketRef.current?.dispatchGroupMissions(orders, startTot, summaryMessage);
    },
    [clockOffsetMs, effectiveCallsign]
  );

  const handleResetTotSync = useCallback(() => {
    setLocalTotSync(null);
    roomSocketRef.current?.sendTotSync({
      active: false,
      maxTofSec: 0,
      weaponKind: 'mortar',
      groups: [],
    });
  }, []);

  const effectiveGroupMissions = roomState.groupMissions && Object.keys(roomState.groupMissions).length > 0
    ? roomState.groupMissions
    : localGroupOrders;
  const incomingPersonalOrder = effectiveGroupMissions[myGroupId] || null;
  const effectiveTotSync = roomState.totSync !== undefined ? roomState.totSync : localTotSync;

  const handleSaveProfiles = (newProfiles: Record<string, WeaponProfile>, changedProfile?: WeaponProfile) => {
    setProfiles(newProfiles);
    saveProfiles(newProfiles);
    if (changedProfile) {
      saveRifleProfile(changedProfile, newProfiles);
    } else {
      for (const p of Object.values(newProfiles)) {
        saveRifleProfile(p, newProfiles);
      }
    }
  };

  const handleSaveMortars = (newMortars: Record<string, MortarProfile>) => {
    setMortarProfiles(newMortars);
    saveMortarProfiles(newMortars);
    for (const m of Object.values(newMortars)) {
      saveMortarProfile(m, newMortars);
    }
  };

  const handleAddTarget = (tgt: TargetLog) => {
    setTargets((prev) => [tgt, ...prev]);
    syncTargetToDb(tgt, roomCode);
    if (autoBroadcastTargets) {
      roomSocketRef.current?.sendTarget(tgt);
    }
  };

  const handleUpdateTarget = (tgt: TargetLog) => {
    setTargets((prev) => prev.map((t) => (t.id === tgt.id ? tgt : t)));
    syncTargetToDb(tgt, roomCode);
    if (autoBroadcastTargets) {
      roomSocketRef.current?.sendTarget(tgt);
    }
  };

  const handleDeleteTarget = (id: string) => {
    setTargets((prev) => prev.filter((t) => t.id !== id));
    deleteTargetFromDb(id);
  };

  const lastTarget = targets[0] || roomState.targets[0] || null;

  // Toggle Document PiP
  const handleTogglePiP = async () => {
    if (isPiPActive && pipWindowRef.current) {
      pipWindowRef.current.close();
      setIsPiPActive(false);
      return;
    }

    try {
      const docPiP = (window as unknown as { documentPictureInPicture?: { requestWindow: (options: { width: number; height: number }) => Promise<Window> } }).documentPictureInPicture;
      if (docPiP) {
        const pipWin = await docPiP.requestWindow({
          width: 360,
          height: 240,
        });
        pipWindowRef.current = pipWin;
        setIsPiPActive(true);

        pipWin.addEventListener('pagehide', () => {
          setIsPiPActive(false);
          pipWindowRef.current = null;
        });

        document.querySelectorAll('link[rel="stylesheet"], style').forEach((el) => {
          pipWin.document.head.appendChild(el.cloneNode(true));
        });

        renderSafePiPContent(pipWin.document, targets[0] || null);
      } else {
        alert(
          lang === 'ru'
            ? 'Ваш браузер не поддерживает Document Picture-in-Picture. Откройте в Chrome или Edge для плавающего окна поверх всех программ.'
            : 'Document Picture-in-Picture is not supported in this browser. Please use Chrome or Edge.'
        );
      }
    } catch (e) {
      console.error('Failed to open PiP window', e);
    }
  };

  useEffect(() => {
    if (pipWindowRef.current && isPiPActive && pipWindowRef.current.document) {
      renderSafePiPContent(pipWindowRef.current.document, targets[0] || null);
    }
  }, [targets, isPiPActive]);

  const switchToPage = useCallback(
    (k: string) => {
      if (isPageKey(k)) {
        navigateTo(k);
      }
    },
    [navigateTo]
  );

  const activeMapPreset = ARMA_MAP_PRESETS.find((p) => p.id === mapSession.presetId);
  const activeMapTitle =
    mapSession.presetId === 'custom'
      ? mapSession.customName || customMapData?.name || (lang === 'ru' ? 'Свой скриншот' : 'Custom Map')
      : activeMapPreset
      ? lang === 'ru'
        ? activeMapPreset.nameRu
        : activeMapPreset.nameEn
      : GAME_CONFIGS[activeGame].name;
  const mapSyncSummary = {
    mapName: activeMapTitle,
    mapPresetId: mapSession.presetId,
    scalePxPerKm: mapSession.scalePxPerKm,
    placedGroupsCount: Object.values(mapSession.sniperPositions).filter(Boolean).length,
    hasVector: Boolean(mapSession.pointA && mapSession.pointB),
  };

  return (
    <div className="min-h-screen bg-[#13151b] text-slate-100 flex flex-col">
      {shareToast && (
        <div className="fixed bottom-4 right-4 z-[60] bg-emerald-950/95 border border-emerald-500 text-emerald-200 px-4 py-2.5 text-xs font-mono shadow-2xl">
          {shareToast}
        </div>
      )}

      {/* ================================================================= */}
      {/* UNIFIED STICKY HEADER + PAGE NAVIGATION BAR                       */}
      {/* ================================================================= */}
      <div className="sticky top-0 z-40 bg-[#191b22] border-b border-[#2c303d] shadow-lg">
        <Header
          lang={lang}
          onToggleLang={() => setLang(lang === 'ru' ? 'en' : 'ru')}
          activeGame={activeGame}
          onChangeGame={handleChangeGame}
          myGroupId={myGroupId}
          onTogglePiP={handleTogglePiP}
          isPiPActive={isPiPActive}
          onOpenShooterHUD={() => setActiveShooterHUD(true)}
          currentUser={currentUser}
          onOpenAuth={() => setIsAuthModalOpen(true)}
          onLogout={() => {
            clearAuthSession();
            setCurrentUser(null);
          }}
          roomCode={roomCode}
          isRoomConnected={isRoomConnected}
          roomPeersCount={Math.max(1, roomState.members.length)}
          onNavigate={navigateTo}
          onOpenGuide={() => handleOpenGuide()}
          hasUnseenGuide={!hasSeenGuide}
        />

        <Navigation
          activePage={isNotFound ? null : activePage}
          onSelectPage={navigateTo}
          activeGame={activeGame}
          lang={lang}
          roomCode={roomCode}
          isRoomConnected={isRoomConnected}
          roomPeersCount={Math.max(1, roomState.members.length)}
        />
      </div>

      {/* Active Page View */}
      <main className="flex-1 max-w-7xl w-full mx-auto">
        <Suspense
          fallback={
            <div className="p-8 text-center font-mono text-xs text-slate-400">
              {lang === 'ru' ? 'Загрузка модуля...' : 'Loading module...'}
            </div>
          }
        >
        {isNotFound ? (
          <NotFoundPage
            lang={lang}
            pathname={notFoundPath}
            onNavigate={navigateTo}
          />
        ) : activePage === 'landing' ? (
          <LandingPage
            activeGame={activeGame}
            lang={lang}
            onNavigate={navigateTo}
            onTogglePiP={handleTogglePiP}
            isPiPActive={isPiPActive}
            onOpenGuide={handleOpenGuide}
          />
        ) : activePage === 'sniper' ? (
          <SniperTab
            activeGame={activeGame}
            onChangeGame={handleChangeGame}
            myGroupId={myGroupId}
            onChangeMyGroupId={handleChangeMyGroupId}
            sniperPresetsFromMap={sniperPresetsFromMap}
            onDispatchGroupMissions={handleDispatchGroupMissions}
            incomingPersonalOrder={incomingPersonalOrder}
            totSync={effectiveTotSync}
            clockOffsetMs={clockOffsetMs}
            onResetTotSync={handleResetTotSync}
            roomCode={roomCode}
            isRoomConnected={isRoomConnected}
            profiles={profiles}
            activeProfileKey={activeProfileKey}
            onSelectProfile={setActiveProfileKey}
            unitType={unitType}
            onChangeUnitType={setUnitType}
            distance={distance}
            onChangeDistance={handleDistanceFromSniper}
            azimuth={azimuth}
            onChangeAzimuth={handleAzimuthFromSniper}
            deltaH={deltaH}
            onChangeDeltaH={setDeltaH}
            selectedTargetId={selectedTargetId}
            onSelectTargetId={setSelectedTargetId}
            mapSyncSummary={mapSyncSummary}
            onOpenMapTool={handleOpenMapTool}
            mapState={mapSession}
            onChangeMapState={setMapSession}
            customMapData={customMapData}
            onChangeSniperPresets={setSniperPresetsFromMap}
            onShareToCommunity={setSharePayload}
            azimuthOffset={azimuthOffset}
            onChangeAzimuthOffset={setAzimuthOffset}
            cant={cant}
            onChangeCant={setCant}
            windParams={windParams}
            onChangeWindParams={setWindParams}
            targets={targets}
            onAddTarget={handleAddTarget}
            onUpdateTarget={handleUpdateTarget}
            onDeleteTarget={handleDeleteTarget}
            onSwitchTab={switchToPage}
            onSyncToShooter={(msg) => {
              setRemoteMessage(msg);
              roomSocketRef.current?.sendMessage(msg, true);
              roomSocketRef.current?.sendEnvSync({
                windSpeed: windParams.wind_speed,
                windDir: windParams.wind_dir,
              });
            }}
            onSendToShooter={(msg) => {
              setRemoteMessage(msg);
              roomSocketRef.current?.sendMessage(msg, true);
              roomSocketRef.current?.sendEnvSync({
                windSpeed: windParams.wind_speed,
                windDir: windParams.wind_dir,
              });
              navigateTo('network');
            }}
            lang={lang}
          />
        ) : activePage === 'mortar' ? (
          <MortarTab
            activeGame={activeGame}
            onChangeGame={handleChangeGame}
            myGroupId={myGroupId}
            onChangeMyGroupId={handleChangeMyGroupId}
            mortarProfiles={mortarProfiles}
            activeMortarKey={activeMortarKey}
            onSelectMortar={setActiveMortarKey}
            distance={distance}
            onChangeDistance={setDistance}
            azimuth={azimuth}
            onChangeAzimuth={setAzimuth}
            deltaH={deltaH}
            onChangeDeltaH={setDeltaH}
            azimuthOffset={azimuthOffset}
            onChangeAzimuthOffset={setAzimuthOffset}
            windParams={windParams}
            onChangeWindParams={setWindParams}
            onSwitchTab={switchToPage}
            onDispatchGroupMissions={handleDispatchGroupMissions}
            incomingPersonalOrder={incomingPersonalOrder}
            totSync={effectiveTotSync}
            clockOffsetMs={clockOffsetMs}
            onResetTotSync={handleResetTotSync}
            roomCode={roomCode}
            isRoomConnected={isRoomConnected}
            onShareToCommunity={setSharePayload}
            lang={lang}
          />
        ) : activePage === 'map' ? (
          <MapMeasureTab
            activeGame={activeGame}
            myGroupId={myGroupId}
            onChangeSniperPresets={setSniperPresetsFromMap}
            lang={lang}
            azimuthOffset={azimuthOffset}
            syncedDistance={distance}
            syncedAzimuth={azimuth}
            syncedDeltaH={deltaH}
            selectedTargetId={selectedTargetId || null}
            onSelectTargetId={(id) => setSelectedTargetId(id || '')}
            mapState={mapSession}
            onChangeMapState={setMapSession}
            onSetDistance={setDistance}
            onSetAzimuth={setAzimuth}
            customMapData={customMapData}
            targets={targets}
            onAddTarget={handleAddTarget}
            onDeleteTarget={handleDeleteTarget}
            onSwitchTab={switchToPage}
            onShareToCommunity={setSharePayload}
          />
        ) : activePage === 'editor' ? (
          <EditorTab
            activeGame={activeGame}
            onChangeGame={handleChangeGame}
            onSwitchTab={switchToPage}
            profiles={profiles}
            onSaveProfiles={handleSaveProfiles}
            onShareToCommunity={setSharePayload}
            lang={lang}
          />
        ) : activePage === 'network' ? (
          <NetworkTab
            activeGame={activeGame}
            myGroupId={myGroupId}
            onChangeMyGroupId={handleChangeMyGroupId}
            clockOffsetMs={clockOffsetMs}
            onResetTotSync={handleResetTotSync}
            roomCode={roomCode}
            onChangeRoomCode={(code) => setRoomCode(code.trim().toUpperCase())}
            onGenerateNewRoomCode={() => setRoomCode(generateTacticalRoomCode())}
            roomRole={roomRole}
            onChangeRoomRole={setRoomRole}
            callsign={effectiveCallsign}
            clanTag={effectiveClanTag}
            isRoomConnected={isRoomConnected}
            roomState={roomState}
            groupMissions={effectiveGroupMissions}
            totSync={effectiveTotSync}
            onDispatchGroupMissions={handleDispatchGroupMissions}
            autoBroadcastTargets={autoBroadcastTargets}
            onToggleAutoBroadcast={() => setAutoBroadcastTargets((v) => !v)}
            onBroadcastTarget={(t) => roomSocketRef.current?.sendTarget(t)}
            onBroadcastEnv={() =>
              roomSocketRef.current?.sendEnvSync({
                windSpeed: windParams.wind_speed,
                windDir: windParams.wind_dir,
              })
            }
            lastTarget={lastTarget}
            targets={targets}
            windParams={windParams}
            onOpenShooterHUD={() => setActiveShooterHUD(true)}
            onReceiveRemoteTarget={(t) => {
              handleReceiveRemoteTarget(t);
              setActiveShooterHUD(true);
            }}
            onNavigate={navigateTo}
            lang={lang}
          />
        ) : activePage === 'hub' ? (
          <CommunityTab
            currentUser={currentUser}
            onOpenAuth={() => setIsAuthModalOpen(true)}
            targets={targets}
            onLoadTargets={(importedTargets) => {
              setTargets(importedTargets);
              if (importedTargets.length > 0) {
                const first = importedTargets[0];
                setDistance(first.distance);
                setAzimuth(first.azimuth);
                setDeltaH(first.delta_h || 0);
                setCant(first.cant || 0);
                setSelectedTargetId(first.id);
                const hasNum = (v: unknown) =>
                  v !== undefined && v !== null && String(v).trim() !== '' && Number.isFinite(Number(v));
                if (hasNum(first.start_pos_x) && hasNum(first.start_pos_y)) {
                  const sx = Number(first.start_pos_x);
                  const sy = Number(first.start_pos_y);
                  const endPt =
                    hasNum(first.target_pos_x) && hasNum(first.target_pos_y)
                      ? { x: Number(first.target_pos_x), y: Number(first.target_pos_y) }
                      : null;
                  setMapSession((prev) => ({
                    ...prev,
                    shooterPos: { x: sx, y: sy },
                    pointA: { x: sx, y: sy },
                    pointB: endPt,
                    hasFittedZoom: false,
                  }));
                } else {
                  syncMapVectorTo(first.distance, first.azimuth);
                }
              }
              for (const t of importedTargets) {
                syncTargetToDb(t, roomCode);
              }
            }}
            onLoadCustomMap={(mapSrc, scale, name) => {
              const matched = ARMA_MAP_PRESETS.find(
                (p) =>
                  p.src === mapSrc ||
                  p.nameRu.includes(name) ||
                  p.nameEn.includes(name)
              );
              const tagToGame: Record<string, GameId> = {
                'Arma Reforger': 'arma_reforger',
                'Arma 3': 'arma3',
                DayZ: 'dayz',
                Squad: 'squad',
              };
              const targetGame = matched ? tagToGame[matched.gameTag] : undefined;
              if (targetGame && targetGame !== activeGame) {
                handleChangeGame(targetGame);
              }
              setCustomMapData({ src: mapSrc, scalePxPerKm: scale, name });
              setMapSession((prev) => ({
                ...prev,
                presetId: matched ? matched.id : 'custom',
                customSrc: matched ? undefined : mapSrc,
                customName: name,
                scalePxPerKm: matched ? matched.scalePxPerKm : scale,
                calibrationDistM: matched?.gridSizeM || 1000,
                pointA: null,
                pointB: null,
                shooterPos: null,
                sniperPositions: {},
                mode: 'distance',
                hasFittedZoom: false,
              }));
            }}
            onSwitchTab={switchToPage}
            lang={lang}
            existingRifles={Object.values(profiles)}
            onImportWeaponProfile={(w) => {
              if (w.weapon_type === 'mortar') {
                const newMortarId = `imported_mortar_${Date.now()}`;
                const newMortar: MortarProfile = {
                  id: newMortarId,
                  name: w.title,
                  caliber: String(w.caliber || '82mm'),
                  minElevationMil: 800,
                  maxElevationMil: 1511,
                  milType: 'WARSAW',
                  gameId: activeGame === 'squad' ? 'squad' : 'arma_reforger',
                  physicsModel: activeGame === 'squad' ? 'squad_mortar' : 'standard',
                  charges: {
                    0: { charge: 0, v0: 70, minDist: 80, maxDist: 450, dispersion: 3 },
                    1: { charge: 1, v0: 140, minDist: 450, maxDist: 1600, dispersion: 6 },
                    2: { charge: 2, v0: 210, minDist: 1600, maxDist: 3100, dispersion: 12 },
                  },
                };
                handleSaveMortars({ ...mortarProfiles, [newMortarId]: newMortar });
                setActiveMortarKey(newMortarId);
              } else {
                const newRifleId = `imported_rifle_${Date.now()}`;
                const newRifle: WeaponProfile = {
                  id: newRifleId,
                  name: w.title,
                  v0: Number(w.v0) || 800,
                  k_drag: Number(w.k_drag) || 0.00038,
                  wind_factor: Number(w.wind_factor) || 0.045,
                  gravity_factor: Number(w.gravity_factor) || 1.0,
                  gameTags: [activeGame],
                  scope_table: w.scope_table || { '100': 0, '200': 0.5, '300': 1.2, '400': 2.2, '500': 3.4, '600': 4.8 },
                };
                handleSaveProfiles({ ...profiles, [newRifleId]: newRifle });
                setActiveProfileKey(newRifleId);
              }
            }}
          />
        ) : null}
        </Suspense>
      </main>

      <Suspense fallback={null}>
        {/* Fullscreen Shooter HUD Modal */}
        {activeShooterHUD && (
          <ShooterHUDModal
            target={lastTarget}
            incomingMessage={remoteMessage}
            myGroupId={myGroupId}
            personalOrder={incomingPersonalOrder}
            totSync={effectiveTotSync}
            clockOffsetMs={clockOffsetMs}
            onClose={() => setActiveShooterHUD(false)}
            lang={lang}
          />
        )}

        {/* User Login, Personal Cabinet & 3-Server Cluster Modal */}
        {isAuthModalOpen && (
          <AuthModal
            isOpen={isAuthModalOpen}
            onClose={() => setIsAuthModalOpen(false)}
            onSuccess={(u) => setCurrentUser(u)}
            lang={lang}
            currentUser={currentUser}
            onLogout={() => {
              clearAuthSession();
              setCurrentUser(null);
              setIsAuthModalOpen(false);
            }}
          />
        )}

        {/* Interactive Guides Modal */}
        {isGuideOpen && (
          <GuideModal
            isOpen={isGuideOpen}
            onClose={() => setIsGuideOpen(false)}
            initialSection={guideInitialSection}
            lang={lang}
            onNavigate={navigateTo}
          />
        )}

        {/* Universal Community Share Modal */}
        {sharePayload && (
          <ShareToCommunityModal
            payload={sharePayload}
            currentUser={currentUser}
            onClose={() => setSharePayload(null)}
            onOpenAuth={() => setIsAuthModalOpen(true)}
            lang={lang}
            onSuccess={(msg) => {
              setShareToast(msg);
              setTimeout(() => setShareToast(null), 4000);
            }}
          />
        )}
      </Suspense>
    </div>
  );
};

export default App;
