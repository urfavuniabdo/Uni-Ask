using Microsoft.AspNetCore.Mvc;
using UniAsk.Application.Abstractions;
using UniAsk.Application.Dtos;
using UniAsk.Domain;
using UniAsk.Infrastructure.Services;

namespace UniAsk.API.Controllers;

[Route("api/departments")]
public class DepartmentsController : ApiBase
{
    private readonly TaxonomyService _taxonomy;

    public DepartmentsController(TaxonomyService taxonomy) => _taxonomy = taxonomy;

    [HttpGet]
    public async Task<DepartmentDto[]> List()
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.FormsView)) throw AppException.Forbidden();
        return await _taxonomy.ListDepartmentsAsync();
    }

    [HttpPost]
    public async Task<DepartmentDto> Create([FromBody] DepartmentUpsertRequest req)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.DepartmentsManage)) throw AppException.Forbidden();
        return await _taxonomy.CreateDepartmentAsync(req);
    }

    [HttpPut("{id:guid}")]
    public async Task<DepartmentDto> Update(Guid id, [FromBody] DepartmentUpsertRequest req)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.DepartmentsManage)) throw AppException.Forbidden();
        return await _taxonomy.UpdateDepartmentAsync(id, req);
    }

    [HttpDelete("{id:guid}")]
    public async Task<MessageResponse> Delete(Guid id)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.DepartmentsManage)) throw AppException.Forbidden();
        await _taxonomy.DeleteDepartmentAsync(id);
        return new MessageResponse("تم حذف القسم");
    }
}

[Route("api/categories")]
public class CategoriesController : ApiBase
{
    private readonly TaxonomyService _taxonomy;

    public CategoriesController(TaxonomyService taxonomy) => _taxonomy = taxonomy;

    [HttpGet]
    public async Task<CategoryDto[]> List()
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.FormsView)) throw AppException.Forbidden();
        return await _taxonomy.ListCategoriesAsync();
    }

    [HttpPost]
    public async Task<CategoryDto> Create([FromBody] CategoryUpsertRequest req)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.CategoriesManage)) throw AppException.Forbidden();
        return await _taxonomy.CreateCategoryAsync(req);
    }

    [HttpPut("{id:guid}")]
    public async Task<CategoryDto> Update(Guid id, [FromBody] CategoryUpsertRequest req)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.CategoriesManage)) throw AppException.Forbidden();
        return await _taxonomy.UpdateCategoryAsync(id, req);
    }

    [HttpDelete("{id:guid}")]
    public async Task<MessageResponse> Delete(Guid id)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.CategoriesManage)) throw AppException.Forbidden();
        await _taxonomy.DeleteCategoryAsync(id);
        return new MessageResponse("تم حذف التصنيف");
    }

    [HttpGet("tags")]
    public async Task<TagDto[]> Tags()
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.FormsView)) throw AppException.Forbidden();
        return await _taxonomy.ListTagsAsync();
    }
}

[Route("api/questions")]
public class QuestionsController : ApiBase
{
    private readonly QuestionBankService _questions;

    public QuestionsController(QuestionBankService questions) => _questions = questions;

    [HttpGet]
    public async Task<object> List([FromQuery] string? search, [FromQuery] Guid? categoryId, [FromQuery] string? type, [FromQuery] string? difficulty,
        [FromQuery] string? tag, [FromQuery] Guid? sourceDocumentId, [FromQuery] bool archived = false, [FromQuery] bool includeArchived = false,
        [FromQuery] int? page = 1, [FromQuery] int? pageSize = 20)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.FormsView)) throw AppException.Forbidden();
        var (items, total) = await _questions.ListAsync(search, categoryId, type, difficulty, tag, sourceDocumentId, archived, includeArchived, page, pageSize);
        var (p, size) = Paging.Normalize(page, pageSize, 20);
        return new { items, total, page = p, pageSize = size };
    }

    [HttpGet("{id:guid}")]
    public async Task<QuestionDto> Get(Guid id)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.FormsView)) throw AppException.Forbidden();
        return await _questions.GetAsync(id);
    }

    [HttpPost]
    public async Task<QuestionDto> Create([FromBody] QuestionUpsertRequest req, [FromQuery] string formType = "Quiz")
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.QuestionsManage)) throw AppException.Forbidden();
        if (!Enum.TryParse<FormType>(formType, true, out var ft)) throw AppException.BadRequest("نوع النموذج غير صالح");
        return await _questions.CreateAsync(ft, req);
    }

    [HttpPut("{id:guid}")]
    public async Task<QuestionDto> Update(Guid id, [FromBody] QuestionUpsertRequest req, [FromQuery] string? formType = null)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.QuestionsManage)) throw AppException.Forbidden();
        FormType? ft = null;
        if (!string.IsNullOrWhiteSpace(formType))
        {
            if (!Enum.TryParse<FormType>(formType, true, out var parsed)) throw AppException.BadRequest("نوع النموذج غير صالح");
            ft = parsed;
        }
        return await _questions.UpdateAsync(id, ft, req);
    }

    [HttpPost("{id:guid}/archive")]
    public async Task<QuestionDto> Archive(Guid id)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.QuestionsManage)) throw AppException.Forbidden();
        return await _questions.ArchiveAsync(id, true);
    }

    [HttpPost("{id:guid}/restore")]
    public async Task<QuestionDto> Restore(Guid id)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.QuestionsManage)) throw AppException.Forbidden();
        return await _questions.ArchiveAsync(id, false);
    }

    [HttpPost("{id:guid}/duplicate")]
    public async Task<QuestionDto> Duplicate(Guid id)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.QuestionsManage)) throw AppException.Forbidden();
        return await _questions.DuplicateAsync(id);
    }

    [HttpDelete("{id:guid}")]
    public async Task<MessageResponse> Delete(Guid id)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.QuestionsManage)) throw AppException.Forbidden();
        await _questions.DeleteAsync(id);
        return new MessageResponse("تم حذف السؤال");
    }

    [HttpPost("bulk-classify")]
    public async Task<QuestionDto[]> BulkClassify([FromBody] BulkClassifyRequest req)
    {
        await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.QuestionsManage)) throw AppException.Forbidden();
        return await _questions.BulkClassifyAsync(req.QuestionIds, req.PrimaryCategoryId, req.SecondaryCategoryIds, req.AddTags);
    }
}
