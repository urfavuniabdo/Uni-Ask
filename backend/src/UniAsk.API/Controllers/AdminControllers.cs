using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using UniAsk.Application.Abstractions;
using UniAsk.Application.Dtos;
using UniAsk.Domain;
using UniAsk.Infrastructure.Persistence;
using UniAsk.Infrastructure.Services;

namespace UniAsk.API.Controllers;

/// <summary>Platform-level company management. Global Super Admin only.</summary>
[Route("api/companies")]
[Authorize(Policy = "SuperAdmin")]
public class CompaniesController : ApiBase
{
    private readonly CompanyService _companies;
    private readonly UniAskDbContext _db;
    private readonly IFileStorage _storage;
    private readonly IAuditService _audit;

    public CompaniesController(CompanyService companies, UniAskDbContext db, IFileStorage storage, IAuditService audit)
    {
        _companies = companies;
        _db = db;
        _storage = storage;
        _audit = audit;
    }

    [HttpGet]
    public async Task<CompanyDto[]> List() => await _companies.ListAsync();

    [HttpGet("platform-stats")]
    public async Task<PlatformStatsDto> PlatformStats() => await _companies.PlatformStatsAsync();

    [HttpGet("compare")]
    public async Task<CompanyComparisonDto[]> Compare() => await _companies.CompareCompaniesAsync();

    [HttpGet("{id:guid}")]
    public async Task<CompanyDto> Get(Guid id) => await _companies.GetAsync(id);

    [HttpPost]
    public async Task<CompanyDto> Create([FromBody] CompanyUpsertRequest req) => await _companies.CreateAsync(req);

    [HttpPut("{id:guid}")]
    public async Task<CompanyDto> Update(Guid id, [FromBody] CompanyUpsertRequest req) => await _companies.UpdateAsync(id, req);

    /// <summary>Upload a company logo/image. Stored in the company folder and served publicly for display.</summary>
    [HttpPost("{id:guid}/logo")]
    [RequestSizeLimit(10 * 1024 * 1024)]
    public async Task<CompanyDto> UploadLogo(Guid id, IFormFile file)
    {
        var company = await _db.Companies.IgnoreQueryFilters().FirstOrDefaultAsync(c => c.Id == id && !c.IsDeleted)
            ?? throw AppException.NotFound("الشركة غير موجودة");
        if (file == null || file.Length == 0) throw AppException.BadRequest("الملف مطلوب");
        await using var ms = new MemoryStream();
        await file.CopyToAsync(ms);
        ms.Position = 0;
        var saved = await _storage.SaveAsync(id, ms, file.FileName, file.ContentType, "company-logo", isPublic: true, CurrentUserId);
        company.LogoUrl = $"/api/files/public/{saved.Id}";
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Company.LogoUpdated", "Company", company.Id.ToString(), $"تم تحديث شعار الشركة {company.Name}", new { logoUrl = company.LogoUrl }, id);
        return await _companies.GetAsync(id);
    }

    [HttpPost("{id:guid}/status")]
    public async Task<CompanyDto> SetStatus(Guid id, [FromBody] StatusRequest req)
    {
        if (!Enum.TryParse<CompanyStatus>(req.Status, true, out var status)) throw Application.Abstractions.AppException.BadRequest("حالة غير صالحة");
        return await _companies.SetStatusAsync(id, status);
    }

    [HttpDelete("{id:guid}")]
    public async Task<CompanyDto> Archive(Guid id) => await _companies.SetStatusAsync(id, CompanyStatus.Archived);

    [HttpGet("{id:guid}/settings")]
    public async Task<Dictionary<string, string?>> GetSettings(Guid id) => await _companies.GetSettingsAsync(id);

    [HttpPut("{id:guid}/settings")]
    public async Task<Dictionary<string, string?>> UpdateSettings(Guid id, [FromBody] Dictionary<string, string?> values) => await _companies.UpdateSettingsAsync(id, values);

    [HttpGet("{companyId:guid}/roles")]
    public async Task<RoleDto[]> Roles(Guid companyId) => await _companies.GetRolesAsync(companyId);

    [HttpPost("{companyId:guid}/roles")]
    public async Task<RoleDto> CreateRole(Guid companyId, [FromBody] RoleDto req) => await _companies.CreateRoleAsync(companyId, req);

    [HttpPut("{companyId:guid}/roles/{roleId:guid}")]
    public async Task<RoleDto> UpdateRole(Guid companyId, Guid roleId, [FromBody] RoleDto req) => await _companies.UpdateRoleAsync(companyId, roleId, req);

    [HttpDelete("{companyId:guid}/roles/{roleId:guid}")]
    public async Task<MessageResponse> DeleteRole(Guid companyId, Guid roleId)
    {
        await _companies.DeleteRoleAsync(companyId, roleId);
        return new MessageResponse("تم حذف الدور");
    }
}

/// <summary>Central user management and company assignments. Global Super Admin only.</summary>
[Route("api/users")]
[Authorize(Policy = "SuperAdmin")]
public class UsersController : ApiBase
{
    private readonly CompanyService _companies;

    public UsersController(CompanyService companies) => _companies = companies;

    [HttpGet]
    public async Task<UserDto[]> List([FromQuery] string? search) => await _companies.ListUsersAsync(search);

    [HttpPost]
    public async Task<UserDto> Create([FromBody] UserUpsertRequest req) => await _companies.CreateUserAsync(req);

    [HttpPut("{id:guid}")]
    public async Task<UserDto> Update(Guid id, [FromBody] UserUpsertRequest req) => await _companies.UpdateUserAsync(id, req);

    [HttpDelete("{id:guid}/assignments/{companyId:guid}")]
    public async Task<MessageResponse> RemoveAssignment(Guid id, Guid companyId)
    {
        await _companies.DeleteAssignmentAsync(id, companyId);
        return new MessageResponse("تمت إزالة التعيين");
    }
}
