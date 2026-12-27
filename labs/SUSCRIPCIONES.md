# Suscripciones de las apps de Windows

Sirve para todas las apps de escritorio. Cada una tiene 7 días de prueba y después
necesita que Gervasio la active desde Sereno. Tres piezas:

| Pieza | Qué hace |
| --- | --- |
| La app (Caja, Cuadra y las que vengan) | Pide su permiso, comprueba la firma y se bloquea al vencer |
| Laboratorios (`app/suscripciones.py`) | Guarda los equipos, decide hasta cuándo dura cada uno y firma el permiso |
| Sereno (privado, en el PC de Gervasio) | Lista los equipos; activa, extiende, suspende y reanuda |

La app nunca decide sola que está pagada: solo cree en permisos firmados con la clave
privada, que existe únicamente como secreto de Laboratorios.

## Dirección del servidor

La app lee `https://gervasio.sbs/suscripciones.json` → `{"servidor": "https://…"}` y, si
no responde, usa la dirección que trae incorporada. Así un cambio de servidor no deja
botadas las apps ya instaladas. Solo se acepta `https`. Laboratorios puede estar
durmiendo: el plazo de espera de la app es de 90 segundos.

## Equipo y código

- `app`: `caja` o `cuadra`. Una nueva se suma en `APPS` de `app/suscripciones.py`.
- `equipo`: SHA-256 en hexadecimal (64 minúsculas) de `suscripcion:v1|<app>|<id>`. `<id>` es
  `placa:<UUID SMBIOS>` en minúsculas (`GetSystemFirmwareTable`), porque sobrevive a reinstalar
  Windows. Si la placa no trae uno propio, es `windows:<MachineGuid>` en minúsculas. El
  identificador no sale del computador, solo este resumen. **No cambiar la fórmula después de
  publicar:** todos los equipos parecerían nuevos.
- Una placa no trae UUID propio si no informa ninguno o si se cumple una de estas condiciones:
  - Avanza siempre lo mismo: sus 16 bytes (módulo 256) o sus 32 dígitos hexadecimales
    (módulo 16), mirados en el orden de la placa y en el orden en que se escribe. Cubre todo
    ceros, todo efes, `00 01 02…` y `00 11 22…`.
  - Es uno de fábrica conocido: `03000200-0400-0500-0006-000700080009`,
    `00020003-0004-0005-0006-000700080009`, `12345678-1234-5678-90ab-cddeefaabbcc`,
    `6ab5b300-538d-1014-9fb5-b0684d007b53` o `4c4c4544-0000-2010-8020-80c04f202020`
    (Dell sin número de serie). También cuenta el mismo número con los bytes de los tres
    primeros grupos al revés, porque algunas placas lo guardan así.
- Si Windows no logra entregar la tabla de la placa no se calcula ningún `equipo`: la app lo
  explica y ofrece reintentar. Pasar a `windows:` en ese caso le cambiaría la identidad a quien pagó.
- `codigo`: lo asigna el servidor, por ejemplo `CAJA-7K3F-Q9XP` o `CUADRA-7K3F-Q9XP`. Es lo que el cliente
  manda por correo y lo que Gervasio busca en Sereno. No da acceso a nada.

## Lo que llama la app

`POST /api/suscripciones/revisar`

```json
{"app": "caja", "equipo": "<64 hex>", "version": "1.2.0", "terminos": "2026-12"}
```

`terminos` es la versión de los términos que la persona aceptó. Un equipo nuevo parte su
prueba al hacer esta llamada, con la hora del servidor. Repetirla nunca la reinicia, tampoco
tras desinstalar. Sin `terminos`, un equipo nuevo recibe 409.

Respuesta 200: `{"permiso": "<datos>.<firma>", "codigo": "CAJA-7K3F-Q9XP"}`.
Errores: 409 falta aceptar, 422 datos inválidos, 429 demasiados intentos, 503 sin configurar.
Si no logra conectarse o recibe 429, la app muestra `equipo` para copiarlo: con él Gervasio
registra el equipo a mano y entrega un código manual. Un error nunca bloquea a quien tenga un permiso guardado vigente.

## El permiso

`base64url(JSON UTF-8) + "." + base64url(firma)`, sin relleno `=`. La firma es ECDSA P-256
con SHA-256 sobre el texto ASCII de la primera parte, en formato r‖s de 64 bytes
(`DSASignatureFormat.IeeeP1363FixedFieldConcatenation` en .NET).

```json
{"v": 1, "clave": "3f9a01bc", "app": "caja", "equipo": "<64 hex>", "codigo": "CAJA-7K3F-Q9XP",
 "tipo": "prueba", "estado": "activa", "plan": "prueba", "cliente": "",
 "inicio": "2026-12-24T15:00:00Z", "vence": "2026-12-31T15:00:00Z",
 "emitido": "2026-12-24T15:00:00Z", "revisar": "2026-12-31T15:00:00Z"}
```

