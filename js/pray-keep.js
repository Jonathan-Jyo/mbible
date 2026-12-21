// ============================================================================
// PrayKeep — 비밀기도는 "기본은 풀림, 필요할 때만 잠금" (2026-12-20 대표 결정)
// ----------------------------------------------------------------------------
// · PIN 을 한 번 맞게 넣으면 이 기기가 기억한다
//     - 안드로이드 앱: Keystore 로 암호화해 보관(@capgo/capacitor-native-biometric)
//     - 웹·맥·윈도우: 이 기기 저장소(localStorage) — 그 기기를 만지는 사람은 볼 수 있다(대표 확인)
// · 앱을 열면 기억한 PIN 으로 저절로 푼다. 앱을 벗어나도 다시 잠그지 않는다.
// · [🔒 지금 잠그기] 를 누르면 잠기고, 다음에 열 때
//     - 안드로이드: 지문·얼굴·기기 PIN·패턴·비밀번호(기기 인증) → 기억한 PIN 으로 연다
//     - 그 밖: PIN 을 넣는다
// · 저장소 안의 비밀기도 내용은 늘 암호문 그대로다 — 백업 파일에도 암호로 들어간다.
//   (여기서 바뀌는 것은 "열 때 PIN 을 누가 넣어 주나" 뿐)
// · 여기의 키는 백업 접두어(bible-pray-) 밖 — 기억·잠금 상태는 기기마다 따로
// ============================================================================

const PrayKeep = (() => {
  const K_PIN    = "bible-devlock-pray-pin";      // 웹·데스크톱에서 기억한 PIN
  const K_LOCKED = "bible-devlock-pray-locked";   // "1" 이면 사용자가 손으로 잠근 상태
  const K_OFF    = "bible-devlock-pray-off";      // "1" 이면 늘 열어 두기를 끈 기기(예전처럼 매번 PIN)
  const SERVER   = "com.jonathan.biblemem.pray-pin";   // Keystore 보관 이름(바꾸지 않는다)
  const TYPES    = [3, 4, 7];                     // BiometryType: FINGERPRINT · FACE_AUTHENTICATION · DEVICE_CREDENTIAL

  const _nb = () => (typeof window !== "undefined" && window.Capacitor && window.Capacitor.Plugins
    && window.Capacitor.Plugins.NativeBiometric) || null;
  const _get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const _set = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };

  function keepOn() { return _get(K_OFF) !== "1"; }
  function isLockedByUser() { return _get(K_LOCKED) === "1"; }

  // ── 기억하기·꺼내기·잊기 ──────────────────────────────────────────────
  async function remember(pin) {
    if (!keepOn() || !pin) return;
    const nb = _nb();
    if (nb) {
      try { await nb.setCredentials({ server: SERVER, username: "pin", password: pin }); return; }
      catch (e) { /* Keystore 를 못 쓰는 기기 — 아래 저장소로 */ }
    }
    _set(K_PIN, pin);
  }
  async function _recall() {
    const nb = _nb();
    if (nb) {
      try { const c = await nb.getCredentials({ server: SERVER }); if (c && c.password) return c.password; }
      catch (e) { /* 없음 */ }
    }
    return _get(K_PIN);
  }
  async function forget() {
    _set(K_PIN, null);
    const nb = _nb();
    if (nb) { try { await nb.deleteCredentials({ server: SERVER }); } catch (e) {} }
  }

  // ── 앱을 열 때: 손으로 잠그지 않았으면 기억한 PIN 으로 조용히 연다 ─────
  async function autoOpen() {
    if (!keepOn() || isLockedByUser() || !PrayCrypt.isSetup() || PrayCrypt.isUnlocked()) return false;
    const pin = await _recall();
    if (!pin) return false;
    try { await PrayCrypt.unlock(pin); return true; }
    catch (e) { await forget(); return false; }   // PIN 이 바뀌었으면 기억을 지운다
  }

  // PIN 으로 연 뒤(또는 PIN 을 처음 정한 뒤): 기억하고 잠금 표시를 푼다
  async function afterPinUnlock(pin) {
    _set(K_LOCKED, null);
    await remember(pin);
  }

  function lockNow() {
    PrayCrypt.lock();
    _set(K_LOCKED, "1");
  }

  // ── 안드로이드: 기기 인증으로 열기 ────────────────────────────────────
  async function deviceAvailable() {
    const nb = _nb();
    if (!nb) return false;
    try { const r = await nb.isAvailable({ useFallback: true }); return !!(r && r.isAvailable); }
    catch (e) { return false; }
  }
  // 성공하면 true, 취소·실패면 false(→ PIN 칸으로). 기억한 PIN 이 없으면 false
  async function deviceUnlock() {
    if (!(await deviceAvailable())) return false;
    const pin = await _recall();
    if (!pin) return false;
    try {
      await _nb().verifyIdentity({ reason: "비밀기도를 엽니다", title: "비밀기도 열기",
                                   subtitle: "지문·얼굴 또는 화면 잠금", allowedBiometryTypes: TYPES, maxAttempts: 5 });
    } catch (e) { return false; }
    try { await PrayCrypt.unlock(pin); }
    catch (e) { await forget(); return false; }
    _set(K_LOCKED, null);
    return true;
  }

  // 늘 열어 두기 켜고 끄기 — 끄면 기억을 지우고 예전처럼(앱을 벗어나면 잠김, 열 때마다 PIN)
  async function setKeep(on) {
    _set(K_OFF, on ? null : "1");
    if (!on) await forget();
  }

  return { keepOn, setKeep, isLockedByUser, remember, forget, autoOpen, afterPinUnlock, lockNow,
           deviceAvailable, deviceUnlock };
})();
