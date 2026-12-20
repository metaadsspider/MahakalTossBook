import { isIP } from 'node:net';

const reply = (status,error) => Response.json({ok:false,error}, {
  status, headers:{'Cache-Control':'private, no-store'}
});

export async function POST(request) {
  const started=Date.now();
  try {
    const key = process.env.GATEWAY_SECRET;
    const origin = process.env.WORKER_ORIGIN?.trim();
    if (!/^[a-f0-9]{64}$/i.test(key || '') ||
        !/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/i.test(origin || '')) {
      return reply(503,'Service unavailable');
    }
    if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return reply(415,'JSON required');
    if (request.headers.get('sec-fetch-site') === 'cross-site') return reply(403,'Forbidden');
    const raw = await request.text();
    if (raw.length > 131072) return reply(413,'Request too large');
    const {method,path,body} = JSON.parse(raw) || {};
    if (!['GET','POST','PATCH','PUT','DELETE'].includes(method) ||
        typeof path!=='string' || path.length>4096 ||
        !/^\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*(?:\?[^#\s]*)?$/.test(path)) return reply(400,'Invalid request');
    const route = path.split('?')[0];
    if (route === '/setup') return reply(404,'Not found');
    const auth = request.headers.get('authorization');
    const open = (route==='/settings' && method==='GET') || (route==='/auth/login' && method==='POST');
    if (!open && !auth?.startsWith('Bearer ')) return reply(401,'Sign in required');
    const ip = (request.headers.get('x-vercel-forwarded-for') || request.headers.get('x-real-ip') || '').split(',')[0].trim();
    const headers = {'Content-Type':'application/json','X-Gateway-Key':key,'X-Client-IP':isIP(ip)?ip:'unknown'};
    if (auth && route!=='/auth/login') headers.Authorization=auth;
    const upstream=await fetch(origin+'/api'+path,{
      method,headers,redirect:'error',signal:AbortSignal.timeout(17000),
      body:method==='GET'||method==='DELETE'?undefined:JSON.stringify(body)
    });
    if (!upstream.headers.get('content-type')?.includes('application/json')) return reply(502,'Service unavailable');
    const result=await upstream.json();
    if (typeof result?.ok!=='boolean') return reply(502,'Service unavailable');
    const serverMs=Date.now();
    return Response.json({...result,serverMs,processingMs:serverMs-started},{status:upstream.status,headers:{'Cache-Control':'private, no-store'}});
  } catch (e) {
    return e instanceof SyntaxError ? reply(400,'Invalid JSON') : reply(502,'Service unavailable');
  }
}
