const app = document.getElementById("app");
const M = { vf_cash: "فودافون كاش", or_cash: "أورنج كاش", et_cash: "اتصالات كاش" };
const ST = { pending: "في الانتظار", completed: "ناجحة", rejected: "مرفوضة", failed: "فشلت" };
const THEMES = { nile: "النيل", night: "ليلي", sand: "رملي", rose: "وردي", palm: "نخيل", plum: "برقوقي" };
const IC = { stats: "M4 20V10M10 20V4M16 20v-7M22 20H2", tx: "M4 7h14l-4-4M20 17H6l4 4", products: "M4 8l8-5 8 5v8l-8 5-8-5zM4 8l8 5 8-5M12 13v8", settings: "M4 7h16M4 17h16M9 4v6M15 14v6", api: "M8 7l-5 5 5 5M16 7l5 5-5 5", docs: "M6 3h9l4 4v14H6zM9 12h7M9 16h7" };
const e = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const $ = (id) => document.getElementById(id);
let token = sessionStorage.getItem("t"), B, D;
async function api(path, body) {
  const r = await fetch(API + path, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", ...(token && { Authorization: token }) }, body: body && JSON.stringify(body) });
  const d = await r.json();
  if (!r.ok) throw Object.assign(new Error(d.error), { status: r.status });
  return d;
}
const run = (f) => f().catch((x) => { if (x.status === 401 && token) { token = null; sessionStorage.clear(); login(); } alert(x.message); });
const head = () => (B.logo ? `<img src="${e(B.logo)}" alt="">` : "") + `<h2 style="text-align:center">${e(B.name)}</h2>`;

async function pay(id) {
  const it = await api("/item/" + encodeURIComponent(id));
  app.innerHTML = head() + `<div class="card ticket"><div class="top">${e(it.title)}<div class="amount">${e(it.amount)} ج</div></div><div class="cut"></div><div class="body">` + (it.paid ? "<p>الطلب ده مدفوع.</p>" :
    `<div class="methods">${Object.keys(M).filter((k) => B.methods[k]).map((k, i) => `<label><input type="radio" name="m" value="${k}" ${i ? "" : "checked"}>${M[k]}</label>`).join("")}</div>
    <input id="n" placeholder="رقم المحفظة" aria-label="رقم المحفظة" inputmode="numeric" maxlength="11"><input id="c" placeholder="الاسم" aria-label="الاسم">
    <button id="go">ادفع ${e(it.amount)} ج</button><p id="msg" role="status"></p>`) + "</div></div>";
  const t = app.querySelector(".ticket");
  if (matchMedia("(hover: hover)").matches) {
    t.onpointermove = (ev) => { const r = t.getBoundingClientRect(); t.style.setProperty("--ry", ((ev.clientX - r.left) / r.width - 0.5) * 5 + "deg"); t.style.setProperty("--rx", (0.5 - (ev.clientY - r.top) / r.height) * 5 + "deg"); };
    t.onpointerleave = () => t.removeAttribute("style");
  }
  if (it.paid) return;
  $("go").onclick = () => run(async () => {
    $("go").disabled = true;
    try {
      const { tx } = await api("/pay", { id, method: document.querySelector("[name=m]:checked")?.value, number: $("n").value, name: $("c").value });
      $("msg").textContent = "وافق على عملية الدفع من موبايلك…";
      const timer = setInterval(async () => {
        const { status } = await api("/status/" + tx);
        if (status === "pending") return;
        clearInterval(timer);
        $("msg").innerHTML = status === "completed" ? '<svg class="ok" viewBox="0 0 52 52"><circle cx="26" cy="26" r="23"/><path d="M15 27l8 8 15-16"/></svg>تم الدفع بنجاح' : "❌ العملية اترفضت، حدّث الصفحة وجرب تاني";
      }, 5000);
    } catch (x) { $("go").disabled = false; throw x; }
  });
}
function login() {
  app.className = "";
  app.innerHTML = `<div class="card"><h3>دخول الإدارة</h3><input id="p" type="password" placeholder="كلمة السر"><button id="go">دخول</button></div>`;
  $("go").onclick = () => run(async () => {
    token = (await api("/login", { password: $("p").value })).token;
    sessionStorage.setItem("t", token);
    await admin("stats");
  });
}
async function admin(tab) {
  D = await api("/admin/data");
  const s = D.settings, all = Object.values(D.tx).sort((a, b) => b.created - a.created);
  const paid = all.filter((t) => t.status === "completed"), sum = (l) => l.reduce((n, t) => n + t.amount, 0);
  const card = (h) => `<div class="card scroll">${h}</div>`, stat = (l, v) => card(`${l}<b>${v}</b>`);
  const table = (l) => card(`<table><tr><th>الوقت<th>العميل<th>الرقم<th>الطريقة<th>المبلغ<th>الحالة<th>الطلب<th>المرجع</tr>${l.map((t) => `<tr><td>${new Date(t.created).toLocaleString("ar-EG")}<td>${e(t.name)}<td>${e(t.number)}<td>${M[t.method]}<td>${t.amount}<td><span class="badge ${e(t.status)}">${ST[t.status]}</span><td>${e(t.order)}<td>${e(t.ref)}</tr>`).join("")}</table>${l.length ? "" : "<p>مفيش عمليات لسه.</p>"}`);
  const views = {
    stats: ["الإحصائيات", () => `<div class="stats">${stat("إجمالي المحصل", sum(paid) + " ج")}${stat("محصل النهارده", sum(paid.filter((t) => new Date(t.created).toDateString() === new Date().toDateString())) + " ج")}${stat("عمليات ناجحة", paid.length)}${stat("نسبة النجاح", (all.length ? Math.round(paid.length * 100 / all.length) : 0) + "%")}${Object.keys(M).map((k) => stat(M[k], sum(paid.filter((t) => t.method === k)) + " ج")).join("")}</div>`],
    tx: ["العمليات", () => table(all)],
    products: ["المنتجات", () => card(`<input id="pn" placeholder="اسم المنتج"><input id="pp" type="number" placeholder="السعر بالجنيه"><button id="add">إضافة منتج</button>`) + card(Object.entries(D.products).map(([k, p]) => `<p>${e(p.name)} (${p.price} ج)<br><a href="/pay/${k}">${location.origin}/pay/${k}</a></p>`).join("") || "ضيف أول منتج عشان يطلعلك رابط دفع.")],
    settings: ["الإعدادات", () => card(`<label>اسم البوابة<input id="sn" value="${e(s.name)}"></label><label>القالب<select id="st">${Object.entries(THEMES).map(([k, v]) => `<option value="${k}" ${k === s.theme ? "selected" : ""}>${v}</option>`).join("")}</select></label><label>رابط الأدمن<input id="sl" value="${e(s.slug)}"></label>${Object.keys(M).map((k) => `<label><input type="checkbox" id="${k}" ${s.methods[k] ? "checked" : ""}>${M[k]}</label><br>`).join("")}<button id="save">حفظ الإعدادات</button>`) + card(`<label>لوجو البوابة<input id="logo" type="file" accept="image/png,image/jpeg,image/webp"></label>`) + card(`<input id="np" type="password" placeholder="كلمة سر جديدة"><button id="pw">تغيير كلمة السر</button>`)],
    api: ["API", () => card(`<p>Base URL</p><pre>${API}/v1</pre><p>المفتاح العام</p><pre>${e(D.pk) || "لسه متعملش"}</pre><button id="gen">إنشاء مفاتيح جديدة</button><pre id="keys"></pre>`)],
    docs: ["التوثيق", () => card(`<h3>إنشاء طلب من متجرك</h3><p>من سيرفر المتجر فقط. المفتاح السري مايتحطش في المتصفح.</p><pre>POST ${API}/v1/orders
X-Public-Key: pk_...
X-Secret-Key: sk_...
{"title":"طلب 15","amount":100}</pre><p>الرد فيه <code>id</code> و <code>pay_url</code>. حوّل العميل على الرابط.</p><h3>التأكد من الدفع</h3><pre>GET ${API}/v1/orders/{id}</pre><p>سلّم المنتج لما <code>status</code> تبقى <code>paid</code>.</p><h3>أكواد الرد</h3><p>401 مفاتيح غلط، 400 بيانات غلط، 404 طلب غير موجود.</p>`)],
  };
  app.className = "wide";
  app.innerHTML = `<nav>${Object.entries(views).map(([k, v]) => `<button data-tab="${k}" class="${k === tab ? "on" : ""}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${IC[k]}"/></svg><span>${v[0]}</span></button>`).join("")}</nav><h2>${views[tab][0]}</h2>` + views[tab][1]();
  app.querySelectorAll("[data-tab]").forEach((x) => (x.onclick = () => run(() => admin(x.dataset.tab))));
  const on = (id, f) => $(id) && ($(id).onclick = () => run(f));
  on("add", async () => { await api("/admin/product", { name: $("pn").value, price: $("pp").value }); await admin(tab); });
  on("save", async () => {
    const slug = $("sl").value;
    await api("/admin/settings", { name: $("sn").value, theme: $("st").value, slug, methods: Object.fromEntries(Object.keys(M).map((k) => [k, $(k).checked])) });
    document.documentElement.dataset.theme = $("st").value;
    history.replaceState(null, "", "/" + slug);
    alert("اتحفظت");
  });
  on("pw", async () => { await api("/admin/password", { password: $("np").value }); token = null; sessionStorage.clear(); login(); });
  on("gen", async () => {
    if (!confirm("المفاتيح القديمة هتقف. تكمل؟")) return;
    const k = await api("/admin/keys", {});
    $("keys").textContent = `Public: ${k.pk}\nSecret: ${k.sk}\nانسخ السري دلوقتي، مش هيظهر تاني`;
  });
  if ($("logo")) $("logo").onchange = (ev) => {
    const r = new FileReader();
    r.onload = () => run(async () => { await api("/admin/logo", { data: r.result }); alert("اترفع اللوجو"); });
    r.readAsDataURL(ev.target.files[0]);
  };
}
run(async () => {
  B = await api("/boot?p=" + encodeURIComponent(location.pathname));
  const isPay = location.pathname.startsWith("/pay/");
  if (!isPay && !B.admin) return;
  document.documentElement.dataset.theme = B.theme;
  document.title = B.name;
  if (isPay) return pay(location.pathname.slice(5));
  token ? await admin("stats") : login();
});
