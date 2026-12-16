# دليل الـ API — UniAsk

- Base URL محلي: `http://127.0.0.1:5080`
- Swagger UI: `/swagger` ← OpenAPI JSON: `/swagger/v1/swagger.json`
- تنسيق الاستجابة: JSON بأسماء camelCase، والتعدادات (Enums) كنصوص.
- الأخطاء:
  - أخطاء العمل: `{ "message": "…", "status": 400 }` (أو 403/404/409/401).
  - أخطاء التحقق (FluentValidation): `{ "message": "…", "errors": [{ "field": "Name", "message": "…" }] }`.
  - 429 عند تجاوز حد المعدل.

## المصادقة والسياق

1. `POST /api/auth/login` بالجسم `{ "email", "password", "companyId"? }` ← يعيد `{ accessToken, refreshToken, expiresAt, user }`.
2. أضف الترويسة `Authorization: Bearer <accessToken>`.
3. لكل الطلبات الخاصة بشركة أضف الترويسة `X-Company-Id: <companyId>`.
   - غيابها في نقاط الشركة ← 400.
   - شركة لا ينتمي إليها المستخدم ← 403 حتى لو كان مدير منصة؟ مدير المنصة يُسمح له بأي سياق شركة، لكن سياقًا واحدًا فقط في الطلب.
4. `POST /api/auth/refresh` بالجسم `{ "refreshToken" }`، و`POST /api/auth/logout`.
5. `GET /api/auth/me` يعيد المستخدم وصلاحياته في سياق الشركة الحالي.

الحدود: نقطة الدخول 20 طلبًا/دقيقة لكل IP، ونقاط المشاركة العامة 240 طلبًا/دقيقة لكل IP.

## الأدوار الافتراضية

| الدور | الصلاحيات |
|---|---|
| SuperAdmin (منصة) | كل الصلاحيات + إدارة الشركات والمستخدمين والأدوار والمقارنة |
| CompanyAdmin | كل صلاحيات الشركة الخمس عشرة |
| DepartmentManager | عرض النماذج والمشاركين والردود، البث المباشر، التحليلات، التصدير |
| Analyst | عرض النماذج والردود، التحليلات، التصدير، عرض سجل التدقيق |

مفاتيح الصلاحيات: `forms.view`, `forms.edit`, `forms.publish`, `questions.manage`, `categories.manage`, `departments.manage`, `participants.view`, `responses.view`, `sessions.live`, `analytics.view`, `reports.export`, `audit.view`, `users.manage`, `settings.manage`, `aiimport.run`.

## نقاط المنصة (SuperAdmin فقط — `[Authorize(Policy="SuperAdmin")]`)

| الطريقة | المسار | الوصف |
|---|---|---|
| GET | `/api/companies` | قائمة الشركات |
| GET | `/api/companies/platform-stats` | إحصائيات المنصة |
| GET | `/api/companies/compare` | مقارنة الشركات |
| GET/POST | `/api/companies` / `/{id}` / `PUT /{id}` / `DELETE /{id}` | إدارة الشركات (DELETE = أرشفة) |
| POST | `/api/companies/{id}/status` | `{ "status": "Active|Suspended|Archived" }` |
| GET/PUT | `/api/companies/{id}/settings` | إعدادات الشركة (قاموس مفتاح/قيمة) |
| GET/POST/PUT/DELETE | `/api/companies/{companyId}/roles[/{roleId}]` | أدوار الشركة المخصصة والصلاحيات |
| GET/POST/PUT/DELETE | `/api/users` / `/{id}` / `/{id}/assignments/{companyId}` | المستخدمون والتعيينات `assignments: [{ companyId, roleKey, isActive }]` |

## القواميس والبنك

| الطريقة | المسار | الصلاحية |
|---|---|---|
| GET/POST/PUT/DELETE | `/api/departments[/{id}]` | عرض: forms.view — تعديل: departments.manage |
| GET/POST/PUT/DELETE | `/api/categories[/{id}]`، و`GET /api/categories/tags` | عرض: forms.view — تعديل: categories.manage |
| GET | `/api/questions?search&categoryId&type&difficulty&tag&archived&page&pageSize` | forms.view |
| GET | `/api/questions/{id}` | forms.view |
| POST | `/api/questions?formType=Quiz|Survey` | questions.manage |
| PUT | `/api/questions/{id}?formType=` | questions.manage — يُنشئ إصدارًا جديدًا |
| POST | `/api/questions/{id}/archive`، `/restore`، `/duplicate` | questions.manage |
| DELETE | `/api/questions/{id}` | questions.manage |
| POST | `/api/questions/bulk-classify` | questions.manage |

