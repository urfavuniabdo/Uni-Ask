using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using UniAsk.Application.Abstractions;
using UniAsk.Application.Dtos;
using UniAsk.Domain;
using UniAsk.Domain.Entities;
using UniAsk.Infrastructure.Persistence;

namespace UniAsk.Infrastructure.Services;

public class CompanyService
{
    private readonly UniAskDbContext _db;
    private readonly UserManager<AppUser> _users;
    private readonly RoleManager<AppRole> _roles;
    private readonly IAuditService _audit;
    private readonly ITenantContext _tenant;

    public CompanyService(UniAskDbContext db, UserManager<AppUser> users, RoleManager<AppRole> roles, IAuditService audit, ITenantContext tenant)
    {
        _db = db;
        _users = users;
        _roles = roles;
        _audit = audit;
        _tenant = tenant;
    }

    // ───────────── Companies ─────────────
    public async Task<CompanyDto[]> ListAsync(Guid? onlyCompanyId = null)
    {
        var companies = await _db.Companies.IgnoreQueryFilters().AsNoTracking().Where(c => !c.IsDeleted)
            .Where(c => onlyCompanyId == null || c.Id == onlyCompanyId).OrderBy(c => c.Name).ToListAsync();
        var result = new List<CompanyDto>();
        foreach (var c in companies) result.Add(await MapAsync(c));
        return result.ToArray();
    }

    public async Task<CompanyDto> GetAsync(Guid id)
    {
        var c = await _db.Companies.IgnoreQueryFilters().AsNoTracking().FirstOrDefaultAsync(x => x.Id == id && !x.IsDeleted)
                ?? throw AppException.NotFound("الشركة غير موجودة");
        return await MapAsync(c);
    }

    private async Task<CompanyDto> MapAsync(Company c)
    {
        var forms = await _db.Forms.IgnoreQueryFilters().CountAsync(f => f.CompanyId == c.Id && !f.IsDeleted);
        var users = await _db.UserCompanyAssignments.CountAsync(a => a.CompanyId == c.Id && a.IsActive);
        var sessions = await _db.FormSessions.IgnoreQueryFilters().CountAsync(s => s.CompanyId == c.Id);
        var settings = await _db.CompanySettings.Where(s => s.CompanyId == c.Id).ToDictionaryAsync(s => s.Key, s => s.Value);
        return new CompanyDto(c.Id, c.Name, c.Code, c.Description, c.LogoUrl, c.PrimaryColor, c.SecondaryColor, c.ContactName,
            c.ContactEmail, c.ContactPhone, c.Status.ToString(), c.CreatedAt, forms, users, sessions, settings);
    }

    public async Task<CompanyDto> CreateAsync(CompanyUpsertRequest req)
    {
        var name = (req.Name ?? "").Trim();
        var code = (req.Code ?? "").Trim().ToUpperInvariant();
        if (name.Length < 2) throw AppException.BadRequest("اسم الشركة مطلوب");
        if (code.Length < 2) throw AppException.BadRequest("كود الشركة مطلوب");
        if (await _db.Companies.IgnoreQueryFilters().AnyAsync(c => c.Code == code && !c.IsDeleted))
            throw AppException.Conflict("كود الشركة مستخدم بالفعل");

        var company = new Company
        {
            Name = name, Code = code, Description = req.Description, LogoUrl = req.LogoUrl,
            PrimaryColor = string.IsNullOrWhiteSpace(req.PrimaryColor) ? "#2563eb" : req.PrimaryColor,
            SecondaryColor = string.IsNullOrWhiteSpace(req.SecondaryColor) ? "#f97316" : req.SecondaryColor,
            ContactName = req.ContactName, ContactEmail = req.ContactEmail, ContactPhone = req.ContactPhone
        };
        _db.Companies.Add(company);
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Company.Created", "Company", company.Id.ToString(), $"تم إنشاء الشركة {company.Name}", req, null);
        return await MapAsync(company);
    }

