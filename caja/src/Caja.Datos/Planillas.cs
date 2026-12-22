using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Xml;
using Caja.Dominio;

namespace Caja.Datos;

/// <summary>Una hoja simple: filas de texto o números enteros. Sirve para CSV y Excel sin librerías externas.</summary>
public sealed record Hoja(string Nombre, IReadOnlyList<string> Titulos, IReadOnlyList<IReadOnlyList<object?>> Filas);

public static class Planillas
{
    private const long MaximoDescomprimido = 60L * 1024 * 1024;
    public const int MaximoFilas = 50_000;
    private const int MaximoCelda = 1_000;
    private const string EspacioHoja = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    private const string EspacioRelaciones = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

    public static void Guardar(string ruta, Hoja hoja)
    {
        // Se escribe aparte y se renombra: si falla a la mitad no queda un archivo a medias.
        var temporal = ruta + ".parcial";
        try
        {
            if (Path.GetExtension(ruta).Equals(".xlsx", StringComparison.OrdinalIgnoreCase)) GuardarXlsx(temporal, hoja);
            else File.WriteAllText(temporal, ACsv(hoja), new UTF8Encoding(encoderShouldEmitUTF8Identifier: true));
            File.Move(temporal, ruta, overwrite: true);
        }
        finally { File.Delete(temporal); }
    }

    public static List<string[]> Leer(string ruta)
    {
        if (new FileInfo(ruta).Length > MaximoDescomprimido) throw new ReglaException("El archivo es demasiado grande.");
        var filas = Path.GetExtension(ruta).ToLowerInvariant() switch
        {
            ".xlsx" => LeerXlsx(ruta),
            ".csv" or ".txt" => LeerCsv(LeerTexto(ruta)),
            _ => throw new ReglaException("Usa un archivo de Excel (.xlsx) o CSV. Si tienes un .xls antiguo, ábrelo y guárdalo como .xlsx."),
        };
        filas = [.. filas.Where(f => f.Any(c => !string.IsNullOrWhiteSpace(c)))];
        if (filas.Any(f => f.Any(c => c.Length > MaximoCelda))) throw new ReglaException("El archivo tiene celdas con textos demasiado largos. Revisa que sea la planilla de productos.");
        return filas.Count <= MaximoFilas ? filas : throw new ReglaException($"El archivo tiene más de {MaximoFilas:#,0} filas. Divídelo en partes.");
    }

    // ---------- CSV ----------

    /// <summary>Separado por punto y coma, como lo espera Excel en Chile.</summary>
    internal static string ACsv(Hoja hoja)
    {
        var sb = new StringBuilder().AppendJoin(';', hoja.Titulos.Select(t => Celda(t))).Append("\r\n");
        foreach (var fila in hoja.Filas) sb.AppendJoin(';', fila.Select(Celda)).Append("\r\n");
        return sb.ToString();
    }

