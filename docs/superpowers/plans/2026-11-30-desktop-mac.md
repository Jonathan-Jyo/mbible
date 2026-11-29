# 항상예수께로 맥(데스크톱) 판 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 정식(salt) 판 웹 화면을 Electron 맥 앱으로 묶어, 맥의 tojesus 폴더에서 말씀을 그 자리에서 흘려 듣고(화면을 옮겨도 이어서), arm64·x64 dmg 두 개로 낸다.

**Architecture:** `desktop/` 안의 Electron 앱이 `app://local/` 스킴으로 `www/` 와 `/_tojesus_/…`(Range)를 내준다. 순수 Node 모듈(`desktop/lib/*`)이 경로 규칙·Range·tojesus 손발·HymnTree 일부를 맡아 Electron 없이 시험되고, `main.js` 가 그것을 IPC 로, preload 두 개가 웹에 안드로이드와 같은 모양(`window.Capacitor.Plugins.*` · `window.NativeEngine`)으로 내민다. 보이지 않는 창이 `player.html` 을 띄워 소리를 낸다.

**Tech Stack:** Electron(2주 넘은 최신 안정판, 정확한 판 고정) · electron-builder(dmg, arm64/x64, ad-hoc 서명) · Node 내장 `node:test` · 기존 웹 코드(바닐라 JS).

**Spec:** `docs/superpowers/specs/2026-11-30-desktop-mac-design.md`

## Global Constraints

- 사용자에게 보이는 글·주석·커밋 메시지는 한국어(기존 코드 문체: 「…한다」체, 쉬운 말).
- 판 번호는 `js/version.js` 한 곳. 맥 판은 정식 `name` 을 쓰고 화면 표시는 `v<name> · 맥`. 이번 일로 정식 **5.37.0**(부 자리). light·mini 는 그 판의 동작이 바뀔 때만 3.37.0 · 4.37.0, `code` 는 빌드마다 +1. `CHANGELOG.md` 에 `## v5.37.0 …` 한 덩이.
- 안드로이드 세 판의 동작이 바뀌면 실패다 — 웹 코드를 고친 뒤 `bash scripts/build-apks.sh` 성공 · `npm run test:mini`(16) · `npm run test:listen`(3) 통과.
- 윈도우 판을 막지 않는다: 경로는 Node `path` 로만, 화면에 넘기는 상대 경로는 늘 `/` 구분, 맥 전용 API 금지(dmg 만들기만 맥 전용), 빌드 스크립트는 node.
- tojesus 쓰기는 구역 폴더 만들기 · 표지 `tojesus.json` · `attach` 구역 쓰기만. praiseCopy · attachMigrate · praiseDropPart · deleteDoc · zip* · HymnTree.pick 은 「맥에서는 안 됩니다」로 reject.
- 모든 tojesus 상대 경로는 `safeRel` 규칙(아래 Task 1)으로 거른다.
- 커밋하지 않는 것: `.claude/launch.json` · `Youtube-Download.jpg` · `desktop/node_modules` · `desktop/www` · `desktop/dist` · `산출물DMG/`(gitignore). 커밋 끝줄 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. 푸시는 마지막 빌드 때 한 번(`gh auth switch --user Jonathan-Jyo` → push → `Jotimjang`).
- 드라이브에 올리지 않는다(대표가 청할 때만).

## Review Focus

1. tojesus 폴더가 구글 드라이브(아직 안 내려받은 파일)에 있을 때 첫 재생 — 오래 걸려도 오류 없이 소리가 나야 한다(Range 읽기가 파일 전체를 기다리지 않게 스트림으로). → Task 2 시험 「큰 파일 중간 Range 는 앞부분을 읽지 않는다」.
2. 이름에 한글·공백·`#`·`%` 가 든 파일(「003_시대의 소망.mp3」) — 퍼센트 풀기를 한 번만 해서 찾아야 한다. → Task 2 시험.
3. tojesus 연결이 끊긴 상태(폴더를 옮기거나 지움)에서 말씀듣기를 열 때 — 멈추지 않고 「다시 연결」 안내가 나와야 한다(`status().ok=false`). → Task 3 시험.
4. 숨은 재생 창이 준비되기 전에 온 명령(앱 열자마자 ▶) — 모아 두었다 차례로 보내야 한다(PlayerHost 와 같게). → Task 5 시험.
5. 맥 판에 없는 안드로이드 부품을 부르는 단추(알람·연락처·음성 입력·압축 넣기) — 화면이 멈추지 않고 감춰지거나 「맥에서는 안 됩니다」. → Task 6 시험.