    public async Task<CompanyDto> UpdateAsync(Guid id, CompanyUpsertRequest req)
    {
        var company = await _db.Companies.IgnoreQueryFilters().FirstOrDefaultAsync(c => c.Id == id && !c.IsDeleted)
                      ?? throw AppException.NotFound("الشركة غير موجودة");
        var code = (req.Code ?? "").Trim().ToUpperInvariant();
        if (await _db.Companies.IgnoreQueryFilters().AnyAsync(c => c.Code == code && c.Id != id && !c.IsDeleted))
            throw AppException.Conflict("كود الشركة مستخدم بالفعل");
        company.Name = (req.Name ?? "").Trim();
        company.Code = code;
        company.Description = req.Description;
        company.LogoUrl = req.LogoUrl;
        if (!string.IsNullOrWhiteSpace(req.PrimaryColor)) company.PrimaryColor = req.PrimaryColor;
        if (!string.IsNullOrWhiteSpace(req.SecondaryColor)) company.SecondaryColor = req.SecondaryColor;
        company.ContactName = req.ContactName;
        company.ContactEmail = req.ContactEmail;
        company.ContactPhone = req.ContactPhone;
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Company.Updated", "Company", company.Id.ToString(), $"تم تعديل بيانات الشركة {company.Name}", req, id);
        return await MapAsync(company);
    }

    public async Task<CompanyDto> SetStatusAsync(Guid id, CompanyStatus status)
    {
        var company = await _db.Companies.IgnoreQueryFilters().FirstOrDefaultAsync(c => c.Id == id && !c.IsDeleted)
                      ?? throw AppException.NotFound("الشركة غير موجودة");
        company.Status = status;
        company.ArchivedAt = status == CompanyStatus.Archived ? DateTime.UtcNow : null;
        await _db.SaveChangesAsync();
        await _audit.LogAsync($"Company.{status}", "Company", company.Id.ToString(), $"تغيير حالة الشركة {company.Name} إلى {status}", null, id);
        return await MapAsync(company);
    }

    public async Task<Dictionary<string, string?>> GetSettingsAsync(Guid companyId)
    {
        return await _db.CompanySettings.Where(s => s.CompanyId == companyId).ToDictionaryAsync(s => s.Key, s => s.Value);
    }

    public async Task<Dictionary<string, string?>> UpdateSettingsAsync(Guid companyId, Dictionary<string, string?> values)
    {
        var company = await _db.Companies.IgnoreQueryFilters().AnyAsync(c => c.Id == companyId && !c.IsDeleted);
        if (!company) throw AppException.NotFound("الشركة غير موجودة");
        var existing = await _db.CompanySettings.Where(s => s.CompanyId == companyId).ToListAsync();
        foreach (var kv in values)
        {
            var key = kv.Key.Trim();
            if (key.Length == 0 || key.Length > 100) continue;
            var row = existing.FirstOrDefault(s => s.Key == key);
            if (row == null) _db.CompanySettings.Add(new CompanySetting { CompanyId = companyId, Key = key, Value = kv.Value });
            else row.Value = kv.Value;
        }
        await _db.SaveChangesAsync();
        await _audit.LogAsync("CompanySettings.Updated", "Company", companyId.ToString(), "تم تحديث إعدادات الشركة", values, companyId);
        return await GetSettingsAsync(companyId);
    }

