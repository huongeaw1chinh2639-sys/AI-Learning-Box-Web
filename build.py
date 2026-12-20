"""Build a single-file site. Run python build.py after editing template.html or assets."""
from base64 import b64encode
from hashlib import sha256
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent


def read(name):
    return (ROOT / name).read_text(encoding="utf-8").strip()


def digest(text):
    return "sha256-" + b64encode(sha256(text.encode("utf-8")).digest()).decode()


def build():
    page = read("template.html")
    css = "\n".join(read(name) for name in ["tokens.css", "app.css", "web.css"])
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    css = "\n".join(line.strip() for line in css.splitlines() if line.strip())
    study = read("study.js").replace("export function ", "function ")
    js = study + "\n" + read("web.js").removeprefix('import {study, retrieve} from "./study.js";')
    js = js.replace("// INCLUDE_SPEECH", read("speech.js"))
    js += """
if ("serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}"""
    page = re.sub(r'    <link rel="stylesheet".*?\n', "", page)
    policy = (f"default-src 'none'; script-src '{digest(js)}'; style-src '{digest(css)}'; "
              "img-src data:; worker-src 'self'; base-uri 'none'; form-action 'none'")
    page = re.sub(r'content="default-src [^"]+"', f'content="{policy}"', page)
    page = page.replace("</head>", "<style>" + css + "</style>\n  </head>")
    icon = "data:image/svg+xml;base64," + b64encode(read("box.svg").encode()).decode()
    page = page.replace("./box.svg", icon)
    page = page.replace('<script type="module" src="./web.js"></script>', '<script type="module">' + js + '</script>')
    assert "./web.js" not in page and "./study.js" not in page
    (ROOT / "index.html").write_text(page + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    build()