---

### Task 1: `desktop/` 뼈대와 경로·Range 규칙

**Files:**
- Create: `desktop/package.json` (name `hangsang-yesukkero-desktop`, main `main.js`, private, devDependencies electron · electron-builder 정확한 판, scripts `test: node --test test/`)
- Create: `desktop/lib/rules.js`
- Create: `desktop/test/rules.test.mjs`
- Modify: `.gitignore` (+ `desktop/node_modules/` `desktop/www/` `desktop/dist/` `산출물DMG/`)

**Interfaces:**
- Produces (`desktop/lib/rules.js`, CommonJS):
  - `safeRel(rel: string): boolean` — TojesusLink.safeRel 과 같다: 비었거나 `/` 로 시작하면 거짓, `/` 로 나눈 마디마다 비지 않음 · `.`·`..` 아님 · 200자 이하 · `\` 와 NUL 없음.
  - `parseRange(header: string|undefined, size: number): {start:number,end:number,partial:boolean} | {unsatisfiable:true}` — 없으면 `{0,size-1,false}`, `bytes=a-b` · `bytes=a-` · `bytes=-n`(끝 n 바이트), 범위 밖이면 unsatisfiable, end 는 size-1 로 자른다.
  - `mimeOf(name: string): string` — mp3 `audio/mpeg`, m4a·m4b·aac `audio/mp4`, ogg·opus `audio/ogg`, wav `audio/wav`, flac `audio/flac`, html `text/html; charset=utf-8`, js `text/javascript; charset=utf-8`, css · json · png · jpg · svg · wasm · webp · woff2 표준값, 나머지 `application/octet-stream`.
  - `AUDIO_EXT = /\.(mp3|m4a|m4b|aac|ogg|opus|wav|flac)$/i` (js/tj-audio.js 와 같다)

- [ ] **Step 1: 실패하는 시험 쓰기** — `rules.test.mjs`:
  - `safeRel("audiobible/개역한글/01_창세기/001.mp3") === true`, `safeRel("../x") === false`, `safeRel("/etc") === false`, `safeRel("a//b") === false`, `safeRel("a\\b") === false`, `safeRel("") === false`
  - `parseRange(undefined, 100)` → `{start:0,end:99,partial:false}`; `parseRange("bytes=10-19",100)` → `{10,19,true}`; `parseRange("bytes=90-",100)` → `{90,99,true}`; `parseRange("bytes=-10",100)` → `{90,99,true}`; `parseRange("bytes=100-",100)` → `{unsatisfiable:true}`; `parseRange("bytes=50-500",100).end === 99`
  - `mimeOf("003_시대의 소망.MP3") === "audio/mpeg"`
- [ ] **Step 2:** `cd desktop && npm install && npm test` → 실패(모듈 없음)
- [ ] **Step 3:** `rules.js` 구현
- [ ] **Step 4:** `npm test` → 통과
- [ ] **Step 5:** 커밋 `feat: 맥 판 뼈대 — 경로·Range 규칙`

### Task 2: `app://` 요청 처리기 (www · `/_tojesus_/`)

**Files:**
- Create: `desktop/lib/app-protocol.js`
- Create: `desktop/test/app-protocol.test.mjs`

