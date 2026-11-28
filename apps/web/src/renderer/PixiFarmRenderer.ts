import { Application, Container, Graphics, Text, TextStyle } from 'pixi.js';
import { FarmTile } from '@autofarm/simulation';

interface Particle {
  g: Graphics;
  x: number;
  y: number;
  vx: number;
  vy: number;
  alpha: number;
  life: number;
  color: number;
}

export class PixiFarmRenderer {
  private app: Application | null = null;
  private container: Container | null = null;
  private tileLayer: Container | null = null;
  private cropLayer: Container | null = null;
  private droneLayer: Container | null = null;
  private tileGraphics: Map<string, Graphics> = new Map();
  private droneGraphic: Container | null = null;
  private cropGraphics: Map<string, Container> = new Map();
  private particles: Particle[] = [];
  private particleContainer: Container | null = null;
  private ambientSkyOverlay: Graphics | null = null;
  private tileSize = 64;
  private lastGridSize = 0;

  private targetDroneX: number | null = null;
  private targetDroneY: number | null = null;
  private targetDroneRotation = 0;

  private isInitialized = false;
  private isDestroyed = false;

  public async init(containerEl: HTMLElement, width: number, height: number): Promise<void> {
    this.isDestroyed = false;
    const app = new Application();
    await app.init({
      width: Math.max(100, width),
      height: Math.max(100, height),
      backgroundColor: 0x141e18,
      resolution: window.devicePixelRatio || 1,
      autoDensity: true,
      antialias: true,
    });

    if (this.isDestroyed) {
      try {
        app.destroy(true, { children: true });
      } catch {
        // ignore
      }
      return;
    }

    app.canvas.style.display = 'block';
    app.canvas.style.width = '100%';
    app.canvas.style.height = '100%';
    app.canvas.tabIndex = 0;
    app.canvas.setAttribute('aria-label', 'Interactive farm grid canvas showing drone, soil tiles, and crops');
    containerEl.innerHTML = '';
    containerEl.appendChild(app.canvas);

    this.app = app;
    this.isInitialized = true;

    this.container = new Container();
    this.tileLayer = new Container();
    this.cropLayer = new Container();
    this.droneLayer = new Container();
    this.container.addChild(this.tileLayer);
    this.container.addChild(this.cropLayer);
    this.container.addChild(this.droneLayer);
    this.app.stage.addChild(this.container);

    this.particleContainer = new Container();
    this.app.stage.addChild(this.particleContainer);

    this.ambientSkyOverlay = new Graphics();
    this.app.stage.addChild(this.ambientSkyOverlay);

    // Pixi Ticker for fluid particles and 60fps drone interpolation
    this.app.ticker.add((ticker) => {
      this.updateParticles(ticker.deltaTime);
      this.updateDroneInterpolation(ticker.deltaTime);
    });
  }

  public resize(width: number, height: number): void {
    if (this.app && width > 0 && height > 0) {
      this.app.renderer.resize(width, height);
    }
  }

  private updateDroneInterpolation(delta: number): void {
    if (!this.droneGraphic || this.targetDroneX === null || this.targetDroneY === null) return;
    const factor = Math.min(1, 0.35 * delta);
    this.droneGraphic.x += (this.targetDroneX - this.droneGraphic.x) * factor;
    this.droneGraphic.y += (this.targetDroneY - this.droneGraphic.y) * factor;

    if (Math.abs(this.droneGraphic.x - this.targetDroneX) < 0.5) {
      this.droneGraphic.x = this.targetDroneX;
    }
    if (Math.abs(this.droneGraphic.y - this.targetDroneY) < 0.5) {
      this.droneGraphic.y = this.targetDroneY;
    }
    this.droneGraphic.rotation = this.targetDroneRotation;
  }

  /**
   * Spawn particle burst on harvest or action
   */
  public spawnBurst(x: number, y: number, color: number = 0xf59e0b, count: number = 10): void {
    if (!this.particleContainer || !this.container) return;

    const worldX = this.container.x + x * this.tileSize + this.tileSize / 2;
    const worldY = this.container.y + y * this.tileSize + this.tileSize / 2;

    for (let i = 0; i < count; i++) {
      const g = new Graphics();
      g.circle(0, 0, 3 + Math.random() * 2);
      g.fill(color);
      this.particleContainer.addChild(g);

      const angle = Math.random() * Math.PI * 2;
      const speed = 1.5 + Math.random() * 3.5;

      this.particles.push({
        g,
        x: worldX,
        y: worldY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.5,
        alpha: 1.0,
        life: 1.0,
        color,
      });
    }
  }