    public async Task<PlatformStatsDto> PlatformStatsAsync()
    {
        var companies = await _db.Companies.IgnoreQueryFilters().Where(c => !c.IsDeleted).ToListAsync();
        var superAdminRoleId = await _db.Roles.Where(r => r.Name == SystemRoles.SuperAdmin).Select(r => r.Id).FirstOrDefaultAsync();
        var superAdminIds = await _db.UserRoles.Where(ur => ur.RoleId == superAdminRoleId).Select(ur => ur.UserId).ToListAsync();
        var forms = await _db.Forms.IgnoreQueryFilters().Where(f => !f.IsDeleted).Select(f => f.Type).ToListAsync();
        return new PlatformStatsDto(
            companies.Count,
            companies.Count(c => c.Status == CompanyStatus.Active),
            companies.Count(c => c.Status == CompanyStatus.Suspended),
            superAdminIds.Count,
            await _db.Users.CountAsync(u => u.IsActive),
            forms.Count,
            forms.Count(t => t == FormType.Quiz),
            forms.Count(t => t == FormType.Survey),
            await _db.Participants.IgnoreQueryFilters().CountAsync(p => !p.IsDeleted),
            await _db.FormSessions.IgnoreQueryFilters().CountAsync(),
            await _db.FormSessions.IgnoreQueryFilters().CountAsync(s => s.Status == SessionStatus.Submitted));
    }

    /// <summary>Cross-company comparison. Only for global (super admin) callers; enforced by controller.</summary>
    public async Task<CompanyComparisonDto[]> CompareCompaniesAsync()
    {
        var companies = await _db.Companies.IgnoreQueryFilters().Where(c => !c.IsDeleted).OrderBy(c => c.Name).ToListAsync();
        var list = new List<CompanyComparisonDto>();
        foreach (var c in companies)
        {
            var forms = await _db.Forms.IgnoreQueryFilters().CountAsync(f => f.CompanyId == c.Id && !f.IsDeleted);
            var sessions = await _db.FormSessions.IgnoreQueryFilters().Where(s => s.CompanyId == c.Id).Select(s => new { s.Status }).ToListAsync();
            var completed = sessions.Count(s => s.Status == SessionStatus.Submitted);
            var quizAvg = await _db.QuizResults.IgnoreQueryFilters().Where(q => q.CompanyId == c.Id && q.Percentage != null)
                .Select(q => (double?)q.Percentage).AverageAsync();
            var surveyAvg = await _db.SurveyResults.IgnoreQueryFilters().Where(q => q.CompanyId == c.Id)
                .Select(q => (double?)q.AverageNumeric).AverageAsync();
            var neg = await _db.SurveyResults.IgnoreQueryFilters().Where(q => q.CompanyId == c.Id).SumAsync(q => (int?)q.NegativeCount) ?? 0;
            var pos = await _db.SurveyResults.IgnoreQueryFilters().Where(q => q.CompanyId == c.Id).SumAsync(q => (int?)q.PositiveCount) ?? 0;
            var neu = await _db.SurveyResults.IgnoreQueryFilters().Where(q => q.CompanyId == c.Id).SumAsync(q => (int?)q.NeutralCount) ?? 0;
            var totalSent = neg + pos + neu;
            list.Add(new CompanyComparisonDto(c.Id, c.Name, c.Status.ToString(), forms, sessions.Count, completed,
                sessions.Count > 0 ? Math.Round((double)completed / sessions.Count * 100, 1) : 0,
                quizAvg, surveyAvg, totalSent > 0 ? Math.Round((double)neg / totalSent * 100, 1) : 0,
                await _db.Participants.IgnoreQueryFilters().CountAsync(p => p.CompanyId == c.Id && !p.IsDeleted), neg, totalSent));
        }
        return list.ToArray();
    }

    // ───────────── Roles ─────────────
    public async Task<RoleDto[]> GetRolesAsync(Guid companyId)
    {
        var roles = await _db.CompanyRoles.Include(r => r.Permissions).AsNoTracking()
            .Where(r => (r.CompanyId == null || r.CompanyId == companyId) && !SystemRoles.HiddenRoleKeys.Contains(r.Key))
            .OrderBy(r => r.IsSystem ? 0 : 1).ThenBy(r => r.Name).ToListAsync();
        return roles.Select(r => new RoleDto(r.Id, r.Key, r.Name, r.Description, r.IsSystem, r.CompanyId,
            r.Permissions.Select(p => p.Permission).OrderBy(p => p).ToArray())).ToArray();
    }

