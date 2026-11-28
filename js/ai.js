// AI 대화 상대 (Firebase AI Logic + Gemini Developer API). 대화 화면에 들어갈 때만 불러옴.
(function () {
  const V = '13.4.0';
  // 3.5-flash + 생각 최소 ≈ 3초. (flash-latest는 생각이 길어 수십 초~몇 분이라 대화용으로 못 씀)
  // 안 되면 가벼운 모델로 한 번 더
  // 무료 한도: 3.5-flash는 하루 20번뿐이라 맨 뒤로. lite가 가장 빠름(약 1.6초)
  const MODELS = [
    { model: 'gemini-flash-lite-latest', thinking: null },
    { model: 'gemini-3-flash-preview', thinking: { thinkingLevel: 'MINIMAL' } },
    { model: 'gemini-3.5-flash', thinking: { thinkingLevel: 'MINIMAL' } },
  ];
  const MODEL = MODELS[0].model;
  let modP = null;
  function load() {
    if (modP) return modP;
    const base = 'https://www.gstatic.com/firebasejs/' + V + '/';
    modP = (async () => {
      const appM = await import(base + 'firebase-app.js');
      const aiM = await import(base + 'firebase-ai.js');
      const app = appM.getApps().find(a => a.name === 'talk') || appM.initializeApp(GQ.firebaseConfig, 'talk');
      // 앱 확인: 이 사이트에서 온 요청이라는 증명(Fraud Defense = reCAPTCHA Enterprise, 화면엔 안 보임).
      // 2027-01-21부터 필수, AI 목소리 모델은 지금도 필수
      let check = null;
      if (GQ.appCheckSiteKey) {
        const acM = await import(base + 'firebase-app-check.js');
        const inst = acM.initializeAppCheck(app, { provider: new acM.ReCaptchaEnterpriseProvider(GQ.appCheckSiteKey), isTokenAutoRefreshEnabled: true });
        check = () => acM.getToken(inst).then(t => t.token);
      }
      return { aiM, check, ai: aiM.getAI(app, { backend: new aiM.GoogleAIBackend() }) };
    })().catch(e => { modP = null; throw e; });
    return modP;
  }
  function friendly(e) {
    const m = String((e && e.message) || e);
    if (/App Check|\[40[13] /i.test(m)) return 'AI 사용이 막혀 있어요 (Firebase 앱 확인 설정). 잠시 뒤에 다시 해주세요';
    if (/429|quota|exhausted/i.test(m)) return 'AI가 잠깐 쉬어야 해요 (무료 한도). 1분쯤 뒤에 다시 시도를 눌러 주세요';
    if (/timeout/i.test(m)) return 'AI 대답이 너무 늦어요. 인터넷을 확인하고 다시 해주세요';
    if (/fetch|network|Failed to/i.test(m)) return 'AI에 연결하지 못했어요. 인터넷을 확인해 주세요';
    return 'AI가 대답하지 못했어요. 다시 해주세요';
  }
  const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

  // 대화 한 판. start() → 첫 질문, reply(대답) → 채점 + 다음 질문
  async function session(topic) {
    const { aiM, ai } = await load();
    const S = aiM.Schema;
    const schema = S.object({ properties: {
      grade: S.enumString({ enum: ['perfect', 'ok', 'close', 'wrong'] }),
      fixed: S.string(), tip: S.string(), next: S.string(), nextKo: S.string(), nextRead: S.string(),
      sample: S.string(), sampleKo: S.string(), sampleRead: S.string(),
    } });
    const makeChat = (m, history) => aiM.getGenerativeModel(ai, {
      model: m.model, systemInstruction: GQ.talk.systemFor(topic),
      generationConfig: Object.assign({ responseMimeType: 'application/json', responseSchema: schema, temperature: 0.9 }, m.thinking ? { thinkingConfig: m.thinking } : {}),
    }).startChat({ history: history || [] });
    let mi = 0, chat = makeChat(MODELS[0]);
    let turn = 0;
    // 성공한 주고받기만 직접 기록 (chat.getHistory()는 느린 요청이 끝날 때까지 기다려서 못 씀)
    const history = [];
    async function send(text) {
      try {
        // 다음 모델이 남아 있으면 8초만 기다리고 넘어감(느린 날 대비), 마지막 모델은 20초
        const r = await withTimeout(chat.sendMessage(text), mi + 1 < MODELS.length ? 8000 : 20000);
        const raw = r.response.text();
        const out = GQ.talk.cleanTurn(JSON.parse(raw));
        history.push({ role: 'user', parts: [{ text }] }, { role: 'model', parts: [{ text: raw }] });
        return out;
      } catch (e) {
        // 첫 모델이 늦거나 안 되면, 지금까지 대화를 그대로 들고 다음 모델로 바꿔서 한 번 더
        // (1분 한도 429도 모델마다 따로라 바꾸면 이어짐). 바꾼 뒤엔 그 판 끝까지 그 모델로
        if (mi + 1 < MODELS.length && !/App Check|\[40[13] /i.test(String(e && e.message))) {
          mi++; chat = makeChat(MODELS[mi], history.slice());
          return send(text);
        }
        const err = new Error(friendly(e)); err.cause = e; throw err;
      }
    }
    return {
      start: () => send('会話をはじめてください。役として短くあいさつして、最初の質問をnextに。grade=perfect、fixedとtipは空。(seed ' + Math.floor(Math.random() * 1e6) + ')'),
      reply: (answer) => {
        const last = turn + 1 >= GQ.talk.TURNS; // 실패해서 다시 보내도 몇 번째인지 안 밀리게, 성공했을 때만 셈
        return send('学習者の答え: ' + (answer || '(無回答)') + '\n' + (last
          ? 'これが最後の答えです。採点して、nextは短いお別れのあいさつだけ(質問しない)。sampleは空。'
          : '採点して、次の質問をnextに。')).then(r => { turn++; return r; });
      },
      get turn() { return turn; },
    };
  }
  // ---- AI 목소리: Gemini 음성 모델로 문장을 읽은 소리(24kHz 16비트 PCM)를 받아옴 ----
  // 무료 한도가 작아서(모델마다 분·하루 몇 번) 두 모델을 번갈아 쓰고, 같은 문장은 다시 안 만듦
  const VOICE_MODELS = ['gemini-3.1-flash-tts-preview', 'gemini-2.5-flash-preview-tts'];
  const VOICE_NAME = 'Kore';
  const voiceCache = new Map();
  async function voiceOnce(model, text) {
    const { check } = await load();
    const c = GQ.firebaseConfig;
    const headers = { 'Content-Type': 'application/json', 'x-goog-api-key': c.apiKey };
    if (check) headers['X-Firebase-AppCheck'] = await check();
    const r = await withTimeout(fetch('https://firebasevertexai.googleapis.com/v1beta/projects/' + c.projectId + '/models/' + model + ':generateContent', {
      method: 'POST', headers,
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: 'Read this Japanese aloud slowly and clearly, in a warm friendly voice: ' + text }] }],
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE_NAME } } } },
      }),
    }), 20000);
    if (!r.ok) throw new Error('voice ' + r.status);
    const j = await r.json();
    const part = (((j.candidates || [])[0] || {}).content || {}).parts || [];
    const d = part.find(p => p.inlineData) ; if (!d) throw new Error('voice empty');
    const rate = +((d.inlineData.mimeType || '').match(/rate=(\d+)/) || [])[1] || 24000;
    const bin = atob(d.inlineData.data), pcm = new Int16Array(bin.length >> 1);
    for (let i = 0; i < pcm.length; i++) pcm[i] = (bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8)) << 16 >> 16;
    return { pcm, rate };
  }
  // Azure 나나미 목소리 (글자 레슨과 같은 목소리). 구글 Apps Script 중간 서버가 Azure 키를 숨기고 대신 부름.
  // Apps Script는 따로 머리글을 못 받아서 text/plain 본문에 토큰을 같이 넣음 (그래야 CORS 사전 확인 없이 감)
  async function azureVoice(text) {
    const { check } = await load();
    const token = check ? await check() : '';
    // 빠른 중간 서버(Vercel, 도쿄)가 있으면 먼저: mp3를 그대로 받음
    if (GQ.voiceFastUrl) {
      try {
        const r = await withTimeout(fetch(GQ.voiceFastUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ text, token }) }), 8000);
        if (r.ok && /audio/.test(r.headers.get('content-type') || '')) {
          const blob = await r.blob();
          if (blob.size > 500) return { blob };
        }
      } catch (e) {}
    }
    const r = await withTimeout(fetch(GQ.voiceUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ text, token }) }), 15000);
    if (!r.ok) throw new Error('azure voice ' + r.status);
    const j = await r.json();
    if (!j.audio) throw new Error('azure voice ' + (j.error || 'empty'));
    const bin = atob(j.audio);
    if (j.type) { // mp3 (작아서 휴대폰에서 빨리 받음)
      const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return { blob: new Blob([bytes], { type: j.type }) };
    }
    const pcm = new Int16Array(bin.length >> 1);
    for (let i = 0; i < pcm.length; i++) pcm[i] = (bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8)) << 16 >> 16;
    return { pcm, rate: j.rate || 24000 };
  }
  let voiceTurn = 0;
  function voice(text) {
    text = String(text || '').trim();
    if (!text) return Promise.reject(new Error('empty'));
    if (voiceCache.has(text)) return voiceCache.get(text);
    const first = voiceTurn++ % VOICE_MODELS.length; // 한 모델 한도를 아끼려고 번갈아
    const order = [VOICE_MODELS[first], VOICE_MODELS[1 - first]];
    const gemini = () => voiceOnce(order[0], text).catch(() => voiceOnce(order[1], text));
    // Azure 먼저(빠르고 넉넉함), 안 되면 Gemini 목소리(하루 20문장)
    const p = GQ.voiceUrl ? azureVoice(text).catch(gemini) : gemini();
    voiceCache.set(text, p); p.catch(() => voiceCache.delete(text));
    return p;
  }
  // ---- 받아쓰기: 녹음(WAV)을 AI가 듣고 일본어를 히라가나·가타카나로 적음 ----
  const blobB64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); });
  async function transcribe(wav, hint) {
    const { aiM, ai } = await load();
    const data = await blobB64(wav);
    // 질문은 알려주지 않음: 알려주면 잘 안 들릴 때 질문을 그대로 적어 버림
    const prompt = '日本語を勉強中の韓国人の短い発話の録音です。\n'
      + '録音を聞いて、本当に聞こえた音だけをそのまま書き取ってください。聞き取れない部分を推測で補わない。まったく聞き取れなければ「?」だけを出力。'
      + 'ひらがなとカタカナだけ(漢字なし)、文節の間にだけ半角スペース(例: ふくろ は いりません / はい おねがいします。ます・ません・です は前の語にくっつける)。'
      + '間違っていても直さず、聞こえたとおりに。韓国語で話していたら聞こえたとおりハングルで。何も聞こえなければ空。書き取った文だけを出力。';
    let last;
    // 3.1-flash-lite: 잡음만 있으면 "?"라고 정직하게 답하고 가장 빠름(약 1.8초). 다른 모델은 잡음에서 문장을 지어냄
    const order = [{ model: 'gemini-3.1-flash-lite', thinking: null, wait: 6000 }, Object.assign({ wait: 12000 }, MODELS[0])];
    for (const m of order) {
      try {
        const model = aiM.getGenerativeModel(ai, { model: m.model, generationConfig: Object.assign({ temperature: 0 }, m.thinking ? { thinkingConfig: m.thinking } : {}) });
        const r = await withTimeout(model.generateContent([{ inlineData: { data, mimeType: 'audio/wav' } }, prompt]), m.wait);
        const text = r.response.text().trim().replace(/^["「『]|["」』]$/g, '').trim();
        // 못 알아들었거나, 질문을 그대로 베낀 것 같으면 빈칸 (틀린 문장을 넣는 것보다 "다시 말해 주세요"가 나음)
        if (!text || /^[?？\s]+$/.test(text)) return '';
        if (hint && GQ.talk.copiedQuestion(text, hint)) return '';
        return text;
      } catch (e) { last = e; }
    }
    const err = new Error(friendly(last)); err.cause = last; throw err;
  }

  // ---- 미리 준비: 홈 화면에 있는 동안 오늘의 대화 첫 질문과 그 목소리를 만들어 둠 → 누르면 바로 시작 ----
  const pre = new Map(); // topicId → Promise<{ sess, first }>
  function prefetch(topic) {
    if (pre.has(topic.id)) return pre.get(topic.id);
    const p = session(topic).then(s => s.start().then(first => {
      voice(first.next).catch(() => {});
      return { sess: s, first };
    }));
    pre.set(topic.id, p); p.catch(() => pre.delete(topic.id));
    return p;
  }
  // 하나씩 차례로 (1분 한도에 안 걸리게)
  let warming = null;
  function prewarm(topics) {
    if (warming) return warming;
    warming = (async () => {
      try { const { check } = await load(); if (check) await check(); } catch (e) { return; }
      for (const t of topics || []) { try { await prefetch(t); } catch (e) { break; } }
    })().finally(() => { warming = null; });
    return warming;
  }
  // 준비된 게 있으면 꺼내 씀(한 번만). 없으면 새로
  function begin(topic) {
    const p = pre.get(topic.id); pre.delete(topic.id);
    return p ? p.catch(() => fresh()) : fresh();
    function fresh() { return session(topic).then(s => s.start().then(first => ({ sess: s, first }))); }
  }
  GQ.ai = { session, load, voice, transcribe, prewarm, begin, MODEL };
})();
