using Microsoft.AspNetCore.Mvc.ModelBinding;
using Microsoft.AspNetCore.Mvc.Rendering;
using Microsoft.AspNetCore.Mvc.ViewFeatures;
using Microsoft.AspNetCore.Razor.TagHelpers;

namespace BodegaNet.Ayudas;

/// <summary>
/// Une cada campo con su mensaje de error (<c>aria-describedby</c>) y lo marca
/// como inválido, para que un lector de pantalla lo anuncie al llegar a él.
/// </summary>
[HtmlTargetElement("input", Attributes = "asp-for")]
[HtmlTargetElement("select", Attributes = "asp-for")]
public sealed class CampoAccesibleTagHelper : TagHelper
{
    public override int Order => 1000;

    [HtmlAttributeName("asp-for")]
    public ModelExpression For { get; set; } = null!;

    [HtmlAttributeNotBound]
    [ViewContext]
    public ViewContext Vista { get; set; } = null!;

    public override void Process(TagHelperContext context, TagHelperOutput output)
    {
        if (Vista.ViewData.ModelState.GetFieldValidationState(For.Name) == ModelValidationState.Invalid)
        {
            output.Attributes.SetAttribute("aria-invalid", "true");
            output.Attributes.SetAttribute("aria-describedby", IdError(For.Name));
        }
    }

    public static string IdError(string campo) => TagBuilder.CreateSanitizedId(campo, "_") + "-error";
}

[HtmlTargetElement("span", Attributes = "asp-validation-for")]
public sealed class MensajeCampoTagHelper : TagHelper
{
    public override int Order => 1000;

    [HtmlAttributeName("asp-validation-for")]
    public ModelExpression For { get; set; } = null!;

    public override void Process(TagHelperContext context, TagHelperOutput output) =>
        output.Attributes.SetAttribute("id", CampoAccesibleTagHelper.IdError(For.Name));
}
