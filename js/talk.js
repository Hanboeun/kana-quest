// AI 대화 연습: 상황 목록, 하루 3개 고르기, 점수→XP, AI 응답 정리
(function () {
  // cat: travel(여행) / chat(친구 수다) / trade(무역 맛보기)
  // role·scene은 AI에게 주는 설명, ko·emoji는 화면용
  const T = (id, cat, emoji, ko, role, scene) => ({ id, cat, emoji, ko, role, scene });
  const TOPICS = [
    // 여행
    T('ramen', 'travel', '🍜', '라멘집에서 주문하기', 'ラーメン屋の店員', '客が食券なしで注文する。味、麺のかたさ、トッピング、飲み物などを聞く'),
    T('cafe', 'travel', '☕', '카페에서 주문하기', 'カフェの店員', 'ドリンクの種類、サイズ、ホットかアイス、店内か持ち帰りかを聞く'),
    T('konbini', 'travel', '🏪', '편의점 계산대', 'コンビニの店員', 'お弁当を温めるか、袋がいるか、支払い方法などを聞く'),
    T('hotel', 'travel', '🏨', '호텔 체크인', 'ホテルのフロント係', 'チェックイン。名前、泊まる日数、朝ごはん、荷物などを聞く'),
    T('station', 'travel', '🚉', '역에서 길 묻기', '駅員', '客が行きたい場所への行き方をたずねる。どこへ行くか、切符か、何番線かなど'),
    T('taxi', 'travel', '🚕', '택시 타기', 'タクシーの運転手', '行き先、急いでいるか、どこで止まるか、支払い方法を聞く'),
    T('izakaya', 'travel', '🏮', '이자카야에서', '居酒屋の店員', '人数、席、最初の飲み物、おすすめ料理を聞く'),
    T('sushi', 'travel', '🍣', '스시집에서', 'すし屋の店員', '好きなネタ、わさびの有無、お茶、おかわりなどを聞く'),
    T('shopping', 'travel', '🛍️', '옷 가게에서', '服屋の店員', '探している服、サイズ、色、試着、免税などを聞く'),
    T('drugstore', 'travel', '💊', '드럭스토어에서', 'ドラッグストアの店員', 'さがしている物、肌のタイプ、量、免税を聞く'),
    T('lost', 'travel', '🗺️', '길을 잃었을 때', '親切な通行人', '旅行者が道に迷っている。どこへ行きたいか、何で行くかを聞いて助ける'),
    T('onsen', 'travel', '♨️', '온천 료칸에서', '旅館の仲居さん', '温泉の時間、夕ごはんの時間、ふとん、浴衣のサイズを聞く'),
    T('souvenir', 'travel', '🎁', '기념품 가게', 'おみやげ屋の店員', 'だれへのおみやげか、予算、何個、包装するかを聞く'),
    T('airport', 'travel', '✈️', '공항 입국 심사', '入国審査官', '旅行の目的、何日いるか、どこに泊まるか、仕事は何かを聞く'),
    T('photo', 'travel', '📸', '사진 부탁하기', '観光地にいる人', '旅行者に写真をとってほしいと頼まれる。どこで、何枚、縦か横かなど'),
    T('restaurant', 'travel', '🍱', '식당 예약 전화', 'レストランの店員(電話)', '予約の日、時間、人数、名前、苦手な食べ物を聞く'),
    // 친구 수다
    T('weekend', 'chat', '🌤️', '주말에 뭐 했어?', '日本人の友だち', '週末に何をしたか、楽しかったか、だれといたかを気軽に話す'),
    T('food', 'chat', '😋', '좋아하는 음식', '日本人の友だち', '好きな食べ物、きらいな食べ物、韓国料理について話す'),
    T('hobby', 'chat', '🎮', '취미 얘기', '日本人の友だち', '趣味、ひまなときにすること、最近はまっていることを話す'),
    T('korea', 'chat', '🇰🇷', '한국 소개하기', '韓国に興味がある日本人の友だち', '韓国のおすすめの場所、食べ物、ドラマなどを聞く'),
    T('drama', 'chat', '📺', '드라마·애니 수다', 'アニメとドラマが好きな日本人の友だち', '最近見たもの、好きなキャラクター、おすすめを話す'),
    T('weather', 'chat', '☔', '날씨랑 계절', '日本人の友だち', '今日の天気、好きな季節、季節にすることを話す'),
    T('family', 'chat', '🏠', '가족·반려동물', '日本人の友だち', '家族、ペット、いっしょにすることを話す'),
    T('trip', 'chat', '🧳', '일본 여행 계획', '日本人の友だち', '日本でどこへ行きたいか、いつ行くか、何をしたいかを聞く'),
    T('study', 'chat', '📚', '일본어 공부 얘기', '日本人の友だち', 'なぜ日本語を勉強しているか、どうやって勉強しているか、むずかしいことを聞く'),
    // 무역 맛보기 (아주 쉬운 말만)
    T('greeting', 'trade', '🤝', '거래처 첫인사', '日本の取引先の担当者', 'はじめて会う。名前、会社、仕事、名刺交換など、ていねいにかんたんに'),
    T('sample', 'trade', '📦', '샘플 요청하기', '日本の取引先の担当者', 'サンプルがほしいか、何個、いつまでに、どこへ送るかを聞く'),
    T('price', 'trade', '💴', '가격 물어보기', '日本の取引先の担当者', 'どの商品か、何個買うか、ねだんの確認を、かんたんに'),
    T('schedule', 'trade', '📅', '납기 일정 확인', '日本の取引先の担当者', 'いつまでにほしいか、何個か、船か飛行機かを、かんたんに聞く'),
    T('meeting', 'trade', '💻', '화상 회의 시작', '日本の取引先の担当者', 'オンライン会議のはじめのあいさつ。声が聞こえるか、今日の話、時間を聞く'),
  ];
  const byId = new Map(TOPICS.map(t => [t.id, t]));
  const of = (cat) => TOPICS.filter(t => t.cat === cat);

  // 하루 3개: 수다 1 + 여행 2, 약 4일에 한 번은 여행 하나 대신 무역
  function daily(dayKey) {
    const r = GQ.rand.rng('talk|' + dayKey);
    const trade = r() < 0.27;
    const travel = GQ.rand.shuffle(of('travel'), r), chat = GQ.rand.shuffle(of('chat'), r), tr = GQ.rand.shuffle(of('trade'), r);
    return trade ? [travel[0], chat[0], tr[0]] : [travel[0], chat[0], travel[1]];
  }

  const XP = { perfect: 10, ok: 7, close: 4, wrong: 1 };
  const xpFor = (g) => XP[g] || 0;
  const GRADE_MARK = { perfect: '◎', ok: '○', close: '△', wrong: '✕' };

  // 한 판 끝: 그날 처음 끝낸 상황만 XP
  function finish(state, topicId, grades, now) {
    const s = JSON.parse(JSON.stringify(state)), k = GQ.time.dayKey(now);
    if (!s.talk || s.talk.dayKey !== k) s.talk = { dayKey: k, done: {} };
    if (s.talk.done[topicId]) return { state: s, xp: 0 };
    const xp = grades.reduce((a, g) => a + xpFor(g), 0);
    s.talk.done[topicId] = { xp, grades: grades.slice() };
    return { state: xp ? GQ.quests.addXp(s, xp, now) : s, xp };
  }
  function doneToday(state, now) {
    const k = GQ.time.dayKey(now);
    return state.talk && state.talk.dayKey === k ? state.talk.done : {};
  }

  const str = (v) => (v == null ? '' : String(v)).trim();
  const HANGUL = /[가-힣ㄱ-ㆎ]/;
  function cleanTurn(o) {
    o = o && typeof o === 'object' ? o : {};
    // 대답 예시·고친 문장은 일본어여야 함. 한글이 섞이면(이태원 클라쓰 등) 버림
    const sample = HANGUL.test(str(o.sample)) ? '' : str(o.sample);
    return {
      grade: XP[o.grade] ? o.grade : 'close',
      fixed: HANGUL.test(str(o.fixed)) ? '' : str(o.fixed), tip: str(o.tip), next: str(o.next), nextKo: str(o.nextKo), nextRead: str(o.nextRead),
      sample, sampleKo: sample ? str(o.sampleKo) : '', sampleRead: sample ? str(o.sampleRead) : '',
    };
  }
  // 같은 말을 글자만 다르게 쓴 건지 (히라가나/가타카나/한글 발음). 그러면 '고친 문장'을 안 보여줌
  function soundKey(s) {
    s = String(s || '');
    const k = HANGUL.test(s) ? s : hangul(s);
    return k.replace(/[\s.,!?。、！？「」-]/g, '');
  }
  function sameAnswer(a, b) {
    const ka = soundKey(a), kb = soundKey(b);
    return !!ka && ka === kb;
  }
  // 받아쓰기 결과가 질문을 거의 통째로 베낀 건지 (대답이 질문 일부를 되풀이하는 건 괜찮음)
  function copiedQuestion(heard, question) {
    const h = soundKey(heard), q = soundKey(question);
    if (!h || !q) return false;
    if (h === q) return true;
    // 질문의 90% 넘게 같은 글자로 이어져 있으면 베낀 것
    return h.length >= q.length * 0.9 && (q.includes(h) || h.includes(q));
  }

  // ---- 일본어 발음을 한글로 (힌트용). 히라가나·가타카나만 있는 문장만, 한자가 있으면 '' ----
  const ONE = {};
  ('あ아い이う우え에お오か카き키く쿠け케こ코が가ぎ기ぐ구げ게ご고さ사し시す스せ세そ소ざ자じ지ず즈ぜ제ぞ조' +
   'た타ち치つ츠て테と토だ다ぢ지づ즈で데ど도な나に니ぬ누ね네の노は하ひ히ふ후へ헤ほ호ば바び비ぶ부べ베ぼ보' +
   'ぱ파ぴ피ぷ푸ぺ페ぽ포ま마み미む무め메も모や야ゆ유よ요ら라り리る루れ레ろ로わ와を오ゔ부' +
   'ぁ아ぃ이ぅ우ぇ에ぉ오ゃ야ゅ유ょ요ゎ와').replace(/(.)(.)/g, (_, k, h) => { ONE[k] = h; return ''; });
  const TWO = {};
  ('きゃ캬きゅ큐きょ쿄ぎゃ갸ぎゅ규ぎょ교しゃ샤しゅ슈しょ쇼じゃ자じゅ주じょ조ちゃ차ちゅ추ちょ초' +
   'にゃ냐にゅ뉴にょ뇨ひゃ햐ひゅ휴ひょ효びゃ뱌びゅ뷰びょ뵤ぴゃ퍄ぴゅ퓨ぴょ표みゃ먀みゅ뮤みょ묘りゃ랴りゅ류りょ료' +
   'ふぁ화ふぃ피ふぇ페ふぉ포ふゅ퓨てぃ티でぃ디とぅ투どぅ두ちぇ체しぇ셰じぇ제うぃ위うぇ웨うぉ워いぇ예' +
   'ゔぁ바ゔぃ비ゔぇ베ゔぉ보つぁ차つぃ치つぇ체つぉ초くぁ콰ぐぁ과').replace(/(..)(.)/g, (_, k, h) => { TWO[k] = h; return ''; });
  const VOWEL_O = /[오코고소조토도노호보포모요로쿄교쇼조초뇨효뵤표묘료]$/, VOWEL_U = /[우쿠구스즈츠즈누후부푸무유루큐규슈주추뉴휴뷰퓨뮤류]$/;
  // 받침 붙이기 (ㄴ=4, ㅅ=19)
  function addFinal(s, f) {
    const c = s.charCodeAt(s.length - 1);
    if (c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 === 0) return s.slice(0, -1) + String.fromCharCode(c + f);
    return s + (f === 4 ? 'ㄴ' : 'ㅅ');
  }
  function hangulWord(w) {
    let out = '', small = false;
    for (let i = 0; i < w.length; i++) {
      const c = w[i], two = TWO[c + (w[i + 1] || '')];
      if (c === 'っ') { small = true; continue; }
      if (small) { small = false; if (out && c !== 'ー') out = addFinal(out, 19); }
      if (two) { out += two; i++; continue; }
      if (c === 'ん') { out = out ? addFinal(out, 4) : '응'; continue; }
      if (c === 'ー') { out += '-'; continue; }
      // 오/우 뒤의 う는 길게 (おう→오-, くう→쿠-)
      if (c === 'う' && i > 0 && (VOWEL_O.test(out) || VOWEL_U.test(out))) { out += '-'; continue; }
      // 낱말 끝의 は·へ는 조사로 보고 와·에
      if (i === w.length - 1 && i > 0 && (c === 'は' || c === 'へ')) { out += c === 'は' ? '와' : '에'; continue; }
      out += ONE[c] || c;
    }
    return out;
  }
  function hangul(text) {
    const s = String(text || '').normalize('NFKC').replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
    if (/[㐀-鿿]/.test(s)) return '';
    // 낱말 단위로 (띄어쓰기·문장부호 기준). 문장부호는 한국식으로
    return s.replace(/[ぁ-ゖー]+/g, (w) => (w === 'は' ? '와' : w === 'へ' ? '에' : hangulWord(w)))
      .replace(/。/g, '.').replace(/、/g, ', ').replace(/！/g, '!').replace(/？/g, '?').replace(/\s+/g, ' ').replace(/ ([.,!?])/g, '$1').replace(/([.,!?])(?=[^\s.,!?])/g, '$1 ').trim();
  }

  const TURNS = 5;
  function systemFor(topic) {
    return [
      'あなたは日本語の会話練習の相手です。役: ' + topic.role + '。場面: ' + topic.scene + '。',
      '学習者は韓国人の日本語初心者で、ひらがなとカタカナしか読めません。',
      'ルール:',
      '- 日本語は必ずひらがなとカタカナだけで書く。漢字は一文字も使わない(next・fixed・sampleすべて)。例: ×ご注文 → ○ごちゅうもん、×水 → ○みず、×何 → ○なに、×円 → ○えん。数字はそのままでよい。単語の間に半角スペースを入れて読みやすくする。',
      '- 質問は短く、一度に一つだけ。初心者が一言か一文で答えられるやさしい質問にする。',
      '- 役になりきって、相手の答えに自然に反応してから次の質問をする(反応も質問もnextに入れる。2文以内)。',
      '- grade: 意味も文法も自然=perfect、通じるが少し不自然・小さな間違い=ok、意味は近いが間違いが目立つ=close、通じない・韓国語や無回答=wrong。マイクの聞き取りなので、漢字やひらがなの表記ちがい・句読点は減点しない。',
      '- fixed: 学習者の答えを自然な日本語に直した文(ひらがな・カタカナだけ)。正しければそのまま。',
      '- 学習者の答えはハングルで書かれていることがある(音声入力で日本語の音がハングルになる。例: 오모시로이 = おもしろい)。その場合は日本語の発音として読んで採点する。音が正しければ表記のちがいは減点しない。',
      '- tip: 韓国語で一文、やさしく具体的に(どこがどう違うか)。完璧ならほめる。同じ言葉を「AではなくA」のように言わない。音がちがう時だけ、学習者の言った音と正しい音をハングルで並べ、日本語も添える(例: 「오모시초이」가 아니라「오모시로이(おもしろい)」예요)。',
      '- nextKo: nextの韓国語訳。sample: nextへの答えの例(ひらがな・カタカナだけ、短く。ハングルは絶対に使わない。韓国の地名・料理・ドラマ名もカタカナで。例: キムチチゲ、ソウル、イテウォンクラス)。sampleKo: その韓国語訳。',
      '- nextRead・sampleRead: nextとsampleの日本語の発音をハングルで書いたもの(意味ではなく音)。単語の区切りはスペース、長音は「-」、っは次の子音のパッチム(ㅅ)、んは「ㄴ」パッチム。例: いらっしゃいませ→이랏샤이마세、ラーメン を ください→라-멘 오 쿠다사이、おちゃ→오챠、きって→킷테。',
    ].join('\n');
  }

  GQ.talk = { hangul, sameAnswer, copiedQuestion, TOPICS, byId, daily, xpFor, finish, doneToday, cleanTurn, systemFor, TURNS, GRADE_MARK };
})();
