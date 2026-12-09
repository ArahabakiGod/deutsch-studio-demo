"use strict";
/* Deutsch Studio front end. No dependencies. */

/** Static demo (demo/build.py): demo/web/mock.js stands in for the API; no server, Claude or Telegram. */
const DEMO = !!window.STUDIO_DEMO;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const api = {
  get: (u) => fetch(u).then((r) => r.json()),
  post: (u, body) => fetch(u, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body), keepalive: true }).then((r) => r.json()),
};
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/* ═════════════════ Markdown (minimal) ═════════════════ */

function inline(src) {
  let s = esc(src);
  const codes = [];
  s = s.replace(/`([^`]+)`/g, (m, c) => { codes.push(c); return "" + (codes.length - 1) + ""; });
  s = s.replace(/\\([\\`*_{}\[\]()#+\-.!~|>])/g, (m, c) => "&#" + c.charCodeAt(0) + ";");
  s = s.replace(/~~(.+?)~~/g, "<del>$1</del>");
  s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^\w*])\*(?=\S)(.+?)(?<=\S)\*(?!\w)/g, "$1<em>$2</em>");
  s = s.replace(/(^|[^\w])_(?=\S)(.+?)(?<=\S)_(?!\w)/g, "$1<em>$2</em>");
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, u) => `<a href="${u}" data-link="${u}">${t}</a>`);
  s = s.replace(/(\d+)/g, (m, i) => "<code>" + codes[i] + "</code>");
  return s;
}

const RE_LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const RE_TABLE_SEP = /^\s*\|?\s*:?-{3,}/;
const isBlockStart = (l, next) =>
  /^\s*```/.test(l) || /^#{1,6}\s/.test(l) || /^\s*(-{3,}|\*{3,})\s*$/.test(l) || /^\s*>/.test(l) ||
  RE_LIST.test(l) || (l.trim().startsWith("|") && next !== undefined && RE_TABLE_SEP.test(next));

function splitRow(l) {
  let t = l.trim();
  if (t.startsWith("|")) t = t.slice(1);
  if (t.endsWith("|")) t = t.slice(0, -1);
  return t.split(/(?<!\\)\|/).map((c) => c.trim());
}

function renderMd(text) {
  const lines = text.split("\n");
  let i = 0, out = "";
  while (i < lines.length) {
    const l = lines[i];
    let m;
    if (/^\s*```/.test(l)) {
      const buf = []; i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) buf.push(lines[i++]);
      i++;
      out += "<pre><code>" + esc(buf.join("\n")) + "</code></pre>";
      continue;
    }
    if ((m = l.match(/^(#{1,6})\s+(.*)$/))) {
      const n = m[1].length;
      out += `<h${n}>${inline(m[2])}</h${n}>`; i++; continue;
    }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(l)) { out += "<hr>"; i++; continue; }
    if (l.trim().startsWith("|") && i + 1 < lines.length && RE_TABLE_SEP.test(lines[i + 1])) {
      const head = splitRow(l); i += 2;
      let t = "<table><thead><tr>" + head.map((h) => `<th>${inline(h)}</th>`).join("") + "</tr></thead><tbody>";
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        t += "<tr>" + splitRow(lines[i]).map((c) => `<td>${inline(c)}</td>`).join("") + "</tr>"; i++;
      }
      out += t + "</tbody></table>";
      continue;
    }
    if (/^\s*>/.test(l)) {
      const buf = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) buf.push(lines[i++].replace(/^\s*> ?/, ""));
      out += "<blockquote>" + renderMd(buf.join("\n")) + "</blockquote>";
      continue;
    }
    if (RE_LIST.test(l)) {
      const stack = [];
      let html = "";
      while (i < lines.length && (m = lines[i].match(RE_LIST))) {
        const ind = m[1].length, ordered = /\d/.test(m[2]), type = ordered ? "ol" : "ul";
        if (!stack.length || ind > stack[stack.length - 1].indent) {
          html += ordered ? `<ol start="${parseInt(m[2], 10)}">` : "<ul>";
          stack.push({ indent: ind, type });
        } else {
          while (stack.length > 1 && ind < stack[stack.length - 1].indent) html += `</li></${stack.pop().type}>`;
          html += "</li>";
        }
        html += "<li>" + inline(m[3]);
        i++;
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !RE_LIST.test(lines[i])) {
          html += "<br>" + inline(lines[i].trim()); i++;
        }
      }
      while (stack.length) html += `</li></${stack.pop().type}>`;
      out += html;
      continue;
    }
    if (!l.trim()) { i++; continue; }
    const buf = [];
    while (i < lines.length && lines[i].trim() && !(buf.length && isBlockStart(lines[i], lines[i + 1]))) buf.push(lines[i++]);
    out += "<p>" + buf.map(inline).join("<br>") + "</p>";
  }
  return out;
}

/* ═════════════════ Umlauts ═════════════════ */

let lastField = null;
const TEXT_FIELDS = "input[type=text], input[type=search], input:not([type]), textarea";
document.addEventListener("focusin", (e) => {
  if (e.target.matches(TEXT_FIELDS)) lastField = e.target;
});
$$("#umlauts button[data-c]").forEach((b) => {
  b.addEventListener("mousedown", (e) => e.preventDefault());
  b.addEventListener("click", () => {
    const f = lastField;
    if (!f) return;
    const s = f.selectionStart ?? f.value.length, e2 = f.selectionEnd ?? s;
    f.value = f.value.slice(0, s) + b.dataset.c + f.value.slice(e2);
    f.selectionStart = f.selectionEnd = s + 1;
    f.focus();
    f.dispatchEvent(new Event("input", { bubbles: true }));
  });
});
/** The umlaut bar collapses: «›» hides the buttons, «‹» shows them. */
function setUml(on) {
  const t = $("#umlToggle");
  $("#umlauts").classList.toggle("collapsed", !on);
  t.textContent = on ? "›" : "‹";
  t.title = on ? "Свернуть панель (можно печатать a: o: u: s: e:)" : "Показать ä ö ü ß";
  try { localStorage.setItem("uml.on", on ? "1" : "0"); } catch { /* private mode */ }
}
$("#umlToggle").addEventListener("mousedown", (e) => e.preventDefault());
$("#umlToggle").onclick = () => setUml($("#umlauts").classList.contains("collapsed"));
try { setUml(localStorage.getItem("uml.on") !== "0"); } catch { setUml(true); }

const UML = { "a:": "ä", "o:": "ö", "u:": "ü", "A:": "Ä", "O:": "Ö", "U:": "Ü", "s:": "ß", "e:": "é", "E:": "É" };   // é as in das Café
document.addEventListener("input", (e) => {
  const f = e.target;
  if (!f.matches(TEXT_FIELDS)) return;
  if (!/[aouAOUeEs]:/.test(f.value)) return;
  const pos = f.selectionStart ?? f.value.length;
  const shift = (f.value.slice(0, pos).match(/[aouAOUeEs]:/g) || []).length;
  f.value = f.value.replace(/[aouAOUeEs]:/g, (m) => UML[m]);
  f.selectionStart = f.selectionEnd = Math.max(0, pos - shift);
}, true);

/* ═════════════════ Side panels and floating windows ═════════════════ */

const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Mouse drag: no text selection meanwhile, and the textbook iframe must not swallow mouse events. */
function dragPointer(e, onMove, onEnd) {
  e.preventDefault();
  document.body.classList.add("dragging");
  const up = () => {
    document.removeEventListener("pointermove", onMove);
    document.removeEventListener("pointerup", up);
    document.body.classList.remove("dragging");
    onEnd?.();
  };
  document.addEventListener("pointermove", onMove);
  document.addEventListener("pointerup", up);
}

/* ── side panels: menu on the left, textbook on the right; they hide and can be dragged by the edge ── */
const SIDE_W = 290;
const layout = { side: lsGet("side.w", SIDE_W), sideOn: lsGet("side.on", true), pdf: lsGet("pdf.w", 0) };

function applyLayout() {
  const v = $("#view-ex");
  v.style.setProperty("--side-w", layout.side + "px");
  if (layout.pdf) v.style.setProperty("--pdf-w", clamp(layout.pdf, 300, pdfMaxW()) + "px");
  else v.style.removeProperty("--pdf-w");
  v.classList.toggle("pdf-fixed", !!layout.pdf);   // width set by the user wins; otherwise the textbook takes the free space
  v.classList.toggle("side-hidden", !layout.sideOn);
  $("#sideBtn").classList.toggle("on", layout.sideOn);
  if (typeof relayoutHints === "function") relayoutHints();
}
// the header can grow taller (narrow window), so the panels stick right below it
new ResizeObserver(() => document.documentElement.style.setProperty("--top-h", $(".top").offsetHeight + "px")).observe($(".top"));

// textbook no wider than «all minus menu minus 320 px for the text»
function pdfMaxW() { return Math.max(300, innerWidth - (layout.sideOn ? layout.side : 0) - 320); }

function toggleSide(on = !layout.sideOn) { layout.sideOn = on; lsSet("side.on", on); applyLayout(); }

$("#sideBtn").onclick = () => toggleSide();
$("#sideResizer").addEventListener("pointerdown", (e) => {
  const sx = e.clientX, sw = $(".side").offsetWidth;
  let w = sw;
  dragPointer(e, (ev) => {
    w = sw + ev.clientX - sx;
    $("#view-ex").classList.toggle("side-closing", w < 120);          // dragged almost to zero: on release the menu hides
    layout.side = clamp(w, 170, 560); applyLayout();
  }, () => {
    $("#view-ex").classList.remove("side-closing");
    if (w < 120) { layout.side = sw; toggleSide(false); }
    lsSet("side.w", layout.side);
  });
});
$("#sideResizer").addEventListener("dblclick", () => { layout.side = SIDE_W; lsSet("side.w", SIDE_W); applyLayout(); });
$("#pdfResizer").addEventListener("pointerdown", (e) => {
  const sx = e.clientX, sw = $("#pdfPane").offsetWidth;
  dragPointer(e, (ev) => { layout.pdf = clamp(sw - (ev.clientX - sx), 300, pdfMaxW()); applyLayout(); },
    () => lsSet("pdf.w", layout.pdf));
});
$("#pdfResizer").addEventListener("dblclick", () => { layout.pdf = 0; lsSet("pdf.w", 0); applyLayout(); });
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.code === "KeyB" && current === "ex") { e.preventDefault(); toggleSide(); }
});

/* ── floating windows (player, dictionary, Claude questions): drag by the header, resize by the bottom-right corner ── */
function floatWin(el, key, { defW = 420, minW = 260, maxW = 1400, resizeH = false, minH = 140, at = null } = {}) {
  const st = lsGet("fw." + key, null) || {};
  const fw = el._fw || (el._fw = { st });
  fw.at = at;                      // where to open if the window was never moved (e.g. next to the selected word)
  fw.apply = () => {
    const at = fw.at;
    const vw = document.documentElement.clientWidth, vh = innerHeight;
    const w = clamp(fw.st.w || defW, minW, Math.min(maxW, vw - 16));
    el.style.width = w + "px";
    if (resizeH && fw.st.h) el.style.height = clamp(fw.st.h, minH, vh - 70) + "px";
    const h = el.offsetHeight || 200;
    const x = clamp(fw.st.x ?? (at ? at.x : (vw - w) / 2), 8, vw - w - 8);
    const y = clamp(fw.st.y ?? (at ? at.y : 90), 58, Math.max(58, vh - h - 8));     // keep the whole window on screen
    el.style.left = x + "px"; el.style.top = y + "px";
  };
  if (el._fwBound) { fw.apply(); return fw; }
  el._fwBound = true;
  const save = () => lsSet("fw." + key, fw.st);
  el.addEventListener("pointerdown", (e) => {
    const handle = e.target.closest("[data-drag]");
    if (!handle || e.button !== 0 || e.target.closest("button, select, input, textarea, a, video, audio, [data-say]")) return;
    const sx = e.clientX, sy = e.clientY, ox = el.offsetLeft, oy = el.offsetTop;
    dragPointer(e, (ev) => { fw.st.x = ox + ev.clientX - sx; fw.st.y = oy + ev.clientY - sy; fw.apply(); }, save);
  });
  const grip = $(".fw-resize", el);
  if (grip) grip.addEventListener("pointerdown", (e) => {
    const sx = e.clientX, sy = e.clientY, ow = el.offsetWidth, oh = el.offsetHeight;
    fw.st.x = el.offsetLeft; fw.st.y = el.offsetTop;
    dragPointer(e, (ev) => {
      fw.st.w = ow + ev.clientX - sx;
      if (resizeH) fw.st.h = oh + ev.clientY - sy;
      fw.apply();
    }, save);
  });
  window.addEventListener("resize", () => { if (!el.hidden) fw.apply(); });
  fw.save = save;
  fw.apply();
  return fw;
}

/** Floating card window (dictionary, «Ask Claude», «Claude answers»): created once. */
function fwWindow(id, title, opts = {}) {
  let el = $("#" + id);
  if (!el) {
    el = document.createElement("div");
    el.id = id;
    el.className = "fw";
    el.innerHTML = `<div class="fw-bar" data-drag><span class="fw-title"></span><button type="button" class="fw-btn fw-x" title="Закрыть (Esc)">✕</button></div>
      <div class="fw-body"></div><div class="fw-resize" title="Потяни, чтобы изменить размер"></div>`;
    document.body.appendChild(el);
    $(".fw-x", el).onclick = () => { el.hidden = true; };
  }
  $(".fw-title", el).textContent = title;
  el.hidden = false;
  floatWin(el, id, { defW: 440, resizeH: true, minH: 160, ...opts });
  el.style.zIndex = ++fwZ;
  return $(".fw-body", el);
}
let fwZ = 60;
document.addEventListener("pointerdown", (e) => { const w = e.target.closest(".fw, .player"); if (w) w.style.zIndex = ++fwZ; }, true);
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  const open = $$(".fw:not([hidden])").sort((a, b) => (+b.style.zIndex || 0) - (+a.style.zIndex || 0));
  if (open.length && !$("#ctxMenu:not([hidden])")) open[0].hidden = true;
});

/* ═════════════════ Textbook (PDF next to the exercises) ═════════════════ */

const book = { pdfs: null, key: localStorage.getItem("pdf.book") || "kursbuch", page: +localStorage.getItem("pdf.page") || 1 };
const LESSON_NAME = (k) => /^\d+$/.test(k) ? "Lektion " + k : /^M\d$/.test(k) ? "Modul " + k.slice(1) + " (Wiederholung)" : k;

async function loadPdfs() {
  if (!book.pdfs) book.pdfs = await api.get("/api/pdfs");
  return book.pdfs;
}

async function openPdf(key, page) {
  const pdfs = await loadPdfs();
  if (!pdfs[key] || !pdfs[key].exists) { alert("Файл учебника не найден: " + key); return; }
  if (location.hash.replace("#", "").split("/")[0] !== "ex") location.hash = "#ex";
  book.key = key; book.page = Math.max(1, +page || 1);
  localStorage.setItem("pdf.book", key); localStorage.setItem("pdf.page", book.page);
  $("#pdfPane").hidden = false;
  $("#view-ex").classList.add("with-pdf");
  $("#bookBtn").classList.add("on");
  $("#pdfBook").innerHTML = Object.entries(pdfs).filter(([, v]) => v.exists)
    .map(([k, v]) => `<option value="${k}" ${k === key ? "selected" : ""}>${esc(v.title)}</option>`).join("");
  const lessons = Object.entries(pdfs[key].lessons || {});
  $("#pdfLesson").innerHTML = '<option value="">— урок —</option>' + lessons.map(([k, p]) =>
    `<option value="${p}">${esc(LESSON_NAME(k))} · с. ${p}</option>`).join("");
  $("#pdfLesson").hidden = !lessons.length;
  $("#pdfPage").value = book.page;
  const url = `/pdf/${key}#page=${book.page}`;
  $("#pdfNewWin").href = url;
  // the query parameter forces the iframe to actually go to the new page
  $("#pdfFrame").src = `/pdf/${key}?p=${book.page}#page=${book.page}`;
}

/** Hide the textbook panel. The page stays loaded, so reopening is instant. */
function closePdf() {
  $("#pdfPane").hidden = true;
  $("#view-ex").classList.remove("with-pdf");
  $("#bookBtn").classList.remove("on");
  relayoutHints();
}

$("#bookBtn").onclick = () => {
  if (!$("#pdfPane").hidden) return closePdf();
  if ($("#pdfFrame").src.includes("/pdf/")) {         // already loaded: just show it
    $("#pdfPane").hidden = false; $("#view-ex").classList.add("with-pdf"); $("#bookBtn").classList.add("on");
    if (location.hash.replace("#", "").split("/")[0] !== "ex") location.hash = "#ex";
    return relayoutHints();
  }
  openPdf(book.key, book.page);
};
$("#pdfClose").onclick = closePdf;
$("#pdfBook").onchange = (e) => openPdf(e.target.value, 1);
$("#pdfLesson").onchange = (e) => e.target.value && openPdf(book.key, e.target.value);
$("#pdfPage").onchange = (e) => openPdf(book.key, e.target.value);
$("#pdfPrev").onclick = () => openPdf(book.key, book.page - 1);
$("#pdfNext").onclick = () => openPdf(book.key, book.page + 1);

/** Link like pdf:kursbuch:27 or pdf:arbeitsbuch:L4 → open the textbook. */
async function handlePdfLink(href) {
  const [, key, where = "1"] = href.split(":");
  const pdfs = await loadPdfs();
  const page = /^L/i.test(where) ? pdfs[key]?.lessons?.[where.slice(1)] : where;
  openPdf(key, page || 1);
}

/* ═════════════════ Word pronunciation (🔊) ═════════════════ */

/* Volume (0–100, localStorage vol.say / vol.notify): sliders in «Statistics»; speech also in the context menu. */
const VOL = { say: "🔊 Озвучка слов", notify: "🔔 Уведомления" };
const volGet = (k) => clamp(Math.round(+lsGet("vol." + k, 100)) || 0, 0, 100);
const volHtml = (k, cls = "") => `<input type="range" class="vol ${cls}" data-vol="${k}" min="0" max="100" step="5" value="${volGet(k)}"
  aria-label="${VOL[k]}: громкость"><span class="vol-val" data-vol-val="${k}">${volGet(k)} %</span>`;
/** Bind the volume sliders inside root: moving one syncs all of them, releasing plays a sample (sample = what to say). */
function bindVol(root, sample = () => "Guten Tag") {
  $$("[data-vol]", root).forEach((r) => {
    const k = r.dataset.vol;
    r.addEventListener("input", () => {
      lsSet("vol." + k, +r.value);
      $$(`[data-vol="${k}"]`).forEach((o) => { if (o !== r) o.value = r.value; });
      $$(`[data-vol-val="${k}"]`).forEach((s) => { s.textContent = r.value + " %"; });
      if (k === "say") sayAudio.volume = +r.value / 100;
    });
    r.addEventListener("change", () => {
      if (k === "notify") return chime(true);
      sayLast.t = 0;                                   // the sample always plays at normal speed
      say(sample());
    });
  });
}

const sayAudio = new Audio();
let sayLast = { text: "", t: 0, slow: false };
/** Text to speak: without notes in brackets, «…» and alternatives separated by « / ». */
const sayText = (raw) => String(raw || "").split(/\s+\/\s+/)[0].replace(/\([^)]*\)/g, " ")
  .replace(/…|\.\.\./g, " ").replace(/\s+/g, " ").trim();
/** Speak German. A second click on the same word within 5 s speaks slowly. */
function say(raw) {
  const text = sayText(raw);
  if (!text || !volGet("say")) return;
  if (DEMO) {                        // no server, no /api/tts: use the browser voice right away
    const slow = sayLast.text === text && Date.now() - sayLast.t < 5000 && !sayLast.slow;
    sayLast = { text, t: Date.now(), slow };
    return sayFallback(text, slow);
  }
  sayAudio.volume = volGet("say") / 100;
  const slow = sayLast.text === text && Date.now() - sayLast.t < 5000 && !sayLast.slow;
  sayLast = { text, t: Date.now(), slow };
  sayAudio.src = `/api/tts?q=${encodeURIComponent(text)}${slow ? "&slow=1" : ""}`;
  const my = ++sayN;
  let done = false;
  // a new word goes through Google (up to 8 s on a slow network); after 2.5 s the browser voice speaks instead
  const slowNet = setTimeout(() => { if (!done && my === sayN) { done = true; sayAudio.pause(); sayAudio.removeAttribute("src"); sayFallback(text, slow); } }, 2500);
  sayAudio.play().then(() => { done = true; clearTimeout(slowNet); })
    .catch(() => { clearTimeout(slowNet); if (!done && my === sayN) { done = true; sayFallback(text, slow); } });
}
let sayN = 0;
/** Offline: browser/Windows voice (if a German voice is installed). */
function sayFallback(text, slow) {
  if (!window.speechSynthesis) return setSaveState("⚠ Озвучка недоступна (нет интернета?)", "err");
  const voices = speechSynthesis.getVoices().filter((v) => /^de/i.test(v.lang));
  voices.sort((a, b) => /natural|online|google/i.test(b.name) - /natural|online|google/i.test(a.name));
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "de-DE";
  if (voices[0]) u.voice = voices[0];
  u.rate = slow ? 0.6 : 0.9;
  u.volume = volGet("say") / 100;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}
