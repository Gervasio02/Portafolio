// Usuarios públicos de la demostración. No son cuentas guardadas: cada ingreso
// abre una copia privada y temporal con ese rol, distinta para cada visitante.
export const PERFILES = [
  {
    rol: "ADMIN",
    nombre: "Administrador",
    correo: "admin@taskflow.test",
    clave: "Admin.Demo2026",
    puede:
      "Administra cuentas, accesos y tableros de toda la empresa, y revisa quién hizo cada cambio.",
  },
  {
    rol: "USER",
    nombre: "Integrante del equipo",
    correo: "equipo@taskflow.test",
    clave: "Equipo.Demo2026",
    puede:
      "Trabaja en sus tableros: mueve tarjetas, comenta, asigna y cumple plazos. No ve la administración.",
  },
];

export const perfilDe = ({ email, password }) =>
  PERFILES.find(
    ({ correo, clave }) =>
      correo === email?.trim().toLowerCase() && clave === password,
  );

// El equipo anotado en la pizarra: una línea por rol, con lo justo para entrar.
export function PerfilesDemo({ entrar, ocupado }) {
  return (
    <section className="equipo" aria-labelledby="perfiles-titulo">
      <h2 id="perfiles-titulo">Usuarios de demostración</h2>
      <p>
        Elige quién eres hoy. Tu copia es privada, tiene datos ficticios y se
        borra a las 24 horas.
      </p>
      <ul>
        {PERFILES.map((perfil) => (
          <li key={perfil.rol}>
            <div className="equipo-quien">
              <h3>{perfil.nombre}</h3>
              <p>{perfil.puede}</p>
            </div>
            <dl>
              <div>
                <dt>Usuario</dt>
                <dd>{perfil.correo}</dd>
              </div>
              <div>
                <dt>Clave</dt>
                <dd>{perfil.clave}</dd>
              </div>
            </dl>
            <button
              type="button"
              className="button primary"
              disabled={ocupado}
              onClick={() => entrar(perfil.rol)}
            >
              Entrar como {perfil.nombre.toLowerCase()}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

// Quien entró con una clave temporal como otra persona del equipo ficticio no
// cambia de rol: eso solo lo hace el visitante dueño de la copia.
export function BarraDemo({
  admin,
  visitante,
  horas,
  cambiar,
  registrar,
  ocupado,
  children,
}) {
  const actual = PERFILES.find(({ rol }) => rol === (admin ? "ADMIN" : "USER"));
  const otro = PERFILES.find((perfil) => perfil !== actual);
  return (
    <div className="demo-bar">
      <p>
        Demostración privada como <strong>{actual.nombre.toLowerCase()}</strong>
        . Se borra en {horas}.
      </p>
      <div className="demo-acciones">
        {children}
        {visitante && (
          <button
            type="button"
            className="link"
            disabled={ocupado}
            onClick={() => cambiar(otro.rol)}
          >
            Ver como {otro.nombre.toLowerCase()}
          </button>
        )}
        <button type="button" className="link" onClick={registrar}>
          Crear una cuenta
        </button>
      </div>
    </div>
  );
}
