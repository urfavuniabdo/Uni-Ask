using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using UniAsk.Application.Abstractions;
using UniAsk.Application.Dtos;
using UniAsk.Domain;
using UniAsk.Infrastructure.Persistence;
using UniAsk.Infrastructure.Services;

namespace UniAsk.API.Controllers;

[Route("api/sessions")]
public class SessionsController : ApiBase
{
    private readonly SessionAdminService _sessions;

    public SessionsController(SessionAdminService sessions) => _sessions = sessions;

    [HttpGet]
    public async Task<PagedResult<SessionListItemDto>> List([FromQuery] Guid? formId, [FromQuery] string? status, [FromQuery] Guid? departmentId,
        [FromQuery] string? anonymous, [FromQuery] string? from, [FromQuery] string? to, [FromQuery] string? search,
        [FromQuery] int? page = 1, [FromQuery] int? pageSize = 20)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.ResponsesView)) throw AppException.Forbidden();
        if (Tenant.RestrictedFormId != null) formId = Tenant.RestrictedFormId.Value;
        return await _sessions.ListAsync(formId, status, departmentId, anonymous, from, to, search, page, pageSize);
    }

    [HttpGet("{id:guid}")]
    public async Task<SessionDetailDto> Get(Guid id)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.ResponsesView)) throw AppException.Forbidden();
        var detail = await _sessions.GetDetailAsync(id);
        if (Tenant.RestrictedFormId != null && detail.FormId != Tenant.RestrictedFormId.Value) throw AppException.Forbidden();
        return detail;
    }
}

[Route("api/live")]
public class LiveController : ApiBase
{
    private readonly SessionAdminService _sessions;

    public LiveController(SessionAdminService sessions) => _sessions = sessions;

    [HttpGet("stats")]
    public async Task<LiveStatsDto> Stats()
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.SessionsLive)) throw AppException.Forbidden();
        return await _sessions.LiveStatsAsync();
    }
}

[Route("api/analytics")]
public class AnalyticsController : ApiBase
{
    private readonly AnalyticsService _analytics;
    private readonly CompanyService _companies;
    private readonly FormShareService _share;
    private readonly ExportService _export;
    private readonly UniAskDbContext _db;

    public AnalyticsController(AnalyticsService analytics, CompanyService companies, FormShareService share, ExportService export, UniAskDbContext db)
    {
        _analytics = analytics;
        _companies = companies;
        _share = share;
        _export = export;
        _db = db;
    }

    /// <summary>Excel sheet of one form's responses (columns = questions, rows = participants). Restricted viewers only get their own form.</summary>
    [HttpGet("form-export")]
    public async Task<IActionResult> FormExport([FromQuery] Guid? formId)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.AnalyticsView)) throw AppException.Forbidden();
        var fid = Tenant.RestrictedFormId ?? formId;
        if (fid == null || fid == Guid.Empty) throw AppException.BadRequest("اختر نموذجًا أولًا لتصدير شيت Excel");
        var file = await _export.ExportFormGridAsync(fid.Value);
        return File(file.Content, file.ContentType, file.FileName);
    }

    /// <summary>Form-scoped viewers can only ever query stats of their own form.</summary>
    private AnalyticsFilter Scoped(string? formId, string? formType, string? from, string? to,
        string? departmentId, string? categoryId, string? anonymous, string? status)
        => ToFilter(Tenant.RestrictedFormId != null ? Tenant.RestrictedFormId.Value.ToString() : formId, formType, from, to, departmentId, categoryId, anonymous, status);

    private static AnalyticsFilter ToFilter(string? formId, string? formType, string? from, string? to, string? departmentId, string? categoryId, string? anonymous, string? status)
    {
        DateTime? fromDate = DateTime.TryParse(from, out var f) ? DateTime.SpecifyKind(f.Date, DateTimeKind.Utc) : null;
        DateTime? toDate = DateTime.TryParse(to, out var t) ? DateTime.SpecifyKind(t.Date, DateTimeKind.Utc).AddDays(1) : null;
        return new(formId, formType, fromDate, toDate, departmentId, categoryId, anonymous, status);
    }

    [HttpGet("overview")]
    public async Task<OverviewDto> Overview([FromQuery] string? formId, [FromQuery] string? formType, [FromQuery] string? from, [FromQuery] string? to,
        [FromQuery] string? departmentId, [FromQuery] string? categoryId, [FromQuery] string? anonymous, [FromQuery] string? status)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.AnalyticsView)) throw AppException.Forbidden();
        return await _analytics.GetOverviewAsync(Scoped(formId, formType, from, to, departmentId, categoryId, anonymous, status));
    }

    [HttpGet("departments")]
    public async Task<DepartmentAnalyticsDto[]> Departments([FromQuery] string? formId, [FromQuery] string? formType, [FromQuery] string? from, [FromQuery] string? to,
        [FromQuery] string? departmentId, [FromQuery] string? categoryId, [FromQuery] string? anonymous, [FromQuery] string? status)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.AnalyticsView)) throw AppException.Forbidden();
        return await _analytics.GetDepartmentsAsync(Scoped(formId, formType, from, to, departmentId, categoryId, anonymous, status));
    }

    [HttpGet("categories")]
    public async Task<CategoryAnalyticsDto[]> Categories([FromQuery] string? formId, [FromQuery] string? formType, [FromQuery] string? from, [FromQuery] string? to,
        [FromQuery] string? departmentId, [FromQuery] string? categoryId, [FromQuery] string? anonymous, [FromQuery] string? status)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.AnalyticsView)) throw AppException.Forbidden();
        return await _analytics.GetCategoriesAsync(Scoped(formId, formType, from, to, departmentId, categoryId, anonymous, status));
    }

    [HttpGet("questions/{id:guid}")]
    public async Task<QuestionAnalyticsDto> Question(Guid id, [FromQuery] string? formId, [FromQuery] string? from, [FromQuery] string? to,
        [FromQuery] string? departmentId, [FromQuery] string? anonymous, [FromQuery] string? status)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.AnalyticsView)) throw AppException.Forbidden();
        if (Tenant.RestrictedFormId != null)
        {
            var ownerFormId = await _db.FormQuestions.AsNoTracking().Where(q => q.Id == id)
                .Join(_db.FormVersions.AsNoTracking(), q => q.FormVersionId, v => v.Id, (q, v) => (Guid?)v.FormId).FirstOrDefaultAsync();
            if (ownerFormId != Tenant.RestrictedFormId) throw AppException.Forbidden();
        }
        return await _analytics.GetQuestionAnalyticsAsync(id, Scoped(formId, null, from, to, departmentId, null, anonymous, status));
    }

    [HttpGet("form-questions")]
    public async Task<FormQuestionBriefDto[]> FormQuestions([FromQuery] Guid? formId)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.AnalyticsView)) throw AppException.Forbidden();
        return await _share.GetFormQuestionsAsync(formId);
    }

    [HttpGet("emerging")]
    public async Task<EmergingIssueDto[]> Emerging()
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.AnalyticsView)) throw AppException.Forbidden();
        if (Tenant.RestrictedFormId != null) return Array.Empty<EmergingIssueDto>();
        return await _analytics.GetEmergingIssuesAsync();
    }

    [HttpGet("compare")]
    public async Task<CompanyComparisonDto[]> Compare()
    {
        if (!Tenant.IsSuperAdmin || Tenant.UserId == null) throw AppException.Forbidden("مقارنة الشركات متاحة لمدير المنصة فقط");
        return await _companies.CompareCompaniesAsync();
    }
}

