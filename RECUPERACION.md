# Recuperación del portafolio

Qué hacer si pierdes el PC, los archivos locales o el acceso a una cuenta.
Este archivo **no contiene contraseñas ni secretos**: solo dice dónde está cada
cosa y cómo rehacerla. Los valores secretos van en tu gestor de contraseñas, y
los nombres exactos de servidores e identidades, en la bóveda de Obsidian.

Revisado el 2026-12-22.

## Dónde vive cada pieza

| Pieza | Fuente de verdad | Respaldo | Si se pierde |
| --- | --- | --- | --- |
| Código de los proyectos | GitHub `Gervasio02/Portafolio`, rama `main` | Historial completo en GitHub + cualquier clon | Clonar de nuevo (paso 1) |
| Copia de trabajo local | `C:\Users\gerva\Developer\Personal\Portafolio` | Es un clon de GitHub | Clonar de nuevo |
| Portada `gervasio.sbs` | GitHub Pages (flujo **Publicar portada**) | Se reconstruye desde `portal/` | Volver a ejecutar el flujo |
| Dominio y DNS | Hostinger (hPanel) | Registros documentados en `PUBLICACION.md` §2 | Recrear los registros |
| Apps (contenedores) | Azure Container Apps, grupo `rg-portafolio-gervasio` | Imágenes en el registro de Azure + Dockerfiles en el repo | Reconstruir con los flujos de Actions |
| Base PostgreSQL | Servidor PostgreSQL 17 de Azure, en el mismo grupo | Restauración a un punto en el tiempo de Azure | Restaurar o crear nueva + migraciones + seed |
| Secretos de las apps | Secretos de Azure Container Apps | **Solo ahí** → copiar al gestor de contraseñas | Generar nuevos (paso 4) |
| Caja (app de Windows) | `Gervasio02/caja`, privado; copia en `C:\Users\gerva\Developer\Personal\Caja` | GitHub | `git clone` con la cuenta Gervasio02 |
| Bóveda Obsidian | `C:\Users\gerva\Developer\Obsidian` | Ver paso 6 | Restaurar desde su respaldo |

Hay una base por app: TaskFlow, ReservaYa, TiendaNova, Snake e Interrogatorio.
Todas tienen datos de demostración que sus scripts de seed vuelven a crear.

## 1. Recuperar el código en un PC nuevo

```powershell
git clone https://github.com/Gervasio02/Portafolio.git C:\Users\gerva\Developer\Personal\Portafolio
```

Inicia sesión con la cuenta **Gervasio02** (nunca la de empresa). Cada carpeta
tiene su `README.md` y su `.env.example` para levantarla en local con
`docker compose up --build`.

## 2. Recuperar el acceso a las cuentas

| Cuenta | Para qué | Qué dejar listo **antes** de perderla |
| --- | --- | --- |
| GitHub `Gervasio02` | Código, Actions, Pages | 2FA con códigos de recuperación guardados fuera del PC; correo de recuperación vigente |
| Azure (*Azure for Students*) | Apps, base, registro | Ver el riesgo abajo |
| Hostinger | Dominio `gervasio.sbs` y DNS | 2FA y códigos de recuperación; renovación automática del dominio |

**Riesgo de Azure:** si pierdes el acceso a la cuenta o termina el beneficio de
estudiante, pierdes las apps y la base. Agrega un segundo propietario (tu correo personal) en la suscripción:
Azure Portal → Suscripciones → Control de acceso (IAM) → Agregar asignación de
rol → **Propietario**. Así conservas el acceso y puedes migrar a una
suscripción de pago antes de que venza.

## 3. Reconstruir Azure desde cero

Los flujos de `.github/workflows/` prueban cada app, publican su imagen en ACR
y crean una revisión nueva. Para reconstruir:

1. Crear el grupo `rg-portafolio-gervasio` en Chile Central, el registro de
   imágenes, el entorno de Container Apps y el servidor
   PostgreSQL (la suscripción de estudiante solo permite ciertas regiones;
   ver `PUBLICACION.md`).
2. Crear dos identidades, una para que GitHub publique y otra para que las apps
   descarguen sus imágenes, cada una solo con los permisos que necesita. Conectar
   la primera a GitHub con una credencial federada para la rama `main`.
3. Crear las bases y cargar los secretos del paso 4.
4. Ejecutar **Actions → Publicar imágenes para Azure** y luego el flujo de cada app.
5. Actualizar las URL en `portal/apps.js` y en `GESTION_PORTAFOLIO.md` si
   cambian.

## 4. Secretos por aplicación

Nombres (no valores) que espera cada app en Azure. Si se pierden, genera
valores nuevos: los usuarios de demo vuelven a iniciar sesión y nada más.

| App | Secretos |
| --- | --- |
| TaskFlow | `database-url`, `access-token-secret`, `refresh-token-secret` |
| ReservaYa | `database-url`, `jwt-secret` |
| TiendaNova | `database-url`, `auth-secret` |
| Snake | `database-url`, `access-secret` |
| Interrogatorio | `database-url`, `jwt-secret` |
| Laboratorios | Clave del panel, clave del asistente, base de visitas y las dos claves de suscripciones; llegan desde los secretos de GitHub |
| BodegaNet, Rentacar, Modernizador | Ninguno |

Para generar uno nuevo:

```powershell
[Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Maximum 256 }))
```

**La firma de las suscripciones no se puede recrear.** `SUSCRIPCIONES_FIRMA` está en
`.local/suscripciones/firma-privada.txt`, que git ignora, y GitHub no deja leer un secreto ya
guardado. Mantén una copia de esa carpeta fuera del PC. Si se pierde, las apps de Windows ya
instaladas no podrán renovar su permiso hasta instalar una versión nueva con otra clave.
La lista de clientes y sus vencimientos está en la base de visitas de Laboratorios.

## 5. Restaurar la base de datos

Dentro del plazo de respaldo: Azure Portal → el servidor → **Restaurar**
→ elegir la hora → servidor nuevo → actualizar `database-url` en cada app.

Pasado ese plazo o si se borra el servidor: crear uno nuevo, crear las bases
y dejar que cada app aplique sus migraciones al arrancar (o ejecutar el seed de
su README).

## 6. Bóveda de Obsidian

La bóveda guarda las decisiones y el historial de trabajo y no está en este
repositorio. Respáldala en un repositorio **privado** propio (por ejemplo
`Gervasio02/boveda`) o en OneDrive. Revisa antes que no contenga contraseñas.

## Comprobación periódica

Una vez al mes:

- `git status` y `git pull` en la copia local.
- Abrir https://gervasio.sbs y una app por cada tecnología.
- Confirmar que el dominio en Hostinger y la suscripción de Azure siguen
  vigentes.
