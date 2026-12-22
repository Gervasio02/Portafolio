using Caja.Dominio;
using Microsoft.Data.Sqlite;

namespace Caja.Datos;

/// <summary>Permisos revisados contra la base dentro de cada operación, no solo escondiendo botones.</summary>
internal static class Acceso
{
    public static void Exigir(SqliteConnection cn, Operador quien, Permiso permiso)
    {
        if (RolDe(cn, quien.UsuarioId) is not { } rol)
            throw new ReglaException("Este usuario ya no está activo. Entra de nuevo con otro usuario.");
        if (Permisos.Tiene(rol, permiso) || Autorizo(cn, quien, permiso)) return;
        throw new FaltaPermisoException(permiso, $"{Permisos.Explicar(permiso)} necesita el PIN del dueño.");
    }

    /// <summary>Lo mismo que <see cref="Exigir"/>, para cuando la falta de permiso solo oculta un dato.</summary>
    public static bool Puede(SqliteConnection cn, Operador quien, Permiso permiso) =>
        RolDe(cn, quien.UsuarioId) is { } rol && (Permisos.Tiene(rol, permiso) || Autorizo(cn, quien, permiso));

    private static bool Autorizo(SqliteConnection cn, Operador quien, Permiso permiso) =>
        quien.TieneAutorizado(permiso) && RolDe(cn, quien.AutorizadoPor!.Value) == Rol.Dueno;

    private static Rol? RolDe(SqliteConnection cn, long id) =>
        cn.Escalar<string>("SELECT rol FROM usuarios WHERE id = $id AND activo = 1", ("id", id)) is { } rol ? Enum.Parse<Rol>(rol) : null;

    public static void Anotar(SqliteConnection cn, DateTime ahora, Operador? quien, string accion, string detalle) =>
        cn.Ejecutar("INSERT INTO acciones (fecha, usuario_id, autorizo_id, accion, detalle) VALUES ($f, $u, $a, $accion, $detalle)",
            ("f", ahora), ("u", quien?.UsuarioId), ("a", quien?.AutorizadoPor), ("accion", accion), ("detalle", detalle));
}

public sealed class ServicioUsuarios(BaseDatos bd, int iteraciones = ClaveGuardada.IteracionesActuales)
{
    public bool HayDueno() => bd.Leer(cn => cn.Escalar<long>("SELECT count(*) FROM usuarios WHERE rol = 'Dueno' AND activo = 1") > 0);

    public IReadOnlyList<Usuario> Listar() => bd.Leer(cn =>
        cn.Consultar("SELECT id, nombre, rol, activo FROM usuarios WHERE activo = 1 ORDER BY rol DESC, nombre", LeerUsuario));

    private static Usuario LeerUsuario(Fila f) => new(f.Largo("id"), f.Texto("nombre"), f.Enumerado<Rol>("rol"), f.Si("activo"));

    /// <summary>
    /// Rol y PIN de los perfiles ficticios, para mostrarlos en la entrada. Vacío en un negocio real: la marca la pone solo
    /// <see cref="Demostracion"/> al crear sus datos, y quien cambia su PIN sale de la lista.
    /// </summary>
    public IReadOnlyList<PerfilDemo> PerfilesDemo() => bd.Leer(cn =>
    {
        var ids = IdsDemo(cn);
        return ids.Count == 0 ? [] : cn.Consultar("SELECT id, nombre, rol, activo FROM usuarios WHERE activo = 1", LeerUsuario)
            .Where(u => ids.Contains(u.Id)).Select(u => Demostracion.Perfil(u.Id, u.Rol)).ToList();
    });

    public bool EsDemostracion() => bd.Leer(cn => ServicioAjustes.Leer(cn, ServicioAjustes.PerfilesDemo)) is not null;

    internal void MarcarDemostracion(params long[] ids) => bd.Escribir(cn => ServicioAjustes.Guardar(cn, ServicioAjustes.PerfilesDemo, string.Join(',', ids)));

    private static List<long> IdsDemo(SqliteConnection cn) =>
        [.. (ServicioAjustes.Leer(cn, ServicioAjustes.PerfilesDemo) ?? "").Split(',').Select(t => long.TryParse(t, out var id) ? id : 0).Where(id => id > 0)];

    /// <summary>Primer uso: crea al dueño y devuelve el código de recuperación, que se muestra una sola vez.</summary>
    public (Usuario Dueno, string Codigo) CrearPrimerDueno(string nombre, string pin)
    {
        nombre = ValidarNombre(nombre);
        Pin.Validar(pin);
        var clave = ClaveGuardada.Crear(pin, iteraciones);
        var codigo = CodigoRecuperacion.Nuevo();
        var claveCodigo = ClaveGuardada.Crear(CodigoRecuperacion.Normalizar(codigo), iteraciones);
        return bd.Escribir(cn =>
        {
            if (cn.Escalar<long>("SELECT count(*) FROM usuarios") > 0)
                throw new ReglaException("Este negocio ya tiene dueño. Entra con su PIN.");
            var id = Insertar(cn, nombre, Rol.Dueno, clave);
            GuardarCodigo(cn, claveCodigo);
            Acceso.Anotar(cn, bd.Ahora, new Operador(id), "Inicio", "Se creó el negocio y su dueño");
            return (new Usuario(id, nombre, Rol.Dueno, true), codigo);
        });
    }

