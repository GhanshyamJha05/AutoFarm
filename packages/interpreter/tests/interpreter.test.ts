import { describe, it, expect } from 'vitest';
import { runScript } from '../src/index.js';
import { FeatureGate } from '../src/feature-gate.js';

describe('Interpreter', () => {
  it('executes basic arithmetic and variables', () => {
    const code = `
x = 10
y = 20
total = x + y * 2
`;
    const res = runScript(code);
    expect(res.scope.total).toBe(50);
    expect(res.ticks).toBeGreaterThan(0);
  });

  it('executes for loops with range() and accumulates sum', () => {
    const code = `
sum = 0
for i in range(1, 6):
    sum += i
`;
    const res = runScript(code);
    expect(res.scope.sum).toBe(15);
  });

  it('supports user functions and recursion/returns', () => {
    const code = `
def fib(n):
    if n <= 1:
        return n
    return fib(n - 1) + fib(n - 2)

ans = fib(7)
`;
    const res = runScript(code);
    expect(res.scope.ans).toBe(13);
  });

  it('charges realistic deterministic ticks and handles farm actions', () => {
    let moved = 0;
    const hostContext = {
      move: () => {
        moved++;
        return true;
      },
    };

    const code = `
move("north")
move("east")
`;
    const res = runScript(code, { hostContext });
    expect(moved).toBe(2);
    // 2 moves at 200 ticks each = 400 ticks minimum
    expect(res.ticks).toBeGreaterThanOrEqual(400);
  });

  it('catches infinite loops via tick or instruction budget', () => {
    const code = `
while True:
    pass
`;
    expect(() => runScript(code, { maxTicks: 500, maxInstructions: 500 })).toThrowError(
      /budget exceeded/
    );
  });

  it('enforces tech-tree feature gating with friendly error messages', () => {
    const gate = new FeatureGate(['variables', 'augmented_assignment']); // No 'functions' or 'while_loops'
    const code = `
def my_func():
    return 42
`;
    expect(() => runScript(code, { featureGate: gate })).toThrowError(
      /Feature Locked: 'functions' is locked/
    );
  });

  it('is completely deterministic with seeded RNG', () => {
    const code = `
r1 = randint(1, 1000)
r2 = randint(1, 1000)
`;
    const res1 = runScript(code, { seed: 9999 });
    const res2 = runScript(code, { seed: 9999 });
    const res3 = runScript(code, { seed: 1234 });

    expect(res1.scope.r1).toBe(res2.scope.r1);
    expect(res1.scope.r2).toBe(res2.scope.r2);
    expect(res1.scope.r1).not.toBe(res3.scope.r1);
  });

  it('guards against division and modulo by zero in augmented assignment', () => {
    expect(() => runScript('x = 10\nx %= 0')).toThrowError(/Modulo by zero/);
    expect(() => runScript('x = 10\nx /= 0')).toThrowError(/Division by zero/);
  });

  it('validates index in augmented assignment to list elements', () => {
    expect(() => runScript('arr = [1, 2, 3]\narr[5] += 10')).toThrowError(/List index 5 out of range/);
    expect(() => runScript('arr = [1, 2, 3]\narr["invalid"] += 10')).toThrowError(/List index must be an integer/);
    const res = runScript('arr = [10, 20, 30]\narr[1] += 5');
    expect(res.scope.arr).toEqual([10, 25, 30]);
  });

  it('correctly computes right-associative exponentiation (**)', () => {
    // 2 ** 3 ** 2 == 2 ** 9 == 512 in Python (not (2**3)**2 = 64)
    const res = runScript('ans = 2 ** 3 ** 2');
    expect(res.scope.ans).toBe(512);
  });

  it('supports pythonic builtins and dict methods (.get, .keys, enumerate, zip, sorted, reversed)', () => {
    const code = `
d = {"a": 10, "b": 20}
a_val = d.get("a", 0)
c_val = d.get("c", 99)
keys_list = d.keys()

nums = [3, 1, 4]
s = sorted(nums)
r = reversed(nums)
total = sum(nums)
pairs = zip(["x", "y"], [1, 2])
indexed = enumerate(["first", "second"])
`;
    const res = runScript(code);
    expect(res.scope.a_val).toBe(10);
    expect(res.scope.c_val).toBe(99);
    expect(res.scope.keys_list).toEqual(['a', 'b']);
    expect(res.scope.s).toEqual([1, 3, 4]);
    expect(res.scope.r).toEqual([4, 1, 3]);
    expect(res.scope.total).toBe(8);
    expect(res.scope.pairs).toEqual([['x', 1], ['y', 2]]);
    expect(res.scope.indexed).toEqual([[0, 'first'], [1, 'second']]);
  });

  it('throws when randint min > max', () => {
    expect(() => runScript('x = randint(10, 1)')).toThrowError(/min <= max/);
  });

  it('throws when range step is zero', () => {
    expect(() => runScript('x = range(1, 10, 0)')).toThrowError(/must not be zero/);
  });

  it('supports dictionary equality comparison', () => {
    const res = runScript('d1 = {"a": 1, "b": 2}\nd2 = {"b": 2, "a": 1}\nd3 = {"a": 1, "b": 3}\neq12 = d1 == d2\neq13 = d1 == d3');
    expect(res.scope.eq12).toBe(true);
    expect(res.scope.eq13).toBe(false);
  });

  it('handles for loops correctly in deterministic execution', () => {
    const res = runScript(`
total = 0
for i in range(5):
    total += i
`);
    expect(res.scope.total).toBe(10);
  });
});
