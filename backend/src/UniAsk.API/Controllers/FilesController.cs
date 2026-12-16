using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using UniAsk.Application.Abstractions;
using UniAsk.Domain;
using UniAsk.Infrastructure.Persistence;

namespace UniAsk.API.Controllers;

[Route("api/files")]
public class FilesController : ApiBase
{
    private readonly UniAskDbContext _db;
    private readonly IFileStorage _storage;

    public FilesController(UniAskDbContext db, IFileStorage storage)
    {
        _db = db;
        _storage = storage;
    }

    /// <summary>Upload a form asset (cover, logo, option image). Stored inside the current tenant folder.</summary>
    [HttpPost]
    [RequestSizeLimit(26 * 1024 * 1024)]
    public async Task<object> Upload(IFormFile file)
    {
        var companyId = await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.FormsEdit) && !await PermissionSvc.HasAsync(Permissions.AiImportRun)) throw AppException.Forbidden();
        if (file == null || file.Length == 0) throw AppException.BadRequest("الملف مطلوب");
        await using var ms = new MemoryStream();
        await file.CopyToAsync(ms);
        ms.Position = 0;
        var saved = await _storage.SaveAsync(companyId, ms, file.FileName, file.ContentType, "form-asset", isPublic: true, CurrentUserId);
        return new { id = saved.Id, url = $"/api/files/public/{saved.Id}", originalName = saved.OriginalName, sizeBytes = saved.SizeBytes };
    }

    /// <summary>Serve public form assets (cover images, logos chosen by admins). Only explicitly public uploads are served.</summary>
    [HttpGet("public/{id:guid}")]
    [AllowAnonymous]
    public async Task<IActionResult> Public(Guid id)
    {
        var file = await _db.FileUploads.IgnoreQueryFilters().AsNoTracking().FirstOrDefaultAsync(f => f.Id == id && f.IsPublic && (f.Purpose == "form-asset" || f.Purpose == "company-logo"));
        if (file == null) return NotFound();
        var path = _storage.ResolvePath(file);
        if (path == null || !System.IO.File.Exists(path)) return NotFound();
        Response.Headers.CacheControl = "public, max-age=86400";
        return PhysicalFile(path, file.ContentType);
    }

    /// <summary>Serve private files (answer uploads) to authorized administrators of the same company only.</summary>
    [HttpGet("{id:guid}")]
    public async Task<IActionResult> Private(Guid id)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.ResponsesView) && !await PermissionSvc.HasAsync(Permissions.FormsView)) throw AppException.Forbidden();
        var file = await _db.FileUploads.AsNoTracking().FirstOrDefaultAsync(f => f.Id == id);
        if (file == null) return NotFound();
        var path = _storage.ResolvePath(file);
        if (path == null || !System.IO.File.Exists(path)) return NotFound();
        return PhysicalFile(path, file.ContentType, file.OriginalName);
    }
}
