/* Deutsch Studio — static demo layer (loaded only by the demo build, before app.js).
   Replaces fetch("/api/…") with an in-browser mock: recorded fixtures (demo/fixtures.js, produced by the real
   server.py from fictional content) + state in localStorage + canned "Claude" answers. No server, no Claude,
   no Telegram. window.STUDIO_DEMO is the flag app.js checks. */
(function () {
  "use strict";
  window.STUDIO_DEMO = true;
  const FX = window.DEMO_FIX;
  const NS = "ds-demo:" + FX.today + ":" + FX.files.length + ":";
  const TODAY = FX.today;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const lsGetJ = (k, d) => { try { const v = localStorage.getItem(NS + k); return v ? JSON.parse(v) : d; } catch { return d; } };
  const lsSetJ = (k, v) => { try { localStorage.setItem(NS + k, JSON.stringify(v)); } catch { /* private mode */ } };
  const pad = (n) => String(n).padStart(2, "0");
  const nowIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const rid = (p) => p + Math.random().toString(16).slice(2, 12);

  /* ── state (persisted per browser) ── */
  const st = {
    answers: lsGetJ("answers", {}),          // {file: {key: {v, t}}} — on top of the fixtures
    reviews: lsGetJ("reviews", {}),          // {id: {text, mtime}} — new reviews made in this browser
    asks: lsGetJ("asks", null) || clone(FX.asks),
    drafts: lsGetJ("drafts", {}),            // {"file|key": text}
    wb: lsGetJ("wb", null) || clone(FX.wb.entries),
    vocab: lsGetJ("vocab", {}),              // {cardId: state} — answers given in the demo trainer
    vlog: lsGetJ("vlog", []),                // [{ts, id, grade}]
    settings: lsGetJ("settings", null) || clone(FX.settings),
    job: lsGetJ("job", null),                // background "Claude" job (review / answers)
  };
  const persist = (...keys) => keys.forEach((k) => lsSetJ(k, st[k]));
  let job = st.job && st.job.running ? st.job : { running: false, id: "", file: "", kind: "", started: "", finished: "", ok: null, message: "" };
  let wbJob = { running: false, started: "", finished: "", ok: null, message: "", count: 0 };

  const answersOf = (fid) => Object.assign({}, FX.file[fid]?.answers || {}, st.answers[fid] || {});
  const isAnswered = (v) => String(v ?? "").trim() !== "" && v !== false && String(v) !== "False";

  /* ── progress (port of file_progress / count_tasks in server.py) ── */
  function fileSummary(base) {
    const fid = base.id, f = FX.file[fid];
    if (!f) return base;
    const ans = answersOf(fid);
    const meta = FX.segs[fid] || [];
    const units = {};
    f.blanks.forEach((b) => {
      const u = (units[b.seg] ||= {});
      u[b.task] = u[b.task] || isAnswered(ans[b.key]?.v);
    });
    const chapters = {};
    let tw = 0, tdone = 0, tasks = 0, tasksDone = 0, filledAll = 0, totalAll = 0;
    meta.forEach((s) => {
      const vals = Object.values(units[s.idx] || {});
      const total = vals.length, filled = vals.filter(Boolean).length, frac = total ? filled / total : 0;
      const done = total > 0 && filled >= total;
      totalAll += total; filledAll += filled;
      if (!s.fix) { tw += s.w; tdone += s.w * frac; tasks++; tasksDone += done; }
      const c = (chapters[s.chapter] ||= { title: s.chapter, w: 0, done: 0, blanks: 0, filled: 0, tasks: 0, tasks_done: 0 });
      c.w += s.w; c.done += s.w * frac; c.blanks += total; c.filled += filled; c.tasks++; c.tasks_done += done;
    });
    const ch = Object.values(chapters).map((c) => ({ title: c.title, pct: c.w ? Math.round(100 * c.done / c.w) : 0,
      blanks: c.blanks, filled: c.filled, tasks: c.tasks, tasks_done: c.tasks_done }));
    const fixes = ch.filter((c) => c.title.startsWith("🛠"));
    const times = Object.values(ans).map((a) => a.t).filter(Boolean).sort();
    return Object.assign({}, base, { blanks: totalAll, filled: filledAll, updated: times.pop() || base.updated,
      pct: tw ? Math.round(100 * tdone / tw) : (fixes.length ? fixes[fixes.length - 1].pct : 0), tasks, tasks_done: tasksDone,
      chapters: ch, ex_total: meta.length, ex_done: ch.reduce((a, c) => a + c.tasks_done, 0), fix: fixes.pop() || null });
  }
  const files = () => FX.files.map(fileSummary);

  /* ── reviews ── */
  const reviewText = (id) => st.reviews[id]?.text ?? FX.reviewText[id];
  function reviewQuestions(text) {
    const t = text.replace(/<!--[\s\S]*?-->/g, "");
    const m = t.match(/^## ❓ Вопросы к тебе\s*$([\s\S]*?)(?=^## |(?![\s\S]))/m);
    if (!m) return [];
    return [...m[1].matchAll(/^\s*(?:[-*]|\d+[.)])\s+(.*)$/gm)].map((x) => x[1].trim()).filter((x) => !/^Вопросов нет/.test(x));
  }
  function reviewList() {
    const ids = new Set([...FX.reviews.map((r) => r.id), ...Object.keys(st.reviews)]);
    return [...ids].sort().map((id) => {
      const text = reviewText(id);
      const base = FX.reviews.find((r) => r.id === id);
      return { id, mtime: st.reviews[id]?.mtime || base?.mtime, title: (text.match(/^# (.+)$/m) || [, id])[1],
        questions: reviewQuestions(text).length };
    });
  }
  function saveReview(id, text) { st.reviews[id] = { text, mtime: nowIso() }; persist("reviews"); }

  /* ── canned review: compares the visitor's answers with the answer key of the mock lessons ── */
  const PART_LABEL = FX.parts;
  const normA = (s) => String(s ?? "").normalize("NFC").toLowerCase().replace(/[’‘´`]/g, "'")
    .replace(/[.,!?;:"„“”«»()]/g, " ").replace(/(^|\s)[-–—]+(?=\s|$)/g, " ").replace(/\s+/g, " ").trim();
  const foldA = (s) => normA(s).replace(/ä/g, "a").replace(/ö/g, "o").replace(/ü/g, "u").replace(/ß/g, "ss");
  const mdCell = (s) => String(s ?? "").replace(/\|/g, "/").replace(/\n+/g, " ").trim();
  const MASC = new Set(FX.wb.deck.filter((d) => d.article === "der").map((d) => d.word));
  const NEUT = new Set(FX.wb.deck.filter((d) => d.article === "das").map((d) => d.word));

  function why(given, ok, hint) {
    const g = normA(given), e = normA(ok[0]);
    if (foldA(given) === foldA(ok[0])) return "Всё верно, кроме умлаута / ß — проверь буквы с точками.";
    if (/\bein\b/.test(g) && /\beinen\b/.test(e)) return "Мужской род в Akkusativ: **ein → einen**.";
    if (/\bkein\b/.test(g) && /\bkeinen\b/.test(e)) return "Мужской род в Akkusativ: **kein → keinen**.";
    if (/\bder\b/.test(g) && /\bden\b/.test(e)) return "Здесь Akkusativ (кого? что?): **der → den**.";
    if (/\bden\b/.test(g) && /\bder\b/.test(e)) return "Это подлежащее (кто? что?) — Nominativ: **der**, а не den.";
    if (hint) return hint;
    return "Сравни с правильным вариантом — вернёмся к этому в 🛠.";
  }

  function genReview(fid, kind) {
    const f = FX.file[fid], keys = FX.keys[fid] || {}, ans = answersOf(fid), meta = FX.segs[fid] || [];
    const lines = f.text.split("\n");
    const want = (s) => kind === "fix" ? s.fix : kind === "quiz" || kind === "tag" ? !s.fix : !s.fix && s.part === kind.slice(5);
    const segs = meta.filter(want);
    const segIds = new Set(segs.map((s) => s.idx));
    const rows = [], good = [], empty = [];
    let right = 0, graded = 0;
    const letters = [];
    for (const s of segs) {
      const info = f.segs.find((x) => x.idx === s.idx);
      const title = (info?.title || "Задание").replace(/\s*(📖|🧠)\s*/gu, " ").trim();
      const bl = f.blanks.filter((b) => b.seg === s.idx);
      let segOk = true, segEmpty = 0;
      const byTask = {};
      bl.forEach((b) => (byTask[b.task] ||= []).push(b));
      for (const group of Object.values(byTask)) {
        const b0 = group[0], k0 = keys[b0.key] || {};
        if (b0.kind === "check") {
          const label = (b) => (lines[b.line].slice(0, b.start).replace(/[·\s]+$/, "").match(/(\S+)$/) || [, "✓"])[1];
          const chosen = group.filter((b) => ans[b.key]?.v === true).map(label);
          const correct = group.filter((b) => keys[b.key]?.check).map(label);
          const q = lines[b0.line].slice(0, b0.start).replace(/[·\s]+$/, "").replace(/\S+$/, "").replace(/^\s*\d+[.)]\s*/, "").trim();
          if (!chosen.length) { segEmpty++; segOk = false; continue; }
          graded++;
          if (chosen.join() === correct.join()) right++;
          else { segOk = false; rows.push([`${q} → ${chosen.join(", ")}`, correct.join(", "), "Перечитай текст ещё раз — ответ там есть."]); }
          continue;
        }
        for (const b of group) {
          const k = keys[b.key] || {}, v = ans[b.key]?.v;
          if (!isAnswered(v)) { segEmpty++; segOk = false; continue; }
          if (k.free) { letters.push({ title, text: String(v) }); continue; }
          if (!k.ok?.length) continue;
          graded++;
          if (k.ok.some((x) => normA(x) === normA(v))) { right++; continue; }
          segOk = false;
          rows.push([String(v), k.ok[0], why(v, k.ok, k.why)]);
        }
      }
      if (segEmpty) empty.push(`${title} — пустых полей: ${segEmpty}`);
      else if (segOk && bl.length) good.push(title);
    }
    // writing task: Akkusativ after brauchen / möchten / kaufen / nehmen / haben
    const letterNotes = [];
    for (const L of letters) {
      const sentences = L.text.split(/(?<=[.!?])\s+/).filter((x) => x.trim()).length;
      const re = /\b(brauche|brauchst|braucht|möchte|möchtest|kaufe|kaufst|kauft|nehme|nimmst|nimmt|habe|hast|hat|hätte gern)\b([^.!?]*?)\b(ein|kein)\s+([A-ZÄÖÜ][a-zäöüß]+)/g;
      for (const m of L.text.matchAll(re)) {
        if (MASC.has(m[4])) rows.push([`… ${m[3]} ${m[4]}`, `… ${m[3]}en ${m[4]}`, `der ${m[4]} — мужской род: после «${m[1]}» Akkusativ, ${m[3]} → ${m[3]}en.`]);
      }
      graded += 2; right += sentences >= 3 ? 2 : 1;
      letterNotes.push(`«${L.title}»: ${sentences} ${sentences === 1 ? "предложение" : sentences < 5 ? "предложения" : "предложений"} — ${sentences >= 4 ? "хороший объём" : "коротковато, в следующий раз попробуй 4–5"}.`
        + (/\b(keinen|keine|kein)\b/.test(L.text) ? " Отрицание через kein — есть, отлично." : "")
        + (/\bmöchte|hätte gern\b/.test(L.text) ? " Вежливое möchte / hätte gern — молодец." : ""));
    }
    const pct = graded ? Math.round(100 * right / graded) : 0;
    const stem = fid.replace(/\.md$/, "");
    const what = kind === "tag" ? "весь Tag" : kind === "fix" ? "🛠 Работа над ошибками" : kind === "quiz" ? "Quiz" : PART_LABEL[kind.slice(5)];
    const verdict = pct >= 90 ? "очень уверенно" : pct >= 75 ? "хорошо, ошибки — в паре понятных мест" : pct >= 50 ? "основа есть, но тему надо закрепить" : "тема пока не села — повторим её завтра в разминке";
    // task comments sent without «› Claude» go into the review
    const rid_ = kind === "tag" || kind === "quiz" ? stem : stem + (kind === "fix" ? "_fix" : "_" + kind.slice(5));
    const comments = [];
    for (const s of f.segs.filter((x) => segIds.has(x.idx))) {
      const d = (st.drafts[fid + "|" + s.key] || "").trim();
      if (!d) continue;
      comments.push({ title: s.title.replace(/\s*(📖|🧠)\s*/gu, " ").trim(), q: d });
      st.asks.push({ id: rid("a"), src: "task", file: fid, key: s.key, title: s.title, q: d, a: "", status: "review", rid: rid_, at: nowIso() });
      delete st.drafts[fid + "|" + s.key];
    }
    persist("asks", "drafts");
    const out = [`# Разбор: ${stem.replace(/^Tag0?/, "Tag ")} · ${what}`, "",
      `**Итог:** ≈ ${pct} % — ${verdict}.`, "",
      "<!-- Demo: this review was built in the browser from the answer key, without a real Claude. -->", "",
      "## 💪 Что получилось", ""];
    out.push(...(good.length ? good.map((g) => `- «${g}» — без ошибок.`) : ["- Ты взялся за все задания части — это уже половина дела."]));
    out.push(...letterNotes.map((n) => `- ✍️ ${n}`), "", "## ❌ Разбор ошибок", "");
    if (rows.length) out.push("| твой ответ | правильно | почему |", "|---|---|---|", ...rows.map((r) => `| ${mdCell(r[0])} | **${mdCell(r[1])}** | ${mdCell(r[2])} |`));
    else out.push(graded ? "Ошибок нет. 🎉" : "Проверять пока нечего — поля пустые.");
    if (comments.length) {
      out.push("", "## 💬 Ответы на твои комментарии", "");
      comments.forEach((c) => out.push(`**Задание «${c.title}»**`, "", `> ${c.q}`, "", cannedAnswer(c.q, c.title), ""));
    }
    out.push("", "## 📌 Что я сделал", "",
      "- (Демо) В настоящем Studio здесь Claude дописывает «🛠 Работу над ошибками» в Tag-файл, добавляет слова с ошибками в колоду тренажёра и обновляет базу ошибок. В демо файлы не меняются.");
    out.push("", "## ❓ Вопросы к тебе", "");
    if (empty.length) out.push(...empty.map((e) => `- 🤔 Задание «${e}». Не успел или было непонятно?`));
    else if (rows.length) out.push("- Какая из ошибок — опечатка, а какая — правда непонятное правило?");
    else out.push("- Вопросов нет.");
    return { id: rid_, text: out.join("\n") + "\n", pct };
  }

  /* ── canned "Claude" answers for comments and questions about a selection ── */
  function cannedAnswer(q, title = "", sel = "") {
    const t = (q + " " + sel + " " + title).toLowerCase();
    if (/akk|einen|keinen|\bden\b|винит/.test(t))
      return "Akkusativ отвечает на вопрос **кого? что?** — это предмет, на который направлено действие: *Ich kaufe **einen** Apfel.*\n\n"
        + "Меняется только мужской род: *der → den, ein → einen, kein → keinen*. Женский, средний род и мн. ч. остаются как в Nominativ.\n\n"
        + "Проверка: подставь «кого? что?» после глагола. Если отвечает — нужен Akkusativ.";
    if (/möchte|hätte|хотел/.test(t))
      return "*möchten* — вежливое «хотел бы». Запомни: **er möchte** без -t на конце (как *ich möchte*).\n\n"
        + "Ещё вежливее в магазине — готовая фраза *Ich hätte gern …*. После обеих — Akkusativ: *Ich möchte **einen** Kaffee.*";
    if (/plural|мн\.|множеств/.test(t))
      return "Множественное число в немецком почти всегда надо учить вместе со словом. Частые модели:\n\n"
        + "- **-e** (часто с умлаутом): der Markt → die M**ä**rkte\n- **-n / -en**: die Tomate → die Tomaten\n- **-er** + умлаут: das Land → die L**ä**nder\n- без изменений: das Brötchen → die Brötchen";
    if (/артикл|der|die|das|род/.test(t))
      return "Род нужно учить вместе со словом — он часто не совпадает с русским. Пара подсказок «часто так»:\n\n"
        + "- на **-ung, -heit, -keit** — всегда *die*\n- на **-chen** — всегда *das*\n- дни недели, месяцы — *der*\n\nВ тренажёре слово всегда спрашивается с артиклем — это и есть лучшая тренировка.";
    if (/kosten|preis|euro|цен/.test(t))
      return "Цены читаются так: *2,80 €* = **zwei Euro achtzig**, *9,40 €* = **neun Euro vierzig**. Слово *Cent* обычно не говорят.\n\n"
        + "Вопрос: *Was kostet …?* (ед. ч.) / *Was kosten …?* (мн. ч.).";
    return `Хороший вопрос${title ? ` к заданию «${title.replace(/\s*(📖|🧠)\s*/gu, " ").trim()}»` : ""}. Коротко: смотри на глагол на втором месте и на род существительного — `
      + "почти все ошибки уровня A1 решаются этими двумя проверками.\n\n"
      + "*(Демо: это заготовленный ответ. В настоящем Studio здесь отвечает Claude, видя задание и твои ответы.)*";
  }

  /* ── personal dictionary helpers (ports of plural_form / konj_table) ── */
  function umlaut(w) {
    for (let i = w.length - 1; i >= 0; i--) {
      const c = w[i].toLowerCase();
      if (c === "u" && i > 0 && w[i - 1].toLowerCase() === "a") return w.slice(0, i - 1) + (w[i - 1] === "A" ? "Ä" : "ä") + w.slice(i);
      if (c === "u" && i > 0 && w[i - 1].toLowerCase() === "e") continue;
      if ("aou".includes(c)) { const r = { a: "ä", o: "ö", u: "ü" }[c]; return w.slice(0, i) + (w[i] === c ? r : r.toUpperCase()) + w.slice(i + 1); }
    }
    return w;
  }
  function pluralFull(word, pl) {
    const p = String(pl || "").trim().replace(/[–—]/g, "-");
    if (!p) return "";
    if (/^pl/i.test(p)) return word;
    if (p === "-") return word;
    if (p.startsWith("-¨")) return umlaut(word) + p.slice(2);
    if (p.startsWith("-")) return word + p.slice(1);
    return p;
  }
  function konjTable(inf, er) {
    inf = (inf || "").trim(); er = (er || "").trim();
    if (!inf || inf.includes(" ") || !inf.endsWith("n")) return null;
    let prefix = "";
    if (er.includes(" ")) { prefix = er.split(" ").pop(); if (!inf.startsWith(prefix)) return null; inf = inf.slice(prefix.length); }
    const stem = /(el|er)n$/.test(inf) || !inf.endsWith("en") ? inf.slice(0, -1) : inf.slice(0, -2);
    const xe = /[td]$/.test(stem) || /[^aeiouäöülrhmn][mn]$/.test(stem);
    const rule = { ich: stem + "e", du: stem + (xe ? "est" : /[sßxz]$/.test(stem) ? "t" : "st"), er: stem + (xe ? "et" : "t"),
      wir: inf, ihr: stem + (xe ? "et" : "t"), sie: inf };
    if (prefix) for (const k in rule) rule[k] += " " + prefix;
    const over = {};
    if (er) {
      over.er = er;
      const eb = prefix ? er.slice(0, -prefix.length - 1) : er, rb = prefix ? rule.er.slice(0, -prefix.length - 1) : rule.er;
      if (eb !== rb && eb.endsWith("t") && eb.length > 2) { const b = eb.slice(0, -1); const du = b + (/[sßxz]$/.test(b) ? "t" : "st"); over.du = prefix ? du + " " + prefix : du; }
    }
    return [["ich", "ich"], ["du", "du"], ["er", "er/sie/es"], ["wir", "wir"], ["ihr", "ihr"], ["sie", "sie/Sie"]]
      .map(([key, label]) => { const form = over[key] || rule[key]; return { key, label, form, special: form !== rule[key] }; });
  }
  function wbView(e) {
    const out = Object.assign({}, e);
    out.plural_full = e.type === "noun" && e.plural ? pluralFull(e.de, e.plural) : "";
    if (e.type === "verb" && e.de) out.table = konjTable(e.de, (e.forms || {}).er);
    return out;
  }
  const WB_PATCH = {   // what "Claude" fixes in the three words waiting for review in the fixtures
    wd10: { set: { article: "der", plural: "-¨e", example: "Der Bahnhof ist im Zentrum." }, comment: "der Bahnhof — мужской род, мн. ч. die Bahnhöfe (как der Hof → die Höfe)." },
    wd11: { set: { "forms.er": "liest", "forms.du": "liest", "forms.perfekt": "hat gelesen", example: "Ich lese gern Bücher." },
      comment: "e → ie у du и er: du liest, er liest (у du — без лишней s, основа уже на s)." },
    wd12: { set: { de: "Wetter", article: "das", plural: "-", type: "noun", example: "Wie ist das Wetter heute?" },
      comment: "Погода — das Wetter (средний род, мн. ч. почти не используется)." },
  };
  function wbApply(e, patch) {
    const changes = [];
    for (const [k, v] of Object.entries(patch.set || {})) {
      const isForm = k.startsWith("forms.");
      const from = isForm ? (e.forms || {})[k.slice(6)] || "" : e[k] || "";
      if (from === v) continue;
      if (isForm) (e.forms ||= {})[k.slice(6)] = v; else e[k] = v;
      changes.push({ field: k, from, to: v });
    }
    const at = nowIso();
    e.status = changes.length ? "fixed" : "checked";
    e.review = { at, comment: patch.comment || "", changes };
    (e.history ||= []).push({ at, comment: patch.comment || "", changes });
  }
  async function runWbClaude() {
    await sleep(4500);
    const pending = st.wb.filter((e) => e.status === "new" || e.status === "changed");
    pending.forEach((e) => {
      const p = WB_PATCH[e.id];
      if (p) return wbApply(e, p);
      const set = {};
      if (e.type === "noun" && e.de && !e.article) set.article = "die";
      wbApply(e, { set, comment: e.de ? "Проверено (демо): слово и перевод выглядят правильно." : "Демо: подбор немецкого слова по одному переводу — только в настоящем Studio." });
      if (!e.de) e.status = "new";
    });
    persist("wb");
    wbJob = { running: false, started: wbJob.started, finished: nowIso(), ok: true, message: `Проверено слов: ${pending.length}.`, count: pending.length };
  }

  /* ── trainer (port of review() in server.py) ── */
  const INTERVALS = { 1: 1, 2: 3, 3: 7, 4: 14, 5: 30, 6: 60 };
  const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const cardState = (id) => st.vocab[id] || FX.session.queue.find((c) => c.id === id)?.state || null;
  function vocabReview(id, grade) {
    const t = TODAY;
    const s = clone(cardState(id) || { box: 0, reps: 0, lapses: 0, first_seen: t });
    const wasNew = (s.box || 0) === 0, failed = s.last_fail === t, slipped = s.last_slip === t;
    if (grade === "good") {
      s.box = failed || wasNew ? 1 : slipped ? Math.max(1, s.box || 1) : Math.min((s.box || 1) + 1, 6);
      if (id.startsWith("satz:") && !(failed || slipped)) s.box = 6;
      s.due = addDays(t, failed || slipped ? 1 : INTERVALS[s.box]);
    } else if (grade === "hard") {
      s.box = Math.max(1, wasNew ? 1 : s.box || 1); s.last_slip = t; s.due = addDays(t, 1);
    } else { s.box = 1; s.lapses = (s.lapses || 0) + 1; s.last_fail = t; s.due = t; }
    s.reps = (s.reps || 0) + 1; s.last = nowIso();
    st.vocab[id] = s; st.vlog.push({ ts: s.last, id, grade });
    persist("vocab", "vlog");
    return s;
  }
  function session() {
    const s = clone(FX.session);
    // answered right in this browser today → not asked again (as on the server)
    s.queue = s.queue.filter((c) => { const v = st.vocab[c.id]; return !(v && v.due > TODAY); })
      .map((c) => Object.assign(c, st.vocab[c.id] ? { state: st.vocab[c.id], is_new: false } : {}));
    s.stats = statsVocab();
    return s;
  }
  function statsVocab() {
    const v = clone(FX.stats.vocab);
    v.reviewed_today += st.vlog.length;
    v.correct_today += st.vlog.filter((e) => e.grade === "good").length;
    v.wb_pending = st.wb.filter((e) => e.status === "new" || e.status === "changed").length;
    Object.assign(v, { new_per_day: st.settings.new_per_day, satz_per_day: st.settings.satz_per_day,
      verb_per_day: st.settings.verb_per_day, facets: st.settings.facets || [] });
    return v;
  }
  function satzCheck(id, given) {
    const it = FX.satz[id];
    if (!it) return { error: "предложение не найдено" };
    const g = foldA(given), best = it.de.map((x) => [x, lev(foldA(x), g)]).sort((a, b) => a[1] - b[1])[0];
    const ratio = best[1] / Math.max(4, foldA(best[0]).length);
    const notes = [];
    const gw = new Set(normA(given).split(" ")), ew = normA(best[0]).split(" ");
    const miss = ew.filter((w) => !gw.has(w));
    if (/\beinen\b/.test(normA(best[0])) && !/\beinen\b/.test(normA(given))) notes.push("После этого глагола — Akkusativ: мужской род **ein → einen**.");
    if (!notes.length && miss.length && miss.length <= 3) notes.push(`Сравни слова: ${miss.map((w) => `*${w}*`).join(", ")}.`);
    if (!notes.length) notes.push(ratio < 0.35 ? "Смысл передан, но есть неточность в форме слова." : "Смысл ушёл в сторону — перечитай русское предложение.");
    notes.push("(Демо: проверка без настоящего Claude — по близости к вариантам из ключа.)");
    // app.js accepts exact matches with the key itself; only answers that differ reach this point
    return { grade: ratio < 0.35 ? "hard" : "again", fixed: best[0], notes };
  }
  function lev(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }

  /* ── background "Claude" jobs ── */
  const jobDone = [];
  function finishJob(ok, message) {
    job = Object.assign({}, job, { running: false, finished: nowIso(), ok, message });
    st.job = null; persist("job");
    jobDone.splice(0).forEach((r) => r());
  }
  function scheduleJob(ms, fn) {
    st.job = Object.assign({}, job, { due: Date.now() + ms }); persist("job");
    setTimeout(fn, Math.max(0, ms));
  }
  function startReview(fid, kind) {
    const isTag = /^Tag\d+\.md$/.test(fid), isQuiz = /Quiz/.test(fid);
    if (!FX.file[fid] || !(isTag || isQuiz)) return { error: "нельзя проверить этот файл" };
    if (job.running) return Object.assign({}, job, { already: true });
    const id = kind === "tag" || kind === "quiz" ? fid.replace(/\.md$/, "") : fid.replace(/\.md$/, "") + (kind === "fix" ? "_fix" : "_" + kind.slice(5));
    const nComments = FX.file[fid].segs.filter((s) => (st.drafts[fid + "|" + s.key] || "").trim()).length;
    job = { running: true, id, file: fid, kind, started: nowIso(), finished: "", ok: null, message: "", answers: [] };
    const run = () => { const r = genReview(fid, kind); saveReview(r.id, r.text); finishJob(true, `Разбор готов: ≈ ${r.pct} %.`); };
    scheduleJob(7000, run);
    return Object.assign({}, job, { comments: nComments });
  }
  function startAnswers(id, answers) {
    const text = reviewText(id);
    if (!text) return { error: "нет такого разбора" };
    const qs = reviewQuestions(text);
    const qa = qs.map((q, i) => ({ q, a: String(answers[i] || "").trim() }));
    if (!qa.some((x) => x.a)) return { error: "ответы пустые" };
    if (job.running) return Object.assign({}, job, { already: true });
    job = { running: true, id, file: "", kind: "answers", started: nowIso(), finished: "", ok: null, message: "", answers: qa.map((x) => x.a) };
    scheduleJob(5000, () => {
      const day = nowIso().slice(0, 10);
      let t = reviewText(id).replace(/(^## ❓ Вопросы к тебе\s*$)([\s\S]*?)(?=^## |(?![\s\S]))/m, `$1\n\n- Вопросов нет — на все ответил (${day}), см. ниже.\n\n`);
      t += `\n## ✅ Ответы ученика (${day})\n\n` + qa.map((x) => `- ${x.q.replace(/^🤔\s*/, "")} → «${x.a || "без ответа"}» → ${x.a ? "учёл, спасибо! Поправлю план следующих заданий." : "оставлю вопрос на потом."}`).join("\n") + "\n";
      saveReview(id, t);
      finishJob(true, "Ответы учтены (демо).");
    });
    return Object.assign({}, job);
  }
  if (job.running && st.job) {     // a job was running when the page was reloaded — finish it
    const left = (st.job.due || 0) - Date.now();
    setTimeout(() => {
      if (job.kind === "answers") { finishJob(false, "⚠ Страница перезагружена во время работы — отправь ответы ещё раз."); return; }
      const r = genReview(job.file, job.kind); saveReview(r.id, r.text); finishJob(true, `Разбор готов: ≈ ${r.pct} %.`);
    }, Math.max(500, left));
  }

  function startAsk(d) {
    const src = d.src === "sel" ? "sel" : "task";
    const q = String(d.q || "").trim();
    const item = { id: rid("a"), src, q, a: "", status: "pending", at: nowIso() };
    if (src === "task") {
      const f = FX.file[d.file], sg = f && f.segs.find((s) => s.key === d.key);
      if (!sg) return { error: "задание не найдено" };
      if (!q) return { error: "пустой вопрос" };
      Object.assign(item, { file: d.file, key: d.key, title: sg.title });
      delete st.drafts[d.file + "|" + d.key];
    } else {
      Object.assign(item, { sel: String(d.sel || "").trim(), context: String(d.context || ""), where: String(d.where || ""), file: String(d.file || "") });
      if (!item.sel) return { error: "ничего не выделено" };
    }
    st.asks.push(item); persist("asks", "drafts");
    setTimeout(() => {
      const it = st.asks.find((x) => x.id === item.id);
      if (!it) return;
      it.a = cannedAnswer(it.q, it.title || "", it.sel || "");
      if (it.src === "sel") it.head = (it.sel.length > 40 ? it.sel.slice(0, 40) + "…" : it.sel);
      it.status = "done"; it.done_at = nowIso();
      persist("asks");
    }, 2500);
    return clone(item);
  }

  /* ── router ── */
  const ok = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  async function handle(method, url, body) {
    const u = new URL(url, location.href);
    const p = u.pathname.slice(u.pathname.indexOf("/api/"));
    const q = (k) => u.searchParams.get(k) || "";
    await sleep(60 + Math.random() * 90);           // a little latency, like a local server
    if (method === "GET") {
      switch (p) {
        case "/api/ping": return ok({ ok: true, app: "deutsch-studio", pid: 1 });
        case "/api/busy": return ok({ busy: job.running ? [`Claude проверяет ${job.id}`] : [] });
        case "/api/pdfs": case "/api/media": return ok({});
        case "/api/files": return ok(files());
        case "/api/file": {
          const f = FX.file[q("id")];
          return f ? ok(Object.assign(clone(f), { answers: answersOf(f.id) })) : ok({ error: "unknown file" }, 404);
        }
        case "/api/wb": return ok({ entries: st.wb.map(wbView), deck: FX.wb.deck });
        case "/api/wb/claude": return ok(Object.assign({}, wbJob, { cli: true }));
        case "/api/review": {
          const wait = Math.min(50, +q("wait") || 0);
          if (job.running && wait) await Promise.race([new Promise((r) => jobDone.push(r)), sleep(wait * 1000)]);
          return ok({ job: clone(job), reviews: reviewList(), cli: true });
        }
        case "/api/review/file": {
          const t = reviewText(q("id"));
          return t ? ok({ id: q("id"), text: t }) : ok({ error: "нет такого разбора" }, 404);
        }
        case "/api/asks": {
          if (q("ids")) { const ids = new Set(q("ids").split(",")); return ok({ items: st.asks.filter((i) => ids.has(i.id)) }); }
          if (q("file")) {
            const pre = q("file") + "|";
            return ok({ items: st.asks.filter((i) => i.src === "task" && i.file === q("file")),
              drafts: Object.fromEntries(Object.entries(st.drafts).filter(([k]) => k.startsWith(pre)).map(([k, v]) => [k.slice(pre.length), v])) });
          }
          return ok({ items: st.asks.filter((i) => i.src === "sel").reverse().slice(0, 100) });
        }
        case "/api/vocab/session": return ok(session());
        case "/api/stats": return ok({ vocab: statsVocab(), overrides: FX.stats.overrides, files: files() });
        case "/api/tts": return ok({ error: "tts unavailable" }, 502);
      }
      return ok({ error: "not found" }, 404);
    }
    switch (p) {
      case "/api/answer": {
        const a = (st.answers[body.id] ||= {});
        const t = nowIso();
        for (const [k, v] of Object.entries(body.values || {})) a[k] = { v, t };
        persist("answers");
        return ok({ ok: true, updated: t });
      }
      case "/api/satz/check": await sleep(1600); return ok(satzCheck(String(body.id || ""), String(body.given || "")));
      case "/api/vocab/review": return ok({ ok: true, state: vocabReview(body.id, body.grade) });
      case "/api/wb/save": {
        const e = body.entry || {};
        const clean = { type: ["noun", "verb", "adj", "phrase"].includes(e.type) ? e.type : "noun" };
        for (const k of ["de", "article", "plural", "ru", "example", "lesson", "note"]) clean[k] = String(e[k] || "").trim();
        const m = clean.de.match(/^(der|die|das)\s+(.+)$/i);
        if (clean.type === "noun" && m) { clean.article = m[1].toLowerCase(); clean.de = m[2].trim(); }
        if (!["der", "die", "das"].includes(clean.article.toLowerCase())) clean.article = "";
        if (clean.type !== "noun") clean.article = clean.plural = "";
        clean.forms = Object.fromEntries(Object.entries(e.forms || {}).filter(([, v]) => String(v || "").trim()));
        if (!clean.de && !clean.ru) return ok({ error: "Пустое слово: впиши немецкое слово или хотя бы перевод" }, 400);
        const now = nowIso();
        let cur = e.id && st.wb.find((x) => x.id === e.id);
        if (!cur) { cur = { id: rid("w").slice(0, 9), added: now, status: "new", history: [] }; st.wb.push(cur); }
        else if (["checked", "fixed"].includes(cur.status)) cur.status = "changed";
        Object.assign(cur, clean, { updated: now });
        persist("wb");
        return ok({ ok: true, entry: cur });
      }
      case "/api/wb/delete": st.wb = st.wb.filter((e) => e.id !== body.id); persist("wb"); return ok({ ok: true });
      case "/api/wb/claude":
        if (wbJob.running) return ok(Object.assign({}, wbJob, { already: true }));
        wbJob = { running: true, started: nowIso(), finished: "", ok: null, message: "", count: 0 };
        runWbClaude();
        return ok(clone(wbJob));
      case "/api/asks": return ok(startAsk(body));
      case "/api/asks/draft": {
        const k = String(body.file || "") + "|" + String(body.key || "");
        if (String(body.text || "").trim()) st.drafts[k] = String(body.text); else delete st.drafts[k];
        persist("drafts");
        return ok({ ok: true });
      }
      case "/api/asks/delete": st.asks = st.asks.filter((i) => i.id !== body.id); persist("asks"); return ok({ ok: true });
      case "/api/review": return ok(startReview(String(body.file || ""), String(body.kind || "")));
      case "/api/review/answers": return ok(startAnswers(String(body.id || ""), body.answers || []));
      case "/api/settings": {
        const s = st.settings;
        if ("new_per_day" in body) s.new_per_day = Math.max(0, Math.min(100, +body.new_per_day || 0));
        if ("satz_per_day" in body) s.satz_per_day = Math.max(0, Math.min(30, +body.satz_per_day || 0));
        if ("verb_per_day" in body) s.verb_per_day = Math.max(0, Math.min(20, +body.verb_per_day || 0));
        if ("facets" in body) s.facets = (body.facets || []).filter((f) => f === "perfekt");
        persist("settings");
        return ok(s);
      }
      case "/api/shutdown": case "/api/restart": case "/api/tg/sync": return ok({ ok: true });
    }
    return ok({ error: "not found" }, 404);
  }

  const realFetch = window.fetch.bind(window);
  window.fetch = function (input, init = {}) {
    const url = typeof input === "string" ? input : input.url;
    if (!/(^|\/)api\//.test(new URL(url, location.href).pathname)) return realFetch(input, init);
    const method = (init.method || (typeof input === "string" ? "GET" : input.method) || "GET").toUpperCase();
    let body = {};
    try { body = init.body ? JSON.parse(init.body) : {}; } catch { body = {}; }
    return handle(method, url, body);
  };

  /* ── banner ── */
  window.studioDemoReset = () => {
    try { Object.keys(localStorage).filter((k) => k.startsWith("ds-demo:")).forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ }
    location.reload();
  };
  document.addEventListener("DOMContentLoaded", () => {
    document.documentElement.classList.add("studio-demo");
    const bar = document.createElement("div");
    bar.className = "demo-banner";
    bar.innerHTML = `<b>Demo mode — data is fictional.</b>
      <span>Lessons, words and reviews are invented; “Claude” answers are canned, nothing leaves your browser.</span>
      <button type="button" class="demo-reset" title="Forget your answers in this demo">Reset demo</button>`;
    document.body.prepend(bar);
    bar.querySelector(".demo-reset").onclick = () => window.studioDemoReset();
  });
})();