**Interfaces:**
- Consumes: Task 1 `safeRel` · `parseRange` · `mimeOf`
- Produces: `handle(request: Request, ctx: { wwwDir: string, tojesusDir: () => string|null }): Promise<Response>` — 웹 표준 `Request`/`Response`(Node 18+ 전역). Electron `protocol.handle("app", req => handle(req, ctx))` 에 그대로 꽂는다.
  - 주소 `app://local/<path>`. path 의 각 마디를 `decodeURIComponent` 한 번만 푼다(풀다 실패하면 400).
  - `/_tojesus_/<rel>`: `tojesusDir()` 가 null 이면 404. `safeRel(rel)` 거짓이면 404. 파일이 없거나 폴더면 404. 있으면 `parseRange(req.headers.get("range"), size)` — 206(Content-Range `bytes s-e/size`) 또는 200, 늘 `Accept-Ranges: bytes` · `Content-Length` · `Content-Type: mimeOf`. unsatisfiable 은 416 + `Content-Range: bytes */size`. 본문은 `fs.createReadStream(path,{start,end})` 를 `Readable.toWeb` 로(앞부분을 읽지 않는다).
  - `/_praiselink_/…` 은 404(맥 판에 위치 등록 없음).
  - 그 밖: `wwwDir` 아래 파일(빈 경로·`/` 는 `index.html`). `..` 로 wwwDir 밖이면 404. 없는 파일 404. `Cache-Control: no-cache`.

- [ ] **Step 1: 실패하는 시험** — 임시 폴더에 www(`index.html`, `js/a.js`)와 tojesus(`audiobible/개역한글/001 시험#1.mp3` 1000바이트 0..255 반복)를 만들고:
  - `GET app://local/` → 200, text/html
  - `GET app://local/js/a.js` → 200, `text/javascript; charset=utf-8`
  - `GET app://local/_tojesus_/audiobible/%EA%B0%9C%EC%97%AD%ED%95%9C%EA%B8%80/001%20%EC%8B%9C%ED%97%98%231.mp3` with `Range: bytes=100-199` → 206, `Content-Range: bytes 100-199/1000`, 본문 100바이트이고 첫 바이트 = 100
  - Range 없음 → 200, Content-Length 1000
  - `Range: bytes=2000-` → 416
  - `/_tojesus_/..%2F..%2Fetc%2Fpasswd` → 404 · `/../package.json` → 404
  - `tojesusDir: () => null` 이면 `/_tojesus_/x.mp3` → 404
  - 「큰 파일 중간 Range 는 앞부분을 읽지 않는다」: 50MB 희소 파일(`fs.truncate`)에 `bytes=40000000-40000099` → 206, 100바이트, 처리 시간 200ms 미만
- [ ] **Step 2:** `npm test` → 실패
- [ ] **Step 3:** 구현
- [ ] **Step 4:** `npm test` → 통과
- [ ] **Step 5:** 커밋 `feat: 맥 판 app:// — www 와 tojesus 흘려 주기(Range)`

### Task 3: tojesus 손발 (`TojesusFolder` 맥 판)

**Files:**
- Create: `desktop/lib/tojesus.js`
- Create: `desktop/test/tojesus.test.mjs`