const SPEAKER = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16 8.5a4.5 4.5 0 0 1 0 7M18.5 6a8 8 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
const sayBtn = (text, label = "") => text ? `<button type="button" class="say" data-say="${esc(text)}" title="Послушать «${esc(sayText(text))}» (ещё раз — медленно)">${SPEAKER}${label ? `<span>${label}</span>` : ""}</button>` : "";
/** Clickable word form: text + what to pronounce. */
const sayPart = (label, text) => `<span class="say-part" data-say="${esc(text)}" title="Послушать «${esc(sayText(text))}»">${label}</span>`;
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-say]");
  if (!b) return;
  e.preventDefault();
  e.stopPropagation();
  say(b.dataset.say);
});

/* ═════════════════ Audio / video ═════════════════ */

const player = { media: null, key: localStorage.getItem("media.key") || "clip", n: +localStorage.getItem("media.n") || 0,
                 rate: localStorage.getItem("media.rate") || "1" };

async function loadMedia() {
  if (!player.media) player.media = await api.get("/api/media");
  return player.media;
}

/** Open the player: collection key (clip, s2cd1…) and track/clip number. */
async function openMedia(key, n, autoplay = true) {
  const media = await loadMedia();
  const coll = media[key];
  if (!coll) { alert("Нет такой подборки: " + key); return; }
  const item = coll.items.find((i) => i.n === +n) || coll.items[0];
  player.key = key; player.n = item.n;
  localStorage.setItem("media.key", key); localStorage.setItem("media.n", item.n);
  $("#player").hidden = false;
  $("#plColl").innerHTML = Object.entries(media).map(([k, v]) =>
    `<option value="${k}" ${k === key ? "selected" : ""}>${esc(v.title)}</option>`).join("");
  $("#plTrack").innerHTML = coll.items.map((i) =>
    `<option value="${i.n}" ${i.n === item.n ? "selected" : ""}>${esc(i.label)}</option>`).join("");
  $("#plTitle").textContent = item.label.startsWith("Track") ? coll.title + " · " + item.label : item.label;
  const tag = item.kind === "video" ? "video" : "audio";
  $("#player").classList.toggle("is-video", tag === "video");
  $("#plBox").innerHTML = `<${tag} controls preload="metadata" src="/media/${key}/${item.n}"></${tag}>`;
  const el = $("#plBox " + tag);
  el.playbackRate = +player.rate;
  el.addEventListener("ratechange", () => { player.rate = String(el.playbackRate); $("#plRate").value = player.rate; localStorage.setItem("media.rate", player.rate); });
  $("#plRate").value = player.rate;
  playerWin();
  el.addEventListener("loadedmetadata", () => playerWin(), { once: true });   // the video got bigger: keep it on screen
  if (autoplay) el.play().catch(() => {});
}

/** The player is a floating window: drag by the header, resize by the bottom-right corner, ⤢ toggles full screen. */
const playerWin = () => floatWin($("#player"), "player", { defW: 460, minW: 300, at: { x: 18, y: innerHeight - 250 } });
$("#plSize").onclick = () => {
  const fw = playerWin(), vw = document.documentElement.clientWidth;
  if (fw.st.max) { Object.assign(fw.st, fw.st.max); delete fw.st.max; }
  else { fw.st.max = { x: fw.st.x, y: fw.st.y, w: fw.st.w }; Object.assign(fw.st, { w: vw - 40, x: 20, y: 62 }); }
  $("#plSize").textContent = fw.st.max ? "🗗" : "⤢";
  fw.apply(); fw.save();
};

function stepMedia(d) {
  const items = player.media?.[player.key]?.items || [];
  const i = items.findIndex((x) => x.n === player.n);
  if (items[i + d]) openMedia(player.key, items[i + d].n);
}

function closeMedia() {
  $("#plBox").innerHTML = "";
  $("#player").hidden = true;
}

$("#mediaBtn").onclick = () => ($("#player").hidden ? openMedia(player.key, player.n, false) : closeMedia());
$("#plClose").onclick = closeMedia;
$("#plColl").onchange = (e) => openMedia(e.target.value, 0, false);
$("#plTrack").onchange = (e) => openMedia(player.key, e.target.value);
$("#plPrev").onclick = () => stepMedia(-1);
$("#plNext").onclick = () => stepMedia(1);
$("#plBack").onclick = () => { const el = $("#plBox audio, #plBox video"); if (el) el.currentTime = Math.max(0, el.currentTime - 5); };
$("#plRate").onchange = (e) => { const el = $("#plBox audio, #plBox video"); player.rate = e.target.value;
  localStorage.setItem("media.rate", player.rate); if (el) el.playbackRate = +player.rate; };

/** Link like media:clip:4 or media:s2cd1:12 → open the player. */
function handleMediaLink(href) {
  const [, key, n = "0"] = href.split(":");
  openMedia(key, n);
}

/** «🎬 Clip N» buttons in workbook chapters are shown only if the clip exists. */
async function markClips() {
  const media = await loadMedia().catch(() => ({}));
  const have = new Set((media.clip?.items || []).map((i) => i.n));
  $$("#doc [data-clip]").forEach((b) => (b.hidden = !have.has(+b.dataset.clip)));
}

/* ═════════════════ Navigation ═════════════════ */

const views = { ex: initEx, vocab: initVocab, wb: initWb, stats: initStats };
let current = null;
function route() {
  const tab = (location.hash.replace("#", "") || localStorage.getItem("tab") || "ex").split("/")[0];
  const t = views[tab] ? tab : "ex";
  localStorage.setItem("tab", t);
  $$(".tabs a").forEach((a) => a.classList.toggle("active", a.dataset.tab === t));
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + t));
  $("#sideBtn").hidden = t !== "ex";
  if (current !== t) { current = t; clearHints(); viewReady = Promise.resolve(views[t]()).catch(() => {}); }
}
let viewReady = Promise.resolve();
/** Open a review from any tab: wait for «Exercises» first, otherwise loading them overwrites the review. */
async function showReview(id) {
  if (current !== "ex") { location.hash = "#ex"; route(); await viewReady; }
  return openReview(id);
}
window.addEventListener("hashchange", route);

/* ═════════════════ Exercises ═════════════════ */

const ex = { files: [], fileId: null, data: null, chapters: [], chapter: 0, pending: {}, timer: null,
  reviews: [], job: null, review: null, polling: false };

// hidden from the menu: the old standalone workbook (now inside Tag) and the initial diagnosis
const HIDDEN_FILE = /^arbeitsbuch\.md$|Diagnose/i;

async function initEx() {
  ex.files = await api.get("/api/files");
  const saved = localStorage.getItem("ex.file");
  const ids = ex.files.map((f) => f.id).filter((x) => !HIDDEN_FILE.test(x));
  const firstTag = ids.filter((x) => /^Tag\d+\.md$/i.test(x)).sort().pop();
  await loadReviews();
  await openFile(ids.includes(saved) ? saved : firstTag || ids[0], true);
  if (ex.job?.running) pollReview();
}

/** Files: unfinished on top, completed ones under «Выполненные ▾» (the open file is always visible). */
function renderFileList() {
  const tot = (f) => f.ex_total ?? f.blanks, dn = (f) => f.ex_done ?? f.filled;
  const isDone = (f) => tot(f) && dn(f) >= tot(f);
  const row = (f) => `<div class="item ${f.id === ex.fileId ? "active" : ""} ${isDone(f) ? "done" : ""}" data-file="${esc(f.id)}">
      <span>${esc(f.id.replace(/\.md$/, ""))}</span><span class="cnt" title="заданий выполнено / всего">${dn(f)}/${tot(f)}</span></div>`;
  const files = ex.files.filter((f) => (f.blanks > 0 && !HIDDEN_FILE.test(f.id)) || f.id === ex.fileId);
  const done = files.filter((f) => isDone(f) && f.id !== ex.fileId);
  const open = lsGet("side.doneOpen", false);
  $("#fileList").innerHTML = files.filter((f) => !done.includes(f)).map(row).join("") + (done.length ? `
    <button type="button" class="done-toggle ${open ? "open" : ""}" id="doneToggle">Выполненные (${done.length}) <span class="chev">▾</span></button>
    <div class="done-list" ${open ? "" : "hidden"}>${done.map(row).join("")}</div>` : "");
  $$("#fileList .item").forEach((el) => el.addEventListener("click", () => openFile(el.dataset.file)));
  const t = $("#doneToggle");
  if (t) t.onclick = () => { lsSet("side.doneOpen", !open); renderFileList(); };
  renderReviewList();
}

function splitChapters(text) {
  const lines = text.split("\n");
  const ch = [];
  let fence = false, start = 0, title = "Введение";
  lines.forEach((l, i) => {
    if (/^\s*```/.test(l)) fence = !fence;
    if (!fence && /^# /.test(l)) {
      if (i > start && lines.slice(start, i).some((x) => x.trim())) ch.push({ title, start, end: i });
      start = i; title = l.replace(/^#\s+/, "").replace(/<!--[\s\S]*?-->/g, "").replace(/[*`_\\]/g, "").trim();
    }
  });
  ch.push({ title, start, end: lines.length });
  return ch;
}

async function openFile(id, restoreChapter = false) {
  await flushSave();
  ex.review = null;
  ex.fileId = id;
  localStorage.setItem("ex.file", id);
  [ex.data] = await Promise.all([api.get("/api/file?id=" + encodeURIComponent(id)), loadAsks(id)]);
  ex.chapters = splitChapters(ex.data.text);
  const savedCh = parseInt(localStorage.getItem("ex.ch." + id) || "0", 10);
  ex.chapter = restoreChapter || savedCh ? Math.min(savedCh, ex.chapters.length - 1) : 0;
  renderFileList();
  renderChapter();
}

// Task counter: a task is a block under a heading (# / ## / ###) with fields (b.seg from the server, as for % in reports);
// it is done when completely filled. A group of checkboxes (multiple choice) is one answer; one ticked box is enough.
function taskCounts(bl) {
  const tasks = {};
  bl.forEach((b) => {
    const v = ex.data.answers[b.key]?.v;
    const done = v !== undefined && v !== null && String(v).trim() !== "" && v !== false;
    const t = b.task || b.key;
    tasks[t] = tasks[t] || done;
  });
  const segs = {};
  bl.forEach((b) => {
    const sg = b.seg ?? (b.task || b.key);
    segs[sg] = (segs[sg] ?? true) && tasks[b.task || b.key];
  });
  const vals = Object.values(segs);
  // which tasks are unfinished and where their empty fields are, so that «7/8» is not a mystery
  const todo = [];
  for (const sg of Object.keys(segs)) {
    if (segs[sg]) continue;
    const empty = bl.filter((b) => String(b.seg ?? (b.task || b.key)) === sg && !tasks[b.task || b.key]);
    const meta = (ex.data.segs || []).find((s) => String(s.idx) === sg);
    todo.push({ title: (meta?.title || "задание").replace(/\s*(📖|🧠)\s*/gu, " ").trim(), empty });
  }
  return { total: vals.length, filled: vals.filter(Boolean).length, todo };
}

const todoText = (todo) => todo.map((t) => `«${t.title}» — пустых полей: ${new Set(t.empty.map((b) => b.task || b.key)).size}`).join("\n");

/** Jump to the first empty field of unfinished tasks and highlight all empty fields in them. */
async function showTodo(todo) {
  const empty = todo.flatMap((t) => t.empty);
  if (!empty.length) return;
  const first = empty.reduce((a, b) => (b.line < a.line ? b : a));
  const ci = ex.chapters.findIndex((c) => first.line >= c.start && first.line < c.end);
  if (ci >= 0 && ci !== ex.chapter) await gotoChapter(ci);
  const keys = new Set(empty.map((b) => b.key));
  const els = $$("#doc .blank").filter((el) => keys.has(el.dataset.k));
  els.forEach((el) => { el.classList.remove("todo-flash"); void el.offsetWidth; el.classList.add("todo-flash"); });
  const el = els.find((x) => x.dataset.k === first.key) || els[0];
  if (el) { el.scrollIntoView({ block: "center", behavior: "smooth" }); el.focus({ preventScroll: true }); }
}

function chapterCounts(c) {
  return taskCounts(ex.data.blanks.filter((b) => b.line >= c.start && b.line < c.end));
}

/** Short chapter name for the menu: no «(≈ 15 мин, …)», no tail after « — » / «:» / «« », at most two « · » parts. */
function shortTitle(t) {
  let s = t.replace(/\s*\([^)]*\)/g, "").split(/\s+—\s+|\s*«/)[0];
  const colon = s.indexOf(":");
  if (colon >= 4) s = s.slice(0, colon);
  return s.split(/\s+·\s+/).slice(0, 2).join(" · ").trim() || t;
}

function renderChapterList() {
  $("#chapterList").innerHTML = ex.chapters.map((c, i) => {
    const n = chapterCounts(c);
    const left = n.total && n.filled < n.total && n.filled > 0;  // started but not finished: say what is missing
    return `<div class="item ${i === ex.chapter ? "active" : ""} ${n.total && n.filled >= n.total ? "done" : ""}" data-ch="${i}" title="${esc(c.title)}">
      <span class="name">${esc(shortTitle(c.title))}</span>${n.total ? `<span class="cnt ${left ? "todo" : ""}" ${left
        ? `title="${esc("Не до конца:\n" + todoText(n.todo) + "\n\nКлик — к пустому полю")}"` : ""}>${n.filled}/${n.total}</span>` : ""}</div>`;
  }).join("");
  $$("#chapterList .item").forEach((el) => el.addEventListener("click", (e) => {
    const ch = ex.chapters[+el.dataset.ch];
    if (e.target.closest(".cnt.todo")) return showTodo(chapterCounts(ch).todo);
    gotoChapter(+el.dataset.ch);
  }));
}

async function gotoChapter(i) {
  await flushSave();
  ex.chapter = i;
  localStorage.setItem("ex.ch." + ex.fileId, i);
  renderChapter();
  window.scrollTo(0, 0);
}

function renderChapter() {
  const c = ex.chapters[ex.chapter];
  const lines = ex.data.text.split("\n");
  const blanks = ex.data.blanks.filter((b) => b.line >= c.start && b.line < c.end);
  const byLine = {};
  blanks.forEach((b, idx) => { b.idx = idx; (byLine[b.line] ||= []).push(b); });
  for (const ln in byLine) {
    let line = lines[ln];
    // a trailing «→» only marks a field in the markup; it is not shown on the page
    if (byLine[ln].some((b) => b.kind === "text") && /→\s*$/.test(line)) line = line.replace(/\s*→\s*$/, "");
    // server field positions are in code points, JS strings are UTF-16: emoji like 🔁 📖 take 2 units
    let cps = Array.from(line);
    for (const b of byLine[ln].slice().sort((a, z) => z.start - a.start)) {
      const tok = "\uE000" + b.idx + "\uE001";
      const pre = cps.slice(0, b.start).join("");
      cps = Array.from(b.kind === "line" ? pre.replace(/\s+$/, "") : pre).concat([tok], cps.slice(b.end));
    }
    lines[ln] = cps.join("");
  }
  // tasks (blocks under a heading with fields): 📖 / 🧠 frame and a comment field after each one
  const segs = (ex.data.segs || []).filter((s) => s.start >= c.start && s.start < c.end);
  const segStart = {}, segEnd = {};
  segs.forEach((s) => { (segStart[s.start] ||= []).push(s); (segEnd[Math.min(s.end, c.end) - 1] ||= []).push(s); });
  const src = [];
  for (let i = c.start; i < c.end; i++) {
    let line = lines[i];
    for (const s of segStart[i] || []) {
      s.mark = taskMark(s.raw);
      src.push("", "\uE020" + s.idx + "\uE021", "");
      if (s.mark && /^#{1,6}\s/.test(line)) line = line.replace(/\s*(📖|🧠)\s*/u, " ").replace(/\s+$/, "");
    }
    src.push(line);
    for (const s of segEnd[i] || []) src.push("", "\uE022" + s.idx + "\uE023", "");
  }
  // <!-- pts:N --> is the hidden task weight for % in reports (server.py: task_points); not shown on the page
  let html = renderMd(src.join("\n").replace(/<!--[\s\S]*?-->/g, ""));
  html = html.replace(/\uE000(\d+)\uE001/g, (m, i) => blankHtml(blanks[+i]));
  const segBy = Object.fromEntries(segs.map((s) => [s.idx, s]));
  html = html.replace(/<p>\uE020(\d+)\uE021<\/p>/g, (m, i) => taskOpenHtml(segBy[i]))
    .replace(/<p>\uE022(\d+)\uE023<\/p>/g, (m, i) => commentBoxHtml(segBy[i]) + "</section>");
  const isFix = c.title.startsWith("🛠");
  if (isFix) html = hintsBarHtml() + addHints(html);
  html += reviewBlockFor(ex.chapter);
  const prev = ex.chapter > 0 ? `<button class="btn ghost" data-go="${ex.chapter - 1}">← ${esc(ex.chapters[ex.chapter - 1].title)}</button>` : "<span></span>";
  const next = ex.chapter < ex.chapters.length - 1 ? `<button class="btn" data-go="${ex.chapter + 1}">${esc(ex.chapters[ex.chapter + 1].title)} →</button>` : "";
  // workbook chapters get «this Lektion in the PDF» buttons
  let bookLinks = "";
  const lm = ex.fileId === "arbeitsbuch.md" && c.title.match(/^(Lektion|Modul)\s+(\d+)/);
  if (lm) {
    const key = lm[1] === "Lektion" ? lm[2] : "M" + lm[2];
    bookLinks = `<div class="book-links">
      <button class="book-link" data-pdf="pdf:arbeitsbuch:L${key}">📄 Arbeitsbuch PDF — картинки к упражнениям</button>
      <button class="book-link" data-pdf="pdf:kursbuch:L${key}">📘 Kursbuch — ${lm[1]} ${lm[2]}</button>
      ${lm[1] === "Lektion" ? `<button class="book-link" data-clip="${lm[2]}" data-media="media:clip:${lm[2]}" hidden>🎬 Видеоклип ${lm[2]}</button>` : ""}</div>`;
  }
  $("#doc").innerHTML = bookLinks + html + `<div class="nav-chapters">${prev}${next}</div>`;
  $$("#doc [data-pdf]").forEach((b) => b.addEventListener("click", () => handlePdfLink(b.dataset.pdf)));
  $$("#doc [data-media]").forEach((b) => b.addEventListener("click", () => handleMediaLink(b.dataset.media)));
  markClips();
  $$("#doc [data-go]").forEach((b) => b.addEventListener("click", () => gotoChapter(+b.dataset.go)));
  bindDocLinks();
  bindHints();
  bindReviewButtons();
  bindComments();
  $$("#doc .blank").forEach((el) => {
    const handler = () => {
      const v = el.type === "checkbox" ? el.checked : el.value;
      ex.data.answers[el.dataset.k] = { v };
      if (el.tagName === "INPUT" && el.type !== "checkbox") autosize(el);
      el.classList.toggle("filled", el.type !== "checkbox" && v !== "");
      updateTaskState(el);
      queueSave(el.dataset.k, v);
    };
    el.addEventListener(el.type === "checkbox" ? "change" : "input", handler);
    if (el.tagName === "INPUT" && el.type !== "checkbox") autosize(el);
  });
  renderChapterList();
}

/* ── Task frame: 📖 (dictionary / rules allowed, green) or 🧠 (no help, red) ── */
const taskMark = (raw) => { const m = String(raw || "").match(/📖|🧠/u); return m ? (m[0] === "📖" ? "open" : "closed") : ""; };
const TASK_TAG = { open: "📖 можно со словарём и правилами", closed: "🧠 без словаря и без подсказок" };
const taskOpenHtml = (s) => {
  if (!s) return "<section>";
  const st = segState(s.idx);
  return `<section class="task ${s.mark ? "task-" + s.mark : "task-plain"}${st.done ? " task-complete" : ""}" data-seg="${s.idx}">` +
    taskStateHtml(st) + (s.mark ? `<span class="task-tag">${TASK_TAG[s.mark]}</span>` : "");
};

/** How filled one task is: answers counted as in the chapter counter (a checkbox group is one answer). */
function segState(idx) {
  const units = {};
  ex.data.blanks.filter((b) => b.seg === idx).forEach((b) => {
    const v = ex.data.answers[b.key]?.v;
    const done = v !== undefined && v !== null && String(v).trim() !== "" && v !== false;
    const u = b.task || b.key;
    units[u] = units[u] || done;
  });
  const vals = Object.values(units);
  const filled = vals.filter(Boolean).length;
  return { total: vals.length, filled, done: vals.length > 0 && filled === vals.length };
}

const taskStateHtml = (st) => `<span class="task-state ${st.done ? "done" : st.filled ? "part" : ""}" title="${st.done
  ? "Задание заполнено целиком" : `Заполнено ответов: ${st.filled} из ${st.total}`}">${st.done ? "✓ заполнено" : `${st.filled}/${st.total}`}</span>`;

function updateTaskState(el) {
  const sec = el.closest("section.task[data-seg]");
  if (!sec) return;
  const st = segState(+sec.dataset.seg);
  sec.classList.toggle("task-complete", st.done);
  const badge = sec.querySelector(":scope > .task-state");
  if (badge) badge.outerHTML = taskStateHtml(st);
}

/* ── 💬 Task comment: «› Claude» answers right under the task; without the button the answer goes into the part's review ── */
const asks = { items: [], drafts: {}, timers: {}, polling: false };

async function loadAsks(fid) {
  const r = await api.get("/api/asks?file=" + encodeURIComponent(fid)).catch(() => null);
  asks.items = r?.items || [];
  asks.drafts = r?.drafts || {};
  if (asks.items.some((i) => i.status === "pending")) pollAsks();
}

function commentBoxHtml(s) {
  if (!s) return "";
  return `<div class="tc" data-ck="${esc(s.key)}">${commentThreadHtml(s.key)}${commentNewHtml(s.key)}</div>`;
}

const reviewTitle = (rid) => reviewLabel(rid || "");
function askAnswerHtml(it) {
  if (it.status === "pending") return `<div class="tc-a pending"><span class="tc-lbl">Ответ Claude:</span> <span class="dots">⏳ Claude думает…</span></div>`;
  if (it.status === "review") {
    const has = ex.reviews.some((r) => r.id === it.rid);
    return `<div class="tc-a review"><span class="tc-lbl">Ответ Claude:</span> ${has
      ? `📝 в разборе «${esc(reviewTitle(it.rid))}» <button class="btn small ghost" data-open-review="${esc(it.rid)}">Открыть разбор</button>`
      : "📝 будет в разборе — Claude сейчас проверяет эту часть"}</div>`;
  }
  return `<div class="tc-a ${it.status === "error" ? "err" : ""}"><span class="tc-lbl">Ответ Claude:</span><div class="md">${renderMd(it.a || "")}</div></div>`;
}

function commentThreadHtml(key) {
  const items = asks.items.filter((i) => i.key === key);
  if (!items.length) return "";
  return `<div class="tc-thread">${items.map((it) => `<div class="tc-item" data-ask="${it.id}">
    <div class="tc-q"><span class="tc-lbl">💬 Твой комментарий · ${esc(it.at.slice(8, 10) + "." + it.at.slice(5, 7) + " " + it.at.slice(11, 16))}</span><div class="tc-qtext">${esc(it.q)}</div></div>
    ${askAnswerHtml(it)}</div>`).join("")}</div>`;
}

function commentNewHtml(key) {
  const d = asks.drafts[key] || "";
  return `<div class="tc-new ${d.trim() ? "has" : ""}">
    <textarea class="tc-input" rows="1" placeholder="💬 Вопрос или комментарий к заданию…" spellcheck="true">${esc(d)}</textarea>
    <button type="button" class="btn small claude-btn" data-ask-send title="Спросить Claude сейчас — ответ появится здесь же">› Claude</button>
    <div class="tc-note">Отправь «› Claude» — ответ придёт сюда. Или просто оставь: Claude ответит в разборе после «✅ Готово — проверить…».</div>
  </div>`;
}

function growArea(t) { t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight + 2, 320) + "px"; }

