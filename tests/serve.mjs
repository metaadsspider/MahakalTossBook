import {start} from './local.mjs';
import {spawn} from 'node:child_process';
const mf=await start();
const url=await mf.ready;
console.log(url.origin);
await mf.dispatchFetch('http://localhost/api/setup',{method:'POST'});
const proc=spawn('npm',['run','dev','--','--host','127.0.0.1','--port','4174'],{cwd:'web',stdio:'inherit',shell:process.platform==='win32',env:{...process.env,VITE_API_MODE:'live',VITE_API_BASE:url.origin}});
proc.on('exit',()=>mf.dispose());
