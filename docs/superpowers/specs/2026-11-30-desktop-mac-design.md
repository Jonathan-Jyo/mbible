# 항상예수께로 맥(데스크톱) 판 — 설계

- 날짜: 2026-11-30 · 요청: 대표 「salt 판을 맥용(실리콘·인텔) dmg 로도 묶어줘」
- 저장소: `/Users/ipentech/claude_code/Jonathan_CD/성경절암송`

## 1. 왜 · 누구를 위해

- **대표 본인의 맥에서 쓴다**(나눠 주지 않는다). 책상에서 큰 화면으로 쓰려는 것.
- **tojesus 폴더의 말씀 듣기가 반드시 되어야 한다**(대표). 이것이 되지 않으면 맥 판은 실패다.
- 이 일이 끝나면 **윈도우 PC 에서 윈도우 판도 만든다**(대표). 그래서 맥에만 묶이는 방법을 쓰지 않는다.

## 2. 목표 · 하지 않을 것 · 실패로 볼 것

목표
1. 애플 실리콘용 dmg · 인텔용 dmg 두 개(하나로 합친 범용판은 크기가 두 배라 하지 않는다).
2. 정식(salt) 판 화면 전부가 맥 창 안에서 돈다 — 첫화면·성경읽기·성경암송·매일기도·매일찬양·매일나눔·주간 회고·말씀듣기·진단.
3. 말씀듣기: 맥의 tojesus 폴더를 한 번 고르면, 안드로이드처럼 `/_tojesus_/경로` 로 그 자리에서 흘려 재생한다(되감기·건너뛰기 = Range 요청). 들은 자리·들음 횟수(TjAudio)는 그대로.
4. 화면을 옮겨도 소리가 끊기지 않는다 — 안드로이드의 「숨은 재생 화면(player.html · PlayerHost)」을 맥에서도 같은 모양으로 둔다(아래 4-③). 성경을 읽으면서 말씀·찬양을 듣는 것이 안드로이드에서 쓰던 방식이라서.
5. 재등록: tojesus 의 자료(화잇 저서 .wdb · 주석 등)를 앱 안으로 들이는 흐름(`Tojesus` 재등록)이 맥에서도 된다.
6. 판 번호는 `js/version.js` 한 곳에서. 맥 판은 정식 판 번호(name, 예: 5.36.5)를 그대로 쓰고, 화면 판 표시 옆에 「맥」을 붙인다.

하지 않을 것(이번 판)
- 애플 개발자 서명·공증 · 자동 업데이트 · 맥 앱 스토어.
- 찬양 알람(PraiseAlarm — 앱이 꺼져 있어도 울리기), 연락처·음성 인식·공유(안드로이드 전용 부품).
- 미디어 키·제어 센터 「지금 재생 중」(다음 판 후보).
- tojesus 의 압축 넣기(zipList·zipExtract), 매일찬양이 tojesus/praise 로 곡을 복사·이동하는 일(praiseCopy·praiseWrite*·attachMigrate), 위치 등록(PraiseLink) — 맥에서는 「그 자리에서 읽기」만.
- light · mini 판의 맥용.
- 웹판(Netlify)은 그대로 멈춘 상태.

실패로 볼 것
- 맥 판 때문에 안드로이드 세 판의 동작이 바뀌는 것. 고친 웹 코드는 안드로이드에서 지금과 똑같이 돌아야 한다.
- 맥에만 통하는 길(경로 구분자 `/` 고정, 맥 전용 API)로 짜서 윈도우 판 때 다시 짜야 하는 것.
- 없는 부품을 부르다 화면이 멈추는 것(안드로이드 전용 단추는 감추거나 「맥에서는 안 됩니다」로 알린다).

## 3. 조건

- 맥: 대표 맥(애플 실리콘). 인텔 dmg 는 만들기만 하고, 인텔 맥 실물 시험은 할 수 없으면 그렇다고 적는다.
- 서명 없음 → 처음 열 때 「확인 없이 열기」가 필요하다. 애플 실리콘은 서명이 아예 없으면 실행되지 않으므로 **임시 서명(ad-hoc)** 은 한다.
- 웹 자산은 지금 `scripts/sync-www.sh` 가 만드는 `www/`(약 195MB, 기본 음성 audio 포함)를 그대로 쓴다.
- 대표 규칙: 커밋·푸시는 빌드 때 한 번에 · 드라이브 올리기는 대표가 청할 때만 · `.claude/launch.json`·`Youtube-Download.jpg` 는 커밋하지 않는다.