## النماذج (منشئ النماذج)

| الطريقة | المسار | ملاحظات |
|---|---|---|
| GET | `/api/forms?search&type&status&page&pageSize` | يُرجع `{ items, total, page, pageSize }` مع `hasUnpublishedChanges` |
| POST | `/api/forms` | `{ title, type: "Quiz|Survey", description? }` |
| GET/PUT | `/api/forms/{id}/builder` | الحالة الكاملة + الأسئلة والشروط والحقول والمستويات |
| POST | `/api/forms/{id}/publish` | يعيد `{ success, errors[], publicToken }`؛ النشر يفشل مع قائمة أخطاء إن كان الاختبار بلا إجابة صحيحة أو بلا حقول مشارك مطلوبة |
| POST | `/api/forms/{id}/status` | `{ status: "Published|Paused|Closed|... }` |
| PUT | `/api/forms/{id}/link` | `{ tokenEnabled?, tokenExpiresAt?, maxResponses?, allowMultipleAttempts? }` |
| POST | `/api/forms/{id}/regenerate-token` | رمز عام جديد |
| POST | `/api/forms/{id}/duplicate` | نسخ النموذج |
| DELETE | `/api/forms/{id}` | حذف/أرشفة |
| GET | `/api/forms/{id}/qr?baseUrl=` | صورة PNG لرمز QR لرابط المشاركة |

قواعد مهمة:
- حفظ النموذج المنشور ينشئ **مسودة إصدار جديدة**؛ الإصدار المنشور يبقى ثابتًا والجلسات الجارية تستمر عليه حتى النشر التالي.
- الاستبيان: لا توجد إجابات صحيحة (يُجبر الخادم `isCorrect=false` و`score=0`).
- الاختبار: سؤال الاختيار الواحد يتطلب إجابة صحيحة واحدة بالضبط؛ `MultipleChoice` يتطلب واحدة على الأقل؛ `Numeric`/`LinearScale` يتطلب `numericAnswer`؛ النشر يتطلب حقول `FullName` و`Phone` و`Department` بوضع `Required` ما لم يُفعَّل `allowAnonymous`.

## المشاركة العامة (بدون حساب — العزل من الرمز فقط)

| الطريقة | المسار |
|---|---|
| GET | `/api/public/forms/{token}` — يعيد النموذج المنشور و`availability`: `open|disabled|expired|notfound|paused|closed|notstarted|ended|maxed` |
| POST | `/api/public/forms/{token}/sessions` — `{ anonymous, fullName?, phone?, departmentId?, employeeId?, email?, customFields?, browser?, deviceType?, technicalInfo? }` ← `{ sessionToken, resumed, availability, state }` |
| GET | `/api/public/sessions/{sessionToken}` — حالة الجلسة والإجابات والنتيجة (إن سُمح) |
| PUT | `/api/public/sessions/{sessionToken}/answers/{formQuestionId}` |
| POST | `/api/public/sessions/{sessionToken}/events` — `{ events: [{ type, formQuestionId?, dataJson? }] }` (أنواع محددة بقائمة بيضاء) |
| POST | `/api/public/sessions/{sessionToken}/heartbeat` |
| POST | `/api/public/sessions/{sessionToken}/submit` |
| POST | `/api/public/sessions/{sessionToken}/upload` — ملف واحد `file` (حد 26MB) |

أجسام الإجابات حسب النوع (`SaveAnswerRequest`):
- اختيارات (SingleChoice/MultipleChoice/Dropdown/RatingScale/TrueFalse/YesNo): `{ "selectedOptionIds": ["guid", ...] }`
- رقمية/مقياس: `{ "numericValue": 4 }`
- نصية/تاريخ/وقت: `{ "text": "..." }`
- ترتيب/مصفوفة/عبارات متعددة/رفع ملف: `{ "jsonValue": "..." }`

السلوكيات المفروضة من الخادم:
- انتهاء الوقت: يُغلق الجلسة (Expired) أو يُسلّمها تلقائيًا عند `autoSubmitOnTimeout`، وأي إجابة بعد الانتهاء ← 409.
- الشروط تُقيَّم على الخادم عند التحقق من الأسئلة المطلوبة عند الإرسال.
- الإجابات تُقيَّم وتُحفظ نسخة تاريخية لكل تعديل في `AnswerVersions` وسجل أحداث في `SessionEvents`.
- بعد الإرسال: تعديل الإجابات ممنوع (409) إلا إذا سمح النموذج بذلك للاختبارات.

## الجلسات المباشرة والتحليلات والتقارير والتدقيق

