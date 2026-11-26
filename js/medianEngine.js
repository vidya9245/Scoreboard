(function (global) {
  "use strict";

  const INT32_MIN = -2147483648;
  const INT32_MAX = 2147483647;
  const MAX_SCORES = 100000;

  /**
   * Array-backed binary heap with a custom comparator.
   * compare(a, b) < 0 means `a` has higher priority (closer to root).
   */
  class BinaryHeap {
    constructor(compare) {
      this._data = [];
      this._compare = compare;
    }

    get size() {
      return this._data.length;
    }

    peek() {
      return this._data.length > 0 ? this._data[0] : null;
    }

    push(value) {
      this._data.push(value);
      this._siftUp(this._data.length - 1);
    }

    pop() {
      const n = this._data.length;
      if (n === 0) return null;
      const top = this._data[0];
      const last = this._data.pop();
      if (n > 1) {
        this._data[0] = last;
        this._siftDown(0);
      }
      return top;
    }

    toArray() {
      return this._data.slice();
    }

    _siftUp(idx) {
      const data = this._data;
      const cmp = this._compare;
      const item = data[idx];
      while (idx > 0) {
        const parentIdx = (idx - 1) >> 1;
        const parent = data[parentIdx];
        if (cmp(item, parent) >= 0) break;
        data[idx] = parent;
        idx = parentIdx;
      }
      data[idx] = item;
    }

    _siftDown(idx) {
      const data = this._data;
      const cmp = this._compare;
      const n = data.length;
      const item = data[idx];
      while (true) {
        const left = (idx << 1) + 1;
        if (left >= n) break;
        const right = left + 1;
        let best = left;
        if (right < n && cmp(data[right], data[left]) < 0) {
          best = right;
        }
        if (cmp(data[best], item) >= 0) break;
        data[idx] = data[best];
        idx = best;
      }
      data[idx] = item;
    }
  }

  /**
   * Validates a string or number as a 32-bit signed integer.
   * Returns { ok: true, value } or { ok: false, error }.
   */
  function parseInt32Score(raw) {
    if (typeof raw === "number") {
      if (!Number.isInteger(raw)) {
        return { ok: false, error: "Score must be a whole integer." };
      }
      if (raw < INT32_MIN || raw > INT32_MAX) {
        return { ok: false, error: `Score must be within [${INT32_MIN}, ${INT32_MAX}].` };
      }
      return { ok: true, value: raw };
    }

    const trimmed = String(raw ?? "").trim();
    if (!trimmed || !/^[+-]?\d+$/.test(trimmed)) {
      return { ok: false, error: "Please enter a valid signed integer." };
    }

    const num = Number(trimmed);
    if (!Number.isSafeInteger(num) || num < INT32_MIN || num > INT32_MAX) {
      return {
        ok: false,
        error: `Out of 32-bit signed range (${INT32_MIN.toLocaleString()} to ${INT32_MAX.toLocaleString()}).`,
      };
    }
    return { ok: true, value: num };
  }

  /**
   * Online running-median engine using two heaps:
   * - lower: Max-Heap holding the smaller half (or half + 1)
   * - upper: Min-Heap holding the larger half
   */
  class RunningMedianEngine {
    constructor(options = {}) {
      this.recordHistory = options.recordHistory !== false;
      this.reset();
    }

    reset() {
      this.lower = new BinaryHeap((a, b) => b - a); // Max-Heap
      this.upper = new BinaryHeap((a, b) => a - b); // Min-Heap
      this.count = 0;
      this.sum = 0;
      this.latestScore = null;
      this.latestMedian = null;
      this.history = [];
      this.lastTrace = "Insert a score or load [5, 1, 9, 3] to inspect heap placement and rebalancing.";
    }

    insert(score, captureTrace = false, meta = null) {
      if (this.count >= MAX_SCORES) {
        throw new Error(`Limit of ${MAX_SCORES.toLocaleString()} scores reached.`);
      }

      let traceParts = null;
      if (captureTrace) traceParts = [];
      const lowerTopBefore = this.lower.peek();

      // 1. Place score into the appropriate half to preserve ordering invariant.
      if (lowerTopBefore === null || score <= lowerTopBefore) {
        this.lower.push(score);
        if (traceParts) {
          traceParts.push(
            lowerTopBefore === null
              ? `Lower heap was empty, pushed ${score} into Lower (Max-Heap).`
              : `${score} <= Lower.peek() (${lowerTopBefore}), pushed into Lower (Max-Heap).`
          );
        }
      } else {
        this.upper.push(score);
        if (traceParts) {
          traceParts.push(`${score} > Lower.peek() (${lowerTopBefore}), pushed into Upper (Min-Heap).`);
        }
      }

      // 2. Rebalance sizes so |lower| === |upper| or |lower| === |upper| + 1.
      if (this.lower.size > this.upper.size + 1) {
        const moved = this.lower.pop();
        this.upper.push(moved);
        if (traceParts) {
          traceParts.push(`Lower grew too large; moved max ${moved} from Lower -> Upper.`);
        }
      } else if (this.upper.size > this.lower.size) {
        const moved = this.upper.pop();
        this.lower.push(moved);
        if (traceParts) {
          traceParts.push(`Upper exceeded Lower; moved min ${moved} from Upper -> Lower.`);
        }
      }

      this.count += 1;
      this.sum += score;
      this.latestScore = score;

      const lowerTop = this.lower.peek();
      const upperTop = this.upper.peek();
      let median;
      if (this.lower.size === this.upper.size) {
        // Compute via half-sums to stay safe even under large 32-bit integers
        median = (lowerTop + upperTop) / 2;
        if (traceParts) {
          traceParts.push(`Even count (${this.count}): median = (${lowerTop} + ${upperTop}) / 2 = ${formatNumber(median)}.`);
        }
      } else {
        median = lowerTop;
        if (traceParts) {
          traceParts.push(`Odd count (${this.count}): median = Lower.peek() = ${formatNumber(median)}.`);
        }
      }

      this.latestMedian = median;
      const mean = this.sum / this.count;

      if (traceParts) {
        this.lastTrace = `Step #${this.count} (Inserted ${score}): ` + traceParts.join(" ");
      }

      if (this.recordHistory) {
        this.history.push({
          step: this.count,
          score,
          count: this.count,
          lowerTop,
          upperTop,
          median,
          mean,
          participant: meta && meta.participant ? meta.participant : "",
          fields: meta && meta.fields ? meta.fields : null,
        });
      }

      return median;
    }

    getInvariants() {
      const lowerTop = this.lower.peek();
      const upperTop = this.upper.peek();
      const orderingOk = lowerTop === null || upperTop === null || lowerTop <= upperTop;
      const diff = this.lower.size - this.upper.size;
      const balanceOk = diff === 0 || diff === 1;
      return { orderingOk, balanceOk };
    }

    getMean() {
      return this.count > 0 ? this.sum / this.count : null;
    }
  }

  /**
   * Naive O(N log N) per-insert full-sort baseline for tests & comparison.
   */
  class FullSortBaseline {
    constructor() {
      this.values = [];
    }

    insert(score) {
      this.values.push(score);
      this.values.sort((a, b) => a - b);
      const n = this.values.length;
      const mid = n >> 1;
      if (n % 2 === 1) {
        return this.values[mid];
      }
      return (this.values[mid - 1] + this.values[mid]) / 2;
    }
  }

  function formatNumber(val) {
    if (val === null || val === undefined || Number.isNaN(val)) return "—";
    if (Number.isInteger(val)) return val.toLocaleString("en-US");
    return val.toLocaleString("en-US", { maximumFractionDigits: 2 });
  }

  global.ScoreboardEngine = {
    INT32_MIN,
    INT32_MAX,
    MAX_SCORES,
    BinaryHeap,
    RunningMedianEngine,
    FullSortBaseline,
    parseInt32Score,
    formatNumber,
  };
})(window);
