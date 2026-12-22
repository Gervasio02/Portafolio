namespace BodegaNet.Dominio;

/// <summary>Error de negocio con un mensaje que se puede mostrar tal cual.</summary>
public class ReglaInventarioException(string mensaje) : Exception(mensaje);

public sealed class StockInsuficienteException(string producto, string bodega, int disponible, int solicitado)
    : ReglaInventarioException(
        $"Stock insuficiente de {producto} en {bodega}: hay {disponible} y se pidieron {solicitado}.")
{
    public int Disponible { get; } = disponible;
}

public sealed class NoEncontradoException(string mensaje) : ReglaInventarioException(mensaje);

/// <summary>Error de negocio que corresponde a un campo concreto del formulario.</summary>
public sealed class ReglaCampoException(string campo, string mensaje) : ReglaInventarioException(mensaje)
{
    public string Campo { get; } = campo;
}

/// <summary>El mismo envío ya se había guardado (doble clic o reintento).</summary>
public sealed class OperacionRepetidaException()
    : ReglaInventarioException("Este movimiento ya estaba registrado y no se duplicó.");

/// <summary>El saldo cambió entre que se contó y se envió el conteo.</summary>
public sealed class SaldoCambioException(int visto, int actual)
    : ReglaInventarioException(
        $"Mientras contabas, el saldo cambió de {visto} a {actual} por otro movimiento. Revisa el conteo y vuelve a enviarlo.")
{
    public int Actual { get; } = actual;
}

/// <summary>Se agotaron los reintentos porque otra operación cambió el mismo saldo.</summary>
public sealed class ConflictoConcurrenciaException()
    : ReglaInventarioException("Otra operación modificó el mismo stock al mismo tiempo. Intenta de nuevo.");