**Interfaces:**
- Consumes: Task 1 규칙
- Produces: `createTojesus({ store: { get(k), set(k,v) }, candidates: () => string[] })` → 객체, 메서드는 모두 Promise, 이름과 결과 모양은 안드로이드 TojesusFolderPlugin 머리 주석과 같다:
  - `status()` → 연결 있고 닿으면 `{ linked:true, ok:true, way:"auto", writable, sd:false, where:"맥", path:<폴더 이름>, tree:"file:"+abs, root:"", abs, allFiles:true, picked:false, auto:true }`; 기억은 있는데 폴더가 없으면 `{ linked:true, ok:false, way:"auto", abs }`; 기억 없으면 `{ linked:false, ok:false, allFiles:true, picked:false, auto:false }`
  - `allFilesStatus()` · `requestAllFiles()` → `{ granted:true }`
  - `findDefault({create})` → `candidates()` 순서로 `<후보>/tojesus` 가 폴더면 연결하고 `status()+{found:true}`; 없고 create 면 첫 후보에 만들고 연결; 없으면 `status()+{found:false, roots:candidates()}`
  - `link(absDir)` (main 의 고르기 창이 부른다): 고른 폴더 이름이 `tojesus` 면 그것, 아니면 그 안의 `tojesus`(없으면 만든다) — 기억하고 `status()+{ok:true}`
  - `forget()` → 기억 지움, `{ ok:true }`
  - `scan({sub?})` → `{ files:[{ path, size, mtime }], cut }` — tojesus(또는 그 구역) 아래 모든 파일, `path` 는 tojesus 기준 `/` 구분, 숨김(`.`로 시작)·`.praise-part` 제외, 깊이 8 · 4만 개에서 자르고 cut=true
  - `ensureDirs({ names: string[], marker: object })` → 빠진 구역 폴더 만들기, `tojesus.json` 에 marker 를 JSON 으로 쓰기, `{ ok:true, made: string[] }`
  - `openRead({rel})` → `{ handle, size }`; `readNext({handle,length})` → `{ data: base64, eof }`(length 최대 4MB); `closeRead({handle})`
  - `praiseWriteBegin({ area, rel })` → area 가 `"attach"` 가 아니면 reject「맥에서는 안 됩니다」; `<tojesus>/attach/<rel>.praise-part` 열기 `{ handle }`; `praiseWriteChunk({handle,data})`(base64); `praiseWriteEnd({handle})` → 이름 바꾸기 `{ ok:true, rel:"attach/<rel>" }`; `praiseWriteAbort({handle})` → 임시 파일 지움. Android 의 정확한 인자 이름은 `TojesusFolderPlugin.java` 946~1020 줄과 `js/local-folder.js` 68~79 줄을 읽어 그대로 맞춘다
  - 그 밖(`pick`(main 이 맡음) 제외 — `pickZip zipList zipExtract cancelExtract deleteDoc praiseCopy attachMigrate praiseDropPart`) → reject「맥에서는 안 됩니다」
- 기억 열쇠: `store.get("tojesus")` = 절대 경로 문자열.

- [ ] **Step 1: 실패하는 시험** (임시 폴더, 메모리 store):
  - 처음 `status()` → linked false
  - `candidates=[tmpA, tmpB]`, tmpB 에만 `tojesus/` → `findDefault({})` found true, `status().abs` 가 tmpB/tojesus
  - tojesus 폴더를 지우고 `status()` → `{linked:true, ok:false}` (Review Focus 3)
  - `scan({sub:"audiobible"})` 의 path 가 `audiobible/개역한글/001.mp3` 꼴(`/` 구분), 숨김 파일 빠짐
  - `openRead`+`readNext` 를 끝까지 이으면 원본과 같은 바이트
  - `ensureDirs({names:["egwbooks","attach"], marker:{v:1}})` 뒤 두 폴더와 `tojesus.json` 있음
  - `praiseWriteBegin({area:"praise",…})` reject · `area:"attach"` 로 쓰고 End 하면 `attach/<rel>` 있고 `.praise-part` 없음
  - `zipList()` reject 메시지에 「맥에서는」
  - `openRead({rel:"../x"})` reject
- [ ] **Step 2:** 실패 확인 · **Step 3:** 구현 · **Step 4:** 통과 확인
- [ ] **Step 5:** 커밋 `feat: 맥 판 tojesus 손발`

### Task 4: HymnTree 일부 (찬미가 음원 · 매일찬양 tojesus/praise)

**Files:**
- Create: `desktop/lib/hymn-tree.js`
- Create: `desktop/test/hymn-tree.test.mjs`

