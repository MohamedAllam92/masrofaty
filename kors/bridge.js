/* جسر تطبيق «كورس المعدة»: بيدي كود الصفحة نفس الأدوات اللي بياخدها من Claude
   (قاعدة البيانات، فهم الكلام، تحديث الشيت) بس عن طريق شيت «متابعة كورس المعدة» وGemini */
(function () {
  const DEF_URL = "https://script.google.com/macros/s/AKfycbwot9t5dkrazXAQ0IRJhPqOYDqQN9_6bgkRUtqehInWEQNOZgjJXT2w1CsKHNguxoPEMA/exec"; /* لينك الربط (Web app URL) بيتحط أول مرة في شاشة الرقم السري */
  let cfg = {};
  try { cfg = JSON.parse(localStorage.getItem("cfg") || "{}") || {}; } catch (e) {}
  if (!cfg.url) cfg.url = DEF_URL;

  async function api(body, ms) {
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), ms || 60000);
    let r;
    try { r = await fetch(cfg.url, { method: "POST", body: JSON.stringify({ ...body, pin: cfg.pin }), signal: ctl.signal }); }
    catch (e) { const er = new Error("timeout"); er.code = ctl.signal.aborted ? "timeout" : "net"; throw er; }
    finally { clearTimeout(tm); }
    const j = await r.json();
    if (!j.ok) { const e = new Error(j.error || "error"); e.code = j.error; throw e; }
    return j;
  }
  window.mApi = api;

  /* ---------- شاشة الرقم السري ولينك الربط أول مرة ---------- */
  let readyRes; const ready = new Promise(r => readyRes = r);
  function lockScreen(msg) {
    let o = document.getElementById("lock");
    if (!o) {
      o = document.createElement("div"); o.id = "lock"; o.dir = "rtl";
      o.innerHTML = '<div class="lk"><b>كورس المعدة</b>' +
        '<label for="lkUrl">لينك الربط (Web app URL)</label><input id="lkUrl" type="url" dir="ltr" placeholder="https://script.google.com/macros/s/…/exec">' +
        '<label for="lkPin">الرقم السري</label><input id="lkPin" type="password" inputmode="numeric" dir="ltr" autocomplete="current-password">' +
        '<button id="lkGo" type="button">ادخل</button><div id="lkMsg"></div></div>';
      document.body.appendChild(o);
      const st = document.createElement("style");
      st.textContent = '#lock{position:fixed;inset:0;z-index:99;background:var(--bg,#f5f2ec);display:grid;place-items:center;padding:20px}' +
        '#lock .lk{background:var(--card,#fff);border:1px solid var(--line,#e2ddd3);border-radius:16px;padding:22px;width:min(360px,100%);display:flex;flex-direction:column;gap:10px;font-family:Cairo,Tahoma,sans-serif}' +
        '#lock b{font-size:1.4rem;text-align:center}#lock label{font-size:.9rem;color:var(--mut,#5d6677)}#lock input{font:inherit;font-size:1.05rem;padding:10px;border-radius:10px;border:1.5px solid var(--line,#ccc);background:var(--bg,#fff);color:var(--ink,#000);width:100%}' +
        '#lock button{font:inherit;font-weight:700;font-size:1.1rem;padding:12px;border:none;border-radius:10px;background:#15233b;color:#fff}' +
        '#lkMsg{color:#b3261e;text-align:center;min-height:1.4em}';
      document.head.appendChild(st);
      const go = async () => {
        const p = document.getElementById("lkPin").value.trim(), u = document.getElementById("lkUrl").value.trim();
        if (!p || !u) { document.getElementById("lkMsg").textContent = "حط اللينك والرقم السري"; return; }
        document.getElementById("lkMsg").textContent = "بجرّب…";
        const old = cfg; cfg = { url: u, pin: p };
        try { await api({ action: "ping" }); localStorage.setItem("cfg", JSON.stringify(cfg)); o.remove(); readyRes(); }
        catch (e) { cfg = old; document.getElementById("lkMsg").textContent = e.code === "pin" ? "الرقم السري غلط" : "مفيش اتصال، اتأكد من اللينك وجرّب تاني"; }
      };
      document.getElementById("lkGo").onclick = go;
      document.getElementById("lkPin").onkeydown = e => { if (e.key === "Enter") go(); };
    }
    document.getElementById("lkUrl").value = cfg.url || DEF_URL;
    document.getElementById("lkMsg").textContent = msg || "";
  }
  function start() { if (cfg.pin && cfg.url) readyRes(); else lockScreen(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();

  /* ---------- قاعدة البيانات: يوم = مستند (نسخة على الموبايل + الشيت) ---------- */
  let docs = {}; let queue = [];
  try { docs = JSON.parse(localStorage.getItem("cdb") || "{}") || {}; } catch (e) {}
  try { queue = JSON.parse(localStorage.getItem("cq") || "[]") || []; } catch (e) {}
  const subs = [];
  const save = () => { try { localStorage.setItem("cdb", JSON.stringify(docs)); localStorage.setItem("cq", JSON.stringify(queue)); } catch (e) {} };
  const snap = cache => ({ metadata: { fromCache: cache }, docs: Object.keys(docs).map(id => ({ id, exists: true, data: () => docs[id] })) });
  const emit = cache => { const s = snap(cache); subs.forEach(cb => { try { cb(s); } catch (e) {} }); };

  let flushing = false;
  async function flush() {
    if (flushing) return; flushing = true;
    try {
      await ready;
      while (queue.length) {
        const id = queue[0];
        if (docs[id]) await api({ action: "put", docs: [{ id, ts: +docs[id].ts || Date.now(), data: docs[id] }] });
        queue.shift(); save();
      }
    } catch (e) { if (e.code === "pin") { cfg.pin = ""; localStorage.setItem("cfg", JSON.stringify(cfg)); lockScreen("الرقم السري اتغير"); } }
    finally { flushing = false; }
  }
  async function refresh() {
    await ready; await flush();
    if (queue.length) return;
    try {
      const r = await api({ action: "list" });
      (r.docs || []).forEach(d => { const L = docs[d.id]; if (!L || (+L.ts || 0) <= (+d.ts || 0)) docs[d.id] = d.data; });
      save(); emit(false);
    } catch (e) {}
  }
  function put(id, d) { docs[id] = d; queue = queue.filter(x => x !== id); queue.push(id); save(); emit(true); flush(); }

  const collection = () => ({
    onSnapshot: (cb) => { subs.push(cb); cb(snap(true)); refresh(); return () => {}; },
    doc: id => ({ set: async d => put(id, d), get: async () => ({ exists: !!docs[id], data: () => docs[id] }) })
  });
  const db = { collection };
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  setInterval(() => { if (!document.hidden) refresh(); }, 60000);

  /* ---------- باقي الأدوات ---------- */
  const sample = { json: async (prompt) => (await api({ action: "gen", prompt }, 45000)).json };
  const mcp = { callTool: async (server, tool, args) => ({ payload: (await api({ action: "sheets", tool, args })).payload }) };
  const tools = { db, sample, mcp };
  window.claude = { use: async name => { if (name in tools) { await ready; return tools[name]; } return null; } };
})();
