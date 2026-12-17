using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using UniAsk.Application.Dtos;
using UniAsk.Infrastructure.Services;

namespace UniAsk.API.Controllers;

/// <summary>Public participation endpoints. No account needed. Tenant is resolved exclusively from the secure form token.</summary>
[Route("api/public")]
[AllowAnonymous]
[EnableRateLimiting("public")]
public class PublicController : ControllerBase
{
    private readonly PublicParticipationService _public;
    private readonly FormShareService _share;

    public PublicController(PublicParticipationService publicService, FormShareService share)
    {
        _public = publicService;
        _share = share;
    }

    /// <summary>Read-only statistics of a single form. Scoped strictly by the form's stats token.</summary>
    [HttpGet("stats/{token}")]
    public async Task<PublicFormStatsDto> GetStats(string token) => await _share.GetPublicStatsAsync(token);

    [HttpGet("forms/{token}")]
    public async Task<PublicFormDto> GetForm(string token) => await _public.GetPublicFormAsync(token);

    [HttpPost("forms/{token}/sessions")]
    public async Task<StartSessionResponse> StartSession(string token, [FromBody] StartSessionRequest req) => await _public.StartSessionAsync(token, req);

    [HttpGet("sessions/{sessionToken}")]
    public async Task<PublicSessionStateDto> GetState(string sessionToken) => await _public.GetSessionStateAsync(sessionToken);

    [HttpPut("sessions/{sessionToken}/answers/{formQuestionId:guid}")]
    public async Task<SaveAnswerResponse> SaveAnswer(string sessionToken, Guid formQuestionId, [FromBody] SaveAnswerRequest req) =>
        await _public.SaveAnswerAsync(sessionToken, formQuestionId, req);

    [HttpPost("sessions/{sessionToken}/events")]
    public async Task<MessageResponse> LogEvents(string sessionToken, [FromBody] BatchEventsRequest req)
    {
        await _public.LogEventsAsync(sessionToken, req);
        return new MessageResponse("تم تسجيل الأحداث");
    }

    [HttpPost("sessions/{sessionToken}/heartbeat")]
    public async Task<HeartbeatResponse> Heartbeat(string sessionToken) => await _public.HeartbeatAsync(sessionToken);

    [HttpPost("sessions/{sessionToken}/submit")]
    public async Task<PublicSessionStateDto> Submit(string sessionToken) => await _public.SubmitAsync(sessionToken);

    [HttpPost("sessions/{sessionToken}/upload")]
    [RequestSizeLimit(26 * 1024 * 1024)]
    public async Task<object> Upload(string sessionToken, IFormFile file)
    {
        if (file == null || file.Length == 0) throw Application.Abstractions.AppException.BadRequest("الملف مطلوب");
        await using var ms = new MemoryStream();
        await file.CopyToAsync(ms);
        ms.Position = 0;
        return await _public.UploadAnswerFileAsync(sessionToken, ms, file.FileName, file.ContentType);
    }
}
