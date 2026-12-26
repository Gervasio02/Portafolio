// Entorno local de QA: base ficticia nueva, pagos en modo demo y captura SMTP local.
// Uso: npm run qa            (puerto 3102; correos en data/qa/correos, cuentas en data/qa/cuentas-demo.json)
//      npm run qa -- --nueva (borra la base de QA anterior y crea otra)
// Nunca usa credenciales reales: todo queda en data/qa/, que git ignora.
'use strict';
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const raiz = path.join(__dirname, '..');
const carpeta = path.join(raiz, 'data', 'qa');
const base = path.join(carpeta, 'demo.db');
const correos = path.join(carpeta, 'correos');
const cuentas = path.join(carpeta, 'cuentas-demo.json');
const PORT = process.env.PORT || '3102';
const SMTP_PORT = process.env.QA_SMTP_PORT || '2526';
const APP_URL = 'http://localhost:' + PORT;

fs.mkdirSync(correos, { recursive: true });
if (process.argv.includes('--nueva')) {
  for (const sufijo of ['', '-wal', '-shm', '-journal']) fs.rmSync(base + sufijo, { force: true });
}

const comun = { NODE_ENV: 'development', HOST: '127.0.0.1', PORT, APP_URL, PAYMENT_MODE: 'demo', DB_PATH: base };
if (!fs.existsSync(base)) {
  const salida = execFileSync(process.execPath, [path.join(raiz, 'src', 'market-seed.js')], {
    cwd: raiz, env: { ...process.env, ...comun, EMAIL_ENABLED: '0' }, encoding: 'utf8',
  });
  fs.writeFileSync(cuentas, salida, { mode: 0o600 });
  console.log('Base de QA creada. Cuentas ficticias en ' + path.relative(raiz, cuentas));
}

// Servidor SMTP mínimo: acepta todo y guarda cada mensaje como .eml.
net.createServer((socket) => {
  socket.setEncoding('utf8');
  socket.on('error', () => {});
  socket.write('220 captura local\r\n');
  let buffer = '';
  let lineas = null;
  socket.on('data', (trozo) => {
    buffer += trozo;
    let i;
    while ((i = buffer.indexOf('\r\n')) >= 0) {
      const linea = buffer.slice(0, i);
      buffer = buffer.slice(i + 2);
      if (lineas && linea === '.') {
        fs.writeFileSync(path.join(correos, Date.now() + '.eml'), lineas.join('\n'));
        lineas = null;
        socket.write('250 aceptado\r\n');
      } else if (lineas) lineas.push(linea.startsWith('..') ? linea.slice(1) : linea);
      else if (linea === 'DATA') { lineas = []; socket.write('354 fin con punto\r\n'); }
      else if (linea === 'QUIT') socket.end('221 adios\r\n');
      else if (/^(EHLO|HELO|MAIL FROM|RCPT TO|RSET|NOOP)\b/i.test(linea)) socket.write('250 ok\r\n');
      else socket.write('502 no soportado\r\n');
    }
  });
}).listen(Number(SMTP_PORT), '127.0.0.1', () => {
  Object.assign(process.env, comun, {
    EMAIL_ENABLED: '1', SMTP_LOCAL_CAPTURE: '1', SMTP_HOST: '127.0.0.1', SMTP_PORT,
    SMTP_FROM: 'acceso@rentacar.example', CONTACT_EMAIL: 'contacto@rentacar.example',
  });
  console.log('Captura SMTP en 127.0.0.1:' + SMTP_PORT + ' → ' + path.relative(raiz, correos));
  require(path.join(raiz, 'server.js'));
});
