import { create } from 'zustand';
import {
  SimulationEngine,
  FarmTile,
  Direction,
  TechTreeManager,
  EconomyManager,
  CampaignManager,
  LevelProgress,
} from '@autofarm/simulation';
import {
  Lexer,
  Parser,
  Interpreter,
  ExecutionYield,
  FeatureGate,
} from '@autofarm/interpreter';
import { soundManager } from '../audio/sound';

export type SimStatus = 'idle' | 'running' | 'paused' | 'done' | 'error';

const STORAGE_KEYS = {
  progress: 'autofarm_campaign_progress',
  tech: 'autofarm_unlocked_nodes',
  muted: 'autofarm_muted',
  codePrefix: 'autofarm_code_',
};

function storageGet<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function storageSet(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota / SSR errors
  }
}

export interface GameState {
  code: string;
  gridSize: number;
  tiles: FarmTile[][];
  drone: { x: number; y: number; facing: Direction };
  inventory: Record<string, number>;
  coins: number;
  unlockedNodes: string[];
  currentLevelId: string;
  campaignProgress: Record<string, LevelProgress>;
  ticks: number;
  speed: number; // 1x to 30x
  status: SimStatus;
  consoleLogs: string[];
  activeLine: number | null;
  errorMessage: string | null;
  soundMuted: boolean;

  // Actions
  setCode: (code: string) => void;
  setSpeed: (speed: number) => void;
  selectLevel: (levelId: string) => void;
  runCode: () => void;
  pauseCode: () => void;
  stepCode: () => void;
  resetSim: () => void;
  unlockTech: (nodeId: string) => void;
  sellHarvest: () => void;
  toggleMute: () => void;
}

let activeGenerator: Generator<ExecutionYield, unknown, void> | null = null;
let activeEngine: SimulationEngine | null = null;
let activeInterpreter: Interpreter | null = null;
let animFrameId: number | null = null;

const savedTechNodes = storageGet<string[]>(STORAGE_KEYS.tech, ['t1_grass_harvest']);
const techManager = new TechTreeManager(savedTechNodes.length > 0 ? savedTechNodes : ['t1_grass_harvest']);
const economyManager = new EconomyManager(0, {});

const savedProgressList = storageGet<LevelProgress[]>(STORAGE_KEYS.progress, []);
const campaignManager = new CampaignManager(savedProgressList);
const initialProgressMap: Record<string, LevelProgress> = {};
for (const p of savedProgressList) {
  initialProgressMap[p.levelId] = p;
}

const initialMuted = storageGet<boolean>(STORAGE_KEYS.muted, false);
soundManager.setMuted(initialMuted);

function playYieldSound(yieldVal: ExecutionYield): void {
  if (yieldVal.type !== 'action') return;
  switch (yieldVal.actionName) {
    case 'move':
      soundManager.playDroneMove();
      break;
    case 'till':
      soundManager.playTill();
      break;
    case 'plant':
      soundManager.playPlant();
      break;
    case 'harvest':
      soundManager.playHarvest();
      break;
  }
}