## 4. 만드는 길

### 고려한 길(대표가 A 를 받음, 윈도우 판 계획으로 A 가 더 분명해짐)

| | A. Electron (고름) | B. Tauri | C. 크롬 「앱으로 설치」 + 작은 서버 |
|---|---|---|---|
| 엔진 | Chromium — 안드로이드 WebView·우리 시험 크롬과 같은 계열 | 맥은 WebKit(사파리) — 화면 차이 위험, 폴더 열기 기능 없음 | 크롬 |
| 윈도우 | 같은 코드로 | 같은 코드(윈도우는 WebView2) | 같은 방법 |
| 크기 | dmg 하나 약 300MB | 약 200MB | 없음 |
| 흠 | 큼 | Rust 도구·사파리용 고침 | dmg 아님, 서버를 늘 켜 둠 |

### ① 껍데기와 자리

- 저장소 안 새 폴더 `desktop/` — 자기 `package.json`(electron · electron-builder). 뿌리의 `package.json`(Capacitor) 은 건드리지 않는다.
- 빌드 스크립트 `scripts/build-desktop.sh`(나중에 윈도우용으로 같은 일을 하는 node 스크립트가 낫다 — 빌더 판단): `sync-www.sh` → `desktop/` 로 www 담기 → electron-builder 로 `--mac dmg --arm64` · `--mac dmg --x64` → `산출물DMG/항상예수께로-맥-<판>-arm64.dmg` · `-x64.dmg`.
- 판 번호: 빌드 때 `js/version.js` 의 name 을 읽어 electron-builder 에 넘긴다(숫자를 다른 파일에 적지 않는다).

### ② 화면을 싣는 주소 — `app://` 스킴

