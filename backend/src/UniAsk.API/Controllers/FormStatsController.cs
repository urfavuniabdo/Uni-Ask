using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using UniAsk.Application.Abstractions;
using UniAsk.Application.Dtos;
using UniAsk.Domain;
using UniAsk.Infrastructure.Persistence;
using UniAsk.Infrastructure.Services;

namespace UniAsk.API.Controllers;

/// <summary>
/// Statistics of a single form. Requires login: either the dedicated per-form viewer account (restricted to its form)
/// or an admin/analyst of the form's company with analytics.view permission.
/// </summary>
[Route("api/form-stats")]
public class FormStatsController : ApiBase
{
    private readonly FormShareService _share;
    private readonly ExportService _export;
    private readonly UniAskDbContext _db;

    public FormStatsController(FormShareService share, ExportService export, UniAskDbContext db)
    {
        _share = share;
        _export = export;
        _db = db;
    }

    private async Task<Guid> ResolveAuthorizedFormAsync(string token)
    {
        if (string.IsNullOrWhiteSpace(token)) throw AppException.NotFound("رابط الإحصائيات غير صالح");
        var form = await _db.Forms.IgnoreQueryFilters().AsNoTracking()
            .Where(f => f.StatsToken == token && !f.IsDeleted)
            .Select(f => new { f.Id, f.CompanyId })
            .FirstOrDefaultAsync()
            ?? throw AppException.NotFound("رابط الإحصائيات غير صالح");

        if (Tenant.RestrictedFormId != null)
        {
            if (Tenant.RestrictedFormId.Value != form.Id)
                throw AppException.Forbidden("ليست لديك صلاحية لعرض إحصائيات هذا النموذج");
        }
        else if (!Tenant.IsSuperAdmin)
        {
            if (Tenant.CompanyId == null || Tenant.CompanyId != form.CompanyId)
                throw AppException.Forbidden("ليست لديك صلاحية لعرض إحصائيات هذا النموذج");
            if (!await PermissionSvc.HasAsync(Permissions.AnalyticsView))
                throw AppException.Forbidden("ليست لديك صلاحية لعرض إحصائيات هذا النموذج");
        }

        return form.Id;
    }

    [HttpGet("{token}")]
    public async Task<PublicFormStatsDto> Get(string token)
    {
        var formId = await ResolveAuthorizedFormAsync(token);
        _ = formId;
        return await _share.GetPublicStatsAsync(token);
    }

    /// <summary>Excel sheet of the form responses: form title as heading, one column per question, one row per participant.</summary>
    [HttpGet("{token}/export")]
    public async Task<IActionResult> Export(string token)
    {
        var formId = await ResolveAuthorizedFormAsync(token);
        var file = await _export.ExportFormGridAsync(formId);
        return File(file.Content, file.ContentType, file.FileName);
    }
}