  private updateParticles(delta: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      if (!p) continue;
      p.x += p.vx * delta;
      p.y += p.vy * delta;
      p.vy += 0.1 * delta;
      p.life -= 0.03 * delta;
      p.alpha = Math.max(0, p.life);

      p.g.x = p.x;
      p.g.y = p.y;
      p.g.alpha = p.alpha;

      if (p.life <= 0) {
        p.g.destroy();
        this.particles.splice(i, 1);
      }
    }
  }

  public render(
    gridSize: number,
    tiles: FarmTile[][],
    droneState: { x: number; y: number; facing: string },
    currentTick: number
  ): void {
    this.renderFarm(gridSize, tiles, droneState, currentTick);
  }

  public renderFarm(
    gridSize: number,
    tiles: FarmTile[][],
    droneState: { x: number; y: number; facing: string },
    currentTick: number
  ): void {
    if (!this.container || !this.tileLayer || !this.cropLayer || !this.droneLayer || !this.app) return;

    // Clear stale graphics when gridSize changes
    if (this.lastGridSize !== gridSize) {
      this.tileGraphics.forEach((g) => g.destroy());
      this.tileGraphics.clear();
      this.cropGraphics.forEach((c) => c.destroy({ children: true }));
      this.cropGraphics.clear();
      this.lastGridSize = gridSize;
      this.targetDroneX = null;
      this.targetDroneY = null;
    }

    // Dynamic tile sizing so any grid fits cleanly in viewport
    const screenW = this.app.screen.width;
    const screenH = this.app.screen.height;
    const maxGridPixel = Math.max(120, Math.min(screenW - 40, screenH - 40));
    this.tileSize = Math.max(28, Math.min(84, Math.floor(maxGridPixel / Math.max(1, gridSize))));

    // Center the grid inside the canvas
    const gridPixelWidth = gridSize * this.tileSize;
    const gridPixelHeight = gridSize * this.tileSize;
    const offsetX = Math.floor((screenW - gridPixelWidth) / 2);
    const offsetY = Math.floor((screenH - gridPixelHeight) / 2);

    this.container.x = offsetX;
    this.container.y = offsetY;

    // Ambient day/night tint overlay tied to ticks (cycle every 2400 ticks)
    if (this.ambientSkyOverlay) {
      this.ambientSkyOverlay.clear();
      const cycleProgress = (currentTick % 2400) / 2400;
      const nightFactor = Math.sin(cycleProgress * Math.PI * 2);
      if (nightFactor > 0.1) {
        this.ambientSkyOverlay.rect(0, 0, screenW, screenH);
        this.ambientSkyOverlay.fill({ color: 0x090f1f, alpha: nightFactor * 0.35 });
      } else if (nightFactor < -0.3) {
        this.ambientSkyOverlay.rect(0, 0, screenW, screenH);
        this.ambientSkyOverlay.fill({ color: 0xff8c00, alpha: Math.abs(nightFactor) * 0.12 });
      }
    }

    // Render Tiles & Crops
    for (let y = 0; y < gridSize; y++) {
      for (let x = 0; x < gridSize; x++) {
        const key = `${x},${y}`;
        const tile = tiles[y]?.[x];
        if (!tile) continue;

        let g = this.tileGraphics.get(key);
        if (!g) {
          g = new Graphics();
          this.tileLayer.addChild(g);
          this.tileGraphics.set(key, g);
        }

        g.clear();

        let color = 0x2e4734; // Deep pasture grass
        if (tile.soil === 'tilled') color = 0x5a3e2b; // Rich tilled loam
        if (tile.soil === 'hydrated') color = 0x364335; // Wet nutrient-rich soil

        g.roundRect(x * this.tileSize, y * this.tileSize, this.tileSize - 2, this.tileSize - 2, 6);
        g.fill(color);
        g.stroke({ width: 1, color: 0x1f2f24 });

        // Moisture indicator strip
        if (tile.moisture > 0) {
          const moistureH = Math.min(this.tileSize - 6, (tile.moisture / 100) * (this.tileSize - 6));
          g.roundRect(
            x * this.tileSize + 3,
            y * this.tileSize + this.tileSize - 3 - moistureH,
            3,
            moistureH,
            1.5
          );
          g.fill(0x38bdf8);
        }

        // Render Crops
        let cropContainer = this.cropGraphics.get(key);
        if (!cropContainer) {
          cropContainer = new Container();
          this.cropLayer.addChild(cropContainer);
          this.cropGraphics.set(key, cropContainer);
        }
        cropContainer.removeChildren();

        if (tile.crop) {
          const cropG = new Graphics();
          const centerX = x * this.tileSize + this.tileSize / 2;
          const centerY = y * this.tileSize + this.tileSize / 2;
          const scale = 0.35 + (tile.crop.growth / 100) * 0.65;

          let cropColor = 0xa8ce79;
          if (tile.crop.type === 'hay') cropColor = tile.crop.isMature ? 0xf59e0b : 0x84cc16;
          if (tile.crop.type === 'carrot') cropColor = tile.crop.isMature ? 0xf97316 : 0x22c55e;
          if (tile.crop.type === 'sunflower') cropColor = 0xfacc15;
          if (tile.crop.type === 'pumpkin') cropColor = tile.crop.isMature ? 0xea580c : 0x64748b;
          if (tile.crop.type === 'treasure_maize') cropColor = 0xeab308;
          if (tile.crop.type === 'companion_herb') cropColor = 0xa855f7;

          cropG.circle(centerX, centerY, (this.tileSize / 3) * scale);
          cropG.fill(cropColor);

          if (tile.crop.isMature) {
            cropG.circle(centerX, centerY, (this.tileSize / 3) * scale + 3);
            cropG.stroke({ width: 2, color: 0xffffff, alpha: 0.85 });
          }

          cropContainer.addChild(cropG);

          if (tile.crop.petalCount !== undefined) {
            const text = new Text({
              text: `${tile.crop.petalCount}`,
              style: new TextStyle({
                fontFamily: 'monospace',
                fontSize: 10,
                fill: 0x000000,
                fontWeight: 'bold',
              }),
            });
            text.x = centerX - 4;
            text.y = centerY - 5;
            cropContainer.addChild(text);
          }
        }
      }
    }

    // Render Drone on dedicated top layer
    if (!this.droneGraphic) {
      this.droneGraphic = new Container();
      const droneBody = new Graphics();
      droneBody.circle(0, 0, 14);
      droneBody.fill(0x0ea5e9);
      droneBody.stroke({ width: 2.5, color: 0xffffff });

      droneBody.roundRect(-19, -19, 6, 6, 2);
      droneBody.roundRect(13, -19, 6, 6, 2);
      droneBody.roundRect(-19, 13, 6, 6, 2);
      droneBody.roundRect(13, 13, 6, 6, 2);
      droneBody.fill(0xf1f5f9);

      droneBody.poly([0, -15, 6, -6, -6, -6]);
      droneBody.fill(0xf43f5e);

      this.droneGraphic.addChild(droneBody);
      this.droneLayer.addChild(this.droneGraphic);
    }

    const targetX = droneState.x * this.tileSize + this.tileSize / 2;
    const targetY = droneState.y * this.tileSize + this.tileSize / 2;

    if (this.targetDroneX === null || this.targetDroneY === null) {
      this.droneGraphic.x = targetX;
      this.droneGraphic.y = targetY;
    }
    this.targetDroneX = targetX;
    this.targetDroneY = targetY;

    if (droneState.facing === 'north') this.targetDroneRotation = 0;
    if (droneState.facing === 'east') this.targetDroneRotation = Math.PI / 2;
    if (droneState.facing === 'south') this.targetDroneRotation = Math.PI;
    if (droneState.facing === 'west') this.targetDroneRotation = -Math.PI / 2;
    this.droneGraphic.rotation = this.targetDroneRotation;

    this.app.render();
  }

  public destroy(): void {
    this.isDestroyed = true;
    if (this.app) {
      if (this.isInitialized) {
        try {
          if (this.app.canvas && this.app.canvas.parentElement) {
            this.app.canvas.parentElement.removeChild(this.app.canvas);
          }
          this.app.destroy(true, { children: true });
        } catch (e) {
          console.warn('Pixi app destroy error:', e);
        }
      }
      this.app = null;
      this.isInitialized = false;
    }
  }
}
