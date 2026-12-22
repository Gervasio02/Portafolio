# Portadas de los juegos

Ilustraciones originales (SVG) de Snake e Interrogatorio. **Ya no se muestran:**
desde diciembre de 2026 el portal usa capturas reales, porque los dos juegos
cambiaron de diseño. Se conservan como respaldo.

Para volver a usarlas: edita el `.svg`, ábrelo en el navegador para revisarlo y
expórtalo a PNG de 1440×1080. Luego genera las versiones WebP de 720 y 1200 px
en `portal/capturas/` con los nombres `<juego>-portada-720.webp` y
`<juego>-portada-1200.webp`, y el respaldo `<juego>-portada.png`.

`renderizar.js` hace la exportación con Playwright (requiere las fuentes de
`portal/fuentes/` copiadas junto al SVG).
