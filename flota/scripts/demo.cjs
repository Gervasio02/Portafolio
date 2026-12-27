// Muestra de portafolio en este equipo: npm run demo → http://localhost:3103
process.env.RENTACAR_DEMO = '1';
process.env.PORT ||= '3103';
process.env.APP_URL ||= 'http://localhost:' + process.env.PORT;
require('../server.js');
