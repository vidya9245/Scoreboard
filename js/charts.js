(function (global) {
  "use strict";

  function prepareCanvas(canvas) {
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(240, Math.floor(rect.width || canvas.clientWidth || 600));
    const height = Math.max(140, Math.floor(rect.height || canvas.clientHeight || 240));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    }

    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    return { ctx, width, height };
  }

  function formatCompactAxis(val) {
    const abs = Math.abs(val);
    if (abs >= 1e9) return (val / 1e9).toFixed(2) + "B";
    if (abs >= 1e6) return (val / 1e6).toFixed(1) + "M";
    if (abs >= 1e4) return (val / 1e3).toFixed(1) + "k";
    if (Number.isInteger(val)) return String(val);
    return val.toFixed(1);
  }

  function sliceHistory(history, windowMode) {
    if (!history || history.length === 0) return [];
    if (windowMode === "last200") return history.slice(-200);
    if (windowMode === "first200") return history.slice(0, 200);
    if (windowMode === "last50") return history.slice(-50);
    return history;
  }

  function downsample(items, maxPoints) {
    if (items.length <= maxPoints) return items;
    const out = [];
    const step = (items.length - 1) / (maxPoints - 1);
    for (let i = 0; i < maxPoints; i++) {
      out.push(items[Math.round(i * step)]);
    }
    return out;
  }

  function drawEmptyMessage(ctx, width, height, message) {
    ctx.fillStyle = "#93a4c3";
    ctx.font = '13px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(message, width / 2, height / 2);
  }

  /**
   * Draws scores, running median, and optional mean onto a canvas.
   * Returns metadata for interactive hover tooltips.
   */
  function drawTrendChart(canvas, history, options = {}) {
    const { ctx, width, height } = prepareCanvas(canvas);
    const {
      showScores = true,
      showMean = false,
      windowMode = "all",
      compact = false,
    } = options;

    const sliced = sliceHistory(history, windowMode);
    if (sliced.length === 0) {
      drawEmptyMessage(ctx, width, height, "Insert scores to visualize the running median");
      return null;
    }

    const points = downsample(sliced, compact ? 150 : 900);
    const pad = compact
      ? { top: 14, right: 14, bottom: 22, left: 48 }
      : { top: 24, right: 20, bottom: 32, left: 64 };
    const plotW = Math.max(40, width - pad.left - pad.right);
    const plotH = Math.max(40, height - pad.top - pad.bottom);

    let yMin = Infinity;
    let yMax = -Infinity;
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      if (p.median < yMin) yMin = p.median;
      if (p.median > yMax) yMax = p.median;
      if (showScores) {
        if (p.score < yMin) yMin = p.score;
        if (p.score > yMax) yMax = p.score;
      }
      if (showMean) {
        if (p.mean < yMin) yMin = p.mean;
        if (p.mean > yMax) yMax = p.mean;
      }
    }

    if (yMin === yMax) {
      const delta = Math.max(1, Math.abs(yMin) * 0.1);
      yMin -= delta;
      yMax += delta;
    } else {
      const span = yMax - yMin;
      yMin -= span * 0.08;
      yMax += span * 0.08;
    }

    const xFor = (idx) => {
      if (points.length === 1) return pad.left + plotW / 2;
      return pad.left + (idx / (points.length - 1)) * plotW;
    };
    const yFor = (val) => pad.top + ((yMax - val) / (yMax - yMin)) * plotH;

    // Grid lines + Y labels
    const ticks = compact ? 3 : 5;
    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    ctx.lineWidth = 1;
    ctx.fillStyle = "#93a4c3";
    ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";

    for (let t = 0; t <= ticks; t++) {
      const ratio = t / ticks;
      const val = yMax - ratio * (yMax - yMin);
      const y = pad.top + ratio * plotH;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + plotW, y);
      ctx.stroke();
      ctx.fillText(formatCompactAxis(val), pad.left - 8, y);
    }

    // X-axis endpoints
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(`Step ${points[0].step}`, pad.left, pad.top + plotH + 6);
    if (points.length > 1) {
      ctx.textAlign = "right";
      ctx.fillText(`Step ${points[points.length - 1].step}`, pad.left + plotW, pad.top + plotH + 6);
    }

    // Raw scores scatter/line
    if (showScores) {
      ctx.fillStyle = "rgba(99, 102, 241, 0.72)";
      const radius = points.length > 250 ? 2 : 3.2;
      for (let i = 0; i < points.length; i++) {
        const x = xFor(i);
        const y = yFor(points[i].score);
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Optional Mean line
    if (showMean) {
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 1.75;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      for (let i = 0; i < points.length; i++) {
        const x = xFor(i);
        const y = yFor(points[i].mean);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Running Median line
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = compact ? 2 : 2.5;
    ctx.beginPath();
    for (let i = 0; i < points.length; i++) {
      const x = xFor(i);
      const y = yFor(points[i].median);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    if (points.length <= 40) {
      ctx.fillStyle = "#f59e0b";
      for (let i = 0; i < points.length; i++) {
        ctx.beginPath();
        ctx.arc(xFor(i), yFor(points[i].median), 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Compact legend on main chart
    if (!compact) {
      ctx.font = '12px system-ui, -apple-system, "Segoe UI", sans-serif';
      ctx.textBaseline = "middle";
      let lx = pad.left + 6;
      const ly = 11;

      const drawLegendItem = (color, label) => {
        ctx.fillStyle = color;
        ctx.fillRect(lx, ly - 4, 10, 8);
        ctx.fillStyle = "#cbd5e1";
        ctx.textAlign = "left";
        ctx.fillText(label, lx + 15, ly);
        lx += ctx.measureText(label).width + 32;
      };

      drawLegendItem("#f59e0b", "Running Median");
      if (showScores) drawLegendItem("#6366f1", "Score");
      if (showMean) drawLegendItem("#38bdf8", "Mean (dashed)");
    }

    return { points, pad, plotW, width };
  }

  function drawBenchmarkChart(canvas, rows) {
    const { ctx, width, height } = prepareCanvas(canvas);
    if (!rows || rows.length === 0) {
      drawEmptyMessage(ctx, width, height, 'Run "Compare vs Full Sort" to plot timing growth');
      return;
    }

    const pad = { top: 28, right: 22, bottom: 34, left: 60 };
    const plotW = Math.max(40, width - pad.left - pad.right);
    const plotH = Math.max(40, height - pad.top - pad.bottom);

    let maxMs = 1;
    for (const r of rows) {
      if (r.twoHeapMs > maxMs) maxMs = r.twoHeapMs;
      if (r.fullSortMs !== null && r.fullSortMs > maxMs) maxMs = r.fullSortMs;
    }
    maxMs *= 1.12;

    const xFor = (idx) => {
      if (rows.length === 1) return pad.left + plotW / 2;
      return pad.left + (idx / (rows.length - 1)) * plotW;
    };
    const yFor = (val) => pad.top + ((maxMs - val) / maxMs) * plotH;

    // Grid
    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    ctx.fillStyle = "#93a4c3";
    ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (let t = 0; t <= 4; t++) {
      const ratio = t / 4;
      const val = maxMs * (1 - ratio);
      const y = pad.top + ratio * plotH;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + plotW, y);
      ctx.stroke();
      ctx.fillText(val.toFixed(1) + " ms", pad.left - 8, y);
    }

    // X labels
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    rows.forEach((r, idx) => {
      ctx.fillText(String(r.n), xFor(idx), pad.top + plotH + 8);
    });

    // Full-sort line
    const fullRows = rows.filter((r) => r.fullSortMs !== null);
    if (fullRows.length > 0) {
      ctx.strokeStyle = "#f43f5e";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      fullRows.forEach((r, idx) => {
        const x = xFor(rows.indexOf(r));
        const y = yFor(r.fullSortMs);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      ctx.fillStyle = "#f43f5e";
      fullRows.forEach((r) => {
        ctx.beginPath();
        ctx.arc(xFor(rows.indexOf(r)), yFor(r.fullSortMs), 4, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    // Two-heap line
    ctx.strokeStyle = "#10b981";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    rows.forEach((r, idx) => {
      const x = xFor(idx);
      const y = yFor(r.twoHeapMs);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    ctx.fillStyle = "#10b981";
    rows.forEach((r, idx) => {
      ctx.beginPath();
      ctx.arc(xFor(idx), yFor(r.twoHeapMs), 4, 0, Math.PI * 2);
      ctx.fill();
    });

    // Legend
    ctx.font = '12px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#10b981";
    ctx.fillRect(pad.left + 6, 8, 10, 8);
    ctx.fillStyle = "#cbd5e1";
    ctx.fillText("Two-Heap O(log N)", pad.left + 20, 12);

    ctx.fillStyle = "#f43f5e";
    ctx.fillRect(pad.left + 165, 8, 10, 8);
    ctx.fillStyle = "#cbd5e1";
    ctx.fillText("Full-Sort Baseline O(N log N / step)", pad.left + 179, 12);
  }

  global.ScoreboardCharts = {
    drawTrendChart,
    drawBenchmarkChart,
  };
})(window);
