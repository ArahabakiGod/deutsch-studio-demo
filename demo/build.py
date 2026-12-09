"""Static portfolio demo of Deutsch Studio.

    python demo/build.py [--out demo/dist]

1. Renders the original mock content in demo/content/ (lessons with an answer key in ⟨expected|student⟩ markers,
   deck, sentence pool, personal dictionary, reviews) into a throw-away sandbox.
2. Imports the real studio/server.py against that sandbox (DEUTSCH_STUDIO_DATA / _REVIEWS, no HTTP server, no Claude,
   no Telegram) and records what its API would answer: files, exercises with fields, trainer session, statistics,
   dictionary, reviews.
3. Writes a static site: studio/{index.html, app.js, style.css, icon.png} + demo/web/* + demo/fixtures.js.
   In the page, demo/web/mock.js replaces fetch("/api/…") with an in-browser mock (localStorage) and canned
   "Claude" answers, and sets window.STUDIO_DEMO = true (the demo flag app.js checks).

Nothing here touches real study data: the sandbox is created in the temp folder and deleted afterwards.
"""
from __future__ import annotations

import argparse
import datetime as dt
import importlib.util
import json
import os
import random
import re
import shutil
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parent
CONTENT = HERE / "content"
WEB = HERE / "web"
STUDIO = REPO / "studio"
TODAY = dt.date(2026, 12, 9)

MARK = re.compile(r"⟨([^⟩|]*)(?:\|([^⟩|]*))?(?:\|([^⟩]*))?⟩")


def render_template(src: str) -> tuple[str, list[tuple[str, str, str]]]:
    """Strip ⟨expected|student|why⟩ markers (student and why are optional; no student = answered correctly).
    → (markdown, [(expected, student, why)] in order of appearance). Alternatives: «a;b»; «*» = free text."""
    marks: list[tuple[str, str, str]] = []
    out_lines = []
    for line in src.split("\n"):
        def cut(m: re.Match) -> str:
            exp = m.group(1)
            stu = m.group(1) if m.group(2) is None else m.group(2)
            marks.append((exp, stu.replace("\\n", "\n"), m.group(3) or ""))
            return ""
        out_lines.append(MARK.sub(cut, line))
    return "\n".join(out_lines), marks


# ── timestamps of the fictional learner (local time, naive ISO) ──
ANSWER_TIMES = {   # file → chapter prefix → first answer time
    "Tag01.md": {"🔹": "2026-12-06T10:05:00", "🔸": "2026-12-06T18:10:00", "🛠": "2026-12-07T07:50:00"},
    "Tag02.md": {"🔁": "2026-12-07T09:20:00", "🔹": "2026-12-07T10:30:00", "🔸": "2026-12-07T18:00:00",
                 "🛠": "2026-12-08T08:00:00"},
    "Tag02_Quiz.md": {"": "2026-12-08T08:40:00"},
    "Tag03.md": {"🔁": "2026-12-09T08:10:00", "🔹": "2026-12-09T08:40:00", "🔸": "2026-12-09T09:30:00"},
}
REVIEW_TIMES = {
    "Tag01": "2026-12-06T21:30:00", "Tag01_fix": "2026-12-07T09:10:00", "Tag02_fix_am": "2026-12-07T10:05:00",
    "Tag02_p1": "2026-12-07T13:40:00", "Tag02": "2026-12-07T20:15:00", "Tag02_Quiz": "2026-12-08T09:30:00",
    "Tag02_fix": "2026-12-08T10:00:00",
}
FILE_TIMES = {"Tag01.md": "2026-12-05T20:00:00", "Tag02.md": "2026-12-06T21:30:00",
              "Tag02_Quiz.md": "2026-12-07T20:15:00", "Tag03.md": "2026-12-07T20:15:00"}
DAY_STARTS = [{"at": f"2026-12-0{d}T07:30:00", "day": f"2026-12-0{d}"} for d in range(5, 10)]


def ts(s: str) -> float:
    return dt.datetime.fromisoformat(s).timestamp()


def load_server(root: Path):
    spec = importlib.util.spec_from_file_location("studio_server", root / "studio" / "server.py")
    mod = importlib.util.module_from_spec(spec)
    sys.modules["studio_server"] = mod
    spec.loader.exec_module(mod)
    return mod


