#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
내장 성경 JSON 을 역본별 파일로 나눈다 (v6.11.0, 2차 A2 「필요한 만큼 읽기」)
──────────────────────────────────────────────────────────────────────────────
예전: data/bible-db/NN.json 한 파일에 9역본이 함께 들어 있었다.
      개역한글 한 장을 볼 때도 9역본(가장 큰 시편은 2.4MB)을 다 받아 풀었다.
이제: data/bible-db/<역본>/NN.json — {"book": n, "abbr": "GEN", "verses": {"1.1": "…"}}
      보는 역본 하나만 받는다.

· 들어갈 것: data/bible-db/NN.json (tools/convert-bethlehem-to-json.py 가 만드는 꼴)
· 나눈 뒤 옛 합본 파일은 지운다(--keep 이면 남긴다)
· 실행: python3 tools/split-bible-db.py [--keep]
"""

import glob
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "bible-db"


def main():
    keep = "--keep" in sys.argv
    files = sorted(glob.glob(str(SRC / "[0-9][0-9].json")))
    if not files:
        print("나눌 합본(NN.json)이 없습니다 — 이미 나뉘었습니다.")
        return
    count = {}
    for f in files:
        d = json.load(open(f, encoding="utf-8"))
        per = {}
        for key, cell in d.get("verses", {}).items():
            for ver, text in cell.items():
                if text:
                    per.setdefault(ver, {})[key] = text
        for ver, verses in per.items():
            out_dir = SRC / ver
            out_dir.mkdir(exist_ok=True)
            out = {"book": d.get("book"), "abbr": d.get("abbr"), "verses": verses}
            with open(out_dir / os.path.basename(f), "w", encoding="utf-8") as fp:
                json.dump(out, fp, ensure_ascii=False, separators=(",", ":"))
            count[ver] = count.get(ver, 0) + 1
        if not keep:
            os.remove(f)
    for ver in sorted(count):
        print(f"  {ver}: {count[ver]}권")


if __name__ == "__main__":
    main()