| Campo | Valores |
| --- | --- |
| `clave` | Con qué firma se comprueba: los primeros 8 hexadecimales del SHA-256 de la clave pública (DER) |
| `tipo` | `prueba`, `suscripcion` |
| `estado` | `activa`, `suspendida`. Que venció se deduce de `vence` |
| `plan` | `prueba`, `semana`, `mes`, `ano`, `indefinida`, `personalizada` |
| `vence` | Fecha UTC, o `null` si es indefinida |
| `revisar` | Hasta cuándo sirve sin volver a conectarse |

La app funciona si la firma es válida, `v`, `app` y `equipo` calzan, `estado` es `activa` y
la hora es anterior a `vence` y a `revisar`. En la prueba, `revisar` es igual a `vence`. En
una suscripción es 30 días después de `emitido`: la app se renueva sola cada vez que abre
con internet, y así una suspensión llega como máximo en 30 días.

La hora que usa la app es la mayor entre el reloj de Windows, el último `emitido` y la
última hora que ella misma vio. Atrasar el reloj no alarga nada.

**Código manual.** Para un cliente sin internet, Sereno entrega un permiso con `revisar`
igual a `vence` (`null` si es indefinida: ese código no caduca ni se puede suspender). Se pega en la app y se
comprueba igual que los demás. La app no acepta pegar un permiso de prueba.

## Lo que llama Sereno

Todas llevan `Authorization: Bearer <SUSCRIPCIONES_CLAVE>`. Sin clave configurada, 503.

| Ruta | Cuerpo | Qué hace |
| --- | --- | --- |
| `GET /api/suscripciones/admin?buscar=` | | `{"ahora", "equipos": [ficha], "movimientos": [últimos 200]}`. Primero los clientes y después las pruebas, hasta 2000. `buscar` es opcional: código, cliente o contacto |
| `POST /api/suscripciones/admin/registrar` | `{"app", "equipo"}` | Registra a mano un equipo sin internet. Parte como prueba |
| `POST /api/suscripciones/admin/{id}/activar` | `{"revision", "plan", "cantidad"?, "unidad"?, "cliente"?, "contacto"?, "nota"?}` | Activa o extiende |
| `POST /api/suscripciones/admin/{id}/suspender` | `{"revision"}` | Bloquea en la próxima conexión |
| `POST /api/suscripciones/admin/{id}/reanudar` | `{"revision"}` | Quita la suspensión; no cambia la fecha |
| `POST /api/suscripciones/admin/{id}/datos` | `{"revision", "cliente"?, "contacto"?, "nota"?}` | Cambia solo la ficha |
| `POST /api/suscripciones/admin/{id}/codigo` | `{"revision"}` | `{"permiso", "vence", "equipo": ficha}` para pegarlo a mano |

`plan` es `semana`, `mes`, `ano`, `indefinida` o `personalizada`. Esta última exige
`cantidad` y `unidad`: de 1 a 3650 `dias` o de 1 a 120 `meses`. Si hay una suscripción vigente, el tiempo nuevo se
suma a su vencimiento; si es prueba, ya venció o era indefinida, cuenta desde ahora. Con
`"reemplazar": true` siempre cuenta desde ahora: sirve para corregir un plazo mal puesto.
`revision` es el número que traía la ficha en pantalla; cada cambio lo aumenta. Si falta o ya
no es ese, responde 409 y no cambia nada: así una orden repetida no suma dos veces. Las rutas que cambian
algo devuelven `{"equipo": ficha}`.

Ficha: `id`, `app`, `codigo`, `tipo`, `estado` (`activa`, `vencida`, `suspendida`), `plan`,
`cliente`, `contacto`, `nota`, `inicio`, `vence`, `visto`, `version`, `terminos`, `creado`, `revision`, `codigo_manual` (cuándo se entregó el último, o `null`: mientras no
se conecte, ese equipo no recibe una suspensión) y, solo en la lista, `misma_red`: cuántos equipos
de esa app partieron su prueba desde la misma conexión. Un número alto sugiere que alguien está
repitiendo la prueba.
Movimiento: `equipo_id`, `codigo`, `accion`, `detalle`, `creado`.

## Secretos

| Nombre | Qué es |
| --- | --- |
| `SUSCRIPCIONES_FIRMA` | Clave privada P-256, PKCS#8 DER en base64. Si se pierde, hay que publicar una versión nueva de cada app |
| `SUSCRIPCIONES_CLAVE` | Clave con que entra Sereno, de 32 caracteres o más |

Los crea `python labs/scripts/claves_suscripciones.py` en el PC de Gervasio, en
`.local/suscripciones/`, que git ignora. La clave pública va
dentro de cada app; puede llevar varias para poder cambiarla.

## Límites honestos

Ningún programa que corre en el PC de otra persona es imposible de alterar: alguien con
conocimientos puede modificarlo para saltarse la revisión. Esto detiene el uso gratis
normal: reinstalar la app o Windows, borrar carpetas, cambiar la hora o copiar el permiso a otro equipo.
Otro PC, o una máquina virtual nueva, sí obtiene su propia prueba. También la obtiene un PC cuya
placa no trae UUID propio si se reinstala Windows, y dejar el reloj quieto y sin internet la
estira. Sereno muestra en `misma_red` cuántos equipos partieron desde la misma conexión.
