"""Общий локальный журнал чатов Plan на Mac. Использование см. в AGENTS.md."""
import argparse
from datetime import datetime
import fcntl
import html
import json
import os
from pathlib import Path
import unicodedata

ROOT = Path(__file__).resolve().parents[1]
LOCAL = ROOT / ".plan-local"
HEADER = ("# Plan · Общий журнал\n\n"
          "| Когда | Чат | Состояние | Задача, решение или результат | Файлы |\n"
          "| --- | --- | --- | --- | --- |\n")
STATES = {"start": "В работе", "note": "Решение", "pause": "Отложено", "done": "Готово"}


def chat_name():
    key = os.environ.get("CODEX_THREAD_ID", "")[-8:]
    if not key:
        raise SystemExit("Нет CODEX_THREAD_ID. Запусти команду из чата Codex.")
    aliases = LOCAL / "chats.json"
    names = json.loads(aliases.read_text(encoding="utf-8")) if aliases.exists() else {}
    return names.get(key, "Чат " + key)


def path_name(value):
    if value in ("@all", "@e2e"):
        return value
    try:
        path = (ROOT / value).resolve().relative_to(ROOT)
    except ValueError:
        raise SystemExit("Нужен путь внутри проекта")
    if path == Path(".") or (ROOT / path).is_dir() or "\n" in value or "\r" in value:
        raise SystemExit("Укажи файлы по именам")
    return str(path)


def cell(text):
    return html.escape(text, quote=False).replace("|", "&#124;")


def update(log, args):
    # Чтение заявок, проверка пересечений и запись проходят под одной блокировкой.
    log.seek(0)
    data = log.read()
    if data and not data.startswith(HEADER):
        raise SystemExit("Проверь формат журнала")
    rows = data[len(HEADER):].splitlines()
    active = {}
    for row in rows:
        when, owner, state, message, files = row[2:-2].split(" | ")
        if state == STATES["start"]:
            active[owner] = (message, [html.unescape(p) for p in files.split("<br>")])
        elif state in (STATES["pause"], STATES["done"]):
            active.pop(owner, None)
    if args.action == "status":
        print("В работе" if active else "В журнале нет открытых задач")
        for owner, (message, files) in active.items():
            print(owner, "—", html.unescape(message), "—", ", ".join(files))
        print(*rows[-8:], sep="\n")
        return

    owner = cell(chat_name())
    files = active.get(owner, (None, []))[1]
    if args.action == "start":
        files = list(dict.fromkeys(files + [path_name(p) for p in args.files]))
        for other, (message, held) in active.items():
            if other == owner:
                continue
            occupied = {unicodedata.normalize("NFC", p.casefold()) for p in held}
            for path in files:
                if "@all" in held or path == "@all" or unicodedata.normalize("NFC", path.casefold()) in occupied:
                    raise SystemExit(f"Пересечение по {path}. {other} — {html.unescape(message)}")
    elif args.action != "note" and not files:
        raise SystemExit("У этого чата нет открытой задачи")

    when = datetime.now().strftime("%Y-%m-%d %H:%M")
    message = cell(" ".join(args.text.split()))
    paths = "<br>".join(map(cell, files))
    row = f"| {when} | {owner} | {STATES[args.action]} | {message} | {paths} |\n"
    log.write(("" if data else HEADER) + row)
    log.flush()
    print(row, end="")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["status", *STATES], nargs="?", default="status")
    parser.add_argument("text", nargs="?")
    parser.add_argument("files", nargs="*")
    args = parser.parse_args()
    if args.action != "status" and not (args.text or "").strip():
        parser.error("Добавь короткое описание")
    if (args.action == "start") != bool(args.files):
        parser.error("Список файлов нужен только для start")
    LOCAL.mkdir(exist_ok=True)
    with (LOCAL / "WORKLOG.md").open("a+", encoding="utf-8") as log:
        fcntl.flock(log, fcntl.LOCK_EX)
        update(log, args)


if __name__ == "__main__":
    main()