    public async Task<RoleDto> CreateRoleAsync(Guid companyId, RoleDto input)
    {
        if (!await _db.Companies.IgnoreQueryFilters().AnyAsync(c => c.Id == companyId && !c.IsDeleted)) throw AppException.NotFound("الشركة غير موجودة");
        var key = string.IsNullOrWhiteSpace(input.Key) ? "Custom_" + Guid.NewGuid().ToString("N")[..8] : input.Key.Trim();
        if (SystemRoles.CompanyRoleKeys.Contains(key)) throw AppException.BadRequest("هذا المفتاح محجوز لأدوار النظام");
        if (await _db.CompanyRoles.AnyAsync(r => r.CompanyId == companyId && r.Key == key)) throw AppException.Conflict("مفتاح الدور مستخدم بالفعل");
        var role = new CompanyRole
        {
            CompanyId = companyId, Key = key, Name = string.IsNullOrWhiteSpace(input.Name) ? key : input.Name.Trim(),
            Description = input.Description, IsSystem = false
        };
        _db.CompanyRoles.Add(role);
        foreach (var p in (input.Permissions ?? Array.Empty<string>()).Distinct().Where(p => Permissions.All.Contains(p)))
            _db.RolePermissions.Add(new RolePermission { RoleId = role.Id, Permission = p });
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Role.Created", "CompanyRole", role.Id.ToString(), $"إنشاء دور {role.Name}", input, companyId);
        return (await GetRolesAsync(companyId)).First(r => r.Id == role.Id);
    }

    public async Task<RoleDto> UpdateRoleAsync(Guid companyId, Guid roleId, RoleDto input)
    {
        var role = await _db.CompanyRoles.Include(r => r.Permissions).FirstOrDefaultAsync(r => r.Id == roleId && r.CompanyId == companyId)
                   ?? throw AppException.NotFound("الدور غير موجود أو لا يمكن تعديل أدوار النظام");
        if (role.IsSystem) throw AppException.Forbidden("لا يمكن تعديل أدوار النظام");
        role.Name = string.IsNullOrWhiteSpace(input.Name) ? role.Name : input.Name.Trim();
        role.Description = input.Description;
        _db.RolePermissions.RemoveRange(role.Permissions);
        foreach (var p in (input.Permissions ?? Array.Empty<string>()).Distinct().Where(p => Permissions.All.Contains(p)))
            _db.RolePermissions.Add(new RolePermission { RoleId = role.Id, Permission = p });
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Role.Updated", "CompanyRole", role.Id.ToString(), $"تعديل الدور {role.Name}", input, companyId);
        return (await GetRolesAsync(companyId)).First(r => r.Id == role.Id);
    }

    public async Task DeleteRoleAsync(Guid companyId, Guid roleId)
    {
        var role = await _db.CompanyRoles.Include(r => r.Permissions).FirstOrDefaultAsync(r => r.Id == roleId && r.CompanyId == companyId)
                   ?? throw AppException.NotFound("الدور غير موجود");
        if (role.IsSystem) throw AppException.Forbidden("لا يمكن حذف أدوار النظام");
        if (await _db.UserCompanyAssignments.AnyAsync(a => a.RoleId == roleId)) throw AppException.Conflict("الدور مستخدم من قبل مستخدمين");
        _db.RolePermissions.RemoveRange(role.Permissions);
        _db.CompanyRoles.Remove(role);
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Role.Deleted", "CompanyRole", roleId.ToString(), $"حذف الدور {role.Name}", null, companyId);
    }

