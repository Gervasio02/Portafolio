using System.Collections.Concurrent;
using System.Diagnostics;
using Modernizador.Comparador;
using Modernizador.Cuotas;
using Modernizador.Grabador;

namespace Modernizador.Web;

/// <param name="Tiempo">Lo que tardó el cálculo, sin contar la espera.</param>
internal sealed record Calculo(Resultado Resultado, TimeSpan Tiempo);

internal sealed class MotorOcupadoException() : Exception("El motor antiguo está atendiendo otros cálculos.");

/// <summary>
/// Los dos motores detrás de una sola puerta. El antiguo guarda sus ajustes en un objeto compartido
/// (regla R22 del diagnóstico), así que atiende un cálculo a la vez; el nuevo no guarda nada.
/// </summary>
internal sealed class Motores : IDisposable
{
    private const int MaximoGuardado = 500;

    private readonly Limites _limites;
    private readonly SemaphoreSlim _turno = new(1);
    private readonly ConcurrentDictionary<(string? Error, Credito Credito), Calculo> _calculados = new();
    private readonly MotorNuevo _nuevo;
    private readonly MotorOpenCbs _antiguo;
    private readonly Dictionary<string, MotorOpenCbs> _conError;
    private int _enEspera;

    public Motores(Limites limites)
    {
        _limites = limites;
        _nuevo = new(new(MotorAntiguo.Feriados.Select(DateOnly.FromDateTime)));
        _antiguo = new();
        _conError = ErroresPreparados.Lista.ToDictionary(error => error.Id, error => new MotorOpenCbs(error.Alterar));
        // La primera llamada compila el código y tardaría más que las siguientes.
        foreach (var tipo in Enum.GetValues<TipoDeCredito>())
        {
            var credito = Ejemplos.Base with { Tipo = tipo };
            _antiguo.Calcular(credito);
            _nuevo.Calcular(credito);
        }
    }

    public Calculo Nuevo(Credito credito) => Medir(_nuevo, credito);

    public Task<Calculo> Antiguo(Credito credito, CancellationToken cancelacion) => EnTurno(null, _antiguo, credito, cancelacion);

    /// <summary>Una migración con un error preparado: el motor antiguo con una sola pieza cambiada.</summary>
    public Task<Calculo> ConError(string error, Credito credito, CancellationToken cancelacion) => EnTurno(error, _conError[error], credito, cancelacion);

    // Lo guardado depende solo del crédito calculado: dos visitantes con el mismo crédito reciben lo mismo.
    private async Task<Calculo> EnTurno(string? error, MotorOpenCbs motor, Credito credito, CancellationToken cancelacion)
    {
        if (_calculados.TryGetValue((error, credito), out var guardado))
            return guardado;

        if (Interlocked.Increment(ref _enEspera) > _limites.EnEspera + 1)
        {
            Interlocked.Decrement(ref _enEspera);
            throw new MotorOcupadoException();
        }
        try
        {
            if (!await _turno.WaitAsync(TimeSpan.FromSeconds(_limites.SegundosDeEspera), cancelacion))
                throw new MotorOcupadoException();
            try
            {
                var calculo = await Task.Run(() => Medir(motor, credito), CancellationToken.None);
                if (_calculados.Count >= MaximoGuardado)
                    _calculados.Clear();
                _calculados[(error, credito)] = calculo;
                return calculo;
            }
            finally
            {
                _turno.Release();
            }
        }
        finally
        {
            Interlocked.Decrement(ref _enEspera);
        }
    }

    private static Calculo Medir(IMotor motor, Credito credito)
    {
        var reloj = Stopwatch.StartNew();
        var resultado = motor.Calcular(credito);
        return new(resultado, reloj.Elapsed);
    }

    public void Dispose() => _turno.Dispose();
}