**Interfaces:**
- Consumes: Task 3 의 `createTojesus` 결과(`tojesusDir()` 를 알려면 `status()`), Task 1 규칙
- Produces: `createHymnTree({ store, tojesusDir: () => string|null })` → 메서드(인자에 `slot` 이 있으면 그 칸, 없으면 `"hymn"`):
  - `adopt({ slot, uri, root, sub })` → `safeRel(sub)` 아니면 reject「자리가 올바르지 않습니다」. `store` 에 `hymntree.<slot>` = sub. `{ ok:true, name: sub }`
  - `saved({slot})` → 기억 있고 `<tojesus>/<sub>` 가 폴더면 `{ ok:true, uri:"file:"+abs, name: sub 의 끝 마디, tojesus:true, local:true }`, 아니면 `{ ok:false }`
  - `forget({slot})` → `{ ok:true }`
  - `list({slot})` → `{ files: [<sub 기준 상대 경로, AUDIO_EXT 만>…](정렬 안 함), count, cut, slow:false, local:true, name }` — 깊이 6 · 4만 개
  - `uri({slot, rel})` → `{ uri: "/_tojesus_/" + (sub + "/" + rel) 를 마디마다 encodeURIComponent }` (hymn-folder.js 349 가 `/_tojesus_/` 로 시작하면 그대로 쓴다)
  - `pick` · `read` · `openRead` · `readNext` · `closeRead` → reject「맥에서는 안 됩니다」(hymn-folder.js 405~408 은 read 가 실패하면 null 로 넘어간다 — 확인)
- [ ] **Step 1: 실패하는 시험**: adopt(sub "sdahymnal") → saved ok·name "sdahymnal" · list 가 `001 만세 반석.mp3` 를 돌려주고 `.txt` 는 빼고 · `uri({rel:"001 만세 반석.mp3"})` → `/_tojesus_/sdahymnal/001%20%EB%A7%8C%EC%84%B8%20%EB%B0%98%EC%84%9D.mp3` · slot "music" 과 "hymn" 이 섞이지 않음 · adopt sub `../x` reject
- [ ] **Step 2~4:** 실패 → 구현 → 통과
- [ ] **Step 5:** 커밋 `feat: 맥 판 HymnTree 일부(tojesus 칸 읽기)`

### Task 5: Electron 본체 — 창 · preload 다리 · 숨은 재생 창

**Files:**
- Create: `desktop/main.js` · `desktop/preload-app.js` · `desktop/preload-engine.js` · `desktop/lib/engine-relay.js` · `desktop/test/engine-relay.test.mjs` · `desktop/test/smoke.mjs`

