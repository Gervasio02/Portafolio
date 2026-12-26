# Seguridad de Rentacar

## Configurar Cloudflare Turnstile

1. En el panel de Cloudflare, abra **Turnstile → Add widget**, seleccione **Rest of World** para Chile y elija **Gestionado (Managed)**. Autorice el nombre de host exacto de `APP_URL`, sin protocolo ni puerto. Guarde el widget, copie ambas claves y use un widget distinto para cada entorno. Incluya el [aviso de privacidad de Turnstile](https://www.cloudflare.com/turnstile-privacy-policy/) en la política de privacidad del portal.
2. Configure `TURNSTILE_SITE_KEY` con la clave pública y `TURNSTILE_SECRET_KEY` con el secreto en el entorno privado de la aplicación. El secreto nunca debe ir en el repositorio ni en archivos del navegador. Reinicie la aplicación.
3. En el dominio real por HTTPS, pruebe el inicio de sesión, el enrolamiento, la definición de contraseña y la aprobación. Con SMTP habilitado, compruebe además el correo de registro y recuperación. Si cambia el dominio, actualice el widget y `APP_URL`.
4. Si el servidor no puede llegar al servicio Siteverify o el navegador bloquea el widget, la acción falla con un mensaje en español. Compruebe la conectividad y que `challenges.cloudflare.com` esté permitido antes de volver a intentarlo.

El formulario muestra el widget oficial de Cloudflare durante la verificación. El servidor valida el token, la acción y el nombre de host y guarda temporalmente el hash del token para impedir que se reutilice. Los enlaces de alta privada vencen en 24 horas, se usan una sola vez y solo se almacena su hash. Las cuentas que crea un administrador necesitan aprobación; quien se registra por su cuenta entra solo como Cliente, después de verificar su correo. Los administradores se crean por consola.

[Configuración de widgets](https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/widget-configurations/) · [Validación en el servidor](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/) · [Pruebas con claves oficiales](https://developers.cloudflare.com/turnstile/troubleshooting/testing/)

## Qué se protege

- El servidor entrega al público solo la portada, el acceso y sus recursos autorizados. Los archivos del panel requieren una sesión. Cada operación de la API comprueba permisos de forma independiente.
- La política del navegador bloquea scripts en línea. Las páginas de acceso y del panel pueden cargar el script y el marco del desafío. Las respuestas de la API y los recursos privados no deben quedar en una caché compartida.
- Las contraseñas se verifican con scrypt y sal individual. Las cuentas con el formato anterior se migran al iniciar sesión. Solo se guardan hashes de los identificadores de sesión y los enlaces sensibles.
- Las sesiones de producción usan una cookie `__Host-sid` segura, de solo HTTP y restringida al host. Caducan tras 45 minutos de inactividad o 12 horas absolutas. Al actualizar desde la versión anterior se debe iniciar sesión de nuevo.
- Los respaldos de producción se cifran con AES-256-GCM. Genere una clave aleatoria única de 32 bytes codificada en base64, configúrela como `BACKUP_ENCRYPTION_KEY` y guarde otra copia en un gestor de secretos separado de los archivos. La restauración se hace siempre sobre un archivo nuevo (`node src/backup.js --restaurar <respaldo.db.enc> <copia-nueva.db>`).

Toda aplicación web entrega HTML, CSS y JavaScript al navegador. Un usuario autenticado puede inspeccionar los recursos de interfaz y las respuestas autorizadas para su rol. HTTPS cifra el tránsito. SQLite necesita leer y escribir datos en el disco y durante un respaldo se usa un archivo temporal privado. Para cifrar la base activa y esos temporales en reposo, monte el volumen en almacenamiento cifrado y mantenga las copias fuera del servidor con la clave por separado.

Para activar `TRUST_PROXY=1` el puerto de Node debe permanecer privado y toda petición pública debe pasar por un proxy que reemplace o sanee `X-Forwarded-For`. Se toma la primera dirección pública desde la derecha, porque el proxy del alojamiento agrega la suya al final.

## Pruebas y puesta en marcha

- `npm ci` y `npm run test:seguridad` ejecutan pruebas locales con un Siteverify simulado. Incluyen token ausente, incorrecto, vencido y reutilizado, fallas del proveedor, cookies, restricciones de origen, permisos, recursos privados y restauración de una copia cifrada.
- Las claves de prueba oficiales de Cloudflare se admiten en desarrollo para probar el widget. Configure ambas en un entorno local aislado. El entorno de producción rechaza esas claves y también rechaza arrancar sin configurar Turnstile.
- Antes del primer uso real, compruebe HTTPS desde fuera del servidor, pruebe las claves reales del widget y restaure un respaldo en un volumen separado. Verifique el correo si lo habilita. Mantenga Node, la imagen del sistema y Nodemailer actualizados.

## Muestra de portafolio

- `RENTACAR_DEMO=1` usa solo memoria e ignora `DB_PATH`, credenciales SMTP, de pasarelas y de Turnstile, aunque existan en el entorno.
- Las claves de las cuentas de ejemplo son públicas. Cada visitante trabaja en una copia propia, identificada por una cookie `HttpOnly` cuyo valor solo se guarda como hash.
- Hay un máximo de 30 copias y 6 por red (dirección IPv4 o /48 de IPv6), con unos 3 MB de crecimiento por copia. Asigne al menos 512 MB de memoria al contenedor.
- Los límites de creación de copias y de intentos de clave se llevan por red, fuera de las copias: reiniciar la muestra no los pone en cero.
- El despliegue debe definir `TRUST_PROXY=1` detrás del proxy. Sin ella, todos los visitantes comparten el límite de una sola red y el servidor lo avisa al iniciar.
- Sin `RENTACAR_DEMO=1`, producción sigue exigiendo Turnstile y rechazando pagos simulados.
