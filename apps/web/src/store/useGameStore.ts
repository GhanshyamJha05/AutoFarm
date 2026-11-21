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
  speed: number; // 1x to 50x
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
let animFrameId: number | null = null;
const techManager = new TechTreeManager(['t1_grass_harvest']);
const economyManager = new EconomyManager(0, {});
const campaignManager = new CampaignManager();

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

  return {
    code: initialLevel.startingCode,
    gridSize: initialLevel.gridSize,
    tiles: initial.tiles,
    drone: initial.drone,
    inventory: initial.inventory,
    coins: 0,
    unlockedNodes: techManager.serialize(),
    currentLevelId: initialLevel.id,
    campaignProgress: {},
    ticks: 0,
    speed: 5,
    status: 'idle',
    consoleLogs: [`[Mission] Initialized Level ${initialLevel.number}: ${initialLevel.title}`],
    activeLine: null,
    errorMessage: null,
    soundMuted: false,

    toggleMute: () => {
      const next = !get().soundMuted;
      soundManager.setMuted(next);
      set({ soundMuted: next });
    },

    setCode: (code: string) => set({ code }),
    setSpeed: (speed: number) => set({ speed }),

    selectLevel: (levelId: string) => {
      const lvl = campaignManager.getLevel(levelId);
      if (!lvl) return;
      campaignManager.setCurrentLevel(levelId);
      if (animFrameId) cancelAnimationFrame(animFrameId);
      activeGenerator = null;
      activeEngine = null;

      const freshEngine = new SimulationEngine({ gridSize: lvl.gridSize, seed: 1337 });
      set({
        currentLevelId: lvl.id,
        code: lvl.startingCode,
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
        set({
          consoleLogs: [...get().consoleLogs, `[Research Failed] ${check.reason}`],
        });
        return;
      }

      // Deduct inventory cost
      const node = techManager.getNode(nodeId);
      if (node) {
        const nextInv = { ...state.inventory };
        for (const [res, needed] of Object.entries(node.cost)) {
          if (needed) nextInv[res] = (nextInv[res] || 0) - needed;
        }
        techManager.unlock(nodeId);
        set({
          inventory: nextInv,
          gridSize: techManager.getFarmSize(),
          unlockedNodes: techManager.serialize(),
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
      const refreshed = initEngine(get().gridSize);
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
      if (!activeGenerator) {
        get().runCode();
        get().pauseCode();
        return;
      }

      try {
        const next = activeGenerator.next();
        if (next.done) {
          set({ status: 'done', activeLine: null });
        } else {
          const stepVal = next.value;
          set({
            ticks: stepVal.totalTicks,
            tiles: activeEngine!.farm.toJSON().tiles,
            drone: activeEngine!.drone.getState(),
            inventory: activeEngine!.drone.getState().inventory,
            activeLine: stepVal.nodeSpan ? stepVal.nodeSpan.start.line : null,
          });
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        set({
          status: 'error',
          errorMessage: msg,
          consoleLogs: [...get().consoleLogs, `[Error] ${msg}`],
        });
      }
    },

    runCode: () => {
      const state = get();
      if (animFrameId) cancelAnimationFrame(animFrameId);

      // Initialize fresh engine if not stepping
      if (!activeGenerator || state.status === 'idle' || state.status === 'done' || state.status === 'error') {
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

          // Enforce tech-tree gating dynamically
          const featureGate = new FeatureGate(unlockedFeatures);

          // Apply drone speed bonus from tech tree to tick costs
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

          activeGenerator = interp.run(ast);
          set({
            status: 'running',
            errorMessage: null,
            consoleLogs: ['[Engine] Execution started...'],
          });
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          set({
            status: 'error',
            errorMessage: msg,
            consoleLogs: [...state.consoleLogs, `[Compile/Runtime Error] ${msg}`],
          });
          return;
        }
      } else {
        set({ status: 'running' });
      }

      // Main Loop
      const runLoop = () => {
        if (!activeGenerator || get().status !== 'running') return;

        const currentSpeed = get().speed;
        let lastYield: ExecutionYield | null = null;

        try {
          // Process multiple generator steps per animation frame according to speed multiplier
          for (let i = 0; i < currentSpeed; i++) {
            const next = activeGenerator.next();
            if (next.done) {
              const finalTicks = get().ticks;
              const finalInv = activeEngine ? activeEngine.drone.getState().inventory : get().inventory;
              const evaluation = campaignManager.evaluateRun(
                get().currentLevelId,
                finalTicks,
                finalInv,
                get().code
              );

              const updatedProg: Record<string, LevelProgress> = {};
              for (const p of campaignManager.serialize()) {
                updatedProg[p.levelId] = p;
              }

              set({
                status: 'done',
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
              return;
            }
            lastYield = next.value;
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
          set({
            status: 'error',
            errorMessage: msg,
            consoleLogs: [...get().consoleLogs, `[Execution Error] ${msg}`],
          });
          activeGenerator = null;
        }
      };

      animFrameId = requestAnimationFrame(runLoop);
    },
  };
});

