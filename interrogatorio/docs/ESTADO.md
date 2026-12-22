# Estado de Interrogatorio

Juego de deducción publicado como demo del portafolio. Las respuestas siguen
reglas deterministas: no hay modelos de lenguaje ni costos por uso.

## Alcance

- Cuatro expedientes base, tres dificultades y ocho personajes. Cada caso tiene
  una única solución y se puede resolver con lo que muestra la pantalla.
- Preguntas por tema o escritas, cotejo de pruebas, confrontación de coartadas,
  notas y descartes guardados, resolución que se puede volver a abrir.
- Invitados (30 días), cuentas que heredan los casos de invitado y ranking.
- Panel de administración con dos roles: administrador y observador.

## Decisiones

- **El expediente completo se guarda en la partida** (`case_data`). Cambiar el
  motor o editar textos nunca altera una partida abierta.
- **`engine_v1.py` se conserva** para terminar o consultar las partidas de la
  primera versión. No entran al ranking: ese motor nombraba a quien lo hizo.
- **La solución no sale del servidor** mientras el caso está abierto, ni
  siquiera en el panel de observador. El número que genera el caso tampoco.

## Condición conocida

Con el SQLite por defecto dentro del contenedor, los datos se pierden cuando
Azure recrea la réplica. Para que «retomar otro día» se cumpla siempre hace
falta un `DATABASE_URL` externo o un volumen en `/data`.
