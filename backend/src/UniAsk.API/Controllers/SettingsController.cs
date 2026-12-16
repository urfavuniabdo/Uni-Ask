using Microsoft.AspNetCore.Mvc;
using UniAsk.Application.Abstractions;
using UniAsk.Application.Dtos;
using UniAsk.Domain;
using UniAsk.Infrastructure.Ai;
using UniAsk.Infrastructure.Services;

namespace UniAsk.API.Controllers;

[Route("api/settings")]
public class SettingsController : ApiBase
{
    private readonly CompanyService _companies;
    private readonly ImportService _imports;
    private readonly IAiProviderResolver _resolver;
    private readonly IAiProvider _ai;

    public SettingsController(CompanyService companies, ImportService imports, IAiProviderResolver resolver, IAiProvider ai)
    {
        _companies = companies;
        _imports = imports;
        _resolver = resolver;
        _ai = ai;
    }

    [HttpGet("company")]
    public async Task<object> GetCompanySettings()
    {
        var companyId = await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.FormsView)) throw AppException.Forbidden();
        var company = await _companies.GetAsync(companyId);
        return new { company, settings = await _companies.GetSettingsAsync(companyId) };
    }

    [HttpPut("company")]
    public async Task<object> UpdateCompanySettings([FromBody] Dictionary<string, string?> values)
    {
        var companyId = await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.SettingsManage)) throw AppException.Forbidden();
        var allowed = new HashSet<string> { "DefaultParticipantMode", "DataRetentionDays", "AllowAnonymousSurveys", "AllowAnonymousQuizzes", "DefaultLanguage", "NotificationEmail", "AllowExports", "SessionAbandonMinutes" };
        var filtered = values.Where(kv => allowed.Contains(kv.Key)).ToDictionary(kv => kv.Key, kv => kv.Value);
        var settings = await _companies.UpdateSettingsAsync(companyId, filtered);
        return new { settings };
    }

    [HttpGet("ai")]
    public async Task<AiSettingsDto> GetAi()
    {
        var companyId = await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.SettingsManage) && !await PermissionSvc.HasAsync(Permissions.AiImportRun)) throw AppException.Forbidden();
        return await _imports.GetAiSettingsAsync(companyId);
    }

    [HttpPut("ai")]
    public async Task<AiSettingsDto> UpdateAi([FromBody] AiSettingsUpdateRequest req)
    {
        var companyId = await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.SettingsManage)) throw AppException.Forbidden();
        string? protectedKey = string.IsNullOrWhiteSpace(req.ApiKey) ? null : _resolver.ProtectKey(req.ApiKey!);
        return await _imports.UpdateAiSettingsAsync(companyId, req, protectedKey);
    }

    [HttpPost("ai/test")]
    public async Task<object> TestAi()
    {
        var companyId = await RequireCompanyAsync();
        if (!await PermissionSvc.HasAsync(Permissions.SettingsManage) && !await PermissionSvc.HasAsync(Permissions.AiImportRun)) throw AppException.Forbidden();
        var options = await _resolver.ResolveAsync(companyId);
        if (options.Provider == "none" || string.IsNullOrWhiteSpace(options.ApiKey))
            return new { ok = false, message = "مزود الذكاء الاصطناعي غير مُفعّل. سيتم استخدام محرك القواعد المحلي لاستخراج الأسئلة." };
        var resp = await _ai.CompleteAsync(new AiRequest("أعد JSON صالحًا فقط بالشكل {\"ok\":true,\"message\":\"pong\"}.", "ping", "Test"), options);
        return new { ok = resp.Success, message = resp.Success ? "الاتصال بمزود الذكاء الاصطناعي ناجح" : (resp.Error ?? "فشل الاتصال"), provider = resp.Provider, model = resp.Model };
    }
}