**Interfaces:**
- Consumes: Task 2 `handle` · Task 3 `createTojesus` · Task 4 `createHymnTree`
- Produces:
  - `main.js`: `protocol.registerSchemesAsPrivileged([{ scheme:"app", privileges:{ standard, secure, supportFetchAPI, stream, corsEnabled } }])`; `allowServiceWorkers` 는 주지 않는다 — 화면들의 `navigator.serviceWorker.register("sw.js").catch(()=>{})` 가 조용히 실패해 서비스 워커가 `/_tojesus_/` 를 건드릴 일이 없다(설계 ②); 기억 파일 `app.getPath("userData")/desktop-settings.json`(store); `candidates = [home, home/Downloads, home/Documents, home/Desktop, ...~/Library/CloudStorage/GoogleDrive-*/내 드라이브]`(`fs.readdirSync` 로 GoogleDrive-* 찾기, 없으면 건너뜀). 주 창 `app://local/index.html`(preload-app, contextIsolation true, 크기 1200×860, 최소 900×640). 숨은 창(show false, `backgroundThrottling:false`, preload-engine)은 `app://local/player.html`. 주 창을 닫으면 숨은 창도 닫고 `app.quit()`. 기본 메뉴(편집 메뉴 포함), 개발자 도구는 `Cmd+Alt+I`.
  - IPC 채널(이름 고정): `tj:<메서드>` · `ht:<메서드>` (invoke, 인자 하나·결과 그대로), `tj:pick`(main 이 `dialog.showOpenDialog({properties:["openDirectory","createDirectory"]})` → `link(abs)`, 취소면 `{ok:false}`), `bg:engine`(화면→엔진), `bg:state`(엔진→모든 주 창, 이벤트 `engine`), `bg:ready`, `app:exit`.
  - `lib/engine-relay.js`: `createRelay(send: (js: string) => void)` → `{ command(json: string), ready(), reset() }` — 준비 전 명령은 모아 두고 `ready()` 때 차례로 `send("window.__engineCmd&&window.__engineCmd(" + json + ")")`, 준비 뒤에는 곧바로 보낸다(PlayerHost.java 134~152 와 같다). `reset()` 은 숨은 창이 다시 실릴 때 준비 전으로.
  - `preload-app.js`: `contextBridge.exposeInMainWorld("Capacitor", { isNativePlatform:()=>true, getPlatform:()=>"electron", convertFileSrc:(u)=>u, Plugins:{ TojesusFolder, HymnTree, BgPlay, AppExit, RendererLog } })` 와 `exposeInMainWorld("DESKTOP_EDITION", true)`.
    - TojesusFolder·HymnTree: Task 3·4 메서드 이름마다 `(o)=>ipcRenderer.invoke("tj:"+이름, o||{})`. TojesusFolder.addListener("zipProgress") 는 `{remove(){}}` 를 주는 빈 것.
    - BgPlay: `engine(o)` → invoke `bg:engine` JSON 문자열; `addListener("engine", fn)` → `bg:state` 를 받아 fn(상태 객체), `Promise<{remove()}>` 반환; `start·paused·progress·idle·stop` → `Promise.resolve()`.
    - AppExit: `exit()` → invoke `app:exit`. RendererLog: diag.html 이 부르는 메서드 이름을 읽어(grep `RendererLog`) 빈 결과(`{ entries: [] }` 꼴 — 실제 키는 diag.html 이 읽는 것)로.
  - `preload-engine.js`: `exposeInMainWorld("NativeEngine", { ready, post(stateJson), bgStart(json), bgPaused(json), bgProgress(json), bgIdle(), bgStop() })` — ready → `bg:ready`, post → `bg:state`, bg* 는 `""` 반환(할 일 없음 — 알림 줄 없음).
- [ ] **Step 1: 실패하는 시험** `engine-relay.test.mjs`: ready 전 `command('{"cmd":"play"}')` 두 번 → send 0번; `ready()` → send 2번, 순서 그대로, 문자열이 `window.__engineCmd&&window.__engineCmd({"cmd":"play"})`; ready 뒤 command → 곧바로 1번; `reset()` 뒤 다시 모음 (Review Focus 4)
- [ ] **Step 2~4:** 실패 → `engine-relay.js` 구현 → 통과
- [ ] **Step 5:** `main.js` · preload 둘 구현. `desktop/www` 는 이 단계에서 `bash scripts/sync-www.sh && rm -rf desktop/www && cp -R www desktop/www` 로 채운다
- [ ] **Step 6: 연기 시험** `desktop/test/smoke.mjs` — `electron . --smoke` 로 켜면 main 이 주 창 로드 뒤 `executeJavaScript` 로 `[document.title, !!window.Capacitor, Capacitor.getPlatform(), typeof window.NativeEngine]` 을 확인하고, 숨은 창에서 `typeof window.NativeEngine === "object"` · `typeof window.__engineCmd === "function"` 을 확인해 stdout 에 JSON 한 줄 찍고 종료 코드 0(하나라도 틀리면 1). 실행: `cd desktop && npx electron . --smoke` → 기대: 종료 0, `"electron"` 포함
- [ ] **Step 7:** 커밋 `feat: 맥 판 Electron 본체 — 창·다리·숨은 재생 창`

### Task 6: 웹 코드 — 맥 판에서 없는 부품 피하기 · 판 표시