[Route("api/reports")]
public class ReportsController : ApiBase
{
    private readonly ExportService _export;

    public ReportsController(ExportService export) => _export = export;

    [HttpGet("export")]
    public async Task<IActionResult> Export([FromQuery] string type, [FromQuery] string format = "csv", [FromQuery] string? formId = null,
        [FromQuery] string? from = null, [FromQuery] string? to = null, [FromQuery] Guid? sessionId = null)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.ReportsExport)) throw AppException.Forbidden();
        if (type == "audit" && !await PermissionSvc.HasAsync(Permissions.AuditView)) throw AppException.Forbidden("تصدير سجل التدقيق يتطلب صلاحية عرض سجل التدقيق");
        var file = await _export.ExportAsync(type, format, formId, from, to, sessionId);
        return File(file.Content, file.ContentType, file.FileName);
    }
}

[Route("api/audit")]
public class AuditController : ApiBase
{
    private readonly UniAskDbContext _db;

    public AuditController(UniAskDbContext db) => _db = db;

    [HttpGet]
    public async Task<object> List([FromQuery] string? search, [FromQuery] string? action, [FromQuery] string? from, [FromQuery] string? to,
        [FromQuery] int? page = 1, [FromQuery] int? pageSize = 25)
    {
        var companyId = await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.AuditView)) throw AppException.Forbidden();
        var (p, size) = Paging.Normalize(page, pageSize, 25);
        var q = _db.AuditLogs.AsNoTracking().Where(l => l.CompanyId == companyId);
        if (!string.IsNullOrWhiteSpace(action)) q = q.Where(l => l.Action.StartsWith(action!));
        if (!string.IsNullOrWhiteSpace(search))
        {
            var s = search.Trim();
            q = q.Where(l => (l.UserName != null && l.UserName.Contains(s)) || (l.Summary != null && l.Summary.Contains(s)) || (l.Action != null && l.Action.Contains(s)));
        }
        if (DateTime.TryParse(from, out var f)) { var fd = DateTime.SpecifyKind(f.Date, DateTimeKind.Utc); q = q.Where(l => l.CreatedAt >= fd); }
        if (DateTime.TryParse(to, out var t)) { var td = DateTime.SpecifyKind(t.Date, DateTimeKind.Utc).AddDays(1); q = q.Where(l => l.CreatedAt < td); }
        var total = await q.CountAsync();
        var items = await q.OrderByDescending(l => l.CreatedAt).Skip((p - 1) * size).Take(size)
            .Select(l => new { l.Id, l.UserName, l.Action, l.EntityType, l.EntityId, l.Summary, l.DetailsJson, l.IpAddress, l.CreatedAt }).ToListAsync();
        return new { items, total, page = p, pageSize = size };
    }
}