function bindComments(root = $("#doc")) {
  $$(".tc", root).forEach((box) => {
    const key = box.dataset.ck, t = $(".tc-input", box), b = $("[data-ask-send]", box);
    if (!t) return;
    growArea(t);
    t.addEventListener("input", () => {
      growArea(t);
      asks.drafts[key] = t.value;
      t.parentElement.classList.toggle("has", !!t.value.trim());
      clearTimeout(asks.timers[key]);
      asks.timers[key] = setTimeout(() => saveDraft(key), 600);
    });
    t.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); sendComment(key); } });
    b.addEventListener("click", () => sendComment(key));
  });
  $$(".tc [data-open-review]", root).forEach((b) => b.addEventListener("click", () => openReview(b.dataset.openReview)));
}

function saveDraft(key) {
  clearTimeout(asks.timers[key]);
  delete asks.timers[key];
  return api.post("/api/asks/draft", { file: ex.fileId, key, text: asks.drafts[key] || "" })
    .catch(() => setSaveState("⚠ Комментарий не сохранён — сервер запущен?", "err"));
}
const flushDrafts = () => Promise.all(Object.keys(asks.timers).map(saveDraft));

async function sendComment(key) {
  const q = (asks.drafts[key] || "").trim();
  if (!q) return;
  await flushSave();
  const r = await api.post("/api/asks", { src: "task", file: ex.fileId, key, q });
  if (r.error) { toast("⚠ " + r.error); return; }
  clearTimeout(asks.timers[key]); delete asks.timers[key];
  asks.drafts[key] = "";
  asks.items.push(r);
  rerenderComment(key, true);
  pollAsks();
}

function rerenderComment(key, focus = false) {
  const box = $(`#doc .tc[data-ck="${CSS.escape(key)}"]`);
  if (!box) return;
  const keepDraft = $(".tc-input", box)?.value ?? asks.drafts[key] ?? "";
  box.outerHTML = commentBoxHtml({ key });
  const nb = $(`#doc .tc[data-ck="${CSS.escape(key)}"]`);
  const t = $(".tc-input", nb);
  if (t && keepDraft && keepDraft !== t.value && asks.drafts[key]) t.value = keepDraft;
  bindComments(nb.parentElement);
  if (focus) t?.focus();
  relayoutHints();
}

/** Wait for Claude answers (task comments, questions about a selection): one shared poll. */
async function pollAsks() {
  if (asks.polling) return;
  asks.polling = true;
  try {
    for (;;) {
      const pending = [...asks.items, ...askWin.items, ...answersWin.items].filter((i) => i.status === "pending");
      if (!pending.length) break;
      await new Promise((r) => setTimeout(r, 3000));
      const ids = [...new Set(pending.map((i) => i.id))];
      const r = await api.get("/api/asks?ids=" + ids.join(",")).catch(() => null);
      if (!r) continue;
      for (const fresh of r.items) {
        if (fresh.status === "pending") continue;
        for (const list of [asks.items, askWin.items, answersWin.items])
          list.filter((i) => i.id === fresh.id).forEach((i) => Object.assign(i, fresh));
        if (fresh.src === "task" && fresh.file === ex.fileId) rerenderComment(fresh.key);
        if (fresh.src === "sel") { renderAskWin(); renderAnswersWin(); }
      }
    }
  } finally { asks.polling = false; }
}

/** Links in #doc: pdf:/media: open the textbook or player, an exercise file name opens it, http opens a new tab. */
function bindDocLinks() {
  $$("#doc a[data-link]").forEach((a) => a.addEventListener("click", (e) => {
    const target = decodeURIComponent(a.dataset.link.split(/[\\/]/).pop());
    if (a.dataset.link.startsWith("pdf:")) { e.preventDefault(); handlePdfLink(a.dataset.link); }
    else if (a.dataset.link.startsWith("media:")) { e.preventDefault(); handleMediaLink(a.dataset.link); }
    else if (ex.files.some((f) => f.id === target)) { e.preventDefault(); openFile(target); }
    else if (ex.reviews.some((r) => r.id + ".md" === target)) { e.preventDefault(); openReview(target.replace(/\.md$/, "")); }
    else if (!/^https?:/.test(a.dataset.link)) e.preventDefault();
    else a.target = "_blank";
  }));
}

/* ── 💬 Claude hints in «🛠 error work»: *(…)* becomes a 💬 icon that opens a bubble on click ──
   Bubbles live in a separate layer above the page, over the task line (or below it near the top of the screen),
   with a tail pointing to the icon. One is open at a time (the «show all» button opens all). While typing,
   bubbles are moved, not recreated, so they do not flicker. */
const hintsOpen = () => localStorage.getItem("hints.open") === "1";
const addHints = (html) => html.replace(/<em>\(([\s\S]*?)\)<\/em>/g, (m, t) =>
  `<span class="hint ${hintsOpen() ? "open" : ""}"><button type="button" class="hint-btn" title="Подсказка Claude — показать/скрыть">💬</button><span class="hint-pop">${t}</span></span>`);
const hintsBarHtml = () => `<div class="hints-bar"><button type="button" class="btn ghost small" id="hintsAll">${hintsOpen() ? "💬 Скрыть все подсказки" : "💬 Показать все подсказки"}</button>
  <span class="muted">Сначала попробуй сам — подсказка открывается по 💬 у задания.</span></div>`;

function hintLayer() {
  let l = $("#hintLayer");
  if (!l) { l = document.createElement("div"); l.id = "hintLayer"; document.body.appendChild(l); }
  return l;
}
let hintFloats = new Map();                                  // .hint → its bubble in #hintLayer
const clearHints = () => { const l = $("#hintLayer"); if (l) l.innerHTML = ""; hintFloats = new Map(); };

/** Position open bubbles (after a click, input or resize): new ones are created, existing ones moved. */
function layoutHints() {
  const layer = hintLayer();
  const open = current === "ex" ? $$("#doc .hint.open") : [];
  for (const [h, el] of hintFloats) if (!open.includes(h)) { el.remove(); hintFloats.delete(h); }
  if (!open.length) return;
  const pdf = $("#pdfPane");
  const limit = pdf && !pdf.hidden ? pdf.getBoundingClientRect().left : document.documentElement.clientWidth;
  const sx = window.scrollX, sy = window.scrollY, headerH = $(".top").offsetHeight;
  const w = Math.min(360, limit - 16);
  for (const h of open) {
    let el = hintFloats.get(h);
    if (!el) {
      el = document.createElement("div");
      el.className = "hint-float";
      el.innerHTML = `<button type="button" class="hint-x" title="Скрыть">✕</button>${$(".hint-pop", h).innerHTML}`;
      $(".hint-x", el).onclick = () => { h.classList.remove("open"); layoutHints(); };
      layer.appendChild(el);
      hintFloats.set(h, el);
    }
    if (el.style.width !== w + "px") el.style.width = w + "px";
    const btn = $(".hint-btn", h).getBoundingClientRect();
    const left = Math.max(8 + sx, Math.min(btn.left + sx - 24, limit + sx - w - 8));
    const hgt = el.offsetHeight;
    const above = btn.top - hgt - 10 > headerH + 4;
    el.classList.toggle("above", above);
    el.classList.toggle("below", !above);
    el.style.left = left + "px";
    el.style.top = (above ? btn.top + sy - hgt - 10 : btn.bottom + sy + 10) + "px";
    el.style.setProperty("--arrow-x", Math.max(12, btn.left + sx + btn.width / 2 - left - 6) + "px");
  }
}

function bindHints() {
  clearHints();
  $$("#doc .hint-btn").forEach((b) => b.addEventListener("click", () => {
    const h = b.parentElement, opening = !h.classList.contains("open");
    if (opening) $$("#doc .hint.open").forEach((o) => o.classList.toggle("open", false));   // only one open
    h.classList.toggle("open", opening);
    layoutHints();
  }));
  const all = $("#hintsAll");
  if (all) all.onclick = () => {
    const open = !hintsOpen();
    localStorage.setItem("hints.open", open ? "1" : "0");
    $$("#doc .hint").forEach((h) => h.classList.toggle("open", open));
    all.textContent = open ? "💬 Скрыть все подсказки" : "💬 Показать все подсказки";
    layoutHints();
  };
  if ($("#doc .hint.open")) requestAnimationFrame(layoutHints);
}
let hintRaf = 0;
const relayoutHints = () => { if (!$("#doc .hint.open")) return; cancelAnimationFrame(hintRaf); hintRaf = requestAnimationFrame(layoutHints); };
window.addEventListener("resize", relayoutHints);
document.addEventListener("input", relayoutHints);          // the field grows while typing, lines move
new ResizeObserver(relayoutHints).observe($("#doc"));

/* ── «Done» / «Review»: Claude Code checks in the background, the review goes to reviews/ ── */
// Parts of a Tag (as PARTS / part_of in server.py): each has its own check button and review <TagNN>_<key>.md
const PARTS = { warm: "Разминка", fix_am: "Утренняя работа над ошибками", p1: "Подход 1", p2: "Подход 2", ab: "Arbeitsbuch", other: "Другие задания" };
const PART_PREFIX = [["🛠", "fix_pm"], ["🔁", "fix_am"], ["🧩", "warm"], ["🔹", "p1"], ["🔸", "p2"], ["📒", "ab"]];
const partOf = (title) => (PART_PREFIX.find(([p]) => title.trimStart().startsWith(p)) || [, "other"])[1];
const reviewIdOf = (fid, kind) => fid.replace(/\.md$/, "") + (kind === "fix" ? "_fix" : kind.startsWith("part:") ? "_" + kind.slice(5) : "");
const reviewSrc = (id) => id.replace(/_(fix|warm|fix_am|p1|p2|ab|other)$/, "") + ".md";
const reviewLabel = (id) => id.replace(/_(warm|fix_am|p1|p2|ab|other)$/, (m, k) => " · " + PARTS[k]).replace(/_fix$/, " · 🛠").replace(/_Quiz/, " · Quiz");
const KIND_WHAT = { tag: "весь Tag", quiz: "мини-тест", fix: "работу над ошибками" };
const kindWhat = (kind) => (kind.startsWith("part:") ? `часть «${PARTS[kind.slice(5)]}»` : KIND_WHAT[kind]);
/** Chapters of the file with fields, grouped by part: {key: [chapter indexes]} (without 🛠). */
function chapterParts() {
  const out = {};
  ex.chapters.forEach((c, i) => {
    if (c.title.startsWith("🛠") || !ex.data.blanks.some((b) => b.line >= c.start && b.line < c.end)) return;
    (out[partOf(c.title)] ||= []).push(i);
  });
  return out;
}

async function loadReviews() {
  const r = await api.get("/api/review").catch(() => null);
  if (!r) return;
  ex.reviews = r.reviews; ex.job = r.job; ex.cli = r.cli;
  renderReviewState();
}

/** Reviews only for the open file (Tag03 → Tag03, Tag03 · Подход 1, Tag03 · 🛠 …). */
function renderReviewList() {
  const mine = ex.reviews.filter((r) => reviewSrc(r.id) === ex.fileId);
  $("#reviewLabel").hidden = !mine.length;
  $("#reviewList").innerHTML = mine.slice().reverse().map((r) => `<div class="item ${ex.review === r.id ? "active" : ""}" data-review="${esc(r.id)}" title="${esc(r.title)}">
    <span>${esc(reviewLabel(r.id))}</span><span class="cnt">${r.questions ? `❓ ${r.questions}` : ""}</span></div>`).join("");
  $$("#reviewList .item").forEach((el) => el.addEventListener("click", () => openReview(el.dataset.review)));
}

function renderReviewState() {
  const el = $("#reviewState"), j = ex.job;
  el.hidden = !j?.running;
  if (j?.running) el.textContent = j.kind === "answers" ? `⏳ Claude учитывает твои ответы: ${reviewLabel(j.id)}… (с ${j.started.slice(11, 16)})`
    : `⏳ Claude проверяет ${reviewLabel(j.id)}… (с ${j.started.slice(11, 16)})`;
}

/** Check buttons: Tag at the end of each part (the last one can also submit the whole Tag if other parts are
 *  unchecked), Quiz at the end of the last chapter, 🛠 gets «🔍 Разобрать». */
function reviewBlockFor(chIdx) {
  if (!ex.fileId || ex.data?.external) return "";
  const isTag = /^Tag\d+\.md$/.test(ex.fileId), isQuiz = /Quiz/.test(ex.fileId);
  if (!isTag && !isQuiz) return "";
  const title = ex.chapters[chIdx].title;
  if (title.startsWith("🛠")) return isTag ? reviewBox("fix") : "";
  const lastWork = ex.chapters.map((c, i) => (c.title.startsWith("🛠") ? -1 : i)).filter((i) => i >= 0).pop();
  if (isQuiz) return chIdx === lastWork ? reviewBox("quiz") : "";
  const parts = chapterParts();
  const key = Object.keys(parts).find((k) => parts[k][parts[k].length - 1] === chIdx);
  if (!key) return "";
  const full = ex.reviews.find((r) => r.id === reviewIdOf(ex.fileId, "tag"));
  let html = reviewBox("part:" + key, full);
  // last part of the file: if the others are unchecked, everything can be submitted at once
  const lastKey = Object.keys(parts).sort((a, b) => parts[a].at(-1) - parts[b].at(-1)).pop();
  const left = Object.keys(parts).filter((k) => k !== key && !ex.reviews.some((r) => r.id === reviewIdOf(ex.fileId, "part:" + k)));
  if (key === lastKey && left.length && !full && !(ex.job?.running))
    html += `<div class="review-box"><button class="btn ghost" data-send="tag" ${ex.cli === false ? "disabled" : ""}>✅ Сдать весь Tag</button></div>`;
  return html;
}

function reviewBox(kind, fallback) {
  const rid = reviewIdOf(ex.fileId, kind), j = ex.job, rev = ex.reviews.find((r) => r.id === rid) || fallback;
  const what = kindWhat(kind);
  if (j?.running && j.id === rid && j.kind !== "answers")
    return `<div class="review-box running">⏳ Claude проверяет ${what} (начал в ${j.started.slice(11, 16)}). Обычно это 5–15 минут — можно заниматься дальше, разбор появится слева в «📝 Разборы».</div>`;
  const busy = j?.running ? ` <span class="muted">Сейчас Claude ${j.kind === "answers" ? "учитывает ответы" : "проверяет"} ${esc(reviewLabel(j.id))} — дождись.</span>` : "";
  const dis = j?.running || ex.cli === false ? "disabled" : "";
  const noCli = ex.cli === false ? ` <span class="muted">Не найден Claude Code (команда claude) — напиши в чат.</span>` : "";
  if (rev)
    return `<div class="review-box done">📝 Разбор готов${rev.questions ? ` · ❓ вопросов к тебе: ${rev.questions}` : ""}.
      <button class="btn primary" data-open-review="${rev.id}">Открыть разбор</button>
      <button class="btn ghost" data-send="${kind}" ${dis}>Отправить ещё раз</button>${busy}${noCli}</div>`;
  const label = kind === "fix" ? "🔍 Разобрать работу над ошибками" : kind.startsWith("part:") ? `✅ Готово — проверить «${PARTS[kind.slice(5)]}»` : "✅ Готово — отправить на проверку";
  return `<div class="review-box"><button class="btn primary" data-send="${kind}" ${dis}>${label}</button>${busy}${noCli}</div>`;
}

function bindReviewButtons() {
  $$("#doc [data-send]").forEach((b) => b.addEventListener("click", () => sendReview(b.dataset.send)));
  $$("#doc [data-open-review]").forEach((b) => b.addEventListener("click", () => openReview(b.dataset.openReview)));
}

async function sendReview(kind) {
  await flushSave();
  const chs = ex.chapters.filter((c) => (kind.startsWith("part:") ? !c.title.startsWith("🛠") && partOf(c.title) === kind.slice(5)
    : c.title.startsWith("🛠") === (kind === "fix")));
  const n = taskCounts(ex.data.blanks.filter((b) => chs.some((c) => b.line >= c.start && b.line < c.end)));
  const name = reviewLabel(reviewIdOf(ex.fileId, kind));
  if (n.filled < n.total && !confirm(`Выполнено заданий: ${n.filled} из ${n.total}.\n\nНе до конца:\n${todoText(n.todo)}\n\n`
    + `Если поле пустое нарочно (ответ «ничего не нужно») — впиши «—».\n\nВсё равно отправить ${name} на проверку? `
    + `(«Отмена» — перейти к пустому полю)`)) return showTodo(n.todo);
  const r = await api.post("/api/review", { file: ex.fileId, kind });
  if (r.error) { alert(r.error); return; }
  ex.job = r;
  await loadAsks(ex.fileId);          // unsent comments went into the review
  renderReviewState();
  renderChapter();
  toast(r.already ? `Claude ещё проверяет ${reviewLabel(r.id)} — дождись.` : `Отправлено: ${name}.${r.comments ? ` Комментариев к заданиям: ${r.comments} — ответы будут в разборе.` : ""} Разбор появится слева в «📝 Разборы».`);
  pollReview();
}

async function pollReview() {
  if (ex.polling) return;
  ex.polling = true;
  try {
    for (;;) {
      // long poll: the server holds the response while the check runs (up to 50 s) and answers as soon as it ends;
      // Chrome slows background-tab timers to once a minute, but not request responses
      const t0 = Date.now();
      const r = await api.get("/api/review?wait=50").catch(() => null);
      if (r && !r.job.running) { ex.reviews = r.reviews; ex.job = r.job; break; }
      if (Date.now() - t0 < 3000) await new Promise((res) => setTimeout(res, 5000));   // old server / error
    }
  } finally { ex.polling = false; }
  const j = ex.job;
  notifyReviewDone(j);
  if (!ex.data) return;                 // «Exercises» tab not opened yet: nothing to refresh
  renderReviewState();
  ex.files = await api.get("/api/files");
  if (ex.review === j.id && current === "ex") await openReview(j.id);
  else if (ex.review) renderFileList();
  else if (ex.fileId && current === "ex") await openFile(ex.fileId, true);
  else renderFileList();
  if (j.ok && j.kind === "answers") toast(`✅ Ответы учтены: ${reviewLabel(j.id)}. ${j.message || ""}`, () => showReview(j.id), 20000);
  else if (j.ok) toast(`📝 Разбор готов: ${reviewLabel(j.id)}. Нажми, чтобы открыть.`, () => showReview(j.id), 20000);
  else toast(j.message || "⚠ Проверка не удалась.", null, 30000);
}