def seed_answers(S, files: dict[str, tuple[str, list]]) -> dict:
    """Answers of the fictional learner + the answer key, aligned to the blanks the server finds."""
    keys = {}
    for fid, (text, marks) in files.items():
        blanks = S.find_blanks(text)
        if len(blanks) != len(marks):
            raise SystemExit(f"{fid}: {len(blanks)} fields but {len(marks)} markers — check the template")
        segs = S.exercise_segments(text, blanks)
        chap_of = {b["key"]: s["chapter"] for s in segs for b in s["blanks"]}
        times = ANSWER_TIMES.get(fid, {})
        step: dict[str, int] = {}
        answers = {}
        fkeys = {}
        for b, (exp, stu, why) in zip(blanks, marks):
            ch = chap_of.get(b["key"], "")
            pre = next((p for p in times if p and ch.startswith(p)), "")
            base = times.get(pre) or times.get("")
            if b["kind"] == "check":
                fkeys[b["key"]] = {"check": exp == "+"}
                val = True if stu == "+" else None
            else:
                fkeys[b["key"]] = {"ok": [x.strip() for x in exp.split(";") if x.strip()] if exp != "*" else [],
                                   "free": exp == "*", "why": why}
                val = stu if stu.strip() else None
            if val is not None and base:
                n = step.get(pre, 0)
                step[pre] = n + 1
                t = dt.datetime.fromisoformat(base) + dt.timedelta(seconds=55 * n + (n * 37) % 23)
                answers[b["key"]] = {"v": val, "t": t.isoformat(timespec="seconds")}
        keys[fid] = fkeys
        if answers:
            last = max(a["t"] for a in answers.values())
            S.write_json(S.answers_path(fid), {"source": fid, "answers": answers, "updated": last})
    return keys


