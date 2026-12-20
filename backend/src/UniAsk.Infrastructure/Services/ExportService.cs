using System.Globalization;
using System.Text;
using ClosedXML.Excel;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;
using UniAsk.Application.Abstractions;
using UniAsk.Application.Dtos;
using UniAsk.Application.Evaluation;
using UniAsk.Domain;
using UniAsk.Domain.Entities;
using UniAsk.Infrastructure.Persistence;

namespace UniAsk.Infrastructure.Services;

public record ExportFile(byte[] Content, string ContentType, string FileName);

public class ExportTable
{
    public string Title { get; set; } = "";
    public string[] Headers { get; set; } = Array.Empty<string>();
    public List<string[]> Rows { get; set; } = new();
}

/// <summary>Exports analytics/report data to CSV, XLSX and PDF within the caller's tenant scope.</summary>
public class ExportService
{
    private readonly UniAskDbContext _db;
    private readonly SessionAdminService _sessions;
    private readonly AnalyticsService _analytics;
    private readonly ITenantContext _tenant;
    private readonly string _pdfFont;

    public ExportService(UniAskDbContext db, SessionAdminService sessions, AnalyticsService analytics, ITenantContext tenant, IConfiguration config)
    {
        _db = db;
        _sessions = sessions;
        _analytics = analytics;
        _tenant = tenant;
        _pdfFont = config["Export:PdfFontFamily"] ?? "Segoe UI";
        QuestPDF.Settings.License = QuestPDF.Infrastructure.LicenseType.Community;
    }

