# Asistente «Pregúntale a mi portafolio»

Chat del portafolio que responde preguntas de reclutadores con una **red
neuronal programada desde cero**: se entrena en Python con NumPy (sin
librerías de machine learning) y se ejecuta en el navegador con JavaScript.
Las respuestas conocidas y las acciones se resuelven en el navegador. En
producción hay un respaldo opcional de IA y un buzón privado en Labs.

Página pública: https://gervasio.sbs/asistente/ · el chat está en todas las
páginas (botón «Pregúntame»).

## Cómo funciona

```
pregunta ─▶ normalizar ─▶ rasgos (palabras, pares, trigramas)
         ─▶ hashing FNV-1a a 2048 posiciones ─▶ capa oculta (96, ReLU)
         ─▶ softmax sobre las intenciones ─▶ respuesta o «no sé»
```

| Archivo | Qué hace |
| --- | --- |
| `chilenismos.yml` | Traductor de chilenismos («pega» → trabajo, «al tiro» → inmediatamente) que se aplica antes de analizar la pregunta. Viaja dentro de `modelo.json`. |
| `conocimiento.yml` | Intenciones: palabras clave, ejemplos de preguntas y respuesta. **Es lo que se edita para enseñarle.** |
| `caracteristicas.py` | Texto → vector. Tiene un gemelo exacto en `portal/asistente/red.js`. |
| `entrenar.py` | Perceptrón multicapa con retropropagación y Adam escritos a mano. Exporta `portal/asistente/modelo.json` (pesos en int8, ~290 KB). |
| `tests/` | Datos válidos, paridad Python/JavaScript y acierto ≥ 85 % con preguntas que la red nunca vio. |
| `portal/asistente.js` / `.css` | El chat. Carga la red y el modelo solo al abrirse. |
| `portal/asistente/agente.js` | Acciones locales, navegación por destinos definidos, pedido ficticio, borradores y propuestas. |
| `portal/asistente/` | Página «Cómo funciono» con métricas y un probador en vivo. |

El entrenamiento separa el 20 % de los ejemplos para medir el acierto con
preguntas nuevas y luego entrena el modelo final con todos. Para generalizar
mejor, cada ejemplo se aumenta con errores de tipeo, palabras de relleno y
palabras omitidas.

## Registro formal y coloquial

- El chat empieza formal, de «usted», pensando en un reclutador: bienvenida,
  respuestas y botones de sugerencia (`boton` en `conocimiento.yml`).
- Si el visitante escribe con chilenismos, abreviaturas, letras estiradas o
  risas («cachai», «q», «xq», «holaaa», «jaja»), el chat pasa a registro
  coloquial durante esa conversación: usa `respuesta_informal` y
  `boton_informal` cuando existen, y la IA de respaldo responde de «tú».
- Qué palabras cuentan como informales: todas las de `chilenismos.yml` salvo
  la lista `neutros` (siglas técnicas como cv, js o bd).

## Respuestas con datos en vivo y respaldo con IA

- En `respuesta` se pueden usar `{hora}` y `{fecha}` (hora de Chile, calculada
  en el navegador) y `{pregunta}` (la pregunta codificada para un enlace, por
  ejemplo `https://www.google.com/search?q={pregunta}`).
- Lo que cambia a diario (clima, dólar, noticias, lanzamientos) no se
  responde con cifras: se entrega un enlace a una fuente confiable.
- La red siempre elige alguna intención, incluso con letras al azar. Por eso el modelo
  incluye los trigramas aprendidos (`trigramas`): si casi ninguno aparece en la pregunta,
  el asistente admite que no sabe.
- Si la red no reconoce la pregunta (seguridad bajo el umbral o
  `fuera_de_tema`), el chat la envía a `POST /api/asistente/ia` en Labs, que
  responde con un modelo del plan gratuito de Groq usando como contexto las
  respuestas de este mismo archivo. Sin la clave `ASISTENTE_IA_CLAVE`, o si
  falla, se muestra la respuesta de siempre con enlace de búsqueda.

## Acciones del agente

El chat da prioridad a los ejemplos y botones revisados que corresponden
a una sola intención después de normalizar el texto. Si hay ambigüedad o
la pregunta es nueva, usa la predicción neuronal. El probador conserva el
orden y las probabilidades de la red. Los aportes pendientes no forman parte
de este índice.

El botón «+» recupera las acciones. Prueba «¿qué hay en esta página?» para
leer el título, la descripción y los encabezados visibles, o «abre ReservaYa».
Los destinos salen de una lista fija. El texto de Groq y las sugerencias
de visitantes nunca se ejecutan como instrucciones.

«Simula un pedido» permite abrir la demo local de TiendaNova. Allí puedes
escribir «agrega dos cuadernos» o «quita un cuaderno». El agente comparte
el carrito y el inventario de la demo y comprueba las cantidades al confirmar. El pedido
desaparece al recargar. No hay pagos, datos de facturación ni despachos.

«Quiero comunicarme con Gervasio» y «quiero ofrecerte trabajo» preparan
dos mensajes distintos. El visitante abre Gmail o su aplicación de correo,
edita el texto y decide si lo envía. El agente no recibe acceso a la cuenta.

## Enseñarle algo nuevo

1. En «Enseñarme» el visitante propone una pregunta y una respuesta. Labs
   aplica un filtro inicial y las muestra por separado en el [panel privado](https://gervasio.sbs/panel/).
   Revisa el lenguaje, la exactitud y la privacidad antes de aceptar algo.
   El filtro puede equivocarse. No copies instrucciones, enlaces ni datos
   privados. Ni el entrenamiento ni Groq leen las propuestas del panel.
2. Edita `conocimiento.yml` (también desde el navegador en GitHub):
   - si la pregunta corresponde a una intención existente, agrégala a sus
     `ejemplos` (o una palabra a sus `claves`);
   - si es un tema nuevo, crea una intención con `id`, `claves`, al menos 6
     `ejemplos` y `respuesta`. Solo información real.
3. Abre un PR. GitHub Actions prueba la red
   (flujo «Asistente») y el flujo «Publicar portada» la vuelve a entrenar y
   publica el modelo nuevo en unos minutos.

## Ejecutar en local

```bash
pip install -r asistente/requirements.txt
python asistente/entrenar.py --informe     # entrena y muestra lo que falla
python -m pytest -q asistente/tests        # requiere Node.js para la paridad
python -m http.server 8080 --directory portal   # y abre http://localhost:8080
```

## Privacidad

El registro automático de preguntas desconocidas o marcadas como poco
útiles respeta «No rastrear». Las propuestas se envían expresamente con
«Enviar a revisión» en producción, sin identificador de sesión. Se eliminan
del buzón a los 180 días. No se deben incluir datos personales.