def seed_vocab(S) -> None:
    """A few days of trainer history (state + log) for the fictional learner."""
    rnd = random.Random(42)
    cards = [c for c in S.load_cards() if not c.get("base_id")]
    by_lesson: dict[str, list] = {}
    for c in cards:
        by_lesson.setdefault(str(c.get("lesson")), []).append(c)
    hard = {"noun:schwester", "noun:büro", "noun:bruder", "verb:sprechen", "noun:ärztin", "noun:land", "verb:arbeiten"}
    state: dict[str, dict] = {}
    log: list[dict] = []
    satz = list(S.satz_items_by_card())

    def answer(cid: str, day: dt.date, at: dt.datetime, p_good: float) -> None:
        st = state.get(cid) or {"box": 0, "reps": 0, "lapses": 0, "first_seen": day.isoformat()}
        t = day.isoformat()
        r = rnd.random()
        grade = "good" if r < p_good else "hard" if r < p_good + 0.06 else "again"
        was_new = st["box"] == 0
        failed, slipped = st.get("last_fail") == t, st.get("last_slip") == t
        if grade == "good":
            st["box"] = 1 if (failed or was_new) else max(1, st["box"]) if slipped else min(st["box"] + 1, 6)
            if cid.startswith("satz:") and not (failed or slipped):
                st["box"] = 6
            st["due"] = (day + dt.timedelta(days=1 if (failed or slipped) else S.INTERVALS[st["box"]])).isoformat()
        elif grade == "hard":
            st["box"] = max(1, st["box"] if not was_new else 1)
            st["last_slip"] = t
            st["due"] = (day + dt.timedelta(days=1)).isoformat()
        else:
            st["box"] = 1
            st["lapses"] += 1
            st["last_fail"] = t
            st["due"] = t
        st["reps"] += 1
        st["last"] = at.isoformat(timespec="seconds")
        state[cid] = st
        log.append({"ts": st["last"], "id": cid, "grade": grade, "given": "", "mode": "", "box": st["box"]})
        if grade != "good":          # as in the app: wrong → again at the end of today's queue until right
            answer(cid, day, at + dt.timedelta(minutes=6), 0.9)

    plan = [  # (day, start time, new cards)
        (dt.date(2026, 12, 6), "08:05", by_lesson.get("1", [])),
        (dt.date(2026, 12, 7), "08:10", by_lesson.get("2", [])[:16]),
        (dt.date(2026, 12, 8), "07:55", by_lesson.get("2", [])[16:] + satz[:5]),
        (dt.date(2026, 12, 9), "07:45", []),
    ]
    for day, start, new in plan:
        at = dt.datetime.combine(day, dt.time.fromisoformat(start))
        due = [cid for cid, st in state.items() if st["box"] >= 1 and st.get("due", "9999") <= day.isoformat()]
        if day == TODAY:
            due = due[: len(due) // 3]       # this morning: only part of today's reviews is done
        for cid in due:
            at += dt.timedelta(seconds=rnd.randint(14, 40))
            answer(cid, day, at, 0.55 if cid in hard else 0.9)
        for c in new:
            cid = c if isinstance(c, str) else c["id"]
            at += dt.timedelta(seconds=rnd.randint(20, 55))
            answer(cid, day, at, 0.5 if cid in hard else 0.82)
    log.sort(key=lambda e: e["ts"])
    S.write_json(S.STATE_FILE, state)
    with S.LOG_FILE.open("w", encoding="utf-8") as f:
        for e in log:
            f.write(json.dumps(e, ensure_ascii=False) + "\n")
    # one disputed answer («Я был прав») with Claude's verdict
    pool = {"ts": "2026-12-08T08:21:40", "id": "phrase:es geht.", "ru": "так себе", "expected": "Es geht.",
            "given": "Es geht so.", "orig": "hard"}
    with S.POOL_FILE.open("w", encoding="utf-8") as f:
        f.write(json.dumps(pool, ensure_ascii=False) + "\n")
    S.write_json(S.VERDICTS_FILE, {f"{pool['ts']}|{pool['id']}": {
        "verdict": "ok", "comment": "«Es geht so» — тоже нормальный разговорный вариант. Засчитано."}})


def seed_asks(S) -> None:
    """Two earlier questions to Claude: a comment under a task and a question about a selected phrase."""
    text, segs = S.file_segments("Tag02.md")
    sg = next(s for s in segs if s["title"].startswith("Übung 3"))
    q_text, segs3 = S.file_segments("Tag03.md")
    items = [
        {"id": "a0001demo", "src": "task", "file": "Tag02.md", "key": S.seg_key(sg), "title": sg["title"],
         "q": "Почему «mein Bruder», но «meine Schwester»? В русском же тоже «мой брат / моя сестра».",
         "a": "Логика та же, что в русском, — притяжательное слово согласуется с родом существительного:\n\n"
              "| род | пример |\n|---|---|\n| der | **mein** Bruder, **mein** Vater |\n| die | **meine** Schwester, **meine** Mutter |\n"
              "| das | **mein** Kind |\n| Plural | **meine** Eltern |\n\nПодвох только в том, что род немецкого слова не всегда "
              "совпадает с русским (*das Kind* — «ребёнок» в русском мужского рода). Поэтому учи слово сразу с артиклем: "
              "видишь **die** — пишешь **meine**.",
         "status": "done", "at": "2026-12-07T10:52:10", "done_at": "2026-12-07T10:52:19"},
        {"id": "a0002demo", "src": "sel", "file": "Tag03.md", "sel": "Ich hätte gern",
         "context": "Ich hätte gern ein Kilo Tomaten und sechs Eier.", "where": "Tag03 · Lesen: Am Marktstand",
         "q": "Чем отличается от «Ich möchte»?", "head": "Ich hätte gern — вежливая просьба",
         "a": "**Ich hätte gern …** = «я бы хотел(а) …» — очень вежливая форма просьбы в магазине, кафе, на рынке.\n\n"
              "- *Ich möchte ein Brot.* — вежливо, нейтрально.\n- *Ich hätte gern ein Brot.* — чуть мягче, типично для продавца и покупателя.\n"
              "- *Ich will ein Brot.* — грубовато, так в магазине лучше не говорить.\n\nГрамматику *hätte* сейчас не разбирай — запомни как готовую фразу.",
         "status": "done", "at": "2026-12-09T09:12:00", "done_at": "2026-12-09T09:12:08"},
    ]
    S.asks_save(items)
    S.write_json(S.DRAFTS_FILE, {})


def record(S, keys: dict) -> dict:
    files = S.exercise_files()
    fx: dict = {"today": TODAY.isoformat(), "files": [S.file_summary(k, p) for k, p in files.items()], "file": {},
                "segs": {}, "keys": keys}
    for fid, path in files.items():
        text = path.read_text(encoding="utf-8")
        blanks = S.find_blanks(text)
        segs = S.exercise_segments(text, blanks)
        fx["file"][fid] = {"id": fid, "text": text, "blanks": blanks,
                           "segs": [{"idx": s["idx"], "start": s["start"], "end": s["end"], "title": s["title"],
                                     "raw": s["raw"], "level": s["level"], "key": S.seg_key(s)} for s in segs],
                           "answers": S.load_answers(fid)["answers"]}
        # what the mock needs to recount progress after the visitor types: weight, chapter, part of each task
        fx["segs"][fid] = [{"idx": s["idx"], "chapter": s["chapter"], "fix": s["fix"], "part": S.part_of(s["chapter"], fid),
                            "w": S.task_points(s["blanks"], s["level"], s.get("raw", ""), s["pts"])} for s in segs]
    deck = [{k: c.get(k) for k in ("id", "type", "de", "word", "article", "plural", "ru",
                                     "lesson", "er", "konj", "perfekt", "opposite", "example", "table")}
            for c in S.load_cards() if c.get("source") == "kb"]
    entries = [dict(e, plural_full=(S.plural_form(e["de"], e.get("plural", ""))[0] or "")
                    if e.get("type") == "noun" and e.get("plural") else "") for e in S.wb_load()]
    for e in entries:
        if e.get("type") == "verb" and e.get("de"):
            f = e.get("forms") or {}
            e["table"] = S.konj_table({"word": e["de"], "er": f.get("er", ""),
                                       "konj": {k: f[k] for k in S.KONJ_KEYS if f.get(k)}})
    fx["wb"] = {"entries": entries, "deck": deck}
    fx["reviews"] = S.review_list()
    fx["reviewText"] = {r["id"]: (S.REVIEWS / (r["id"] + ".md")).read_text(encoding="utf-8") for r in fx["reviews"]}
    fx["asks"] = S.asks_load()
    random.seed(7)
    fx["session"] = S.build_session()
    fx["stats"] = {"vocab": S.stats(), "overrides": S.overrides()[::-1][:60], "files": fx["files"]}
    fx["settings"] = S.settings()
    fx["satz"] = {"satz:" + it["id"]: {"ru": it["ru"], "de": it["de"], "focus": it.get("focus", "")}
                  for it in S.satz_load()["items"]}
    fx["parts"] = S.PARTS
    return fx


def build(out: Path) -> None:
    sandbox = Path(tempfile.mkdtemp(prefix="studio-demo-"))
    try:
        root, data, reviews = sandbox / "root", sandbox / "data", sandbox / "reviews"
        (root / "studio").mkdir(parents=True)
        shutil.copy2(STUDIO / "server.py", root / "studio" / "server.py")
        shutil.copytree(CONTENT / "kb", root / "kb")
        data.mkdir()
        for p in (CONTENT / "data").iterdir():
            shutil.copy2(p, data / p.name)
        shutil.copy2(CONTENT / "kb" / "saetze.json", data / "saetze.json")
        (data / "day_starts.json").write_text(json.dumps(DAY_STARTS), encoding="utf-8")
        (data / "settings.json").write_text(json.dumps({"new_per_day": 12, "facets": [], "satz_per_day": 4,
                                                        "verb_per_day": 2}), encoding="utf-8")
        shutil.copytree(CONTENT / "reviews", reviews)
        for rid, t in REVIEW_TIMES.items():
            os.utime(reviews / f"{rid}.md", (ts(t), ts(t)))
        rendered = {}
        for src in sorted(CONTENT.glob("*.src.md")):
            fid = src.name.replace(".src.md", ".md")
            text, marks = render_template(src.read_text(encoding="utf-8"))
            (root / fid).write_text(text, encoding="utf-8")
            if fid in FILE_TIMES:
                os.utime(root / fid, (ts(FILE_TIMES[fid]), ts(FILE_TIMES[fid])))
            rendered[fid] = (text, marks)

        os.environ.update(DEUTSCH_STUDIO_DATA=str(data), DEUTSCH_STUDIO_REVIEWS=str(reviews))
        os.environ.pop("DEUTSCH_STUDIO_REVIEW_DRY", None)
        S = load_server(root)
        S.today = lambda: TODAY                      # fixed «today» → reproducible fixtures
        S.claude_cli = lambda: None                  # never start Claude from the build
        S.satz_refill_async = S.verb_refill_async = lambda state: None
        S.EXTRA_EXERCISE_FILES = {}
        S.PDFS = {}
        S.MEDIA = {}

        keys = seed_answers(S, rendered)
        seed_vocab(S)
        seed_asks(S)
        fx = record(S, keys)
    finally:
        shutil.rmtree(sandbox, ignore_errors=True)

    if out.exists():
        shutil.rmtree(out)
    (out / "demo").mkdir(parents=True)
    for name in ("app.js", "style.css", "icon.png"):
        shutil.copy2(STUDIO / name, out / name)
    for p in WEB.iterdir():
        shutil.copy2(p, out / "demo" / p.name)
    (out / "demo" / "fixtures.js").write_text(
        "window.DEMO_FIX = " + json.dumps(fx, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
    html = (STUDIO / "index.html").read_text(encoding="utf-8")
    html = html.replace('<link rel="stylesheet" href="style.css">',
                        '<link rel="stylesheet" href="style.css">\n<link rel="stylesheet" href="demo/demo.css">')
    html = html.replace('<script src="app.js"></script>',
                        '<script src="demo/fixtures.js"></script>\n<script src="demo/mock.js"></script>\n'
                        '<script src="app.js"></script>')
    html = html.replace("<title>Deutsch Studio</title>", "<title>Deutsch Studio — demo</title>")
    if "demo/mock.js" not in html or "demo/demo.css" not in html:
        raise SystemExit("index.html: could not inject the demo scripts (paths changed?)")
    (out / "index.html").write_text(html, encoding="utf-8")
    n = sum(1 for _ in out.rglob("*") if _.is_file())
    print(f"demo build: {out} ({n} files, fixtures {len((out / 'demo' / 'fixtures.js').read_bytes()) // 1024} KB)")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(HERE / "dist"))
    build(Path(ap.parse_args().out).resolve())
