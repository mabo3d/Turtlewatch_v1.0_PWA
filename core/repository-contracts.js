// AP-02.01: a controlled synthetic namespace, independent of domain logic.
export const REPOSITORY_SCHEMA=1;
export const DATA_CLASSES=Object.freeze(['synthetic','simulation','forecast']);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const id=()=>crypto.randomUUID();
const checkId=v=>{if(typeof v!=='string'||!uuid.test(v))throw Error('Ungültige technische ID');};
function text(v,max){if(typeof v!=='string'||!v.trim()||v.length>max)throw Error('Ungültiger Testtext');return v;}
function checkClass(v){if(!DATA_CLASSES.includes(v))throw Error('Nur synthetische Testbereiche sind freigegeben');}
function envelope(kind,subjectId,dataClass,payload,old=null){
  return {schemaVersion:REPOSITORY_SCHEMA,environment:'synthetic',origin:'test',kind,id:old?.id??id(),subjectId,dataClass,revision:(old?.revision??0)+1,previousRevision:old?.revision??null,recordedAt:new Date().toISOString(),payload};
}
export function emptyState(){return {schemaVersion:REPOSITORY_SCHEMA,environment:'synthetic',revision:0,records:[]};}
export function validateState(state){
  if(!state||state.schemaVersion!==1||state.environment!=='synthetic'||!Number.isSafeInteger(state.revision)||state.revision<0||!Array.isArray(state.records)||state.records.length>10000)throw Error('Ungültiger Repository-Zustand');
  const latest=new Map();const profiles=new Set();
  for(const r of state.records){
    checkId(r.id);checkId(r.subjectId);checkClass(r.dataClass);
    const prev=latest.get(r.id);
    if(r.schemaVersion!==1||r.origin!=='test'||r.environment!=='synthetic'||r.revision!==(prev?.revision??0)+1||r.previousRevision!==(prev?.revision??null)||!Number.isFinite(Date.parse(r.recordedAt))||(prev&&(prev.kind!==r.kind||prev.subjectId!==r.subjectId||prev.dataClass!==r.dataClass)))throw Error('Ungültige Revision');
    if(r.kind==='Profile'){
      if(r.id!==r.subjectId||r.dataClass!=='synthetic'||r.revision!==1||Object.keys(r.payload??{}).join(',')!=='label'||!r.payload.label.startsWith('FIKTIV: '))throw Error('Ungültiges Testprofil');
      text(r.payload.label,100);profiles.add(r.id);
    }else if(r.kind==='Probe'){
      if(!profiles.has(r.subjectId)||Object.keys(r.payload??{}).join(',')!=='value')throw Error('Profil oder Probe ungültig');text(r.payload.value,200);
    }else throw Error('Datentyp noch nicht implementiert');
    latest.set(r.id,r);
  }
  if(state.revision!==state.records.length)throw Error('Repository-Revisionsanzahl ungültig');
  return state;
}
export function applyCommand(state,cmd){
  validateState(state);
  if(!cmd||typeof cmd!=='object')throw Error('Ungültiger Auftrag');
  let record;
  if(cmd.type==='createProfile'){
    const subjectId=id();record=envelope('Profile',subjectId,'synthetic',{label:'FIKTIV: '+text(cmd.label,91)});record.id=subjectId;
  }else if(cmd.type==='createProbe'){
    checkId(cmd.subjectId);checkClass(cmd.dataClass);
    if(!state.records.some(r=>r.kind==='Profile'&&r.id===cmd.subjectId))throw Error('Testprofil nicht vorhanden');
    record=envelope('Probe',cmd.subjectId,cmd.dataClass,{value:text(cmd.value,200)});
  }else if(cmd.type==='reviseProbe'){
    checkId(cmd.subjectId);checkId(cmd.id);checkClass(cmd.dataClass);
    const old=state.records.findLast(r=>r.id===cmd.id);
    if(!old||old.kind!=='Probe'||old.subjectId!==cmd.subjectId||old.dataClass!==cmd.dataClass||old.revision!==cmd.expectedEntityRevision)throw Error('Entitäts-/Profil-/Revisionskonflikt');
    record=envelope('Probe',old.subjectId,old.dataClass,{value:text(cmd.value,200)},old);
  }else throw Error('Auftrag nicht zulässig');
  const next={...state,revision:state.revision+1,records:[...state.records,record]};validateState(next);
  return {state:next,record};
}
export function selectProfiles(state){validateState(state);return state.records.filter(r=>r.kind==='Profile').map(r=>structuredClone(r));}
export function selectProbes(state,subjectId,dataClass){
  validateState(state);checkId(subjectId);checkClass(dataClass);
  const latest=new Map();for(const r of state.records)if(r.kind==='Probe'&&r.subjectId===subjectId&&r.dataClass===dataClass)latest.set(r.id,r);
  return [...latest.values()].map(r=>structuredClone(r));
}
export function selectHistory(state,subjectId,dataClass,entityId){
  validateState(state);checkId(subjectId);checkClass(dataClass);checkId(entityId);
  return state.records.filter(r=>r.kind==='Probe'&&r.subjectId===subjectId&&r.dataClass===dataClass&&r.id===entityId).map(r=>structuredClone(r));
}
