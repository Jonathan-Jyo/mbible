# tojesus로 보내기 (v1.0.0)

고른 파일·폴더를 tojesus 의 **제자리에 복사**한다. 원본은 옮기거나 지우지 않는다(같은 디스크면 APFS 복제).
자리는 앱이 압축을 풀 때와 같은 규칙(`js/dataset-import.js` placeEntry)이다.

| 보낸 것 | 가는 자리 |
|---|---|
| `.zip` | `_inbox/` — 앱 재등록 때 풀지 묻는다 |
| 화잇저서 `.wdb` | `e_books/KR`(이름이 `ko_` 로 시작) · `e_books/EN` (v6.14.0 새 이름) |
| 참고도서 `.rdb`·`.epub`·`.pdf` | `e_books/` 바로 아래 — PDF·epub 은 「참고도서 고르기」와 같은 판정, 스캔본은 안 보냄 |
| 성경·주석·원어·사전·찬미가 가사·악보 | `bethlehem/` |
| 주소록 `.json` | `mr_hymnal/` |
| 구역 이름 폴더(`praise/…` 등) | 그 구역 그대로 |
| 어느 구역인지 모르는 음원 | 한 번 묻는다 — 찬양 · 설교·오디오북 · 성경 오디오 · 보내지 않음(곡이 든 폴더 이름이 앨범으로 남는다) |

- 보낼 tojesus: 외장 디스크·SD카드 맨 위와 내 폴더의 `tojesus` 를 찾아, 하나면 그것, 여럿이면 고르게 한다(다른 폴더 고르기도 됨)
- 같은 이름: 크기가 같으면 건너뛰고, 다르면 바꿀지 한 번 묻는다
- 끝나면 tojesus 를 열고 알림 — 그다음 앱에서 🔄 재등록

## 쓰는 법

- **파인더**: 파일·폴더를 고르고 오른쪽 클릭 › 빠른 동작 › **tojesus로 보내기**
- **터미널**: `node tools/send-tojesus/send-to-tojesus.mjs <파일·폴더 …> [--to <tojesus>] [--audio praise|a_sermon|a_bible|a_books|skip] [--replace|--keep] [--open]`

## 파일

- `send-to-tojesus.mjs` — 보내기(Node, 저장소 안에서만 돈다 — `../ref-picker/judge.mjs`·`js/dataset-import.js`·`js/tj-areas.js` 를 쓴다)
- `build_shortcut.py` — 빠른 동작 단축어를 다시 만들고 서명(`단축어/tojesus로 보내기.shortcut`). 서명 서버가 가끔 500 을 돌려주면 다시 돌린다
