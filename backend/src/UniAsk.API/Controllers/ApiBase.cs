using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using UniAsk.Application.Abstractions;

namespace UniAsk.API.Controllers;

[ApiController]
[Authorize]
public abstract class ApiBase : ControllerBase
{
    protected ITenantContext Tenant => HttpContext.RequestServices.GetRequiredService<ITenantContext>();
    protected IPermissionService PermissionSvc => HttpContext.RequestServices.GetRequiredService<IPermissionService>();

    protected Guid CurrentUserId => Tenant.UserId ?? throw AppException.Unauthorized();

    /// <summary>Resolves and validates the active company context (never trusts frontend filtering).</summary>
    protected async Task<Guid> RequireCompanyAsync()
    {
        if (Tenant.CompanyId == null || Tenant.CompanyId == Guid.Empty)
            throw AppException.BadRequest("سياق الشركة مطلوب (X-Company-Id)");
        if (Tenant.UserId == null) throw AppException.Unauthorized();
        if (!await PermissionSvc.HasCompanyAccessAsync(Tenant.UserId.Value, Tenant.CompanyId.Value))
            throw AppException.Forbidden("ليست لديك صلاحية الوصول لبيانات هذه الشركة");
        return Tenant.CompanyId.Value;
    }
}
