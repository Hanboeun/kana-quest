// 듣기(음성 합성)와 말하기(음성 인식). 인식이 안 되는 기기에서는 화면이 스스로 채점하는 방식으로 바뀜.
(function () {
  function capsOf(win) {
    return {
      tts: !!(win.speechSynthesis && win.SpeechSynthesisUtterance),
      asr: !!(win.SpeechRecognition || win.webkitSpeechRecognition),
    };
  }
  const toHira = (s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  const norm = (s) => toHira(String(s || '').normalize('NFKC').toLowerCase().replace(/[\s。、，．,.!?！？・「」『』"'~〜]/g, ''));
  function matchHeard(heard, expected) {
    const h = norm(heard); if (!h) return false;
    return expected.some(e => { const x = norm(e); return x && (h === x || h.includes(x)); });
  }

  let voice = null, dictation = null, asrBroken = false, preferred = '';
  // 저장한 목소리 > 고음질(premium) > 향상된(enhanced) > 그 밖의 일본어 목소리
  function chooseVoice(vs, pref) {
    const ja = vs.filter(v => /^ja/i.test(v.lang));
    if (!ja.length) return null;
    if (pref) { const p = ja.find(v => v.voiceURI === pref); if (p) return p; }
    const score = (v) => (/premium/i.test(v.voiceURI + v.name) ? 3 : /enhanced|향상/i.test(v.voiceURI + v.name) ? 2 : /Kyoko|O-ren|Otoya|Google/i.test(v.name) ? 1 : 0);
    return ja.slice().sort((a, b) => score(b) - score(a))[0];
  }
  function pickVoice() {
    if (!window.speechSynthesis) return;
    voice = chooseVoice(speechSynthesis.getVoices() || [], preferred);
  }
  function setPreferred(uri) { preferred = uri || ''; pickVoice(); }
  async function init() {
    if (window.speechSynthesis) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
    try { if (window.claude && window.claude.use) dictation = await window.claude.use('dictation'); } catch (e) { dictation = null; }
    return caps();
  }
  // asr: 실제 음성 인식이 될 가능성이 있는지. 안 되면 화면이 스스로 채점 모드로.
  function caps() {
    const c = capsOf(window);
    return { tts: c.tts, asr: !asrBroken && (!!dictation || c.asr) };
  }
  // 아이폰 무음 스위치를 켜도 소리가 나게: "음악 앱처럼 재생"으로 알림 (iOS 17 이상 Safari)
  function playbackSession(nav) {
    try { if (nav && nav.audioSession) { nav.audioSession.type = 'playback'; return true; } } catch (e) {}
    return false;
  }
  // 예전 iOS용: 소리 없는 오디오를 계속 틀어두면 웹 소리가 '미디어 재생'으로 바뀌어 무음 모드에서도 들림
  let silentEl = null;
  function silentLoop() {
    if (silentEl) return;
    try {
      const sr = 8000, n = sr / 2, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
      const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
      w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
      v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
      silentEl = new Audio(URL.createObjectURL(new Blob([buf], { type: 'audio/wav' })));
      silentEl.loop = true; silentEl.setAttribute('playsinline', '');
      const p = silentEl.play(); if (p && p.catch) p.catch(() => { silentEl = null; });
    } catch (e) { silentEl = null; }
  }
  playbackSession(typeof navigator !== 'undefined' ? navigator : null);
  // 마이크를 쓰면 아이폰이 소리를 '통화용'(수화기)으로 돌려놓고 안 돌려줌.
  // 값이 이미 'playback'이면 다시 넣어도 아무 일도 안 일어나서, 마이크 켤 때 'auto'(아이폰이 알아서)로 풀었다가 끝나면 되돌림.
  // (마이크 켤 때 'play-and-record'로 직접 정하면 두 번째부터 인식이 안 됐음)
  function micSession(nav, on) {
    try {
      const s = nav && nav.audioSession; if (!s) return false;
      if (on) s.type = 'auto';
      else { if (s.type === 'playback') s.type = 'auto'; s.type = 'playback'; }
      return true;
    } catch (e) { return false; }
  }
  function unlock() {
    if (!playbackSession(navigator) && /iPhone|iPad|iPod/.test(navigator.userAgent)) silentLoop();
    try { // 아이폰은 첫 터치 때 오디오를 깨워둬야 나중에 자동 재생이 됨
      const ctx = audioCtx();
      if (ctx) { if (ctx.state === 'suspended') ctx.resume(); const b = ctx.createBuffer(1, 1, 22050); const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0); }
    } catch (e) {}
    try { if (window.speechSynthesis) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } } catch (e) {}
  }
  // 글자 하나는 아이폰 음성이 너무 짧게 끊어 읽어서, 모음을 늘이고(あ→あー) 천천히 읽게 함
  function spoken(text) {
    const single = !!(GQ.data && GQ.data.byChar.has(text)) && !/[ーっッ]$/.test(text);
    return single ? { text: text + 'ー', rate: 0.7 } : { text, rate: 0.85 };
  }
  // ---- 사람 목소리 녹음 (Lingua Libre, 화자 Fukujinzuke, CC BY 4.0) ----
  let clips = new Set(GQ.audioKeys || []);
  const SAME = { di: 'ji', du: 'zu' }; // ぢ·づ는 じ·ず와 같은 소리
  function setClips(keys) { clips = new Set(keys || []); }
  function clipKeys() { return [...clips]; }
  function clipFor(text) {
    const k = GQ.data && GQ.data.byChar.get(text);
    if (!k) return null;
    let key = k.id.slice(2);
    if (key[0] === 'x') return null;
    if (!clips.has(key) && SAME[key]) key = SAME[key];
    return clips.has(key) ? 'audio/' + key + '.wav' : null;
  }
  let actx = null;
  const bufs = new Map();
  function audioCtx() {
    if (!actx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; try { actx = new C(); } catch (e) { return null; } }
    return actx;
  }
  function loadClip(url) {
    const ctx = audioCtx(); if (!ctx) return Promise.reject(new Error('no audio'));
    if (GQ.speech && GQ.speech._testBuffer) { const b = ctx.createBuffer(1, 8000, 16000); b.getChannelData(0).fill(0.2); return Promise.resolve(b); }
    if (bufs.has(url)) return bufs.get(url);
    const p = fetch(url).then(r => { if (!r.ok) throw new Error('http ' + r.status); return r.arrayBuffer(); })
      .then(ab => new Promise((res, rej) => ctx.decodeAudioData(ab, res, rej)));
    bufs.set(url, p); p.catch(() => bufs.delete(url));
    return p;
  }
  // 단어: 글자별 녹음을 이어 붙이는 계획. 녹음 없는 글자가 하나라도 있으면 null(기계 음성)
  function keyOf(k) { let key = k.id.slice(2); if (!clips.has(key) && SAME[key]) key = SAME[key]; return key; }
  function wordPlan(text) {
    const toks = GQ.data && GQ.data.tokenize(text);
    if (!toks || toks.length < 2) return null;
    const plan = []; let lastKey = null;
    for (const k of toks) {
      if (k.id.endsWith('xtsu')) { plan.push({ pause: 0.12 }); continue; }
      let key;
      if (k.id === 'k-xlong') { const m = lastKey && lastKey.match(/[aiueo]$/); if (!m) return null; key = m[0]; }
      else { if (k.id.slice(2)[0] === 'x') return null; key = keyOf(k); }
      if (!clips.has(key)) return null;
      plan.push({ clip: 'audio/' + key + '.wav' }); lastKey = key;
    }
    return plan;
  }
  // 지금 울리거나 예약된 소리 전부 (화면을 넘기면 한꺼번에 멈춤)
  const active = new Set();
  let token = 0;
  // 소리를 0에서 갑자기 켜거나 뚝 끊으면 스피커에서 "치직" 잡음이 나서, 항상 짧게 페이드
  const STOP_FADE = 0.02;
  function envelopeFor(dur, joined) {
    let fadeIn = joined ? 0.025 : 0.01, fadeOut = joined ? 0.08 : 0.03;
    const room = Math.max(0, dur);
    if (fadeIn + fadeOut > room) { const k = room / (fadeIn + fadeOut); fadeIn *= k; fadeOut *= k; }
    return { fadeIn, fadeOut };
  }
  function startSource(ctx, buf, when, offset, dur, joined) {
    prepBuf(buf);
    when = Math.max(when, ctx.currentTime + 0.005);
    const g = ctx.createGain(); g.connect(ctx.destination);
    const peak = buf.__gain, env = envelopeFor(dur, joined);
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(peak, when + env.fadeIn);
    g.gain.setValueAtTime(peak, when + dur - env.fadeOut);
    g.gain.linearRampToValueAtTime(0, when + dur);
    const s = ctx.createBufferSource(); s.buffer = buf; s.connect(g);
    s.__g = g;
    s.onended = () => active.delete(s);
    active.add(s);
    s.start(when, offset, dur);
    return s;
  }
  function stop() {
    token++;
    clearTimeout(pendingT);
    const ctx = actx;
    active.forEach(s => {
      try {
        if (ctx && s.__g) { // 뚝 끊지 않고 0.02초 동안 줄인 뒤 멈춤
          const now = ctx.currentTime, gn = s.__g.gain;
          gn.cancelScheduledValues(now); gn.setValueAtTime(gn.value, now); gn.linearRampToValueAtTime(0, now + STOP_FADE);
          s.stop(now + STOP_FADE + 0.01);
        } else s.stop();
      } catch (e) {}
    });
    active.clear();
    try { if (mediaEl && mediaEl.__busy) mediaEl.pause(); } catch (e) {}
    try { if (window.speechSynthesis && (speechSynthesis.speaking || speechSynthesis.pending)) speechSynthesis.cancel(); } catch (e) {}
  }
  function playPlan(plan) {
    const ctx = audioCtx(); if (!ctx) return Promise.reject(new Error('no audio'));
    if (ctx.state === 'suspended') ctx.resume();
    const my = token;
    return Promise.all(plan.map(p => p.clip ? loadClip(p.clip) : null)).then(bufsArr => new Promise(res => {
      if (my !== token) return res(); // 그사이 화면이 넘어감
      let t = ctx.currentTime + 0.03;
      plan.forEach((p, i) => {
        if (p.pause) { t += p.pause; return; }
        const buf = bufsArr[i]; prepBuf(buf);
        const dur = buf.__trim.end - buf.__trim.start;
        startSource(ctx, buf, t, buf.__trim.start, dur, true);
        t += Math.max(0.14, dur - 0.1); // 앞 글자가 줄어드는 동안 다음 글자가 겹쳐 들어옴
      });
      setTimeout(res, (t - ctx.currentTime) * 1000 + 300);
    }));
  }
  function prepBuf(buf) {
    if (buf.__gain === undefined) { const d = buf.getChannelData(0); let mx = 0; for (let i = 0; i < d.length; i++) { const v = d[i] < 0 ? -d[i] : d[i]; if (v > mx) mx = v; } buf.__gain = mx > 0.01 ? Math.min(4, 0.8 / mx) : 1; }
    if (!buf.__trim) buf.__trim = trimBounds(buf.getChannelData(0), buf.sampleRate);
  }
  // 녹음 앞뒤의 조용한 부분을 잘라 바로 들리게 (시작 20ms 전, 끝 50ms 뒤까지)
  function trimBounds(d, sr) {
    let mx = 0; for (let i = 0; i < d.length; i++) { const v = d[i] < 0 ? -d[i] : d[i]; if (v > mx) mx = v; }
    const total = d.length / sr;
    if (mx < 0.005) return { start: 0, end: total };
    const th = mx * 0.06;
    let a = 0; while (a < d.length && Math.abs(d[a]) < th) a++;
    let b = d.length - 1; while (b > a && Math.abs(d[b]) < th) b--;
    return { start: Math.max(0, a / sr - 0.02), end: Math.min(total, b / sr + 0.05) };
  }
  function preload(texts) {
    for (const t of texts) {
      const s = sourceFor(t);
      if (s.url) loadClip(s.url).catch(() => {});
      else if (s.plan) s.plan.forEach(x => x.clip && loadClip(x.clip).catch(() => {}));
    }
  }
  function playClip(url) {
    const ctx = audioCtx(); if (!ctx) return Promise.reject(new Error('no audio'));
    if (ctx.state === 'suspended') ctx.resume();
    const my = token;
    return loadClip(url).then(buf => new Promise(res => {
      if (my !== token) return res();
      prepBuf(buf); // 녹음마다 크기가 달라서 가장 큰 소리를 0.8에 맞춤
      const t = buf.__trim;
      const s = startSource(ctx, buf, 0, t.start, t.end - t.start, false);
      const prevEnd = s.onended; s.onended = () => { prevEnd(); res(); };
      setTimeout(res, (t.end - t.start) * 1000 + 500);
    }));
  }

  // 만들어지는 중인 소리(Promise<{pcm:Int16Array, rate}>)를 받아 오면 바로 재생.
  // 기다리는 사이 다른 소리나 화면 이동(stop)이 있으면 재생 안 함.
  // Web Audio로 틀어서 무음 스위치를 켜도 들리고, 아이폰 기본 음성처럼 중간에 끊기지 않음
  // 16비트 PCM → WAV 파일
  function wavBlob(pcm, rate) {
    const buf = new ArrayBuffer(44 + pcm.length * 2), v = new DataView(buf);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, pcm.length * 2, true);
    new Int16Array(buf, 44).set(pcm);
    return new Blob([buf], { type: 'audio/wav' });
  }
  // 아이폰은 Web Audio를 터치 몇 초 뒤에 틀면 무음 스위치를 따름. <audio> 미디어 재생은 무음이어도 들림.
  // 단, 처음 한 번은 터치하는 순간에 틀어야 해서 버튼을 누를 때마다 unlockMedia()로 깨워 둠
  let mediaEl = null;
  function media() {
    if (!mediaEl) { mediaEl = new Audio(); mediaEl.setAttribute('playsinline', ''); mediaEl.preload = 'auto'; }
    return mediaEl;
  }
  let silentUrl = null;
  function unlockMedia() {
    const el = media();
    if (el.__busy) return;
    try {
      if (!silentUrl) silentUrl = URL.createObjectURL(wavBlob(new Int16Array(2400), 24000));
      el.src = silentUrl;
      const p = el.play(); if (p && p.catch) p.catch(() => {});
    } catch (e) {}
  }
  // 앞뒤의 조용한 부분 자르기 (AI 음성은 앞에 0.5초쯤 빈 소리가 있어서 늦게 들림)
  function trimPcm(pcm, rate) {
    let mx = 0; for (let i = 0; i < pcm.length; i++) { const v = pcm[i] < 0 ? -pcm[i] : pcm[i]; if (v > mx) mx = v; }
    if (mx < 200) return pcm;
    const th = mx * 0.03;
    let a = 0; while (a < pcm.length && Math.abs(pcm[a]) < th) a++;
    let b = pcm.length - 1; while (b > a && Math.abs(pcm[b]) < th) b--;
    return pcm.subarray(Math.max(0, a - Math.round(rate * 0.03)), Math.min(pcm.length, b + Math.round(rate * 0.15)));
  }
  // 소리 파일(blob: wav·mp3)을 <audio>로. maxMs 지나면 끝난 걸로 침
  function playMedia(blob, maxMs, my) {
    const el = media();
    return new Promise((res, rej) => {
      if (el.__url) URL.revokeObjectURL(el.__url);
      el.__url = URL.createObjectURL(blob);
      el.src = el.__url; el.__busy = true;
      const done = () => { el.__busy = false; res(); };
      el.onended = done; el.onpause = done;
      const p = el.play();
      if (p && p.then) p.then(() => { if (my !== token) el.pause(); }, (e) => { el.__busy = false; rej(e); });
      setTimeout(done, maxMs);
    });
  }
  function playPcmLater(promise) {
    stop();
    const my = token;
    return Promise.resolve(promise).then(({ pcm, rate, blob }) => {
      if (my !== token) return;
      // 마이크를 쓰고 나면 아이폰이 '통화용' 소리로 바뀌어 있을 수 있어 매번 '음악 재생'으로 되돌림
      if (!micSession(navigator, false) && /iPhone|iPad|iPod/.test(navigator.userAgent)) silentLoop();
      if (blob) return playMedia(blob, 20000, my).catch(() => my === token && blob.arrayBuffer()
        .then(ab => new Promise((ok, no) => { const c = audioCtx(); if (!c) return no(new Error('no audio')); c.decodeAudioData(ab, ok, no); }))
        .then(buf => { const d = buf.getChannelData(0), p = new Int16Array(d.length); for (let i = 0; i < d.length; i++) p[i] = Math.max(-1, Math.min(1, d[i])) * 32767; return playWeb(p, buf.sampleRate); }));
      pcm = trimPcm(pcm, rate);
      return playMedia(wavBlob(pcm, rate), pcm.length / rate * 1000 + 1500, my).catch(() => my === token && playWeb(pcm, rate));
    }, (e) => { if (my !== token) return; throw e; }); // 이미 다른 소리로 넘어갔으면 실패도 조용히
  }
  // 미디어 재생이 막혔을 때만 Web Audio로
  function playWeb(pcm, rate) {
    {
      const ctx = audioCtx(); if (!ctx) throw new Error('no audio');
      if (ctx.state === 'suspended') ctx.resume();
      const buf = ctx.createBuffer(1, pcm.length, rate), d = buf.getChannelData(0);
      for (let i = 0; i < pcm.length; i++) d[i] = pcm[i] / 32768;
      return new Promise(res => {
        prepBuf(buf);
        const t = buf.__trim, s = startSource(ctx, buf, 0, t.start, t.end - t.start, false);
        const prevEnd = s.onended; s.onended = () => { prevEnd(); res(); };
        setTimeout(res, (t.end - t.start) * 1000 + 500);
      });
    }
  }

  let pendingT = null, join = false;
  // 녹음 없는 단어를 글자 녹음 이어 붙이기로 읽을지 (기본: 끔 → 기계 음성)
  function setJoin(v) { join = !!v; }
  // 단어 통째 녹음 (같은 화자 Fukujinzuke)
  let wordClips = new Set(GQ.wordAudio || []);
  function setWordClips(list) { wordClips = new Set(list || []); }
  function wordClipKeys() { return [...wordClips]; }
  // AI 목소리 (Azure 신경망 음성으로 미리 만든 파일): 고른 목소리에 있으면 먼저 씀
  let ai = GQ.aiVoices || {}, voiceSel = 'nanami';
  function setAiClips(v) { ai = v || {}; }
  function setVoice(v) { voiceSel = (v && v !== 'fukujin') ? v : 'nanami'; }
  function aiFor(text) {
    const v = ai[voiceSel]; if (!v) return null;
    if (!v._k) { v._k = new Set(v.kana || []); v._w = new Set(v.words || []); }
    const k = GQ.data && GQ.data.byChar.get(text);
    if (k) { const key = k.id.slice(2); return v._k.has(key) ? { type: 'kana', url: 'audio/v/' + voiceSel + '/' + key + '.mp3' } : null; }
    return v._w.has(text) ? { type: 'word', url: 'audio/v/' + voiceSel + '/w/' + encodeURIComponent(text) + '.mp3' } : null;
  }
  function sourceFor(text) {
    const a = aiFor(text); if (a) return a; // AI 목소리만 (사람 녹음은 뺌)
    return { type: 'tts' };
  }
  // opts.delay: 화면이 바뀌자마자 나오지 않도록 자동 재생은 잠깐 기다렸다가
  function say(text, opts) {
    opts = opts || {};
    stop(); // 새 소리는 앞 소리를 모두 끊고 시작
    return new Promise((resolve) => {
      const go = () => {
        if (!window.speechSynthesis) return resolve();
        try {
          // 아이폰에서 cancel 직후 speak가 씹히는 경우가 있어, 재생 중일 때만 멈춤
          if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
          const sp = opts.raw ? { text, rate: 1 } : spoken(text);
          const u = new SpeechSynthesisUtterance(sp.text);
          const v = opts.voiceName ? (speechSynthesis.getVoices() || []).find(x => x.name === opts.voiceName) : voice;
          u.lang = 'ja-JP'; if (v) u.voice = v; u.rate = opts.rate || sp.rate;
          window.__gqU = u; // 재생 중 가비지 수집 방지
          const t = setTimeout(resolve, 5000);
          u.onend = u.onerror = () => { clearTimeout(t); resolve(); };
          speechSynthesis.speak(u);
        } catch (e) { resolve(); }
      };
      // 녹음이 있는 글자는 사람 목소리로, 실패하면 기계 음성으로
      const src = (opts.raw || opts.voiceName) ? { type: 'tts' } : sourceFor(text);
      const play = src.type === 'tts' ? go : () => {
        (src.type === 'join' ? playPlan(src.plan) : playClip(src.url)).then(() => resolve(), () => go());
      };
      if (opts.delay) pendingT = setTimeout(play, opts.delay); else play();
    });
  }
  // ---- 녹음 (대화용): 아이폰 음성 인식은 두 번째부터 'aborted'로 막혀서, 소리를 직접 녹음해 AI가 받아쓰게 함 ----
  // record(maxMs) → { stop(), done: Promise<{ wav: Blob, ms }>, onLevel }
  // 말을 시작한 뒤 1.2초 조용하면 저절로 멈춤
  function record(maxMs) {
    let stopFn = null, stopped = false;
    const ctl = { stop: () => { stopped = true; stopFn && stopFn(); }, onLevel: null };
    ctl.done = (async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('unavailable');
      try { if (mediaEl && !mediaEl.paused) mediaEl.pause(); } catch (e) {}
      // 아이폰은 버튼을 누른 그 순간에 만들어야 소리 처리가 시작돼서, 마이크 허락을 기다리기 전에 먼저 만듦
      const C = window.AudioContext || window.webkitAudioContext;
      const ctx = new C();
      const resumed = ctx.state === 'suspended' ? ctx.resume().catch(() => {}) : null;
      // 아이폰: 소리 모드가 'playback'(음악 재생 전용)이면 마이크를 못 씀(InvalidStateError) → 녹음 가능 모드로 바꾸고 시작
      try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (e) {}
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
      catch (e) { ctx.close().catch(() => {}); micSession(navigator, false); throw e; }
      if (resumed) await resumed;
      if (ctx.state === 'suspended') { try { await ctx.resume(); } catch (e) {} }
      const src = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(4096, 1, 1);
      const chunks = []; let spoke = false, quietSince = 0, loud = 0;
      const t0 = Date.now();
      return await new Promise((resolve) => {
        const finish = () => {
          if (finish.did) return; finish.did = true;
          try { proc.disconnect(); src.disconnect(); } catch (e) {}
          stream.getTracks().forEach(t => t.stop());
          const rate = ctx.sampleRate; ctx.close().catch(() => {});
          micSession(navigator, false); setTimeout(() => micSession(navigator, false), 400);
          resolve({ wav: toWav16k(chunks, rate), ms: Date.now() - t0, spoke });
        };
        stopFn = finish;
        proc.onaudioprocess = (e) => {
          const d = e.inputBuffer.getChannelData(0); chunks.push(new Float32Array(d));
          let s = 0; for (let i = 0; i < d.length; i++) s += d[i] * d[i];
          const rms = Math.sqrt(s / d.length), now = Date.now();
          ctl.onLevel && ctl.onLevel(rms);
          // 말소리로 치려면 0.25초 이상 소리가 나야 함 (탁 치는 소리·숨소리 하나로는 안 됨)
          if (rms > 0.02) { loud += d.length / ctx.sampleRate; if (loud > 0.25) spoke = true; quietSince = 0; }
          else if (spoke) { if (!quietSince) quietSince = now; else if (now - quietSince > 1200) finish(); }
          if (now - t0 > (maxMs || 10000)) finish();
        };
        src.connect(proc); proc.connect(ctx.destination);
        if (stopped) finish();
      });
    })();
    return ctl;
  }
  // 녹음 조각들 → 16kHz 모노 WAV (AI에 보내기 좋게 작게)
  function toWav16k(chunks, rate) {
    let n = 0; chunks.forEach(c => n += c.length);
    const all = new Float32Array(n); let o = 0; chunks.forEach(c => { all.set(c, o); o += c.length; });
    // 줄일 때 사이 값들을 평균내서(잡음 줄이기), 가장 큰 소리를 0.9에 맞춤(작게 녹음돼도 AI가 잘 듣게)
    const ratio = rate / 16000, m = Math.floor(n / ratio), out = new Float32Array(m);
    let peak = 0;
    for (let i = 0; i < m; i++) {
      const a = Math.floor(i * ratio), b = Math.max(a + 1, Math.floor((i + 1) * ratio));
      let s = 0; for (let j = a; j < b && j < n; j++) s += all[j];
      const v = s / (b - a); out[i] = v; const av = v < 0 ? -v : v; if (av > peak) peak = av;
    }
    const gain = peak > 0.005 ? Math.min(20, 0.9 / peak) : 1, pcm = new Int16Array(m);
    for (let i = 0; i < m; i++) pcm[i] = Math.max(-1, Math.min(1, out[i] * gain)) * 32767;
    return wavBlob(pcm, 16000);
  }

  let lastRec = null;
  // 아이폰이 듣기를 취소(aborted)할 때: 소리 쪽이 마이크를 막고 있는 것 같아서 단계별로 내려놓음
  function releaseAudio(step) {
    try { if (mediaEl) { mediaEl.pause(); mediaEl.removeAttribute('src'); mediaEl.load(); mediaEl.__busy = false; } } catch (e) {}
    try { if (silentEl) { silentEl.pause(); } } catch (e) {}
    try { if (actx && actx.state === 'running') actx.suspend(); } catch (e) {}
    try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e) {}
    if (step >= 2) { try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (e) {} }
  }
  // 반드시 버튼 클릭 안에서 바로 호출 (await 없이)
  // onReady: 아이폰이 실제로 듣기 시작한 순간 (그때 "지금 말하세요" 표시)
  function listen(accept, onPartial, onReady, maxMs) {
    return new Promise((resolve) => {
      let heard = '', settled = false;
      // 틀어 둔 소리(대화 목소리·깨우기용 무음)가 있으면 멈추고 듣기 시작 (겹치면 아이폰 인식이 안 됨)
      try { if (mediaEl && !mediaEl.paused) mediaEl.pause(); } catch (e) {}
      // 아이폰: 'playback'(음악 재생 전용) 모드에선 마이크를 못 씀 → 녹음 가능 모드로 바꾸고 시작 (글자 레슨 말하기)
      try { if (navigator.audioSession && navigator.audioSession.type !== 'play-and-record') navigator.audioSession.type = 'play-and-record'; } catch (e) {}
      const done = (h, err) => {
        if (settled) return; settled = true;
        micSession(navigator, false); setTimeout(() => micSession(navigator, false), 400); // 인식이 완전히 끝난 뒤 한 번 더
        resolve({ heard: h, ok: matchHeard(h, accept), error: err || null });
      };
      const timer = setTimeout(() => stop(), maxMs || 5000);
      let stop = () => done(heard);
      if (dictation) {
        const offs = [];
        offs.push(dictation.onPartial(({ text }) => { onPartial && onPartial(text); if (matchHeard(text, accept)) { heard = text; clearTimeout(timer); dictation.stop().catch(() => {}); done(text); } }));
        offs.push(dictation.onFinal(({ text }) => { heard += text; }));
        offs.push(dictation.onState(({ state, reason }) => {
          if (state === 'listening') onReady && onReady();
          if (state === 'idle') { clearTimeout(timer); offs.forEach(f => f()); if (reason === 'not_granted' || reason === 'unavailable') asrBroken = true; done(heard, reason && reason !== 'stopped' && reason !== 'viewer_stopped' ? reason : null); }
        }));
        stop = () => dictation.stop().catch(() => done(heard));
        dictation.start({ language: 'ja' }).catch((e) => { clearTimeout(timer); offs.forEach(f => f()); if (e && (e.code === 'not_granted' || e.code === 'unavailable')) asrBroken = true; done('', (e && e.code) || 'error'); });
        return;
      }
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) { clearTimeout(timer); asrBroken = true; return done('', 'unavailable'); }
      let tStart = Date.now(), tries = 0;
      const startRec = () => {
        // 앞의 인식이 아직 살아 있으면 정리 (아이폰은 두 개가 겹치면 새 것을 취소함)
        if (lastRec) { try { lastRec.onend = lastRec.onerror = lastRec.onresult = null; lastRec.abort(); } catch (e) {} lastRec = null; }
        const rec = new SR(); lastRec = rec;
        rec.lang = 'ja-JP'; rec.interimResults = true; rec.maxAlternatives = 5; rec.continuous = false;
        rec.onresult = (ev) => {
          const alts = [];
          for (let i = 0; i < ev.results.length; i++) for (let j = 0; j < ev.results[i].length; j++) alts.push(ev.results[i][j].transcript);
          const hit = alts.find(a => matchHeard(a, accept));
          heard = hit || alts[0] || '';
          onPartial && onPartial(heard);
          // 알아들은 순간 바로 채점 (아이폰이 듣기를 끝낼 때까지 기다리지 않음)
          if (hit) { clearTimeout(timer); try { rec.stop(); } catch (e) {} done(hit); }
        };
        let readyFired = false;
        const ready = () => { if (!readyFired) { readyFired = true; onReady && onReady(); } };
        rec.onaudiostart = ready;
        rec.onerror = (ev) => {
          // 시작하자마자 취소되면(아이폰 두 번째 인식) 한 번만 새로 다시 시작
          // 두 번까지: 1) 소리 재생기를 완전히 내려놓고  2) 녹음 가능한 소리 모드로 바꾼 뒤 다시
          if (ev.error === 'aborted' && tries < 2 && !heard && Date.now() - tStart < 2500) {
            tries++; rec.onend = null; lastRec = null;
            releaseAudio(tries);
            setTimeout(() => { try { tStart = Date.now(); startRec(); } catch (e) { clearTimeout(timer); done('', 'aborted'); } }, tries === 1 ? 300 : 600);
            return;
          }
          if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') asrBroken = true;
          clearTimeout(timer); done(heard, ev.error + (tries ? ' ' + (tries + 1) + '번' : ''));
        };
        rec.onend = () => { if (lastRec === rec) lastRec = null; clearTimeout(timer); done(heard); };
        stop = () => { try { rec.stop(); } catch (e) { done(heard); } };
        rec.start();
      };
      try { startRec(); } catch (e) { clearTimeout(timer); asrBroken = true; done('', 'error'); }
    });
  }
  // 진단: 아이폰에서 소리가 어디서 막히는지 화면에 보여주기 위한 것 (버튼 클릭 안에서 호출)
  // 녹음 재생 단계별 진단 (버튼 클릭 안에서 호출)
  function diagnoseClip(onLine) {
    const out = (s) => onLine(s);
    const url = clipFor('あ');
    out('녹음 개수: ' + clips.size + ' / あ 녹음 경로: ' + (url || '없음'));
    const ctx = audioCtx();
    out('AudioContext: ' + (ctx ? '있음, 상태=' + ctx.state + ', ' + ctx.sampleRate + 'Hz' : '없음'));
    if (!url || !ctx) return;
    if (ctx.state === 'suspended') ctx.resume().then(() => out('resume 후 상태=' + ctx.state), (e) => out('resume 실패: ' + e));
    fetch(url).then(r => { out('파일 받기: ' + r.status + ' ' + (r.headers.get('content-type') || '')); return r.arrayBuffer(); })
      .then(ab => { out('파일 크기: ' + ab.byteLength + ' bytes'); return new Promise((res, rej) => ctx.decodeAudioData(ab, res, (e) => rej(e || new Error('decode 실패')))); })
      .then(buf => { out('해독 성공: ' + buf.duration.toFixed(2) + '초'); bufs.set(url, Promise.resolve(buf)); return playClip(url); })
      .then(() => out('재생 끝 (상태=' + ctx.state + ')'))
      .catch(e => out('실패: ' + (e && (e.message || e.name) || e)));
  }
  function diagnose(onLine) {
    const out = (s) => onLine(s);
    const ss = window.speechSynthesis;
    out('speechSynthesis: ' + (ss ? '있음' : '없음') + ' / Utterance: ' + (window.SpeechSynthesisUtterance ? '있음' : '없음'));
    out('창 안(iframe): ' + (window.top !== window ? '예' : '아니오') + ' / 화면: ' + (document.hidden ? '숨김' : '보임'));
    if (!ss) return;
    const vs = ss.getVoices() || [];
    const ja = vs.filter(v => /^ja/i.test(v.lang));
    out('목소리: 전체 ' + vs.length + '개, 일본어 ' + ja.length + '개');
    ja.forEach(v => out(' - ' + v.name + ' | ' + v.voiceURI + (v.localService ? '' : ' (온라인)')));
    out('선택된 목소리: ' + (voice ? voice.name + ' | ' + voice.voiceURI : '없음(기본값 사용)'));
    out('재생 전 상태: speaking=' + ss.speaking + ', pending=' + ss.pending + ', paused=' + ss.paused);
    try {
      const u = new SpeechSynthesisUtterance('あいうえお');
      u.lang = 'ja-JP'; if (voice) u.voice = voice;
      window.__gqDiagU = u; // 가비지 수집 방지
      const t0 = performance.now(), ms = () => Math.round(performance.now() - t0) + 'ms';
      u.onstart = () => out('시작됨 ' + ms());
      u.onend = () => out('끝남 ' + ms());
      u.onerror = (e) => out('오류: ' + (e.error || e.type) + ' ' + ms());
      ss.speak(u);
      out('speak() 호출함 (cancel 없이)');
      setTimeout(() => out('3초 뒤 상태: speaking=' + ss.speaking + ', pending=' + ss.pending), 3000);
    } catch (e) { out('예외: ' + e.message); }
  }
  function voices() { return window.speechSynthesis ? (speechSynthesis.getVoices() || []) : []; }
  GQ.speech = { record, toWav16k, micSession, playPcmLater, unlockMedia, trimPcm, wavBlob, setAiClips, setVoice, envelopeFor, STOP_FADE, playbackSession, setJoin, setWordClips, wordClipKeys, sourceFor, stop, _activeCount: () => active.size, wordPlan, trimBounds, diagnoseClip, setClips, clipKeys, clipFor, preload, chooseVoice, setPreferred, spoken, diagnose, voices, currentVoice: () => voice, capsOf, matchHeard, init, caps, unlock, say, listen, isBroken: () => asrBroken };
})();
