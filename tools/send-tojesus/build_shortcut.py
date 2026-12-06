"""파인더 빠른 동작 「tojesus로 보내기」 단축어를 만든다 — /usr/bin/python3 tools/send-tojesus/build_shortcut.py
   고른 파일·폴더를 send-to-tojesus.mjs 에 넘기고(tojesus·음원 구역은 대화창으로 묻는다), 끝나면 tojesus 를 열고 한 줄 결과를 알림으로 보인다.
   만든 뒤 `shortcuts sign` 으로 서명해 열면 단축어 앱이 「단축어 추가」를 묻는다(한글 ZIP 과 같은 방식)."""
import os, plistlib, shutil, subprocess, uuid

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, "send-to-tojesus.mjs")
NODE = shutil.which("node") or "/opt/homebrew/bin/node"
OUT = os.path.join(HERE, "단축어")
NAME = "tojesus로 보내기"

sh_id = str(uuid.uuid4()).upper()
plist = {
    "WFWorkflowClientVersion": "2607.0.0", "WFWorkflowMinimumClientVersion": 900, "WFWorkflowMinimumClientVersionString": "900",
    "WFWorkflowIcon": {"WFWorkflowIconStartColor": 463140863, "WFWorkflowIconGlyphNumber": 61440},
    "WFWorkflowImportQuestions": [], "WFWorkflowTypes": ["QuickActions"], "WFQuickActionSurfaces": ["Finder"],
    "WFWorkflowInputContentItemClasses": ["WFGenericFileContentItem", "WFFolderContentItem"],
    "WFWorkflowHasShortcutInputVariables": True, "WFWorkflowHasOutputFallback": False,
    "WFWorkflowNoInputBehavior": {"Name": "WFWorkflowNoInputBehaviorShowError", "Parameters": {}},
    "WFWorkflowOutputContentItemClasses": [],
    "WFWorkflowActions": [
        {"WFWorkflowActionIdentifier": "is.workflow.actions.runshellscript",
         "WFWorkflowActionParameters": {"UUID": sh_id, "Shell": "/bin/zsh", "InputMode": "as arguments",
             "Input": {"Value": {"Type": "ExtensionInput"}, "WFSerializationType": "WFTextTokenAttachment"},
             "Script": f'"{NODE}" "{SCRIPT}" "$@" --open 2>/dev/null | tail -1'}},
        {"WFWorkflowActionIdentifier": "is.workflow.actions.notification",
         "WFWorkflowActionParameters": {"WFNotificationActionTitle": NAME,
             "WFNotificationActionBody": {"Value": {"string": "￼", "attachmentsByRange": {"{0, 1}": {"OutputUUID": sh_id, "Type": "ActionOutput", "OutputName": "셸 스크립트 결과"}}},
                                          "WFSerializationType": "WFTextTokenString"}}},
    ],
}
os.makedirs(OUT, exist_ok=True)
raw = os.path.join(OUT, NAME + ".unsigned.shortcut")
with open(raw, "wb") as f:
    plistlib.dump(plist, f, fmt=plistlib.FMT_BINARY)
signed = os.path.join(OUT, NAME + ".shortcut")
r = subprocess.run(["shortcuts", "sign", "--mode", "anyone", "--input", raw, "--output", signed], capture_output=True, text=True)
os.remove(raw)
print(NAME, "서명", "됨" if r.returncode == 0 and os.path.exists(signed) else "실패: " + r.stderr.strip(), "· node =", NODE)