    // ───────────── Users & assignments ─────────────
    public async Task<UserDto[]> ListUsersAsync(string? search)
    {
        var q = _db.Users.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(search))
        {
            var s = search.Trim();
            q = q.Where(u => u.Email!.Contains(s) || u.FullName.Contains(s) || (u.PhoneNumber != null && u.PhoneNumber.Contains(s)));
        }
        var users = await q.OrderBy(u => u.FullName).Take(500).ToListAsync();
        var roleIds = await _db.Roles.ToListAsync();
        var superAdminRole = roleIds.FirstOrDefault(r => r.Name == SystemRoles.SuperAdmin)?.Id;
        var userRoles = await _db.UserRoles.ToListAsync();
        var allAssignments = await _db.UserCompanyAssignments.AsNoTracking().Include(a => a.Role).ToListAsync();
        var companies = await _db.Companies.IgnoreQueryFilters().AsNoTracking().ToDictionaryAsync(c => c.Id, c => c.Name);

        return users.Select(u => new UserDto(u.Id, u.Email ?? "", u.FullName, u.PhoneNumber, u.IsActive,
            superAdminRole != null && userRoles.Any(ur => ur.UserId == u.Id && ur.RoleId == superAdminRole), u.CreatedAt, u.LastLoginAt,
            allAssignments.Where(a => a.UserId == u.Id).Select(a => new AssignmentDto(a.CompanyId, companies.GetValueOrDefault(a.CompanyId, "—"),
                a.RoleId, a.Role?.Key ?? "", a.Role?.Name ?? "", a.IsActive, a.AssignedAt)).ToArray())).ToArray();
    }

    public async Task<UserDto> CreateUserAsync(UserUpsertRequest req)
    {
        var email = (req.Email ?? "").Trim();
        if (email.Length < 5 || !email.Contains('@')) throw AppException.BadRequest("بريد إلكتروني غير صالح");
        if (string.IsNullOrWhiteSpace(req.FullName)) throw AppException.BadRequest("الاسم الكامل مطلوب");
        if (await _users.FindByEmailAsync(email) != null) throw AppException.Conflict("البريد الإلكتروني مستخدم بالفعل");
        var password = string.IsNullOrWhiteSpace(req.Password) ? "Admin@12345" : req.Password;
        if (password.Length < 8) throw AppException.BadRequest("كلمة المرور يجب أن تكون 8 أحرف على الأقل");

        var user = new AppUser { Email = email, UserName = email, FullName = req.FullName.Trim(), PhoneNumber = req.PhoneNumber, IsActive = req.IsActive };
        var created = await _users.CreateAsync(user, password);
        if (!created.Succeeded) throw AppException.BadRequest(string.Join(" | ", created.Errors.Select(e => e.Description)));

        if (req.IsSuperAdmin) await _users.AddToRoleAsync(user, SystemRoles.SuperAdmin);
        await ApplyAssignmentsAsync(user.Id, req.Assignments ?? Array.Empty<AssignmentRequest>(), req.IsSuperAdmin);
        await _audit.LogAsync("User.Created", "User", user.Id.ToString(), $"إنشاء المستخدم {user.Email}", new { req.Email, req.FullName, req.IsSuperAdmin }, null);
        return (await ListUsersAsync(email)).First(u => u.Id == user.Id);
    }

    public async Task<UserDto> UpdateUserAsync(Guid id, UserUpsertRequest req)
    {
        var user = await _users.FindByIdAsync(id.ToString()) ?? throw AppException.NotFound("المستخدم غير موجود");
        var email = (req.Email ?? "").Trim();
        if (!string.Equals(user.Email, email, StringComparison.OrdinalIgnoreCase))
        {
            if (await _users.FindByEmailAsync(email) is { } other && other.Id != id) throw AppException.Conflict("البريد الإلكتروني مستخدم بالفعل");
            user.Email = email;
            user.UserName = email;
            user.NormalizedEmail = email.ToUpperInvariant();
            user.NormalizedUserName = email.ToUpperInvariant();
        }
        user.FullName = string.IsNullOrWhiteSpace(req.FullName) ? user.FullName : req.FullName.Trim();
        user.PhoneNumber = req.PhoneNumber;
        user.IsActive = req.IsActive;

        var isSuper = await _users.IsInRoleAsync(user, SystemRoles.SuperAdmin);
        if (req.IsSuperAdmin && !isSuper) await _users.AddToRoleAsync(user, SystemRoles.SuperAdmin);
        if (!req.IsSuperAdmin && isSuper) await _users.RemoveFromRoleAsync(user, SystemRoles.SuperAdmin);

        if (!string.IsNullOrWhiteSpace(req.Password))
        {
            if (req.Password.Length < 8) throw AppException.BadRequest("كلمة المرور يجب أن تكون 8 أحرف على الأقل");
            var token = await _users.GeneratePasswordResetTokenAsync(user);
            var reset = await _users.ResetPasswordAsync(user, token, req.Password);
            if (!reset.Succeeded) throw AppException.BadRequest(string.Join(" | ", reset.Errors.Select(e => e.Description)));
        }
        await _db.SaveChangesAsync();

        if (req.Assignments != null) await ApplyAssignmentsAsync(user.Id, req.Assignments, req.IsSuperAdmin);
        await _audit.LogAsync("User.Updated", "User", user.Id.ToString(), $"تعديل المستخدم {user.Email}", new { req.Email, req.IsActive, req.IsSuperAdmin, req.Assignments }, null);
        return (await ListUsersAsync(null)).First(u => u.Id == user.Id);
    }

    private async Task ApplyAssignmentsAsync(Guid userId, AssignmentRequest[] assignments, bool isSuperAdmin)
    {
        // Only one active membership per (user, company): each entry sets the role for that company.
        var wanted = assignments.GroupBy(a => a.CompanyId).Select(g => g.Last()).ToList();
        foreach (var a in wanted)
        {
            if (!await _db.Companies.IgnoreQueryFilters().AnyAsync(c => c.Id == a.CompanyId && !c.IsDeleted))
                throw AppException.BadRequest("الشركة المحددة غير موجودة");
            CompanyRole? role;
            if (SystemRoles.CompanyRoleKeys.Contains(a.RoleKey))
                role = await _db.CompanyRoles.FirstOrDefaultAsync(r => r.CompanyId == null && r.Key == a.RoleKey);
            else
                role = await _db.CompanyRoles.FirstOrDefaultAsync(r => r.CompanyId == a.CompanyId && r.Key == a.RoleKey);
            if (role == null) throw AppException.BadRequest($"الدور {a.RoleKey} غير متاح لهذه الشركة");

            var existing = await _db.UserCompanyAssignments.FirstOrDefaultAsync(x => x.UserId == userId && x.CompanyId == a.CompanyId);
            if (existing == null)
            {
                _db.UserCompanyAssignments.Add(new UserCompanyAssignment
                {
                    UserId = userId, CompanyId = a.CompanyId, RoleId = role.Id, IsActive = a.IsActive,
                    AssignedByUserId = _tenant.UserId, AssignedAt = DateTime.UtcNow
                });
            }
            else
            {
                existing.RoleId = role.Id;
                existing.IsActive = a.IsActive;
                existing.AssignedByUserId = _tenant.UserId;
                existing.AssignedAt = DateTime.UtcNow;
            }
        }
        await _db.SaveChangesAsync();
    }

    public async Task DeleteAssignmentAsync(Guid userId, Guid companyId)
    {
        var existing = await _db.UserCompanyAssignments.FirstOrDefaultAsync(x => x.UserId == userId && x.CompanyId == companyId)
                       ?? throw AppException.NotFound("التعيين غير موجود");
        _db.UserCompanyAssignments.Remove(existing);
        await _db.SaveChangesAsync();
        await _audit.LogAsync("User.AssignmentRemoved", "User", userId.ToString(), "إزالة تعيين مستخدم من شركة", new { userId, companyId }, null);
    }
}
