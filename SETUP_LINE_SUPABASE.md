# คู่มือตั้งค่า LINE Login + Supabase Cloud สำหรับ NursePay Check v2.0 (5 นาที)

> **หมายเหตุ:** ก่อนใส่ค่าด้านล่าง แอปจะทำงานในโหมด **Local (ข้อมูลในเครื่อง)** ให้ใช้งานได้ทันทีครบทุกฟีเจอร์ เมื่อนำ 5 ตัวแปรไปวางบน Vercel แล้ว Redeploy แอปจะสลับเป็น **LINE Login + Supabase Cloud** อัตโนมัติทันที!

---

## ขั้นที่ 1: สร้างฐานข้อมูล Supabase (Free Tier)

1. ไปที่ [https://supabase.com/](https://supabase.com/) ➔ สมัคร/ล็อกอินด้วย GitHub
2. กด **New Project** ตั้งชื่อ เช่น `nursepay-check` เลือก Region เป็น **Singapore (`ap-southeast-1`)**
3. เมื่อโปรเจกต์พร้อมแล้ว ไปที่เมนูซ้าย **SQL Editor** ➔ กด **New Query**
4. คัดลอกโค้ดทั้งหมดจากไฟล์ [`supabase/schema.sql`](./supabase/schema.sql) ไปวางแล้วกด **Run**
   - ระบบจะสร้างครบ **8 ตาราง** (`user_settings`, `extra_presets`, `pay_periods`, `extra_logs`, `saving_plans`, `nurse_goals`, `saving_transactions`, `daily_schedules`) พร้อมล็อก RLS เรียบร้อย
5. ไปที่ **Project Settings ➔ API** แล้วจด 2 ค่านี้ไว้:
   - **Project URL** ➔ ใช้เป็น `SUPABASE_URL`
   - **service_role (secret)** ➔ ใช้เป็น `SUPABASE_SERVICE_ROLE_KEY` *(ห้ามใส่ prefix `NEXT_PUBLIC_` เด็ดขาด!)*

---

## ขั้นที่ 2: สร้าง LINE Login & LIFF App

1. ไปที่ [https://developers.line.biz/console/](https://developers.line.biz/console/)
2. สร้าง **Provider** (เช่น `NursePay`) ➔ กด **Create a LINE Login channel**
   - **App types:** เลือกทั้ง `Web app` และ `Mobile app`
3. ในแท็บ **Basic settings** จดค่า **Channel ID** ➔ ใช้เป็น `LINE_CHANNEL_ID`
4. ไปที่แท็บ **LIFF** ➔ กด **Add**:
   - **LIFF app name:** `NursePay Check`
   - **Size:** `Full`
   - **Endpoint URL:** `https://nurse-salary.vercel.app` (หรือโดเมนจริงของคุณ)
   - **Scopes:** ติ๊ก `profile` และ `openid` *(สำคัญมากสำหรับ ID Token Verification)*
   - **Bot link feature:** `Off` (หรือเชื่อม OA ภายหลังได้)
5. หลังกดสร้าง จดค่า **LIFF ID** (รูปแบบ `1234567890-abcdefgh`) ➔ ใช้เป็น `NEXT_PUBLIC_LIFF_ID`
6. เปิด **Published** ที่มุมบนของ Channel เพื่อให้แฟนหรือบัญชี LINE อื่นล็อกอินได้

---

## ขั้นที่ 3: ใส่ Environment Variables บน Vercel (5 ค่า)

ไปที่โปรเจกต์ `nurse-salary` บน Vercel ➔ **Settings ➔ Environment Variables** แล้วเพิ่ม 5 ตัวนี้ (เลือก Environment: `Production`, `Preview`, `Development`):

| Key | Value | หมายเหตุ |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_LIFF_ID` | `xxxxxxxxxx-xxxxxxxx` | LIFF ID จาก LINE Developers |
| `LINE_CHANNEL_ID` | `xxxxxxxxxx` | Channel ID ของ LINE Login Channel |
| `SUPABASE_URL` | `https://xxxx.supabase.co` | Project URL จาก Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | `eyJhbGci...` | **Secret** ใช้ฝั่ง Server เท่านั้น |
| `SESSION_SECRET` | ข้อความสุ่มยาว 32+ ตัวอักษร | ใช้เซ็น `HttpOnly` Cookie |
| `GEMINI_API_KEY` | `AIzaSy...` | *(แนะนำ)* คีย์ฟรีจาก [Google AI Studio](https://aistudio.google.com/apikey) สำหรับให้ AI สแกนรูปตารางเวร MYDUTY |

> **วิธีขอ `GEMINI_API_KEY` ฟรี (1 นาที):** เข้า [https://aistudio.google.com/apikey](https://aistudio.google.com/apikey) ➔ กด **Create API key** ➔ นำคีย์มาวางใน Vercel เป็น `GEMINI_API_KEY` (Free Tier ของ `gemini-2.5-flash` ใช้สแกนตารางเวรส่วนตัวได้ฟรีสบายๆ ครับ)

สร้าง `SESSION_SECRET` แบบสุ่มง่ายๆ ด้วย PowerShell หรือ Node.js:
```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

จากนั้นกด **Deployments ➔ Redeploy** 1 ครั้งเพื่อให้ Vercel โหลดค่า Env ใหม่

---

## ขั้นที่ 4: ทดสอบใช้งานจริง

1. เปิดลิงก์ **LIFF URL** (`https://liff.line.me/<LIFF_ID>`) ในแอป LINE บนมือถือ ➔ ระบบจะล็อกอินอัตโนมัติทันที
2. หรือเปิด `https://nurse-salary.vercel.app` บน Safari / Chrome ➔ กดปุ่มสีเขียว **"เข้า LINE"** ที่มุมบนขวาหรือในหน้า **ตั้งค่า**
3. เมื่อเข้าสู่ระบบครั้งแรก:
   - หากเครื่องเคยมีข้อมูลที่คุณกรอกเองไว้ จะมีหน้าต่างถามว่า **"ย้ายข้อมูลจากเครื่องขึ้น Cloud"** หรือ **"เริ่มใหม่สะอาดๆ"**
   - หลังเชื่อม Cloud แล้ว ข้อมูลจะซิงก์ข้ามทุกเครื่องและเก็บได้ไม่จำกัดปีครับ!

---

## ความปลอดภัย (Security Checklist)
- ไม่มี `NEXT_PUBLIC_SUPABASE_ANON_KEY` เปิดสิทธิ์สาธารณะอีกต่อไป
- ทุกตารางใน Supabase เปิด **RLS** โดยไม่มี Policy `anon` เปิดให้ใครอ่านตรงๆ
- ทุกคำขอ `/api/cloud/*` ตรวจสอบ `HttpOnly` Cookie `nursepay_session` ที่ออกจากการตรวจ LINE `id_token` กับเซิร์ฟเวอร์ LINE โดยตรง (`api.line.me/oauth2/v2.1/verify`)
- ข้อมูลทุกแถวถูกกรองด้วย `line_user_id` จาก Session Cookie ฝั่ง Server เสมอ
