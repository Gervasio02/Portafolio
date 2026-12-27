const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawn,spawnSync}=require('node:child_process');
const {once}=require('node:events');
const net=require('node:net');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {randomBytes}=require('node:crypto');
const origin='https://flota.example';
const password='Frase segura para estas pruebas';
const root=path.resolve(__dirname,'..');

test('Portal unificado: el admin trabaja solo en /app y el lector queda en /mi-cuenta', {timeout:35000}, async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'flota-portal-'));
  let server, closed;
  try {
    const listener=net.createServer();
    listener.listen(0,'127.0.0.1');
    await once(listener,'listening');
    const port=listener.address().port;
    await new Promise(resolve=>listener.close(resolve));
    const env={...process.env,NODE_ENV:'production',EMAIL_ENABLED:'1',APP_URL:origin,HOST:'127.0.0.1',PORT:String(port),
      DB_PATH:path.join(dir,'flota.db'),SMTP_HOST:'127.0.0.1',SMTP_USER:'fixture',SMTP_PASS:'fixture',SMTP_PORT:'465',
      SMTP_FROM:'portal@flota.example',CONTACT_EMAIL:'contacto@flota.example',TRUST_PROXY:'0',
      TURNSTILE_SITE_KEY:'local-sitekey-fixture',TURNSTILE_SECRET_KEY:'local-secret-fixture',
      BACKUP_ENCRYPTION_KEY:randomBytes(32).toString('base64'),MAIL_FIXTURE:path.join(dir,'correo.jsonl')};
    const seeded=spawnSync(process.execPath,['-e', "const db=require('./src/db').open(),a=require('./src/auth');a.initAuth(db);require('./src/accounts').init(db);const h=a.hashPassword(process.argv[1]);for(const [name,role] of [['admin','admin'],['consulta','lector']])db.prepare('INSERT INTO usuarios(usuario,nombre,rol,password_hash,email,email_verificado) VALUES (?,?,?,?,?,1)').run(name,name,role,h,name+'@flota.example');db.close()",password],
      {cwd:root,env,encoding:'utf8',timeout:6000});
    assert.equal(seeded.status,0,seeded.stderr);
    const mock=path.join(dir,'fixture.cjs');
    function fixture(){
      const fs=require('node:fs');
      require(process.cwd()+'/node_modules/nodemailer').createTransport=()=>({
        sendMail: async (message) => fs.appendFileSync(process.env.MAIL_FIXTURE, JSON.stringify(message)+'\n'),
      });
      globalThis.fetch=async(url,options)=>{
        const token=options.body.get('response');
        return Response.json({success:true,hostname:'flota.example',action:token.split('-')[0]});
      };
    }
    fs.writeFileSync(mock,'('+fixture.toString()+')()');
    server=spawn(process.execPath,['--require',mock,'server.js'],{env,cwd:root,stdio:['ignore','pipe','pipe']});
    closed=once(server,'close');
    let diagnostics='';
    server.stderr.on('data',chunk=>{diagnostics+=chunk;});
    await new Promise((resolve,reject)=>{
      server.stdout.on('data',chunk=>{if(String(chunk).includes('escucha'))resolve();});
      closed.then(([code])=>reject(new Error('Servidor cerrado '+code+': '+diagnostics)));
    });
    async function call(url,status,{body,cookie,headers={}}={}){
      const response=await fetch('http://127.0.0.1:'+port+url,{method:body?'POST':'GET',redirect:'manual',
        headers:{...(body?{'Content-Type':'application/json',Origin:origin}:{}),...(cookie?{Cookie:cookie}:{}),...headers},
        body:body?JSON.stringify(body):undefined});
      assert.equal(response.status,status,url+' '+(response.status!==status?await response.text():''));
      return response;
    }
    const session=async(usuario,turnstileToken)=>(await call('/api/login',200,{body:{usuario,password,turnstileToken}})).headers.get('set-cookie').split(';')[0];
    const admin=await session('admin','entrar-admin');
    const reader=await session('consulta','entrar-lector');
    const location=async(url,cookie,status=302)=>(await call(url,status,{cookie})).headers.get('location');
    const hex=randomBytes(12).toString('hex');

    // 1) Admin: traducción de enlaces antiguos de /mi-cuenta
    for(const [query,expected] of [
      ['','/app#/panel'],['?tab=empresas','/app#/empresas'],['?tab=operaciones','/app#/entregas'],
      ['?tab=solicitudes','/app#/cotizaciones'],['?tab=soporte','/app#/soporte'],
      ['?tab=publicaciones','/app#/publicaciones'],['?tab=pedidos','/app#/pedidos'],
      ['?pedido=CF-'+hex,'/app#/pedidos/CF-'+hex],['?cotizacion=SA-'+hex,'/app#/cotizaciones/SA-'+hex],
      ['?tab=%3Cscript%3E','/app#/panel'],['?pedido=CF-XYZ','/app#/panel'],['?cotizacion=SA-..%2F','/app#/panel'],
      ['?cotizacion=SA-../','/app#/panel'],['?tab=empresas%0d%0aSet-Cookie:x=1','/app#/panel'],
      ['?pedido=CF-'+hex+'%0d%0aX:1','/app#/panel'],['?cotizacion=SA-'+hex+'%0a','/app#/panel'],
      ['?tab=__proto__','/app#/panel'],['?tab=constructor','/app#/panel'],
    ]) {
      const got=await location('/mi-cuenta'+query,admin);
      assert.equal(got,expected,'/mi-cuenta'+query);
      assert.doesNotMatch(got,/[<>\r\n]|script|Set-Cookie/i);
    }

    // 2) Lector
    const page=await call('/mi-cuenta',200,{cookie:reader});
    assert.match(page.headers.get('content-type'),/text\/html/);
    assert.equal(await location('/app',reader),'/mi-cuenta');
    for(const url of ['/js/comercial.js','/portal-admin.css','/js/apariencia.js'])await call(url,403,{cookie:reader});

    // 3) Sin sesión
    await call('/js/comercial.js',401);
    await call('/portal-admin.css',401);
    assert.equal(await location('/mi-cuenta?cotizacion=SA-'+hex),'/acceso?cotizacion=SA-'+hex);

    const bandeja='/api/admin/soporte', reclamos='/api/mercado/reclamos';
    await call(bandeja,401);
    await call(bandeja,403,{cookie:reader});
    await call(bandeja,403,{cookie:reader,body:{accion:'crear'}});
    await call('/js/soporte.js',403,{cookie:reader});
    const detalle='Falta confirmar la hora de entrega';
    await call(reclamos,400,{cookie:reader,body:{detalle:'contacto usuario@flota.example'}});
    const {id}=await (await call(reclamos,200,{cookie:reader,body:{detalle}})).json();
    await call(reclamos,409,{cookie:reader,body:{detalle}});
    // La bandeja entrega una página sin historial; la ficha de cada caso trae su historial.
    const pagina=await (await call(bandeja+'?estado=pendientes&tipo=quejas&buscar=HORA',200,{cookie:admin})).json();
    assert.equal(pagina.total,1);assert.equal(pagina.porPagina,25);assert.equal(pagina.casos[0].id,id);
    assert.equal(pagina.casos[0].historial,undefined);
    assert.equal(pagina.conteos.quejas.abierto,1);
    assert.equal((await (await call(bandeja+'?tipo=pagos',200,{cookie:admin})).json()).casos.length,0);
    await call(bandeja+'/caso?id=RC-999999',404,{cookie:admin});
    await call(bandeja+'/caso?id='+id,403,{cookie:reader});
    await call(bandeja+'/informe',403,{cookie:reader});
    const ficha=async()=> (await call(bandeja+'/caso?id='+encodeURIComponent(id),200,{cookie:admin})).json();
    assert.equal((await ficha()).estado,'abierto');
    assert.equal((await ficha()).historial.length,1);
    const cambio={accion:'editar',id,revision:0,estado:'cerrado',prioridad:'alta',responsable:'admin',nota:'Horario confirmado'};
    await call(bandeja,400,{cookie:admin,body:{...cambio,nota:''}});
    await call(bandeja,200,{cookie:admin,body:cambio});
    await call(bandeja,409,{cookie:admin,body:cambio});
    assert.equal((await ficha()).historial.at(-1).nota,cambio.nota);
    const informe=await (await call(bandeja+'/informe',200,{cookie:admin})).json();
    assert.equal(informe.casos.find(c=>c.id===id).historial.at(-1).nota,cambio.nota);
    const propios=await (await call(reclamos,200,{cookie:reader})).json();
    assert.equal(propios[0].estado,'cerrado');
    assert.ok(!JSON.stringify(propios).includes(cambio.nota));

    // 4) Apariencia
    assert.equal(await location('/app/apariencia',admin),'/app#/apariencia');
    await call('/apariencia.css',404,{cookie:admin});

    // 5) Recursos del admin y CSP de /app
    const js=await call('/js/comercial.js',200,{cookie:admin});
    assert.match(js.headers.get('content-type'),/javascript/);
    const css=await call('/portal-admin.css',200,{cookie:admin});
    assert.match(css.headers.get('content-type'),/text\/css/);
    const csp=(await call('/app',200,{cookie:admin})).headers.get('content-security-policy');
    const scriptSrc=csp.split(';').map(s=>s.trim()).find(s=>s.startsWith('script-src '));
    assert.ok(scriptSrc);
    assert.doesNotMatch(scriptSrc,/unsafe-inline/);
    // El panel ya no usa atributos style: la CSP de /app es igual de estricta que la del sitio.
    assert.match(csp,/style-src 'self'(;|$)/);
    assert.doesNotMatch(csp,/unsafe-inline/);
  } finally {
    if(server&&server.exitCode===null){server.kill();await closed.catch(()=>{});}
    fs.rmSync(dir,{recursive:true,force:true});
  }
});
