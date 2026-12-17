using FluentValidation;
using UniAsk.Application.Dtos;
using UniAsk.Domain;

namespace UniAsk.Application.Validation;

public class LoginRequestValidator : AbstractValidator<LoginRequest>
{
    public LoginRequestValidator()
    {
        // Accepts either an email address or a short username (per-form viewer accounts).
        RuleFor(x => x.Email).NotEmpty().WithMessage("البريد الإلكتروني أو اسم المستخدم مطلوب").MaximumLength(200);
        RuleFor(x => x.Password).NotEmpty().WithMessage("كلمة المرور مطلوبة").MinimumLength(6).WithMessage("كلمة المرور قصيرة جدًا");
    }
}

public class CompanyUpsertRequestValidator : AbstractValidator<CompanyUpsertRequest>
{
    public CompanyUpsertRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().WithMessage("اسم الشركة مطلوب").MinimumLength(2).MaximumLength(200);
        RuleFor(x => x.Code).NotEmpty().WithMessage("كود الشركة مطلوب").Matches("^[A-Za-z0-9_-]{2,50}$").WithMessage("الكود يسمح بالحروف الإنجليزية والأرقام فقط");
        RuleFor(x => x.ContactEmail).EmailAddress().When(x => !string.IsNullOrWhiteSpace(x.ContactEmail)).WithMessage("بريد التواصل غير صالح");
        RuleFor(x => x.PrimaryColor).Matches("^#[0-9a-fA-F]{6}$").When(x => !string.IsNullOrWhiteSpace(x.PrimaryColor)).WithMessage("لون غير صالح");
        RuleFor(x => x.SecondaryColor).Matches("^#[0-9a-fA-F]{6}$").When(x => !string.IsNullOrWhiteSpace(x.SecondaryColor)).WithMessage("لون غير صالح");
    }
}

public class CategoryUpsertRequestValidator : AbstractValidator<CategoryUpsertRequest>
{
    public CategoryUpsertRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().WithMessage("اسم التصنيف مطلوب").MinimumLength(2).MaximumLength(150);
        RuleFor(x => x.Weight).GreaterThan(0).WithMessage("الأهمية التحليلية يجب أن تكون أكبر من صفر").LessThanOrEqualTo(100);
        RuleFor(x => x.Color).Matches("^#[0-9a-fA-F]{6}$").When(x => !string.IsNullOrWhiteSpace(x.Color)).WithMessage("لون غير صالح");
    }
}

public class DepartmentUpsertRequestValidator : AbstractValidator<DepartmentUpsertRequest>
{
    public DepartmentUpsertRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().WithMessage("اسم القسم مطلوب").MaximumLength(150);
    }
}

public class QuestionUpsertRequestValidator : AbstractValidator<QuestionUpsertRequest>
{
    public QuestionUpsertRequestValidator()
    {
        RuleFor(x => x.Title).NotEmpty().WithMessage("نص السؤال مطلوب").MinimumLength(2).MaximumLength(1000);
        RuleFor(x => x.Type).NotEmpty().Must(t => Enum.TryParse<QuestionType>(t, true, out _)).WithMessage("نوع السؤال غير صالح");
        RuleFor(x => x.Options).Must(o => o == null || o.Length <= 200).WithMessage("عدد الخيارات كبير جدًا");
    }
}

public class FormBuilderSaveRequestValidator : AbstractValidator<FormBuilderSaveRequest>
{
    public FormBuilderSaveRequestValidator()
    {
        RuleFor(x => x.Title).NotEmpty().WithMessage("عنوان النموذج مطلوب").MinimumLength(2).MaximumLength(300);
        RuleFor(x => x.Type).Must(t => Enum.TryParse<FormType>(t, true, out _)).WithMessage("نوع النموذج غير صالح");
        RuleFor(x => x.Questions).NotNull();
        RuleFor(x => x.TotalTimeLimitMinutes).LessThanOrEqualTo(1440).When(x => x.TotalTimeLimitMinutes != null);
        RuleFor(x => x.PerQuestionTimeLimitSeconds).LessThanOrEqualTo(3600).When(x => x.PerQuestionTimeLimitSeconds != null);
        RuleFor(x => x.NegativePerWrong).GreaterThanOrEqualTo(0);
        RuleFor(x => x.PassingPercentage).InclusiveBetween(0, 100).When(x => x.PassingPercentage != null);
    }
}

public class StartSessionRequestValidator : AbstractValidator<StartSessionRequest>
{
    public StartSessionRequestValidator()
    {
        RuleFor(x => x.Email).EmailAddress().When(x => !string.IsNullOrWhiteSpace(x.Email)).WithMessage("بريد إلكتروني غير صالح");
        RuleFor(x => x.FullName).MaximumLength(200);
        RuleFor(x => x.Phone).MaximumLength(40);
    }
}

public class UserUpsertRequestValidator : AbstractValidator<UserUpsertRequest>
{
    public UserUpsertRequestValidator()
    {
        RuleFor(x => x.Email).NotEmpty().EmailAddress().WithMessage("بريد إلكتروني غير صالح");
        RuleFor(x => x.FullName).NotEmpty().WithMessage("الاسم الكامل مطلوب").MaximumLength(200);
        RuleFor(x => x.Password).MinimumLength(8).When(x => !string.IsNullOrEmpty(x.Password)).WithMessage("كلمة المرور يجب أن تكون 8 أحرف على الأقل");
    }
}
