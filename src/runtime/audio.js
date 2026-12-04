// Audio: (*BEAT) synth drum machine, (*TONE) / (*THEREMIN) PositionalAudio, (*MIC) — all through three's
// AudioListener (on the camera), so panning follows the camera. Every source also feeds one AnalyserNode, which
// drives the `rtfxBeatU` uniform used by (?=beat) and (?=groove).
//
// Browser rules, respected: the AudioContext stays suspended until the user clicks the scene, and the microphone
// is only requested from an explicit button click — never on load.
import * as THREE from 'three';

const NOTES = [0, 0, 3, 5, 7, 5, 10, 7]; // minor pentatonic bass line, in semitones over A1

/** Returns { beat(time) -> 0..1, update(), dispose() }. */
export function startAudio(rt, a, scene, cam, plan) {
  const bpm = a.beat ?? 120;
  const synthBeat = time => { const ph = ((time * bpm / 60) % 1 + 1) % 1; return (1 - ph) ** 4; };
  const wantsOut = a.beat !== undefined || a.tone !== undefined || a.theremin !== undefined;
  if (!wantsOut && a.mic === undefined) return { beat: synthBeat, update() {}, dispose() {} };

  const listener = new THREE.AudioListener();
  cam.add(listener);
  const ctx = listener.context;
  const analyser = ctx.createAnalyser(); analyser.fftSize = 256; analyser.smoothingTimeConstant = 0.3;
  const bins = new Uint8Array(analyser.frequencyBinCount);
  const cleanup = [];
  let sources = 0, env = 0, peak = 0.05;

  // ---- UI: unmute badge + mic button, top-right of the view
  const ui = document.createElement('div');
  Object.assign(ui.style, { position: 'absolute', right: '8px', top: '8px', display: 'flex', gap: '6px', zIndex: 2, font: '12px ui-monospace,monospace' });
  const chip = (text) => {
    const b = document.createElement('button'); b.textContent = text;
    Object.assign(b.style, { background: 'rgba(0,0,0,.6)', color: '#ffd6f5', border: '1px solid #ff71ce', borderRadius: '6px', padding: '4px 8px', cursor: 'pointer', font: 'inherit' });
    ui.appendChild(b); return b;
  };
  if (getComputedStyle(rt.container).position === 'static') rt.container.style.position = 'relative';
  rt.container.appendChild(ui);
  cleanup.push(() => ui.remove());

  const resume = () => { if (ctx.state !== 'running') ctx.resume(); };
  if (wantsOut) {
    const badge = chip('🔊 click to unmute');
    badge.addEventListener('click', resume);
    const sync = () => { badge.style.display = ctx.state === 'running' ? 'none' : ''; };
    sync(); ctx.addEventListener('statechange', sync);
    rt.container.addEventListener('pointerdown', resume);
    cleanup.push(() => { ctx.removeEventListener('statechange', sync); rt.container.removeEventListener('pointerdown', resume); });
  }

  // ---- (*BEAT): kick / snare / hat / bass, scheduled ahead on the audio clock
  if (a.beat !== undefined) {
    sources++;
    const bus = ctx.createGain(); bus.gain.value = 0.55; bus.connect(analyser);
    const out = new THREE.Audio(listener); out.setNodeSource(bus);
    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    { const ch = noise.getChannelData(0); let s = 1; for (let i = 0; i < ch.length; i++) { s = (s * 16807) % 2147483647; ch[i] = s / 1073741823.5 - 1; } }
    const env1 = (g, t, peakV, dur) => { g.gain.setValueAtTime(peakV, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); };
    const voice = (src, t, dur, filter) => {
      const g = ctx.createGain(); let last = src;
      if (filter) { last.connect(filter); last = filter; }
      last.connect(g); g.connect(bus);
      src.start(t); src.stop(t + dur + 0.05);
      src.onended = () => { g.disconnect(); filter?.disconnect(); };
      return g;
    };
    const play = (step, t) => {
      if (step % 4 === 0) { // kick
        const o = ctx.createOscillator(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
        env1(voice(o, t, 0.4), t, 1.0, 0.35);
      }
      if (step % 8 === 4) { // snare
        const s = ctx.createBufferSource(); s.buffer = noise;
        const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.7;
        env1(voice(s, t, 0.2, f), t, 0.6, 0.18);
      }
      if (step % 2 === 1) { // hat
        const s = ctx.createBufferSource(); s.buffer = noise;
        const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000;
        env1(voice(s, t, 0.05, f), t, 0.18, 0.04);
      }
      if (step % 4 === 2 || step % 16 === 15) { // bass
        const o = ctx.createOscillator(); o.type = 'sawtooth';
        o.frequency.value = 55 * 2 ** (NOTES[(step >> 2) % NOTES.length] / 12);
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(200, t + 0.2);
        env1(voice(o, t, 0.25, f), t, 0.35, 0.22);
      }
    };
    let next = ctx.currentTime + 0.05, step = 0;
    const sixteenth = 60 / bpm / 4;
    const tick = () => {
      if (ctx.state !== 'running') { next = ctx.currentTime + 0.05; return; }
      while (next < ctx.currentTime + 0.12) { play(step++, next); next += sixteenth; }
    };
    const iv = setInterval(tick, 25);
    cleanup.push(() => { clearInterval(iv); out.disconnect(); bus.disconnect(); });
  }

  // ---- (*TONE:hz): a detuned, slowly filtered drone at the scene center (PositionalAudio: walk around it)
  const positional = (hz, type) => {
    const pa = new THREE.PositionalAudio(listener);
    const g = ctx.createGain(); g.gain.value = 0.2;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
    const oscs = [0, 7].map(cents => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = hz; o.detune.value = cents; o.connect(f); o.start(); return o; });
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.15; const lg = ctx.createGain(); lg.gain.value = 500; lfo.connect(lg); lg.connect(f.frequency); lfo.start();
    f.connect(g); g.connect(analyser);
    pa.setNodeSource(g); pa.setRefDistance(Math.max(1, plan.bounds.radius * 0.4)); pa.setRolloffFactor(1.2);
    scene.add(pa);
    cleanup.push(() => { for (const o of [...oscs, lfo]) o.stop(); pa.disconnect(); scene.remove(pa); g.disconnect(); f.disconnect(); lg.disconnect(); });
    sources++;
    return { pa, g, oscs };
  };
  if (a.tone !== undefined) positional(a.tone, 'sawtooth').pa.position.fromArray(plan.bounds.center);
  let theremin = null;
  if (a.theremin !== undefined) { theremin = positional(220, 'sine'); theremin.g.gain.value = 0; }

  // ---- (*MIC): only ever from a click
  if (a.mic !== undefined) {
    const btn = chip('🎤 mic → (?=beat)');
    let stream = null;
    btn.addEventListener('click', async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        ctx.createMediaStreamSource(stream).connect(analyser); // analysed only, never played back (no feedback)
        resume(); sources++; btn.textContent = '🎤 listening'; btn.disabled = true;
      } catch (e) { btn.textContent = '🎤 ' + (e.name === 'NotAllowedError' ? 'denied' : 'unavailable'); }
    });
    cleanup.push(() => stream?.getTracks().forEach(t => t.stop()));
  }

  return {
    beat(time) {
      if (ctx.state !== 'running' || !sources) return synthBeat(time);
      analyser.getByteFrequencyData(bins);
      let s = 0; for (let i = 0; i < 4; i++) s += bins[i];
      const lvl = s / (4 * 255);
      peak = Math.max(lvl, peak * 0.995, 0.05);                                  // adaptive gain: works for synth and mic
      const k = Math.min(1, Math.max(0, (lvl / peak - 0.55) / 0.45));
      env = Math.max(k * k, env * 0.85);
      return env;
    },
    update() { // theremin: follow the pointer, pitch from its X across the scene
      if (!theremin) return;
      const m = rt.U.rtMouse.value, c = plan.bounds.center, r = plan.bounds.radius;
      const on = m.x < 1e4;
      theremin.pa.position.copy(on ? m : theremin.pa.position);
      const hz = 220 * 2 ** (((m.x - c[0]) / r) * 1.5);
      for (const o of theremin.oscs) o.frequency.setTargetAtTime(on ? hz : o.frequency.value, ctx.currentTime, 0.03);
      theremin.g.gain.setTargetAtTime(on ? 0.22 : 0, ctx.currentTime, 0.08);
    },
    dispose() { for (const f of cleanup.splice(0)) try { f(); } catch { /* already gone */ } cam.remove(listener); },
  };
}
