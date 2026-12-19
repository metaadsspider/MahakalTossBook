import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const file = name => fileURLToPath(new URL('../worker/' + name,import.meta.url));
export async function start(){
  const mf = new Miniflare({
    modules:true, scriptPath:file('src/index.js'), compatibilityDate:'2024-12-01',
    d1Databases:['DB'], bindings:{JWT_SECRET:crypto.randomUUID(),ALLOWED_ORIGIN:'http://127.0.0.1:4174',
      OWNER_USERNAME:'localowner',OWNER_PASSWORD:'local-temp',RATE_LIMIT_PER_MIN:'500'}
  });
  const db = await mf.getD1Database('DB');
  const statements=readFileSync(file('schema.sql'),'utf8').replace(/--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean);
  for(const sql of statements) await db.prepare(sql).run();
  return mf;
}
