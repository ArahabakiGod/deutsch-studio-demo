# Deutsch Studio — portfolio demo

I developed **Deutsch Studio** and used an AI assistant to prepare this demo with fictional lessons and a simulated API.

Deutsch Studio is a personal German-learning studio (A1, preparation for the ÖSD Zertifikat A1): a local web app
where daily lessons are Markdown files with fields to fill in, a spaced-repetition word trainer, a personal
dictionary and statistics. Claude Code (CLI) works as the tutor in the background: it checks each part of the day,
writes a review with a "your answer / correct / why" table, answers comments under tasks, checks free-form
sentence translations and new dictionary words, and writes the next day's lesson.

This repository is the **portfolio demo** version: the app source plus a static build that runs without a server.

**Live demo:** https://arahabakigod.github.io/demos/deutsch-studio/ (fictional data; the UI is in Russian, the
learning content in German).

## How the AI check works

1. A lesson (`TagNN.md`) is a normal Markdown file. The server finds the fields in it (`______` gaps, lines ending in
   `→`, a lone `→` for a text area, `[ ]` checkboxes), gives each a stable key and stores answers separately, so the
   tutor can rewrite the text without losing them.
2. A day is split into parts (warm-up, block 1, block 2, workbook, error work). When a part is finished, the learner
   presses "check", and the server starts Claude Code CLI headless in the background with a copy of the lesson where
   every answer is inlined as `⟦…⟧`, plus the learner's comments under tasks.
3. Claude writes the review to `reviews/<TagNN_part>.md`: a score, a table "your answer / correct / why", and
   "questions for you". The front end long-polls the job, plays a sound and shows the review; the learner can answer the
   questions in place, which starts another background job.
4. After the last part, the same run updates the learner's error log and plan and writes the next day's lesson and an
   evening "error work" chapter. Smaller calls run Claude without tools and parse a strict reply: comments under tasks,
   questions about a selection, sentence translations in the trainer (`good` / `hard` / `again` + corrected sentence),
   and JSON patches for dictionary entries, which the server validates before applying.

## Layout

| path | what |
|---|---|
| `studio/server.py` | the app's server: pure-Python stdlib HTTP server, lesson parser (fields, tasks, parts of the day), SRS trainer, background Claude jobs |
| `studio/index.html`, `app.js`, `style.css` | the front end (vanilla JS, no dependencies) |
| `studio/books.json` (optional, not in the repo) | local textbook PDFs and audio/video folders for the side panel and player |
| `studio/sw.js`, `offline.html`, `popup.html`, `install.ps1` | local-only extras: offline page with a "start" button, notification window, Windows shortcut/protocol installer |
| `demo/content/` | **original mock content** for the demo: three A1 lessons + a quiz (with an answer key in `⟨expected\|student\|why⟩` markers), a word deck, a sentence pool, a personal dictionary and earlier reviews. Everything is invented for the demo. |
| `demo/build.py` | the demo build (see below) |
| `demo/web/mock.js`, `demo.css` | the in-browser mock API and the demo banner |

## Demo build

```powershell
python demo/build.py            # → demo/dist/ (index.html, app.js, style.css, icon.png, demo/*)
```

1. Renders `demo/content/` into a temporary sandbox (lessons without the markers, answers of a fictional learner,
   a few days of trainer history, earlier questions to Claude).
2. Imports the real `studio/server.py` against that sandbox (`DEUTSCH_STUDIO_DATA` / `DEUTSCH_STUDIO_REVIEWS`, no HTTP
   server, Claude CLI disabled) and records what its API answers → `demo/dist/demo/fixtures.js`.
3. Copies the front end and injects `demo/fixtures.js` + `demo/mock.js` before `app.js`.

In the page, `mock.js` sets `window.STUDIO_DEMO = true` (the demo flag `app.js` checks) and answers every
`fetch("/api/…")` in the browser: fixtures + localStorage for the visitor's answers, a JS port of the SRS step,
progress counters and dictionary forms, and canned "Claude" results — reviews are generated from the answer key,
comments and sentence checks get prepared answers. Paths are relative and tabs use hash routing, so `demo/dist/`
works from any sub-folder of a static host (GitHub Pages). Python 3.10+ is enough; there are no dependencies.

With the flag off (normal `python studio/server.py`) the app behaves as before; the demo-only code paths in
`app.js` are: speech via the browser voice instead of `/api/tts`, no service worker, no popup window.

## What is mocked

- No server, no Claude Code CLI, no Telegram bot, no Google TTS: everything runs in the browser.
- "Claude" reviews compare the visitor's answers with the answer key of the mock lessons; comments, questions about a
  selection and sentence checks get canned answers; dictionary checks apply prepared fixes.
- Data lives in `localStorage` of the visitor's browser ("Reset demo" in the banner clears it).
- Not in the demo: the textbook PDF pane and the audio/video player (no materials), power/restart buttons,
  the Telegram bot (separate repository) and the browser extension.

Content note: the demo contains no material from any textbook and no real study data — lessons, words, answers
and reviews are original and fictional.
