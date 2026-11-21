import {
  Lexer,
  Parser,
  Interpreter,
  ExecutionYield,
  FeatureGate,
  LanguageFeature,
  SeededRNG,
} from '@autofarm/interpreter';
import { FarmGrid } from './farm.js';
import { Drone } from './drone.js';
import { Direction, CropType } from './api-spec.js';

export interface ReplayAction {
  tick: number;
  action: string;
  args: unknown[];
  drone: { x: number; y: number; facing: Direction };
}

export interface SimulationResult {
  ticks: number;
  instructions: number;
  inventory: Record<string, number>;
  prints: string[];
  replay: {
    seed: number;
    initialGridSize: number;
    actions: ReplayAction[];
    finalTicks: number;
  };
  gridSnapshot: unknown;
}

export interface SimulationConfig {
  gridSize?: number;
  seed?: number;
  unlockedFeatures?: LanguageFeature[];
  unlockedCommands?: string[];
  maxTicks?: number;
}

export class SimulationEngine {
  public farm: FarmGrid;
  public drone: Drone;
  private rng: SeededRNG;
  private replayActions: ReplayAction[] = [];

  constructor(public config: SimulationConfig = {}) {
    const seed = config.seed ?? 1337;
    const size = config.gridSize ?? 3;
    this.rng = new SeededRNG(seed);
    this.farm = new FarmGrid(size, this.rng);
    this.drone = new Drone(0, 0);
  }

  public createHostContext(interpreterGetter: () => Interpreter): Record<string, unknown> {
    const allowed = this.config.unlockedCommands ? new Set(this.config.unlockedCommands) : null;
    const isCmdAllowed = (name: string) => !allowed || allowed.has(name);

    const fullContext: Record<string, unknown> = {
      move: (dir: string) => {
        if (!isCmdAllowed('move')) {
          throw new Error("Command 'move' is locked. Research it in the Tech Tree or advance missions.");
        }
        const direction = dir as Direction;
        const ok = this.drone.move(direction, this.farm.size);
        const interp = interpreterGetter();
        this.farm.advanceTicks(200);
        this.replayActions.push({
          tick: interp.getTicks(),
          action: 'move',
          args: [dir],
          drone: { x: this.drone.x, y: this.drone.y, facing: this.drone.facing },
        });
        return ok;
      },
      plant: (cropName: string) => {
        if (!isCmdAllowed('plant')) {
          throw new Error("Command 'plant' is locked. Research it in the Tech Tree or advance missions.");
        }
        const ok = this.farm.plant(this.drone.x, this.drone.y, cropName as CropType);
        const interp = interpreterGetter();
        this.farm.advanceTicks(200);
        this.replayActions.push({
          tick: interp.getTicks(),
          action: 'plant',
          args: [cropName],
          drone: { x: this.drone.x, y: this.drone.y, facing: this.drone.facing },
        });
        return ok;
      },
      harvest: () => {
        if (!isCmdAllowed('harvest')) {
          throw new Error("Command 'harvest' is locked. Research it in the Tech Tree or advance missions.");
        }
        const result = this.farm.harvest(this.drone.x, this.drone.y);
        const interp = interpreterGetter();
        this.farm.advanceTicks(200);
        if (result) {
          this.drone.addInventory(result.type, result.yieldCount);
        }
        this.replayActions.push({
          tick: interp.getTicks(),
          action: 'harvest',
          args: [],
          drone: { x: this.drone.x, y: this.drone.y, facing: this.drone.facing },
        });
        return result !== null;
      },
      water: () => {
        if (!isCmdAllowed('water')) {
          throw new Error("Command 'water' is locked. Research it in the Tech Tree or advance missions.");
        }
        const ok = this.farm.water(this.drone.x, this.drone.y);
        const interp = interpreterGetter();
        this.farm.advanceTicks(150);
        this.replayActions.push({
          tick: interp.getTicks(),
          action: 'water',
          args: [],
          drone: { x: this.drone.x, y: this.drone.y, facing: this.drone.facing },
        });
        return ok;
      },
      till: () => {
        if (!isCmdAllowed('till')) {
          throw new Error("Command 'till' is locked. Research it in the Tech Tree or advance missions.");
        }
        const ok = this.farm.till(this.drone.x, this.drone.y);
        const interp = interpreterGetter();
        this.farm.advanceTicks(150);
        this.replayActions.push({
          tick: interp.getTicks(),
          action: 'till',
          args: [],
          drone: { x: this.drone.x, y: this.drone.y, facing: this.drone.facing },
        });
        return ok;
      },
      get_tile_type: () => {
        if (!isCmdAllowed('get_tile_type')) {
          throw new Error("Command 'get_tile_type' is locked.");
        }
        const tile = this.farm.getTile(this.drone.x, this.drone.y);
        return tile.soil;
      },
      get_crop_state: () => {
        if (!isCmdAllowed('get_crop_state')) {
          throw new Error("Command 'get_crop_state' is locked.");
        }
        const tile = this.farm.getTile(this.drone.x, this.drone.y);
        if (!tile.crop) return null;
        return {
          type: tile.crop.type,
          growth: Math.floor(tile.crop.growth),
          stage: tile.crop.stage,
          is_mature: tile.crop.isMature,
          petals: tile.crop.petalCount,
        };
      },
      get_position: () => {
        if (!isCmdAllowed('get_position')) {
          throw new Error("Command 'get_position' is locked.");
        }
        return [this.drone.x, this.drone.y];
      },
      can_harvest: () => {
        if (!isCmdAllowed('can_harvest')) {
          throw new Error("Command 'can_harvest' is locked.");
        }
        const tile = this.farm.getTile(this.drone.x, this.drone.y);
        return tile.crop !== null && tile.crop.isMature;
      },
      measure: () => {
        if (!isCmdAllowed('measure')) {
          throw new Error("Command 'measure' is locked.");
        }
        const tile = this.farm.getTile(this.drone.x, this.drone.y);
        if (tile.crop && tile.crop.petalCount !== undefined) {
          return tile.crop.petalCount;
        }
        return 0;
      },
      swap: (dir: string) => {
        if (!isCmdAllowed('swap')) {
          throw new Error("Command 'swap' is locked.");
        }
        const ok = this.farm.swap(this.drone.x, this.drone.y, dir as Direction);
        const interp = interpreterGetter();
        this.farm.advanceTicks(250);
        this.replayActions.push({
          tick: interp.getTicks(),
          action: 'swap',
          args: [dir],
          drone: { x: this.drone.x, y: this.drone.y, facing: this.drone.facing },
        });
        return ok;
      },
      get_farm_size: () => {
        return this.farm.size;
      },
    };

    return fullContext;
  }

