using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QRCoder;
using UniAsk.Application.Abstractions;
using UniAsk.Application.Dtos;
using UniAsk.Domain;
using UniAsk.Infrastructure.Persistence;
using UniAsk.Infrastructure.Services;

namespace UniAsk.API.Controllers;

[Route("api/forms")]
public class FormsController : ApiBase
{
    private readonly FormService _forms;
    private readonly FormShareService _share;
    private readonly UniAskDbContext _db;

    public FormsController(FormService forms, FormShareService share, UniAskDbContext db)
    {
        _forms = forms;
        _share = share;
        _db = db;
    }

    [HttpGet]
    public async Task<FormListResult> List([FromQuery] string? search, [FromQuery] string? type, [FromQuery] string? status,
        [FromQuery] int? page = 1, [FromQuery] int? pageSize = 12)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.FormsView)) throw AppException.Forbidden();
        return await _forms.ListAsync(search, type, status, page, pageSize);
    }

    [HttpPost]
    public async Task<FormBuilderDto> Create([FromBody] CreateFormRequest req)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.FormsEdit)) throw AppException.Forbidden();
        return await _forms.CreateAsync(req.Title, req.Type, req.Description);
    }

    [HttpGet("{id:guid}/builder")]
    public async Task<FormBuilderDto> Builder(Guid id)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.FormsView)) throw AppException.Forbidden();
        return await _forms.GetBuilderAsync(id);
    }

    [HttpPut("{id:guid}/builder")]
    public async Task<FormBuilderDto> SaveBuilder(Guid id, [FromBody] FormBuilderSaveRequest req)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.FormsEdit)) throw AppException.Forbidden();
        return await _forms.SaveAsync(id, req);
    }

    [HttpPost("{id:guid}/publish")]
    public async Task<PublishResultDto> Publish(Guid id)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.FormsPublish)) throw AppException.Forbidden();
        return await _forms.PublishAsync(id);
    }

    [HttpPost("{id:guid}/status")]
    public async Task<FormBuilderDto> SetStatus(Guid id, [FromBody] StatusRequest req)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.FormsPublish)) throw AppException.Forbidden();
        if (!Enum.TryParse<FormStatus>(req.Status, true, out var status)) throw AppException.BadRequest("حالة غير صالحة");
        return await _forms.SetStatusAsync(id, status);
    }

    [HttpPut("{id:guid}/link")]
    public async Task<FormBuilderDto> UpdateLink(Guid id, [FromBody] FormLinkUpdateRequest req)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.FormsPublish)) throw AppException.Forbidden();
        return await _forms.UpdateLinkAsync(id, req);
    }

    [HttpPost("{id:guid}/regenerate-token")]
    public async Task<FormBuilderDto> RegenerateToken(Guid id)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.FormsPublish)) throw AppException.Forbidden();
        return await _forms.RegenerateTokenAsync(id);
    }

    [HttpPost("{id:guid}/duplicate")]
    public async Task<FormBuilderDto> Duplicate(Guid id)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.FormsEdit)) throw AppException.Forbidden();
        return await _forms.DuplicateAsync(id);
    }

    [HttpGet("{id:guid}/share")]
    public async Task<FormShareDto> Share(Guid id)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.FormsEdit) && !await PermissionSvc.HasAsync(Permissions.FormsPublish)) throw AppException.Forbidden();
        if (Tenant.RestrictedFormId != null) throw AppException.Forbidden();
        return await _share.GetShareAsync(id);
    }

    [HttpPost("{id:guid}/share/reset-password")]
    public async Task<FormShareDto> ResetSharePassword(Guid id)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.FormsEdit) && !await PermissionSvc.HasAsync(Permissions.FormsPublish)) throw AppException.Forbidden();
        if (Tenant.RestrictedFormId != null) throw AppException.Forbidden();
        return await _share.ResetViewerPasswordAsync(id);
    }

    [HttpDelete("{id:guid}")]
    public async Task<MessageResponse> Delete(Guid id)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.FormsEdit)) throw AppException.Forbidden();
        await _forms.DeleteAsync(id);
        return new MessageResponse("تم حذف النموذج");
    }

    [HttpGet("{id:guid}/qr")]
    public async Task<IActionResult> Qr(Guid id, [FromQuery] string? baseUrl = null)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.FormsView)) throw AppException.Forbidden();
        var form = await _db.Forms.AsNoTracking().Where(f => f.Id == id).Select(f => new { f.PublicToken }).FirstOrDefaultAsync()
                   ?? throw AppException.NotFound("النموذج غير موجود");
        var root = string.IsNullOrWhiteSpace(baseUrl) ? _forms.PublicBaseUrl : baseUrl!.TrimEnd('/');
        var url = $"{root}/forms/{form.PublicToken}";
        using var generator = new QRCodeGenerator();
        using var data = generator.CreateQrCode(url, QRCodeGenerator.ECCLevel.Q);
        var png = new PngByteQRCode(data).GetGraphic(12);
        return File(png, "image/png");
    }
}