    public Usuario Crear(Operador quien, string nombre, Rol rol, string pin)
    {
        nombre = ValidarNombre(nombre);
        Pin.Validar(pin);
        var clave = ClaveGuardada.Crear(pin, iteraciones);
        return bd.Escribir(cn =>
        {
            Acceso.Exigir(cn, quien, Permiso.Configurar);
            if (cn.Escalar<long>("SELECT count(*) FROM usuarios WHERE activo = 1 AND nombre = $n", ("n", nombre)) > 0)
                throw new ReglaException($"Ya hay alguien llamado {nombre}. Usa otro nombre, por ejemplo con el apellido.");
            var id = Insertar(cn, nombre, rol, clave);
            Acceso.Anotar(cn, bd.Ahora, quien, "Usuario nuevo", $"Usuario {id} como {rol}");
            return new Usuario(id, nombre, rol, true);
        });
    }

    public void CambiarPin(Operador quien, long usuarioId, string pin)
    {
        Pin.Validar(pin);
        var clave = ClaveGuardada.Crear(pin, iteraciones);
        bd.Escribir(cn =>
        {
            Acceso.Exigir(cn, quien, Permiso.Configurar);
            PonerPin(cn, usuarioId, clave);
            Acceso.Anotar(cn, bd.Ahora, quien, "Cambio de PIN", $"Usuario {usuarioId}");
        });
    }

    public void Desactivar(Operador quien, long usuarioId) => bd.Escribir(cn =>
    {
        Acceso.Exigir(cn, quien, Permiso.Configurar);
        if (usuarioId == quien.UsuarioId) throw new ReglaException("No puedes quitarte a ti mismo.");
        cn.Ejecutar("UPDATE usuarios SET activo = 0 WHERE id = $id", ("id", usuarioId));
        if (cn.Escalar<long>("SELECT count(*) FROM usuarios WHERE rol = 'Dueno' AND activo = 1") == 0)
            throw new ReglaException("Tiene que quedar al menos un dueño.");
        Acceso.Anotar(cn, bd.Ahora, quien, "Usuario quitado", $"Usuario {usuarioId}");
    });

    /// <summary>
    /// Revisa el PIN. El intento se anota como fallido antes de comparar y se borra al acertar: así,
    /// cerrar el programa a la mitad no regala intentos.
    /// </summary>
    public Usuario Entrar(long usuarioId, string pin)
    {
        var (usuario, clave) = bd.Escribir(cn =>
        {
            var datos = cn.Consultar("SELECT * FROM usuarios WHERE id = $id AND activo = 1", f => (
                    Usuario: LeerUsuario(f),
                    Clave: new ClaveGuardada(f.Bytes("pin_hash"), f.Bytes("pin_sal"), f.Entero("pin_iteraciones")),
                    Fallidos: f.Entero("fallidos"),
                    Hasta: f.Fecha("bloqueado_hasta")), ("id", usuarioId))
                .Cast<(Usuario Usuario, ClaveGuardada Clave, int Fallidos, DateTime Hasta)?>().FirstOrDefault()
                ?? throw new ReglaException("Ese usuario ya no existe.");
            RevisarBloqueo(datos.Hasta);
            cn.Ejecutar("UPDATE usuarios SET fallidos = $n, bloqueado_hasta = $h WHERE id = $id",
                ("n", datos.Fallidos + 1), ("h", bd.Ahora + Bloqueo.Espera(datos.Fallidos + 1)), ("id", usuarioId));
            return (datos.Usuario, datos.Clave);
        });

        if (clave.Coincide(pin))
        {
            bd.Escribir(cn => cn.Ejecutar("UPDATE usuarios SET fallidos = 0, bloqueado_hasta = 0 WHERE id = $id", ("id", usuarioId)));
            return usuario;
        }

        var fallidos = bd.Escribir(cn =>
        {
            var n = cn.Escalar<int>("SELECT fallidos FROM usuarios WHERE id = $id", ("id", usuarioId));
            if (n >= Bloqueo.IntentosLibres)
                Acceso.Anotar(cn, bd.Ahora, new Operador(usuarioId), "PIN bloqueado", $"{n} intentos fallidos");
            return n;
        });
        var quedan = Bloqueo.IntentosLibres - fallidos;
        throw new ReglaException(quedan > 0
            ? $"Ese PIN no es correcto. {(quedan == 1 ? "Queda 1 intento" : $"Quedan {quedan} intentos")} antes de esperar."
            : $"Ese PIN no es correcto. Espera {TextoEspera(Bloqueo.Espera(fallidos))} para volver a intentarlo.");
    }