    private static string Celda(object? valor)
    {
        if (valor is null) return "";
        if (valor is long or int) return Convert.ToString(valor, CultureInfo.InvariantCulture)!;
        if (valor is decimal d) return d.ToString("0.###", CultureInfo.InvariantCulture).Replace('.', ',');
        var texto = valor.ToString()!;
        // Un texto que parte con estos signos se ejecutaría como fórmula al abrirlo en Excel.
        if (texto.Length > 0 && "=+-@\t\r".Contains(texto[0])) texto = "'" + texto;
        return texto.IndexOfAny([';', '"', '\n', '\r', ',']) >= 0 ? $"\"{texto.Replace("\"", "\"\"")}\"" : texto;
    }

    /// <summary>UTF-8 si el archivo es válido en UTF-8; si no, la codificación clásica de Excel en español.</summary>
    private static string LeerTexto(string ruta)
    {
        var bytes = File.ReadAllBytes(ruta);
        try { return new UTF8Encoding(false, throwOnInvalidBytes: true).GetString(bytes).TrimStart('\ufeff'); }
        catch (DecoderFallbackException) { return Encoding.Latin1.GetString(bytes); }
    }

    internal static List<string[]> LeerCsv(string texto)
    {
        var primera = texto.Split('\n', 2)[0];
        var separador = new[] { ';', '\t', ',' }.MaxBy(s => primera.Count(c => c == s));
        var filas = new List<string[]>();
        var fila = new List<string>();
        var celda = new StringBuilder();
        var entreComillas = false;
        for (var i = 0; i < texto.Length; i++)
        {
            var c = texto[i];
            if (entreComillas)
            {
                if (c != '"') celda.Append(c);
                else if (i + 1 < texto.Length && texto[i + 1] == '"') { celda.Append('"'); i++; }
                else entreComillas = false;
            }
            else if (c == '"' && celda.Length == 0) entreComillas = true;
            else if (c == separador) { fila.Add(Limpia(celda)); }
            else if (c == '\n') { fila.Add(Limpia(celda)); filas.Add([.. fila]); fila.Clear(); }
            else if (c != '\r') celda.Append(c);
        }
        if (celda.Length > 0 || fila.Count > 0) { fila.Add(Limpia(celda)); filas.Add([.. fila]); }
        return filas;

        static string Limpia(StringBuilder sb)
        {
            var valor = sb.ToString().Trim();
            sb.Clear();
            return valor.Length > 1 && valor[0] == '\'' && "=+-@".Contains(valor[1]) ? valor[1..] : valor;
        }
    }

    // ---------- Excel ----------

    private static void GuardarXlsx(string ruta, Hoja hoja)
    {
        using var zip = new ZipArchive(File.Create(ruta), ZipArchiveMode.Create);
        Parte("[Content_Types].xml", """
            <?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>
            """);
        Parte("_rels/.rels", $"""
            <?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="{EspacioRelaciones}/officeDocument" Target="xl/workbook.xml"/></Relationships>
            """);
        Parte("xl/_rels/workbook.xml.rels", $"""
            <?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="{EspacioRelaciones}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="{EspacioRelaciones}/styles" Target="styles.xml"/></Relationships>
            """);
        Parte("xl/workbook.xml", $"""
            <?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="{EspacioHoja}" xmlns:r="{EspacioRelaciones}"><sheets><sheet name="{System.Security.SecurityElement.Escape(hoja.Nombre)}" sheetId="1" r:id="rId1"/></sheets></workbook>
            """);
        Parte("xl/styles.xml", $"""
            <?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="{EspacioHoja}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/><xf xfId="0" numFmtId="3" applyNumberFormat="1"/></cellXfs></styleSheet>
            """);

        using var x = XmlWriter.Create(zip.CreateEntry("xl/worksheets/sheet1.xml").Open(), new XmlWriterSettings { Encoding = new UTF8Encoding(false) });
        x.WriteStartElement("worksheet", EspacioHoja);
        x.WriteStartElement("cols");
        for (var i = 0; i < hoja.Titulos.Count; i++)
        {
            x.WriteStartElement("col");
            x.WriteAttributeString("min", $"{i + 1}");
            x.WriteAttributeString("max", $"{i + 1}");
            x.WriteAttributeString("width", i == 0 ? "36" : "16");
            x.WriteAttributeString("customWidth", "1");
            x.WriteEndElement();
        }
        x.WriteEndElement();
        x.WriteStartElement("sheetData");
        Fila(hoja.Titulos, estilo: 1);
        foreach (var fila in hoja.Filas) Fila(fila, estilo: 0);
        x.WriteEndElement();
        x.WriteEndElement();

        void Fila(IEnumerable<object?> celdas, int estilo)
        {
            x.WriteStartElement("row");
            foreach (var valor in celdas)
            {
                x.WriteStartElement("c");
                if (valor is long or int)
                {
                    x.WriteAttributeString("s", "2");
                    x.WriteElementString("v", Convert.ToString(valor, CultureInfo.InvariantCulture));
                }
                else if (valor is decimal d) x.WriteElementString("v", d.ToString("0.###", CultureInfo.InvariantCulture));
                else if (valor is not null)
                {
                    if (estilo != 0) x.WriteAttributeString("s", $"{estilo}");
                    x.WriteAttributeString("t", "inlineStr");
                    x.WriteStartElement("is");
                    x.WriteElementString("t", new string([.. valor.ToString()!.Where(XmlConvert.IsXmlChar)]));
                    x.WriteEndElement();
                }
                x.WriteEndElement();
            }
            x.WriteEndElement();
        }

        void Parte(string nombre, string contenido)
        {
            using var salida = new StreamWriter(zip.CreateEntry(nombre).Open(), new UTF8Encoding(false));
            salida.Write(contenido);
        }
    }

    private static List<string[]> LeerXlsx(string ruta)
    {
        try
        {
            using var zip = ZipFile.OpenRead(ruta);
            if (zip.Entries.Sum(e => e.Length) > MaximoDescomprimido) throw new ReglaException("El archivo es demasiado grande.");
            var hoja = zip.Entries.Where(e => e.FullName.StartsWith("xl/worksheets/", StringComparison.OrdinalIgnoreCase) && e.FullName.EndsWith(".xml", StringComparison.OrdinalIgnoreCase))
                .OrderBy(e => e.FullName.Length).ThenBy(e => e.FullName, StringComparer.Ordinal).FirstOrDefault()
                ?? throw new ReglaException("El archivo de Excel no tiene hojas.");
            var compartidos = zip.GetEntry("xl/sharedStrings.xml") is { } s ? Compartidos(s) : [];
            return LeerHoja(hoja, compartidos);
        }
        catch (Exception ex) when (ex is InvalidDataException or XmlException)
        {
            throw new ReglaException("No se pudo leer el archivo de Excel. Ábrelo en Excel, guárdalo de nuevo y vuelve a intentarlo.");
        }
    }

    private static XmlReader Xml(ZipArchiveEntry entrada) => XmlReader.Create(new Tope(entrada.Open(), MaximoDescomprimido),
        new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null, CloseInput = true });

    private static List<string> Compartidos(ZipArchiveEntry entrada)
    {
        var salida = new List<string>();
        using var x = Xml(entrada);
        var texto = new StringBuilder();
        var fonetico = false;
        while (x.Read())
        {
            if (x.NodeType == XmlNodeType.Element && x.LocalName == "si") { texto.Clear(); if (x.IsEmptyElement) salida.Add(""); }
            else if (x.LocalName == "rPh") fonetico = x.NodeType == XmlNodeType.Element && !x.IsEmptyElement;
            else if (x.NodeType is XmlNodeType.Text or XmlNodeType.SignificantWhitespace && !fonetico) texto.Append(x.Value);
            else if (x.NodeType == XmlNodeType.EndElement && x.LocalName == "si") salida.Add(texto.ToString());
        }
        return salida;
    }

    private static List<string[]> LeerHoja(ZipArchiveEntry entrada, List<string> compartidos)
    {
        var filas = new List<string[]>();
        var fila = new SortedDictionary<int, string>();
        var columna = -1;
        var tipo = "";
        var valor = new StringBuilder();
        var leyendo = false;
        using var x = Xml(entrada);
        while (x.Read())
        {
            if (x.NodeType == XmlNodeType.Element)
            {
                switch (x.LocalName)
                {
                    case "row": fila.Clear(); columna = -1; break;
                    case "c":
                        columna = x.GetAttribute("r") is { } referencia ? Columna(referencia) : columna + 1;
                        tipo = x.GetAttribute("t") ?? "";
                        valor.Clear();
                        break;
                    case "v" or "t": leyendo = !x.IsEmptyElement; break;
                }
            }
            else if (leyendo && x.NodeType is XmlNodeType.Text or XmlNodeType.SignificantWhitespace) valor.Append(x.Value);
            else if (x.NodeType == XmlNodeType.EndElement)
            {
                switch (x.LocalName)
                {
                    case "v" or "t": leyendo = false; break;
                    case "c": if (columna is >= 0 and < 100) fila[columna] = Interpretar(valor.ToString(), tipo, compartidos); break;
                    case "row":
                        if (fila.Count == 0) break;
                        filas.Add([.. Enumerable.Range(0, fila.Keys.Last() + 1).Select(i => fila.GetValueOrDefault(i, "").Trim())]);
                        if (filas.Count > MaximoFilas + 1) return filas;
                        break;
                }
            }
        }
        return filas;
    }

    private static string Interpretar(string valor, string tipo, List<string> compartidos)
    {
        if (tipo == "s") return int.TryParse(valor, out var i) && i >= 0 && i < compartidos.Count ? compartidos[i] : "";
        if (tipo is "str" or "inlineStr" or "b" or "e") return valor;
        // Excel guarda los códigos de barras como 7.80123E+12: se vuelven a escribir completos.
        return decimal.TryParse(valor, NumberStyles.Float, CultureInfo.InvariantCulture, out var n)
            ? Math.Round(n, 3).ToString("0.###", CultureInfo.InvariantCulture).Replace('.', ',') : valor;
    }

    private static int Columna(string referencia) =>
        referencia.TakeWhile(char.IsAsciiLetter).Take(3).Aggregate(0, (a, c) => a * 26 + (char.ToUpperInvariant(c) - 'A' + 1)) - 1;

    /// <summary>Corta la lectura si un zip declara menos de lo que trae.</summary>
    private sealed class Tope(Stream interno, long maximo) : Stream
    {
        private long _leidos;
        public override int Read(byte[] buffer, int offset, int count)
        {
            var n = interno.Read(buffer, offset, count);
            _leidos += n;
            return _leidos <= maximo ? n : throw new InvalidDataException();
        }
        protected override void Dispose(bool disposing) { if (disposing) interno.Dispose(); base.Dispose(disposing); }
        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => throw new NotSupportedException();
        public override long Position { get => _leidos; set => throw new NotSupportedException(); }
        public override void Flush() { }
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }
}
