using System.Security.Cryptography;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using UniAsk.Application.Abstractions;
using UniAsk.Application.Dtos;
using UniAsk.Domain;
using UniAsk.Domain.Entities;
using UniAsk.Infrastructure.Persistence;

namespace UniAsk.Infrastructure.Services;

/// <summary>
/// Per-form sharing: public stats link and a dedicated viewer account that can only see one form.
/// </summary>
public class FormShareService
{
    private readonly UniAskDbContext _db;
    private readonly UserManager<AppUser> _users;
    private readonly ITenantContext _tenant;
    private readonly AnalyticsService _analytics;
    private readonly IAuditService _audit;

    public FormShareService(UniAskDbContext db, UserManager<AppUser> users, ITenantContext tenant, AnalyticsService analytics, IAuditService audit)
    {
        _db = db;
        _users = users;
        _tenant = tenant;
        _analytics = analytics;
        _audit = audit;
    }

    private static string GeneratePassword(int length = 10)
    {
        const string letters = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";
        const string digits = "23456789";
        var chars = new char[length];
        // First char is always a digit so the Identity policy (digit required) is satisfied.
        chars[0] = digits[RandomNumberGenerator.GetInt32(digits.Length)];
        const string all = letters + digits;
        for (var i = 1; i < length; i++) chars[i] = all[RandomNumberGenerator.GetInt32(all.Length)];
        return new string(chars);
    }

    private static string GenerateUsername() =>
        "form-" + Convert.ToHexString(RandomNumberGenerator.GetBytes(4)).ToLowerInvariant();

    /// <summary>Ensures the stats token and the dedicated viewer account exist for the form.</summary>
    public async Task EnsureAsync(Form form)
    {
        if (string.IsNullOrWhiteSpace(form.StatsToken))
            form.StatsToken = TokenGenerator.NewToken(18);

        if (form.ViewerUserId != null && !string.IsNullOrWhiteSpace(form.ViewerUsername) && !string.IsNullOrWhiteSpace(form.ViewerPassword))
        {
            var existing = await _users.FindByIdAsync(form.ViewerUserId.Value.ToString());
            if (existing != null && existing.IsActive && existing.RestrictedFormId == form.Id) return;
        }

        await CreateViewerAsync(form);
    }

    private async Task CreateViewerAsync(Form form)
    {
        // Hidden system role template (created by DbInitializer).
        var role = await _db.CompanyRoles.IgnoreQueryFilters().FirstOrDefaultAsync(r => r.CompanyId == null && r.Key == SystemRoles.FormViewer);
        if (role == null)
        {
            role = new CompanyRole { CompanyId = null, Key = SystemRoles.FormViewer, Name = "مشرف إحصائيات", IsSystem = true, Description = "دور نظامي" };
            _db.CompanyRoles.Add(role);
            foreach (var p in SystemRoles.DefaultPermissions[SystemRoles.FormViewer])
                _db.RolePermissions.Add(new RolePermission { RoleId = role.Id, Permission = p });
            await _db.SaveChangesAsync();
        }

        // Remove the previous viewer account link if it was replaced.
        if (form.ViewerUserId != null)
        {
            var old = await _users.FindByIdAsync(form.ViewerUserId.Value.ToString());
            if (old != null)
            {
                old.IsActive = false;
                old.RestrictedFormId = null;
                await _users.UpdateAsync(old);
            }
        }

        string username;
        do { username = GenerateUsername(); }
        while (await _db.Users.IgnoreQueryFilters().AnyAsync(u => u.UserName == username || u.Email == username + "@viewer.uniask.local"));

        var password = GeneratePassword();
        var fullName = "مشرف إحصائيات — " + form.Title;
        if (fullName.Length > 190) fullName = fullName[..190];
        var user = new AppUser
        {
            Email = username + "@viewer.uniask.local",
            UserName = username,
            FullName = fullName,
            EmailConfirmed = true,
            IsActive = true,
            RestrictedFormId = form.Id
        };
        var created = await _users.CreateAsync(user, password);
        if (!created.Succeeded)
            throw AppException.BadRequest("تعذر إنشاء حساب مشرف الإحصائيات: " + string.Join("; ", created.Errors.Select(e => e.Description)));

        _db.UserCompanyAssignments.Add(new UserCompanyAssignment
        {
            UserId = user.Id,
            CompanyId = form.CompanyId,
            RoleId = role.Id,
            IsActive = true,
            AssignedAt = DateTime.UtcNow
        });

        form.ViewerUserId = user.Id;
        form.ViewerUsername = username;
        form.ViewerPassword = password;
        form.ViewerCreatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync();
    }

    public async Task<FormShareDto> GetShareAsync(Guid formId)
    {
        var form = await _db.Forms.IgnoreQueryFilters().FirstOrDefaultAsync(f => f.Id == formId && !f.IsDeleted)
                   ?? throw AppException.NotFound("النموذج غير موجود");
        await EnsureAsync(form);
        await _db.SaveChangesAsync();
        return MapShare(form);
    }

