import React, { useEffect, useRef, useState } from 'react';
import { FarmTile } from '@autofarm/simulation';
import { useGameStore } from '../store/useGameStore';
import { PixiFarmRenderer } from '../renderer/PixiFarmRenderer';

export const FarmCanvas: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pixiRendererRef = useRef<PixiFarmRenderer | null>(null);
  const [useWebGL, setUseWebGL] = useState(true);

  const gridSize = useGameStore((s) => s.gridSize);
  const tiles = useGameStore((s) => s.tiles);
  const drone = useGameStore((s) => s.drone);
  const ticks = useGameStore((s) => s.ticks);

  // Initialize Pixi renderer if WebGL is enabled
  useEffect(() => {
    if (!useWebGL) return;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    let isMounted = true;
    const renderer = new PixiFarmRenderer();
    pixiRendererRef.current = renderer;

    const w = container.clientWidth || 500;
    const h = container.clientHeight || 500;

    renderer.init(canvas, w, h).catch((err) => {
      console.warn('WebGL Pixi initialization fallback to 2D:', err);
      if (isMounted) setUseWebGL(false);
    });

    const handleResize = () => {
      if (container && renderer) {
        renderer.resize(container.clientWidth, container.clientHeight);
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      isMounted = false;
      window.removeEventListener('resize', handleResize);
      renderer.destroy();
      pixiRendererRef.current = null;
    };
  }, [useWebGL]);

  // Pixi render update loop
  useEffect(() => {
    if (!useWebGL || !pixiRendererRef.current) return;
    pixiRendererRef.current.render(gridSize, tiles, drone, ticks);
  }, [useWebGL, gridSize, tiles, drone, ticks]);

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
    const h = container.clientHeight || 500;

    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    ctx.save();
    ctx.scale(dpr, dpr);

    // 1. Background clear
    ctx.fillStyle = '#141e18';
    ctx.fillRect(0, 0, w, h);

    // 2. Tile grid math
    const maxGridPixel = Math.min(w - 40, h - 40);
    const tileSize = Math.max(32, Math.min(64, Math.floor(maxGridPixel / gridSize)));
    const totalGridWidth = gridSize * tileSize;
    const totalGridHeight = gridSize * tileSize;
    const startX = Math.floor((w - totalGridWidth) / 2);
    const startY = Math.floor((h - totalGridHeight) / 2);

    // 3. Render Tiles
    for (let y = 0; y < gridSize; y++) {
      for (let x = 0; x < gridSize; x++) {
        const tile: FarmTile | undefined = tiles[y]?.[x];
        const tileX = startX + x * tileSize;
        const tileY = startY + y * tileSize;

        // Base tile color
        let soilColor = '#243a2b';
        if (tile?.soil === 'tilled') soilColor = '#4a3323';
        if (tile?.soil === 'hydrated') soilColor = '#2f3b2d';

        ctx.fillStyle = soilColor;
        ctx.fillRect(tileX + 1, tileY + 1, tileSize - 2, tileSize - 2);

        // Grid border
        ctx.strokeStyle = '#1b2b20';
        ctx.lineWidth = 1;
        ctx.strokeRect(tileX + 0.5, tileY + 0.5, tileSize - 1, tileSize - 1);

        // Moisture dot
        if (tile && tile.moisture > 20) {
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.arc(tileX + tileSize - 6, tileY + 6, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }

        // Render Crop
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

    // 4. Render Drone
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

    // 5. Diurnal Day/Night overlay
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

  return (
    <div
      ref={containerRef}
      className="w-full h-full min-h-[300px] flex items-center justify-center bg-[var(--color-night)] rounded-lg overflow-hidden border border-[var(--color-border)] relative"
    >
      <canvas
        ref={canvasRef}
        className="block w-full h-full"
        tabIndex={0}
        aria-label="Interactive farm grid canvas showing drone, soil tiles, and crops"
      />
    </div>
  );
};
