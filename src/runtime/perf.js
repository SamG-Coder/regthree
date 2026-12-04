// Performance overlay: frame-time graph (flag d, (*HUD), (*BENCH)) and the (*BENCH:seconds) benchmark.
// Measures three things per frame: frame interval (rAF; capped by the display's refresh rate), CPU time inside
// RegThree.frame(), and — where EXT_disjoint_timer_query_webgl2 exists — real GPU time of the whole render.
// The bench result lands in window.__r3bench, a 'r3bench' DOM event on the container, and the console.

const pct = (a, p) => a.length ? a[Math.min(a.length - 1, Math.floor(a.length * p))] : 0;

export function startPerf(rt, { bench, hudBelow }) {
  const el = document.createElement('div');
  Object.assign(el.style, { position: 'absolute', left: '8px', top: hudBelow ? '84px' : '8px', font: '11px ui-monospace,monospace', color: '#9f9',
    background: 'rgba(0,0,0,.55)', padding: '6px 8px', borderRadius: '6px', pointerEvents: 'none', whiteSpace: 'pre', zIndex: 1 });
  const cv = document.createElement('canvas'); cv.width = 220; cv.height = 56; cv.style.display = 'block';
  const txt = document.createElement('div');
  el.append(cv, txt);
  if (getComputedStyle(rt.container).position === 'static') rt.container.style.position = 'relative';
  rt.container.appendChild(el);
  const g2 = cv.getContext('2d');

  const gl = rt.renderer.getContext();
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const pool = [], pending = []; let active = null, gpuMs = null;

  const N = 220, frameMs = new Float32Array(N), gpuArr = new Float32Array(N).fill(-1);
  let head = 0, last = performance.now(), cpuStart = 0, frames = 0;
  const t0 = performance.now(), warm = 500, rec = bench ? { frame: [], cpu: [], gpu: [] } : null;
  let report = null;

  function pollGpu() {
    while (pending.length) {
      const q = pending[0];
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
      if (!disjoint) gpuMs = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
      pool.push(pending.shift());
    }
  }
  function draw() {
    const W = cv.width, H = cv.height, scale = H / 50; // 50 ms full height
    g2.clearRect(0, 0, W, H);
    g2.fillStyle = 'rgba(255,255,255,.12)';
    for (const ms of [16.7, 33.3]) g2.fillRect(0, H - ms * scale, W, 1);
    for (let i = 0; i < N; i++) {
      const k = (head + i) % N, ms = frameMs[k];
      g2.fillStyle = ms > 33.4 ? '#ff5d73' : ms > 17.5 ? '#ffd166' : '#70e000';
      g2.fillRect(i, H - Math.min(H, ms * scale), 1, Math.min(H, ms * scale));
      if (gpuArr[k] >= 0) { g2.fillStyle = '#4cc9f0'; g2.fillRect(i, H - Math.min(H, gpuArr[k] * scale) - 1, 1, 2); }
    }
  }

  return {
    begin() {
      cpuStart = performance.now();
      if (ext && !active && !rt.renderer.xr.isPresenting) { active = pool.pop() ?? gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, active); }
    },
    end() {
      if (active) { gl.endQuery(ext.TIME_ELAPSED_EXT); pending.push(active); active = null; }
      if (ext) pollGpu();
      const now = performance.now(), dt = now - last, cpu = now - cpuStart; last = now;
      frameMs[head] = dt; gpuArr[head] = gpuMs ?? -1; head = (head + 1) % N; frames++;
      if (rec && !report && now - t0 > warm) {
        rec.frame.push(dt); rec.cpu.push(cpu); if (gpuMs !== null) rec.gpu.push(gpuMs);
        if (now - t0 > warm + bench * 1000) {
          const f = rec.frame.slice().sort((a, b) => a - b), avg = a => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
          const p = rt.plan;
          report = {
            seconds: bench, frames: f.length, avgMs: +avg(f).toFixed(2), p50Ms: +pct(f, 0.5).toFixed(2), p95Ms: +pct(f, 0.95).toFixed(2),
            p99Ms: +pct(f, 0.99).toFixed(2), worstMs: +f[f.length - 1].toFixed(2), fps: +(1000 / avg(f)).toFixed(1),
            onePercentLowFps: +(1000 / pct(f, 0.99)).toFixed(1), cpuAvgMs: +avg(rec.cpu).toFixed(2),
            gpuAvgMs: rec.gpu.length ? +avg(rec.gpu).toFixed(2) : null,
            draws: p.stats.draws, instances: p.stats.instances, triangles: p.stats.triangles,
            calls: rt.renderer.info.render.calls, passes: p.fx?.passes.map(x => x.name) ?? [], postMsEstimate: p.fx?.cost.ms ?? 0,
          };
          globalThis.__r3bench = report;
          rt.container.dispatchEvent(new CustomEvent('r3bench', { detail: report }));
          console.info('[RegThree] (*BENCH)', JSON.stringify(report));
        }
      }
      if (frames % 4 === 0) {
        draw();
        const k = (head + N - 1) % N;
        let line = `frame ${frameMs[k].toFixed(1)} ms · cpu ${cpu.toFixed(2)} ms` + (gpuMs !== null ? ` · gpu ${gpuMs.toFixed(2)} ms` : ' · gpu n/a');
        if (rec) line += report
          ? `\nBENCH ${bench}s: avg ${report.avgMs} · p95 ${report.p95Ms} · p99 ${report.p99Ms} ms\n${report.fps} fps (1% low ${report.onePercentLowFps})${report.gpuAvgMs !== null ? ` · gpu ${report.gpuAvgMs} ms` : ''}`
          : `\nBENCH running… ${Math.max(0, (warm + bench * 1000 - (now - t0)) / 1000).toFixed(1)} s`;
        txt.textContent = line;
      }
    },
    dispose() {
      if (active) { gl.endQuery(ext.TIME_ELAPSED_EXT); active = null; }
      for (const q of [...pool, ...pending]) gl.deleteQuery(q);
      el.remove();
    },
  };
}
