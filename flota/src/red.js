// Dirección del visitante, para los límites por conexión.
const { isIP, BlockList } = require('node:net');

const internas = new BlockList();
for (const [red, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]]) internas.addSubnet(red, bits, 'ipv4');
const publicas6 = new BlockList(), internas6 = new BlockList();
publicas6.addSubnet('2000::', 3, 'ipv6');
internas6.addSubnet('2001:db8::', 32, 'ipv6');

const grupos6 = (ip) => {
  const [izq, der] = new URL(`http://[${ip}]`).hostname.slice(1, -1).split('::');
  const a = izq ? izq.split(':') : [], b = der ? der.split(':') : [];
  return [...a, ...Array(8 - a.length - b.length).fill('0'), ...b];
};

// Devuelve { ip, publica } o null. Acepta el puerto que agregan algunos proxies:
// 200.1.2.3:4567 o [2800::1]:4567. Una red IPv6 doméstica entrega miles de
// direcciones, así que se agrupa por su prefijo /64.
function direccion(texto) {
  let t = String(texto || '').trim();
  if (t.startsWith('[')) t = t.slice(1).split(']')[0];
  else if (t.split(':').length === 2) t = t.split(':')[0];
  t = t.split('%')[0];
  const version = isIP(t);
  if (version === 4) return { ip: t, publica: !internas.check(t, 'ipv4') };
  if (version !== 6) return null;
  const g = grupos6(t);
  if (g.slice(0, 5).every((x) => x === '0') && g[5] === 'ffff') {
    const [a, b] = [parseInt(g[6], 16), parseInt(g[7], 16)];
    return direccion([a >> 8, a & 255, b >> 8, b & 255].join('.'));
  }
  return { ip: g.slice(0, 4).join(':') + '::/64', publica: publicas6.check(t, 'ipv6') && !internas6.check(t, 'ipv6') };
}

// El proxy agrega la dirección real al final de X-Forwarded-For; lo que está antes
// lo puede escribir cualquiera. Se recorre desde la derecha y se toma la primera
// pública, por si un salto interno de la plataforma quedó al final.
function ipCliente(req, confiarEnProxy) {
  if (confiarEnProxy) {
    const partes = String(req.headers['x-forwarded-for'] || '').split(',').map(direccion).filter(Boolean).reverse();
    const elegida = partes.find((p) => p.publica) || partes[0];
    if (elegida) return elegida.ip;
  }
  return direccion(req.socket.remoteAddress)?.ip || 'desconocida';
}

module.exports = { ipCliente };
