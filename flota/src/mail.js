const nodemailer = require('nodemailer');
const { production, demo, validEmail, emailMode, origin } = require('./config');
const { marca, render } = require('./plantillas-correo');

const { SMTP_HOST, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;
const port = Number(process.env.SMTP_PORT || 465);
const localCapture = !production && process.env.SMTP_LOCAL_CAPTURE === '1' && SMTP_HOST === '127.0.0.1';
const configured = demo || emailMode !== '0' && !!(SMTP_HOST && (localCapture || (SMTP_USER && SMTP_PASS)) && validEmail(SMTP_FROM));
if (emailMode !== '0' && (production || emailMode === '1') && !configured) throw new Error('Configure SMTP_HOST, SMTP_USER, SMTP_PASS y SMTP_FROM.');
if (configured && ![465, 587].includes(port) && !localCapture) throw new Error('Use SMTP_PORT=465 para TLS o 587 para STARTTLS.');

const transport = configured && !demo && nodemailer.createTransport({
  host: SMTP_HOST, port, secure: !localCapture && port === 465,
  requireTLS: !localCapture && port === 587, ignoreTLS: localCapture,
  auth: localCapture ? undefined : { user: SMTP_USER, pass: SMTP_PASS },
  connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 12000,
});
// En la muestra no sale ningún correo: el mensaje queda en la copia privada del visitante.
let bandeja;
function capturar(fn) { bandeja = fn; }
let observer;
function observar(fn) { observer = fn; }
function registrar(kind,resultado,causa='') {
  try { observer?.(kind,resultado,causa); }
  catch { console.warn('No se pudo actualizar el indicador SMTP.'); }
}
async function send(to, kind, data, { notificationId } = {}) {
  if (demo) {
    bandeja(to, kind, render(kind, { ...data, origin, allowLocalPreview:!production }));
    return registrar(kind,'aceptado');
  }
  if (!transport) throw Object.assign(new Error('El servicio de correo aún no está configurado.'), { status: 503 });
  const message = render(kind, { ...data, origin, allowLocalPreview:localCapture });
  const messageId = notificationId && /^[A-Za-z0-9_-]{1,110}$/.test(notificationId)
    ? '<rentacar-' + notificationId.toLowerCase() + '@' + new URL(origin).hostname + '>'
    : undefined;
  try {
    await transport.sendMail({ from: { name: marca, address: SMTP_FROM }, to, ...message, messageId });
    registrar(kind,'aceptado');
  } catch (error) {
    console.error('Error de envío SMTP:', error.code || 'SMTP');
    const beforeData = ['EDNS','EAUTH'].includes(error.code) || /^connect (ECONNREFUSED|ENETUNREACH|EHOSTUNREACH)\b/.test(error.message || '') ||
      /^(EHLO|HELO|STARTTLS|AUTH|MAIL FROM|RCPT TO)/.test(error.command || '');
    const deliveryUncertain = !error.responseCode && !beforeData;
    registrar(kind,deliveryUncertain?'incierto':'fallido',deliveryUncertain?'Envío sin confirmación':
      error.code==='EAUTH'?'Falló la autenticación SMTP':error.responseCode?'Rechazo SMTP '+Number(error.responseCode):'Fallo de conexión SMTP');
    throw Object.assign(new Error('No se pudo confirmar el envío del correo.'), { status:503, deliveryUncertain });
  }
}
module.exports = { observar, capturar, configured, send, verify: () => transport ? transport.verify() : Promise.reject(new Error('Configure SMTP primero.')) };
