// AI 대화 상대 (Firebase AI Logic + Gemini Developer API). 대화 화면에 들어갈 때만 불러옴.
(function () {
  const V = '13.4.0';
  // 3.5-flash + 생각 최소 ≈ 3초. (flash-latest는 생각이 길어 수십 초~몇 분이라 대화용으로 못 씀)
  // 안 되면 가벼운 모델로 한 번 더
  const MODELS = [
    { model: 'gemini-3.5-flash', thinking: { thinkingLevel: 'MINIMAL' } },
    { model: 'gemini-flash-lite-latest', thinking: null },
  ];
  const MODEL = MODELS[0].model;
  let modP = null;
  function load() {
    if (modP) return modP;
    const base = 'https://www.gstatic.com/firebasejs/' + V + '/';
    modP = (async () => {
      const appM = await import(base + 'firebase-app.js');
      const aiM = await import(base + 'firebase-ai.js');
      let app = appM.getApps().find(a => a.name === 'talk');
      if (!app) {
        app = appM.initializeApp(GQ.firebaseConfig, 'talk');
        // 앱 확인: 이 사이트에서 온 요청이라는 증명(Fraud Defense = reCAPTCHA Enterprise, 화면엔 안 보임). 2027-01-21부터 필수
        if (GQ.appCheckSiteKey) {
          const acM = await import(base + 'firebase-app-check.js');
          acM.initializeAppCheck(app, { provider: new acM.ReCaptchaEnterpriseProvider(GQ.appCheckSiteKey), isTokenAutoRefreshEnabled: true });
        }
      }
      return { aiM, ai: aiM.getAI(app, { backend: new aiM.GoogleAIBackend() }) };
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
      fixed: S.string(), tip: S.string(), next: S.string(), nextKo: S.string(), sample: S.string(), sampleKo: S.string(),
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
  GQ.ai = { session, load, MODEL };
})();