export const useGameStore = create<GameState>((set, get) => {
  const initEngine = (size: number) => {
    const engine = new SimulationEngine({ gridSize: size, seed: 1337 });
    return {
      engine,
      tiles: engine.farm.toJSON().tiles,
      drone: engine.drone.getState(),
      inventory: {},
    };
  };

  const initialLevel = campaignManager.getCurrentLevel();
  const initial = initEngine(initialLevel.gridSize);
  const initialCode = storageGet<string>(
    `${STORAGE_KEYS.codePrefix}${initialLevel.id}`,
    initialLevel.startingCode
  );

  const prepareExecution = (): boolean => {
    const state = get();
    const currentLvl = campaignManager.getLevel(state.currentLevelId);
    const unlockedFeatures = currentLvl
      ? [...techManager.getUnlockedFeatures(), ...currentLvl.allowedFeatures]
      : techManager.getUnlockedFeatures();
    const unlockedCommands = currentLvl
      ? [...techManager.getUnlockedCommands(), ...currentLvl.allowedCommands]
      : techManager.getUnlockedCommands();

    const engine = new SimulationEngine({
      gridSize: state.gridSize,
      seed: 1337,
      unlockedFeatures,
      unlockedCommands,
    });
    activeEngine = engine;

    try {
      const lexer = new Lexer(state.code);
      const tokens = lexer.tokenize();
      const parser = new Parser(tokens);
      const ast = parser.parse();

      const featureGate = new FeatureGate(unlockedFeatures);
      const speedMultiplier = techManager.getSpeedMultiplier();
      const scaledTickCosts = {
        farmActions: {
          move: Math.round(200 * speedMultiplier),
          plant: Math.round(200 * speedMultiplier),
          harvest: Math.round(200 * speedMultiplier),
          water: Math.round(150 * speedMultiplier),
          till: Math.round(150 * speedMultiplier),
          swap: Math.round(250 * speedMultiplier),
        },
      };

      let interpRef: Interpreter | null = null;
      const hostContext = engine.createHostContext(() => {
        if (!interpRef) throw new Error('Interpreter not initialized');
        return interpRef;
      });
      const interp = new Interpreter({
        seed: 1337,
        featureGate,
        hostContext,
        tickCosts: scaledTickCosts,
        onPrint: (msg) => {
          set((s) => ({ consoleLogs: [...s.consoleLogs, `[Log] ${msg}`] }));
        },
      });
      interpRef = interp;
      activeInterpreter = interp;
      activeGenerator = interp.run(ast);

      set({
        tiles: engine.farm.toJSON().tiles,
        drone: engine.drone.getState(),
        inventory: {},
        ticks: 0,
        activeLine: null,
        errorMessage: null,
        consoleLogs: ['[Engine] Execution started...'],
      });
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      soundManager.playError();
      set({
        status: 'error',
        errorMessage: msg,
        consoleLogs: [...state.consoleLogs, `[Compile/Runtime Error] ${msg}`],
      });
      activeGenerator = null;
      activeInterpreter = null;
      return false;
    }
  };

  const finalizeRun = () => {
    const finalTicks = activeInterpreter ? activeInterpreter.getTicks() : get().ticks;
    const finalInv = activeEngine ? activeEngine.drone.getState().inventory : get().inventory;
    const evaluation = campaignManager.evaluateRun(
      get().currentLevelId,
      finalTicks,
      finalInv,
      get().code
    );

    const serializedProgress = campaignManager.serialize();
    storageSet(STORAGE_KEYS.progress, serializedProgress);

    const updatedProg: Record<string, LevelProgress> = {};
    for (const p of serializedProgress) {
      updatedProg[p.levelId] = p;
    }

    if (evaluation.passed) {
      soundManager.playUnlock();
    }

    set({
      status: 'done',
      ticks: finalTicks,
      tiles: activeEngine ? activeEngine.farm.toJSON().tiles : get().tiles,
      drone: activeEngine ? activeEngine.drone.getState() : get().drone,
      inventory: finalInv,
      activeLine: null,
      campaignProgress: updatedProg,
      consoleLogs: [
        ...get().consoleLogs,
        `[Engine] Execution completed in ${finalTicks} ticks.`,
        evaluation.passed
          ? `[Mission Success] ${evaluation.reason}`
          : `[Mission Incomplete] ${evaluation.reason}`,
      ],
    });
    activeGenerator = null;
    activeInterpreter = null;
  };

  return {
    code: initialCode,
    gridSize: initialLevel.gridSize,
    tiles: initial.tiles,
    drone: initial.drone,
    inventory: initial.inventory,
    coins: 0,
    unlockedNodes: techManager.serialize(),
    currentLevelId: initialLevel.id,
    campaignProgress: initialProgressMap,
    ticks: 0,
    speed: 5,
    status: 'idle',
    consoleLogs: [`[Mission] Initialized Level ${initialLevel.number}: ${initialLevel.title}`],
    activeLine: null,
    errorMessage: null,
    soundMuted: initialMuted,

    toggleMute: () => {
      const next = !get().soundMuted;
      soundManager.setMuted(next);
      storageSet(STORAGE_KEYS.muted, next);
      set({ soundMuted: next });
    },

    setCode: (code: string) => {
      const levelId = get().currentLevelId;
      storageSet(`${STORAGE_KEYS.codePrefix}${levelId}`, code);
      set({ code });
    },

    setSpeed: (speed: number) => set({ speed }),

    selectLevel: (levelId: string) => {
      const lvl = campaignManager.getLevel(levelId);
      if (!lvl) return;
      campaignManager.setCurrentLevel(levelId);
      if (animFrameId) cancelAnimationFrame(animFrameId);
      activeGenerator = null;
      activeEngine = null;
      activeInterpreter = null;

      const savedCode = storageGet<string>(
        `${STORAGE_KEYS.codePrefix}${lvl.id}`,
        lvl.startingCode
      );
      const freshEngine = new SimulationEngine({ gridSize: lvl.gridSize, seed: 1337 });
      set({
        currentLevelId: lvl.id,
        code: savedCode,
        gridSize: lvl.gridSize,
        tiles: freshEngine.farm.toJSON().tiles,
        drone: freshEngine.drone.getState(),
        inventory: {},
        ticks: 0,
        status: 'idle',
        activeLine: null,
        errorMessage: null,
        consoleLogs: [`[Mission] Switched to Level ${lvl.number}: ${lvl.title} (${lvl.pedagogicalFocus})`],
      });
    },

    unlockTech: (nodeId: string) => {
      const state = get();
      const check = techManager.canUnlock(nodeId, state.inventory);
      if (!check.allowed) {
        soundManager.playError();
        set({
          consoleLogs: [...get().consoleLogs, `[Research Failed] ${check.reason}`],
        });
        return;
      }

      const node = techManager.getNode(nodeId);
      if (node) {
        const nextInv = { ...state.inventory };
        for (const [res, needed] of Object.entries(node.cost)) {
          if (needed) nextInv[res] = (nextInv[res] || 0) - needed;
        }
        techManager.unlock(nodeId);
        const serializedTech = techManager.serialize();
        storageSet(STORAGE_KEYS.tech, serializedTech);
        soundManager.playUnlock();

        set({
          inventory: nextInv,
          gridSize: Math.max(state.gridSize, techManager.getFarmSize()),
          unlockedNodes: serializedTech,
          consoleLogs: [
            ...get().consoleLogs,
            `[Research Complete] Unlocked '${node.name}'!`,
          ],
        });
      }
    },

    sellHarvest: () => {
      const state = get();
      for (const [k, v] of Object.entries(state.inventory)) {
        economyManager.addResource(k, v);
      }
      const earned = economyManager.sellAllCrops();
      soundManager.playClick();
      set({
        inventory: {},
        coins: economyManager.getCoins(),
        consoleLogs: [
          ...get().consoleLogs,
          `[Market] Sold crops for ${earned} Gold Coins. Balance: ${economyManager.getCoins()} Coins.`,
        ],
      });
    },

    resetSim: () => {
      if (animFrameId) cancelAnimationFrame(animFrameId);
      activeGenerator = null;
      activeEngine = null;
      activeInterpreter = null;
      const refreshed = initEngine(get().gridSize);
      soundManager.playClick();
      set({
        tiles: refreshed.tiles,
        drone: refreshed.drone,
        inventory: {},
        ticks: 0,
        status: 'idle',
        activeLine: null,
        errorMessage: null,
        consoleLogs: ['[Engine] Simulation reset.'],
      });
    },

    pauseCode: () => {
      if (animFrameId) cancelAnimationFrame(animFrameId);
      set({ status: 'paused' });
    },

    stepCode: () => {
      if (animFrameId) cancelAnimationFrame(animFrameId);
      const state = get();
      if (!activeGenerator || state.status === 'idle' || state.status === 'done' || state.status === 'error') {
        if (!prepareExecution()) return;
      }

      if (!activeGenerator) return;

      try {
        const next = activeGenerator.next();
        if (next.done) {
          finalizeRun();
        } else {
          const stepVal = next.value;
          playYieldSound(stepVal);
          set({
            status: 'paused',
            ticks: stepVal.totalTicks,
            tiles: activeEngine!.farm.toJSON().tiles,
            drone: activeEngine!.drone.getState(),
            inventory: activeEngine!.drone.getState().inventory,
            activeLine: stepVal.nodeSpan ? stepVal.nodeSpan.start.line : null,
          });
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        soundManager.playError();
        set({
          status: 'error',
          errorMessage: msg,
          consoleLogs: [...get().consoleLogs, `[Error] ${msg}`],
        });
        activeGenerator = null;
        activeInterpreter = null;
      }
    },

    runCode: () => {
      const state = get();
      if (animFrameId) cancelAnimationFrame(animFrameId);

      if (!activeGenerator || state.status === 'idle' || state.status === 'done' || state.status === 'error') {
        if (!prepareExecution()) return;
      }

      set({ status: 'running' });

      const runLoop = () => {
        if (!activeGenerator || get().status !== 'running') return;

        const currentSpeed = get().speed;
        let lastYield: ExecutionYield | null = null;

        try {
          for (let i = 0; i < currentSpeed; i++) {
            const next = activeGenerator.next();
            if (next.done) {
              finalizeRun();
              return;
            }
            lastYield = next.value;
            if (lastYield.type === 'action') {
              playYieldSound(lastYield);
            }
          }

          if (lastYield && activeEngine) {
            set({
              ticks: lastYield.totalTicks,
              tiles: activeEngine.farm.toJSON().tiles,
              drone: activeEngine.drone.getState(),
              inventory: activeEngine.drone.getState().inventory,
              activeLine: lastYield.nodeSpan ? lastYield.nodeSpan.start.line : null,
            });
          }

          animFrameId = requestAnimationFrame(runLoop);
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          soundManager.playError();
          set({
            status: 'error',
            errorMessage: msg,
            consoleLogs: [...get().consoleLogs, `[Execution Error] ${msg}`],
          });
          activeGenerator = null;
          activeInterpreter = null;
        }
      };

      animFrameId = requestAnimationFrame(runLoop);
    },
  };
});
