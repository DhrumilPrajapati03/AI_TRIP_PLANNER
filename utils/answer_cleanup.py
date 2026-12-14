"""Remove tool and provider plumbing that models sometimes leak into a finished plan."""

import re

_PROVIDERS = r"(?:Geoapify|Tavily|OpenWeatherMap|ExchangeRate-API|tool outputs?|function calls?)"
_PROVIDER_ASIDE = re.compile(rf"\s*\((?=[^()\n]*\b{_PROVIDERS}\b)[^()\n]*\)", re.I)
_SOURCE_LINE = re.compile(rf"^\s*[*_>]*\s*(?:sources?|data|via)\b[^\n]*\b{_PROVIDERS}\b[^\n]*$", re.I | re.M)


def clean_answer(text: str, tool_names: list[str]) -> str:
    names = "|".join(re.escape(n) for n in sorted(tool_names, key=len, reverse=True) if n)
    lines = []
    for line in text.splitlines():
        # A line that names a tool ("Using `calculate_total_expense` ...") is narration, not plan.
        if names and re.search(rf"`?\b(?:{names})\b`?", line):
            continue
        lines.append(line)
    text = "\n".join(lines)
    text = _SOURCE_LINE.sub("", text)
    text = _PROVIDER_ASIDE.sub("", text)
    return re.sub(r"\n{3,}", "\n\n", text).strip()