    // ───────────── Per-form responses sheet (rows = participants, columns = questions) ─────────────
    /// <summary>Builds a single-sheet Excel workbook for one form: title row = form title, then one column per question and one row per response.</summary>
    public async Task<ExportFile> ExportFormGridAsync(Guid formId)
    {
        var form = await _db.Forms.IgnoreQueryFilters().AsNoTracking().FirstOrDefaultAsync(f => f.Id == formId && !f.IsDeleted)
                   ?? throw AppException.NotFound("النموذج غير موجود");

        var prevCompany = _tenant.CompanyId;
        _tenant.CompanyId = form.CompanyId;
        try
        {
            var versionId = form.CurrentVersionId;
            if (versionId == null)
                versionId = await _db.FormVersions.AsNoTracking().Where(v => v.FormId == formId)
                    .OrderByDescending(v => v.VersionNumber).Select(v => (Guid?)v.Id).FirstOrDefaultAsync();

            var questionColumns = new List<(Guid Id, string Title)>();
            if (versionId != null)
            {
                var currentQuestions = await _db.FormQuestions.AsNoTracking()
                    .Where(q => q.FormVersionId == versionId.Value)
                    .OrderBy(q => q.Order)
                    .Select(q => new { q.Id, Title = q.TitleOverride ?? q.QuestionVersion!.Title })
                    .ToListAsync();
                questionColumns.AddRange(currentQuestions.Select(q => (q.Id, (string)q.Title)));
            }

            var sessions = await _db.FormSessions.AsNoTracking()
                .Include(s => s.Participant)
                .Where(s => s.FormId == formId && (s.Status == SessionStatus.Submitted || s.Status == SessionStatus.Expired))
                .OrderBy(s => s.StartedAt).ThenBy(s => s.AttemptNumber)
                .ToListAsync();

            var sessionIds = sessions.Select(s => s.Id).ToList();
            var answers = sessionIds.Count == 0
                ? new List<SessionAnswer>()
                : await _db.SessionAnswers.AsNoTracking().Where(a => sessionIds.Contains(a.SessionId) && a.IsAnswered).ToListAsync();

            // Keep answers recorded against questions of older versions as extra columns at the end.
            var knownIds = questionColumns.Select(c => c.Id).ToHashSet();
            var extraIds = answers.Select(a => a.FormQuestionId).Where(id => !knownIds.Contains(id)).Distinct().ToList();
            if (extraIds.Count > 0)
            {
                var extraQuestions = await _db.FormQuestions.AsNoTracking().Where(q => extraIds.Contains(q.Id))
                    .Select(q => new { q.Id, Title = q.TitleOverride ?? q.QuestionVersion!.Title, q.Order }).ToListAsync();
                questionColumns.AddRange(extraQuestions.OrderBy(q => q.Order).Select(q => (q.Id, (string)(q.Title + " (إصدار سابق)"))));
            }

            var choices = sessionIds.Count == 0
                ? new List<AnswerChoice>()
                : await _db.AnswerChoices.AsNoTracking().Where(c => sessionIds.Contains(c.SessionId)).ToListAsync();
            var choiceOptionIds = choices.Select(c => c.QuestionOptionId).Distinct().ToList();
            var optionTexts = choiceOptionIds.Count == 0
                ? new Dictionary<Guid, string>()
                : await _db.QuestionOptions.AsNoTracking().Where(o => choiceOptionIds.Contains(o.Id)).ToDictionaryAsync(o => o.Id, o => o.Text);

            var displayByAnswer = new Dictionary<(Guid, Guid), string>();
            if (sessionIds.Count > 0)
            {
                var versions = await _db.AnswerVersions.AsNoTracking()
                    .Where(v => sessionIds.Contains(v.SessionId) && v.DisplayValue != null)
                    .Select(v => new { v.SessionId, v.FormQuestionId, v.VersionNumber, v.DisplayValue })
                    .ToListAsync();
                foreach (var g in versions.GroupBy(v => (v.SessionId, v.FormQuestionId)))
                    displayByAnswer[g.Key] = g.OrderByDescending(x => x.VersionNumber).First().DisplayValue!;
            }

            var answerBySession = answers.GroupBy(a => a.SessionId).ToDictionary(g => g.Key, g => g.ToDictionary(a => a.FormQuestionId));
            var choiceByAnswer = choices.GroupBy(c => c.SessionAnswerId).ToDictionary(g => g.Key, g => g.Select(c => c.QuestionOptionId).ToList());

            using var wb = new XLWorkbook();
            var ws = wb.Worksheets.Add(SafeSheetName(form.Title, 1));
            ws.RightToLeft = true;
            var colCount = Math.Max(1, questionColumns.Count + 1);

            // Row 1: form title as the sheet heading.
            ws.Cell(1, 1).Value = string.IsNullOrWhiteSpace(form.Title) ? "استجابات النموذج" : form.Title;
            if (colCount > 1) ws.Range(1, 1, 1, colCount).Merge();
            var heading = ws.Cell(1, 1);
            heading.Style.Font.Bold = true;
            heading.Style.Font.FontSize = 15;
            heading.Style.Font.FontColor = XLColor.FromHtml("#1e40af");
            heading.Style.Fill.BackgroundColor = XLColor.FromHtml("#eff6ff");
            heading.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            heading.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            heading.Style.Alignment.WrapText = false;
            ws.Row(1).Height = 26;

            // Row 2: headers (participant/user first, then one column per question).
            ws.Cell(2, 1).Value = "المشارك / المستخدم";
            for (var i = 0; i < questionColumns.Count; i++)
                ws.Cell(2, i + 2).Value = string.IsNullOrWhiteSpace(questionColumns[i].Title) ? $"سؤال {i + 1}" : questionColumns[i].Title;
            for (var c = 1; c <= colCount; c++)
            {
                var cell = ws.Cell(2, c);
                cell.Style.Font.Bold = true;
                cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#e7f0fe");
                cell.Style.Font.FontColor = XLColor.FromHtml("#2563eb");
                cell.Style.Alignment.WrapText = true;
                cell.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            }

            // Rows 3+: one row per response.
            var rowIndex = 3;
            foreach (var s in sessions)
            {
                ws.Cell(rowIndex, 1).SetValue(ParticipantLabel(s));
                answerBySession.TryGetValue(s.Id, out var map);
                for (var qi = 0; qi < questionColumns.Count; qi++)
                {
                    var text = "";
                    if (map != null && map.TryGetValue(questionColumns[qi].Id, out var a))
                    {
                        if (displayByAnswer.TryGetValue((s.Id, questionColumns[qi].Id), out var dv) && !string.IsNullOrWhiteSpace(dv)) text = dv;
                        else if (a.NumericValue != null) text = a.NumericValue.Value.ToString("0.####", CultureInfo.InvariantCulture);
                        else if (!string.IsNullOrWhiteSpace(a.AnswerText)) text = a.AnswerText!;
                        else if (a.BoolValue != null) text = a.BoolValue.Value ? "نعم" : "لا";
                        else if (choiceByAnswer.TryGetValue(a.Id, out var optIds))
                            text = string.Join("، ", optIds.Select(id => optionTexts.GetValueOrDefault(id, "")).Where(x => x.Length > 0));
                    }
                    if (text.Length > 0 && "=+-@".Contains(text[0])) text = "'" + text;
                    if (text.Length > 32000) text = text[..32000];
                    ws.Cell(rowIndex, qi + 2).SetValue(text);
                }
                rowIndex++;
            }
            if (sessions.Count > 0)
            {
                ws.Range(3, 1, rowIndex - 1, colCount).Style.Alignment.Vertical = XLAlignmentVerticalValues.Top;
                ws.Range(3, 1, rowIndex - 1, 1).Style.Font.Bold = true;
            }

            ws.SheetView.FreezeRows(2);
            ws.Columns().AdjustToContents(1, Math.Min(ws.LastRowUsed()?.RowNumber() ?? 2, 150));
            foreach (var col in ws.Columns(1, colCount))
            {
                if (col.Width > 58) col.Width = 58;
                else if (col.Width < 14) col.Width = 14;
            }

            using var ms = new MemoryStream();
            wb.SaveAs(ms);
            var baseName = SafeFileName(string.IsNullOrWhiteSpace(form.Title) ? "استجابات-النموذج" : form.Title);
            return new ExportFile(ms.ToArray(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", baseName + ".xlsx");
        }
        finally
        {
            _tenant.CompanyId = prevCompany;
        }
    }

    private static string ParticipantLabel(FormSession s)
    {
        if (s.Participant != null)
        {
            var p = s.Participant;
            var name = p.FullName?.Trim();
            var empId = p.EmployeeId?.Trim();
            if (!string.IsNullOrWhiteSpace(name) && !string.IsNullOrWhiteSpace(empId)) return $"{name} ({empId})";
            if (!string.IsNullOrWhiteSpace(name)) return name!;
            if (!string.IsNullOrWhiteSpace(empId)) return empId!;
            if (!string.IsNullOrWhiteSpace(p.Email)) return p.Email!.Trim();
            if (!string.IsNullOrWhiteSpace(p.Phone)) return p.Phone!.Trim();
            return "مشارك";
        }
        return string.IsNullOrWhiteSpace(s.AnonymousId) ? "مشارك مجهول" : $"مجهول ({s.AnonymousId})";
    }

    private static string SafeFileName(string name)
    {
        var invalid = Path.GetInvalidFileNameChars();
        var clean = new string(name.Where(ch => !invalid.Contains(ch) && ch != '\r' && ch != '\n').ToArray()).Trim().TrimEnd('.');
        if (clean.Length == 0) clean = "uniask-responses";
        return clean.Length > 100 ? clean[..100] : clean;
    }

    public async Task<ExportFile> ExportAsync(string type, string format, string? formId, string? from, string? to, Guid? sessionId)
    {
        format = (format ?? "csv").ToLowerInvariant();
        if (format is not ("csv" or "xlsx" or "pdf")) throw AppException.BadRequest("صيغة التصدير غير مدعومة (csv / xlsx / pdf)");
        DateTime? fromDate = DateTime.TryParse(from, out var f) ? DateTime.SpecifyKind(f.Date, DateTimeKind.Utc) : null;
        DateTime? toDate = DateTime.TryParse(to, out var t) ? DateTime.SpecifyKind(t.Date, DateTimeKind.Utc).AddDays(1) : null;
        var tables = await BuildTablesAsync(type, new AnalyticsFilter(formId, null, fromDate, toDate, null, null, null, null), sessionId);
        if (tables.Count == 0) tables.Add(new ExportTable { Title = "تقرير", Headers = new[] { "لا توجد بيانات" } });

        var stamp = DateTime.UtcNow.ToString("yyyyMMdd-HHmm");
        var baseName = $"uniask-{type}-{stamp}";
        return format switch
        {
            "csv" => new ExportFile(BuildCsv(tables), "text/csv; charset=utf-8", baseName + ".csv"),
            "xlsx" => new ExportFile(BuildXlsx(tables), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", baseName + ".xlsx"),
            _ => new ExportFile(BuildPdf(type, tables), "application/pdf", baseName + ".pdf")
        };
    }

    private static string Fmt(string? key) => key ?? "";
    private static string FmtDate(DateTime? dt) => dt?.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture) ?? "";
    private static string FmtNum(decimal? v) => v?.ToString("0.##", CultureInfo.InvariantCulture) ?? "";
    private static string FmtNum(double? v) => v?.ToString("0.##", CultureInfo.InvariantCulture) ?? "";

    private async Task<List<ExportTable>> BuildTablesAsync(string type, AnalyticsFilter filter, Guid? sessionId)
    {
        var tables = new List<ExportTable>();
        var sessionsFilter = Parse(filter);

        switch (type)
        {
            case "session":
            {
                if (sessionId == null) throw AppException.BadRequest("معرف الجلسة مطلوب");
                var d = await _sessions.GetDetailAsync(sessionId.Value);
                tables.Add(new ExportTable
                {
                    Title = $"تقرير استجابة فردية — {d.FormTitle}",
                    Headers = new[] { "الحقل", "القيمة" },
                    Rows = new List<string[]>
                    {
                        new[] { "النموذج", d.FormTitle }, new[] { "نوع النموذج", d.FormType == "Quiz" ? "اختبار" : "استبيان" },
                        new[] { "المشارك", d.Participant?.FullName ?? "مشارك مجهول" }, new[] { "الجوال", d.Participant?.Phone ?? "" },
                        new[] { "القسم", d.DepartmentName ?? "" }, new[] { "الحالة", d.Status },
                        new[] { "البداية", FmtDate(d.StartedAt) }, new[] { "الإرسال", FmtDate(d.SubmittedAt) },
                        new[] { "المدة (ثانية)", d.DurationSeconds?.ToString() ?? "" }, new[] { "نسبة الإكمال %", FmtNum(d.CompletionPercent) },
                        new[] { "الدرجة", d.Score != null ? $"{FmtNum(d.Score)} / {FmtNum(d.MaxScore)}" : "" },
                        new[] { "النسبة %", FmtNum(d.Percentage) }, new[] { "المستوى", d.Result?.PerformanceLevel ?? "" },
                        new[] { "المتصفح", d.Browser ?? "" }, new[] { "نوع الجهاز", d.DeviceType ?? "" }
                    }
                });
                tables.Add(new ExportTable
                {
                    Title = "الإجابات",
                    Headers = new[] { "السؤال", "النوع", "الإجابة", "الدرجة", "صحيحة", "التصنيفات", "عدد التعديلات", "أول إجابة", "آخر إجابة", "المدة (ثانية)" },
                    Rows = d.Answers.Select(a => new[]
                    {
                        a.QuestionTitle, QuestionTypeLabel(a.QuestionType), a.DisplayValue ?? "", a.Score != null ? FmtNum(a.Score) : "",
                        a.IsCorrect == null ? "" : a.IsCorrect.Value ? "نعم" : "لا", string.Join("، ", a.Categories),
                        Math.Max(0, a.Versions.Length - 1).ToString(), FmtDate(a.FirstAnsweredAt), FmtDate(a.LastAnsweredAt), a.AnswerDurationSeconds?.ToString() ?? ""
                    }).ToList()
                });
                tables.Add(new ExportTable
                {
                    Title = "سجل الأحداث",
                    Headers = new[] { "الوقت", "نوع الحدث", "السؤال", "تفاصيل" },
                    Rows = d.Events.Select(e => new[] { FmtDate(e.OccurredAt), e.Type, e.QuestionTitle ?? "", e.DataJson ?? "" }).ToList()
                });
                break;
            }
            case "responses":
            case "sessions":
            {
                var sessions = await QuerySessionsAsync(sessionsFilter);
                var formTitles = await _db.Forms.AsNoTracking().ToDictionaryAsync(f => f.Id, f => new { f.Title, f.Type });
                var depNames = await _db.Departments.AsNoTracking().ToDictionaryAsync(d => d.Id, d => d.Name);
                tables.Add(new ExportTable
                {
                    Title = "الاستجابات",
                    Headers = new[] { "النموذج", "النوع", "المشارك", "مجهول", "المعرّف المجهول", "القسم", "الحالة", "البداية", "الإرسال", "المدة (ث)",
                        "نسبة الإكمال %", "الإجابات", "إجمالي الأسئلة", "الدرجة", "النسبة %", "ناجح", "المحاولة" },
                    Rows = sessions.Select(s =>
                    {
                        var form = formTitles.GetValueOrDefault(s.FormId);
                        return new[]
                        {
                            form?.Title ?? "", form?.Type == FormType.Quiz ? "اختبار" : "استبيان", s.Participant?.FullName ?? "مشارك مجهول",
                            s.ParticipantId == null ? "نعم" : "لا", s.AnonymousId ?? "", s.DepartmentId != null ? depNames.GetValueOrDefault(s.DepartmentId.Value, "") : "",
                            s.Status.ToString(), FmtDate(s.StartedAt), FmtDate(s.SubmittedAt), s.DurationSeconds?.ToString() ?? "", FmtNum(s.CompletionPercent),
                            s.AnsweredQuestions.ToString(), s.TotalQuestions.ToString(), FmtNum(s.TotalScore), FmtNum(s.Percentage), s.IsPassed == null ? "" : s.IsPassed.Value ? "نعم" : "لا",
                            s.AttemptNumber.ToString()
                        };
                    }).ToList()
                });
                break;
            }
            case "answers":
            {
                var sessions = await QuerySessionsAsync(sessionsFilter);
                var ids = sessions.Select(s => s.Id).ToList();
                var answers = await _db.SessionAnswers.AsNoTracking().Where(a => ids.Contains(a.SessionId) && a.IsAnswered).ToListAsync();
                var fqIds = answers.Select(a => a.FormQuestionId).Distinct().ToList();
                var fqs = await _db.FormQuestions.AsNoTracking().Where(q => fqIds.Contains(q.Id))
                    .Select(q => new { q.Id, q.QuestionVersionId, Title = q.TitleOverride ?? q.QuestionVersion!.Title, Type = q.QuestionVersion.Type }).ToListAsync();
                var qvIds = fqs.Select(f => f.QuestionVersionId).Distinct().ToList();
                var opts = await _db.QuestionOptions.AsNoTracking().Where(o => qvIds.Contains(o.QuestionVersionId)).ToDictionaryAsync(o => o.Id, o => o.Text);
                var cats = await _db.QuestionCategories.AsNoTracking().Where(c => qvIds.Contains(c.QuestionVersionId))
                    .Join(_db.Categories.AsNoTracking(), c => c.CategoryId, c => c.Id, (qc, c) => new { qc.QuestionVersionId, c.Name }).ToListAsync();
                var choices = await _db.AnswerChoices.AsNoTracking().Where(c => answers.Select(a => a.Id).Contains(c.SessionAnswerId)).ToListAsync();
                var versions = await _db.AnswerVersions.AsNoTracking().Where(v => ids.Contains(v.SessionId)).ToListAsync();
                var sessionMap = sessions.ToDictionary(s => s.Id);
                var fqMap = fqs.ToDictionary(f => f.Id);
                tables.Add(new ExportTable
                {
                    Title = "الإجابات التفصيلية",
                    Headers = new[] { "النموذج", "المشارك", "القسم", "السؤال", "نوع السؤال", "الإجابة", "التصنيفات", "التعديلات", "أول إجابة", "آخر إجابة", "المدة (ث)" },
                    Rows = answers.Select(a =>
                    {
                        var s = sessionMap.GetValueOrDefault(a.SessionId);
                        var fq = fqMap.GetValueOrDefault(a.FormQuestionId);
                        var selectedTexts = choices.Where(c => c.SessionAnswerId == a.Id).Select(c => opts.GetValueOrDefault(c.QuestionOptionId, "")).ToArray();
                        var display = !string.IsNullOrWhiteSpace(a.AnswerText) ? a.AnswerText : a.NumericValue != null ? FmtNum(a.NumericValue) : string.Join("، ", selectedTexts);
                        var changes = versions.Count(v => v.SessionAnswerId == a.Id && v.EventType == AnswerEventType.Modified);
                        var catNames = cats.Where(c => fq != null && c.QuestionVersionId == fq.QuestionVersionId).Select(c => c.Name).Distinct();
                        return new[]
                        {
                            s != null && formTitles(s) is { } t ? t : "", s?.Participant?.FullName ?? "مشارك مجهول",
                            s?.DepartmentId != null ? (depNameCache.GetValueOrDefault(s.DepartmentId.Value) ?? "") : "",
                            fq?.Title ?? "", fq != null ? QuestionTypeLabel(fq.Type.ToString()) : "", display ?? "", string.Join("، ", catNames),
                            changes.ToString(), FmtDate(a.FirstAnsweredAt), FmtDate(a.LastAnsweredAt), a.AnswerDurationSeconds?.ToString() ?? ""
                        };
                    }).ToList()
                });
                break;
            }
            case "quiz":
            {
                var sessions = await QuerySessionsAsync(sessionsFilter);
                var ids = sessions.Select(s => s.Id).ToList();
                var results = await _db.QuizResults.AsNoTracking().Where(r => ids.Contains(r.SessionId)).ToDictionaryAsync(r => r.SessionId);
                var forms = await _db.Forms.AsNoTracking().ToDictionaryAsync(f => f.Id, f => f.Title);
                tables.Add(new ExportTable
                {
                    Title = "نتائج الاختبارات",
                    Headers = new[] { "النموذج", "المشارك", "القسم", "الدرجة", "الدرجة العظمى", "النسبة %", "ناجح", "المستوى", "صحيحة", "خاطئة", "بدون إجابة", "مراجعة يدوية", "تاريخ التقييم" },
                    Rows = sessions.Where(s => results.ContainsKey(s.Id)).Select(s =>
                    {
                        var r = results[s.Id];
                        return new[]
                        {
                            forms.GetValueOrDefault(s.FormId, ""), s.Participant?.FullName ?? "مشارك مجهول",
                            s.DepartmentId != null ? (depNameCache.GetValueOrDefault(s.DepartmentId.Value) ?? "") : "",
                            FmtNum(r.TotalScore), FmtNum(r.MaxScore), FmtNum(r.Percentage), r.IsPassed ? "نعم" : "لا", r.PerformanceLevelName ?? "",
                            r.CorrectCount.ToString(), r.IncorrectCount.ToString(), r.UnansweredCount.ToString(), r.RequiresManualReview ? "نعم" : "لا", FmtDate(r.EvaluatedAt)
                        };
                    }).ToList()
                });
                break;
            }
            case "departments":
            {
                var deps = await _analytics.GetDepartmentsAsync(filter);
                tables.Add(new ExportTable
                {
                    Title = "تقرير الأقسام",
                    Headers = new[] { "القسم", "المشاركون", "الجلسات", "المكتملة", "متوسط الاختبارات %", "متوسط الرضا", "نسبة السلبية %", "نسبة الإيجابية %", "أبرز المشكلات" },
                    Rows = deps.Select(d => new[]
                    {
                        d.DepartmentName, d.Participants.ToString(), d.Sessions.ToString(), d.Completed.ToString(), FmtNum(d.AvgQuizScore), FmtNum(d.AvgSurveyRating),
                        FmtNum(d.NegativeRate), FmtNum(d.PositiveRate),
                        string.Join(" | ", d.TopIssues.Select(i => $"{i.CategoryName} ({i.Responses} استجابة، سلبية {FmtNum(i.NegativeRate)}%)"))
                    }).ToList()
                });
                break;
            }
            case "categories":
            {
                var cats = await _analytics.GetCategoriesAsync(filter);
                tables.Add(new ExportTable
                {
                    Title = "تقرير التصنيفات",
                    Headers = new[] { "التصنيف", "الاستجابات", "متوسط التقييم", "نسبة السلبية %", "نسبة الإيجابية %", "الأكثر اختيارًا", "الأثر السلبي المرجح" },
                    Rows = cats.Select(c => new[]
                    {
                        c.Name, c.Responses.ToString(), FmtNum(c.AvgRating), FmtNum(c.NegativeRate), FmtNum(c.PositiveRate), c.MostCommonAnswer ?? "", FmtNum(c.WeightedNegative)
                    }).ToList()
                });
                break;
            }
            case "audit":
            {
                var logs = await _db.AuditLogs.AsNoTracking().Where(l => l.CompanyId == _db.TenantId).OrderByDescending(l => l.CreatedAt).Take(5000).ToListAsync();
                tables.Add(new ExportTable
                {
                    Title = "سجل التدقيق",
                    Headers = new[] { "الوقت", "المستخدم", "الإجراء", "نوع الكيان", "المعرّف", "الملخص", "التفاصيل", "عنوان IP" },
                    Rows = logs.Select(l => new[] { FmtDate(l.CreatedAt), l.UserName ?? "", l.Action, l.EntityType ?? "", l.EntityId ?? "", l.Summary ?? "", l.DetailsJson ?? "", l.IpAddress ?? "" }).ToList()
                });
                break;
            }
            default:
                throw AppException.BadRequest("نوع التقرير غير مدعوم");
        }
        return tables;
    }

    private Dictionary<Guid, string> depNameCache = new();
    private Dictionary<Guid, string> _formTitleCache = new();
    private string formTitles(FormSession s) => _formTitleCache.TryGetValue(s.FormId, out var t) ? t : "";

    private sealed class SessionFilter { public Guid? FormId; public FormType? FormType; public DateTime? From; public DateTime? To; public Guid? DepartmentId; }

    private static SessionFilter Parse(AnalyticsFilter f) => new()
    {
        FormId = Guid.TryParse(f.FormId, out var fid) ? fid : null,
        FormType = Enum.TryParse<FormType>(f.FormType, true, out var ft) ? ft : null,
        From = f.From, To = f.To,
        DepartmentId = Guid.TryParse(f.DepartmentId, out var did) ? did : null
    };

    private async Task<List<FormSession>> QuerySessionsAsync(SessionFilter f)
    {
        var forms = await _db.Forms.AsNoTracking().Select(x => new { x.Id, x.Title, x.Type }).ToListAsync();
        _formTitleCache = forms.ToDictionary(x => x.Id, x => x.Title);
        depNameCache = await _db.Departments.AsNoTracking().ToDictionaryAsync(d => d.Id, d => d.Name);
        var q = _db.FormSessions.AsNoTracking().Include(s => s.Participant).AsQueryable();
        if (f.FormId != null) q = q.Where(s => s.FormId == f.FormId);
        if (f.FormType != null)
        {
            var ids = forms.Where(x => x.Type == f.FormType).Select(x => x.Id).ToList();
            q = q.Where(s => ids.Contains(s.FormId));
        }
        if (f.From != null) q = q.Where(s => s.StartedAt >= f.From);
        if (f.To != null) q = q.Where(s => s.StartedAt < f.To);
        if (f.DepartmentId != null) q = q.Where(s => s.DepartmentId == f.DepartmentId);
        return await q.OrderByDescending(s => s.StartedAt).Take(5000).ToListAsync();
    }

    private static string QuestionTypeLabel(string type) => type switch
    {
        "SingleChoice" => "اختيار واحد", "MultipleChoice" => "اختيار متعدد", "TrueFalse" => "صح / خطأ", "ShortText" => "نص قصير",
        "LongText" => "نص طويل", "Numeric" => "رقمي", "RatingScale" => "تقييم", "LinearScale" => "مقياس خطي", "YesNo" => "نعم / لا",
        "Dropdown" => "قائمة منسدلة", "Date" => "تاريخ", "Time" => "وقت", "FileUpload" => "رفع ملف", "Ranking" => "ترتيب",
        "Matrix" => "مصفوفة", "MultiStatement" => "عبارات متعددة", _ => type
    };

    // ───────────── CSV ─────────────
    private static byte[] BuildCsv(List<ExportTable> tables)
    {
        var sb = new StringBuilder();
        foreach (var t in tables)
        {
            if (tables.Count > 1) sb.AppendLine(Escape(t.Title));
            sb.AppendLine(string.Join(",", t.Headers.Select(Escape)));
            foreach (var row in t.Rows) sb.AppendLine(string.Join(",", row.Select(Escape)));
            sb.AppendLine();
        }
        var preamble = Encoding.UTF8.GetPreamble();
        var body = Encoding.UTF8.GetBytes(sb.ToString());
        return preamble.Concat(body).ToArray();
    }

    private static string Escape(string? v)
    {
        v ??= "";
        if (v.Length > 32000) v = v[..32000];
        // Basic formula-injection guard for spreadsheet apps.
        if (v.Length > 0 && "=+-@".Contains(v[0])) v = "'" + v;
        return "\"" + v.Replace("\"", "\"\"") + "\"";
    }

    // ───────────── XLSX ─────────────
    private static byte[] BuildXlsx(List<ExportTable> tables)
    {
        using var wb = new XLWorkbook();
        var sheetIndex = 1;
        foreach (var t in tables)
        {
            var ws = wb.Worksheets.Add(SafeSheetName(t.Title, sheetIndex++));
            ws.RightToLeft = true;
            for (var c = 0; c < t.Headers.Length; c++)
            {
                var cell = ws.Cell(1, c + 1);
                cell.Value = t.Headers[c];
                cell.Style.Font.Bold = true;
                cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#e7f0fe");
                cell.Style.Font.FontColor = XLColor.FromHtml("#2563eb");
            }
            for (var r = 0; r < t.Rows.Count; r++)
                for (var c = 0; c < t.Rows[r].Length; c++)
                {
                    var value = t.Rows[r][c];
                    // Guard against formula injection in spreadsheets.
                    if (value.Length > 0 && "=+-@".Contains(value[0])) ws.Cell(r + 2, c + 1).SetValue("'" + value);
                    else if (value.Length > 32000) ws.Cell(r + 2, c + 1).SetValue(value[..32000]);
                    else ws.Cell(r + 2, c + 1).SetValue(value);
                }
            ws.SheetView.FreezeRows(1);
            ws.Columns().AdjustToContents(1, Math.Min(ws.LastRowUsed()?.RowNumber() ?? 1, 200));
        }
        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return ms.ToArray();
    }

    private static string SafeSheetName(string name, int index)
    {
        var clean = new string(name.Where(ch => !"\\/*?:[]".Contains(ch)).ToArray()).Trim();
        if (clean.Length == 0) clean = "ورقة" + index;
        return clean.Length > 28 ? clean[..28] : clean;
    }

    // ───────────── PDF ─────────────
    private byte[] BuildPdf(string type, List<ExportTable> tables)
    {
        var title = type switch
        {
            "responses" or "sessions" => "تقرير الاستجابات", "answers" => "تقرير الإجابات التفصيلية", "quiz" => "تقرير نتائج الاختبارات",
            "departments" => "تقرير الأقسام", "categories" => "تقرير التصنيفات", "audit" => "سجل التدقيق", "session" => "تقرير استجابة فردية", _ => "تقرير"
        };
        var doc = Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Size(PageSizes.A4.Landscape());
                page.Margin(18);
                page.PageColor(Colors.White);
                page.DefaultTextStyle(t => t.FontFamily(_pdfFont).FontSize(8).FontColor("#0f172a"));
                page.ContentFromRightToLeft();
                page.Header().Row(row =>
                {
                    row.RelativeItem().Text($"{title} — UniAsk").FontSize(13).Bold().FontColor("#2563eb");
                    row.ConstantItem(180).AlignLeft().Text($"UTC {DateTime.UtcNow:yyyy-MM-dd HH:mm}").FontSize(8).FontColor("#64748b");
                });
                page.Content().PaddingTop(8).Column(col =>
                {
                    foreach (var t in tables)
                    {
                        col.Item().PaddingTop(6).Text(t.Title).FontSize(10).Bold().FontColor("#0f172a");
                        col.Item().PaddingTop(4).Table(table =>
                        {
                            var colCount = Math.Max(1, t.Headers.Length);
                            table.ColumnsDefinition(columns =>
                            {
                                for (var i = 0; i < colCount; i++) columns.RelativeColumn();
                            });
                            table.Header(h =>
                            {
                                foreach (var header in t.Headers)
                                    h.Cell().Element(HeaderCell).Text(header).FontSize(7.5f).Bold().FontColor("#2563eb");
                            });
                            foreach (var row in t.Rows)
                            {
                                for (var i = 0; i < colCount; i++)
                                {
                                    var val = i < row.Length ? row[i] : "";
                                    if (val.Length > 120) val = val[..120] + "…";
                                    table.Cell().Element(BodyCell).Text(val).FontSize(7.5f);
                                }
                            }
                        });
                    }
                    if (tables.All(t => t.Rows.Count == 0)) col.Item().PaddingTop(10).Text("لا توجد بيانات ضمن المرشحات المحددة").FontColor("#64748b");
                });
                page.Footer().AlignCenter().Text(t =>
                {
                    t.Span("صفحة "); t.CurrentPageNumber(); t.Span(" من "); t.TotalPages();
                });
            });
        });
        return doc.GeneratePdf();

        static IContainer HeaderCell(IContainer c) => c.Background("#eff6ff").BorderBottom(1).BorderColor("#bfdbfe").PaddingVertical(3).PaddingHorizontal(3);
        static IContainer BodyCell(IContainer c) => c.BorderBottom(0.5f).BorderColor("#e2e8f0").PaddingVertical(2).PaddingHorizontal(3);
    }
}
