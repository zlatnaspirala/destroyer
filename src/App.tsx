/**
 * Destroyer Engine - WebGPU Game Playground Main App
 * Features:
 * - 3D Canvas ALWAYS visible and rendered continuously on the main view
 * - Integrated dockable Left Panel (Scene Hierarchy & Outliner)
 * - Integrated dockable Right Panel (System & Lighting Controls + Object Inspector)
 * - Real-time interaction: tweak lighting, shaders, and materials while viewing 3D scene
 * - Mobile-resilient WebGPU lifecycle with automatic device loss recovery
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { BackendWorkspaceEditor } from './components/BackendWorkspaceEditor';
import { FreeAssetsModal } from './components/FreeAssetsModal';
import { ActiveSceneMode, Navigation } from './components/Navigation';
import { ObjectPropertiesPanel } from './components/ObjectPropertiesPanel';
import { PWAStatusBanner } from './components/PWAInstallButton';
import { SystemPanel } from './components/SystemPanel';
import { ViewportHUD } from './components/ViewportHUD';
import { DestroyerEngine, isMobileBrowser } from './engine/DestroyerEngine';
import { VolumetricCubeDemo } from '../examples/VolumetricCubeDemo';
import { Free3DAssetEntry } from './engine/loaders/FreeAssetCatalog';
import { EngineStats } from './engine/core/Types';
import { AlertTriangle, RefreshCw, Smartphone, Cpu, Sliders, Sun, Play, Pause, X, Sparkles, Wind, Layers, Eye } from 'lucide-react';

function resolveInitialScene(): ActiveSceneMode {
  if (typeof window === 'undefined') return 'destroyer';
  const params = new URLSearchParams(window.location.search);
  const q = params.get('demo') || params.get('example');
  return q === 'volumetric-cube' || q === 'volumetric_cube' ? 'volumetric_cube' : 'destroyer';
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<DestroyerEngine | null>(null);
  const demoRef = useRef<VolumetricCubeDemo | null>(null);
  const isInitializingRef = useRef(false);
  const prevEnergyRef = useRef(1.0);
  const [isMobileDevice, setIsMobileDevice] = useState<boolean>(() => isMobileBrowser());
  const [activeScene, setActiveScene] = useState<ActiveSceneMode>(() => resolveInitialScene());
  const [demoCubeRotating, setDemoCubeRotating] = useState(true);
  const [demoVolumetricOn, setDemoVolumetricOn] = useState(true);
  const [demoSsrOn, setDemoSsrOn] = useState(true);
  const [demoBloomOn, setDemoBloomOn] = useState(true);
  const [demoMotionBlurOn, setDemoMotionBlurOn] = useState(true);
  const [demoFxaaOn, setDemoFxaaOn] = useState(true);
  const [demoFps, setDemoFps] = useState(60);

  // Main-view panel dock visibility
  const [showLeftPanel, setShowLeftPanel] = useState<boolean>(false);
  const [showRightPanel, setShowRightPanel] = useState<boolean>(false);
  const [rightPanelTab, setRightPanelTab] = useState<'system' | 'inspector'>('system');

  const [selectedEntityId, setSelectedEntityId] = useState<number | null>(null);
  const [isEngineReady, setIsEngineReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [isDeviceLost, setIsDeviceLost] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [cameraMode, setCameraMode] = useState<'ORBIT' | 'FPS' | 'FLY'>('ORBIT');
  const [isRunning, setIsRunning] = useState(false);
  const [sceneVersion, setSceneVersion] = useState(0);
  const [initRetryKey, setInitRetryKey] = useState(0);
  const [elevatorTargetFloor, setElevatorTargetFloor] = useState(0);
  const [playerEnergy, setPlayerEnergy] = useState(1.0);
  const [activeAnimationName, setActiveAnimationName] = useState('Human_Walk_Cycle');
  const [availableAnimations, setAvailableAnimations] = useState<string[]>([
    'Human_Walk_Cycle',
    'BVH_Jump_Mocap',
    'BVH_Idle_Mocap',
  ]);
  const [activePlayerSource, setActivePlayerSource] = useState('Procedural Humanoid');
  const [activeNpcSource, setActiveNpcSource] = useState('Procedural Sitting Worker');
  const [showFreeAssetsModal, setShowFreeAssetsModal] = useState(false);
  const [isDraggingGLB, setIsDraggingGLB] = useState(false);

  // Stats state
  const [stats, setStats] = useState<EngineStats>({
    fps: 60,
    frameTimeMs: 16.6,
    gpuCullTimeMs: 0.2,
    gpuRenderTimeMs: 1.4,
    totalInstances: 0,
    visibleInstances: 0,
    culledInstances: 0,
    subgroupsSupported: false,
    subgroupsActive: false,
    subgroupMinSize: 4,
    subgroupMaxSize: 64,
    totalVertices: 0,
    totalTriangles: 0,
    indirectDrawCommands: 0,
    bufferMemoryBytes: 0,
    smartCullingEnabled: true,
    smartCullMode: 'EXTERIOR',
    smartCullBuilding: -1,
    smartCullFloor: -1,
    smartCullMinFloor: 0,
    smartCullMaxFloor: 10,
    smartCulledCount: 0,
    isDriving: false,
    activeVehicleName: '',
    vehicleSpeedKmh: 0,
    activeVehicleHealth: 100,
    nearbyVehicleName: '',
    nearbyVehicleHealth: 100,
    timeOfDayHours: 10.5,
    dayNightPhase: 'DAY',
    dayNightPaused: false,
    dayNightSpeed: 1.0,
    policeAlertActive: false,
    policeWantedLevel: 0,
    policeDispatchCount: 0,
    policeNearestDistMeters: 0,
    policeEtaSeconds: 0,
    policeCallerInfo: '',
    policeSpotted: false,
    policeHideSecondsLeft: 0,
    policeHideTotalSeconds: 0,
    cityCitizenCount: 0,
    cctvCameraCount: 0,
    bigCrimeActive: false,
    policeSirenWarningActive: false,
    policeSirenCountdown: 0,
    isJailed: false,
    jailTimeLeft: 0,
    jailLocationName: '',
    jailReason: '',
    hasWeapon: false,
    weaponAmmo: 0,
    gunShopNearby: false,
    activePatrolCount: 2,
    custodyStage: 'NONE',
    custodyDistLeft: 0,
    offenseCount: 0,
    firstHooliganEligible: false,
    socialWorkActive: false,
    socialWorkCollected: 0,
    socialWorkRequired: 5,
    garbageNearby: false,
    trafficGridOverlay: true,
    currentDistrict: 'Downtown Core',
    stadiumScoreHome: 0,
    stadiumScoreAway: 0,
  });

  // Touch & Pointer state for orbit controls
  const pointerState = useRef({
    isDown: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    button: 0,
  });

  // Handle restoring lost device
  const handleRestoreDevice = useCallback(async () => {
    if (!engineRef.current || isRestoring) return;
    setIsRestoring(true);
    try {
      const res = await engineRef.current.restoreDevice();
      if (res.success) {
        setIsDeviceLost(false);
        setInitError(null);
        setIsEngineReady(true);
      } else {
        setInitError(res.error || 'Failed to restore WebGPU device.');
      }
    } catch (err: any) {
      console.error('Error during device restore:', err);
      setInitError(err?.message || 'Restore failed.');
    } finally {
      setIsRestoring(false);
    }
  }, [isRestoring]);

  // Handle in-place retry connection with GPU recovery backoff
  const [isRetrying, setIsRetrying] = useState(false);
  const handleRetryInit = useCallback(async () => {
    if (isRetrying) return;
    setIsRetrying(true);
    setInitError(null);
    setIsEngineReady(false);
    setIsDeviceLost(false);

    if (demoRef.current) {
      try {
        demoRef.current.dispose();
      } catch {
        // ignore
      }
      demoRef.current = null;
    }
    if (engineRef.current) {
      try {
        engineRef.current.stop();
        engineRef.current.deviceManager.dispose();
      } catch {
        // ignore
      }
      engineRef.current = null;
    }
    isInitializingRef.current = false;

    // Small delay to let mobile GPU recover
    await new Promise((r) => setTimeout(r, 400));
    setIsRetrying(false);
    setInitRetryKey((k) => k + 1);
  }, [isRetrying]);

  // Trigger engine resize safely
  const triggerResize = useCallback(() => {
    setIsMobileDevice(isMobileBrowser());
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    if (activeScene === 'volumetric_cube' && demoRef.current) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor((rect.width || window.innerWidth || 800) * dpr));
      const h = Math.max(1, Math.floor((rect.height || window.innerHeight || 600) * dpr));
      demoRef.current.resize(w, h);
    } else if (engineRef.current && !engineRef.current.isDeviceLost) {
      const dpr = engineRef.current.getEffectiveDpr();
      const w = Math.max(1, Math.floor((rect.width || window.innerWidth || 800) * dpr));
      const h = Math.max(1, Math.floor((rect.height || window.innerHeight || 600) * dpr));
      canvasRef.current.width = w;
      canvasRef.current.height = h;
      engineRef.current.resize(w, h);
    }
  }, [activeScene]);

  // Initialize selected WebGPU scene (Destroyer is default)
  useEffect(() => {
    let cancelled = false;
    let statsInterval: any = null;

    setInitError(null);
    setIsEngineReady(false);
    setIsDeviceLost(false);

    const runInit = async () => {
      if (!canvasRef.current || isInitializingRef.current || cancelled) return;
      isInitializingRef.current = true;

      try {
        if (activeScene === 'volumetric_cube') {
          const demo = new VolumetricCubeDemo();
          demo.onDeviceLost = () => {
            setIsDeviceLost(true);
          };
          demo.onStatsUpdate = (s) => {
            if (!cancelled) {
              setDemoFps(s.fps);
              setDemoCubeRotating(s.cubeRotating);
              setDemoVolumetricOn(s.volumetricEnabled);
              setDemoSsrOn(s.ssrEnabled);
              setDemoBloomOn(s.bloomEnabled);
              setDemoMotionBlurOn(s.motionBlurEnabled);
              setDemoFxaaOn(s.fxaaEnabled);
            }
          };

          const res = await demo.init(canvasRef.current);
          if (cancelled) {
            try { demo.dispose(); } catch { /* ignore */ }
            isInitializingRef.current = false;
            return;
          }

          if (!res.success) {
            setInitError(res.error || 'Failed to initialize WebGPU demo.');
            isInitializingRef.current = false;
            return;
          }

          demoRef.current = demo;
          demo.start();
          setDemoCubeRotating(demo.cubeRotating);
          setDemoVolumetricOn(demo.volumetricEnabled);
          setDemoSsrOn(demo.ssrEnabled);
          setDemoBloomOn(demo.bloomEnabled);
          setDemoMotionBlurOn(demo.motionBlurEnabled);
          setDemoFxaaOn(demo.fxaaEnabled);
          setIsEngineReady(true);
          setIsDeviceLost(false);
          isInitializingRef.current = false;
          return;
        }

        const engine = new DestroyerEngine();

        // Listen for device lost
        engine.onDeviceLost = () => {
          setIsDeviceLost(true);
        };

        const res = await engine.init({
          canvas: canvasRef.current,
          enableSubgroups: true,
          enableCulling: true,
        });

        if (cancelled) {
          try {
            engine.stop();
            engine.deviceManager.dispose();
          } catch {
            // ignore
          }
          isInitializingRef.current = false;
          return;
        }

        if (!res.success) {
          setInitError(res.error || 'Failed to initialize WebGPU.');
          isInitializingRef.current = false;
          return;
        }

        engineRef.current = engine;
        engine.start();
        triggerResize();
        setIsEngineReady(true);
        setIsDeviceLost(false);
        setSelectedEntityId(0);
        setAvailableAnimations(engine.getAvailableAnimations());
        setActiveAnimationName(engine.animController.getCurrentClipName());
        setActivePlayerSource(engine.activePlayerSourceLabel);
        setActiveNpcSource(engine.activeNpcSourceLabel);
        isInitializingRef.current = false;

        // Periodic stats update (250ms mobile / 100ms desktop)
        statsInterval = setInterval(() => {
          if (engineRef.current && !cancelled) {
            setStats({ ...engineRef.current.stats });
            const nextEnergy = engineRef.current.getPlayerEnergy();
            if (Math.abs(nextEnergy - prevEnergyRef.current) >= 0.01) {
              prevEnergyRef.current = nextEnergy;
              setPlayerEnergy(nextEnergy);
            }
          }
        }, isMobileBrowser() ? 250 : 100);
      } catch (err: any) {
        console.error('Engine init crash:', err);
        if (!cancelled) setInitError(err?.message || String(err));
        isInitializingRef.current = false;
      }
    };

    const startCheck = () => {
      if (canvasRef.current) {
        runInit();
      } else if (!cancelled) {
        requestAnimationFrame(startCheck);
      }
    };

    startCheck();

    return () => {
      cancelled = true;
      isInitializingRef.current = false;
      if (statsInterval) clearInterval(statsInterval);
      if (demoRef.current) {
        try {
          demoRef.current.dispose();
        } catch {
          // ignore
        }
        demoRef.current = null;
      }
      if (engineRef.current) {
        try {
          engineRef.current.stop();
          engineRef.current.deviceManager.dispose();
        } catch {
          // ignore
        }
        engineRef.current = null;
      }
    };
  }, [initRetryKey, activeScene]);

  // Handle visibility changes (reconnect on tab switch)
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && engineRef.current?.isDeviceLost) {
        handleRestoreDevice();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [handleRestoreDevice]);

  // Window resize & orientation change handler
  useEffect(() => {
    let resizeObserver: ResizeObserver | null = null;
    if (canvasRef.current && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => triggerResize());
      resizeObserver.observe(canvasRef.current);
    }

    window.addEventListener('resize', triggerResize);
    window.addEventListener('orientationchange', triggerResize);
    return () => {
      if (resizeObserver) resizeObserver.disconnect();
      window.removeEventListener('resize', triggerResize);
      window.removeEventListener('orientationchange', triggerResize);
    };
  }, [triggerResize]);

  // Whenever panels toggle, trigger canvas resize after transition
  useEffect(() => {
    const timeout = setTimeout(() => {
      triggerResize();
    }, 150);
    return () => clearTimeout(timeout);
  }, [showLeftPanel, showRightPanel, triggerResize]);

  // Persist GLB file to /api/assets/upload in chunks so it survives reloads
  const persistGLBAsset = async (buffer: ArrayBuffer, fileName: string, prefix: 'player_' | 'npc_' = 'player_') => {
    try {
      const bytes = new Uint8Array(buffer);
      const chunks: string[] = [];
      for (let i = 0; i < bytes.length; i += 0x8000) {
        const sub = bytes.subarray(i, i + 0x8000);
        chunks.push(String.fromCharCode.apply(null, Array.from(sub)));
      }
      const base64Data = btoa(chunks.join(''));
      await fetch('/api/assets/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: `${prefix}${fileName}`, base64Data }),
      });
    } catch (err) {
      console.warn('[GLB Persist Optional Error]:', err);
    }
  };

  // Handle GLB Load (replaces player character in Anarchy game)
  const handleLoadGLB = async (buffer: ArrayBuffer, fileName: string) => {
    if (engineRef.current && !engineRef.current.isDeviceLost) {
      await engineRef.current.loadCustomGLB(buffer, fileName);
      setSelectedEntityId(0);
      setAvailableAnimations(engineRef.current.getAvailableAnimations());
      setActiveAnimationName(engineRef.current.animController.getCurrentClipName());
      setActivePlayerSource(engineRef.current.activePlayerSourceLabel);
      setActiveNpcSource(engineRef.current.activeNpcSourceLabel);
      setSceneVersion((v) => v + 1);
      void persistGLBAsset(buffer, fileName, 'player_');
    }
  };

  // Handle Sitting Desk Woman NPC GLB upload (worker-woman-1.glb)
  const handleUploadNpcGLB = async (buffer: ArrayBuffer, fileName: string) => {
    if (engineRef.current && !engineRef.current.isDeviceLost) {
      await engineRef.current.loadNpcGLB(buffer, fileName);
      setActiveNpcSource(engineRef.current.activeNpcSourceLabel);
      setSceneVersion((v) => v + 1);
      void persistGLBAsset(buffer, fileName, 'npc_');
    }
  };

  // Handle Spawn Physics Prop (primitive box, cylinder barrel, or mid-level convex solid)
  const handleSpawnPhysicsProp = (kind: 'crate' | 'barrel' | 'octacrate' | 'cone' | 'bin') => {
    if (engineRef.current && !engineRef.current.isDeviceLost) {
      const newId = engineRef.current.spawnPhysicsProp(kind);
      if (newId >= 0) {
        setSelectedEntityId(newId);
        setSceneVersion((v) => v + 1);
      }
    }
  };

  // Handle Spawn Verified Free External GLB (Vehicle, Ordinary Person Player, or Physics Prop)
  const handleSpawnExternalGLB = async (
    entry: Free3DAssetEntry
  ): Promise<{ success: boolean; error?: string }> => {
    if (!engineRef.current || engineRef.current.isDeviceLost) {
      return { success: false, error: 'Engine not ready.' };
    }
    if (entry.spawnAs === 'vehicle') {
      const res = await engineRef.current.spawnExternalDriveableCar(entry);
      if (res.success) {
        setSceneVersion((v) => v + 1);
      }
      return res;
    }
    if (entry.spawnAs === 'player') {
      const res = await engineRef.current.loadPlayerFromUrl(entry.glbUrl, `${entry.id}.glb`);
      if (res.success) {
        setSelectedEntityId(0);
        setAvailableAnimations(engineRef.current.getAvailableAnimations());
        setActiveAnimationName(engineRef.current.animController.getCurrentClipName());
        setActivePlayerSource(engineRef.current.activePlayerSourceLabel);
        setActiveNpcSource(engineRef.current.activeNpcSourceLabel);
        setSceneVersion((v) => v + 1);
      }
      return res;
    }
    const res = await engineRef.current.spawnExternalGLBProp(entry.glbUrl, {
      name: entry.name,
      targetHeight: entry.targetHeightMeters,
      physicsShape: entry.physicsShape,
      mass: entry.mass,
    });
    if (res.success) {
      if (res.entityId >= 0) setSelectedEntityId(res.entityId);
      setSceneVersion((v) => v + 1);
    }
    return { success: res.success, error: res.error };
  };

  // Handle Spawn Cube
  const handleSpawnCube = () => {
    if (engineRef.current && !engineRef.current.isDeviceLost) {
      const newId = engineRef.current.spawnProceduralCube();
      if (newId >= 0) {
        setSelectedEntityId(newId);
        setRightPanelTab('inspector');
        setShowRightPanel(true);
        setSceneVersion((v) => v + 1);
      }
    }
  };

  // Select entity and open inspector
  const handleSelectEntity = (id: number) => {
    setSelectedEntityId(id);
    setRightPanelTab('inspector');
    setShowRightPanel(true);
  };

  // Pointer & Touch Controls for 3D Viewport
  const handlePointerDown = (e: React.PointerEvent) => {
    pointerState.current = {
      isDown: true,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      button: e.button,
    };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    if (engineRef.current) {
      engineRef.current.playerController.handlePointerDown(e.clientX, e.clientY, e.button, e.pointerType);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!pointerState.current.isDown) return;

    if (activeScene === 'volumetric_cube' && demoRef.current) {
      const dx = e.clientX - pointerState.current.lastX;
      const dy = e.clientY - pointerState.current.lastY;
      pointerState.current.lastX = e.clientX;
      pointerState.current.lastY = e.clientY;
      demoRef.current.camera.orbit(-dx * 0.008, -dy * 0.008);
      return;
    }

    if (!engineRef.current || engineRef.current.isDeviceLost) return;

    pointerState.current.lastX = e.clientX;
    pointerState.current.lastY = e.clientY;
    engineRef.current.playerController.handlePointerMove(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (activeScene === 'destroyer' && pointerState.current.isDown && engineRef.current && canvasRef.current) {
      const distMoved = Math.hypot(e.clientX - pointerState.current.startX, e.clientY - pointerState.current.startY);
      if (distMoved < 8) {
        const rect = canvasRef.current.getBoundingClientRect();
        const clientX = e.clientX - rect.left;
        const clientY = e.clientY - rect.top;
        engineRef.current.playerController.handleCanvasClick(clientX, clientY, rect.width, rect.height);
      }
    }
    pointerState.current.isDown = false;
    if (engineRef.current) {
      engineRef.current.playerController.handlePointerUp();
    }
    try {
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (activeScene === 'volumetric_cube' && demoRef.current) {
      demoRef.current.camera.zoom(e.deltaY * 0.015);
      return;
    }
    if (!engineRef.current || engineRef.current.isDeviceLost) return;
    const delta = e.deltaY * 0.02;
    engineRef.current.playerController.handleZoom(delta);
  };

  const handleCameraModeChange = (mode: 'ORBIT' | 'FPS' | 'FLY') => {
    setCameraMode(mode);
    if (engineRef.current) {
      engineRef.current.camera.setMode(mode);
    }
  };

  const handleResetCamera = () => {
    if (activeScene === 'volumetric_cube' && demoRef.current) {
      demoRef.current.resetCamera();
      return;
    }
    if (engineRef.current) {
      engineRef.current.playerController.cameraTheta = 0.0;
      engineRef.current.playerController.cameraPhi = 1.25;
      engineRef.current.playerController.cameraDistance = 7.5;
    }
  };

  const handleSelectScene = (scene: ActiveSceneMode) => {
    if (scene === activeScene) return;
    if (scene !== 'destroyer') {
      setShowLeftPanel(false);
      setShowRightPanel(false);
      setShowFreeAssetsModal(false);
    }
    setActiveScene(scene);
  };

  return (
    <div className="flex flex-col h-[100dvh] w-full bg-zinc-950 text-zinc-100 overflow-hidden select-none font-sans">
      {/* Top Navigation Bar with Direct Panel Toggles */}
      <Navigation
        activeScene={activeScene}
        onSelectScene={handleSelectScene}
        showLeftPanel={showLeftPanel}
        onToggleLeftPanel={() => setShowLeftPanel((prev) => !prev)}
        showRightPanel={showRightPanel}
        onToggleRightPanel={() => setShowRightPanel((prev) => !prev)}
        rightPanelTab={rightPanelTab}
        onSetRightPanelTab={setRightPanelTab}
        onResetCamera={handleResetCamera}
        onSpawnCube={handleSpawnCube}
        onOpenFreeAssets={() => setShowFreeAssetsModal(true)}
        fps={activeScene === 'volumetric_cube' ? demoFps : stats.fps}
        subgroupsActive={stats.subgroupsActive}
        isMobile={isMobileDevice}
      />

      {/* Main View Area: Docked Panels around the Continuously Running 3D Canvas */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* LEFT PANEL: Scene Hierarchy & Outliner (Desktop only; Destroyer scene) */}
        {!isMobileDevice && activeScene === 'destroyer' && showLeftPanel && (
          <aside
            className="md:relative absolute left-0 top-0 bottom-0 w-72 max-w-[85vw] h-full shrink-0 z-30 border-r border-zinc-800 bg-zinc-950/95 backdrop-blur-md flex flex-col shadow-2xl"
          >
            <div className="h-9 px-3 border-b border-zinc-800/80 flex items-center justify-between bg-zinc-900/60 shrink-0">
              <span className="text-xs font-semibold text-zinc-300 uppercase tracking-wider">
                Hierarchy Outliner
              </span>
              <button
                onClick={() => setShowLeftPanel(false)}
                className="p-1 text-zinc-400 hover:text-white rounded hover:bg-zinc-800 transition-colors"
                title="Collapse Hierarchy"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex-1 overflow-hidden">
              <BackendWorkspaceEditor
                key={`hierarchy-${sceneVersion}`}
                entityManager={engineRef.current?.entityManager ?? null}
                selectedEntityId={selectedEntityId}
                onSelectEntity={handleSelectEntity}
                onSpawnCube={handleSpawnCube}
                onLoadGLB={handleLoadGLB}
                onUpdate={() => setSceneVersion((v) => v + 1)}
                onLoadBVH={(bvhText, name) => {
                  if (engineRef.current) {
                    const res = engineRef.current.loadBVHAnimation(bvhText, name);
                    if (res.success) {
                      setAvailableAnimations(engineRef.current.getAvailableAnimations());
                      setActiveAnimationName(res.clipName);
                    }
                  }
                }}
                onSelectAnimation={(clipName) => {
                  if (engineRef.current) {
                    engineRef.current.switchAnimation(clipName);
                    setActiveAnimationName(clipName);
                  }
                }}
                availableAnimations={availableAnimations}
                activeAnimationName={activeAnimationName}
                activePlayerSource={activePlayerSource}
                onUseCubicHero={async () => {
                  if (engineRef.current) {
                    await engineRef.current.loadCubicCustomPlayer();
                    setSelectedEntityId(0);
                    setAvailableAnimations(engineRef.current.getAvailableAnimations());
                    setActiveAnimationName(engineRef.current.animController.getCurrentClipName());
                    setActivePlayerSource(engineRef.current.activePlayerSourceLabel);
                    setSceneVersion((v) => v + 1);
                  }
                }}
              />
            </div>
          </aside>
        )}

        {/* CENTER: 3D WebGPU Viewport Canvas (Always mounted and visible) */}
        <main
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!isDraggingGLB) setIsDraggingGLB(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDraggingGLB(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDraggingGLB(false);
            const file = e.dataTransfer?.files?.[0];
            if (file && /\.glb$/i.test(file.name)) {
              const reader = new FileReader();
              reader.onload = (ev) => {
                const buf = ev.target?.result;
                if (buf instanceof ArrayBuffer) {
                  if (/worker[-_]?woman|^npc_/i.test(file.name)) {
                    void handleUploadNpcGLB(buf, file.name);
                  } else {
                    void handleLoadGLB(buf, file.name);
                  }
                }
              };
              reader.readAsArrayBuffer(file);
            }
          }}
          className="flex-1 min-w-0 min-h-0 h-full relative overflow-hidden bg-zinc-950"
        >
          {isDraggingGLB && (
            <div className="absolute inset-0 z-40 bg-emerald-950/60 border-2 border-dashed border-emerald-400 flex items-center justify-center pointer-events-none backdrop-blur-sm">
              <div className="px-5 py-3 rounded-xl bg-zinc-950/90 border border-emerald-400/70 text-emerald-300 font-mono text-sm font-bold shadow-2xl">
                Drop .GLB file to load Player or worker-woman NPC
              </div>
            </div>
          )}
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onWheel={handleWheel}
            onContextMenu={(e) => e.preventDefault()}
            className="w-full h-full block touch-none cursor-grab active:cursor-grabbing bg-zinc-950"
          />

          {/* Loading Indicator */}
          {!isEngineReady && !initError && (
            <div className="absolute inset-0 flex items-center justify-center bg-zinc-950/80 pointer-events-none z-10">
              <div className="flex flex-col items-center gap-2.5 text-zinc-300 font-mono text-xs">
                <RefreshCw className="w-5 h-5 text-cyan-400 animate-spin" />
                <span className="tracking-wider">STARTING WEBGPU ENGINE...</span>
              </div>
            </div>
          )}

          {/* Device Lost Alert Banner */}
          {isDeviceLost && (
            <div
              className={`absolute top-3 left-1/2 -translate-x-1/2 z-50 bg-amber-950/95 border border-amber-500/80 rounded-xl px-4 py-3 shadow-2xl flex items-center gap-3.5 text-xs max-w-md w-[92%] font-sans ${
                isMobileDevice ? '' : 'backdrop-blur-md'
              }`}
            >
              <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="font-bold text-amber-100">WebGPU Device Reset</div>
                <div className="text-[11px] text-amber-200/80 mt-0.5">
                  Mobile OS reset the GPU or tab was switched.
                </div>
              </div>
              <button
                onClick={handleRestoreDevice}
                disabled={isRestoring}
                className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 active:scale-95 text-zinc-950 font-bold rounded-lg text-xs transition-all shrink-0 flex items-center gap-1.5 shadow"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRestoring ? 'animate-spin' : ''}`} />
                <span>{isRestoring ? 'Restoring...' : 'Restore'}</span>
              </button>
            </div>
          )}

          {/* Error Overlay if WebGPU not supported */}
          {initError && !isDeviceLost && (
            <div className="absolute inset-0 bg-zinc-950/95 flex items-center justify-center p-6 z-50">
              <div className="max-w-md bg-zinc-900 border border-zinc-800 rounded-xl p-6 shadow-2xl space-y-4 text-center">
                <div className="w-12 h-12 rounded-full bg-rose-500/20 border border-rose-500/40 flex items-center justify-center mx-auto text-rose-400">
                  <Smartphone className="w-6 h-6" />
                </div>
                <h3 className="text-base font-bold text-white">WebGPU Setup</h3>
                <p className="text-xs text-zinc-400 text-left">
                  WebGPU is supported in modern desktop and mobile browsers. If your browser requires enabling WebGPU flags:
                </p>
                <div className="text-left bg-zinc-950 p-3 rounded text-[11px] text-zinc-300 space-y-1.5 border border-zinc-800 font-mono">
                  <div>1. Chrome: open <span className="text-cyan-400">chrome://flags</span></div>
                  <div>2. Search for <span className="text-cyan-400">"WebGPU"</span> and set to <span className="text-emerald-400">Enabled</span></div>
                  <div>3. Tap Relaunch browser</div>
                </div>
                <div className="p-2.5 bg-zinc-950 rounded text-[11px] font-mono text-rose-300 border border-zinc-800 text-left overflow-x-auto">
                  {initError}
                </div>
                <div className="flex items-center justify-center gap-2.5">
                  <button
                    onClick={handleRetryInit}
                    disabled={isRetrying}
                    className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 active:scale-95 text-white text-xs font-semibold rounded-lg transition-all flex items-center gap-2 shadow"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isRetrying ? 'animate-spin' : ''}`} />
                    <span>{isRetrying ? 'Reconnecting...' : 'Retry Connection'}</span>
                  </button>
                  <button
                    onClick={() => window.location.reload()}
                    className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium rounded-lg transition-colors border border-zinc-700"
                  >
                    Hard Reload
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Live Telemetry HUD Overlay (Destroyer Game Scene) */}
          {isEngineReady && !isDeviceLost && activeScene === 'destroyer' && (
            <>
              <ViewportHUD
                stats={stats}
                cameraMode={cameraMode}
                onCameraModeChange={handleCameraModeChange}
                onResetCamera={handleResetCamera}
                isRunning={isRunning}
                onToggleRunning={() => {
                  if (engineRef.current) {
                    const nextState = engineRef.current.playerController.toggleRunning();
                    setIsRunning(nextState);
                  }
                }}
                onJoystickMove={(x, y) => {
                  if (engineRef.current) {
                    engineRef.current.playerController.joystickVec = [x, y];
                  }
                }}
                onJumpRequested={() => {
                  if (engineRef.current) {
                    engineRef.current.playerController.jumpRequested = true;
                  }
                }}
                onPunchRequested={() => {
                  if (engineRef.current) {
                    engineRef.current.playerController.punchRequested = true;
                  }
                }}
                onToggleVehicleEntry={() => {
                  if (engineRef.current) {
                    engineRef.current.playerController.toggleVehicleEntry();
                  }
                }}
                onToggleDayNightPause={() => {
                  if (engineRef.current) {
                    engineRef.current.toggleDayNightPause();
                    setStats({ ...engineRef.current.stats });
                  }
                }}
                activeNpcSource={activeNpcSource}
                elevatorTargetFloor={elevatorTargetFloor}
                onSelectElevatorFloor={(floor) => {
                  setElevatorTargetFloor(floor);
                  if (engineRef.current?.physics) {
                    engineRef.current.physics.setElevatorTargetFloor(floor);
                  }
                }}
                onReleaseFromJail={() => {
                  if (engineRef.current) {
                    engineRef.current.releaseFromJail();
                    setStats({ ...engineRef.current.stats });
                  }
                }}
                onDirectHooliganRelease={() => {
                  if (engineRef.current) {
                    engineRef.current.requestFirstHooliganDirectRelease();
                    setStats({ ...engineRef.current.stats });
                  }
                }}
                onSignReleasePaper={() => {
                  if (engineRef.current) {
                    engineRef.current.signReleasePaperAndExit();
                    setStats({ ...engineRef.current.stats });
                  }
                }}
                onPickUpGarbage={() => {
                  if (engineRef.current) {
                    engineRef.current.tryPickUpGarbage();
                    setStats({ ...engineRef.current.stats });
                  }
                }}
                onGunShopInteract={() => {
                  if (engineRef.current) {
                    engineRef.current.tryInteractGunShop();
                    setStats({ ...engineRef.current.stats });
                  }
                }}
                onFireWeapon={() => {
                  if (engineRef.current) {
                    engineRef.current.playerController.gunFireRequested = true;
                  }
                }}
                onToggleTrafficGrid={() => {
                  if (engineRef.current) {
                    engineRef.current.toggleTrafficGridOverlay();
                    setStats({ ...engineRef.current.stats });
                  }
                }}
                getMinimapSnapshot={() => engineRef.current?.getMinimapSnapshot() ?? null}
                isMobile={isMobileDevice}
              />

              {/* Energy Bar Overlay (Discrete Gray Style) */}
              <div
                className={`absolute bottom-6 left-1/2 -translate-x-1/2 w-48 h-1.5 rounded-full overflow-hidden border border-zinc-700/50 shadow-lg z-20 pointer-events-none ${
                  isMobileDevice ? 'bg-zinc-800/95' : 'bg-zinc-800/80 backdrop-blur'
                }`}
              >
                <div 
                  className="h-full bg-cyan-500/80 transition-all duration-150 ease-out shadow-[0_0_8px_rgba(6,182,212,0.4)]"
                  style={{ width: `${playerEnergy * 100}%` }}
                />
              </div>
            </>
          )}

          {/* Minimal Volumetric Cube Example Overlay with Post-Processing Controls */}
          {isEngineReady && !isDeviceLost && activeScene === 'volumetric_cube' && (
            <div className="absolute bottom-4 left-4 right-4 sm:right-auto z-20 flex flex-col gap-2 bg-zinc-950/90 border border-zinc-800 rounded-xl px-3.5 py-2.5 shadow-xl text-xs max-w-2xl backdrop-blur-md">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-white">Ground + Rotating Cube + Volumetric Light</div>
                  <div className="text-[11px] text-zinc-400">HDR Pipeline: Z-Buffer Reflection · Bloom · Motion Blur · FXAA · Drag to orbit</div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (demoRef.current) {
                        setDemoCubeRotating(demoRef.current.toggleCubeRotation());
                      }
                    }}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-medium border transition-colors ${
                      demoCubeRotating
                        ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
                        : 'bg-zinc-900 border-zinc-700 text-zinc-300'
                    }`}
                  >
                    {demoCubeRotating ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    <span>{demoCubeRotating ? 'Pause' : 'Spin'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (demoRef.current) {
                        setDemoVolumetricOn(demoRef.current.toggleVolumetricLight());
                      }
                    }}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-medium border transition-colors ${
                      demoVolumetricOn
                        ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                        : 'bg-zinc-900 border-zinc-700 text-zinc-300'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5" />
                    <span>Volumetric</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-zinc-800/80">
                <button
                  type="button"
                  onClick={() => {
                    if (demoRef.current) setDemoSsrOn(demoRef.current.toggleSSR());
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium border transition-colors ${
                    demoSsrOn
                      ? 'bg-sky-500/20 border-sky-500/50 text-sky-300'
                      : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Z-Reflect</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (demoRef.current) setDemoBloomOn(demoRef.current.toggleBloom());
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium border transition-colors ${
                    demoBloomOn
                      ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                      : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>HDR Bloom</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (demoRef.current) setDemoMotionBlurOn(demoRef.current.toggleMotionBlur());
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium border transition-colors ${
                    demoMotionBlurOn
                      ? 'bg-indigo-500/20 border-indigo-500/50 text-indigo-300'
                      : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                  }`}
                >
                  <Wind className="w-3.5 h-3.5" />
                  <span>Motion Blur</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (demoRef.current) setDemoFxaaOn(demoRef.current.toggleFXAA());
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium border transition-colors ${
                    demoFxaaOn
                      ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                      : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>FXAA</span>
                </button>
              </div>
            </div>
          )}
        </main>

        {/* RIGHT PANEL: System & Graphics Controls OR Object Inspector (Desktop only; Destroyer scene) */}
        {!isMobileDevice && activeScene === 'destroyer' && showRightPanel && (
          <aside
            className="md:relative absolute right-0 top-0 bottom-0 w-80 lg:w-96 max-w-[90vw] h-full shrink-0 z-30 border-l border-zinc-800 bg-zinc-950/95 backdrop-blur-md flex flex-col shadow-2xl"
          >
            {/* Header with Tab Switcher */}
            <div className="h-10 px-2 border-b border-zinc-800/80 flex items-center justify-between bg-zinc-900/60 shrink-0">
              <div className="flex items-center gap-1 bg-zinc-950/80 p-0.5 rounded-lg border border-zinc-800/60">
                <button
                  onClick={() => setRightPanelTab('system')}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-all ${
                    rightPanelTab === 'system'
                      ? 'bg-cyan-500 text-zinc-950 font-bold shadow'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Cpu className="w-3.5 h-3.5" />
                  <span>System & GPU</span>
                </button>

                <button
                  onClick={() => setRightPanelTab('inspector')}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-all ${
                    rightPanelTab === 'inspector'
                      ? 'bg-cyan-500 text-zinc-950 font-bold shadow'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>Inspector</span>
                  {selectedEntityId !== null && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  )}
                </button>
              </div>

              <button
                onClick={() => setShowRightPanel(false)}
                className="p-1 text-zinc-400 hover:text-white rounded hover:bg-zinc-800 transition-colors"
                title="Collapse Panel"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Panel Content */}
            <div className="flex-1 overflow-y-auto">
              {rightPanelTab === 'system' ? (
                <SystemPanel
                  renderer={engineRef.current?.renderer ?? null}
                  engine={engineRef.current ?? null}
                  stats={stats}
                  onUpdate={() => setSceneVersion((v) => v + 1)}
                />
              ) : (
                <ObjectPropertiesPanel
                  selectedEntityId={selectedEntityId}
                  entityManager={engineRef.current?.entityManager ?? null}
                  onClose={() => setSelectedEntityId(null)}
                  onUpdate={() => setSceneVersion((v) => v + 1)}
                />
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Free 3D Assets, Mobile Convex Props, NPC Loader & License Attribution Modal */}
      <FreeAssetsModal
        isOpen={showFreeAssetsModal}
        onClose={() => setShowFreeAssetsModal(false)}
        onSpawnPhysicsProp={handleSpawnPhysicsProp}
        onSpawnExternalGLB={handleSpawnExternalGLB}
        onUploadNpcGLB={(buf, name) => void handleUploadNpcGLB(buf, name)}
        activeNpcSource={activeNpcSource}
      />

      <PWAStatusBanner />
    </div>
  );
}
