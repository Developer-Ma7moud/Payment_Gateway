<div align="center">

# 💳 بوابة الدفع

**صفحة دفع بهويتك، ولوحة تحكم كاملة، للدفع بالمحافظ الإلكترونية**

![Firebase](https://img.shields.io/badge/Firebase-Hosting%20%2B%20RTDB-FFCA28?logo=firebase&logoColor=black)
![Supabase](https://img.shields.io/badge/Supabase-Edge%20Functions-3ECF8E?logo=supabase&logoColor=white)
![Payments](https://img.shields.io/badge/Sha7nawy-API%20v2-d9b46a)

</div>

---

## ✨ المميزات

| للعميل | لصاحب البوابة |
|---|---|
| فودافون كاش وأورنج كاش واتصالات كاش | إحصائيات وسجل عمليات |
| رابط دفع لكل منتج أو طلب | إظهار وإخفاء طرق الدفع |
| تصميم مناسب للموبايل | لوجو واسم و6 قوالب ألوان |
| تحديث حالة الدفع تلقائيًا | إشعارات تليجرام |
| | مفاتيح API وتوثيق داخل اللوحة |

## 🧭 طريقة العمل

```mermaid
sequenceDiagram
  participant C as العميل
  participant F as صفحة الدفع
  participant S as Edge Function
  participant G as شحناوي
  C->>F: يفتح رابط الدفع
  F->>S: الرقم وطريقة الدفع
  S->>G: payment/create
  G-->>C: طلب موافقة على الموبايل
  G->>S: Webhook موقّع
  S->>S: تحديث Firebase وإشعار تليجرام
  F->>S: استعلام الحالة
  S-->>F: تم الدفع
```

## 📁 الملفات

```
public/                    الموقع (Firebase Hosting)
  app.html  app.js  config.js
supabase/functions/api/    السيرفر
database.rules.json        قواعد Firebase (مقفولة)
firebase.json
.env.example               المتغيرات المطلوبة
```

## 🚀 التشغيل

**المتطلبات:** Node.js، وFirebase CLI، وSupabase CLI، وحساب شحناوي.

1. **Firebase:** أنشئ مشروع، وفعّل Realtime Database، ونزّل مفتاح Service Account واحفظه **خارج فولدر المشروع**.
2. **Supabase:** أنشئ مشروع، وفي Storage أنشئ bucket عام باسم `logos`.
3. انسخ `.env.example` إلى `.env` واملأ القيم.
4. في `public/config.js` ضع رابط مشروع Supabase.
5. ارفع السيرفر:
```bash
supabase login
supabase init
supabase link --project-ref YOUR_REF
supabase secrets set --env-file .env
supabase functions deploy api --no-verify-jwt
```
6. ارفع الموقع:
```bash
firebase login
firebase use --add
firebase deploy --only hosting,database
```
7. افتح `https://YOUR_APP.web.app/ADMIN_PATH` وغيّر كلمة السر.

## ⚙️ المتغيرات

| المتغير | وظيفته |
|---|---|
| `SITE_URL` | رابط موقعك بدون `/` في الآخر |
| `FIREBASE_DB_URL` | رابط Realtime Database |
| `FIREBASE_SERVICE_ACCOUNT` | محتوى ملف المفتاح في سطر واحد |
| `SHA7_BASE_URL` | رابط خادم شحناوي |
| `SHA7_PUBLIC_KEY` / `SHA7_SECRET_KEY` | مفاتيح شحناوي |
| `SESSION_SECRET` | نص عشوائي طويل لتوقيع الجلسات |
| `ADMIN_PASSWORD` | كلمة سر أول دخول |
| `ADMIN_PATH` | رابط الأدمن الأول، 6 حروف أو أكثر |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` | الإشعارات (اختياري) |

## 🔌 API

Base URL: `https://YOUR_REF.supabase.co/functions/v1/api/v1`

```bash
# إنشاء طلب (من سيرفر متجرك فقط)
curl -X POST "$BASE/orders" \
  -H "X-Public-Key: pk_..." -H "X-Secret-Key: sk_..." \
  -d '{"title":"طلب 15","amount":100}'

# التأكد من الحالة
curl "$BASE/orders/ORDER_ID" \
  -H "X-Public-Key: pk_..." -H "X-Secret-Key: sk_..."
```

المبلغ رقم صحيح بالجنيه. سلّم المنتج فقط عندما تكون `status` = `paid`.

## 🔐 الأمان

- المفاتيح السرية في Supabase Secrets، ولا تظهر في كود المتصفح.
- قواعد Firebase تمنع القراءة والكتابة المباشرة.
- المبلغ يُقرأ من قاعدة البيانات، وليس من المتصفح.
- توقيع الويب هوك يُفحص بـ HMAC-SHA256.
- قفل مؤقت بعد تكرار محاولات الدخول.
- كلمة السر الجديدة تُخزَّن بـ PBKDF2.

> ⚠️ **قبل الاستخدام الحقيقي:** جرّب بمبلغ صغير، وتأكد من شكل ردود شحناوي وتوقيع الويب هوك على حسابك. المشروع لم يُختبر بعد على خدمات حقيقية.
