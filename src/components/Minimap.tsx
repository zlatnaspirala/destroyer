import React, { useEffect, useRef, useState } from 'react';
import { Compass, Map as MapIcon } from 'lucide-react';
import { isMobileBrowser } from '../engine/DestroyerEngine';
import { MinimapSnapshot } from '../engine/core/Types';

interface MinimapProps {
  getSnapshot: () => MinimapSnapshot | null;
  currentDistrict: string;
  stadiumScoreHome: number;
  stadiumScoreAway: number;
  className?: string;
}

const AVENUES_Z = [-174, -104, -34, 34, 104, 174, 244];
const STREETS_X = [-224, -160, -96, -32, 30, 96, 160, 224, 288];

export const Minimap: React.FC<MinimapProps> = ({
  getSnapshot,
  currentDistrict,
  stadiumScoreHome,
  stadiumScoreAway,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [mode, setMode] = useState<'RADAR' | 'FULL'>('RADAR');
  const modeRef = useRef<'RADAR' | 'FULL'>('RADAR');
  modeRef.current = mode;

  useEffect(() => {
    let rafId = 0;
    const mobile = isMobileBrowser();
    const minDrawIntervalMs = mobile ? 100 : 40;
    let lastDrawTime = 0;
    let cachedConeGrad: CanvasGradient | null = null;
    let cachedConeScale = -1;
    let cachedFontPx = -1;
    let cachedFontStr = '';

    const renderFrame = (nowMs: number) => {
      if (nowMs - lastDrawTime < minDrawIntervalMs) {
        rafId = requestAnimationFrame(renderFrame);
        return;
      }
      lastDrawTime = nowMs;

      const canvas = canvasRef.current;
      const snap = getSnapshot();
      if (canvas && snap) {
        const rect = canvas.getBoundingClientRect();
        const cssW = Math.max(120, Math.round(rect.width || 168));
        const cssH = Math.max(120, Math.round(rect.height || 168));
        const dpr = mobile ? 1 : Math.min(window.devicePixelRatio || 1, 2);
        const targetW = Math.round(cssW * dpr);
        const targetH = Math.round(cssH * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
          cachedConeGrad = null;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);

          const isFull = modeRef.current === 'FULL';

          // Background base
          ctx.fillStyle = snap.policeAlertActive && Math.floor(nowMs * 0.008) % 2 === 0 ? '#121521' : '#0b0e14';
          ctx.fillRect(0, 0, cssW, cssH);

          // Set world -> canvas transform
          let scale = 1;
          ctx.save();
          if (isFull) {
            // Cover X: [-252..412] (664m), Z: [-254..266] (520m)
            const worldMinX = -252;
            const worldMaxX = 412;
            const worldMinZ = -254;
            const worldMaxZ = 266;
            const pad = 6;
            const sx = (cssW - pad * 2) / (worldMaxX - worldMinX);
            const sz = (cssH - pad * 2) / (worldMaxZ - worldMinZ);
            scale = Math.min(sx, sz);
            const midX = (worldMinX + worldMaxX) * 0.5;
            const midZ = (worldMinZ + worldMaxZ) * 0.5;
            ctx.translate(cssW * 0.5, cssH * 0.5);
            ctx.scale(scale, scale);
            ctx.translate(-midX, -midZ);
          } else {
            // Rotating radar centered on player, facing camera heading (-Z forward on screen)
            scale = cssW / 188;
            ctx.translate(cssW * 0.5, cssH * 0.54);
            ctx.scale(scale, scale);
            ctx.rotate(snap.camTheta);
            ctx.translate(-snap.playerX, -snap.playerZ);
          }

          // 1. District Terrain Zones (Parks, Cemetery, Luna Park, Stadium, Prison)
          for (let i = 0; i < snap.landmarks.length; i++) {
            const lm = snap.landmarks[i];
            const x0 = lm.x - lm.halfW;
            const z0 = lm.z - lm.halfD;
            const w = lm.halfW * 2;
            const d = lm.halfD * 2;
            if (lm.kind === 'park') {
              ctx.fillStyle = 'rgba(22, 163, 74, 0.34)';
              ctx.strokeStyle = 'rgba(74, 222, 128, 0.55)';
              ctx.lineWidth = 1.1 / scale;
              ctx.fillRect(x0, z0, w, d);
              ctx.strokeRect(x0, z0, w, d);
            } else if (lm.kind === 'cemetery') {
              ctx.fillStyle = 'rgba(71, 85, 105, 0.42)';
              ctx.strokeStyle = 'rgba(148, 163, 184, 0.6)';
              ctx.lineWidth = 1.1 / scale;
              ctx.fillRect(x0, z0, w, d);
              ctx.strokeRect(x0, z0, w, d);
            } else if (lm.kind === 'lunapark') {
              ctx.fillStyle = 'rgba(217, 70, 239, 0.22)';
              ctx.strokeStyle = 'rgba(232, 121, 249, 0.72)';
              ctx.lineWidth = 1.25 / scale;
              ctx.fillRect(x0, z0, w, d);
              ctx.strokeRect(x0, z0, w, d);
            } else if (lm.kind === 'stadium') {
              ctx.fillStyle = 'rgba(30, 41, 59, 0.9)';
              ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
              ctx.lineWidth = 1.4 / scale;
              ctx.fillRect(x0, z0, w, d);
              ctx.strokeRect(x0, z0, w, d);

              // Emerald pitch & white chalk pitch markings
              const pw = 64;
              const pd = 92;
              ctx.fillStyle = 'rgba(16, 185, 129, 0.55)';
              ctx.fillRect(lm.x - pw * 0.5, lm.z - pd * 0.5, pw, pd);
              ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
              ctx.lineWidth = 0.9 / scale;
              ctx.strokeRect(lm.x - pw * 0.5, lm.z - pd * 0.5, pw, pd);
              ctx.beginPath();
              ctx.moveTo(lm.x - pw * 0.5, lm.z);
              ctx.lineTo(lm.x + pw * 0.5, lm.z);
              ctx.stroke();
              ctx.beginPath();
              ctx.arc(lm.x, lm.z, 9.15, 0, Math.PI * 2);
              ctx.stroke();
            } else if (lm.kind === 'prison') {
              ctx.fillStyle = 'rgba(127, 29, 29, 0.42)';
              ctx.strokeStyle = 'rgba(248, 113, 113, 0.7)';
              ctx.lineWidth = 1.2 / scale;
              ctx.fillRect(x0, z0, w, d);
              ctx.strokeRect(x0, z0, w, d);
            } else if (lm.kind === 'police') {
              ctx.fillStyle = 'rgba(14, 165, 233, 0.36)';
              ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
              ctx.lineWidth = 1.2 / scale;
              ctx.fillRect(x0, z0, w, d);
              ctx.strokeRect(x0, z0, w, d);
            } else if (lm.kind === 'gunshop') {
              ctx.fillStyle = 'rgba(245, 158, 11, 0.36)';
              ctx.fillRect(x0, z0, w, d);
            } else if (lm.kind === 'tower') {
              ctx.fillStyle = 'rgba(51, 65, 85, 0.72)';
              ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
              ctx.lineWidth = 0.9 / scale;
              ctx.fillRect(x0, z0, w, d);
              ctx.strokeRect(x0, z0, w, d);
            }
          }

          // 2. 7 x 9 Road Grid + Prison Spur + Stadium Driveway
          ctx.strokeStyle = '#2c3545';
          ctx.lineWidth = 10.5;
          ctx.lineCap = 'square';
          ctx.beginPath();
          for (let a = 0; a < AVENUES_Z.length; a++) {
            const az = AVENUES_Z[a];
            ctx.moveTo(-234, az);
            ctx.lineTo(298, az);
          }
          for (let s = 0; s < STREETS_X.length; s++) {
            const sx = STREETS_X[s];
            ctx.moveTo(sx, -184);
            ctx.lineTo(sx, 254);
          }
          // Prison Access Highway
          ctx.moveTo(-32, -214);
          ctx.lineTo(-32, -174);
          // Stadium Drive-In Entrance Road
          ctx.moveTo(288, 68);
          ctx.lineTo(324, 68);
          ctx.stroke();

          // Road center divider lines
          ctx.strokeStyle = 'rgba(250, 204, 21, 0.35)';
          ctx.lineWidth = 0.85 / scale;
          ctx.beginPath();
          for (let a = 0; a < AVENUES_Z.length; a++) {
            const az = AVENUES_Z[a];
            ctx.moveTo(-230, az);
            ctx.lineTo(294, az);
          }
          for (let s = 0; s < STREETS_X.length; s++) {
            const sx = STREETS_X[s];
            ctx.moveTo(sx, -180);
            ctx.lineTo(sx, 250);
          }
          ctx.moveTo(288, 68);
          ctx.lineTo(318, 68);
          ctx.stroke();

          // 3. Landmark Labels (upright in world or inverse-rotated in radar; culled outside radar radius)
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const fontPx = Math.round(Math.max(7.5, Math.min(10, (isFull ? 8.5 : 9) / scale)) * 10) * 0.1;
          if (fontPx !== cachedFontPx) {
            cachedFontPx = fontPx;
            cachedFontStr = `700 ${fontPx}px ui-monospace, SFMono-Regular, monospace`;
          }
          ctx.font = cachedFontStr;
          const radarLabelCutoffSq = 135 * 135;
          for (let i = 0; i < snap.landmarks.length; i++) {
            const lm = snap.landmarks[i];
            if (!isFull) {
              const dx = lm.x - snap.playerX;
              const dz = lm.z - snap.playerZ;
              if (dx * dx + dz * dz > radarLabelCutoffSq) continue;
            }
            ctx.save();
            ctx.translate(lm.x, lm.z);
            if (!isFull) ctx.rotate(-snap.camTheta);
            ctx.fillStyle =
              lm.kind === 'stadium'
                ? '#67e8f9'
                : lm.kind === 'lunapark'
                ? '#f0abfc'
                : lm.kind === 'park'
                ? '#86efac'
                : lm.kind === 'police'
                ? '#38bdf8'
                : lm.kind === 'prison'
                ? '#fca5a5'
                : lm.kind === 'gunshop'
                ? '#fcd34d'
                : '#cbd5e1';
            ctx.fillText(lm.label, 0, 0);
            ctx.restore();
          }

          // 4. Soccer Ball on Stadium Pitch
          const ballR = Math.max(2.2 / scale, 1.5);
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 0.8 / scale;
          ctx.beginPath();
          ctx.arc(snap.ballX, snap.ballZ, ballR, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          // 5. Moving & Parked Vehicles
          const alertPhase = Math.floor(nowMs * 0.012) % 2 === 0;
          for (let i = 0; i < snap.vehicles.length; i++) {
            const v = snap.vehicles[i];
            if (v.kind === 'police') {
              ctx.fillStyle = v.activeAlert ? (alertPhase ? '#ef4444' : '#38bdf8') : '#0ea5e9';
              const r = (v.activeAlert ? 3.2 : 2.5) / scale;
              ctx.fillRect(v.x - r, v.z - r, r * 2, r * 2);
            } else if (v.kind === 'traffic') {
              ctx.fillStyle = '#facc15';
              const r = 2.0 / scale;
              ctx.beginPath();
              ctx.arc(v.x, v.z, r, 0, Math.PI * 2);
              ctx.fill();
            } else {
              ctx.fillStyle = 'rgba(148, 163, 184, 0.7)';
              const r = 1.65 / scale;
              ctx.fillRect(v.x - r, v.z - r, r * 2, r * 2);
            }
          }

          // 6. Player Marker + View Cone
          ctx.save();
          ctx.translate(snap.playerX, snap.playerZ);

          // Camera FOV wedge (-Z forward at theta=0; world theta increases CW around +Y -> screen rotate -camTheta)
          ctx.save();
          ctx.rotate(-snap.camTheta);
          if (!cachedConeGrad || Math.abs(scale - cachedConeScale) > 1e-4) {
            cachedConeScale = scale;
            cachedConeGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, 26 / scale);
            cachedConeGrad.addColorStop(0, 'rgba(34, 211, 238, 0.28)');
            cachedConeGrad.addColorStop(1, 'rgba(34, 211, 238, 0.0)');
          }
          ctx.fillStyle = cachedConeGrad;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.arc(0, 0, 26 / scale, -Math.PI * 0.5 - 0.42, -Math.PI * 0.5 + 0.42);
          ctx.closePath();
          ctx.fill();
          ctx.restore();

          // Player facing triangle (in world coords: rotationY=0 faces +Z, Math.PI faces -Z; fwd vector = (sin, cos))
          const pScreenAngle = Math.atan2(Math.sin(snap.playerRotY), -Math.cos(snap.playerRotY));
          ctx.rotate(pScreenAngle);
          const tip = 5.6 / scale;
          const tail = 3.8 / scale;
          const wing = 3.6 / scale;
          ctx.fillStyle = snap.isDriving ? '#fbbf24' : '#22d3ee';
          ctx.strokeStyle = '#09090b';
          ctx.lineWidth = 1.2 / scale;
          ctx.beginPath();
          ctx.moveTo(0, -tip);
          ctx.lineTo(wing, tail);
          ctx.lineTo(0, tail * 0.45);
          ctx.lineTo(-wing, tail);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();

          ctx.restore(); // end world transform

          // Radar Compass Ring North Badge (in RADAR mode)
          if (!isFull) {
            const nAngle = -Math.PI * 0.5 + snap.camTheta;
            const ringR = Math.min(cssW, cssH) * 0.42;
            const nx = cssW * 0.5 + Math.cos(nAngle) * ringR;
            const ny = cssH * 0.54 + Math.sin(nAngle) * ringR;
            ctx.fillStyle = '#09090b';
            ctx.strokeStyle = '#ef4444';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(nx, ny, 7, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#fca5a5';
            ctx.font = '700 8px ui-monospace, SFMono-Regular, monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('N', nx, ny + 0.5);
          }

          ctx.restore(); // end dpr scale
        }
      }
      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [getSnapshot]);

  const showStadiumScore =
    currentDistrict === 'Metro Arena Stadium' || stadiumScoreHome > 0 || stadiumScoreAway > 0;
  const isMobile = isMobileBrowser();

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      className={`w-40 sm:w-48 border border-zinc-700/80 rounded-lg shadow-2xl overflow-hidden select-none pointer-events-auto ${
        isMobile ? 'bg-zinc-950/95' : 'bg-zinc-950/90 backdrop-blur-md'
      } ${className}`}
    >
      {/* Header: District + Radar/Map Mode Toggle */}
      <div className="px-2 py-1 border-b border-zinc-800/80 flex items-center justify-between gap-1 bg-zinc-900/70">
        <span
          className="text-[10px] font-mono font-bold text-cyan-300 truncate max-w-[105px]"
          title={currentDistrict}
        >
          {currentDistrict}
        </span>
        <button
          type="button"
          onClick={() => setMode((m) => (m === 'RADAR' ? 'FULL' : 'RADAR'))}
          className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-600/80 text-[9px] font-mono font-bold text-zinc-200 transition-colors"
          title="Switch between Radar (Heading-Up) and Full City Map"
        >
          {mode === 'RADAR' ? (
            <>
              <Compass className="w-2.5 h-2.5 text-cyan-400" />
              <span>RADAR</span>
            </>
          ) : (
            <>
              <MapIcon className="w-2.5 h-2.5 text-emerald-400" />
              <span>MAP</span>
            </>
          )}
        </button>
      </div>

      {/* Tactical Canvas */}
      <div className="relative w-full h-36 sm:h-40">
        <canvas ref={canvasRef} className="w-full h-full block" />
      </div>

      {/* Live Stadium Scoreboard Row */}
      {showStadiumScore && (
        <div className="px-2 py-1 border-t border-zinc-800/80 bg-zinc-900/85 flex items-center justify-between text-[10px] font-mono font-bold">
          <span className="text-rose-400">HOME {stadiumScoreHome}</span>
          <span className="text-zinc-500">VS</span>
          <span className="text-sky-400">{stadiumScoreAway} AWAY</span>
        </div>
      )}
    </div>
  );
};
