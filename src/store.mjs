import fs from 'node:fs/promises';
import path from 'node:path';
import { initial } from './domain.mjs';
import { hydrateState } from './migration.mjs';

export async function createStore(env=process.env) {
  if(env.DATABASE_URL){
    const {Pool}=await import('pg');
    const pool=new Pool({connectionString:env.DATABASE_URL,ssl:env.DATABASE_SSL==='true'?{rejectUnauthorized:true}:undefined,max:8});
    pool.on('error',e=>console.error('PostgreSQL idle connection error:',e.code??'database'));
    await pool.query('CREATE TABLE IF NOT EXISTS staffos_guilds (guild_id TEXT PRIMARY KEY, state JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())');
    return {
      async read(g){const q=await pool.query('SELECT state FROM staffos_guilds WHERE guild_id=$1',[g]); return hydrateState(q.rows[0]?.state??initial());},
      async tx(g,fn) {
        const c=await pool.connect();
        try {
          await c.query('BEGIN');
          await c.query('INSERT INTO staffos_guilds(guild_id,state) VALUES($1,$2::jsonb) ON CONFLICT DO NOTHING',[g,JSON.stringify(initial())]);
          const r=await c.query('SELECT state FROM staffos_guilds WHERE guild_id=$1 FOR UPDATE',[g]); const s=hydrateState(r.rows[0].state);
          const result=await fn(s);
          await c.query('UPDATE staffos_guilds SET state=$2::jsonb,updated_at=NOW() WHERE guild_id=$1',[g,JSON.stringify(s)]);
          await c.query('COMMIT'); return result;
        } catch(e){await c.query('ROLLBACK').catch(()=>{}); throw e;} finally{c.release();}
      },
      async close(){await pool.end();}, mode:'PostgreSQL'
    };
  }
  const file=path.resolve(env.DATA_FILE||'./data/staffos.json'); await fs.mkdir(path.dirname(file),{recursive:true});
  let data={}; try{data=JSON.parse(await fs.readFile(file,'utf8'));}catch(e){if(e.code!=='ENOENT') throw e;}
  let chain=Promise.resolve();
  return {
    async read(g){await chain; return hydrateState(structuredClone(data[g]??initial()));},
    tx(g,fn){
      const job=chain.then(async()=>{
        const state=hydrateState(structuredClone(data[g]??initial()));
        const result=await fn(state);
        const next={...data,[g]:state};
        const tmp=file+'.tmp';
        await fs.writeFile(tmp,JSON.stringify(next,null,2),{mode:0o600});
        await fs.rename(tmp,file);
        data=next; return result;
      });
      chain=job.catch(()=>{}); return job;
    },
    async close(){await chain;},mode:'JSON (single process)'
  };
}