async function openReview(id) {
  await flushSave();
  const r = await api.get("/api/review/file?id=" + encodeURIComponent(id));
  if (r.error) { alert(r.error); return; }
  ex.review = id;
  clearHints();
  if (location.hash.replace("#", "").split("/")[0] !== "ex") location.hash = "#ex";
  let html = renderMd(r.text.replace(/<!--[\s\S]*?-->/g, ""));
  // highlight the marks «🤔 unsure / ❓ wanted to ask / 💬 write in chat»
  html = html.replace(/<(p|li)>(?=(?:(?!<\/\1>)[\s\S])*?(?:🤔|❓|💬))/g, '<$1 class="flag">');
  const src = reviewSrc(r.id);
  const back = ex.files.some((f) => f.id === src) ? `<button class="btn ghost" data-file-open="${esc(src)}">← ${esc(src.replace(".md", ""))}</button>` : "<span></span>";
  $("#doc").innerHTML = `<div class="review-doc">${html}</div><div class="nav-chapters">${back}<span></span></div>`;
  $$("#doc [data-file-open]").forEach((b) => b.addEventListener("click", () => openFile(b.dataset.fileOpen, true)));
  bindDocLinks();
  bindReviewAnswers(id);
  $("#chapterList").innerHTML = "";
  renderFileList();
  $$("#fileList .item.active").forEach((el) => el.classList.remove("active"));
  window.scrollTo(0, 0);
}

/** «❓ Questions for you»: an answer field under each question, «Send» at the bottom → Claude takes the answers
 *  into account in the background (appends «✅ Ответы ученика» to the review). Drafts live in localStorage. */
function bindReviewAnswers(id) {
  const h = $$("#doc .review-doc h2").find((x) => x.textContent.includes("Вопросы к тебе"));
  if (!h) return;
  const items = [];
  for (let el = h.nextElementSibling; el && el.tagName !== "H2"; el = el.nextElementSibling)
    if (el.matches("ul, ol")) items.push(...$$(":scope > li", el));
  const qs = items.filter((li) => !/^Вопросов нет/.test(li.textContent.trim()));
  if (!qs.length) return;
  const key = (i) => `rq.${id}.${i}`;
  const j = ex.job, mine = j?.running && j.kind === "answers" && j.id === id;
  // while Claude processes the answers, show what was sent instead of the fields (text only)
  qs.forEach((li, i) => li.insertAdjacentHTML("beforeend", mine
    ? `<div class="rq-sent">${(j.answers || [])[i] ? esc(j.answers[i]) : '<span class="muted">— без ответа</span>'}</div>`
    : `<textarea class="rq-input" data-i="${i}" rows="2" placeholder="Твой ответ…">${esc(localStorage.getItem(key(i)) || "")}</textarea>`));
  const last = qs[qs.length - 1].closest("ul, ol");
  last.insertAdjacentHTML("afterend", `<div class="rq-actions">
    ${mine ? `<span class="muted">⏳ Claude учитывает твои ответы (с ${j.started.slice(11, 16)})…</span>`
      : `<button class="btn primary" id="rqSend" ${j?.running || ex.cli === false ? "disabled" : ""}>📨 Отправить ответы</button>
         ${j?.running ? `<span class="muted">Сейчас Claude занят (${esc(reviewLabel(j.id))}) — дождись.</span>` : ""}`}</div>`);
  const inputs = $$("#doc .rq-input");
  inputs.forEach((t) => {
    const fit = () => { t.style.height = "auto"; t.style.height = t.scrollHeight + 2 + "px"; };
    fit();
    t.addEventListener("input", () => { localStorage.setItem(key(t.dataset.i), t.value); fit(); });
    t.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $("#rqSend")?.click(); } });
  });
  const send = $("#rqSend");
  if (!send) return;
  send.onclick = async () => {
    const answers = inputs.map((t) => t.value.trim());
    if (!answers.some(Boolean)) { toast("Напиши ответ хотя бы на один вопрос."); return; }
    if (answers.some((a) => !a) && !confirm("Ответил не на все вопросы. Отправить так?")) return;
    const r = await api.post("/api/review/answers", { id, answers });
    if (r.error) { alert(r.error); return; }
    if (r.already) { toast(`Claude ещё занят: ${reviewLabel(r.id)} — дождись.`); return; }
    inputs.forEach((t) => localStorage.removeItem(key(t.dataset.i)));
    ex.job = r;
    renderReviewState();
    toast("Ответы отправлены — Claude допишет их в разбор и сделает, что нужно.");
    openReview(id);
    pollReview();
  };
}

let toastTimer = null;
function toast(text, onClick = null, ms = 6000) {
  const el = $("#toast");
  el.textContent = text; el.hidden = false;
  el.classList.toggle("clickable", !!onClick);
  el.onclick = () => { el.hidden = true; if (onClick) onClick(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), ms);
}

function autosize(el) {
  if (el.classList.contains("wide")) return;
  el.style.width = Math.max(7, el.value.length + 2) + "ch";
}

function blankHtml(b) {
  const a = ex.data.answers[b.key];
  if (b.kind === "check") {
    const checked = a ? !!a.v : b.checked;
    return `<input type="checkbox" class="blank" data-k="${b.key}" ${checked ? "checked" : ""}>`;
  }
  const v = a ? a.v ?? "" : "";
  if (b.kind === "area") return `<textarea class="blank area" data-k="${b.key}" placeholder="Пиши здесь…">${esc(v)}</textarea>`;
  const cls = b.kind === "line" ? "blank wide" : "blank";
  return `<input type="text" class="${cls} ${v ? "filled" : ""}" data-k="${b.key}" value="${esc(v)}" spellcheck="false" autocomplete="off">`;
}

function setSaveState(text, cls = "") { const el = $("#saveState"); el.textContent = text; el.className = "save-state " + cls; }

function queueSave(key, v) {
  ex.pending[key] = v;
  setSaveState("Сохраняю…", "saving");
  clearTimeout(ex.timer);
  ex.timer = setTimeout(flushSave, 600);
}

async function flushSave() {
  await flushDrafts();
  clearTimeout(ex.timer);
  const values = ex.pending;
  if (!Object.keys(values).length || !ex.fileId) return;
  ex.pending = {};
  try {
    const r = await api.post("/api/answer", { id: ex.fileId, values });
    if (r.error) throw new Error(r.error);
    setSaveState("Сохранено ✓ " + new Date().toLocaleTimeString().slice(0, 5));
    const f = ex.files.find((x) => x.id === ex.fileId);
    if (f) {
      f.ex_done = taskCounts(ex.data.blanks).filled;
      renderFileList(); renderChapterList();
    }
  } catch (e) {
    Object.assign(ex.pending, values);
    setSaveState("⚠ Не сохранено — сервер запущен?", "err");
  }
}
window.addEventListener("beforeunload", () => { flushSave(); });

/* ═════════════════ Word trainer ═════════════════ */

const vs = { queue: [], pos: 0, done: 0, good: 0, bad: 0, phase: "q", card: null, verdict: null, total: 0 };
const TYPE_RU = { noun: "существительное", verb: "глагол", adj: "прилагательное", phrase: "слово / фраза",
  form: "форма слова", list: "тема — выучить списком", satz: "предложение" };

async function initVocab() {
  $("#vocab").innerHTML = '<div class="empty">Загрузка…</div>';
  const s = await api.get("/api/vocab/session");
  Object.assign(vs, { queue: s.queue, pos: 0, done: 0, good: 0, bad: 0, total: s.queue.length, stats: s.stats,
    nDue: s.due, nNew: s.new, retries: 0 });
  if (!vs.queue.length) return renderVocabDone(true);
  showQuestion();
}

const norm = (s) => String(s ?? "").normalize("NFC").toLowerCase()
  .replace(/[.,!?;:"„“”«»()¡¿]/g, " ").replace(/\s+/g, " ").trim();
const fold = (s) => norm(s).replace(/ä/g, "a").replace(/ö/g, "o").replace(/ü/g, "u").replace(/ß/g, "ss").replace(/é/g, "e")
  .replace(/ae/g, "a").replace(/oe/g, "o").replace(/ue/g, "u");

function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** 'exact' | 'umlaut' | 'typo' | 'wrong': comparison with one reference (handles «…» and «/»). */
function compareOne(given, expected) {
  const alts = String(expected).split(/\s+\/\s+|(?<=\p{L})\/(?=\p{L})/u);
  let best = "wrong";
  const rank = { exact: 3, umlaut: 2, typo: 1, wrong: 0 };
  for (const alt of alts) {
    let r = "wrong";
    const g = norm(given);
    if (alt.includes("…")) {
      const [pre, post = ""] = alt.split("…");
      const np = norm(pre), npost = norm(post);
      const tail = g.slice(np.length);
      if (g === norm(alt.replace("…", ""))) r = "exact";
      else if (g.startsWith(np) && (!npost || tail.endsWith(npost))) r = "exact";
      else if (fold(g).startsWith(fold(pre))) r = "umlaut";
    } else {
      const e = norm(alt);
      if (g === e) r = "exact";
      else if (fold(g) === fold(e)) r = "umlaut";
      else if (g && lev(g, e) <= (e.length <= 6 ? 1 : 2)) r = "typo";
    }
    if (rank[r] > rank[best]) best = r;
  }
  return best;
}

const STAGES = {
  1: { icon: "🌱", name: "новое", tip: "с подсказками" },
  2: { icon: "🌿", name: "учу", tip: "артикль — сам" },
  3: { icon: "🌳", name: "знаю", tip: "без подсказок" },
};

/** Hint for er/sie/es: regular form, vowel change or separable prefix. */
function erHint(c) {
  const inf = c.word || "", er = c.er || "";
  if (er.includes(" ")) return `отделяемый: er … ${er.split(" ").pop()}`;
  const stem = inf.replace(/e?n$/, "");
  const regular = /[td]$/.test(stem) ? stem + "et" : /[sßxz]$/.test(stem) ? stem + "t" : stem + "t";
  if (er === regular) return "обычная форма: …t";
  return "⚠ особая форма (меняется гласная?)";
}

/** First-letter hint: «es gibt» → «e… g…», «Wie heißen Sie?» → «W… h… S…?».
 *  🌱 first letter of each word (two letters for a single word if letters2), 🌿 first word only, 🌳 none. */
function initials(text, st, letters2 = false) {
  if (st >= 3 || !text) return "";
  const s = String(text).split(/\s+\/\s+/)[0].trim();
  const words = s.split(/\s+/);
  const one = (w, n) => {
    if (w === "…" || w === "...") return "…";
    const m = w.match(/^([^\p{L}]*)(\p{L}+)(.*)$/u);
    if (!m) return w;
    const tail = m[3].replace(/\p{L}/gu, "");     // keep punctuation after a word: «?», «!»
    const k = Math.max(1, Math.min(n, m[2].length - 1));     // never reveal the whole word
    return m[1] + m[2].slice(0, k) + "…" + tail;
  };
  if (words.length === 1) return st === 1 ? one(words[0], letters2 ? 2 : 1) : letters2 ? one(words[0], 1) : "";
  return st === 1 ? words.map((w) => one(w, 1)).join(" ") : [one(words[0], 1), ...words.slice(1).map(() => "…")].join(" ");
}

/** «Conjugation» facet: infinitive → forms for ich, du, er/sie/es, wir, ihr, sie/Sie. */
function isKonj(c) { return c.type === "form" && c.facet === "konj" && Array.isArray(c.table); }

/** Ending hint for a regular form: «…e», «…est», «…t» (+ separable prefix). */
function konjEnding(c, r) {
  const inf = (c.word || "").split(" ")[0];
  const sep = r.form.includes(" ") ? " … " + r.form.split(" ").pop() : "";
  const stem = r.form.split(" ")[0];
  const end = ["wir", "sie"].includes(r.key) ? "…" + inf.slice(-2) : "…" + (stem.match(/(est|et|st|e|t|n)$/) || [""])[0];
  return end + sep;
}

/** Verb with a Präsens table: card = translation → infinitive + forms for ich … sie/Sie. */
const hasTable = (c) => c.type === "verb" && Array.isArray(c.table) && c.table.length > 0;

/** Form fields: 🌱 ending (…e, …st) or ⚠ «irregular»; 🌿 only ⚠ for irregular ones; 🌳 no hints. */
function konjFields(c, st) {
  return c.table.map((r) => ({ key: "k_" + r.key, label: r.label,
    ph: r.special ? (st <= 2 ? "⚠ особая форма" : "") : st === 1 ? konjEnding(c, r) : "" }));
}

/** Example with the word masked, including all its forms, otherwise «Hint» gives the answer away (Er spricht …). */
function maskedExample(c) {
  if (!c.example || !(c.word || c.de)) return "";
  const forms = [c.word, c.plural, c.er, ...(c.table || []).map((r) => r.form), ...Object.values(c.konj || {})]
    .filter(Boolean).flatMap((f) => String(f).split(/\s+/)).filter((w) => w.length > 1);
  const uniq = [...new Set(forms)].sort((a, b) => b.length - a.length)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!uniq.length) return "";
  return c.example.replace(new RegExp(`(?<![\\p{L}])(${uniq.join("|")})(?![\\p{L}])`, "giu"), "____");
}

function fieldsFor(c) {
  const st = c.stage || 3;
  if (c.type === "noun") {
    const artHint = st === 1 ? `${c.article} …` : "der / die / das …";
    const f = [{ key: "main", label: c.plural_only ? "Артикль + слово (только мн. число)" : "Артикль + слово", ph: artHint }];
    if (c.plural && !c.plural_only) {
      const ending = c.plural_raw && c.plural_raw.startsWith("-") ? (c.plural_raw === "-" ? "без изменений" : c.plural_raw) : "";
      f.push({ key: "plural", label: "Множественное число", ph: st <= 2 && ending ? `die … (${ending})` : "die …" });
    }
    return f;
  }
  if (c.type === "verb") {
    const f = [{ key: "main", label: "Инфинитив", ph: "" }];
    if (hasTable(c)) return f.concat(konjFields(c, st));     // translation + all Präsens forms
    if (c.er) f.push({ key: "er", label: "er / sie / es …", ph: st === 1 ? erHint(c) : "" });
    return f;
  }
  if (c.type === "list") {
    // one field per item; hint = first letters (🌱 two, 🌿 one, 🌳 none). Any order.
    return c.items.map((it, i) => ({ key: "li" + i, label: String(i + 1), ph: initials(it, st, true) }));
  }
  if (isKonj(c)) return konjFields(c, st);
  if (c.type === "form") {
    return [{ key: "main", label: c.label, ph: st === 1 ? c.hint || "" : "" }];
  }
  if (c.type === "satz") return [{ key: "main", label: "По-немецки — целое предложение", ph: "" }];
  return [{ key: "main", label: "По-немецки", ph: initials(c.word || c.de, st) }];
}

function showQuestion() {
  if (vs.pos >= vs.queue.length) return renderVocabDone(false);
  vs.phase = "q";
  const c = (vs.card = vs.queue[vs.pos]);
  const fields = fieldsFor(c);
  const masked = maskedExample(c);
  $("#vocab").innerHTML = `
    ${vocabBar()}
    <div class="card">
      <div class="meta">
        <span class="badge">${TYPE_RU[c.type]}</span>
        ${c.lesson ? `<span class="badge">L ${esc(c.lesson)}</span>` : ""}
        ${c.retry ? '<span class="badge" title="Была ошибка — слово уже засчитано как «с ошибкой», сейчас просто закрепляем">🔁 ещё раз</span>' : ""}
        ${c.type === "satz" ? "" : `<span class="badge ${c.stage === 1 ? "new" : ""}" title="${STAGES[c.stage || 3].tip}">${STAGES[c.stage || 3].icon} ${STAGES[c.stage || 3].name}</span>`}
      </div>
      <div class="prompt ${c.type === "satz" ? "satz" : ""}">${esc(c.ask || c.ru)}</div>
      ${hasTable(c) ? `<div class="fields"><div class="field"><label>${fields[0].label}</label>
          <input type="text" data-f="main" placeholder="" spellcheck="false" autocomplete="off"></div></div>
      <div class="list-hint konj-head">И его формы в Präsens (без местоимения)</div>
      <div class="list-grid konj-grid">
        ${fields.slice(1).map((f) => `<label class="li"><span>${esc(f.label)}</span>
          <input type="text" data-f="${f.key}" placeholder="${esc(f.ph)}" spellcheck="false" autocomplete="off"></label>`).join("")}
      </div>` : isKonj(c) ? `<div class="list-hint">Впиши форму глагола для каждого местоимения (без местоимения).</div>
      <div class="list-grid konj-grid">
        ${fields.map((f) => `<label class="li"><span>${esc(f.label)}</span>
          <input type="text" data-f="${f.key}" placeholder="${esc(f.ph)}" spellcheck="false" autocomplete="off"></label>`).join("")}
      </div>` : c.type === "list" ? `<div class="list-hint">Впиши все ${fields.length}, по одному в поле, в любом порядке. Enter — следующее поле, на последнем — проверить.</div>
      <div class="list-grid">
        ${fields.map((f) => `<label class="li"><span>${f.label}</span>
          <input type="text" data-f="${f.key}" placeholder="${esc(f.ph)}" spellcheck="false" autocomplete="off"></label>`).join("")}
      </div>` : `<div class="fields">
        ${fields.map((f) => `<div class="field ${c.type === "satz" ? "wide" : ""}"><label>${f.label}</label>
          <input type="text" data-f="${f.key}" placeholder="${esc(f.ph)}" spellcheck="false" autocomplete="off"></div>`).join("")}
      </div>`}
      <div class="actions">
        <button class="btn primary" id="vCheck">Проверить ⏎</button>
        <button class="btn ghost" id="vDont">Не знаю</button>
        ${masked && masked !== c.example ? '<button class="btn ghost" id="vHint">Подсказка</button>' : ""}
      </div>
      <div class="hint" id="vHintText"></div>
      <div class="keys">Enter — проверить / дальше · Умлауты: кнопки справа внизу или a: o: u: s: (e: → é)</div>
    </div>`;
  const inputs = $$("#vocab input[data-f]");
  inputs[0].focus();
  inputs.forEach((inp, i) => inp.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    e.stopPropagation();
    if ((c.type === "list" || isKonj(c) || hasTable(c)) && i < inputs.length - 1 && !(e.ctrlKey || e.metaKey)) inputs[i + 1].focus();
    else if (i < inputs.length - 1 && !inputs[i + 1].value) inputs[i + 1].focus();
    else checkAnswer(false);
  }));
  $("#vCheck").onclick = () => checkAnswer(false);
  $("#vDont").onclick = () => checkAnswer(true);
  const h = $("#vHint");
  if (h) h.onclick = () => { $("#vHintText").textContent = "Пример: " + masked; h.remove(); inputs[0].focus(); };
}

function vocabBar() {
  const left = vs.queue.length - vs.pos;
  const pct = vs.total ? Math.round(100 * Math.min(vs.done, vs.total) / Math.max(vs.total, vs.queue.length)) : 0;
  const parts = [`повторение ${vs.nDue}`, `новых ${vs.nNew}`].concat(vs.retries ? [`ещё раз после ошибок ${vs.retries}`] : []);
  return `<div class="vbar"><span>Осталось: <b>${left}</b> <span class="mine" title="«Новых в день» в Статистике ограничивает только новые слова; повторения добавляются сверху">(${parts.join(" · ")})</span></span>
    <span>✓ ${vs.good} · ✗ ${vs.bad}</span>
    <a href="#stats" class="btn ghost" style="padding:4px 12px">Закончить</a></div>
    <div class="progress"><div style="width:${pct}%"></div></div>`;
}

/** Präsens forms, one field each; a leading pronoun is forgiven («du fährst» = «fährst»).
 *  Here the umlaut is the vowel change itself (fährst / ihr fahrt), so it is an error, not «almost». */
function evalKonj(c, given, grade0 = "good", notes = []) {
  let grade = grade0;
  const worse = (g) => { const r = { good: 0, hard: 1, again: 2 }; if (r[g] > r[grade]) grade = g; };
  const marks = {}, wrong = [], slips = [];
  for (const r of c.table) {
    const raw = String(given["k_" + r.key] || "").trim().replace(/^(ich|du|er\/sie\/es|er|sie\/sie|sie|es|wir|ihr)\s+/i, "");
    let x = raw ? compareOne(raw, r.form) : "wrong";
    if (x === "umlaut") x = "wrong";
    marks["k_" + r.key] = x === "exact" ? "ok" : "bad";
    if (x === "wrong") wrong.push(r); else if (x !== "exact") slips.push(r);
  }
  if (wrong.length) worse("again");
  else if (slips.length) worse("hard");
  const show = (rs) => rs.map((r) => `${esc(r.label)} <b>${esc(r.form)}</b>`).join(", ");
  notes.push(`Формы: верно ${c.table.length - wrong.length - slips.length} из ${c.table.length}.`);
  if (wrong.length) notes.push(`Ошибка: ${show(wrong)}`);
  if (slips.length) notes.push(`Почти (опечатка): ${show(slips)}`);
  const vowelErr = wrong.some((r) => ["du", "er", "ihr"].includes(r.key)) && c.table.some((r) => r.key === "du" && r.special) && c.word !== "sein";
  if (vowelErr) notes.push("Гласная меняется только у <b>du</b> и <b>er/sie/es</b> — и только у глаголов из списка (fahren, sehen, lesen, nehmen, treffen…). У <b>ihr</b> — никогда.");
  return { grade, notes, marks };
}

