using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using UniAsk.Application.Dtos;
using UniAsk.Infrastructure.Services;

namespace UniAsk.API.Controllers;

[Route("api/auth")]
public class AuthController : ApiBase
{
    private readonly AuthService _auth;

    public AuthController(AuthService auth) => _auth = auth;

    [HttpPost("login")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    public async Task<AuthResponse> Login([FromBody] LoginRequest req) => await _auth.LoginAsync(req);

    [HttpPost("refresh")]
    [AllowAnonymous]
    public async Task<AuthResponse> Refresh([FromBody] RefreshRequest req) => await _auth.RefreshAsync(req.RefreshToken);

    [HttpPost("logout")]
    public async Task<MessageResponse> Logout([FromBody] RefreshRequest req)
    {
        await _auth.LogoutAsync(req.RefreshToken);
        return new MessageResponse("تم تسجيل الخروج");
    }

    [HttpGet("me")]
    public async Task<UserInfoDto> Me() => await _auth.GetMeAsync(CurrentUserId, Tenant.CompanyId);
}