**Files:**
- Modify: `window.Capacitor`·`Capacitor.` 를 보는 곳 전부 — 2026-11-30 기준 파일과 개수: diag.html 2 · index.html 4 · js/alarm-sync.js 2 · js/backup-core.js 2 · js/bg-play.js 1 · js/boot-guard.js 3 · js/card-composer.js 1 · js/card-exchange.js 1 · js/dataset-import.js 1 · js/dictation.js 1 · js/hymn-folder.js 4 · js/listen-app.js 1 · js/local-folder.js 2 · js/play-engine.js 2 · js/praise-app.js 6 · js/praise-places.js 1 · js/praise-store.js 2 · js/pray-app.js 1 · js/reader-listen.js 1 · js/share-app.js 2 · js/tags.js 1 · js/tojesus-folder.js 2 · reader.html 1 (목록: `grep -n "window.Capacitor\|Capacitor\.isNativePlatform\|Capacitor\.Plugins\|Capacitor\.convertFileSrc" js/*.js *.html`)
- Modify: `js/version.js`(판 표시 `· 맥`)
- Create: `docs/맥판-부품-점검.md` — 위 목록 한 줄마다 「맥에서 무엇이 되나 · 고친 것」

**Interfaces:**
- Consumes: Task 5 의 Plugins 목록(TojesusFolder · HymnTree · BgPlay · AppExit · RendererLog), `window.DESKTOP_EDITION`
- Produces: 규칙 — 줄마다 셋 중 하나로 고친다(안드로이드에서는 그 부품이 늘 있으므로 동작이 같다):
  1. **부품이 있는지 본다**: `isNativePlatform()` 만 보고 `Capacitor.Plugins.X.y()` 를 부르는 곳은 `Plugins.X` 가 없으면 브라우저 길로 돌게(예: alarm-sync 는 알람 없음, StatusBar 는 건너뜀, Filesystem·Share·Contacts·LocalNotifications·SpeechRecognition 은 브라우저 길 또는 단추 감추기).
  2. **맥에서 감춘다**: 맥에 대신할 길이 없는 단추(찬양 알람 ⏰, 연락처, 음성 입력, 압축 넣기, 위치 등록, 🎵 음악 모으기의 폴더 고르기)는 `window.DESKTOP_EDITION` 이면 감춘다.
  3. **그대로 둔다**: 맥 판에 있는 부품만 쓰는 곳(tojesus 재등록·말씀듣기·HymnFolder adopt·BgPlay 엔진). boot-guard.js 180 의 활동 기록은 RendererLog 가 빈 것을 주므로 멈추지 않는지만 본다.
- 판 표시: `js/version.js` 의 `fill()` 에서 `window.DESKTOP_EDITION` 이면 `"v" + V.name + " · 맥"`.

- [ ] **Step 1:** 점검표 `docs/맥판-부품-점검.md` 를 먼저 쓴다(줄마다 규칙 1·2·3 중 무엇인지)
- [ ] **Step 2:** 고친다
- [ ] **Step 3: 맥 판 확인**(Task 5 앱, `desktop/www` 다시 채운 뒤 `npx electron .`): 첫화면 판 표시가 `v5.37.0 · 맥`(Task 8 에서 숫자를 올린 뒤에는) · 화면 9개(index·reader·key·pray·praise·share·journal·listen·diag)를 차례로 열어 개발자 도구 콘솔에 붉은 오류가 없음 · 매일찬양 ⏰ 단추가 보이지 않음 (Review Focus 5). 결과를 점검표 끝에 적는다
- [ ] **Step 4: 안드로이드 그대로**: `npm run test:mini` 16 통과 · `npm run test:listen` 3 통과 · 브라우저(bible-static-server, `window.Capacitor` 없음)에서 index·praise·reader 콘솔 오류 없음
- [ ] **Step 5:** 커밋 `fix: 맥 판에 없는 안드로이드 부품을 부르지 않기 · 판 표시 · 맥`

### Task 7: 말씀 듣기 · 재등록 · 백업 복원 — 맥 실물 확인

**Files:**
- Modify: 확인하다 막히는 곳만(어느 파일인지는 결과에 따라 — 고치면 점검표에 한 줄)

**Interfaces:**
- Consumes: Task 2~6 전부

