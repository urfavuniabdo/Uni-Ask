using Microsoft.EntityFrameworkCore;
using UniAsk.Application.Abstractions;
using UniAsk.Domain;
using UniAsk.Infrastructure.Persistence;

namespace UniAsk.Infrastructure.Services;

public class PermissionService : IPermissionService
{
    private readonly UniAskDbContext _db;
    private readonly ITenantContext _tenant;
    private HashSet<string>? _cached;

    public PermissionService(UniAskDbContext db, ITenantContext tenant)
    {
        _db = db;
        _tenant = tenant;
    }

    public async Task<HashSet<string>> GetPermissionsAsync()
    {
        if (_cached != null) return _cached;
        var set = new HashSet<string>();
        if (_tenant.UserId == null) return _cached = set;
        if (_tenant.IsSuperAdmin)
        {
            set.UnionWith(Permissions.All);
            return _cached = set;
        }
        if (_tenant.CompanyId == null) return _cached = set;

        var company = await _db.Companies.IgnoreQueryFilters().AsNoTracking().FirstOrDefaultAsync(c => c.Id == _tenant.CompanyId && !c.IsDeleted);
        if (company == null || company.Status != CompanyStatus.Active) return _cached = set;

        var roleId = await _db.UserCompanyAssignments.AsNoTracking()
            .Where(a => a.UserId == _tenant.UserId && a.CompanyId == _tenant.CompanyId && a.IsActive)
            .Select(a => (Guid?)a.RoleId).FirstOrDefaultAsync();
        if (roleId == null) return _cached = set;

        var perms = await _db.RolePermissions.AsNoTracking().Where(p => p.RoleId == roleId).Select(p => p.Permission).ToListAsync();
        set.UnionWith(perms);
        return _cached = set;
    }

    public async Task<bool> HasAsync(string permission)
    {
        var perms = await GetPermissionsAsync();
        return perms.Contains(permission);
    }

    public async Task<bool> HasCompanyAccessAsync(Guid userId, Guid companyId)
    {
        if (_tenant.IsSuperAdmin && _tenant.UserId != null) return true;
        return await _db.UserCompanyAssignments.AsNoTracking().AnyAsync(a => a.UserId == userId && a.CompanyId == companyId && a.IsActive);
    }
}
