using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using UniAsk.Application.Abstractions;
using UniAsk.Application.Dtos;
using UniAsk.Domain;
using UniAsk.Domain.Entities;
using UniAsk.Infrastructure.Persistence;

namespace UniAsk.Infrastructure.Services;

public class AuthService
{
    private readonly UniAskDbContext _db;
    private readonly UserManager<AppUser> _users;
    private readonly IJwtTokenService _jwt;
    private readonly IConfiguration _config;
    private readonly ITenantContext _tenant;

    public AuthService(UniAskDbContext db, UserManager<AppUser> users, IJwtTokenService jwt, IConfiguration config, ITenantContext tenant)
    {
        _db = db;
        _users = users;
        _jwt = jwt;
        _config = config;
        _tenant = tenant;
    }

    public async Task<AuthResponse> LoginAsync(LoginRequest req)
    {
        if (string.IsNullOrWhiteSpace(req.Email) || string.IsNullOrWhiteSpace(req.Password))
            throw AppException.BadRequest("البريد الإلكتروني وكلمة المرور مطلوبان");

        var login = req.Email.Trim();
        // Accept either the account email or the short username (used by per-form viewer accounts).
        var user = await _users.FindByEmailAsync(login) ?? await _users.FindByNameAsync(login);
        if (user == null || !user.IsActive || !await _users.CheckPasswordAsync(user, req.Password))
            throw AppException.Unauthorized("بيانات الدخول غير صحيحة");

        user.LastLoginAt = DateTime.UtcNow;
        await _db.SaveChangesAsync();

        var isSuper = await _users.IsInRoleAsync(user, SystemRoles.SuperAdmin);
        var info = await BuildUserInfoAsync(user, req.CompanyId, isSuper);
        if (req.CompanyId != null && info.Companies.All(c => c.CompanyId != req.CompanyId))
            throw AppException.Forbidden("ليست لديك صلاحية الوصول لهذه الشركة");

        return await IssueTokensAsync(user, isSuper, info);
    }

    public async Task<AuthResponse> RefreshAsync(string refreshToken)
    {
        var hash = _jwt.HashToken(refreshToken);
        var stored = await _db.RefreshTokens.FirstOrDefaultAsync(t => t.TokenHash == hash);
        if (stored == null || stored.RevokedAt != null || stored.ExpiresAt <= DateTime.UtcNow)
            throw AppException.Unauthorized("انتهت صلاحية الجلسة. سجل الدخول مرة أخرى");

        var user = await _users.FindByIdAsync(stored.UserId.ToString());
        if (user == null || !user.IsActive) throw AppException.Unauthorized();

        // Rotate refresh token
        var newRaw = _jwt.CreateRefreshToken();
        stored.RevokedAt = DateTime.UtcNow;
        stored.ReplacedByTokenHash = _jwt.HashToken(newRaw);
        await _db.SaveChangesAsync();

        var isSuper = await _users.IsInRoleAsync(user, SystemRoles.SuperAdmin);
        var info = await BuildUserInfoAsync(user, null, isSuper);
        return await IssueTokensAsync(user, isSuper, info, newRaw);
    }

    public async Task LogoutAsync(string? refreshToken)
    {
        if (string.IsNullOrWhiteSpace(refreshToken)) return;
        var hash = _jwt.HashToken(refreshToken);
        var stored = await _db.RefreshTokens.FirstOrDefaultAsync(t => t.TokenHash == hash);
        if (stored != null && stored.RevokedAt == null)
        {
            stored.RevokedAt = DateTime.UtcNow;
            await _db.SaveChangesAsync();
        }
    }

    public async Task<UserInfoDto> GetMeAsync(Guid userId, Guid? companyId)
    {
        var user = await _users.FindByIdAsync(userId.ToString()) ?? throw AppException.Unauthorized();
        var isSuper = await _users.IsInRoleAsync(user, SystemRoles.SuperAdmin);
        return await BuildUserInfoAsync(user, companyId, isSuper);
    }

    private async Task<AuthResponse> IssueTokensAsync(AppUser user, bool isSuper, UserInfoDto info, string? refreshRaw = null)
    {
        var (token, expires) = _jwt.CreateAccessToken(user, isSuper);
        refreshRaw ??= _jwt.CreateRefreshToken();
        var days = int.TryParse(_config["Jwt:RefreshTokenDays"], out var d) ? d : 7;
        _db.RefreshTokens.Add(new RefreshToken
        {
            UserId = user.Id,
            TokenHash = _jwt.HashToken(refreshRaw),
            ExpiresAt = DateTime.UtcNow.AddDays(days)
        });
        await _db.SaveChangesAsync();
        return new AuthResponse(token, refreshRaw, expires, info);
    }

    private async Task<UserInfoDto> BuildUserInfoAsync(AppUser user, Guid? requestedCompanyId, bool isSuper)
    {
        var assignments = await _db.UserCompanyAssignments.AsNoTracking()
            .Where(a => a.UserId == user.Id && a.IsActive)
            .Join(_db.Companies.IgnoreQueryFilters().Where(c => !c.IsDeleted), a => a.CompanyId, c => c.Id, (a, c) => new { a, c })
            .Join(_db.CompanyRoles.AsNoTracking(), x => x.a.RoleId, r => r.Id, (x, r) => new { x.a, x.c, r.Key })
            .ToListAsync();

        var companies = assignments.Select(x => new CompanyMembershipDto(
            x.c.Id, x.c.Name, x.c.Code, x.c.LogoUrl, x.Key,
            RoleDisplayName(x.Key), x.c.Status.ToString())).ToArray();

        var activeCompanyId = requestedCompanyId ?? assignments.FirstOrDefault()?.c.Id;
        string? activeRoleKey = null;
        var permissions = new List<string>();

        if (isSuper)
        {
            permissions.AddRange(Permissions.All);
            activeRoleKey = SystemRoles.SuperAdmin;
        }
        else if (activeCompanyId != null)
        {
            var assignment = assignments.FirstOrDefault(a => a.c.Id == activeCompanyId);
            if (assignment != null)
            {
                activeRoleKey = assignment.Key;
                var company = assignment.c;
                if (company.Status == CompanyStatus.Active)
                {
                    permissions.AddRange(await _db.RolePermissions.AsNoTracking()
                        .Where(p => p.RoleId == assignment.a.RoleId).Select(p => p.Permission).ToListAsync());
                }
            }
            else activeCompanyId = null;
        }

        return new UserInfoDto(user.Id, user.Email ?? "", user.FullName, user.PhoneNumber, isSuper, activeCompanyId, activeRoleKey,
            permissions.Distinct().OrderBy(p => p).ToArray(), companies, user.RestrictedFormId);
    }

    public static string RoleDisplayName(string key) => key switch
    {
        SystemRoles.SuperAdmin => "مدير عام المنصة",
        SystemRoles.CompanyAdmin => "مدير الشركة",
        SystemRoles.DepartmentManager => "مدير قسم",
        SystemRoles.Analyst => "محلل بيانات",
        SystemRoles.FormViewer => "مشرف إحصائيات",
        _ => key
    };
}