    /// <summary>El dueño autoriza a otra persona una sola cosa: la que se le mostró al pedirle el PIN.</summary>
    public Operador Autorizar(Operador quien, long duenoId, string pin, Permiso permiso)
    {
        var dueno = Entrar(duenoId, pin);
        return dueno.Rol == Rol.Dueno
            ? quien.Con(dueno.Id, permiso)
            : throw new ReglaException("Solo el dueño puede autorizar esto.");
    }

    /// <summary>Cambia el PIN del dueño con el código de recuperación y entrega un código nuevo; el anterior deja de servir.</summary>
    public string RecuperarDueno(long duenoId, string codigo, string pinNuevo)
    {
        Pin.Validar(pinNuevo);
        var guardada = bd.Escribir(cn =>
        {
            var fila = cn.Consultar("SELECT * FROM recuperacion", f => (
                Clave: new ClaveGuardada(f.Bytes("hash"), f.Bytes("sal"), f.Entero("iteraciones")),
                Fallidos: f.Entero("fallidos"), Hasta: f.Fecha("bloqueado_hasta"))).Single();
            RevisarBloqueo(fila.Hasta);
            cn.Ejecutar("UPDATE recuperacion SET fallidos = $n, bloqueado_hasta = $h",
                ("n", fila.Fallidos + 1), ("h", bd.Ahora + Bloqueo.Espera(fila.Fallidos + 1)));
            return fila.Clave;
        });
        if (!guardada.Coincide(CodigoRecuperacion.Normalizar(codigo)))
            throw new ReglaException("Ese código no es correcto. Revisa el papel que guardaste cuando instalaste la app.");

        var clave = ClaveGuardada.Crear(pinNuevo, iteraciones);
        return CambiarCodigo(cn =>
        {
            if (cn.Escalar<string>("SELECT rol FROM usuarios WHERE id = $id AND activo = 1", ("id", duenoId)) != nameof(Rol.Dueno))
                throw new ReglaException("El código solo sirve para el PIN de un dueño.");
            PonerPin(cn, duenoId, clave);
            Acceso.Anotar(cn, bd.Ahora, new Operador(duenoId), "PIN recuperado", "Con el código de recuperación");
        });
    }

    public string NuevoCodigo(Operador quien) => CambiarCodigo(cn =>
    {
        Acceso.Exigir(cn, quien, Permiso.Configurar);
        Acceso.Anotar(cn, bd.Ahora, quien, "Código de recuperación", "Se generó uno nuevo");
    });

    private string CambiarCodigo(Action<SqliteConnection> antes)
    {
        var codigo = CodigoRecuperacion.Nuevo();
        var clave = ClaveGuardada.Crear(CodigoRecuperacion.Normalizar(codigo), iteraciones);
        bd.Escribir(cn =>
        {
            antes(cn);
            GuardarCodigo(cn, clave);
        });
        return codigo;
    }

    private static void GuardarCodigo(SqliteConnection cn, ClaveGuardada c) =>
        cn.Ejecutar("INSERT OR REPLACE INTO recuperacion (id, hash, sal, iteraciones) VALUES (1, $h, $s, $i)",
            ("h", c.Hash), ("s", c.Sal), ("i", c.Iteraciones));

    private long Insertar(SqliteConnection cn, string nombre, Rol rol, ClaveGuardada c) =>
        cn.Insertar("INSERT INTO usuarios (nombre, rol, pin_hash, pin_sal, pin_iteraciones, creado) VALUES ($n, $r, $h, $s, $i, $f)",
            ("n", nombre), ("r", rol), ("h", c.Hash), ("s", c.Sal), ("i", c.Iteraciones), ("f", bd.Ahora));

    private static void PonerPin(SqliteConnection cn, long id, ClaveGuardada c)
    {
        if (cn.Ejecutar("UPDATE usuarios SET pin_hash = $h, pin_sal = $s, pin_iteraciones = $i, fallidos = 0, bloqueado_hasta = 0 WHERE id = $id AND activo = 1",
                ("h", c.Hash), ("s", c.Sal), ("i", c.Iteraciones), ("id", id)) == 0)
            throw new ReglaException("Ese usuario ya no existe.");
        // Su PIN ya no es el de la demostración: se deja de mostrar.
        var demo = IdsDemo(cn);
        if (demo.Remove(id)) ServicioAjustes.Guardar(cn, ServicioAjustes.PerfilesDemo, string.Join(',', demo));
    }

    private void RevisarBloqueo(DateTime hasta)
    {
        // Más que la espera máxima solo pasa si el reloj estaba adelantado al bloquear: no se castiga esa diferencia.
        if (hasta > bd.Ahora && hasta - bd.Ahora <= Bloqueo.Maxima)
            throw new ReglaException($"Demasiados intentos. Espera {TextoEspera(hasta - bd.Ahora)} y prueba otra vez.");
    }

    private static string TextoEspera(TimeSpan espera)
    {
        var minutos = Math.Max(1, (int)Math.Ceiling(espera.TotalMinutes));
        return minutos == 1 ? "1 minuto" : minutos < 60 ? $"{minutos} minutos" : "1 hora";
    }

    private static string ValidarNombre(string nombre) => Textos.Exigir(nombre, 40, "Escribe el nombre de la persona.");
}
