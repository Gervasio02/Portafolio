'use strict';

// Modelos que comparten foto de referencia aunque cambie la versión.
function photoKey(v) {
  const modelo = (v.marca + ' ' + v.modelo).toUpperCase();
  const claves = { XC90: 'xc90', 'SANTA FE': 'santafe', CHEROKEE: 'cherokee', OUTLANDER: 'outlander', 'CR-V': 'crv', CARNIVAL: 'carnival', AMAROK: 'amarok',
    FORESTER: 'forester', L200: 'l200', SPACETOURER: 'spacetourer', T60: 't60', NIRO: 'niro', 'X-TRAIL': 'xtrail', I20: 'i20' };
  return claves[Object.keys(claves).find((x) => modelo.includes(x))] || '';
}
const categoryNames = { 'SUV':'SUV', 'Citycar':'auto urbano compacto', 'Hatchback':'hatchback', 'Sedán':'sedán',
  'Coupé':'coupé', 'Crossover':'crossover', 'Station wagon':'familiar', 'Camioneta':'camioneta',
  'Van de pasajeros':'van de pasajeros', 'Furgón de carga':'furgón de carga', 'Moto':'motocicleta' };

function vehicleCopy(unit) {
  const source = unit.descripcion || '';
  const [commercial, ...credit] = source.split(/Imagen referencial:\s*/i);
  const imported = /^Confirma ubicación, disponibilidad y condiciones con el vendedor\./i.test(commercial);
  const demo = source.startsWith('PRUEBA:');
  const cleaned = commercial.replace(/^PRUEBA:\s*/,'').replace(/https?:\/\/[^\s]+/gi,'').trim();
  const model = [unit.marca,unit.modelo].filter(Boolean).join(' ');
  const category = categoryNames[unit.categoria];
  const fallback = category ? model + ' en formato ' + category + '.' : model + ' de la flota de Rentacar.';
  const description = imported || !cleaned || demo ? fallback : cleaned;
  return { description, credit:credit.join('Imagen referencial: ').trim(), referential:credit.length > 0 || demo };
}

module.exports = { photoKey, vehicleCopy };
