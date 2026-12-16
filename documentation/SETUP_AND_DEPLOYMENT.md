# الإعداد والنشر — UniAsk

## المتطلبات

- .NET SDK 8.0 (وقت التشغيل ASP.NET Core 8 للاستضافة)
- Node.js 20+ و npm
- SQL Server 2019+ (أو Docker) — أو SQLite للاختبار فقط
- (اختياري) dotnet-ef 8.0.31 لتوليد الترحيلات

## متغيرات البيئة والإعدادات

تُقرأ من `appsettings.json` أو متغيرات البيئة (استخدم `__` للفصل، أو متغيرات .NET القياسية):

| المفتاح | الافتراضي | الوصف |
|---|---|---|
| `ASPNETCORE_ENVIRONMENT` | `Production` | `Development` يفعّل Swagger بدون HSTS |
| `ASPNETCORE_URLS` | — | مثل `http://0.0.0.0:5080` أو استخدم `--urls` |
| `ConnectionStrings__DefaultConnection` | اتصال SQL Server المحلي | سلسلة اتصال SQL Server (أو SQLite عند اختيار المزود) |
| `Database__Provider` | `SqlServer` | `SqlServer` أو `Sqlite` |
| `Jwt__Key` | مفتاح تطوير | **يجب تغييره في الإنتاج** (32 حرفًا/بايت على الأقل، عشوائي وقوي) |
| `Jwt__Issuer` / `Jwt__Audience` | `UniAsk` | مطابقة التوكن |
| `Jwt__AccessTokenMinutes` | `120` | عمر توكن الوصول |
| `Jwt__RefreshTokenDays` | `7` | عمر توكن التجديد |
| `App__PublicBaseUrl` | `http://localhost:5173` | أصل روابط المشاركة و QR |
| `App__FrontendOrigins` | `http://localhost:5173,http://127.0.0.1:5173` | أصول CORS مفصولة بفواصل |
| `Seed__SuperAdminEmail` | `admin@uniask.local` | بريد مدير المنصة الأول |
| `Seed__SuperAdminPassword` | `Admin@12345` | كلمة مدير المنصة الأول — غيّرها فورًا في الإنتاج |
| `Storage__Root` | `App_Data` داخل مشروع API | مجلد تخزين الملفات (يجب أن يكون قابلًا للكتابة) |
| `Session__AbandonAfterMinutes` | `30` | مدة خمول الجلسة قبل اعتبارها متروكة (5–1440) |
| `Session__MonitorIntervalSeconds` | `45` | دورة مراقب الجلسات (15–600) |
| `Export__PdfFontFamily` | `Segoe UI` | خط تصدير PDF (على Linux ثبّت خطًا عربيًا مثل Noto Sans Arabic) |
| `Serilog__*` | appsettings | مستوى السجلات ومخرجاتها |

> ملاحظة: إعدادات مزود الذكاء الاصطناعي (OpenAI-compatible) تُدار من الشركة/المنصة عبر `/api/settings/ai` وتُخزَّن مشفّرة/محلية في قاعدة البيانات، ولا تُقرأ من متغيرات البيئة.

## التشغيل المحلي

```bash
# قاعدة البيانات
docker run -d --name uniask-sql -e "ACCEPT_EULA=Y" -e "MSSQL_SA_PASSWORD=UniAsk!Passw0rd2026" -p 1436:1433 mcr.microsoft.com/mssql/server:2022-latest

# الخلفية (يعيد البناء ويطبّق الترحيلات ويضبط البيانات الأولية)
cd backend
dotnet run --project src/UniAsk.API --urls http://127.0.0.1:5080

# الواجهة (Vite يوجّه /api و /hubs إلى 127.0.0.1:5080)
cd frontend
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

- فحص الصحة: `curl http://127.0.0.1:5080/health`
- الاختبارات: `cd backend && dotnet test UniAsk.sln`.

## بناء الإنتاج

### 1) الواجهة

```bash
cd frontend
npm ci
npm run build
# انسخ dist إلى wwwroot داخل مشروع/مجلد نشر الـ API ليخدمها Kestrel مع SPA Fallback
```

### 2) الخلفية

```bash
cd backend
dotnet publish src/UniAsk.API/UniAsk.API.csproj -c Release -o C:/publish/uniask-api
```

- انسخ محتوى `frontend/dist` إلى `C:/publish/uniask-api/wwwroot`.
- شغّل: `dotnet UniAsk.API.dll --urls http://127.0.0.1:5080` (خلف IIS/Nginx أو كخدمة Windows باستخدام `sc.exe`/NSSM).
- اضبط متغيرات البيئة في بيئة الخدمة (خاصة `Jwt__Key` و`ConnectionStrings__DefaultConnection` و`Seed__SuperAdminEmail` و`Seed__SuperAdminPassword` و`App__PublicBaseUrl`).
- قاعدة البيانات الجديدة تبدأ فارغة: لا توجد بيانات أو شركات تجريبية، ويُنشأ فقط حساب مدير المنصة.

### 3) خلف وكيل عكسي (Nginx / IIS)

- وجّه `/` إلى الـ API (الذي يخدم `wwwroot`) مع دعم WebSocket لـ `/hubs/live` (`Upgrade` و`Connection`).
- أعد توجيه `/api` و`/hubs` إلى منفذ Kestrel الداخلي.
- صرّح بحجم الرفع للاستيراد (حتى 120MB) ورفع المشاركين (26MB) في الوكيل (`client_max_body_size 130m`).
- HTTPS إلزامي في الإنتاج (HSTS مفعّل تلقائيًا خارج Development).

## قائمة تحقق أمنية قبل الإنتاج

- [ ] تغيير `Jwt__Key` إلى سر عشوائي قوي وتخزينه في مدير أسرار.
- [ ] تغيير كلمة مدير المنصة الأول بعد أول دخول.
- [ ] تقييد الوصول إلى SQL Server وعدم استخدام SA للتطبيق (أنشئ مستخدمًا بصلاحيات محدودة على قاعدة `UniAsk`).
- [ ] تفعيل HTTPS وتقييد CORS على أصل الواجهة الفعلي فقط.
- [ ] مجلد التخزين على قرص دائم + نسخ احتياطي.
- [ ] مراقبة مجلد `logs/` و`/health`.
- [ ] استخدام Redis/Backplane وطابور خارجي عند تشغيل أكثر من نسخة (راجع القيود في README).

## استكشاف الأخطاء

- **فشل الإقلاع مع خطأ قاعدة البيانات:** تحقق من `ConnectionStrings__DefaultConnection` وجاهزية SQL Server؛ التطبيق يبدأ لكن يبقى يسجّل الخطأ حتى تجهز القاعدة (ثم أعد تشغيله).
- **401 بعد الدخول:** تأكد من تطابق `Jwt__Key/Issuer/Audience` بين عملية التوقيع والتحقق (لا تغيّرها أثناء التشغيل).
- **403 مع ترويسة الشركة:** المستخدم غير معيّن في تلك الشركة أو التعيين موقوف أو الشركة موقوفة.
- **409 عند الإجابة:** الجلسة منتهية أو مرسلة مسبقًا.
