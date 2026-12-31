import { initial } from './domain.mjs';
// Add missing defaults only. Never delete unknown keys, overwrite a saved value,
// manufacture historical credits or change a configured role's permissions.
export function hydrateState(state){
 if(!state||typeof state!=='object'||Array.isArray(state))throw Error('Invalid StaffOS state; restore a backup before starting.');
 const defaults=initial();
 for(const [k,v] of Object.entries(defaults))if(!Object.hasOwn(state,k))state[k]=structuredClone(v);
 if(!state.config||typeof state.config!=='object'||Array.isArray(state.config))throw Error('Invalid StaffOS configuration; restore a backup.');
 for(const [k,v] of Object.entries(defaults.config))if(!Object.hasOwn(state.config,k))state.config[k]=structuredClone(v);
 if(!state.config.modules||typeof state.config.modules!=='object'||Array.isArray(state.config.modules))throw Error('Invalid StaffOS feature configuration.');
 for(const [k,v] of Object.entries(defaults.config.modules))if(!Object.hasOwn(state.config.modules,k))state.config.modules[k]=v;
 for(const rec of Object.values(state.staff??{})){
  for(const k of ['history','strikes','evaluations','notes'])if(!Object.hasOwn(rec,k))rec[k]=[];
  if(!Object.hasOwn(rec,'training'))rec.training={};
 }
 return state;
}
