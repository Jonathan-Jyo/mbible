"use strict";
// ─────────────────────────────────────────────────────────────────────
// BibleNames — 외국어 성경 책 이름 표와 장절 찾기(v5.47.0, 대표 요청 12-06)
//   예언의신·참고도서 본문의 「John 3:16」「ヨハネ3:16」「约翰福音3:16」「Yoh. 3:16」을 찾아 그 언어 역본으로 잇는다.
//   한국어는 reader.html 의 BOOKS·KO_ABBR 를 그대로 쓴다(여기 넣지 않는다).
//
//   BibleNames.find(text, { bookLang }) → [{ start, end, b(1~66), c, v, lang }]
//     · 책 이름이 붙은 것만 — 「3:16」만 있는 것은 걸지 않는다
//     · 영어·인도네시아어에 똑같은 이름(Daniel·Amos·Titus…)은 그 책의 언어(bookLang)를 먼저 따른다
//     · 중국어 한 글자 약자(约·太·诗…)는 앞에 한자·가나가 붙어 있으면 걸지 않는다 — 「大约3:30」 같은 시각을 잇지 않게
//     · 전각 숫자·쌍점(３：１６)도 같은 것으로 본다(호출하는 쪽이 길이가 같게 바꿔 넘긴다)
//   표의 「1 」은 「1」「I 」로도 적힌 것을 함께 받는다(1 Cor · 1Cor · I Cor)
// ─────────────────────────────────────────────────────────────────────
(function () {
  // 책 66권 — 각 칸은 그 책의 이름·약자(마침표 없이). 순서는 창세기(1)~요한계시록(66)
  const EN = [
    ["Genesis","Gen","Gn"],["Exodus","Exod","Exo","Ex"],["Leviticus","Lev","Lv"],["Numbers","Num","Nm"],["Deuteronomy","Deut","Deu","Dt"],
    ["Joshua","Josh","Jos"],["Judges","Judg","Jdg"],["Ruth"],["1 Samuel","1 Sam","1 Sa"],["2 Samuel","2 Sam","2 Sa"],
    ["1 Kings","1 Kgs","1 Ki"],["2 Kings","2 Kgs","2 Ki"],["1 Chronicles","1 Chron","1 Chr"],["2 Chronicles","2 Chron","2 Chr"],["Ezra","Ezr"],
    ["Nehemiah","Neh"],["Esther","Esth","Est"],["Job"],["Psalms","Psalm","Psa","Ps","Pss"],["Proverbs","Prov","Prv","Pr"],
    ["Ecclesiastes","Eccles","Eccl","Ecc"],["Song of Solomon","Song of Songs","Song"],["Isaiah","Isa"],["Jeremiah","Jer"],["Lamentations","Lam"],
    ["Ezekiel","Ezek","Eze"],["Daniel","Dan","Dn"],["Hosea","Hos"],["Joel"],["Amos"],
    ["Obadiah","Obad","Ob"],["Jonah","Jon"],["Micah","Mic"],["Nahum","Nah"],["Habakkuk","Hab"],
    ["Zephaniah","Zeph","Zep"],["Haggai","Hag"],["Zechariah","Zech","Zec"],["Malachi","Mal"],["Matthew","Matt","Mt"],
    ["Mark","Mk"],["Luke","Lk"],["John","Jn","Joh"],["Acts"],["Romans","Rom","Ro"],
    ["1 Corinthians","1 Cor","1 Co"],["2 Corinthians","2 Cor","2 Co"],["Galatians","Gal"],["Ephesians","Eph"],["Philippians","Phil","Php"],
    ["Colossians","Col"],["1 Thessalonians","1 Thess","1 Th"],["2 Thessalonians","2 Thess","2 Th"],["1 Timothy","1 Tim","1 Ti"],["2 Timothy","2 Tim","2 Ti"],
    ["Titus","Tit"],["Philemon","Philem","Phm"],["Hebrews","Heb"],["James","Jas"],["1 Peter","1 Pet","1 Pe"],
    ["2 Peter","2 Pet","2 Pe"],["1 John","1 Jn","1 Jo"],["2 John","2 Jn","2 Jo"],["3 John","3 Jn","3 Jo"],["Jude"],
    ["Revelation","Rev","Re"]
  ];
  // Terjemahan Baru(LAI) 이름·약자
  const IN = [
    ["Kejadian","Kej"],["Keluaran","Kel"],["Imamat","Im"],["Bilangan","Bil"],["Ulangan","Ul"],
    ["Yosua","Yos"],["Hakim-hakim","Hak"],["Rut"],["1 Samuel","1 Sam"],["2 Samuel","2 Sam"],
    ["1 Raja-raja","1 Raj"],["2 Raja-raja","2 Raj"],["1 Tawarikh","1 Taw"],["2 Tawarikh","2 Taw"],["Ezra","Ezr"],
    ["Nehemia","Neh"],["Ester","Est"],["Ayub","Ayb"],["Mazmur","Mzm"],["Amsal","Ams"],
    ["Pengkhotbah","Pkh"],["Kidung Agung","Kid"],["Yesaya","Yes"],["Yeremia","Yer"],["Ratapan","Rat"],
    ["Yehezkiel","Yeh"],["Daniel","Dan"],["Hosea","Hos"],["Yoel","Yl"],["Amos","Am"],
    ["Obaja","Ob"],["Yunus","Yun"],["Mikha","Mi"],["Nahum","Nah"],["Habakuk","Hab"],
    ["Zefanya","Zef"],["Hagai","Hag"],["Zakharia","Za"],["Maleakhi","Mal"],["Matius","Mat"],
    ["Markus","Mrk"],["Lukas","Luk"],["Yohanes","Yoh"],["Kisah Para Rasul","Kis"],["Roma","Rm"],
    ["1 Korintus","1 Kor"],["2 Korintus","2 Kor"],["Galatia","Gal"],["Efesus","Ef"],["Filipi","Flp"],
    ["Kolose","Kol"],["1 Tesalonika","1 Tes"],["2 Tesalonika","2 Tes"],["1 Timotius","1 Tim"],["2 Timotius","2 Tim"],
    ["Titus","Tit"],["Filemon","Flm"],["Ibrani","Ibr"],["Yakobus","Yak"],["1 Petrus","1 Ptr"],
    ["2 Petrus","2 Ptr"],["1 Yohanes","1 Yoh"],["2 Yohanes","2 Yoh"],["3 Yohanes","3 Yoh"],["Yudas","Yud"],
    ["Wahyu","Why"]
  ];
  // 口語訳(앱의 일본신개역과 같은 계열)·新共同訳 이름, 흔히 쓰는 짧은 이름
  const JA = [
    ["創世記"],["出エジプト記"],["レビ記"],["民数記"],["申命記"],
    ["ヨシュア記"],["士師記"],["ルツ記"],["サムエル記上","サムエル記第一"],["サムエル記下","サムエル記第二"],
    ["列王記上","列王紀上"],["列王記下","列王紀下"],["歴代誌上","歴代志上"],["歴代誌下","歴代志下"],["エズラ記"],
    ["ネヘミヤ記"],["エステル記"],["ヨブ記"],["詩篇","詩編"],["箴言"],
    ["伝道の書","コヘレトの言葉"],["雅歌"],["イザヤ書"],["エレミヤ書"],["哀歌"],
    ["エゼキエル書"],["ダニエル書"],["ホセア書"],["ヨエル書"],["アモス書"],
    ["オバデヤ書"],["ヨナ書"],["ミカ書"],["ナホム書"],["ハバクク書"],
    ["ゼパニヤ書","ゼファニヤ書"],["ハガイ書"],["ゼカリヤ書"],["マラキ書"],["マタイによる福音書","マタイ福音書","マタイ"],
    ["マルコによる福音書","マルコ福音書","マルコ"],["ルカによる福音書","ルカ福音書","ルカ"],["ヨハネによる福音書","ヨハネ福音書","ヨハネ"],["使徒行伝","使徒言行録","使徒"],["ローマ人への手紙","ローマの信徒への手紙","ローマ"],
    ["コリント人への第一の手紙","コリントの信徒への手紙一","第一コリント","Ⅰコリント"],["コリント人への第二の手紙","コリントの信徒への手紙二","第二コリント","Ⅱコリント"],["ガラテヤ人への手紙","ガラテヤの信徒への手紙","ガラテヤ"],["エペソ人への手紙","エフェソの信徒への手紙","エペソ","エフェソ"],["ピリピ人への手紙","フィリピの信徒への手紙","ピリピ","フィリピ"],
    ["コロサイ人への手紙","コロサイの信徒への手紙","コロサイ"],["テサロニケ人への第一の手紙","テサロニケの信徒への手紙一","第一テサロニケ"],["テサロニケ人への第二の手紙","テサロニケの信徒への手紙二","第二テサロニケ"],["テモテへの第一の手紙","テモテへの手紙一","第一テモテ"],["テモテへの第二の手紙","テモテへの手紙二","第二テモテ"],
    ["テトスへの手紙","テトス"],["ピレモンへの手紙","フィレモンへの手紙","ピレモン"],["ヘブル人への手紙","ヘブライ人への手紙","ヘブル","ヘブライ"],["ヤコブの手紙","ヤコブ"],["ペテロの第一の手紙","ペトロの手紙一","第一ペテロ"],
    ["ペテロの第二の手紙","ペトロの手紙二","第二ペテロ"],["ヨハネの第一の手紙","ヨハネの手紙一","第一ヨハネ"],["ヨハネの第二の手紙","ヨハネの手紙二","第二ヨハネ"],["ヨハネの第三の手紙","ヨハネの手紙三","第三ヨハネ"],["ユダの手紙","ユダ"],
    ["ヨハネの黙示録","黙示録"]
  ];
  // 和合本 — 간체·번체 이름과 흔히 쓰는 약자(약자의 뒤 칸이 번체)
  const ZH = [
    ["创世记","創世記","创","創"],["出埃及记","出埃及記","出"],["利未记","利未記","利"],["民数记","民數記","民"],["申命记","申命記","申"],
    ["约书亚记","約書亞記","书","書"],["士师记","士師記","士"],["路得记","路得記","得"],["撒母耳记上","撒母耳記上","撒上"],["撒母耳记下","撒母耳記下","撒下"],
    ["列王纪上","列王紀上","王上"],["列王纪下","列王紀下","王下"],["历代志上","歷代志上","代上"],["历代志下","歷代志下","代下"],["以斯拉记","以斯拉記","拉"],
    ["尼希米记","尼希米記","尼"],["以斯帖记","以斯帖記","斯"],["约伯记","約伯記","伯"],["诗篇","詩篇","诗","詩"],["箴言","箴"],
    ["传道书","傳道書","传","傳"],["雅歌","歌"],["以赛亚书","以賽亞書","赛","賽"],["耶利米书","耶利米書","耶"],["耶利米哀歌","哀"],
    ["以西结书","以西結書","结","結"],["但以理书","但以理書","但"],["何西阿书","何西阿書","何"],["约珥书","約珥書","珥"],["阿摩司书","阿摩司書","摩"],
    ["俄巴底亚书","俄巴底亞書","俄"],["约拿书","約拿書","拿"],["弥迦书","彌迦書","弥","彌"],["那鸿书","那鴻書","鸿","鴻"],["哈巴谷书","哈巴谷書","哈"],
    ["西番雅书","西番雅書","番"],["哈该书","哈該書","该","該"],["撒迦利亚书","撒迦利亞書","亚","亞"],["玛拉基书","瑪拉基書","玛","瑪"],["马太福音","馬太福音","太"],
    ["马可福音","馬可福音","可"],["路加福音","路"],["约翰福音","約翰福音","约","約"],["使徒行传","使徒行傳","徒"],["罗马书","羅馬書","罗","羅"],
    ["哥林多前书","哥林多前書","林前"],["哥林多后书","哥林多後書","林后","林後"],["加拉太书","加拉太書","加"],["以弗所书","以弗所書","弗"],["腓立比书","腓立比書","腓"],
    ["歌罗西书","歌羅西書","西"],["帖撒罗尼迦前书","帖撒羅尼迦前書","帖前"],["帖撒罗尼迦后书","帖撒羅尼迦後書","帖后","帖後"],["提摩太前书","提摩太前書","提前"],["提摩太后书","提摩太後書","提后","提後"],
    ["提多书","提多書","多"],["腓利门书","腓利門書","门","門"],["希伯来书","希伯來書","来","來"],["雅各书","雅各書","雅"],["彼得前书","彼得前書","彼前"],
    ["彼得后书","彼得後書","彼后","彼後"],["约翰一书","約翰一書","约一","約壹"],["约翰二书","約翰二書","约二","約貳"],["约翰三书","約翰三書","约三","約參"],["犹大书","猶大書","犹","猶"],
    ["启示录","啟示錄","启","啟"]
  ];

  // 번체에만 있는 글자(A5, v6.8.0) — 줄마다 「간체 이름 · 번체 이름 · 간체 약자 · 번체 약자」에서 번체 쪽에만 있는 글자를 모은다.
  //   책 이름에 이 글자가 있으면 번체로 쓴 장절(trad) — 보는 쪽이 번체 화합본(zh_trad)으로 보인다
  const TRAD = new Set();
  ZH.forEach(row => {
    const addDiff = (t, s) => { if (t && s && t !== s) for (const ch of t) if (!s.includes(ch)) TRAD.add(ch); };
    addDiff(row[1], row[0]);
    if (row.length >= 4) addDiff(row[3], row[2]);
  });
  const isTrad = (name) => { for (const ch of name) if (TRAD.has(ch)) return true; return false; };

  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // 「1 Cor」 → 1 Cor · 1Cor · I Cor (II·III 도)
  function variants(name) {
    const m = name.match(/^([123]) (.+)$/);
    if (!m) return [name];
    const roman = ["", "I", "II", "III"][+m[1]];
    return [name, m[1] + m[2], roman + " " + m[2]];
  }
  // 이름 → [{ lang, b }]  (같은 이름이 두 언어에 있으면 둘 다)
  const LOOKUP = new Map();
  const add = (lang, table) => table.forEach((names, i) => names.forEach(n => variants(n).forEach(v => {
    const k = v.toLowerCase();
    if (!LOOKUP.has(k)) LOOKUP.set(k, []);
    if (!LOOKUP.get(k).some(x => x.lang === lang)) LOOKUP.get(k).push({ lang, b: i + 1 });
  })));
  add("en", EN); add("in", IN); add("ja", JA); add("zh", ZH);

  const byLen = (a, b) => b.length - a.length;
  const latinNames = [...new Set([...EN, ...IN].flat().flatMap(variants))].sort(byLen).map(esc).join("|");
  const cjkLong = [...new Set([...JA.flat(), ...ZH.flat().filter(n => n.length > 1)])].sort(byLen).map(esc).join("|");
  const cjkOne = [...new Set(ZH.flat().filter(n => n.length === 1))].map(esc).join("");
  const RANGE = "(?:\\s?[-~–]\\s?\\d{1,3})?";
  // 라틴 — 「John 3:16」「1 Cor. 13:4」「Yoh 3:16」. 앞이 글자·숫자면 낱말의 일부라 걸지 않는다
  const LATIN_RE = new RegExp(`(?<![A-Za-z0-9])(${latinNames})\\.?\\s?(\\d{1,3})\\s?:\\s?(\\d{1,3})${RANGE}`, "g");
  // 한자·가나 — 「ヨハネ3:16」「ヨハネによる福音書3章16節」「约翰福音3:16」「詩篇23篇1節」
  const CJK_RE = new RegExp(`(${cjkLong})\\s?(\\d{1,3})\\s?(?::\\s?(\\d{1,3})|[章篇]\\s?(\\d{1,3})\\s?節?)${RANGE}`, "g");
  const CJK1_RE = cjkOne ? new RegExp(`(?<![\\u3040-\\u30ff\\u3400-\\u9fff])([${cjkOne}])\\s?(\\d{1,3})\\s?:\\s?(\\d{1,3})${RANGE}`, "g") : null;

  function find(text, opt) {
    const want = (opt && opt.bookLang) || "en";
    const out = [];
    const taken = (s, e) => out.some(x => s < x.end && e > x.start);
    for (const re of [CJK_RE, LATIN_RE, CJK1_RE]) {
      if (!re) continue;
      re.lastIndex = 0; let m;
      while ((m = re.exec(text))) {
        const cand = LOOKUP.get(m[1].toLowerCase()); if (!cand) continue;
        const pick = cand.find(x => x.lang === want) || cand[0];
        const c = +m[2], v = +(m[3] || m[4]);
        if (!c || !v) continue;
        const s = m.index, e = m.index + m[0].length;
        if (taken(s, e)) continue;
        const hit = { start: s, end: e, b: pick.b, c, v, lang: pick.lang };
        if (pick.lang === "zh" && isTrad(m[1])) hit.trad = true;
        out.push(hit);
      }
    }
    return out.sort((a, b) => a.start - b.start);
  }

  window.BibleNames = { find, EN, IN, JA, ZH };
})();
