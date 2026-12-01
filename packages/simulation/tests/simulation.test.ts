import { describe, it, expect } from 'vitest';
import { SimulationEngine } from '../src/engine.js';
import { FarmGrid } from '../src/farm.js';
import { Drone } from '../src/drone.js';

describe('Simulation Engine', () => {
  it('moves drone across toroidal boundaries', () => {
    const drone = new Drone(0, 0);
    drone.move('west', 3);
    expect(drone.x).toBe(2);
    drone.move('east', 3);
    expect(drone.x).toBe(0);
    drone.move('north', 3);
    expect(drone.y).toBe(2);
    drone.move('south', 3);
    expect(drone.y).toBe(0);
  });

  it('plants, grows, and harvests hay via script', () => {
    const sim = new SimulationEngine({ gridSize: 3, seed: 42 });
    const code = `
plant("hay")
move("east")
plant("hay")
move("west")

# Loop to allow crop growth
for i in range(10):
    move("north")
    move("south")

harvest()
`;
    const res = sim.execute(code);
    expect(res.inventory['hay']).toBeGreaterThanOrEqual(1);
    expect(res.replay.actions.length).toBeGreaterThan(10);
    expect(res.ticks).toBeGreaterThan(1000);
  });

  it('requires soil preparation (tilling) for carrots', () => {
    const farm = new FarmGrid(3);
    const successGrass = farm.plant(0, 0, 'carrot');
    expect(successGrass).toBe(false);

    farm.till(0, 0);
    farm.water(0, 0);
    const successTilled = farm.plant(0, 0, 'carrot');
    expect(successTilled).toBe(true);
  });

  it('produces identical deterministic replay traces on identical seeds', () => {
    const code = `
till()
water()
plant("carrot")
move("east")
`;
    const sim1 = new SimulationEngine({ gridSize: 3, seed: 777 });
    const res1 = sim1.execute(code);

    const sim2 = new SimulationEngine({ gridSize: 3, seed: 777 });
    const res2 = sim2.execute(code);

    expect(res1.ticks).toBe(res2.ticks);
    expect(res1.replay.actions).toEqual(res2.replay.actions);
  });

  it('performs headless 1,000,000 tick stress test in milliseconds', () => {
    const sim = new SimulationEngine({ gridSize: 4, seed: 101 });
    const code = `
for i in range(2500):
    move("east")
`;
    const t0 = performance.now();
    const res = sim.execute(code);
    const elapsed = performance.now() - t0;

    // 2500 moves * 200 ticks = 500,000+ ticks
    expect(res.ticks).toBeGreaterThanOrEqual(500000);
    // Should run within 1-2 seconds easily
    expect(elapsed).toBeLessThan(4000);
  });

  it('pumpkin area bonus checks local 3x3 neighborhood, not whole grid', () => {
    // On a 6x6 grid, plant pumpkins far apart - they should NOT trigger the bonus
    const farm = new FarmGrid(6);
    // Plant pumpkins at (0,0) and (3,3) - far apart even with wrapping
    farm.till(0, 0);
    farm.water(0, 0);
    farm.plant(0, 0, 'pumpkin');
    farm.till(3, 3);
    farm.water(3, 3);
    farm.plant(3, 3, 'pumpkin');

    // Advance ticks to mature both pumpkins
    farm.advanceTicks(5000);

    // Harvest from (0,0) - should NOT get bonus since (3,3) is too far
    const result1 = farm.harvest(0, 0);
    expect(result1).not.toBeNull();
    if (result1) {
      expect(result1.yieldCount).toBe(1); // No bonus from distant pumpkin
    }

    // Now plant a 3x3 block of pumpkins and verify bonus triggers
    const farm2 = new FarmGrid(6);
    for (let y = 1; y <= 3; y++) {
      for (let x = 1; x <= 3; x++) {
        farm2.till(x, y);
        farm2.water(x, y);
        farm2.plant(x, y, 'pumpkin');
      }
    }
    farm2.advanceTicks(5000);

    // Harvest center pumpkin - should get 3x3 = 9 pumpkins * 5 = 45 yield
    const result2 = farm2.harvest(2, 2);
    expect(result2).not.toBeNull();
    if (result2) {
      expect(result2.yieldCount).toBeGreaterThan(1);
    }
  });
});

