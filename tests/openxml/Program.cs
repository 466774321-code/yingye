using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Validation;

if (args.Length == 0) throw new ArgumentException("请指定一个或多个 PPTX 文件");
foreach (var filename in args) {
    using var document = PresentationDocument.Open(filename, false);
    var validator = new OpenXmlValidator(FileFormatVersions.Office2019);
    var errors = validator.Validate(document).ToList();
    Console.WriteLine($"{filename}  {document.PresentationPart?.Presentation.SlideIdList?.Count()} 页，{errors.Count} 个错误");
    if (errors.Count > 0) Environment.ExitCode = 1;
    foreach (var error in errors.Take(30)) {
        Console.Error.WriteLine($"{error.Part?.Uri} {error.Path?.XPath} {error.Description}");
    }
}
