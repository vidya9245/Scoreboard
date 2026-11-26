(function (global) {
  "use strict";

  const {
    INT32_MIN,
    INT32_MAX,
    RunningMedianEngine,
    FullSortBaseline,
    parseInt32Score,
  } = global.ScoreboardEngine;

  function arraysEqual(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }

  function runStream(scores) {
    const engine = new RunningMedianEngine({ recordHistory: false });
    return scores.map((s) => engine.insert(s));
  }

  function runVerificationSuite() {
    const results = [];

    // Test 1: Illustrative Example
    {
      const actual = runStream([5, 1, 9, 3]);
      const expected = [5, 3, 5, 4];
      results.push({
        name: "Illustrative Example [5, 1, 9, 3]",
        pass: arraysEqual(actual, expected),
        detail: `Expected [${expected.join(", ")}], got [${actual.join(", ")}]`,
      });
    }

    // Test 2: Single Item
    {
      const actual = runStream([-42]);
      const expected = [-42];
      results.push({
        name: "Single-Item Stream [-42]",
        pass: arraysEqual(actual, expected),
        detail: `Expected [-42], got [${actual.join(", ")}]`,
      });
    }

    // Test 3: Repeated Scores
    {
      const actual = runStream([7, 7, 7, 7, 7]);
      const expected = [7, 7, 7, 7, 7];
      results.push({
        name: "Repeated Scores [7, 7, 7, 7, 7]",
        pass: arraysEqual(actual, expected),
        detail: `All medians equal 7 -> [${actual.join(", ")}]`,
      });
    }

    // Test 4: Negative & Zero Mix
    {
      const actual = runStream([-10, -5, 0, -20, 5]);
      const expected = [-10, -7.5, -5, -7.5, -5];
      results.push({
        name: "Negative & Zero Mix [-10, -5, 0, -20, 5]",
        pass: arraysEqual(actual, expected),
        detail: `Expected [${expected.join(", ")}], got [${actual.join(", ")}]`,
      });
    }

    // Test 5: 32-bit Signed Extremes
    {
      const actual = runStream([INT32_MIN, INT32_MAX, INT32_MIN, INT32_MAX]);
      const expected = [INT32_MIN, -0.5, INT32_MIN, -0.5];
      results.push({
        name: "32-bit Signed Extremes (no overflow)",
        pass: arraysEqual(actual, expected),
        detail: `Expected [${expected.join(", ")}], got [${actual.join(", ")}]`,
      });
    }

    // Test 6: Input Validation Bounds
    {
      const checks = [
        parseInt32Score("2147483647").ok === true,
        parseInt32Score("-2147483648").ok === true,
        parseInt32Score("2147483648").ok === false,
        parseInt32Score("-2147483649").ok === false,
        parseInt32Score("3.5").ok === false,
        parseInt32Score("abc").ok === false,
      ];
      results.push({
        name: "32-bit Integer Validation Guards",
        pass: checks.every(Boolean),
        detail: "Accepts [-2147483648, 2147483647]; rejects floats, text, and overflow",
      });
    }

    // Test 7: 1,000-step Randomized Differential Oracle vs Full Sort + Invariants
    {
      const engine = new RunningMedianEngine({ recordHistory: false });
      const oracle = new FullSortBaseline();
      let mismatchAt = -1;
      let invariantBrokenAt = -1;

      const edgePool = [INT32_MIN, INT32_MAX, 0, -1, 1, 42, -42];
      for (let i = 0; i < 1000; i++) {
        const val =
          i % 10 === 0
            ? edgePool[i % edgePool.length]
            : Math.floor((Math.random() - 0.5) * 20000);
        const m1 = engine.insert(val);
        const m2 = oracle.insert(val);
        if (m1 !== m2 && mismatchAt === -1) {
          mismatchAt = i + 1;
        }
        const inv = engine.getInvariants();
        if ((!inv.orderingOk || !inv.balanceOk) && invariantBrokenAt === -1) {
          invariantBrokenAt = i + 1;
        }
      }

      const pass = mismatchAt === -1 && invariantBrokenAt === -1;
      results.push({
        name: "1,000-Step Differential Oracle vs Full Sort",
        pass,
        detail: pass
          ? "100% median match and both heap invariants held across all 1,000 steps"
          : `Failed at step ${mismatchAt !== -1 ? mismatchAt : invariantBrokenAt}`,
      });
    }

    return results;
  }

  function nextTick() {
    return new Promise((resolve) => setTimeout(resolve, 0));
  }

  function generateRandomStream(n) {
    const arr = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      arr[i] = ((Math.random() * 2000000) | 0) - 1000000;
    }
    return arr;
  }

  async function runComparisonBenchmark(onProgress) {
    const sizes = [250, 500, 1000, 2000, 3500];
    const rows = [];

    for (let idx = 0; idx < sizes.length; idx++) {
      const n = sizes[idx];
      if (onProgress) onProgress(`Benchmarking N = ${n.toLocaleString()}...`);
      await nextTick();

      const stream = generateRandomStream(n);

      const t0 = performance.now();
      const heapEngine = new RunningMedianEngine({ recordHistory: false });
      for (let i = 0; i < n; i++) {
        heapEngine.insert(stream[i]);
      }
      const twoHeapMs = performance.now() - t0;

      const t1 = performance.now();
      const fullSort = new FullSortBaseline();
      for (let i = 0; i < n; i++) {
        fullSort.insert(stream[i]);
      }
      const fullSortMs = performance.now() - t1;

      rows.push({
        n,
        twoHeapMs,
        fullSortMs,
        speedup: twoHeapMs > 0 ? fullSortMs / twoHeapMs : 0,
      });
    }

    return rows;
  }

  async function runStressBenchmark100k(onProgress) {
    const sizes = [10000, 25000, 50000, 100000];
    const rows = [];

    for (const n of sizes) {
      if (onProgress) onProgress(`Running Two-Heap stress test at N = ${n.toLocaleString()}...`);
      await nextTick();

      const stream = generateRandomStream(n);
      const t0 = performance.now();
      const heapEngine = new RunningMedianEngine({ recordHistory: false });
      for (let i = 0; i < n; i++) {
        heapEngine.insert(stream[i]);
      }
      const twoHeapMs = performance.now() - t0;

      rows.push({
        n,
        twoHeapMs,
        fullSortMs: null,
        speedup: null,
      });
    }

    return rows;
  }

  global.ScoreboardBench = {
    runVerificationSuite,
    runComparisonBenchmark,
    runStressBenchmark100k,
  };
})(window);
