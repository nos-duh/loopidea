/* loopidea click-to-edit text.
   Loaded only by _editor/edit-server.ps1 on this computer, never on the live site.
   "Edit text" makes the page's text editable; "Save" writes the changes into the page's .html file;
   "Publish" commits and pushes saved changes to GitHub. */
(function () {
  "use strict";

  // Text blocks that can be edited, plus a few inline bits (link text, tags, footer text).
  const BLOCK = "h1,h2,h3,h4,h5,h6,p,li,blockquote,figcaption,td,th,dt,dd,div.meta";
  const INLINE = "a,span.tag,.site-footer span";
  const SKIP = ".site-header, #intro, .replay-intro, #lpe-bar, .lightbox, script, style, noscript";
  const UNSAFE = ".email, canvas, img, video, iframe, svg, button, input, textarea, select";

  // The same rules run on the live page and on the page's original source, so the lists line up.
  function editables(doc) {
    const ok = (el) => !el.closest(SKIP) && !el.matches(".email") && !el.querySelector(UNSAFE);
    const blocks = new Set([...doc.body.querySelectorAll(BLOCK)].filter((el) => ok(el) && !el.querySelector(BLOCK)));
    const blockList = [...blocks];
    return [...doc.body.querySelectorAll(BLOCK + "," + INLINE)].filter((el) => {
      if (blocks.has(el)) return true;
      if (el.matches(BLOCK) || !el.matches(INLINE) || !ok(el) || el.querySelector(BLOCK)) return false;
      return !blockList.some((b) => b.contains(el));
    });
  }

  let on = false, els = [], originals = [];
  const dirty = () => els.some((el, i) => el.innerHTML !== originals[i]);

  // ---------- toolbar ----------
  const style = document.createElement("style");
  style.textContent = `
    #lpe-bar { position: fixed; left: 1rem; bottom: 1rem; z-index: 2147483000; display: flex; gap: .4rem;
      align-items: center; flex-wrap: wrap; max-width: calc(100vw - 2rem);
      font: 500 .85rem system-ui, sans-serif; color: #f4ece4; background: rgb(20 14 11 / .92);
      border: 1px solid #3a2a22; border-radius: 999px; padding: .35rem .45rem; box-shadow: 0 6px 24px rgb(0 0 0 / .5); }
    #lpe-bar button { font: inherit; color: inherit; background: #2a1f1a; border: 1px solid #3a2a22;
      border-radius: 999px; padding: .35rem .85rem; cursor: pointer; }
    #lpe-bar button:hover { border-color: #ff7a1a; }
    #lpe-bar button.lpe-main { background: #ff7a1a; border-color: #ff7a1a; color: #120a06; font-weight: 700; }
    #lpe-bar button[hidden] { display: none; }
    #lpe-status { color: #a8988b; padding: 0 .5rem; }
    .lpe-on .lpe-edit { outline: 1px dashed rgb(255 122 26 / .5); outline-offset: 3px; cursor: text; }
    .lpe-on .lpe-edit:hover { outline-color: rgb(255 122 26 / .9); }
    .lpe-on .lpe-edit:focus { outline: 2px solid #ff7a1a; outline-offset: 3px; }
  `;
  document.head.appendChild(style);

  const bar = document.createElement("div");
  bar.id = "lpe-bar";
  bar.innerHTML = `
    <button type="button" class="lpe-main" data-act="edit">✎ Edit text</button>
    <button type="button" class="lpe-main" data-act="save" hidden>Save</button>
    <button type="button" data-act="cancel" hidden>Cancel</button>
    <button type="button" data-act="publish">Publish</button>
    <span id="lpe-status">Editor (only on this computer)</span>`;
  document.body.appendChild(bar);
  const btn = (a) => bar.querySelector(`[data-act="${a}"]`);
  const status = (t) => { bar.querySelector("#lpe-status").textContent = t; };

  function setMode(editing) {
    on = editing;
    document.documentElement.classList.toggle("lpe-on", on);
    btn("edit").hidden = on;
    btn("save").hidden = !on;
    btn("cancel").hidden = !on;
    btn("publish").hidden = on;
  }

  function startEditing() {
    els = editables(document);
    originals = els.map((el) => el.innerHTML);
    els.forEach((el) => { el.contentEditable = "true"; el.spellcheck = true; el.classList.add("lpe-edit"); });
    setMode(true);
    status("Click outlined text to edit.");
  }

  function stopEditing() {
    els.forEach((el) => { el.removeAttribute("contenteditable"); el.classList.remove("lpe-edit"); if (!el.classList.length) el.removeAttribute("class"); });
    setMode(false);
  }

  // ---------- saving ----------
  // Turn a link the browser made absolute (http://127.0.0.1:8090/...) back into a relative one.
  function relativeHref(href) {
    let u;
    try { u = new URL(href, location.href); } catch (e) { return href; }
    if (u.origin !== location.origin) return href;
    const from = location.pathname.split("/").slice(1, -1);
    const to = u.pathname.split("/").slice(1);
    let i = 0;
    while (i < from.length && i < to.length - 1 && from[i] === to[i]) i++;
    return "../".repeat(from.length - i) + to.slice(i).join("/") + u.hash;
  }

  // Remove what the browser's editing adds: inline styles, editor classes, absolute links.
  function clean(html) {
    const t = document.createElement("template");
    t.innerHTML = html;
    t.content.querySelectorAll("span[style]").forEach((s) => {
      if (s.attributes.length === 1) s.replaceWith(...s.childNodes);
    });
    t.content.querySelectorAll("*").forEach((el) => {
      el.removeAttribute("style");
      el.removeAttribute("spellcheck");
      el.removeAttribute("contenteditable");
      el.classList.remove("lpe-edit");
      if (el.getAttribute("class") === "") el.removeAttribute("class");
      if (el.hasAttribute("href")) el.setAttribute("href", relativeHref(el.getAttribute("href")));
    });
    return t.innerHTML.replace(/(<br>)+$/, "").replace(/&nbsp;/g, " ").replace(/ {2,}/g, " ");
  }

  function serialize(doc, src) {
    let html = "<!DOCTYPE html>\n" + doc.documentElement.outerHTML;
    html = html.replace(/^(<!DOCTYPE html>\n<html[^>]*>)<head>/, "$1\n<head>");
    html = html.replace(/\s*<\/body><\/html>$/, "\n</body>\n</html>\n");
    html = html.replace(/ (defer|async|hidden|disabled|checked)=""/g, " $1");
    if (src.includes("\r\n")) html = html.replace(/\n/g, "\r\n"); // keep Windows line endings if the file had them
    return html;
  }

  async function save() {
    if (!dirty()) { stopEditing(); status("No changes to save."); return; }
    status("Saving…");
    const src = await (await fetch(location.pathname + "?raw=1", { cache: "no-store" })).text();
    const doc = new DOMParser().parseFromString(src, "text/html");
    const raw = editables(doc);
    if (raw.length !== els.length) throw new Error("The page file changed while you were editing. Copy your text, reload, and try again.");
    let n = 0;
    els.forEach((el, i) => {
      if (el.innerHTML === originals[i]) return;
      raw[i].innerHTML = clean(el.innerHTML);
      raw[i].classList.remove("placeholder"); // once you write over a placeholder, it's real text
      if (raw[i].getAttribute("class") === "") raw[i].removeAttribute("class");
      n++;
    });
    const res = await fetch("/__save", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: location.pathname, html: serialize(doc, src) }),
    });
    if (!res.ok) throw new Error(await res.text());
    originals = els.map((el) => el.innerHTML);
    stopEditing();
    status(`Saved ${n} change${n === 1 ? "" : "s"} on this computer. Press Publish to put them online.`);
  }

  async function publish() {
    if (!confirm("Publish your saved text changes to loopidea.me?")) return;
    status("Publishing…");
    const res = await fetch("/__publish", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    const text = await res.text();
    status(text.split("\n")[0]);
    if (!res.ok) alert(text);
  }

  bar.addEventListener("click", async (e) => {
    const act = e.target.closest("button")?.dataset.act;
    try {
      if (act === "edit") startEditing();
      else if (act === "cancel") {
        if (!dirty() || confirm("Throw away your unsaved changes on this page?")) location.reload();
      }
      else if (act === "save") await save();
      else if (act === "publish") await publish();
    } catch (err) {
      status("Something went wrong.");
      alert(err.message || String(err));
    }
  });

  // ---------- editing behavior ----------
  // Links don't navigate while editing (so link text can be edited).
  document.addEventListener("click", (e) => { if (on && e.target.closest("a") && !e.target.closest("#lpe-bar")) e.preventDefault(); }, true);
  // No dragging while editing: dragging text, links, or cards would move page structure around.
  ["dragstart", "drop"].forEach((type) => {
    document.addEventListener(type, (e) => { if (on) e.preventDefault(); }, true);
  });
  // Enter would split the text into new boxes; only allow Shift+Enter line breaks.
  document.addEventListener("keydown", (e) => {
    if (!on || !e.target.closest || !e.target.closest(".lpe-edit")) return;
    if (e.key === "Enter" && !e.shiftKey) e.preventDefault();
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); btn("save").click(); }
  });
  // Paste as plain text so styles from other apps don't come along.
  document.addEventListener("paste", (e) => {
    if (!on || !e.target.closest || !e.target.closest(".lpe-edit")) return;
    e.preventDefault();
    const text = (e.clipboardData || window.clipboardData).getData("text/plain").replace(/\s*\n\s*/g, " ");
    document.execCommand("insertText", false, text);
  });
  window.addEventListener("beforeunload", (e) => { if (on && dirty()) { e.preventDefault(); e.returnValue = ""; } });
})();