function evaluate(c, given) {
  const notes = [];
  let grade = "good";
  const worse = (g) => { const r = { good: 0, hard: 1, again: 2 }; if (r[g] > r[grade]) grade = g; };
  const candidates = [c, ...(c.siblings || [])];
  if (isKonj(c)) return evalKonj(c, given, grade, notes);
  if (c.type === "list") {
    // answers from fields li0..liN (one field may hold several, comma-separated)
    const parts = [];
    for (const [k, v] of Object.entries(given)) {
      if (k !== "main" && !k.startsWith("li")) continue;
      for (const p of String(v).split(/[,;\n]+/)) if (p.trim()) parts.push({ text: p.trim(), field: k });
    }
    const used = new Set(), found = [], missing = [], umlautSlip = [];
    for (const it of c.items) {
      // exact match only (or without umlaut), otherwise sehen/gehen get mixed up
      let i = parts.findIndex((p, k) => !used.has(k) && compareOne(p.text, it) === "exact");
      if (i < 0) {
        i = parts.findIndex((p, k) => !used.has(k) && compareOne(p.text, it) === "umlaut");
        if (i >= 0) umlautSlip.push(it);
      }
      if (i >= 0) { used.add(i); found.push(it); } else missing.push(it);
    }
    const extra = parts.filter((_, k) => !used.has(k)).map((p) => p.text);
    const marks = {};
    parts.forEach((p, k) => { marks[p.field] = !used.has(k) || marks[p.field] === "bad" ? "bad" : "ok"; });
    const ratio = found.length / c.items.length;
    if (ratio < 1 || extra.length) worse(ratio >= 0.75 ? "hard" : "again");
    notes.push(`Названо ${found.length} из ${c.items.length}.`);
    if (missing.length) notes.push(`Пропущено: <b>${missing.map(esc).join(", ")}</b>`);
    if (extra.length) notes.push(`Лишнее (нет в списке): <s>${extra.map(esc).join(", ")}</s>`);
    if (umlautSlip.length) { worse("hard"); notes.push(`Проверь умлаут / ß: <b>${umlautSlip.map(esc).join(", ")}</b>`); }
    return { grade, notes, marks };
  }
  if (c.type === "noun") {
    const m = norm(given.main).match(/^(der|die|das)\s+(.+)$/);
    if (!given.main.trim()) { worse("again"); }
    else if (!m) { worse("again"); notes.push("Нужен артикль: der / die / das."); }
    else {
      let best = null;
      for (const cand of candidates) {
        if (!cand.article) continue;
        const r = compareOne(m[2], cand.word);
        if (r !== "wrong") { best = { cand, r, artOk: m[1] === cand.article }; if (best.artOk && r === "exact") break; }
      }
      if (!best) worse("again");
      else {
        if (best.cand !== c) notes.push(`Тоже верно, но я загадывал: «${c.article} ${c.word}».`);
        if (!best.artOk) { worse("again"); notes.push(`Артикль: <b class="art-${best.cand.article}">${best.cand.article}</b>, не ${m[1]}.`); }
        if (best.r === "umlaut") { worse("hard"); notes.push("Почти — проверь умлаут / ß / é."); }
        if (best.r === "typo") { worse("hard"); notes.push("Почти — опечатка."); }
        const typed = given.main.trim().split(/\s+/).slice(1).join(" ");
        if (typed && typed[0] === typed[0].toLowerCase()) { worse("hard"); notes.push("Существительные пишутся с большой буквы."); }
      }
    }
    if (c.plural && !c.plural_only) {
      const p = given.plural.trim().replace(/^die\s+/i, "");
      const r = p ? compareOne(p, c.plural) : "wrong";
      if (r !== "exact") { worse("hard"); notes.push(`Мн. число: <b>die ${esc(c.plural)}</b>${p ? "" : " (не заполнено)"}.`); }
    }
  } else {
    let r = "wrong";
    const main = c.type === "form" ? given.main.replace(/^\s*(er|sie|es|ich)\s+/i, "") : given.main;
    for (const cand of candidates) {
      const x = compareOne(main, cand.word || cand.de);
      if ({ exact: 3, umlaut: 2, typo: 1, wrong: 0 }[x] > { exact: 3, umlaut: 2, typo: 1, wrong: 0 }[r]) r = x;
    }
    if (c.type === "form" && c.facet === "akk" && norm(main).split(" ")[0] !== norm(c.de).split(" ")[0]) {
      r = "wrong"; notes.push(`Akkusativ: <b>${esc(c.de.split(" ")[0])}</b> (der → einen, die → eine, das → ein).`);
    }
    if (r === "wrong") worse("again");
    if (r === "umlaut") { worse("hard"); notes.push("Почти — проверь умлаут / ß / é."); }
    if (r === "typo") { worse("hard"); notes.push("Почти — опечатка."); }
    if (hasTable(c)) {
      const k = evalKonj(c, given);
      worse(k.grade);
      return { grade, notes: notes.concat(k.notes), marks: { ...k.marks, main: r === "exact" ? "ok" : "bad" } };
    }
    if (c.type === "verb" && c.er) {
      const r2 = given.er.trim() ? compareOne(given.er.replace(/^(er|sie|es)\s+/i, ""), c.er) : "wrong";
      if (r2 !== "exact") { worse(r === "wrong" ? "again" : "hard"); notes.push(`er/sie/es <b>${esc(c.er)}</b>.`); }
    }
  }
  return { grade, notes };
}

function answerHtml(c, res) {
  if (c.type === "satz") {
    // corrected version of the learner's own sentence (from Claude); below it the key version if different
    const main = res && res.fixed ? res.fixed : c.de;
    const alts = (c.variants || [c.de]).filter((v) => norm(v) !== norm(main));
    return `<div class="answer-big satz">${esc(main)}${sayBtn(main)}</div>
      ${alts.length ? `<div class="extra">${res && res.fixed ? "Вариант из ключа" : "Ещё можно"}: ${alts.map((v) => `<b>${esc(v)}</b>`).join(" · ")}</div>` : ""}`;
  }
  if (c.type === "list") return `<div class="extra" style="font-size:18px"><b>${c.items.map(esc).join(" · ")}</b></div>`;
  if (isKonj(c) || hasTable(c)) {
    return `<div class="answer-big">${esc(c.word)}${sayBtn(c.word)}</div>
      <table class="konj-table">${c.table.map((r) => `<tr class="${r.special ? "special" : ""}"><td>${esc(r.label)}</td>
        <td><b>${esc(r.form)}</b>${r.special ? ' <span title="не по правилу">⚠</span>' : ""}${sayBtn((r.key === "er" ? "er" : r.key === "sie" ? "sie" : r.label) + " " + r.form)}</td></tr>`).join("")}</table>`;
  }
  if (c.type === "noun") {
    return `<div class="answer-big"><span class="art-${c.article}">${c.article}</span> ${esc(c.word)}${sayBtn(`${c.article} ${c.word}`)}</div>
      ${c.plural ? `<div class="extra">мн. ч.: <b>die ${esc(c.plural)}</b>${sayBtn("die " + c.plural)}${c.plural_only ? " (только мн. число)" : ""}</div>` : ""}`;
  }
  let h = `<div class="answer-big">${esc(c.word || c.de)}${sayBtn(c.word || c.de)}</div>`;
  if (c.er) h += `<div class="extra">er/sie/es <b>${esc(c.er)}</b>${sayBtn("er " + c.er)}</div>`;
  if (c.konj && Object.keys(c.konj).length) h += `<div class="extra">${formsHtml({ forms: c.konj })}</div>`;
  if (c.opposite) h += `<div class="extra">↔ ${esc(c.opposite)}${sayBtn(c.opposite)}</div>`;
  return h;
}

