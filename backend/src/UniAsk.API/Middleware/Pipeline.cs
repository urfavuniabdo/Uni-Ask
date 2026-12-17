using System.Security.Claims;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using UniAsk.Application.Abstractions;
using UniAsk.Infrastructure.Tenancy;

namespace UniAsk.API.Middleware;

public class ErrorHandlingMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<ErrorHandlingMiddleware> _logger;

    public ErrorHandlingMiddleware(RequestDelegate next, ILogger<ErrorHandlingMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await _next(context);
        }
        catch (AppException ex)
        {
            await WriteAsync(context, ex.StatusCode, ex.Message);
        }
        catch (UnauthorizedAccessException ex)
        {
            _logger.LogWarning(ex, "Unauthorized access attempt");
            await WriteAsync(context, 403, "ليس لديك صلاحية لهذا الإجراء");
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unhandled error on {Path}", context.Request.Path);
            await WriteAsync(context, 500, "حدث خطأ غير متوقع. حاول مرة أخرى");
        }
    }

    private static Task WriteAsync(HttpContext context, int status, string message)
    {
        if (context.Response.HasStarted) return Task.CompletedTask;
        context.Response.Clear();
        context.Response.StatusCode = status;
        context.Response.ContentType = "application/json; charset=utf-8";
        return context.Response.WriteAsJsonAsync(new { message, status });
    }
}

/// <summary>Populates tenant context from the authenticated principal and the X-Company-Id header.</summary>
public class TenantResolutionMiddleware
{
    private readonly RequestDelegate _next;

    public TenantResolutionMiddleware(RequestDelegate next) => _next = next;

    public async Task InvokeAsync(HttpContext context, TenantContext tenant)
    {
        if (context.User.Identity?.IsAuthenticated == true)
        {
            var id = context.User.FindFirstValue(ClaimTypes.NameIdentifier);
            if (Guid.TryParse(id, out var uid)) tenant.UserId = uid;
            tenant.UserName = context.User.Identity?.Name;
            tenant.IsSuperAdmin = context.User.HasClaim("superadmin", "true") || context.User.IsInRole("SuperAdmin");
            if (Guid.TryParse(context.User.FindFirstValue("rform"), out var rform)) tenant.RestrictedFormId = rform;
        }
        var header = context.Request.Headers["X-Company-Id"].FirstOrDefault();
        if (Guid.TryParse(header, out var companyId)) tenant.CompanyId = companyId;
        tenant.IpAddress = context.Connection.RemoteIpAddress?.ToString();
        await _next(context);
    }
}

/// <summary>Runs FluentValidation validators for action arguments and returns a consistent 400 payload.</summary>
public class ValidationFilter : IAsyncActionFilter
{
    public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        foreach (var arg in context.ActionArguments.Values.Where(v => v != null))
        {
            var validatorType = typeof(IValidator<>).MakeGenericType(arg!.GetType());
            if (context.HttpContext.RequestServices.GetService(validatorType) is not IValidator validator) continue;
            var validationContext = new ValidationContext<object>(arg);
            var result = await validator.ValidateAsync(validationContext, context.HttpContext.RequestAborted);
            if (!result.IsValid)
            {
                var errors = result.Errors.Select(e => new { field = e.PropertyName, message = e.ErrorMessage }).ToArray();
                context.Result = new BadRequestObjectResult(new { message = string.Join(" | ", result.Errors.Select(e => e.ErrorMessage).Distinct()), errors });
                return;
            }
        }
        await next();
    }
}