- 화면은 파일(file://)이 아니라 앱 전용 주소 `app://local/index.html` 로 싣는다(Electron `protocol.handle`). 그래야 화면이 쓰는 절대 주소 `/_tojesus_/…` 가 같은 주소 아래에서 풀리고, localStorage·IndexedDB 가 한 출처(origin)에 고정된다.
- `app://local/<그 밖의 경로>` → 앱 안 www 파일.
- `app://local/_tojesus_/<경로>` → 고른 tojesus 폴더 안의 파일. **Range 요청을 받아 206 으로 조각을 돌려준다**(TojesusMedia.java 와 같은 약속). 경로는 폴더 밖으로 나가지 못하게 막는다(`..` · 절대 경로 거절 — TojesusLink.safeRel 과 같은 규칙).
- 서비스 워커(sw.js)는 맥 판에서 등록하지 않거나, 등록해도 `/_tojesus_/` 를 건드리지 않게 한다(안드로이드와 같은 주의 — 빌더 확인).

### ③ 숨은 재생 창 — 화면을 옮겨도 소리가 이어지게

- 안드로이드: 보이지 않는 작은 웹 화면(player.html)이 소리를 내고, 각 화면은 `BgPlay.engine(명령)` 으로 리모컨 노릇을 하며 `"engine"` 알림으로 상태를 받는다(js/play-engine.js 349~ 줄).
- 맥: 보이지 않는 창(BrowserWindow, show:false)에 `app://local/player.html` 을 싣고, 주 창과 그 창 사이를 Electron 의 IPC 로 잇는다.
  - 주 창(리모컨) 쪽 preload: `Capacitor.Plugins.BgPlay` 의 `engine(명령)` · `addListener("engine")`(js/play-engine.js 349~355).
  - 숨은 창(엔진) 쪽 preload: Capacitor 모양이 **아니라** 안드로이드 PlayerHost 가 넣는 `window.NativeEngine` 모양 — `post · ready · bgStart · bgPaused · bgProgress · bgIdle · bgStop` 과, 명령을 받는 `window.__engineCmd` · 미디어 단추를 받는 `window.__bgAction`(player.html 19, js/play-engine.js 379~394). (검토에서 바로잡음)
- 알림 줄·잠금화면 대신: 맥의 미디어 키(재생/정지·다음·이전)·제어 센터 「지금 재생 중」은 Media Session 이 맡는다. 지금 Media Session 은 브라우저 길(`useLocal` → `attachBrowserExtras`, js/play-engine.js 317·344)에만 있고 엔진 길(`host()`)에는 없다 — **이번 판에서는 미디어 키를 하지 않는다**(제 판단: 꼭 돼야 할 것은 재생이고 단추는 화면에 있다). 다음 판 후보로 적어 둔다.
- 앱 창을 닫으면 숨은 창도 닫고 앱을 끝낸다(맥 관례대로 독에 남기지 않는다 — 내 맥에서 쓰는 앱이라 단순하게).

### ④ 웹 쪽이 보는 「네이티브」 — 미리 싣는 다리(preload)

- 주 창·숨은 창 모두에 preload 로 `window.Capacitor` 를 꾸며 넣는다: `isNativePlatform() → true` · `getPlatform() → "electron"` · `Plugins` 에는 **맥에서 만든 것만**.
  - `TojesusFolder`: `status` · `pick`(폴더 고르기 창) · `forget` · `scan` · `ensureDirs` · `openRead` · `readNext` · `closeRead` · `allFilesStatus`·`requestAllFiles`(둘 다 늘 허락됨 — `requestAllFiles` 가 없으면 자동 찾기를 건너뛴다, js/tojesus-folder.js 45 · js/listen-app.js 382~393) · `findDefault`(아래 ⑤). 쓰기 쪽(ensureDirs·praiseWrite*·praiseDropPart·deleteDoc)은 7항 결정에 따른다. zip 은 「맥에서는 안 됩니다」로 거절.
  - `BgPlay`: ③ 의 다리.
  - `AppExit.exit`: 앱 끝내기.
  - `RendererLog`: 진단 화면이 부르면 빈 기록을 돌려준다(없으면 진단이 멈추지 않게 — 빌더 확인).
- **안드로이드 전용 부품(HymnTree 는 7-2 의 일부만 · PraiseLink · PraiseAlarm · LocalNotifications · Contacts · StatusBar · Filesystem 등)은 넣지 않는다.** 웹 코드 중 `window.Capacitor` 를 보는 모든 곳(약 35곳 — `isNativePlatform()` 17곳만이 아니다: js/boot-guard.js 180 활동 기록, js/backup-core.js 257·296, js/hymn-folder.js 349·365 `convertFileSrc` 등)을 빌더가 모두 살펴, 부품이 없으면 브라우저 길로 돌거나 단추를 감추게 고친다. 안드로이드에서는 그 부품이 늘 있으므로 동작이 바뀌지 않는다.
  - 예: 찬미가 음원 폴더(HymnFolder)는 안드로이드에서 HymnTree 를 쓰고, 브라우저에서는 폴더 열기(showDirectoryPicker)를 쓴다 — 맥 판은 브라우저 길로.
  - 판 표시 「맥」은 `window.DESKTOP_EDITION = true`(preload)로 웹이 안다.

### ⑤ tojesus 폴더 찾기·기억

- 처음: 홈 폴더·다운로드·문서·구글 드라이브 폴더(`~/Library/CloudStorage/GoogleDrive-*/내 드라이브`) 맨 위에서 `tojesus` 를 찾아(findDefault) 있으면 연결을 묻고, 없으면 고르기 창을 띄운다. 고른 경로는 앱 설정 파일(Electron `userData` 아래 JSON)에 기억한다.
- 경로는 Node 의 `path` 로만 다룬다(윈도우 판에서 그대로 쓰이게). 화면에 넘기는 상대 경로는 늘 `/` 구분.
- 폴더가 구글 드라이브에 있으면 파일을 처음 열 때 내려받느라 느릴 수 있다 — 막지 않고 그대로 둔다(첫 재생이 늦을 수 있음을 사용 안내에 적는다).

### ⑥ 판 표시

- 첫화면 아래 판 표시: `v5.36.5 · 맥`(DESKTOP_EDITION 일 때). 숫자는 version.js 의 name.
- CHANGELOG 에 맥 판 첫 줄을 적는다(정식 판 번호를 올릴지는 6항).

## 5. 판 번호를 어떻게 올리나 (대표 규칙에 맞춘 제 판단)

- 맥 판을 처음 내는 것은 새 기능이므로 **부 자리**를 올린다: 정식 5.37.0. 웹 코드(부품 없을 때 브라우저 길로 돌기 등)를 고치므로 light·mini 도 동작이 바뀌는지 빌더가 보고, 바뀌면 함께 올린다(3.37.0 · 4.37.0), 안 바뀌면 그대로 둔다.

## 6. 빌더에게 맡기는 것

- Electron·electron-builder 판(2주 넘은 안정판), 임시 서명 방법, dmg 배경·아이콘(지금 앱 아이콘 icon-512.png 를 씀).
- 창 크기·메뉴(기본 편집 메뉴로 복사·붙여넣기가 되게), 개발자 도구를 여는 길(진단용, 메뉴에서 감춰 두되 단축키로).
- `isNativePlatform()` 17곳 각각을 어떻게 고칠지(부품 있는지 보기 · 브라우저 길 · 감추기).
- 빌드 스크립트를 bash 로 둘지 node 로 둘지(윈도우 판을 생각하면 node 가 낫다).
- 시험: Range 재생(되감기·건너뛰기·끝까지 듣고 다음 장) · 화면 옮겨도 소리 이어짐 · 재등록으로 화잇 저서 한 권 들이기 · 앱 다시 열면 연결·들은 자리 기억 · `..` 경로 거절 · 안드로이드 세 판 빌드와 test:mini·test:listen 이 그대로 통과.

## 7. 대표 결정 (2026-11-30, 「추천대로」)

1. **기록 자료 — 처음 한 번만 백업 파일로 옮겨 온다.** 맥 앱은 빈 상태로 시작하고, 폰의 「백업 만들기」 파일을 맥 앱의 「복원」으로 들인다. 그 뒤로는 맥과 폰이 따로 기록한다(동기화 없음). 빌더는 backup-core·backup-ui 의 복원이 맥 판(`window.Capacitor` 가 있는 상태)에서 되는지 확인하고, 안 되면 브라우저 길로 돌게 고친다.
2. **매일찬양 「tojesus/praise 에서 담기」와 재등록의 찬미가 음원 연결(tojesus/sdahymnal)을 되게 한다.** 둘 다 HymnTree 에 기대므로(js/praise-app.js 1654~1662 · js/tojesus-folder.js 176~191) 맥 preload 에 **HymnTree 의 일부 — `adopt` · `list` · `saved` · `forget`** 을 만든다(그 자리에서 읽기만. 곡 소리는 `/_tojesus_/praise/…` · 찬미가 음원은 HymnFolder 가 받는 주소로). 「하지 않을 것」에서 HymnTree 를 뺀다.
3. **tojesus 폴더 쓰기 — 구역 폴더 만들기 · 표지 파일(tojesus.json) · `attach` 구역 쓰기만 허락한다**(`ensureDirs` · `praiseWriteBegin/Chunk/End/Abort` 를 attach 행선지에 한해). 곡을 tojesus/praise 로 옮기거나 지우는 일(praiseCopy · attachMigrate · praiseDropPart · deleteDoc)은 「맥에서는 안 됩니다」로 거절하고, 재등록은 그 거절을 받아도 멈추지 않고 넘어가게 한다. 쓰는 경로는 늘 tojesus 안(safeRel).

## 8. 끝난 모습

- `산출물DMG/` 에 arm64·x64 dmg 두 개. 대표 맥에서 arm64 판을 열어 tojesus 폴더를 연결하고 말씀듣기로 성경 한 장을 끝까지 듣고 다음 장으로 넘어가며, 그 사이 성경읽기로 옮겨도 소리가 이어진다.
- 저장소에 `desktop/` · 빌드 스크립트 · 이 설계서 · 작업기록.
