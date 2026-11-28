// Firebase 연결 설정 (웹 앱용 공개 값 — 비밀번호가 아님. 보안은 Firestore 규칙으로 지킴)
GQ.firebaseConfig = {
  apiKey: "AIzaSyAmhIt_kTLBO3cY0V6S-neJ2V9kqaKa-Mg",
  authDomain: "nihongo-league.firebaseapp.com",
  projectId: "nihongo-league",
  storageBucket: "nihongo-league.firebasestorage.app",
  messagingSenderId: "593509682582",
  appId: "1:593509682582:web:d4bab560d792c17a1ea1b7"
};
// 앱 확인(Fraud Defense / reCAPTCHA Enterprise) 사이트 키 — 이것도 공개 값. 비어 있으면 앱 확인 없이 동작
// AI 대화 목소리 중간 서버(Google Apps Script 웹 앱, voice-gas 폴더). 비어 있으면 Gemini 목소리만
// 빠른 목소리 중간 서버(Vercel Edge 도쿄, voice-vercel 폴더). 안 되면 위의 Apps Script로
GQ.voiceFastUrl = "https://nihongo-voice.vercel.app/api/voice";
GQ.voiceUrl ="https://script.google.com/macros/s/AKfycbwK9b8I7aEIGZmRK4UieEAXEj8AF7qJt3UhT3ByaTnDKLJ8bbxPY-1L6eypkua9nagl/exec";
GQ.appCheckSiteKey ="6LfYWjYuAAAAAEiHrxtGzhjzT6p4QRqE8f2P4aqV";
