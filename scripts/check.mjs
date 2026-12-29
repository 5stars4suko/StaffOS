import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
for(const base of ['src','test','scripts'])for(const file of fs.readdirSync(base))if(file.endsWith('.mjs')){
  const p=path.join(base,file);const r=spawnSync(process.execPath,['--check',p],{stdio:'inherit'});if(r.status)process.exit(r.status);
}
console.log('Syntax checks passed.');
