import re


def update(path, values):
    text = path.read_text(encoding="utf-8-sig") if path.exists() else ""
    for name, value in values.items():
        line = f'{name}="{value}"'
        pattern = rf"(?m)^{re.escape(name)}\s*=.*$"
        text = re.sub(pattern, lambda _: line, text) if re.search(pattern, text) else text.rstrip() + "\n" + line + "\n"
    path.write_text(text, encoding="utf-8")