    public async Task<FormShareDto> ResetViewerPasswordAsync(Guid formId)
    {
        var form = await _db.Forms.IgnoreQueryFilters().FirstOrDefaultAsync(f => f.Id == formId && !f.IsDeleted)
                   ?? throw AppException.NotFound("النموذج غير موجود");
        await EnsureAsync(form);
        var user = form.ViewerUserId != null ? await _users.FindByIdAsync(form.ViewerUserId.Value.ToString()) : null;
        if (user != null)
        {
            var newPassword = GeneratePassword();
            if (await _users.HasPasswordAsync(user)) await _users.RemovePasswordAsync(user);
            var added = await _users.AddPasswordAsync(user, newPassword);
            if (!added.Succeeded)
                throw AppException.BadRequest("تعذر تغيير كلمة المرور: " + string.Join("; ", added.Errors.Select(e => e.Description)));
            form.ViewerPassword = newPassword;
        }
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Form.ViewerPasswordReset", "Form", form.Id.ToString(), $"إعادة تعيين كلمة مرور مشرف إحصائيات النموذج {form.Title}");
        return MapShare(form);
    }

    private static FormShareDto MapShare(Form form) => new(form.Id, form.Title, form.Type.ToString(), form.PublicToken, form.StatsToken,
        form.ViewerUsername, form.ViewerPassword, form.ViewerCreatedAt);

    // ───────────────────────── Public stats (no login, token scoped) ─────────────────────────
    public async Task<PublicFormStatsDto> GetPublicStatsAsync(string statsToken)
    {
        if (string.IsNullOrWhiteSpace(statsToken)) throw AppException.NotFound("رابط الإحصائيات غير صالح");
        var form = await _db.Forms.IgnoreQueryFilters().AsNoTracking().FirstOrDefaultAsync(f => f.StatsToken == statsToken && !f.IsDeleted)
                   ?? throw AppException.NotFound("رابط الإحصائيات غير صالح");

        var prevCompany = _tenant.CompanyId;
        _tenant.CompanyId = form.CompanyId;
        try
        {
            var filter = new AnalyticsFilter(form.Id.ToString(), null, null, null, null, null, null, null);
            var overview = await _analytics.GetOverviewAsync(filter);
            var questions = new List<PublicQuestionStatsDto>();
            foreach (var q in await LoadFormQuestionsAsync(form))
            {
                var a = await _analytics.GetQuestionAnalyticsAsync(q.Id, filter);
                questions.Add(new PublicQuestionStatsDto(q.Id, a.Title, a.Type, a.Views, a.TotalAnswers, a.AvgResponseSeconds,
                    a.Distribution, a.MostSelected, a.LeastSelected, a.Rows));
            }
            var pubOverview = new PublicOverviewDto(overview.TotalSessions, overview.CompletedSessions, overview.ActiveSessions,
                overview.CompletionRate, overview.AbandonmentRate, overview.AvgCompletionSeconds, overview.AvgQuizScore, overview.ParticipationByDay);
            return new PublicFormStatsDto(form.Title, form.Description, form.Type.ToString(), form.Status.ToString(), form.PublishedAt,
                pubOverview, questions.ToArray());
        }
        finally
        {
            _tenant.CompanyId = prevCompany;
        }
    }

    // ───────────────────────── Question list for viewer accounts ─────────────────────────
    public async Task<FormQuestionBriefDto[]> GetFormQuestionsAsync(Guid? formId)
    {
        Guid fid;
        if (_tenant.RestrictedFormId != null) fid = _tenant.RestrictedFormId.Value;
        else if (formId != null && formId != Guid.Empty) fid = formId.Value;
        else throw AppException.BadRequest("معرّف النموذج مطلوب");

        var form = await _db.Forms.AsNoTracking().FirstOrDefaultAsync(f => f.Id == fid)
                   ?? throw AppException.NotFound("النموذج غير موجود");
        return (await LoadFormQuestionsAsync(form)).ToArray();
    }

    private async Task<List<FormQuestionBriefDto>> LoadFormQuestionsAsync(Form form)
    {
        var versionId = form.CurrentVersionId;
        if (versionId == null)
            versionId = await _db.FormVersions.AsNoTracking().Where(v => v.FormId == form.Id)
                .OrderByDescending(v => v.VersionNumber).Select(v => (Guid?)v.Id).FirstOrDefaultAsync();
        if (versionId == null) return new();
        return await _db.FormQuestions.AsNoTracking().Where(q => q.FormVersionId == versionId.Value).OrderBy(q => q.Order)
            .Select(q => new FormQuestionBriefDto(q.Id, q.TitleOverride ?? q.QuestionVersion!.Title, q.QuestionVersion!.Type.ToString(), q.Order))
            .ToListAsync();
    }
}
