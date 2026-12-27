import { JWT } from "npm:google-auth-library@9";
const env = (k: string, d = "") => Deno.env.get(k) ?? d;
const sa = JSON.parse(env("FIREBASE_SERVICE_ACCOUNT"));
const google = new JWT({ email: sa.client_email, key: sa.private_key, scopes: ["https://www.googleapis.com/auth/userinfo.email", "https://www.googleapis.com/auth/firebase.database"] });
async function db(path: string, method = "GET", body?: unknown) {
  const { token } = await google.getAccessToken();
  const r = await fetch(`${env("FIREBASE_DB_URL")}/${path}.json`, { method, headers: { Authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) throw new Error("db " + r.status);
  return r.json();
}
const enc = new TextEncoder();
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const rnd = (n = 12) => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha = async (s: string) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
async function hmac(key: string, msg: string) {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, enc.encode(msg)));
}
async function pbkdf2(pass: string, salt: string) {
  const k = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: 100000 }, k, 256));
}
const cors = { "Access-Control-Allow-Origin": env("SITE_URL", "*"), "Access-Control-Allow-Headers": "content-type,authorization,x-public-key,x-secret-key", "Access-Control-Allow-Methods": "GET,POST,OPTIONS" };
const out = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });
const fail = (m: string, s = 400) => out({ error: m }, s);
const DEF = { name: "بوابة الدفع", theme: "nile", logo: "", slug: env("ADMIN_PATH", "admin-login"), methods: { vf_cash: true, or_cash: true, et_cash: true } };
const settings = async () => ({ ...DEF, ...(await db("settings")) });
const goodId = (s: unknown) => typeof s === "string" && /^[\w-]{3,60}$/.test(s);
async function limited(key: string, max: number) {
  const p = "limits/" + (await sha(key)), now = Date.now();
  let v = await db(p);
  if (!v || now - v.t > 900000) v = { n: 0, t: now };
  v.n++;
  await db(p, "PUT", v);
  return v.n > max;
}
async function sha7(path: string, key: string, body?: unknown) {
  const r = await fetch(env("SHA7_BASE_URL") + "/api/v2/" + path, { method: body ? "POST" : "GET", headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: key }, body: body ? JSON.stringify(body) : undefined });
  return r.json();
}
async function settle(id: string, status: string, amount: unknown) {
  const tx = await db("tx/" + id);
  if (!tx || tx.status === "completed" || !["completed", "rejected"].includes(status)) return;
  if (status === "completed" && Number(amount) !== tx.amount) return;
  await db("tx/" + id, "PATCH", { status, updated: Date.now() });
  if (status === "completed") await db("orders/" + tx.order, "PATCH", { status: "paid" });
  if (env("TELEGRAM_BOT_TOKEN")) {
    await fetch(`https://api.telegram.org/bot${env("TELEGRAM_BOT_TOKEN")}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: env("TELEGRAM_CHAT_ID"), text: `${status === "completed" ? "✅ دفع ناجح" : "❌ دفع مرفوض"}\nالمبلغ: ${tx.amount} ج\nالرقم: ${tx.number}\nالطلب: ${tx.order}` }) }).catch(() => {});
  }
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  try {
    const url = new URL(req.url), path = url.pathname.replace(/^(\/functions\/v1)?\/api/, "");
    const raw = await req.text();
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "?";
    if (path === "/webhook") {
      const sig = (req.headers.get("x-sha7nawy-signature-256") ?? "").replace("sha256=", "");
      if (sig !== (await hmac(env("SHA7_SECRET_KEY"), raw))) return fail("bad signature", 401);
      const d = JSON.parse(raw).data;
      if (goodId(d?.order_id)) await settle(d.order_id, d.status, d.amount);
      return out({ ok: true });
    }
    const b = raw ? JSON.parse(raw) : {};
    const s = await settings();
    if (path === "/boot") {
      const p = url.searchParams.get("p") ?? "";
      return out({ admin: p === "/" + s.slug, name: s.name, theme: s.theme, logo: s.logo, methods: s.methods });
    }
    if (path.startsWith("/item/")) {
      const id = path.slice(6);
      const it = goodId(id) && (await db((id.startsWith("p_") ? "products/" : "orders/") + id));
      return it ? out({ title: it.name ?? it.title, amount: it.price ?? it.amount, paid: it.status === "paid" }) : fail("الطلب غير موجود", 404);
    }
    if (path === "/pay") {
      if (await limited("pay" + ip, 8)) return fail("محاولات كتير، جرب بعد ربع ساعة", 429);
      if (!goodId(b.id) || !["vf_cash", "or_cash", "et_cash"].includes(b.method) || !s.methods[b.method]) return fail("بيانات غير صحيحة");
      if (!/^01[0125]\d{8}$/.test(b.number)) return fail("رقم المحفظة غير صحيح");
      let order = b.id;
      let o = await db((b.id.startsWith("p_") ? "products/" : "orders/") + b.id);
      if (!o) return fail("الطلب غير موجود", 404);
      if (o.status === "paid") return fail("الطلب مدفوع بالفعل");
      if (b.id.startsWith("p_")) {
        order = "o_" + rnd();
        o = { title: o.name, amount: o.price, status: "new", created: Date.now() };
        await db("orders/" + order, "PUT", o);
      }
      const id = "t_" + rnd();
      const tx = { order, amount: o.amount, method: b.method, number: b.number, name: String(b.name ?? "").slice(0, 60), status: "pending", created: Date.now() };
      await db("tx/" + id, "PUT", tx);
      const r = await sha7("payment/create", env("SHA7_PUBLIC_KEY"), { order_id: id, number: b.number, amount: o.amount, method: b.method, customer_name: tx.name, description: o.title, webhook_url: env("SUPABASE_URL") + "/functions/v1/api/webhook" });
      if (!r.success) {
        await db("tx/" + id, "PATCH", { status: "failed" });
        return fail(r.message ?? "تعذر بدء الدفع", 502);
      }
      await db("tx/" + id, "PATCH", { ref: r.data?.reference ?? "" });
      return out({ tx: id });
    }
    if (path.startsWith("/status/")) {
      const id = path.slice(8);
      let t = goodId(id) && (await db("tx/" + id));
      if (!t) return fail("غير موجود", 404);
      if (t.status === "pending" && t.ref) {
        const r = await sha7("payment/info/" + encodeURIComponent(t.ref), env("SHA7_SECRET_KEY")).catch(() => null);
        if (r?.data) await settle(id, r.data.status, r.data.amount);
        t = await db("tx/" + id);
      }
      return out({ status: t.status });
    }
    if (path.startsWith("/v1/orders")) {
      const k = await db("apikeys");
      if (!k || req.headers.get("x-public-key") !== k.pk || (await sha(req.headers.get("x-secret-key") ?? "")) !== k.sk) return fail("unauthorized", 401);
      if (req.method === "GET") {
        const id = path.split("/")[3];
        const o = goodId(id) && (await db("orders/" + id));
        return o ? out(o) : fail("not found", 404);
      }
      if (!Number.isInteger(b.amount) || b.amount < 1) return fail("amount must be a positive integer");
      const id = "o_" + rnd();
      await db("orders/" + id, "PUT", { title: String(b.title ?? "طلب").slice(0, 100), amount: b.amount, status: "new", created: Date.now() });
      return out({ id, pay_url: `${env("SITE_URL")}/pay/${id}` });
    }
    const auth = await db("auth");
    const sign = async (exp: number, h: string) => `${exp}.${await hmac(env("SESSION_SECRET"), exp + "." + h)}`;
    if (path === "/login") {
      if (await limited("login" + ip, 5)) return fail("الدخول مقفول 15 دقيقة", 429);
      const pass = String(b.password ?? "");
      const ok = auth ? (await pbkdf2(pass, auth.salt)) === auth.hash : (await sha(pass)) === (await sha(env("ADMIN_PASSWORD")));
      return ok && pass ? out({ token: await sign(Date.now() + 3600000, auth?.hash ?? "init") }) : fail("كلمة السر غلط", 401);
    }
    const token = req.headers.get("authorization") ?? "", exp = Number(token.split(".")[0]);
    if (!(exp > Date.now()) || token !== (await sign(exp, auth?.hash ?? "init"))) return fail("سجل الدخول من جديد", 401);
    if (path === "/admin/data") return out({ settings: s, tx: (await db("tx")) ?? {}, products: (await db("products")) ?? {}, pk: (await db("apikeys"))?.pk ?? "" });
    if (path === "/admin/settings") {
      const slug = String(b.slug);
      if (!/^[\w-]{6,40}$/.test(slug) || slug === "pay") return fail("رابط الأدمن: 6 حروف إنجليزي أو أرقام على الأقل");
      await db("settings", "PATCH", { name: String(b.name).slice(0, 60), theme: String(b.theme), slug, methods: b.methods });
      return out({ ok: true });
    }
    if (path === "/admin/logo") {
      const m = String(b.data).match(/^data:(image\/(png|jpeg|webp));base64,(.+)$/);
      if (!m || m[3].length > 700000) return fail("PNG أو JPG أو WebP أقل من 500KB");
      const file = `logo-${rnd(6)}.${m[2]}`;
      const r = await fetch(`${env("SUPABASE_URL")}/storage/v1/object/logos/${file}`, { method: "POST", headers: { Authorization: "Bearer " + env("SUPABASE_SERVICE_ROLE_KEY"), "Content-Type": m[1] }, body: Uint8Array.from(atob(m[3]), (c) => c.charCodeAt(0)) });
      if (!r.ok) return fail("فشل رفع اللوجو");
      await db("settings", "PATCH", { logo: `${env("SUPABASE_URL")}/storage/v1/object/public/logos/${file}` });
      return out({ ok: true });
    }
    if (path === "/admin/product") {
      const price = Number(b.price);
      if (!b.name || !Number.isInteger(price) || price < 1) return fail("اكتب اسم وسعر صحيح");
      await db("products/p_" + rnd(6), "PUT", { name: String(b.name).slice(0, 100), price });
      return out({ ok: true });
    }
    if (path === "/admin/keys") {
      const pk = "pk_" + rnd(16), sk = "sk_" + rnd(32);
      await db("apikeys", "PUT", { pk, sk: await sha(sk) });
      return out({ pk, sk });
    }
    if (path === "/admin/password") {
      if (String(b.password).length < 10) return fail("10 حروف على الأقل");
      const salt = rnd(16);
      await db("auth", "PUT", { salt, hash: await pbkdf2(b.password, salt) });
      return out({ ok: true });
    }
    return fail("not found", 404);
  } catch (e) {
    console.error(e);
    return fail("خطأ في السيرفر", 500);
  }
});
