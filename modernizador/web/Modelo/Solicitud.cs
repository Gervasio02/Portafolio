using System.Globalization;
using System.Text.RegularExpressions;
using Modernizador.Cuotas;

namespace Modernizador.Web;

/// <summary>
/// El formulario de crédito, leído de la dirección de la página: así no se guarda nada en el servidor.
/// Aquí solo se revisa que los datos se entiendan y quepan en la demostración. Los créditos sin sentido pasan,
/// porque lo que se quiere ver es qué hace cada motor con ellos.
/// </summary>
internal sealed partial class Solicitud
{
    private static readonly string[] Casillas = ["cobra", "real", "decimales"];

    private readonly Dictionary<string, string> _valores;
    private readonly Dictionary<string, string> _errores = [];

    private Solicitud(Dictionary<string, string> valores) => _valores = valores;

    public Ejemplo? Ejemplo { get; private init; }

    /// <summary>Null si hay errores.</summary>
    public Credito? Credito { get; private set; }

    public IReadOnlyDictionary<string, string> Errores => _errores;

    public string this[string campo] => _valores.GetValueOrDefault(campo, "");

    public static Solicitud Leer(IQueryCollection consulta, Limites limites, string ejemploInicial = "seis-cuotas")
    {
        var pedido = consulta["ejemplo"].ToString();
        var ejemplo = Ejemplos.Lista.FirstOrDefault(opcion => opcion.Id == pedido) ?? Ejemplos.Lista.First(opcion => opcion.Id == ejemploInicial);
        var valores = Escribir(ejemplo.Credito);
        if (!consulta.Keys.Any(valores.ContainsKey))
            return new(valores) { Ejemplo = ejemplo, Credito = ejemplo.Credito };

        // El formulario manda todos los campos menos las casillas apagadas. Lo que falte en una dirección escrita a mano sale del ejemplo.
        foreach (var casilla in Casillas)
            valores.Remove(casilla);
        foreach (var (campo, valor) in consulta)
            if (valores.ContainsKey(campo) || Casillas.Contains(campo))
                valores[campo] = valor.ToString().Trim();
        var solicitud = new Solicitud(valores);
        solicitud.Validar(limites);
        return solicitud;
    }

    private void Validar(Limites limites)
    {
        var monto = Numero("monto", 0, limites.Monto, $"Escribe un monto entre 0 y {Textos.Monto(limites.Monto)}.");
        var tasa = Numero("tasa", -limites.Tasa, limites.Tasa, $"Escribe una tasa anual de hasta {Textos.Monto(limites.Tasa)}\u00a0%.");
        var cuotas = (int)Numero("cuotas", 0, limites.Cuotas, $"Escribe un número de cuotas entre 0 y {limites.Cuotas}.", entero: true);
        var gracia = (int)Numero("gracia", 0, limites.Cuotas, $"Escribe cuántas cuotas de gracia, entre 0 y {limites.Cuotas}.", entero: true);
        var entrega = Fecha("entrega");
        var primera = Fecha("primera");
        var periodo = Opcion("cada", Textos.Periodos);
        var credito = new Credito
        {
            Tipo = Opcion("tipo", Textos.Tipos),
            Monto = monto,
            TasaAnual = tasa,
            Cuotas = cuotas,
            Entrega = entrega,
            PrimerVencimiento = primera,
            Meses = periodo.Meses,
            Dias = periodo.Dias,
            BaseDias = Opcion("base", Textos.Bases),
            Gracia = gracia,
            InteresEnGracia = _valores.ContainsKey("cobra"),
            PrimerInteresReal = _valores.ContainsKey("real"),
            DiaInhabil = Opcion("inhabil", Textos.DiasInhabiles),
            Ajuste = Opcion("ajuste", Textos.Ajustes),
            Decimales = _valores.ContainsKey("decimales"),
        };
        Credito = _errores.Count == 0 ? credito : null;
    }

    private decimal Numero(string campo, decimal minimo, decimal maximo, string mensaje, bool entero = false)
    {
        var texto = this[campo].Replace(" ", "");
        // «1.000.000» son miles; en cualquier otro caso, el punto y la coma separan decimales.
        texto = ConMiles().IsMatch(texto) ? texto.Replace(".", "").Replace(',', '.') : texto.Replace(',', '.');
        if (decimal.TryParse(texto, NumberStyles.AllowLeadingSign | NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out var numero)
            && numero >= minimo && numero <= maximo && decimal.Round(numero, entero ? 0 : 4) == numero)
            return numero;
        _errores[campo] = mensaje;
        return 0;
    }

    private DateOnly Fecha(string campo)
    {
        if (DateOnly.TryParseExact(this[campo], "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var fecha) && fecha.Year is >= 2000 and <= 2060)
            return fecha;
        _errores[campo] = "Elige una fecha entre los años 2000 y 2060.";
        return default;
    }

    private T Opcion<T>(string campo, IReadOnlyList<(string Clave, string Nombre, T Valor)> opciones)
    {
        foreach (var (clave, _, valor) in opciones)
            if (clave == this[campo])
                return valor;
        _errores[campo] = "Elige una opción de la lista.";
        return default!;
    }

    private static Dictionary<string, string> Escribir(Credito credito)
    {
        var valores = new Dictionary<string, string>
        {
            ["tipo"] = Textos.Tipos.First(opcion => opcion.Valor == credito.Tipo).Clave,
            ["monto"] = Textos.Monto(credito.Monto),
            ["tasa"] = Textos.Monto(credito.TasaAnual),
            ["cuotas"] = credito.Cuotas.ToString(CultureInfo.InvariantCulture),
            ["entrega"] = credito.Entrega.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            ["primera"] = credito.PrimerVencimiento.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            ["cada"] = Textos.Periodos.First(opcion => opcion.Valor == (credito.Meses, credito.Dias)).Clave,
            ["base"] = Textos.Bases.First(opcion => opcion.Valor == credito.BaseDias).Clave,
            ["gracia"] = credito.Gracia.ToString(CultureInfo.InvariantCulture),
            ["inhabil"] = Textos.DiasInhabiles.First(opcion => opcion.Valor == credito.DiaInhabil).Clave,
            ["ajuste"] = Textos.Ajustes.First(opcion => opcion.Valor == credito.Ajuste).Clave,
        };
        if (credito.InteresEnGracia)
            valores["cobra"] = "si";
        if (credito.PrimerInteresReal)
            valores["real"] = "si";
        if (credito.Decimales)
            valores["decimales"] = "si";
        return valores;
    }

    [GeneratedRegex(@"^-?\d{1,3}(\.\d{3})+(,\d+)?$")]
    private static partial Regex ConMiles();
}