| الطريقة | المسار | الصلاحية |
|---|---|---|
| GET | `/api/sessions?formId&status&departmentId&anonymous&from&to&search&page&pageSize` | responses.view |
| GET | `/api/sessions/{id}` | responses.view — تفاصيل كاملة مع نسخ الإجابات والأحداث |
| GET | `/api/live/stats` | sessions.live — إحصائيات ونشاط حديث |
| GET | `/api/analytics/overview` | analytics.view — فلاتر: formId, formType, from, to, departmentId, categoryId, anonymous, status |
| GET | `/api/analytics/departments` | analytics.view |
| GET | `/api/analytics/categories` | analytics.view |
| GET | `/api/analytics/questions/{formQuestionId}` | analytics.view |
| GET | `/api/analytics/emerging` | analytics.view |
| GET | `/api/analytics/compare` | SuperAdmin فقط |
| GET | `/api/reports/export?type=&format=&formId=&from=&to=&sessionId=` | reports.export (و audit.view لـ type=audit) |
| GET | `/api/audit?search&action&from&to&page&pageSize` | audit.view |

أنواع التصدير: `responses`, `session`, `analytics`, `audit` (راجع `ExportService` للأنواع المدعومة) وبصيغ `csv`, `xlsx`, `pdf`. تصدير `session` يتطلب `sessionId` ويخضع لعزل الشركة (404 عبر الشركات).

## الاستيراد الذكي

| الطريقة | المسار | ملاحظات |
|---|---|---|
| POST | `/api/imports` | multipart: `title` + `files` (1–10 ملفات) — صلاحية aiimport.run |
| GET | `/api/imports?status=` | قائمة العمليات |
| GET | `/api/imports/{id}` | التفاصيل والمسودات والموافقات و`allowedNextActions` |
| POST | `/api/imports/{id}/resume` | إعادة تشغيل المعالجة |
| PUT | `/api/imports/{id}/drafts/{draftId}` | تعديل مسودة (النص في مرحلة الأسئلة، التصنيف في مرحلتي الأسئلة/التصنيفات، الخيارات بعد الاعتماد) |
| POST | `/api/imports/{id}/drafts/{draftId}/approve` / `reject` | المرحلة 1 |
| POST | `/api/imports/{id}/drafts/approve-bulk` | اعتماد جماعي |
| POST | `/api/imports/{id}/drafts/{draftId}/merge` | `{ "intoDraftId": "guid" }` |
| POST | `/api/imports/{id}/drafts/{draftId}/split` | `{ "newCleanedText", "newDescription"?, "newPrimaryCategoryId"? }` |
| POST | `/api/imports/{id}/advance` | الانتقال من مراجعة الأسئلة إلى تأكيد التصنيفات (لا مسودات معلقة + سؤال معتمد واحد على الأقل) |
| POST | `/api/imports/{id}/confirm-categories` | `{ "items": [{ draftId, primaryCategoryId, secondaryCategoryIds, tags }] }` |
| POST | `/api/imports/{id}/confirm-answers` | المرحلة 3 |
| POST | `/api/imports/{id}/finalize` | `{ saveToBank, formId?, formTitle?, formType?, addAllApproved }` — ينشئ أسئلة في البنك (وإضافة لنموذج هدف أو نموذج جديد **مسودة**) |

حالات العملية: `Uploaded → Processing → Extracting → Cleaning → Categorizing → AwaitingQuestionApproval → AwaitingCategoryApproval → AwaitingAnswerConfiguration → AwaitingFinalReview → Completed` (أو `Failed`).

## الإعدادات والملفات والبث

| الطريقة | المسار | ملاحظات |
|---|---|---|
| GET/PUT | `/api/settings/company` | إعدادات الشركة (settings.manage) |
| GET/PUT | `/api/settings/ai` | مزود الذكاء الاصطناعي (مفتاح API لا يُعاد أبدًا، فقط `hasApiKey`) |
| POST | `/api/settings/ai/test` | اختبار اتصال المزود |
| POST | `/api/files` | رفع أصول النماذج (صور) |
| GET | `/api/files/{id}` | ملف خاص بسياق الشركة |
| GET | `/api/files/public/{id}` | ملف عام مسموح (شعار/غلاف) |
| WS | `/hubs/live` (SignalR) | `JoinCompany(companyId)` — يتطلب توكن `access_token` وعضوية في الشركة |

## الأسطح العامة الأخرى

- `GET /health` → `{ "status": "ok", "timeUtc": "…" }`.
- الواجهة تُخدَّم من `wwwroot` عند وجودها مع Fallback لمسار SPA بما فيه `/forms/{token}`.
