// Optional ambient music, generated live with Web Audio: no audio files, never exactly repeating.
// Each world has its own key, scale, chord progression and pace. Soft pad chords, a quiet bass
// note and sparse bell notes; the bells get a little busier once the exit opens.
(function () {
  const MOODS = [
    // root: MIDI note of the key; scale: semitone steps; chords: scale degrees; secs: seconds per chord
    { name: 'Push', root: 60, scale: [0, 2, 4, 7, 9, 11], chords: [0, 3, 4, 2], secs: 8, wave: 'triangle', bells: 0.35 },
    { name: 'Fill', root: 57, scale: [0, 2, 3, 5, 7, 8, 10], chords: [0, 5, 3, 4], secs: 8, wave: 'triangle', bells: 0.3 },
    { name: 'Slide', root: 64, scale: [0, 2, 4, 6, 7, 9, 11], chords: [0, 1, 4, 2], secs: 7, wave: 'sine', bells: 0.55, high: true },
    { name: 'Switch', root: 62, scale: [0, 2, 3, 5, 7, 9, 10], chords: [0, 3, 0, 4], secs: 7, wave: 'triangle', bells: 0.4 },
    { name: 'Weight', root: 53, scale: [0, 2, 4, 5, 7, 9, 11], chords: [0, 4, 5, 3], secs: 9, wave: 'triangle', bells: 0.3 },
    { name: 'Arrow', root: 55, scale: [0, 2, 4, 5, 7, 9, 10], chords: [0, 6, 3, 0], secs: 7, wave: 'triangle', bells: 0.45 },
    { name: 'Crumble', root: 58, scale: [0, 2, 3, 5, 7, 8, 10], chords: [0, 5, 6, 4], secs: 10, wave: 'sine', bells: 0.25 },
    { name: 'Warp', root: 63, scale: [0, 2, 4, 6, 7, 9, 11], chords: [0, 2, 1, 4], secs: 8, wave: 'sine', bells: 0.5, high: true },
    { name: 'Twin', root: 57, scale: [0, 2, 4, 5, 7, 9, 11], chords: [0, 3, 5, 4], secs: 8, wave: 'triangle', bells: 0.45, echo: true },
    { name: 'Circuit', root: 48, scale: [0, 3, 5, 7, 10], chords: [0, 2, 3, 1], secs: 6, wave: 'triangle', bells: 0.6, arp: true },
  ];
  // Moods are looked up by the world's mechanic name ('Twin', 'Circuit'…), so reordering worlds
  // never mixes them up. A number still works as a position in MOODS.
  const moodFor = (k) => (typeof k === 'string' ? MOODS.find((m) => m.name === k) : MOODS[k]) || MOODS[0];
  const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);
  const note = (m, degree, octave = 0) => {
    const n = m.scale.length, d = ((degree % n) + n) % n, o = Math.floor(degree / n) + octave;
    return m.root + m.scale[d] + 12 * o;
  };

  // A player bound to one AudioContext (live or offline). `level` is the overall loudness.
  function createPlayer(ctx, level = 0.22) {
    const master = ctx.createGain();
    master.gain.value = 0;
    // A little space: a soft feedback echo, filtered so it never gets bright.
    const delay = ctx.createDelay(1.5), fb = ctx.createGain(), wet = ctx.createGain(), tone = ctx.createBiquadFilter();
    delay.delayTime.value = 0.42; fb.gain.value = 0.32; wet.gain.value = 0.28;
    tone.type = 'lowpass'; tone.frequency.value = 1800;
    master.connect(ctx.destination);
    master.connect(delay); delay.connect(tone); tone.connect(fb); fb.connect(delay); tone.connect(wet); wet.connect(ctx.destination);

    let mood = MOODS[0], chordIndex = 0, nextChord = 0, nextBeat = 0, exitOpen = false, running = false;

    function voice(freq, start, dur, { wave = 'sine', gain = 0.03, attack = 2.2, release = 2.8, cutoff = 1400, detune = 6 } = {}) {
      const g = ctx.createGain(), f = ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = cutoff;
      g.gain.setValueAtTime(0, start);
      g.gain.linearRampToValueAtTime(gain, start + attack);
      g.gain.setValueAtTime(gain, start + Math.max(attack, dur - release));
      g.gain.linearRampToValueAtTime(0, start + dur);
      f.connect(g); g.connect(master);
      for (const cents of detune ? [-detune, detune] : [0]) {
        const o = ctx.createOscillator();
        o.type = wave; o.frequency.value = freq; o.detune.value = cents;
        o.connect(f); o.start(start); o.stop(start + dur + 0.05);
      }
    }
    function bell(freq, start, gain = 0.022) {
      const g = ctx.createGain(), o = ctx.createOscillator(), o2 = ctx.createOscillator();
      o.type = 'sine'; o.frequency.value = freq; o2.type = 'sine'; o2.frequency.value = freq * 2.01;
      const g2 = ctx.createGain(); g2.gain.value = 0.25;
      g.gain.setValueAtTime(0, start);
      g.gain.linearRampToValueAtTime(gain, start + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 1.8);
      o.connect(g); o2.connect(g2); g2.connect(g); g.connect(master);
      o.start(start); o2.start(start); o.stop(start + 1.9); o2.stop(start + 1.9);
    }

    // Schedules everything that starts before time `until`.
    function scheduleUntil(until) {
      while (nextChord < until) {
        const m = mood, deg = m.chords[chordIndex % m.chords.length], t = nextChord, len = m.secs + 3;
        const lift = m.high ? 12 : 0;
        // Pad: root, third and fifth of the chord (plus a seventh now and then), slightly spread.
        const tones = [0, 2, 4].concat(Math.random() < 0.4 ? [6] : []);
        tones.forEach((step, i) => voice(hz(note(m, deg + step) + lift), t + i * 0.12, len, { wave: m.wave, gain: 0.026 }));
        voice(hz(note(m, deg, -2)), t, len, { wave: 'sine', gain: 0.032, cutoff: 600, detune: 0 });
        if (m.arp) for (let i = 0; i < 8; i++) {
          if (Math.random() < 0.75) bell(hz(note(m, deg + [0, 2, 4, 2][i % 4], 1)), t + i * (m.secs / 8), 0.014);
        }
        chordIndex++;
        nextChord += m.secs;
      }
      while (nextBeat < until) {
        const m = mood, beat = m.secs / 4;
        const chance = Math.min(0.9, m.bells + (exitOpen ? 0.25 : 0));
        if (Math.random() < chance * 0.5) {
          const deg = m.chords[(chordIndex - 1 + m.chords.length) % m.chords.length] + [0, 2, 4, 5, 7][Math.floor(Math.random() * 5)];
          const t = nextBeat + Math.random() * beat * 0.3;
          bell(hz(note(m, deg, 1)), t);
          if (m.echo) bell(hz(note(m, deg + 2, 1)), t + beat / 2, 0.014); // the twin answers
        }
        nextBeat += beat;
      }
    }

    return {
      start(world = 0, at = ctx.currentTime) {
        mood = moodFor(world);
        chordIndex = 0; nextChord = at + 0.05; nextBeat = at + 1.5; running = true;
        master.gain.cancelScheduledValues(at);
        master.gain.setValueAtTime(master.gain.value, at);
        master.gain.linearRampToValueAtTime(level, at + 3);
      },
      stop(fade = 1.2) {
        running = false;
        const t = ctx.currentTime;
        master.gain.cancelScheduledValues(t);
        master.gain.setValueAtTime(master.gain.value, t);
        master.gain.linearRampToValueAtTime(0, t + fade);
      },
      setWorld(world) {
        const m = moodFor(world);
        if (m === mood) return;
        mood = m; chordIndex = 0;
        nextChord = Math.max(ctx.currentTime + 0.5, Math.min(nextChord, ctx.currentTime + 2));
      },
      setExitOpen(open) { exitOpen = open; },
      // Tab hidden: fade out and stop scheduling; visible again: carry on in the same mood.
      pause() {
        const t = ctx.currentTime;
        master.gain.cancelScheduledValues(t);
        master.gain.setValueAtTime(master.gain.value, t);
        master.gain.linearRampToValueAtTime(0, t + 0.4);
      },
      resume() {
        const t = ctx.currentTime;
        nextChord = Math.max(nextChord, t + 0.05); nextBeat = Math.max(nextBeat, t + 1);
        master.gain.cancelScheduledValues(t);
        master.gain.setValueAtTime(master.gain.value, t);
        master.gain.linearRampToValueAtTime(level, t + 2);
      },
      scheduleUntil,
      get running() { return running; },
    };
  }

  // Live playback on the page's AudioContext, scheduled a couple of seconds ahead.
  let player = null, timer = null;
  function play(ctx, world) {
    if (!player) player = createPlayer(ctx);
    player.start(world);
    clearInterval(timer);
    timer = setInterval(() => {
      if (document.hidden) return;
      player.scheduleUntil(ctx.currentTime + 2.5);
    }, 400);
    player.scheduleUntil(ctx.currentTime + 2.5);
  }
  function stop() {
    clearInterval(timer); timer = null;
    if (player) player.stop();
  }
  document.addEventListener('visibilitychange', () => {
    if (!player || !player.running) return;
    if (document.hidden) player.pause(); else player.resume();
  });

  window.ChipwalkMusic = {
    MOODS, createPlayer, play, stop,
    isPlaying: () => !!(player && player.running && timer),
    setWorld: (w) => player && player.setWorld(w),
    setExitOpen: (o) => player && player.setExitOpen(o),
  };
})();
