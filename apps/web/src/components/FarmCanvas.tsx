import React, { useEffect, useRef, useState } from 'react';
import { FarmTile } from '@autofarm/simulation';
import { useGameStore } from '../store/useGameStore';
import { PixiFarmRenderer } from '../renderer/PixiFarmRenderer';

export const FarmCanvas: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pixiHostRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pixiRendererRef = useRef<PixiFarmRenderer | null>(null);
  const [useWebGL, setUseWebGL] = useState(true);
  const [isRendererReady, setIsRendererReady] = useState(false);

  const gridSize = useGameStore((s) => s.gridSize);
  const tiles = useGameStore((s) => s.tiles);
  const drone = useGameStore((s) => s.drone);
  const ticks = useGameStore((s) => s.ticks);

  // Initialize Pixi renderer if WebGL is enabled
  useEffect(() => {
    if (!useWebGL) return;
    const host = pixiHostRef.current;
    const container = containerRef.current;
    if (!host || !container) return;

    let isMounted = true;
    const renderer = new PixiFarmRenderer();
    pixiRendererRef.current = renderer;

    const w = container.clientWidth || 500;
    const h = container.clientHeight || 400;

    renderer
      .init(host, w, h)
      .then(() => {
        if (isMounted) {
          const state = useGameStore.getState();
          renderer.render(state.gridSize, state.tiles, state.drone, state.ticks);
          setIsRendererReady(true);
        }
      })
      .catch((err) => {
        console.warn('WebGL Pixi initialization fallback to 2D:', err);
        if (isMounted) setUseWebGL(false);
      });

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const { width, height } = entry.contentRect;
          if (width > 0 && height > 0) {
            renderer.resize(width, height);
            const state = useGameStore.getState();
            renderer.render(state.gridSize, state.tiles, state.drone, state.ticks);
          }
        }
      });
      observer.observe(container);
    }

    return () => {
      isMounted = false;
      setIsRendererReady(false);
      observer?.disconnect();
      renderer.destroy();
      pixiRendererRef.current = null;
    };
  }, [useWebGL]);

  // Pixi render update loop (runs after init resolves AND whenever state updates)
  useEffect(() => {
    if (!useWebGL || !isRendererReady || !pixiRendererRef.current) return;
    pixiRendererRef.current.render(gridSize, tiles, drone, ticks);
  }, [useWebGL, isRendererReady, gridSize, tiles, drone, ticks]);

  // Fallback 2D Canvas render (if WebGL unavailable or in test env)
  useEffect(() => {
    if (useWebGL) return;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = container.clientWidth || 500;
    const h = container.clientHeight || 400;

    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    ctx.save();
    ctx.scale(dpr, dpr);

    ctx.fillStyle = '#141e18';
    ctx.fillRect(0, 0, w, h);

    const maxGridPixel = Math.max(120, Math.min(w - 40, h - 40));
    const tileSize = Math.max(28, Math.min(84, Math.floor(maxGridPixel / Math.max(1, gridSize))));
    const totalGridWidth = gridSize * tileSize;
    const totalGridHeight = gridSize * tileSize;
    const startX = Math.floor((w - totalGridWidth) / 2);
    const startY = Math.floor((h - totalGridHeight) / 2);

    for (let y = 0; y < gridSize; y++) {
      for (let x = 0; x < gridSize; x++) {
        const tile: FarmTile | undefined = tiles[y]?.[x];
        const tileX = startX + x * tileSize;
        const tileY = startY + y * tileSize;

        let soilColor = '#2e4734';
        if (tile?.soil === 'tilled') soilColor = '#5a3e2b';
        if (tile?.soil === 'hydrated') soilColor = '#364335';

        ctx.fillStyle = soilColor;
        ctx.fillRect(tileX + 1, tileY + 1, tileSize - 2, tileSize - 2);

        ctx.strokeStyle = '#1f2f24';
        ctx.lineWidth = 1;
        ctx.strokeRect(tileX + 0.5, tileY + 0.5, tileSize - 1, tileSize - 1);

        if (tile && tile.moisture > 0) {
          const moistureH = Math.min(tileSize - 6, (tile.moisture / 100) * (tileSize - 6));
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(tileX + 3, tileY + tileSize - 3 - moistureH, 3, moistureH);
        }

        if (tile?.crop) {
          const crop = tile.crop;
          const centerX = tileX + tileSize / 2;
          const centerY = tileY + tileSize / 2;
          const scale = 0.35 + (crop.growth / 100) * 0.65;
          const cropRadius = (tileSize / 3) * scale;

          let cropColor = '#a8ce79';
          if (crop.type === 'hay') cropColor = crop.isMature ? '#f59e0b' : '#84cc16';
          if (crop.type === 'carrot') cropColor = crop.isMature ? '#f97316' : '#22c55e';
          if (crop.type === 'sunflower') cropColor = '#facc15';
          if (crop.type === 'pumpkin') cropColor = crop.isMature ? '#ea580c' : '#64748b';
          if (crop.type === 'treasure_maize') cropColor = '#eab308';
          if (crop.type === 'companion_herb') cropColor = '#a855f7';

          ctx.fillStyle = cropColor;
          ctx.beginPath();
          ctx.arc(centerX, centerY, cropRadius, 0, Math.PI * 2);
          ctx.fill();

          if (crop.isMature) {
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(centerX, centerY, cropRadius + 2.5, 0, Math.PI * 2);
            ctx.stroke();
          }

          if (crop.petalCount !== undefined) {
            ctx.fillStyle = '#000000';
            ctx.font = 'bold 10px monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(`${crop.petalCount}`, centerX, centerY);
          }
        }
      }
    }

    const droneCenterX = startX + drone.x * tileSize + tileSize / 2;
    const droneCenterY = startY + drone.y * tileSize + tileSize / 2;

    ctx.save();
    ctx.translate(droneCenterX, droneCenterY);

    let angle = 0;
    if (drone.facing === 'east') angle = Math.PI / 2;
    if (drone.facing === 'south') angle = Math.PI;
    if (drone.facing === 'west') angle = -Math.PI / 2;
    ctx.rotate(angle);

    ctx.fillStyle = '#0ea5e9';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(-17, -17, 6, 6);
    ctx.fillRect(11, -17, 6, 6);
    ctx.fillRect(-17, 11, 6, 6);
    ctx.fillRect(11, 11, 6, 6);

    ctx.fillStyle = '#f43f5e';
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(6, -6);
    ctx.lineTo(-6, -6);
    ctx.closePath();
    ctx.fill();

    ctx.restore();

    const cycleProgress = (ticks % 2400) / 2400;
    const nightFactor = Math.sin(cycleProgress * Math.PI * 2);
    if (nightFactor > 0.1) {
      ctx.fillStyle = `rgba(9, 15, 31, ${nightFactor * 0.35})`;
      ctx.fillRect(0, 0, w, h);
    } else if (nightFactor < -0.3) {
      ctx.fillStyle = `rgba(255, 140, 0, ${Math.abs(nightFactor) * 0.12})`;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.restore();
  }, [useWebGL, gridSize, tiles, drone, ticks]);

  const currentTile = tiles[drone.y]?.[drone.x];

  return (
    <div
      ref={containerRef}
      className="w-full h-full min-h-[280px] flex items-center justify-center bg-[#141e18] rounded-lg overflow-hidden border border-[var(--color-border)] relative"
    >
      {useWebGL ? (
        <div ref={pixiHostRef} className="w-full h-full" />
      ) : (
        <canvas
          ref={canvasRef}
          className="block w-full h-full"
          tabIndex={0}
          aria-label="Interactive farm grid canvas showing drone, soil tiles, and crops"
        />
      )}
      <div className="pointer-events-none absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between text-[11px] font-mono text-[#b2b7a8]">
        <span className="px-2 py-0.5 rounded bg-[#141e18]/85 border border-[#435848]/70 tabular-nums">
          Grid {gridSize}×{gridSize} · Drone ({drone.x}, {drone.y}) · {currentTile?.soil ?? 'grass'}
          {currentTile?.crop ? ` · ${currentTile.crop.type} ${Math.floor(currentTile.crop.growth)}%` : ''}
        </span>
        <span className="px-2 py-0.5 rounded bg-[#141e18]/85 border border-[#435848]/70">
          {useWebGL ? 'WebGL' : '2D'}
        </span>
      </div>
    </div>
  );
};
