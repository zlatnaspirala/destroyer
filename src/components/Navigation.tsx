/**
 * Destroyer Engine - Top Navigation Bar
 * Direct main-view panel toggles, scene/example switcher, and engine telemetry.
 */

import React from 'react';
import {
  Box,
  Cpu,
  Layers,
  Package,
  Sliders,
  RotateCcw,
  Plus,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

export type ActiveSceneMode = 'destroyer' | 'volumetric_cube';

interface NavigationProps {
  activeScene: ActiveSceneMode;
  onSelectScene: (scene: ActiveSceneMode) => void;
  showLeftPanel: boolean;
  onToggleLeftPanel: () => void;
  showRightPanel: boolean;
  onToggleRightPanel: () => void;
  rightPanelTab: 'system' | 'inspector';
  onSetRightPanelTab: (tab: 'system' | 'inspector') => void;
  onResetCamera: () => void;
  onSpawnCube: () => void;
  onOpenFreeAssets: () => void;
  fps: number;
  subgroupsActive?: boolean;
  isMobile?: boolean;
}

export const Navigation: React.FC<NavigationProps> = ({
  activeScene,
  onSelectScene,
  showLeftPanel,
  onToggleLeftPanel,
  showRightPanel,
  onToggleRightPanel,
  rightPanelTab,
  onSetRightPanelTab,
  onResetCamera,
  onSpawnCube,
  onOpenFreeAssets,
  fps,
  subgroupsActive = false,
  isMobile = false,
}) => {
  const isGameScene = activeScene === 'destroyer';

  return (
    <header
      className={`h-11 sm:h-12 border-b border-zinc-800/80 bg-zinc-950/95 px-2 sm:px-4 flex items-center justify-between gap-2 shrink-0 select-none z-30 font-sans ${
        isMobile ? '' : 'backdrop-blur-md'
      }`}
    >
      {/* Zone 1: Logo & Scene Selector (Destroyer remains default scene) */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="w-6 h-6 rounded bg-gradient-to-br from-cyan-500 to-indigo-600 flex items-center justify-center font-bold text-white text-xs shadow-md shadow-cyan-500/20">
            D
          </div>
          <span className="font-bold text-xs sm:text-sm text-white tracking-wider hidden sm:inline">
            DESTROYER
          </span>
        </div>

        <div
          className="flex items-center bg-zinc-900/90 p-0.5 rounded-lg border border-zinc-800 shrink-0"
          role="tablist"
          aria-label="Scene Switcher"
        >
          <button
            type="button"
            onClick={() => onSelectScene('destroyer')}
            className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold tracking-wider uppercase transition-all ${
              isGameScene
                ? 'bg-cyan-500 text-zinc-950 shadow'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
            title="Default Destroyer Anarchy Game"
          >
            Anarchy
          </button>
          <button
            type="button"
            onClick={() => onSelectScene('volumetric_cube')}
            className={`flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono font-semibold transition-all ${
              !isGameScene
                ? 'bg-amber-400 text-zinc-950 shadow font-bold'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
            title="Minimal Example: Ground + Rotating Cube + Volumetric Light"
          >
            <Box className="w-3 h-3 shrink-0" />
            <span>Cube Demo</span>
          </button>
        </div>
      </div>

      {/* Zone 2: Main View Panel Toggles (Desktop only; Destroyer Game Scene) */}
      {!isMobile && isGameScene && (
        <div className="flex items-center gap-1 bg-zinc-900/80 p-0.5 rounded-lg border border-zinc-800">
          {/* Outliner / Hierarchy Panel Toggle */}
          <button
            onClick={onToggleLeftPanel}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-all ${
              showLeftPanel
                ? 'bg-zinc-800 text-cyan-400 font-bold shadow-inner'
                : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60'
            }`}
            title="Toggle Hierarchy & Scene Outliner"
          >
            <Layers className="w-3.5 h-3.5" />
            <span className="hidden xs:inline">Outliner</span>
          </button>

          {/* System & Graphics Panel Toggle */}
          <button
            onClick={() => {
              if (showRightPanel && rightPanelTab === 'system') {
                onToggleRightPanel();
              } else {
                onSetRightPanelTab('system');
                if (!showRightPanel) onToggleRightPanel();
              }
            }}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-all ${
              showRightPanel && rightPanelTab === 'system'
                ? 'bg-cyan-500 text-zinc-950 font-bold shadow'
                : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60'
            }`}
            title="Toggle System, Lighting & Shader Controls"
          >
            <Cpu className="w-3.5 h-3.5" />
            <span className="hidden xs:inline">System & GPU</span>
          </button>

          {/* Inspector Panel Toggle */}
          <button
            onClick={() => {
              if (showRightPanel && rightPanelTab === 'inspector') {
                onToggleRightPanel();
              } else {
                onSetRightPanelTab('inspector');
                if (!showRightPanel) onToggleRightPanel();
              }
            }}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-all ${
              showRightPanel && rightPanelTab === 'inspector'
                ? 'bg-cyan-500 text-zinc-950 font-bold shadow'
                : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60'
            }`}
            title="Toggle Inspector & Entity Properties"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span className="hidden xs:inline">Inspector</span>
          </button>
        </div>
      )}

      {/* Zone 3: Quick Action & Live Telemetry */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {isGameScene && (
          <button
            onClick={onOpenFreeAssets}
            className="flex items-center gap-1 px-2 py-1 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded text-xs text-zinc-200 hover:text-white transition-colors whitespace-nowrap shrink-0"
            title="Physics Props, NPC Loader, & Verified CC0/CC-BY 3D Assets"
          >
            <Package className="w-3 h-3 text-emerald-400 shrink-0" />
            <span className="hidden md:inline">Assets &amp; Licenses</span>
            <span className="md:hidden">Assets</span>
          </button>
        )}

        {!isMobile && isGameScene && (
          <button
            onClick={onSpawnCube}
            className="hidden lg:flex items-center gap-1 px-2 py-1 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded text-xs text-zinc-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
            title="Spawn Moveable Crate in Front of Player"
          >
            <Plus className="w-3 h-3 text-cyan-400" />
            <span>Add Crate</span>
          </button>
        )}

        <PWAInstallButton />

        <button
          onClick={onResetCamera}
          className="flex items-center gap-1 px-2 py-1 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded text-xs text-zinc-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
          title="Reset Camera View"
        >
          <RotateCcw className="w-3 h-3 text-zinc-400" />
          <span className="hidden sm:inline">Reset Cam</span>
        </button>

        {!isMobile && typeof __APP_VERSION__ !== 'undefined' && (
          <span
            className="hidden xl:inline px-1.5 py-0.5 bg-zinc-900 text-zinc-400 border border-zinc-800 rounded text-[10px] font-mono"
            title="Dynamic App Cache Version"
          >
            v{__APP_VERSION__}
          </span>
        )}

        {!isMobile && isGameScene && subgroupsActive && (
          <span className="hidden xl:inline px-1.5 py-0.5 bg-cyan-950/80 text-cyan-400 border border-cyan-800/60 rounded text-[10px] font-mono">
            SUBGROUPS
          </span>
        )}

        {/* Live FPS Pill (Desktop only) */}
        {!isMobile && (
          <div className="flex items-center gap-1.5 px-2 py-0.5 bg-zinc-900 border border-zinc-800 rounded font-mono text-xs">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-zinc-300 font-semibold">{fps}</span>
            <span className="text-zinc-500 text-[10px]">FPS</span>
          </div>
        )}
      </div>
    </header>
  );
};