/** Sentence: matches a key variant → accepted at once; otherwise Claude checks it (/api/satz/check). */
async function checkSatz(c, given) {
  const g = given.main.trim();
  if (!g) return { grade: "again", notes: [] };
  const v = c.variants || [c.de];
  // dash/hyphen between lines (- – —) and apostrophe style (' ’ ´ `) are not errors; no need to call Claude
  const sn = (s) => norm(String(s).replace(/[’‘´`]/g, "'").replace(/(^|\s)[-–—‒―]+(?=\s|$)/g, " ").replace(/[–—‒―]/g, "-"));
  const sf = (s) => fold(sn(s));
  if (v.some((x) => sn(x) === sn(g))) return { grade: "good", notes: [], fixed: g };
  if (v.some((x) => sf(x) === sf(g))) return { grade: "hard", notes: ["Почти — проверь умлаут / ß / é."], fixed: v.find((x) => sf(x) === sf(g)) };
  const card = $("#vocab .card");
  $$("input", card).forEach((i) => (i.disabled = true));
  $(".actions", card).innerHTML = '<span class="mine">⏳ Claude проверяет предложение…</span>';
  const r = await api.post("/api/satz/check", { id: c.id, given: g }).catch((e) => ({ error: String(e) }));
  if (r.error) return { grade: null, notes: [`⚠ Не удалось проверить: ${esc(r.error)}. Сравни сам с вариантом из ключа и оцени себя.`] };
  return { grade: r.grade, fixed: r.fixed, notes: r.notes.map(esc) };
}

async function checkAnswer(dontKnow) {
  if (vs.phase !== "q") return;
  const c = vs.card;
  const given = { main: "", plural: "", er: "" };
  $$("#vocab input[data-f]").forEach((i) => (given[i.dataset.f] = i.value));
  let res;
  if (dontKnow) res = { grade: "again", notes: [] };
  else if (c.type === "satz") {
    vs.phase = "checking";
    res = await checkSatz(c, given);
    if (vs.card !== c || current !== "vocab") return;
  } else res = evaluate(c, given);
  showVerdict(c, given, res, dontKnow);
}

function showVerdict(c, given, res, dontKnow) {
  if (!res.grade) {   // Claude unavailable: the learner grades themselves
    vs.verdict = { grade: "again", notes: res.notes, given };
    vs.phase = "self";
    const card = $("#vocab .card");
    $(".actions", card).innerHTML = "";
    card.insertAdjacentHTML("beforeend", `<div class="result hard">${answerHtml(c)}
      ${res.notes.map((n) => `<div class="extra">${n}</div>`).join("")}</div>
      <div class="actions"><button class="btn primary" data-self="good">Верно</button>
      <button class="btn ghost" data-self="hard">Почти</button><button class="btn ghost" data-self="again">Неверно</button></div>`);
    $$("[data-self]", card).forEach((b) => (b.onclick = () => { vs.phase = "a"; nextCard(b.dataset.self); }));
    return;
  }
  vs.verdict = { ...res, given };
  vs.phase = "a";
  const title = { good: "✓ Верно!", hard: "≈ Почти", again: dontKnow ? "Запоминаем:" : "✗ Неверно" }[res.grade];
  const mine = !dontKnow && c.type !== "list" && !isKonj(c) && !hasTable(c) ? Object.entries(given).filter(([, v]) => v.trim()).map(([, v]) => esc(v)).join(" · ") : "";
  const card = $("#vocab .card");
  $$("input", card).forEach((i) => {
    i.disabled = true;
    if (res.marks && res.marks[i.dataset.f]) i.classList.add("mark-" + res.marks[i.dataset.f]);
  });
  $(".actions", card).innerHTML = "";
  card.insertAdjacentHTML("beforeend", `
    <div class="result ${res.grade}">
      <div class="verdict">${title}</div>
      ${answerHtml(c, res)}
      ${mine && res.grade !== "good" ? `<div class="mine">Твой ответ: ${res.grade === "again" ? `<s>${mine}</s>` : mine}</div>` : ""}
      ${res.notes.map((n) => `<div class="extra">${n}</div>`).join("")}
      ${c.why ? `<div class="extra">💡 ${esc(c.why)}</div>` : ""}
      ${c.example ? `<div class="extra"><i>${esc(c.example)}</i></div>` : ""}
    </div>
    <div class="actions">
      <button class="btn primary" id="vNext">Дальше ⏎</button>
      ${res.grade !== "good" && !dontKnow ? '<button class="btn ghost" id="vOverride" title="Засчитать как верный. Claude проверит вечером; если ответ всё-таки неверный — слово вернётся к повторению">Я был прав ✓</button>' : ""}
    </div>`);
  $("#vNext").onclick = () => nextCard(vs.verdict.grade);
  const o = $("#vOverride");
  if (o) o.onclick = () => nextCard("good", true);
  setTimeout(() => $("#vNext")?.focus(), 30);
  // speak the word right away (right or wrong), same as the first 🔊 button in the answer
  const first = $(".result .answer-big [data-say]", card);
  if (first) say(first.dataset.say);
}

async function nextCard(grade, override = false) {
  if (vs.phase !== "a") return;
  vs.phase = "sending";
  const c = vs.card;
  vs.done++;
  if (grade === "good") vs.good++; else vs.bad++;
  api.post("/api/vocab/review", { id: c.id, grade, given: Object.values(vs.verdict.given).filter(Boolean).join(" | "),
    mode: override ? "override" : "ru-de", orig: vs.verdict.grade })
    .catch(() => setSaveState("⚠ Ответ не сохранён — сервер запущен?", "err"));
  // Wrong or «almost» → the word comes again at the end of today's list (until answered right).
  // The server still counts it as «with an error»: a correct repeat on the same day does not raise the step.
  // Right the first time → not asked again today.
  if (grade === "again" || grade === "hard") {
    const again = { ...c, is_new: false, retry: (c.retry || 0) + 1,
      stage: grade === "again" ? (c.stage === 1 ? 1 : 2) : c.stage };   // after a mistake: again with the hints of the step
    vs.queue.push(again);
    vs.retries++;
  }
  vs.pos++;
  showQuestion();
}

document.addEventListener("keydown", (e) => {
  if (current !== "vocab" || e.key !== "Enter" || vs.phase !== "a") return;
  if (document.activeElement?.id === "vOverride") return;
  e.preventDefault();
  nextCard(vs.verdict.grade);
});

function renderVocabDone(empty) {
  vs.phase = "done";
  $("#vocab").innerHTML = `<div class="card" style="text-align:center">
    <div class="prompt">${empty ? "На сегодня всё повторено 🎉" : "Сессия завершена 🎉"}</div>
    ${empty ? "" : `<p>Ответов: <b>${vs.done}</b> · верно с первого раза: <b>${vs.good}</b> · ошибок: <b>${vs.bad}</b></p>`}
    <p class="mine">Новые слова появятся завтра. Лимит новых в день меняется во вкладке «Статистика».</p>
    <div class="actions" style="justify-content:center"><a class="btn" href="#stats">📊 Статистика</a>
    <button class="btn ghost" id="vReload">Проверить ещё раз</button></div></div>`;
  $("#vReload").onclick = () => initVocab();
}

/* ═════════════════ Wörterbuch ═════════════════ */

const wbLs = (k, v) => { try { if (v === undefined) return localStorage.getItem(k) || ""; localStorage.setItem(k, v); } catch { return ""; } };
const wb = { entries: [], deck: [], type: "noun", article: "", editId: null, filter: "mine", q: "", draft: {},
  fLesson: wbLs("wb.lesson"), fType: wbLs("wb.type"), openInfo: new Set() };
const WB_TYPES = { noun: "Nomen", verb: "Verb", adj: "Adjektiv", phrase: "Ausdruck" };
const WB_TYPE_FILTER = { ...WB_TYPES, list: "Liste" };
const lessonKey = (l) => String(l ?? "").trim() || "—";
const lessonSort = (a, z) => {
  const rank = (k) => /^\d+$/.test(k) ? [0, +k] : k === "—" ? [2, 0] : [1, k.charCodeAt(0)];
  const [ra, va] = rank(a), [rz, vz] = rank(z);
  return ra - rz || (va < vz ? -1 : va > vz ? 1 : 0);
};
const WB_FIELDS = {
  noun: [["de", "Wort", "Tisch"], ["plural", "Plural (die …)", "Tische или -e"], ["ru", "Перевод", "стол"],
    ["example", "Beispiel", "Der Tisch ist schön.", true], ["lesson", "Lektion", "4"]],
  verb: [["de", "Infinitiv", "sprechen"], ["forms.er", "er / sie / es", "spricht"], ["forms.perfekt", "Perfekt", "hat gesprochen"],
    ["ru", "Перевод", "говорить"], ["example", "Beispiel", "Er spricht Deutsch.", true], ["lesson", "Lektion", ""]],
  // irregular forms only if not regular; empty = Claude fills them in
  verbKonj: [["forms.ich", "ich", "bin"], ["forms.du", "du", "sprichst"], ["forms.wir", "wir", "sind"],
    ["forms.ihr", "ihr", "seid"], ["forms.sie", "sie / Sie", "sind"]],
  adj: [["de", "Wort", "groß"], ["forms.opposite", "Gegenteil", "klein"], ["ru", "Перевод", "большой"],
    ["example", "Beispiel", "", true], ["lesson", "Lektion", ""]],
  phrase: [["de", "Ausdruck", "Wie geht's?"], ["ru", "Перевод", "как дела?"], ["example", "Ситуация / пример", "", true], ["lesson", "Lektion", ""]],
};
const FIELD_RU = { de: "слово", article: "артикль", plural: "мн. ч.", ru: "перевод", example: "пример", lesson: "урок",
  type: "тип", note: "заметка", "forms.er": "er/sie/es", "forms.perfekt": "Perfekt", "forms.opposite": "антоним",
  "forms.ich": "ich", "forms.du": "du", "forms.wir": "wir", "forms.ihr": "ihr", "forms.sie": "sie/Sie" };
const STATUS = { new: ["⏳", "на проверке у Claude"], changed: ["⏳", "изменено, на проверке"],
  checked: ["✓", "проверено"], fixed: ["✏️", "исправлено Claude"] };

async function initWb() {
  const [r, job] = await Promise.all([api.get("/api/wb"), api.get("/api/wb/claude").catch(() => null)]);
  wb.entries = r.entries; wb.deck = r.deck;
  dictCache = null;                  // the context-menu dictionary re-reads fresh words
  if (job && (job.running || !wb.claude)) wb.claude = job.running ? job : wb.claude;
  renderWb();
  if (job?.running) pollWbClaude();
}

/** Wait until Claude finishes the check (the «› Claude» button), then refresh the dictionary. */
async function pollWbClaude() {
  if (wb.polling) return;
  wb.polling = true;
  try {
    for (;;) {
      await new Promise((r) => setTimeout(r, 3000));
      const job = await api.get("/api/wb/claude");
      if (!job.running) { wb.claude = job; break; }
    }
  } finally { wb.polling = false; }
  const r = await api.get("/api/wb");
  wb.entries = r.entries; wb.deck = r.deck;
  if (current === "wb") renderWb();
}

const getField = (e, k) => k.startsWith("forms.") ? (e.forms || {})[k.slice(6)] || "" : e[k] || "";

function renderWb() {
  const editing = wb.editId ? wb.entries.find((e) => e.id === wb.editId) : null;
  const pending = wb.entries.filter((e) => e.status === "new" || e.status === "changed").length;
  const fixed = wb.entries.filter((e) => e.status === "fixed").length;
  $("#wb").innerHTML = `
    <div class="card">
      <h2>${editing ? "✎ Редактирование" : "➕ Новое слово"}</h2>
      <div class="seg" id="wbType">${Object.entries(WB_TYPES).map(([k, t]) => `<button data-t="${k}" class="${wb.type === k ? "on" : ""}">${t}</button>`).join("")}</div>
      ${wb.type === "noun" ? `<div><div class="seg" id="wbArt">${["der", "die", "das"].map((a) =>
        `<button data-a="${a}" class="art-${a} ${wb.article === a ? "on" : ""}">${a}</button>`).join("")}</div>
        <span class="mine">&nbsp;можно и прямо в слове: «der Tisch»</span></div>` : ""}
      <div class="wb-grid">${WB_FIELDS[wb.type].map(([k, label, ph, wide]) => `
        <div class="field ${wide ? "wide" : ""}"><label>${label}</label>
        <input type="text" data-k="${k}" placeholder="${esc(ph)}" value="${esc(wb.draft[k] ?? (editing ? getField(editing, k) : ""))}" spellcheck="false" autocomplete="off"></div>`).join("")}
      </div>
      ${wb.type === "verb" ? `<div class="wb-konj"><span class="mine">Особые формы — только если не по правилу (du fährst, ihr seid, ich kann); можно не заполнять — Claude допишет:</span>
        <div class="wb-grid konj">${WB_FIELDS.verbKonj.map(([k, label, ph]) => `
        <div class="field"><label>${label}</label>
        <input type="text" data-k="${k}" placeholder="${esc(ph)}" value="${esc(wb.draft[k] ?? (editing ? getField(editing, k) : ""))}" spellcheck="false" autocomplete="off"></div>`).join("")}
        </div></div>` : ""}
      <div class="actions">
        <button class="btn primary" id="wbSave">${editing ? "Сохранить изменения" : "Добавить"} ⏎</button>
        ${editing ? '<button class="btn ghost" id="wbCancel">Отмена</button>' : ""}
        <button class="say big" id="wbSay" type="button" title="Послушать то, что вписано в «Wort» (ещё раз — медленно)">${SPEAKER}<span>Прослушать</span></button>
        <span class="mine" id="wbMsg">Заполни, что знаешь, — хоть одно слово, можно только перевод по-русски. Остальное Claude проверит и дополнит.</span>
      </div>
    </div>
    <div class="wb-tools">
      <input type="search" id="wbQ" placeholder="Поиск по-немецки или по-русски" value="${esc(wb.q)}">
      ${[["mine", `Мои (${wb.entries.length})`], ["pending", `⏳ На проверке (${pending})`], ["fixed", `✏️ Исправлено (${fixed})`], ["all", "Все + слова уроков"]]
        .map(([k, t]) => `<button class="chip ${wb.filter === k ? "on" : ""}" data-f="${k}">${t}</button>`).join("")}
      ${pending || wb.claude?.running ? `<button class="btn primary" id="wbClaude" ${wb.claude?.running ? "disabled" : ""}
        title="Claude проверит и дополнит слова «на проверке» прямо сейчас (≈ 20–60 с)">${wb.claude?.running ? "⏳ Claude проверяет…" : `› Claude (${pending})`}</button>` : ""}
    </div>
    ${wb.claude?.message ? `<div class="mine wb-claude-msg ${wb.claude.ok === false ? "err" : ""}">${esc(wb.claude.message)}</div>` : ""}
    <div class="wb-filters" id="wbFilters"></div>
    <div id="wbList"></div>`;
  // changing part of speech / article keeps the input: everything typed lives in wb.draft
  const keepFocus = () => { const i = $("#wb .wb-grid input"); i.focus(); i.selectionStart = i.selectionEnd = i.value.length; };
  $$("#wbType button").forEach((b) => b.onclick = () => { wb.type = b.dataset.t; renderWb(); keepFocus(); });
  $$("#wbArt button").forEach((b) => b.onclick = () => { wb.article = wb.article === b.dataset.a ? "" : b.dataset.a; renderWb(); keepFocus(); });
  $$("#wb .wb-grid input").forEach((i) => {
    i.addEventListener("input", () => { wb.draft[i.dataset.k] = i.value; });
    i.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); saveWb(); } });
  });
  $("#wbSave").onclick = saveWb;
  $("#wbSay").onclick = () => {
    const de = $("#wb .wb-grid input[data-k=de]").value.trim();
    say(wb.type === "noun" && wb.article && !/^(der|die|das)\s/i.test(de) ? `${wb.article} ${de}` : de);
  };
  if ($("#wbCancel")) $("#wbCancel").onclick = () => { wb.editId = null; wb.article = ""; wb.draft = {}; renderWb(); };
  $("#wbQ").addEventListener("input", (e) => {           // re-render the list after a pause, not on every keystroke
    wb.q = e.target.value; wb.deckAll = false;
    clearTimeout(wb.qTimer); wb.qTimer = setTimeout(renderWbList, 160);
  });
  $$(".wb-tools .chip").forEach((b) => b.onclick = () => { wb.filter = b.dataset.f; renderWb(); });
  if ($("#wbClaude")) $("#wbClaude").onclick = async () => {
    wb.claude = await api.post("/api/wb/claude", {});
    renderWb();
    pollWbClaude();
  };
  renderWbList();
}

function wordHtml(e) {
  if (!e.de) return `<span class="w muted" title="Ты вписал только перевод — Claude подберёт немецкое слово">— <i>Claude подберёт</i></span>`;
  const art = e.article ? `<span class="art-${e.article}">${e.article}</span> ` : "";
  return `<span class="w">${art}${esc(e.de)}</span>${sayBtn((e.article ? e.article + " " : "") + e.de)}`;
}

/** Word forms, each clickable and spoken in full (die Tische, er spricht, er hat gesprochen). */
/** Präsens: er/sie/es always, the others only if irregular (forms.ich/du/wir/ihr/sie). */
const KONJ = [["ich", "ich"], ["du", "du"], ["er", "er"], ["wir", "wir"], ["ihr", "ihr"], ["sie", "sie/Sie"]];
const KONJ_KEYS = ["ich", "du", "wir", "ihr", "sie"];
const konjOf = (forms) => Object.fromEntries(KONJ_KEYS.filter((k) => forms?.[k]).map((k) => [k, forms[k]]));

function formsHtml(e) {
  const f = e.forms || {}, parts = [];
  const pf = e.plural_full || (e.plural && !String(e.plural).startsWith("-") && e.plural !== "Pl." ? e.plural : "");
  if (e.plural) parts.push(pf ? sayPart(`Pl. ${esc(e.plural)}`, "die " + pf) : `Pl. ${esc(e.plural)}`);
  for (const [k, pron] of KONJ) {                       // ich kann · du kannst · er kann · ihr seid …
    if (f[k]) parts.push(sayPart(`${pron} ${esc(f[k])}`, (k === "sie" ? "sie" : pron) + " " + f[k]));
  }
  if (f.perfekt) parts.push(sayPart(`Perf. ${esc(f.perfekt)}`, /^(hat|ist)\s/.test(f.perfekt) ? "er " + f.perfekt : f.perfekt));
  if (f.opposite) parts.push(sayPart(`↔ ${esc(f.opposite)}`, f.opposite));
  return parts.join(" · ");
}

/** List filters: lesson and part of speech. Each counter respects the other filter. */
function renderWbFilters(rows, deck) {
  const pool = rows.concat(deck);
  const typeOf = (e) => e.type || "phrase";
  const lessons = {}, types = {};
  pool.forEach((e) => {
    if (!wb.fType || typeOf(e) === wb.fType) lessons[lessonKey(e.lesson)] = (lessons[lessonKey(e.lesson)] || 0) + 1;
    if (!wb.fLesson || lessonKey(e.lesson) === wb.fLesson) types[typeOf(e)] = (types[typeOf(e)] || 0) + 1;
  });
  if (wb.fLesson && !(wb.fLesson in lessons)) lessons[wb.fLesson] = 0;
  if (wb.fType && !(wb.fType in types)) types[wb.fType] = 0;
  const lName = (k) => /^\d+$/.test(k) ? "L" + k : k === "F" ? "F · ошибки" : k === "—" ? "без урока" : k;
  const chip = (attr, k, label, on) => `<button class="chip sm ${on ? "on" : ""}" data-${attr}="${esc(k)}">${label}</button>`;
  $("#wbFilters").innerHTML = `
    <div class="wb-frow"><span class="mine">Урок</span>${chip("fl", "", "все", !wb.fLesson)}${Object.keys(lessons).sort(lessonSort)
      .map((k) => chip("fl", k, `${esc(lName(k))} <span class="n">${lessons[k]}</span>`, wb.fLesson === k)).join("")}</div>
    <div class="wb-frow"><span class="mine">Часть речи</span>${chip("ft", "", "все", !wb.fType)}${Object.keys(WB_TYPE_FILTER).filter((k) => k in types)
      .map((k) => chip("ft", k, `${WB_TYPE_FILTER[k]} <span class="n">${types[k]}</span>`, wb.fType === k)).join("")}</div>`;
  $$("#wbFilters [data-fl]").forEach((b) => b.onclick = () => { wb.fLesson = wb.fLesson === b.dataset.fl ? "" : b.dataset.fl; wbLs("wb.lesson", wb.fLesson); renderWbList(); });
  $$("#wbFilters [data-ft]").forEach((b) => b.onclick = () => { wb.fType = wb.fType === b.dataset.ft ? "" : b.dataset.ft; wbLs("wb.type", wb.fType); renderWbList(); });
}

function renderWbList() {
  const q = norm(wb.q);
  const match = (e) => !q || norm(e.de).includes(q) || norm(e.ru).includes(q) || norm(e.word || "").includes(q);
  let rows = wb.entries.slice().reverse();
  if (wb.filter === "pending") rows = rows.filter((e) => e.status === "new" || e.status === "changed");
  if (wb.filter === "fixed") rows = rows.filter((e) => e.status === "fixed");
  const base = rows;
  rows = rows.filter(match);
  let deck = [];
  const mine = new Set(wb.entries.map((e) => norm(e.de)).filter(Boolean));
  if (wb.filter === "all") deck = wb.deck.filter((d) => !mine.has(norm(d.word || d.de)) && match(d));
  renderWbFilters(rows, deck);
  const keep = (e) => (!wb.fLesson || lessonKey(e.lesson) === wb.fLesson) && (!wb.fType || (e.type || "phrase") === wb.fType);
  rows = rows.filter(keep); deck = deck.filter(keep);
  // «Probable matches»: for a phrase, the words from it that are in the dictionary (spricht → sprechen, Tische → Tisch)
  let probable = [];
  if (q && q.split(" ").length > 1) {
    const pool = dictPool(base, wb.filter === "all" ? wb.deck : []);
    const shown = new Set([...rows.map((e) => "wb:" + e.id), ...deck.map((d) => "deck:" + d.id)]);
    probable = dictLookup(wb.q, pool).probable.filter((it) => !shown.has(it.src + ":" + it.id));
  }
  if (!rows.length && !deck.length && !probable.length) { $("#wbList").innerHTML = '<div class="empty">Ничего не найдено</div>'; return; }
  // Claude's fixes hide under the orange «i» on the right; a click expands them in a line below
  const reviewOf = (e) => {
    const r = e.review;
    if (!r || (e.status !== "fixed" && e.status !== "checked")) return null;
    const ch = (r.changes || []).map((c) => `${FIELD_RU[c.field] || c.field}: ${c.from ? `<s>${esc(c.from)}</s> → ` : "+ "}<b>${esc(c.to || "—")}</b>`).join(" · ");
    if (!ch && !r.comment) return null;
    const plain = (r.changes || []).map((c) => `${FIELD_RU[c.field] || c.field}: ${c.from ? c.from + " → " : "+ "}${c.to || "—"}`).join(" · ");
    return { ch, html: `${ch ? "Claude: " + ch : ""}${r.comment ? (ch ? " — " : "Claude: ") + esc(r.comment) : ""}`,
      title: [plain, r.comment].filter(Boolean).join(" — ") };
  };
  // lesson words without a search are a long list: show the first 150, the rest on a button (keeps the tab fast)
  const DECK_PAGE = 150;
  const deckShown = q || wb.deckAll ? deck : deck.slice(0, DECK_PAGE);
  const rowHtml = (e) => {
    const rv = reviewOf(e), open = rv && wb.openInfo.has(e.id);
    return `<tr class="${open ? "has-info" : ""}"><td class="st" title="${STATUS[e.status]?.[1] || ""}">${STATUS[e.status]?.[0] || ""}</td>
      <td>${wordHtml(e)}</td><td class="forms">${formsHtml(e)}</td><td>${esc(e.ru)}</td><td>${esc(e.lesson)}</td>
      <td class="acts">${rv ? `<button class="info-btn ${rv.ch ? "fix" : ""} ${open ? "on" : ""}" data-info="${e.id}" title="${esc(rv.title)}">i</button>` : ""}<button class="icon-btn" data-edit="${e.id}" title="Редактировать">✎</button><button class="icon-btn" data-del="${e.id}" title="Удалить">🗑</button></td></tr>
      ${open ? `<tr class="info-row"><td></td><td colspan="5"><div class="review ${rv.ch ? "" : "ok"}">${rv.html}</div></td></tr>` : ""}`;
  };
  const deckRow = (d) => `<tr class="deck"><td class="st" title="слово из уроков (колода Claude)">📘</td>
      <td>${wordHtml({ article: d.article, de: d.word || d.de })}</td>
      <td class="forms">${formsHtml({ plural: d.plural, forms: { ...(d.konj || {}), er: d.er, perfekt: d.perfekt, opposite: d.opposite } })}</td>
      <td>${esc(d.ru)}</td><td>${esc(d.lesson)}</td><td></td></tr>`;
  $("#wbList").innerHTML = `<table class="wb-table"><tr><th></th><th>Слово</th><th>Формы</th><th>Перевод</th><th>L</th><th></th></tr>
    ${rows.map(rowHtml).join("")}
    ${deckShown.map(deckRow).join("")}
    ${deckShown.length < deck.length ? `<tr><td></td><td colspan="5"><button class="chip" id="wbDeckAll">Показать все слова уроков (${deck.length})</button></td></tr>` : ""}
    ${probable.length ? `<tr class="sep-row"><td></td><td colspan="5">Вероятные варианты — слова из фразы</td></tr>
      ${probable.map((it) => it.src === "wb" ? rowHtml(it.e) : deckRow(it.d)).join("")}` : ""}
  </table>`;
  const all = $("#wbDeckAll");
  if (all) all.onclick = () => { wb.deckAll = true; renderWbList(); };
}

/** Clicks in the dictionary list: one handler for the whole tab (not one per each of hundreds of buttons). */
$("#wb").addEventListener("click", async (ev) => {
  const info = ev.target.closest("[data-info]"), edit = ev.target.closest("[data-edit]"), del = ev.target.closest("[data-del]");
  if (info) {
    const id = info.dataset.info;
    wb.openInfo.has(id) ? wb.openInfo.delete(id) : wb.openInfo.add(id);
    renderWbList();
  } else if (edit) {
    const e = wb.entries.find((x) => x.id === edit.dataset.edit);
    wb.editId = e.id; wb.type = e.type; wb.article = e.article || ""; wb.draft = {};
    renderWb(); window.scrollTo(0, 0); $("#wb .wb-grid input").focus();
  } else if (del) {
    const e = wb.entries.find((x) => x.id === del.dataset.del);
    if (!confirm(`Удалить «${(e.article ? e.article + " " : "") + (e.de || e.ru)}» из словаря?`)) return;
    await api.post("/api/wb/delete", { id: e.id });
    await initWb();
  }
});

async function saveWb() {
  const entry = { id: wb.editId || undefined, type: wb.type, article: wb.article, forms: {} };
  const editing = wb.editId ? wb.entries.find((e) => e.id === wb.editId) : null;
  if (editing) Object.assign(entry, { note: editing.note, forms: { ...(editing.forms || {}) } });
  $$("#wb .wb-grid input").forEach((i) => {
    const k = i.dataset.k, v = i.value.trim();
    if (k.startsWith("forms.")) { if (v) entry.forms[k.slice(6)] = v; else delete entry.forms[k.slice(6)]; }
    else entry[k] = v;
  });
  if (!entry.de && !entry.ru) { $("#wbMsg").textContent = "⚠ Впиши слово — по-немецки или хотя бы перевод по-русски."; return; }
  const bare = norm((entry.de || "").replace(/^(der|die|das)\s+/i, ""));
  const dupe = !editing && bare && (wb.entries.some((e) => norm(e.de) === bare) || wb.deck.some((d) => norm(d.word || d.de) === bare));
  if (dupe && !confirm("Такое слово уже есть в словаре или в словах уроков. Всё равно добавить?")) return;
  const r = await api.post("/api/wb/save", { entry });
  if (r.error) { $("#wbMsg").textContent = "⚠ " + r.error; return; }
  wb.editId = null; wb.article = ""; wb.draft = {};
  await initWb();
  $("#wbMsg").textContent = r.entry.de
    ? `Сохранено: «${(r.entry.article ? r.entry.article + " " : "") + r.entry.de}» — ⏳ на проверке у Claude, потом попадёт в тренажёр.`
    : `Сохранено: «${r.entry.ru}» — ⏳ Claude подберёт немецкое слово (кнопка «› Claude»), потом оно попадёт в тренажёр.`;
  $("#wb .wb-grid input").focus();
}

/* ── Dictionary search (context menu «Найти в словаре» and «probable matches» in the Wörterbuch search) ── */
const ARTS = /^(der|die|das|den|dem|des|ein|eine|einen|einem|einer|eines)\s+/;
const nk = (s) => norm(s).replace(ARTS, "");
const isCyr = (s) => /[а-яё]/i.test(s);

/** My dictionary + lesson words in one view (a dictionary word wins over the same word from the deck). */
function dictPool(entries, deck) {
  const mine = new Set(entries.map((e) => norm(e.de)).filter(Boolean));
  const pool = [
    ...entries.filter((e) => e.de || e.ru).map((e) => ({ src: "wb", e, id: e.id, type: e.type, article: e.article, de: e.de || "",
      plural: e.plural, pluralFull: e.plural_full || (e.plural && !String(e.plural).startsWith("-") && e.plural !== "Pl." ? e.plural : ""),
      ru: e.ru, er: e.forms?.er, konj: konjOf(e.forms), table: e.table, perfekt: e.forms?.perfekt, opposite: e.forms?.opposite, example: e.example, lesson: e.lesson, status: e.status })),
    ...deck.filter((d) => d.type !== "list" && !mine.has(norm(d.word || d.de))).map((d) => ({ src: "deck", d, id: d.id, type: d.type,
      article: d.article, de: d.word || d.de || "", plural: d.plural, pluralFull: d.plural, ru: d.ru, er: d.er, konj: d.konj || {}, table: d.table, perfekt: d.perfekt,
      opposite: d.opposite, example: d.example, lesson: d.lesson })),
  ];
  for (const it of pool) {
    const f = [it.de, it.pluralFull, it.er, it.perfekt && it.perfekt.replace(/^(hat|ist|haben|sein)\s+/i, "")]
      .filter(Boolean).map(nk);
    if (it.er) f.push(nk(it.er).split(" ")[0]);                   // «steht auf» → also «steht»
    for (const v of Object.values(it.konj || {})) f.push(nk(v), nk(v).split(" ")[0]);   // bist, seid, lädst ein
    if (it.type === "verb" && it.de) {                             // ich spreche, du sprichst/sprechst, ihr sprecht
      const stem = nk(it.de).replace(/e?n$/, "");
      f.push(stem + "e", stem + "st", stem + "t", stem + "est", stem + "et");
    }
    if (it.perfekt) f.push(nk(it.perfekt).split(" ").pop());     // «hat gesprochen» → «gesprochen»
    it.forms = new Set(f.filter(Boolean));
    it.ruForms = new Set([norm(it.ru), ...String(it.ru || "").split(/[,;/()]|\s+—\s+/).map(norm)].filter(Boolean));
  }
  return pool;
}

/** Matches: exact = the word or one of its forms; probable = words of a phrase and partial matches. */
function dictLookup(q, pool) {
  const cyr = isCyr(q), qn = nk(q);
  if (!qn) return { exact: [], probable: [] };
  const hit = (it, t) => (cyr ? it.ruForms : it.forms).has(t);
  const exact = pool.filter((it) => hit(it, qn));
  const seen = new Set(exact), probable = [];
  const add = (it) => { if (!seen.has(it)) { seen.add(it); probable.push(it); } };
  const words = qn.split(" ").filter((w) => w.length >= 2);
  if (words.length > 1) for (const w of words) pool.filter((it) => hit(it, nk(w))).forEach(add);
  if (qn.length >= 3) pool.filter((it) => {
    const d = cyr ? norm(it.ru) : nk(it.de);
    return d && (d.includes(qn) || (d.length >= 4 && qn.includes(d)));
  }).forEach(add);
  return { exact, probable: probable.slice(0, 12) };
}

/* ═════════════════ Custom context menu (right click) ═════════════════
   With a selection: 🔊 listen · 📖 find in dictionary · 💬 ask Claude · copy.
   Without: 📖 dictionary (search window) · 💬 Claude answers. In an input without a selection, or with Shift: the browser menu. */

const ctx = { sel: "", context: "", where: "", file: "", x: 0, y: 0 };

function whereNow() {
  if (current === "ex") {
    if (ex.review) return `разбор «${reviewLabel(ex.review)}»`;
    const c = ex.chapters[ex.chapter];
    return `${(ex.fileId || "").replace(/\.md$/, "")} · глава «${c ? c.title : ""}»`;
  }
  return { vocab: "тренажёр слов", wb: "Wörterbuch", stats: "статистика" }[current] || current;
}

/** Selected fragment + its context (paragraph/line) for «Ask Claude».
 *  field: the input where the selection was made (null = page text). Returns null if nothing is selected in the field. */
function selInfo(field) {
  let sel = "", node = null;
  if (field) {
    sel = field.value.slice(field.selectionStart ?? 0, field.selectionEnd ?? 0);
    if (!sel.trim()) return null;
    node = field;
  } else {
    const s = getSelection();
    sel = String(s || "");
    if (s.rangeCount && sel.trim()) node = s.getRangeAt(0).commonAncestorContainer;
  }
  sel = sel.replace(/\s+/g, " ").trim();
  const el = node ? (node.nodeType === 1 ? node : node.parentElement) : null;
  const block = el?.closest("li, p, td, th, blockquote, h1, h2, h3, h4, .card, .tc-item, .fw-body");
  let context = (block || el)?.innerText || "";
  if (field) context = `${block?.innerText || ""}\n[в поле ответа]: ${field.value}`;
  return { sel, context: context.replace(/\s+\n/g, "\n").trim().slice(0, 1500), where: whereNow(),
    file: current === "ex" ? ex.fileId || "" : "" };
}

document.addEventListener("contextmenu", (e) => {
  if (e.shiftKey || e.target.closest("#ctxMenu")) return;
  const field = e.target.closest("input, textarea");
  if (field && !field.matches(TEXT_FIELDS)) return;
  const info = selInfo(field);
  if (!info) return;                               // in a field without a selection: the normal menu (paste etc.)
  e.preventDefault();
  Object.assign(ctx, info, { x: e.clientX, y: e.clientY });
  showCtx();
});

const ctxKbd = (k) => (hkGet(k) ? `<span class="ctx-kbd">${esc(comboLabel(hkGet(k)).replace(/ \+ /g, "+"))}</span>` : "");
function showCtx() {
  const m = $("#ctxMenu"), s = ctx.sel;
  const ctxVol = `<hr><div class="ctx-vol" title="Громкость озвучки (то же, что в «Статистике»)">
    <span class="ctx-ic say-ic">${SPEAKER}</span>${volHtml("say")}</div>`;
  const short = s.length > 46 ? s.slice(0, 44) + "…" : s;
  m.innerHTML = s ? `<div class="ctx-sel">«${esc(short)}»</div>
      ${!isCyr(s) && s.length <= 180 ? `<button data-act="say"><span class="ctx-ic say-ic">${SPEAKER}</span>Прослушать</button>` : ""}
      <button data-act="dict"><span class="ctx-ic">📖</span>Найти в словаре${ctxKbd("dict")}</button>
      <button data-act="ask"><span class="ctx-ic">💬</span>Спросить Claude${ctxKbd("answers")}</button>
      <hr><button data-act="copy"><span class="ctx-ic">⧉</span>Копировать</button>
      <button data-act="answers"><span class="ctx-ic">🗂</span>Ответы Claude</button>${ctxVol}`
    : `<button data-act="dict"><span class="ctx-ic">📖</span>Словарь${ctxKbd("dict")}</button>
      <button data-act="answers"><span class="ctx-ic">💬</span>Ответы Claude${ctxKbd("answers")}</button>${ctxVol}
      <div class="ctx-hint">Обычное меню браузера — Shift + правый клик.</div>`;
  bindVol(m, () => (s && !isCyr(s) && s.length <= 180 ? s : "Guten Tag"));   // sample = the selection
  m.hidden = false;
  const vw = document.documentElement.clientWidth, vh = innerHeight;
  m.style.left = clamp(ctx.x, 6, vw - m.offsetWidth - 6) + "px";
  m.style.top = (ctx.y + m.offsetHeight > vh - 6 ? Math.max(6, ctx.y - m.offsetHeight) : ctx.y) + "px";
}
const hideCtx = () => { $("#ctxMenu").hidden = true; };
$("#ctxMenu").addEventListener("pointerdown", (e) => { if (!e.target.closest(".vol")) e.preventDefault(); });  // keep the selection (the slider may take focus)
$("#ctxMenu").addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  hideCtx();
  const at = { x: ctx.x + 12, y: ctx.y + 12 };
  ({ say: () => say(ctx.sel), dict: () => openDict(ctx.sel, at), ask: () => openAsk({ ...ctx }, at),
     copy: () => navigator.clipboard?.writeText(ctx.sel).then(() => toast("Скопировано", null, 1500)),
     answers: () => openAnswers(at) })[b.dataset.act]();
});
document.addEventListener("pointerdown", (e) => { if (!e.target.closest("#ctxMenu")) hideCtx(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") hideCtx(); });
window.addEventListener("blur", hideCtx);
window.addEventListener("scroll", hideCtx, true);

/* ── 📖 Find in dictionary ── */
let dictCache = null;
async function dictPoolLoad(force = false) {
  if (!dictCache || force) {
    const r = await api.get("/api/wb");
    dictCache = dictPool(r.entries, r.deck);
  }
  return dictCache;
}

/** Dictionary window: search field on top (DE or RU), results below. Empty q just opens the dictionary. */
async function openDict(q, at) {
  const body = fwWindow("fwDict", "📖 Словарь", { at, defW: 420 });
  body.innerHTML = `<input type="search" class="d-search" placeholder="Слово по-немецки или по-русски…" spellcheck="false" autocomplete="off">
    <div class="d-res"><div class="muted">Ищу…</div></div>`;
  const inp = $(".d-search", body), res = $(".d-res", body);
  inp.value = q || "";
  if (!q) inp.focus();                 // right away, so the first keystrokes are not lost while the dictionary loads
  let timer = 0, pool = null;
  const run = () => {
    if (!pool) return;
    const v = inp.value.replace(/\s+/g, " ").trim();
    if (v) renderDict(res, v, pool);
    else res.innerHTML = '<div class="muted">Начни вводить — ищу в твоём Wörterbuch и в словах уроков (и формы: spricht, Tische, gesprochen).</div>';
  };
  inp.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(run, 180); });
  pool = await dictPoolLoad();
  run();
}

function dictWord(it) {
  if (!it.de) return `<span class="muted">— <i>Claude подберёт</i></span>`;
  return `${it.article ? `<span class="art-${it.article}">${it.article}</span> ` : ""}${esc(it.de)}`;
}
const dictSrc = (it) => it.src === "deck" ? "📘 слова уроков"
  : `${STATUS[it.status]?.[0] || ""} мой словарь — ${STATUS[it.status]?.[1] || ""}`;

/** Verb: full Präsens + Perfekt, one form per line with a pronoun (ich sage … sie/Sie sagen, er hat gesagt).
 *  Irregular forms are highlighted. Each line is clickable and spoken. */
function dictKonjHtml(it) {
  const pron = { er: "er", sie: "sie/Sie" };
  const rows = it.table.map((r) => sayPart(`<span class="dk-p">${pron[r.key] || r.label}</span><span class="dk-f${r.special ? " special" : ""}">${esc(r.form)}</span>`,
    (r.key === "sie" ? "sie" : pron[r.key] || r.label) + " " + r.form));
  if (it.perfekt) rows.push(sayPart(`<span class="dk-p">Perfekt</span><span class="dk-f">${/^(hat|ist)\s/.test(it.perfekt) ? "er " : ""}${esc(it.perfekt)}</span>`,
    /^(hat|ist)\s/.test(it.perfekt) ? "er " + it.perfekt : it.perfekt));
  return `<div class="dc-konj">${rows.join("")}</div>`;
}

function dictCardHtml(it) {
  const konj = it.type === "verb" && Array.isArray(it.table) && it.table.length;
  const forms = formsHtml({ plural: it.plural, plural_full: it.pluralFull, forms: konj ? { opposite: it.opposite }
    : { ...(it.konj || {}), er: it.er, perfekt: it.perfekt, opposite: it.opposite } });
  const full = (it.article ? it.article + " " : "") + it.de;
  return `<div class="dcard">
    <div class="dc-head"><span class="dc-word">${dictWord(it)}</span>${it.de ? sayBtn(full) : ""}</div>
    ${it.ru ? `<div class="dc-ru">${esc(it.ru)}</div>` : ""}
    ${konj ? dictKonjHtml(it) : ""}
    ${forms ? `<div class="dc-forms">${forms}</div>` : ""}
    ${it.example ? `<div class="dc-ex"><i>${esc(it.example)}</i>${sayBtn(it.example)}</div>` : ""}
    <div class="dc-meta">${[WB_TYPE_FILTER[it.type], it.lesson ? (/^\d+$/.test(it.lesson) ? "Lektion " + esc(it.lesson) : esc(it.lesson)) : "", dictSrc(it)].filter(Boolean).join(" · ")}</div>
  </div>`;
}

function renderDict(body, q, pool, pick = null) {
  const { exact, probable } = dictLookup(q, pool);
  const cands = [...exact, ...probable];
  const row = (it) => `<button type="button" class="d-row" data-i="${cands.indexOf(it)}"><span class="d-w">${dictWord(it)}</span><span class="d-ru">${esc(it.ru || "")}</span></button>`;
  let html = `<div class="dq"><span>«${esc(q)}»</span>${!isCyr(q) && !(exact.length === 1 && !pick) ? sayBtn(q) : ""}</div>`;
  if (pick) {
    html += (cands.length > 1 ? `<button type="button" class="d-back">← все варианты</button>` : "") + dictCardHtml(pick);
  } else {
    if (exact.length === 1) html += dictCardHtml(exact[0]);
    else if (exact.length > 1) html += `<div class="d-sub">Нашлось несколько — выбери:</div><div class="d-list">${exact.map(row).join("")}</div>`;
    else html += `<div class="d-none">В словаре этого нет — можно добавить:</div>${dictAddHtml(q)}`;
    if (probable.length) html += `<div class="d-sub">Вероятные варианты</div><div class="d-list">${probable.map(row).join("")}</div>`;
  }
  body.innerHTML = html;
  $$(".d-row", body).forEach((b) => b.onclick = () => renderDict(body, q, pool, cands[+b.dataset.i]));
  const back = $(".d-back", body);
  if (back) back.onclick = () => renderDict(body, q, pool);
  bindDictAdd(body, q);
}

function guessEntry(q) {
  if (isCyr(q)) return { type: "noun", article: "", de: "", ru: q };
  const m = q.match(/^(der|die|das)\s+(.+)$/i);
  if (m) return { type: "noun", article: m[1].toLowerCase(), de: m[2], ru: "" };
  const one = !/\s/.test(q);
  const type = !one ? "phrase" : /^\p{Lu}/u.test(q) ? "noun" : /(en|ern|eln)$/.test(q) ? "verb" : "adj";
  return { type, article: "", de: q.replace(/[.,!?;:]+$/, ""), ru: "" };
}

function dictAddHtml(q) {
  const g = guessEntry(q);
  return `<div class="d-add" data-type="${g.type}" data-art="${g.article}">
    <div class="seg sm d-type">${Object.entries(WB_TYPES).map(([k, t]) => `<button type="button" data-t="${k}" class="${g.type === k ? "on" : ""}">${t}</button>`).join("")}</div>
    <div class="seg sm d-art" ${g.type === "noun" ? "" : "hidden"}>${["der", "die", "das"].map((a) => `<button type="button" data-a="${a}" class="art-${a} ${g.article === a ? "on" : ""}">${a}</button>`).join("")}</div>
    <label>По-немецки<input type="text" data-k="de" value="${esc(g.de)}" placeholder="можно пусто — Claude подберёт" spellcheck="false" autocomplete="off"></label>
    <label>Перевод<input type="text" data-k="ru" value="${esc(g.ru)}" placeholder="можно пусто — Claude допишет" autocomplete="off"></label>
    <div class="d-actions"><button type="button" class="btn primary small" data-add>＋ Добавить в Wörterbuch</button><span class="muted d-msg"></span></div>
  </div>`;
}

function bindDictAdd(body, q) {
  const box = $(".d-add", body);
  if (!box) return;
  $$(".d-type button", box).forEach((b) => b.onclick = () => {
    box.dataset.type = b.dataset.t;
    $$(".d-type button", box).forEach((x) => x.classList.toggle("on", x === b));
    $(".d-art", box).hidden = b.dataset.t !== "noun";
  });
  $$(".d-art button", box).forEach((b) => b.onclick = () => {
    box.dataset.art = box.dataset.art === b.dataset.a ? "" : b.dataset.a;
    $$(".d-art button", box).forEach((x) => x.classList.toggle("on", x.dataset.a === box.dataset.art));
  });
  $("[data-add]", box).onclick = async () => {
    const v = (k) => $(`[data-k=${k}]`, box).value.trim();
    const entry = { type: box.dataset.type, article: box.dataset.type === "noun" ? box.dataset.art : "", de: v("de"), ru: v("ru"), forms: {} };
    if (!entry.de && !entry.ru) { $(".d-msg", box).textContent = "⚠ Впиши слово или перевод."; return; }
    const r = await api.post("/api/wb/save", { entry });
    if (r.error) { $(".d-msg", box).textContent = "⚠ " + r.error; return; }
    dictCache = null;
    $(".d-actions", box).innerHTML = `<span class="ok-msg">✓ Добавлено — ⏳ на проверке у Claude.</span>
      <button type="button" class="btn small claude-btn" data-check>› Claude, проверь сейчас</button>`;
    $$(".d-add input, .d-add .seg button", body).forEach((x) => (x.disabled = true));
    $("[data-check]", box).onclick = async (ev) => {
      ev.target.disabled = true; ev.target.textContent = "⏳ Claude проверяет…";
      await api.post("/api/wb/claude", {});
      for (;;) {
        await new Promise((res) => setTimeout(res, 3000));
        const j = await api.get("/api/wb/claude").catch(() => ({}));
        if (!j.running) break;
      }
      renderDict(body, r.entry.de || q, await dictPoolLoad(true));
    };
  };
}

/* ── 💬 Ask Claude about the selected fragment ── */
const askWin = { sel: "", context: "", where: "", file: "", items: [] };

function openAsk(c, at) {
  Object.assign(askWin, { sel: c.sel, context: c.context, where: c.where, file: c.file, items: [] });
  fwWindow("fwAsk", "💬 Спросить Claude", { at, defW: 460 });
  renderAskWin();
  $("#fwAsk .tc-input")?.focus();
}

const askItemHtml = (it) => `<div class="tc-item">
    <div class="tc-q"><span class="tc-lbl">💬 Твой вопрос</span><div class="tc-qtext">${esc(it.q || "(объясни этот фрагмент)")}</div></div>
    ${askAnswerHtml(it)}</div>`;

function renderAskWin() {
  const el = $("#fwAsk");
  if (!el || el.hidden) return;
  const body = $(".fw-body", el);
  const draft = $(".tc-input", body)?.value || "";
  body.innerHTML = `<div class="fw-where">${esc(askWin.where)}</div><blockquote class="fw-sel">${esc(askWin.sel)}</blockquote>
    ${askWin.items.map(askItemHtml).join("")}
    <div class="ask-new"><textarea class="tc-input" rows="2" placeholder="${askWin.items.length ? "Ещё вопрос по этому фрагменту…" : "Что непонятно? Можно оставить пустым — Claude объяснит фрагмент."}">${esc(draft)}</textarea>
      <div class="ask-row"><button type="button" class="btn small claude-btn" data-ask-go>› Claude</button><span class="muted">Ctrl+Enter</span>
      <button type="button" class="btn small ghost" data-answers style="margin-left:auto">🗂 Все ответы</button></div></div>`;
  const t = $(".tc-input", body);
  growArea(t);
  t.addEventListener("input", () => growArea(t));
  const go = async () => {
    const r = await api.post("/api/asks", { src: "sel", sel: askWin.sel, context: askWin.context, where: askWin.where, file: askWin.file, q: t.value.trim() });
    if (r.error) { toast("⚠ " + r.error); return; }
    t.value = "";
    askWin.items.push(r);
    renderAskWin();
    pollAsks();
  };
  t.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); go(); } });
  $("[data-ask-go]", body).onclick = go;
  $("[data-answers]", body).onclick = () => openAnswers();
}

/* ── 🗂 Claude answers: list of titles (newest first), click to expand ── */
const answersWin = { items: [], open: new Set() };

/** Title in the list: the one Claude gave («Заголовок: …» in the answer), otherwise the selected fragment. */
function ansHead(it) {
  const h = it.head || (it.sel || "").replace(/\s+/g, " ").trim();
  return h.length > 64 ? h.slice(0, 62) + "…" : h || "(без заголовка)";
}

async function openAnswers(at) {
  const body = fwWindow("fwAnswers", "💬 Ответы Claude", { at, defW: 500 });
  body.innerHTML = '<div class="muted">Загружаю…</div>';
  const r = await api.get("/api/asks").catch(() => ({ items: [] }));
  answersWin.items = r.items || [];
  renderAnswersWin();
  pollAsks();
}

function renderAnswersWin() {
  const el = $("#fwAnswers");
  if (!el || el.hidden) return;
  const body = $(".fw-body", el);
  if (!answersWin.items.length) {
    body.innerHTML = '<div class="muted">Пока пусто. Выдели слово или фразу → правый клик → «Спросить Claude».</div>';
    return;
  }
  const when = (it) => it.at.slice(8, 10) + "." + it.at.slice(5, 7) + " " + it.at.slice(11, 16);
  const src = (it) => (it.where || "").split(" · ")[0];          // «Tag05 · глава …» → «Tag05»
  const state = (it) => it.status === "pending" ? '<span class="ans-st" title="Claude думает">⏳</span>'
    : it.status === "error" ? '<span class="ans-st" title="Ошибка">⚠</span>' : "";
  const scroll = body.scrollTop;
  body.innerHTML = `<div class="ans-list">${answersWin.items.map((it) => {
    const open = answersWin.open.has(it.id);
    return `<div class="ans-item${open ? " open" : ""}">
      <button type="button" class="ans-head" data-ans-open="${it.id}" aria-expanded="${open}">
        <span class="ans-chev">▸</span><span class="ans-title">${esc(ansHead(it))}</span>${state(it)}
        <span class="ans-when">${esc(when(it))}${src(it) ? " · " + esc(src(it)) : ""}</span></button>
      ${open ? `<div class="ans-body">
        <div class="ans-meta"><span>${esc(it.where || "")}</span>
          <button type="button" class="fw-btn" data-ans-del="${it.id}" title="Удалить этот ответ">🗑</button></div>
        <blockquote class="fw-sel">${esc(it.sel || "")}</blockquote>${askItemHtml(it)}</div>` : ""}
    </div>`;
  }).join("")}</div>`;
  body.scrollTop = scroll;
  $$("[data-ans-open]", body).forEach((b) => b.onclick = () => {
    const id = b.dataset.ansOpen;
    answersWin.open.has(id) ? answersWin.open.delete(id) : answersWin.open.add(id);
    renderAnswersWin();
  });
  $$("[data-ans-del]", body).forEach((b) => b.onclick = async () => {
    await api.post("/api/asks/delete", { id: b.dataset.ansDel });
    answersWin.items = answersWin.items.filter((i) => i.id !== b.dataset.ansDel);
    answersWin.open.delete(b.dataset.ansDel);
    renderAnswersWin();
  });
}

/* ═════════════════ Hotkeys (set in «Statistics») ═════════════════
   Stored by e.code (physical key), so Alt+W also works in the Russian layout (Alt+Ц). */
const HOTKEYS = {
  dict: { title: "📖 Словарь (с выделенным словом — сразу поиск)", def: "Alt+KeyW",
          run: () => toggleFw("fwDict", () => openDict(selText())) },
  answers: { title: "💬 С выделением — спросить Claude, без — Ответы Claude", def: "Alt+KeyC", run: () => hkAsk() },
};
/** Alt+C: with a selection (in text or an answer field) opens «Ask Claude» next to it; otherwise «Claude answers». */
function hkAsk() {
  const a = document.activeElement;
  let field = a?.matches?.(TEXT_FIELDS) ? a : null;
  let info = selInfo(field);
  if (!info && field) { field = null; info = selInfo(null); }   // focus is in an empty field but the selection is in the text
  if (!info?.sel) return toggleFw("fwAnswers", () => openAnswers());
  const s = getSelection();
  const r = (!field && s.rangeCount ? s.getRangeAt(0) : field)?.getBoundingClientRect();
  openAsk(info, r ? { x: r.left, y: r.bottom + 8 } : undefined);
}
const hkGet = (k) => lsGet("hk." + k, HOTKEYS[k].def);
const selText = () => { const s = (getSelection()?.toString() || "").replace(/\s+/g, " ").trim(); return s.length <= 80 ? s : ""; };
/** Window already open and on top → close it; otherwise open/raise it. */
function toggleFw(id, open) {
  const el = $("#" + id);
  const top = $$(".fw:not([hidden])").sort((a, b) => (+b.style.zIndex || 0) - (+a.style.zIndex || 0))[0];
  if (el && !el.hidden && el === top && !selText()) el.hidden = true;
  else open();
}
function comboOf(e) {
  if (["Control", "Alt", "Shift", "Meta", "AltGraph"].includes(e.key) || !e.code) return "";
  return [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", e.metaKey && "Meta", e.code].filter(Boolean).join("+");
}
const comboLabel = (c) => c ? c.split("+").map((p) => p.replace(/^Key/, "").replace(/^Digit/, "")).join(" + ") : "—";
let hkCapture = null;           // waiting for a key combination to assign: global hotkeys are off
document.addEventListener("keydown", (e) => {
  if (hkCapture || e.repeat || !(e.ctrlKey || e.altKey || e.metaKey)) return;
  const c = comboOf(e);
  const k = c && Object.keys(HOTKEYS).find((k) => hkGet(k) === c);
  if (!k) return;
  e.preventDefault(); e.stopPropagation();
  hideCtx();
  HOTKEYS[k].run();
}, true);

/* ═════════════════ «Claude finished» notice: sound + a window above the tabs ═════════════════
   Sound: Web Audio (the audio context is unlocked by the first click/key in Studio).
   Window: a small Chrome popup (popup.html, in Studio style) shown above other tabs when Studio is not
   in front. Chrome shows it only if popups are allowed for Studio. */
const notifyOpt = (k) => lsGet("notify." + k, true);
let audioCtx = null;
function unlockAudio() {
  try {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
  } catch { /* no sound */ }
}
["pointerdown", "keydown"].forEach((ev) => document.addEventListener(ev, unlockAudio, { capture: true, passive: true }));

/** Soft three-note chime (ok = false: two falling notes, something went wrong). */
function chime(ok = true) {
  unlockAudio();
  const vol = volGet("notify") / 100;
  if (!audioCtx || !vol) return;
  const peak = 0.28 * vol * vol;                       // square of the value: perceived loudness changes more evenly
  const t0 = audioCtx.currentTime + 0.05;
  const notes = ok ? [[659.25, 0], [880, 0.14], [1318.5, 0.28]] : [[523.25, 0], [392, 0.18]];
  notes.forEach(([f, dt]) => {
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = "sine"; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t0 + dt);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t0 + dt + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 0.9);
    o.connect(g).connect(audioCtx.destination);
    o.start(t0 + dt); o.stop(t0 + dt + 1);
  });
}

/** Open the notice window. Returns false if Chrome blocked it. */
function popupNotice({ title, text, review = "", ok = true }) {
  if (DEMO) return false;            // the demo has no popup.html: toast and sound are enough
  const w = 400, h = 210;
  const left = (screen.availLeft || 0) + screen.availWidth - w - 24, top = (screen.availTop || 0) + screen.availHeight - h - 48;
  const url = "/popup.html?" + new URLSearchParams({ title, text, review, ok: ok ? "1" : "0" });
  let win = null;
  try { win = window.open(url, "deutschStudioNotice", `popup,width=${w},height=${h},left=${left},top=${top}`); } catch { win = null; }
  if (!win) return false;
  try { win.focus(); } catch { /* ok */ }
  return true;
}

let titleBlink = null;
function blinkTitle(text) {
  if (titleBlink || !document.hidden) return;
  const orig = document.title;
  let on = false;
  titleBlink = setInterval(() => { on = !on; document.title = on ? text : orig; }, 1200);
  const stop = () => { if (document.hidden) return; clearInterval(titleBlink); titleBlink = null; document.title = orig;
    document.removeEventListener("visibilitychange", stop); };
  document.addEventListener("visibilitychange", stop);
}

/** Claude finished background work on a review (part/Tag/🛠/Quiz check or answers to questions). */
function notifyReviewDone(j) {
  const mark = j.id + "|" + j.kind + "|" + j.finished;
  if (lsGet("notify.last", "") === mark) return;          // several Studio tabs open: only one announces
  lsSet("notify.last", mark);
  const title = !j.ok ? "⚠ Проверка не удалась" : j.kind === "answers" ? "✅ Ответы учтены" : "📝 Разбор готов";
  const text = j.ok ? reviewLabel(j.id) : (j.message || "").replace(/^⚠\s*/, "").slice(0, 160);
  if (notifyOpt("sound")) chime(!!j.ok);
  const away = document.hidden || !document.hasFocus();
  if (away) blinkTitle("🔔 " + title);
  if (away && notifyOpt("popup")) showNotice({ title, text, review: j.ok ? j.id : "", ok: !!j.ok }).then((how) => {
    if (!how) setTimeout(() => toast("Уведомление поверх вкладок не показалось: поставь расширение Studio или разреши всплывающие окна."
      + " Подробнее — во вкладке «Статистика».", () => (location.hash = "#stats"), 30000), 25000);
  });
}

/* Extension «Deutsch Studio — уведомления» (extension/ folder): a card right inside the open tab.
   Talks to its relay.js via window.postMessage: ping → pong (installed?), notify → ack (shown?). */
const ext = { ver: null, acks: new Map() };
window.addEventListener("message", (e) => {
  if (e.source !== window || e.origin !== location.origin || !e.data) return;
  if (e.data.type === "studio-ext-pong" && !ext.ver) { ext.ver = e.data.version; renderNotifyState(); }
  if (e.data.type === "studio-ext-ack") { ext.acks.get(e.data.id)?.(e.data.shown); ext.acks.delete(e.data.id); }
});
window.postMessage({ type: "studio-ext-ping" }, location.origin);
function extNotice(data) {
  return new Promise((done) => {
    if (!ext.ver) return done(false);
    const id = Math.random().toString(36).slice(2);
    ext.acks.set(id, done);
    window.postMessage({ type: "studio-ext-notify", id, data }, location.origin);
    setTimeout(() => { if (ext.acks.delete(id)) done(false); }, 5000);
  });
}
/** Notice above the tabs: the extension (card in the tab), else a Chrome window. Returns "ext" | "window" | "". */
async function showNotice(n) {
  if (await extNotice(n)) return "ext";
  return popupNotice(n) ? "window" : "";
}
function renderNotifyState() {
  const el = $("#extState");
  if (el) el.innerHTML = ext.ver ? `✓ Расширение Studio установлено (v${esc(ext.ver)}) — карточка появится прямо во вкладке, где ты сейчас.`
    : `Расширение не установлено — будет отдельное окно Chrome. Чтобы карточка была прямо во вкладке: Chrome → <code>chrome://extensions</code>
       → справа вверху «Режим разработчика» → «Загрузить распакованное расширение» → папка <code>E:\\Deutsch\\Deutsch\\extension</code>,
       потом обнови эту страницу.`;
}

// «Open review» button in the notice window
window.addEventListener("message", (e) => {
  if (e.origin !== location.origin || e.data?.type !== "studio-open-review") return;
  window.focus();
  if (e.data.review) showReview(e.data.review);
});

function hotkeySettingsHtml() {
  return `<h2>Горячие клавиши</h2>
    <div class="hk-list">${Object.entries(HOTKEYS).map(([k, h]) => `<div class="setting hk-row">
      <span class="hk-name">${esc(h.title)}</span>
      <button type="button" class="btn ghost hk-key" data-hk="${k}" title="Нажми и введи новое сочетание">${esc(comboLabel(hkGet(k)))}</button>
      ${hkGet(k) !== h.def ? `<button type="button" class="linkbtn" data-hk-reset="${k}">по умолчанию (${esc(comboLabel(h.def))})</button>` : ""}
    </div>`).join("")}</div>
    <p class="mine">Нажми на сочетание и введи новое (нужен Ctrl или Alt; Esc — отмена, Backspace — выключить).
      Работает в любой раскладке. Повторное нажатие закрывает окно.</p>
    <h2>Громкость</h2>
    <div class="vol-list">${Object.entries(VOL).map(([k, t]) => `<div class="setting vol-row">
      <span class="vol-name">${t}</span>${volHtml(k)}</div>`).join("")}</div>
    <p class="mine">Отпусти ползунок — прозвучит пример. Громкость озвучки можно менять и в меню по правому клику.</p>
    <h2>Когда Claude закончил проверку</h2>
    <div class="facets">
      <label><input type="checkbox" data-notify="sound" ${notifyOpt("sound") ? "checked" : ""}> 🔔 Звуковой сигнал</label>
      <label><input type="checkbox" data-notify="popup" ${notifyOpt("popup") ? "checked" : ""}> 📣 Карточка поверх других вкладок (если Studio сейчас не на экране)</label>
    </div>
    <div class="setting"><button type="button" class="btn ghost" id="notifyTest">Проверить</button>
      <span class="mine" id="notifyTestMsg">Звук — сразу, карточка — через 6 с: успей переключиться на другую вкладку.</span></div>
    <p class="mine" id="extState"></p>
    <p class="mine">Без расширения окно появляется, только если Chrome разрешает Studio всплывающие окна: если его нет —
      справа в адресной строке Studio значок 🚫 «Всплывающие окна заблокированы» → «Всегда разрешать…» → «Готово».</p>`;
}

function renderHkSettings() { const el = $("#hkSettings"); if (el) { el.innerHTML = hotkeySettingsHtml(); bindHotkeySettings(); renderNotifyState(); } }

function bindHotkeySettings() {
  $$("[data-hk]").forEach((b) => b.addEventListener("click", () => {
    if (hkCapture) return;
    const k = b.dataset.hk;
    b.textContent = "Нажми сочетание…"; b.classList.add("capturing");
    hkCapture = (e) => {
      if (["Control", "Alt", "Shift", "Meta", "AltGraph"].includes(e.key)) return;
      e.preventDefault(); e.stopPropagation();
      const c = comboOf(e);
      if (e.key === "Escape") { /* cancelled */ }
      else if (e.key === "Backspace" && !e.ctrlKey && !e.altKey) lsSet("hk." + k, "");
      else if (!(e.ctrlKey || e.altKey || e.metaKey)) { b.textContent = "Нужен Ctrl или Alt…"; return; }
      else {
        const other = Object.keys(HOTKEYS).find((o) => o !== k && hkGet(o) === c);
        if (other) { b.textContent = "Уже занято: " + HOTKEYS[other].title.split(" (")[0]; return; }
        lsSet("hk." + k, c);
      }
      document.removeEventListener("keydown", hkCapture, true);
      hkCapture = null;
      renderHkSettings();
    };
    document.addEventListener("keydown", hkCapture, true);
  }));
  $$("[data-hk-reset]").forEach((b) => b.addEventListener("click", () => { localStorage.removeItem("hk." + b.dataset.hkReset); renderHkSettings(); }));
  $$("[data-notify]").forEach((cb) => cb.addEventListener("change", () => lsSet("notify." + cb.dataset.notify, cb.checked)));
  bindVol($("#hkSettings"));
  $("#notifyTest").addEventListener("click", () => {
    chime(true);
    const msg = $("#notifyTestMsg");
    let n = 6;
    msg.textContent = `Карточка появится через ${n} с…`;
    const t = setInterval(async () => {
      if (--n > 0) { if (document.contains(msg)) msg.textContent = `Карточка появится через ${n} с…`; return; }
      clearInterval(t);
      const how = await showNotice({ title: "📝 Разбор готов", text: "Так будет выглядеть уведомление (проверка)." });
      if (document.contains(msg)) msg.textContent = how === "ext" ? "✓ Карточка показана во вкладке." : how ? "✓ Окно открылось (расширения нет)."
        : "✗ Не показалось: нет расширения, а Chrome заблокировал окно (см. ниже).";
      if (!how) toast("Chrome заблокировал окно: поставь расширение Studio или разреши всплывающие окна (см. «Статистика»).", null, 15000);
    }, 1000);
  });
}

/* ═════════════════ Statistics ═════════════════ */

async function initStats() {
  $("#stats").innerHTML = '<div class="empty">Загрузка…</div>';
  const { vocab: v, files, overrides: ov = [] } = await api.get("/api/stats");
  const ovStatus = (o) => !o.verdict ? "⏳ ждёт проверки"
    : o.verdict === "ok" ? "✓ засчитано" : "✗ не засчитано — слово снова в повторении";
  const ovHtml = ov.length ? `<table><tr><th>Дата</th><th>Слово</th><th>Твой ответ</th><th>Ожидалось</th><th>Вердикт Claude</th></tr>
    ${ov.map((o) => `<tr><td>${esc(o.ts.slice(5, 10).split("-").reverse().join("."))}</td><td>${esc(o.ru)}</td>
      <td><b>${esc(o.given)}</b></td><td>${esc(o.expected)}</td>
      <td>${ovStatus(o)}${o.comment ? `<div class="mine">${esc(o.comment)}</div>` : ""}</td></tr>`).join("")}</table>`
    : '<p class="mine">Пока нет. Сюда попадают ответы, где ты нажал «Я был прав», — Claude проверяет их на вечерней проверке.</p>';
  const colors = ["#9aa0a6", "#d9534f", "#f0ad4e", "#5bc0de", "#3a87ad", "#5cb85c", "#2e7d32"];
  const names = ["не начаты", "1 день", "3 дня", "неделя", "2 недели", "месяц", "2 месяца"];
  const bars = Object.entries(v.boxes).map(([b, n]) => n ? `<div style="flex:${n};background:${colors[b]}" title="${names[b]}: ${n}">${n}</div>` : "").join("");
  $("#stats").innerHTML = `
    <div class="tiles">
      <div class="tile"><div class="v">${v.due_today}</div><div class="l">к повторению сегодня</div></div>
      <div class="tile"><div class="v">${v.reviewed_today}</div><div class="l">ответов сегодня (верно ${v.correct_today})</div></div>
      <div class="tile"><div class="v">${v.streak_days} 🔥</div><div class="l">дней подряд</div></div>
      <div class="tile"><div class="v">${v.accuracy_7d ?? "—"}${v.accuracy_7d != null ? "%" : ""}</div><div class="l">точность за 7 дней</div></div>
    </div>
    <h2>Слова: ${v.total}</h2>
    <div class="boxes">${bars}</div>
    <div class="legend">${names.map((n, i) => `<span><i style="background:${colors[i]}"></i>${n}</span>`).join("")}</div>
    <div class="setting">Новых слов в день: <input type="number" id="npd" min="0" max="100" value="${v.new_per_day}"> <span id="npdOk" class="mine"></span></div>
    <h2>Предложения</h2>
    <p class="mine">Переведи русское предложение на немецкий — ответ проверяет Claude. В предложениях — слова, которые ты уже учишь
      в тренажёре, и пройденная грамматика. Пул пополняется сам, когда новых мало.</p>
    <div class="setting">Предложений в день: <input type="number" id="spd" min="0" max="30" value="${v.satz_per_day ?? 6}"> <span id="spdOk" class="mine"></span>
      <span class="mine">· в пуле ${v.satz_total ?? 0}, доступно новых ${v.satz_fresh ?? 0}, пройдено ${v.satz_done ?? 0}</span></div>
    <div class="setting">Глагол + слово в день: <input type="number" id="vpd" min="0" max="20" value="${v.verb_per_day ?? 3}"> <span id="vpdOk" class="mine"></span>
      <span class="mine">· каждый изученный глагол раз в неделю — новым предложением со словом, которое ты учишь
        (глаголов в работе: ${v.verb_akk ?? 0}, не подходят: ${v.verb_no_akk ?? 0}; было ${v.verb_seen ?? 0}, верно с первого раза ${v.verb_done ?? 0})</span></div>
    <h2>Тренировка форм слов</h2>
    <p class="mine">Отдельные карточки на формы. Появляются для слов, которые ты уже знаешь (после пары правильных ответов).</p>
    <div class="facets">${Object.entries(v.facet_titles || {}).map(([k, t]) =>
      `<label><input type="checkbox" data-facet="${k}" ${v.facets.includes(k) ? "checked" : ""}> ${esc(t)}</label>`).join("")}</div>
    ${v.wb_pending ? `<p>📖 В Wörterbuch на проверке у Claude: <b>${v.wb_pending}</b></p>` : ""}
    <div id="hkSettings">${hotkeySettingsHtml()}</div>
    <h2>Проблемные слова</h2>
    ${v.problem_words.length ? `<table><tr><th>Слово</th><th>Мн. ч.</th><th>Перевод</th><th>Ошибок</th></tr>
      ${v.problem_words.map((w) => `<tr><td><b>${esc(w.de)}</b></td><td>${esc(w.plural || "")}</td><td>${esc(w.ru)}</td><td>${w.lapses}</td></tr>`).join("")}</table>`
      : '<p class="mine">Пока нет — значит, всё идёт хорошо (или ещё не начинали 🙂).</p>'}
    <h2>Спорные ответы («Я был прав»)</h2>
    ${ovHtml}
    <h2>Упражнения</h2>
    <table><tr><th>Файл</th><th>Задания</th><th>Выполнено</th><th>Обновлено</th></tr>
      ${files.filter((f) => f.blanks).map((f) => `<tr><td>${esc(f.id)}</td><td>${f.ex_done ?? f.filled} / ${f.ex_total ?? f.blanks}</td><td>${f.pct ?? "—"}%${f.fix ? ` <span class="mine">· 🛠 ${f.fix.pct}%</span>` : ""}</td><td>${f.updated ? f.updated.replace("T", " ").slice(0, 16) : "—"}</td></tr>`).join("")}
    </table>`;
  $$("[data-facet]").forEach((cb) => cb.addEventListener("change", async () => {
    await api.post("/api/settings", { facets: $$("[data-facet]").filter((x) => x.checked).map((x) => x.dataset.facet) });
  }));
  $("#vpd").addEventListener("change", async (e) => {
    const r = await api.post("/api/settings", { verb_per_day: +e.target.value });
    $("#vpdOk").textContent = "сохранено: " + r.verb_per_day;
  });
  $("#spd").addEventListener("change", async (e) => {
    const r = await api.post("/api/settings", { satz_per_day: +e.target.value });
    $("#spdOk").textContent = "сохранено: " + r.satz_per_day;
  });
  $("#npd").addEventListener("change", async (e) => {
    const r = await api.post("/api/settings", { new_per_day: +e.target.value });
    $("#npdOk").textContent = "сохранено: " + r.new_per_day;
  });
  bindHotkeySettings(); renderNotifyState();
}

/* ═════════════════ Server power off / on ═════════════════ */

function askConfirm(title, html, yes = "OK", yesCls = "primary") {
  return new Promise((done) => {
    const back = $("#dlg");
    $("#dlgTitle").textContent = title;
    $("#dlgBody").innerHTML = html;
    $("#dlgYes").textContent = yes;
    $("#dlgYes").className = "btn " + yesCls;
    back.hidden = false;
    $("#dlgYes").focus();
    const close = (v) => { back.hidden = true; document.removeEventListener("keydown", key, true); done(v); };
    const key = (e) => {
      if (e.key === "Escape") { e.stopPropagation(); close(false); }
      if (e.key === "Enter") { e.preventDefault(); close(true); }
    };
    document.addEventListener("keydown", key, true);
    $("#dlgYes").onclick = () => close(true);
    $("#dlgNo").onclick = () => close(false);
    back.onclick = (e) => { if (e.target === back) close(false); };
  });
}

const srv = { up: true, fast: 0, timer: null };
const PWR_SVG = '<svg class="pwr" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 3v8"/><path d="M6.3 6.8a8 8 0 1 0 11.4 0"/></svg>';

async function serverUp() {
  try { return (await (await fetch("/api/ping", { cache: "no-store" })).json()).app === "deutsch-studio"; }
  catch { return false; }
}

function setServerUp(up) {
  const was = srv.up;
  srv.up = up;
  const b = $("#powerBtn");
  b.innerHTML = up ? PWR_SVG + "Выключить" : "▶ Включить";
  b.title = up ? "Выключить сервер Studio" : "Запустить сервер Studio";
  b.classList.toggle("off", !up);
  b.disabled = false;
  $("#restartBtn").hidden = !up;
  $("#offBar").hidden = up;
  if (up && !was) {
    srv.fast = 0;
    setSaveState("Studio снова включён ✓");
    toast("✅ Studio снова включён");
    flushSave();
  }
  if (!up) setSaveState("💤 Studio выключен", "err");
}

async function serverLoop() {
  clearTimeout(srv.timer);
  const up = await serverUp();
  if (up !== srv.up) setServerUp(up);
  if (srv.fast > 0 && --srv.fast === 0 && !up) {
    $("#powerBtn").disabled = false;
    toast("Studio не запустился. Браузер спрашивал разрешение открыть приложение? Нажми «Включить» ещё раз или запусти ярлык на рабочем столе.", null, 12000);
  }
  srv.timer = setTimeout(serverLoop, srv.fast > 0 ? 700 : up ? 20000 : 2500);
}

async function powerOff() {
  await flushSave();
  let busy = [];
  try { busy = (await api.get("/api/busy")).busy || []; } catch { /* server already down */ }
  const warn = busy.length
    ? `<p class="warn">⚠ Сейчас ${esc(busy.join("; "))} — это оборвётся.</p>` : "";
  const ok = await askConfirm("Выключить Studio?",
    `<p>Пока Studio выключен, ответы не сохраняются, а задания и мини-тесты из бота не забираются.</p>${warn}
     <p>Включить снова — кнопкой «▶ Включить» здесь же или ярлыком на рабочем столе.</p>`,
    "Выключить", "danger");
  if (!ok) return;
  try { await api.post("/api/shutdown", {}); } catch { /* ok: the server may have closed the connection */ }
  setServerUp(false);
  srv.fast = 0;
  clearTimeout(srv.timer);
  srv.timer = setTimeout(serverLoop, 2500);
}

function powerOn() {
  $("#powerBtn").disabled = true;
  setSaveState("Запускаю Studio…", "saving");
  srv.fast = 30;   // ≈ 20 s of frequent polling
  location.href = "deutsch-studio://start";   // protocol → pythonw studio/server.py start (see studio/install.ps1)
  clearTimeout(srv.timer);
  srv.timer = setTimeout(serverLoop, 700);
}

/** «Restart»: the server starts a new process (fresh server.py), the page reloads (fresh app.js/css). */
async function restartServer() {
  await flushSave();
  let busy = [];
  try { busy = (await api.get("/api/busy")).busy || []; } catch { /* server already down */ }
  const warn = busy.length ? `<p class="warn">⚠ Сейчас ${esc(busy.join("; "))} — это оборвётся.</p>` : "";
  const ok = await askConfirm("Перезапустить Studio?",
    `<p>Сервер выключится и сразу запустится заново — так подхватываются обновления Studio. Ответы уже сохранены.</p>${warn}`,
    "Перезапустить");
  if (!ok) return;
  const pid = async () => { try { return (await (await fetch("/api/ping", { cache: "no-store" })).json()).pid; } catch { return null; } };
  const old = await pid();
  clearTimeout(srv.timer);
  $("#restartBtn").disabled = $("#powerBtn").disabled = true;
  setSaveState("⟳ Перезапускаю Studio…", "saving");
  let r = null;
  if (old) try { r = await api.post("/api/restart", {}); } catch { /* ok: the server may have closed the connection */ }
  if (!old || r?.error) {   // old server.py (ping without pid, no /api/restart): restart it by hand once
    $("#restartBtn").disabled = $("#powerBtn").disabled = false;
    setSaveState("");
    toast("Этот запуск Studio ещё старый и не умеет перезапускаться. Один раз: «Выключить» → «▶ Включить» — дальше кнопка заработает.", null, 12000);
    srv.timer = setTimeout(serverLoop, 20000);
    return;
  }
  for (let i = 0; i < 60; i++) {   // ≈ 30 s
    await new Promise((r) => setTimeout(r, 500));
    const now = await pid();
    if (now && now !== old) { location.reload(); return; }
  }
  $("#restartBtn").disabled = false;
  setServerUp(false);
  toast("Studio не поднялся после перезапуска — нажми «▶ Включить» или ярлык на рабочем столе.", null, 12000);
  srv.timer = setTimeout(serverLoop, 2500);
}

$("#restartBtn").onclick = restartServer;
$("#powerBtn").onclick = () => (srv.up ? powerOff() : powerOn());
$("#offStart").onclick = powerOn;
srv.timer = setTimeout(serverLoop, 20000);
if (!DEMO && "serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});

applyLayout();
route();
// a check is running but «Exercises» was never opened (page reloaded on «Words»): still wait and notify
api.get("/api/review").then((r) => { if (r?.job?.running) { ex.job = r.job; pollReview(); } }).catch(() => {});