  public *createSteppableExecution(code: string): Generator<ExecutionYield, SimulationResult, void> {
    let interpreterRef: Interpreter | null = null;
    const hostContext = this.createHostContext(() => {
      if (!interpreterRef) throw new Error('Interpreter not initialized');
      return interpreterRef;
    });

    const lexer = new Lexer(code);
    const tokens = lexer.tokenize();
    const parser = new Parser(tokens);
    const ast = parser.parse();

    const featureGate = new FeatureGate(this.config.unlockedFeatures);
    const interpreter = new Interpreter({
      seed: this.config.seed ?? 1337,
      maxTicks: this.config.maxTicks ?? 2_000_000,
      featureGate,
      hostContext,
    });
    interpreterRef = interpreter;

    const generator = interpreter.run(ast);
    for (const step of generator) {
      yield step;
    }

    return {
      ticks: interpreter.getTicks(),
      instructions: interpreter.getInstructionCount(),
      inventory: this.drone.getState().inventory,
      prints: interpreter.getPrints(),
      replay: {
        seed: this.config.seed ?? 1337,
        initialGridSize: this.farm.size,
        actions: this.replayActions,
        finalTicks: interpreter.getTicks(),
      },
      gridSnapshot: this.farm.toJSON(),
    };
  }

  public execute(code: string): SimulationResult {
    let interpreterRef: Interpreter | null = null;
    const hostContext = this.createHostContext(() => {
      if (!interpreterRef) throw new Error('Interpreter not initialized');
      return interpreterRef;
    });

    const lexer = new Lexer(code);
    const tokens = lexer.tokenize();
    const parser = new Parser(tokens);
    const ast = parser.parse();

    const featureGate = new FeatureGate(this.config.unlockedFeatures);
    const interpreter = new Interpreter({
      seed: this.config.seed ?? 1337,
      maxTicks: this.config.maxTicks ?? 2_000_000,
      featureGate,
      hostContext,
    });
    interpreterRef = interpreter;

    const generator = interpreter.run(ast);
    let step = generator.next();
    while (!step.done) {
      step = generator.next();
    }

    return {
      ticks: interpreter.getTicks(),
      instructions: interpreter.getInstructionCount(),
      inventory: this.drone.getState().inventory,
      prints: interpreter.getPrints(),
      replay: {
        seed: this.config.seed ?? 1337,
        initialGridSize: this.farm.size,
        actions: this.replayActions,
        finalTicks: interpreter.getTicks(),
      },
      gridSnapshot: this.farm.toJSON(),
    };
  }
}

