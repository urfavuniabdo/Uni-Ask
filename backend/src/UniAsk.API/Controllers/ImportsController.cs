using Microsoft.AspNetCore.Mvc;
using UniAsk.Application.Abstractions;
using UniAsk.Application.Dtos;
using UniAsk.Domain;
using UniAsk.Infrastructure.Services;

namespace UniAsk.API.Controllers;

[Route("api/imports")]
public class ImportsController : ApiBase
{
    private readonly ImportService _imports;
    private readonly IFileStorage _storage;

    public ImportsController(ImportService imports, IFileStorage storage)
    {
        _imports = imports;
        _storage = storage;
    }

    private async Task RequireAiImportAsync()
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.AiImportRun)) throw AppException.Forbidden("ليس لديك صلاحية استخدام مركز الاستيراد الذكي");
        _imports.SetUserId(CurrentUserId);
    }

    /// <summary>Stage 1: upload one or more documents and create an import job.</summary>
    [HttpPost]
    [RequestSizeLimit(120 * 1024 * 1024)]
    public async Task<ImportJobDetailDto> Upload([FromForm] string? title, [FromForm] List<IFormFile> files)
    {
        var companyId = await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.AiImportRun)) throw AppException.Forbidden("ليس لديك صلاحية استخدام مركز الاستيراد الذكي");
        _imports.SetUserId(CurrentUserId);
        if (files == null || files.Count == 0) throw AppException.BadRequest("اختر ملفًا واحدًا على الأقل");
        var uploads = new List<Domain.Entities.FileUpload>();
        foreach (var file in files)
        {
            await using var ms = new MemoryStream();
            await file.CopyToAsync(ms);
            ms.Position = 0;
            uploads.Add(await _storage.SaveAsync(companyId, ms, file.FileName, file.ContentType, "import-document", false, CurrentUserId));
        }
        return await _imports.CreateJobAsync(title, uploads);
    }

    [HttpGet]
    public async Task<ImportJobListItemDto[]> List([FromQuery] string? status)
    {
        await RequireAiImportAsync();
        return await _imports.ListAsync(status);
    }

    [HttpGet("{id:guid}")]
    public async Task<ImportJobDetailDto> Get(Guid id)
    {
        await RequireAiImportAsync();
        return await _imports.GetDetailAsync(id);
    }

    [HttpPost("{id:guid}/resume")]
    public async Task<MessageResponse> Resume(Guid id)
    {
        await RequireAiImportAsync();
        await _imports.ResumeAsync(id);
        return new MessageResponse("تمت إعادة تشغيل المعالجة");
    }

    [HttpPut("{id:guid}/drafts/{draftId:guid}")]
    public async Task<ImportDraftDto> UpdateDraft(Guid id, Guid draftId, [FromBody] ImportDraftUpdateRequest req)
    {
        await RequireAiImportAsync();
        return await _imports.UpdateDraftAsync(id, draftId, req);
    }

    [HttpPost("{id:guid}/drafts/{draftId:guid}/approve")]
    public async Task<ImportJobDetailDto> Approve(Guid id, Guid draftId)
    {
        await RequireAiImportAsync();
        await _imports.ApproveDraftsAsync(id, new[] { draftId }, true);
        return await _imports.GetDetailAsync(id);
    }

    [HttpPost("{id:guid}/drafts/{draftId:guid}/reject")]
    public async Task<ImportJobDetailDto> Reject(Guid id, Guid draftId)
    {
        await RequireAiImportAsync();
        await _imports.ApproveDraftsAsync(id, new[] { draftId }, false);
        return await _imports.GetDetailAsync(id);
    }

    [HttpPost("{id:guid}/drafts/approve-bulk")]
    public async Task<ImportJobDetailDto> ApproveBulk(Guid id, [FromBody] Guid[] draftIds)
    {
        await RequireAiImportAsync();
        await _imports.ApproveDraftsAsync(id, draftIds, true);
        return await _imports.GetDetailAsync(id);
    }

    [HttpPost("{id:guid}/drafts/{draftId:guid}/merge")]
    public async Task<ImportJobDetailDto> Merge(Guid id, Guid draftId, [FromBody] MergeDraftsRequest req)
    {
        await RequireAiImportAsync();
        return await _imports.MergeDraftsAsync(id, draftId, req.IntoDraftId);
    }

    [HttpPost("{id:guid}/drafts/{draftId:guid}/split")]
    public async Task<ImportJobDetailDto> Split(Guid id, Guid draftId, [FromBody] SplitDraftRequest req)
    {
        await RequireAiImportAsync();
        return await _imports.SplitDraftAsync(id, draftId, req);
    }

    [HttpPost("{id:guid}/advance")]
    public async Task<ImportJobDetailDto> Advance(Guid id)
    {
        await RequireAiImportAsync();
        return await _imports.AdvanceToCategoriesAsync(id);
    }

    [HttpPost("{id:guid}/confirm-categories")]
    public async Task<ImportJobDetailDto> ConfirmCategories(Guid id, [FromBody] ConfirmCategoriesRequest req)
    {
        await RequireAiImportAsync();
        return await _imports.ConfirmCategoriesAsync(id, req);
    }

    [HttpPost("{id:guid}/confirm-answers")]
    public async Task<ImportJobDetailDto> ConfirmAnswers(Guid id)
    {
        await RequireAiImportAsync();
        return await _imports.ConfirmAnswersAsync(id);
    }

    [HttpPost("{id:guid}/finalize")]
    public async Task<FinalizeImportResultDto> Finalize(Guid id, [FromBody] FinalizeImportRequest req)
    {
        await RequireAiImportAsync();
        return await _imports.FinalizeAsync(id, req);
    }
}
