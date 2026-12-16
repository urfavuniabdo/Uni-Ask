# قاعدة البيانات — المخطط والترحيلات والعزل

## المزود والاتصال

- المزود الافتراضي: SQL Server (`Database:Provider=SqlServer`) عبر `ConnectionStrings:DefaultConnection`.
- للاختبارات: `Database:Provider=Sqlite` مع ملف SQLite مؤقت (يُنشئ المخطط بـ `EnsureCreated`).
- الترحيل: `backend/src/UniAsk.Infrastructure/Persistence/Migrations/20261215132638_InitialCreate.cs`.
- سكربت SQL Server جاهز للتشغيل اليدوي (idempotent): `database/migrations/InitialCreate.sql`.

## كيانات رئيسية

| المجموعة | الجداول |
|---|---|
| الهوية والمنظمة | `Companies`, `CompanySettings`, `CompanyRoles`, `RolePermissions`, `UserCompanyAssignments`, `RefreshTokens`, جداول Identity (`AspNetUsers`, `AspNetRoles`, …), `Departments` |
| البنك والتصنيفات | `Categories` (شجرة أب/أبناء)، `Tags`, `Questions`, `QuestionVersions`, `QuestionOptions`, `MatrixRows`, `QuestionCategories` (رئيسي واحد + ثانوي متعدد بأوزان)، `QuestionTags` |
| النماذج | `Forms`, `FormVersions`, `FormSections`, `FormQuestions`, `FormQuestionConditions`, `FormParticipantFields`, `PerformanceLevels` |
| المشاركة | `Participants`, `ParticipantFieldValues`, `FormSessions`, `SessionAnswers`, `AnswerVersions`, `AnswerChoices`, `SessionEvents` |
| النتائج | `QuizResults`, `SurveyResults` |
| الملفات والاستيراد | `FileUploads`, `ImportJobs`, `ImportedDocuments`, `ExtractedContents`, `AiProcessingResults`, `ImportDraftQuestions`, `ImportDraftOptions`, `ImportApprovals`, `AiProviderConfigs` |
| التدقيق | `AuditLogs` |

## تعدد الشركات (Multi-Tenancy)

1. **فلتر EF عام:** كل كيان ينفّذ `ITenantEntity` له `HasQueryFilter(x => x.CompanyId == TenantId)` (مع `!IsDeleted` حيث ينطبق). `TenantId` يأتي من `ITenantContext` الذي تملؤه `TenantResolutionMiddleware` من ترويسة `X-Company-Id` والمستخدم المصادق.
2. **تحقق العضوية:** `ApiBase.RequireCompanyAsync()` يتحقق من أن المستخدم عضو نشط في الشركة المطلوبة (أو مدير منصة) قبل أي عملية، وإلا 403. غياب الترويسة ← 400.
3. **حارس الكتابة:** `UniAskDbContext.PrepareEntities()` يرفض أي إضافة/تعديل/حذف لكيان تابع لشركة مختلفة عن السياق (`UnauthorizedAccessException` ← 403).
4. **عزل القراءة:** كل استعلامات الإدارة تمر عبر الفلاتر. الاستثناءات المقصودة فقط:
   - نقاط المنصة للمدير العام (شركات/مستخدمين).
   - نقاط المشاركة العامة التي تستمد الشركة من رمز النموذج/الجلسة غير القابل للتخمين ثم تضبط السياق.
   - عمليات الخلفية التي تضبط `CompanyId` صراحة قبل العمل.
5. **احذر `IgnoreQueryFilters` داخل استعلام مُسقط (Projection):** تعطيل الفلتر في استعلام فرعي يعطّل الفلاتر لكل الاستعلام. أُصلح هذا في قائمة الجلسات، والاختبارات تغطي القائمة والتفاصيل والتصدير.

## سجلات غير قابلة للتعديل (Append-only)

- `SessionEvents`, `AnswerVersions`, `AuditLogs`: `PrepareEntities()` يرمي استثناءً عند أي محاولة تعديل أو حذف لهذه الكيانات.
- الإجابة الحالية في `SessionAnswers` تجميعية؛ التاريخ الكامل في `AnswerVersions` (رقم النسخة، نوع الحدث Answered/Modified/Cleared، القيم، المعرّفات المختارة).
- `AnswerChoices` جدول مساعد للتجميع الحالي فقط.

## الإصدارات (Versioning)

- **بنك الأسئلة:** `Question.CurrentVersionId` يشير لأحدث إصدار؛ التعديل ينشئ `QuestionVersion` جديدًا برقم متزايد ولا يحذف القديم. النماذج المنشورة تشير لإصدار محدد فيبقى ثابتًا.
- **النماذج:** `Form.CurrentVersionId` هو الإصدار المنشور. حفظ منشئ النموذج بعد النشر ينشئ `FormVersion` جديدًا (مسودة)؛ النشر يبدّل المؤشر. الجلسات تخزّن `FormVersionId` الذي بدأت به.

## إنشاء/تطبيق الترحيلات

```bash
cd backend
dotnet tool install --global dotnet-ef --version 8.0.31   # مرة واحدة
dotnet ef migrations add <Name> --project src/UniAsk.Infrastructure --startup-project src/UniAsk.API --context UniAskDbContext
dotnet ef database update --project src/UniAsk.Infrastructure --startup-project src/UniAsk.API --context UniAskDbContext
dotnet ef migrations script --idempotent --project src/UniAsk.Infrastructure --startup-project src/UniAsk.API --context UniAskDbContext --output "D:/UniAsk/database/migrations/InitialCreate.sql"
```

- التطبيق يطبّق الترحيلات تلقائيًا عند بدء التشغيل (`db.Database.MigrateAsync()` لمزود SQL Server).
- يمكن تطبيق السكربت يدويًا بدلًا من ذلك: `sqlcmd -S 127.0.0.1,1436 -U sa -P "..." -d UniAsk -i database/migrations/InitialCreate.sql`.

## البيانات الأولية (Seeding)

`DbInitializer` عند الإقلاع:
- أدوار Identity ودور `SuperAdmin`.
- قوالب أدوار الشركات النظامية (`CompanyAdmin`, `DepartmentManager`, `Analyst`) وصلاحياتها.
- إعداد مزود AI عام (`none`).
- حساب مدير المنصة من `Seed:SuperAdminEmail` / `Seed:SuperAdminPassword` (الافتراضي `admin@uniask.local` / `Admin@12345`).
- لا توجد أي بيانات تجريبية أو شركات أو نماذج مسبقة؛ قاعدة البيانات الجديدة تبدأ فارغة من بيانات العمل.

بيانات الخلفية:
- `Storage:Root` (افتراضي `backend/src/UniAsk.API/App_Data`) يحفظ الملفات المرفوعة.
- مجلد `logs/uniask-YYYYMMDD.log` لسجلات Serilog.

## النسخ الاحتياطي والترقية

- SQL Server: نسخ احتياطي دوري لقاعدة `UniAsk` + مجلد التخزين.
- الترقية: طبّق الترحيلات الجديدة (تلقائيًا عند الإقلاع أو بالسكربت). لا تحذف صفوف التاريخ (`SessionEvents`, `AnswerVersions`, `AuditLogs`).