- [ ] **Step 1: 말씀 듣기** — 대표 맥의 tojesus(예상: `~/Downloads/tojesus`, 없으면 고르기 창으로 시험용 tojesus 를 만든다: `audiobible/개역한글/01_창세기/001.mp3`·`002.mp3`)로: 말씀듣기 → 연결 → 1장 재생 → 진행 막대를 중간으로(소리 이어짐 = Range) → 끝 근처로 옮겨 끝까지 → 2장으로 넘어감 → 재생 중 성경읽기로 옮겨도 소리가 끊기지 않음 → 앱을 끄고 다시 열면 연결·들은 자리·「✓ n번 들음」 남아 있음
- [ ] **Step 2: 재등록** — 첫화면 ⚙ 파일관리 › 🔄 재등록: 구역 폴더 만들기 · 화잇 저서 .wdb 한 권(tojesus/egwbooks 에 있으면) 들이기 · 찬미가 음원(tojesus/sdahymnal 에 있으면) 연결 · 매일찬양에서 tojesus/praise 곡 담기와 재생
- [ ] **Step 3: 백업 복원** — 폰 백업 파일(대표가 주거나, 에뮬레이터·브라우저에서 만든 시험 백업)을 맥 판 「복원」으로 들여 기록이 보이는지. 안 되면 backup-core/backup-ui 의 맥 판 길을 고친다
- [ ] **Step 4:** 막혀서 고친 것이 있으면 Task 6 의 시험(Step 3·4)을 다시 돌리고 커밋 `fix: 맥 판 …`

### Task 8: 판 번호 · dmg 빌드

**Files:**
- Create: `scripts/build-desktop.mjs`
- Modify: `desktop/package.json`(electron-builder `build` 설정: appId `com.jonathan.biblemem.desktop`, productName `항상예수께로`, icon `../icon-512.png` 에서 만든 icns(빌더가 만든다), mac target dmg, `identity: null` 대신 ad-hoc — electron-builder 판 문서대로 arm64 실행되게), `js/version.js`(name 5.37.0 · code +1 · date · light/mini 는 Task 6 이 그 판 동작을 바꿨으면 3.37.0/4.37.0), `CHANGELOG.md`

**Interfaces:**
- Produces: `node scripts/build-desktop.mjs [arm64|x64]`(없으면 둘 다) — ① `bash scripts/sync-www.sh` ② `desktop/www` 를 새로 채움 ③ `js/version.js` 에서 name 을 읽어 electron-builder 에 `-c.extraMetadata.version=<name>` ④ `npx electron-builder --mac dmg --<arch>` ⑤ 결과를 `산출물DMG/항상예수께로-맥-<name>-<arch>.dmg` 로 옮기고 크기를 찍는다

- [ ] **Step 1:** 판 올리기 + CHANGELOG(`## v5.37.0 … — 2026-11-30` · 맥 판 첫 판, 되는 것/안 되는 것 한 줄씩)
- [ ] **Step 2:** 스크립트 작성 후 `node scripts/build-desktop.mjs` → 기대: dmg 두 개, 각 400MB 이하
- [ ] **Step 3:** arm64 dmg 를 열어 앱을 `/Applications` 에 옮기고 실행(처음은 「확인 없이 열기」) → 첫화면 `v5.37.0 · 맥`, Task 7 Step 1 을 한 번 더(설치본에서)
- [ ] **Step 4:** 안드로이드 세 판도 같은 판으로: `bash scripts/build-apks.sh` 성공
- [ ] **Step 5:** 커밋 `feat: 맥 판 dmg 빌드 — 5.37.0` 후 푸시

### Task 9: 기록

**Files:**
- Modify: `docs/작업기록-2026-10-05~06.md`(맥 판 절: 무엇이 되고 안 되나, 시험 결과, 인텔 실물 시험 못 함) · `docs/윈도우로-옮기기.md`(윈도우 판 때 할 일: `--win nsis`, 후보 폴더, 경로)
- [ ] **Step 1:** 적고 커밋 `docs: 맥 판 기록`
