import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
for(const base of ['src','test','scripts'])for(const file of fs.readdirSync(base))if(file.endsWith('.mjs')){
  const p=path.join(base,file);const r=spawnSync(process.execPath,['--check',p],{stdio:'inherit'});if(r.status)process.exit(r.status);
}
const web=spawnSync(process.execPath,['--check','src/web/app.js'],{stdio:'inherit'});if(web.status)process.exit(web.status);
console.log('Syntax checks passed.');
