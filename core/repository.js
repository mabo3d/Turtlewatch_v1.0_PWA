import {emptyState,validateState,applyCommand,selectProfiles,selectProbes,selectHistory} from './repository-contracts.js';
import {makeRoot,openRoot,sealSnapshot,openSnapshot} from './repository-crypto.js';
const NAME='turtlewatch-synthetic-v2';
function openDb(){
  if(!globalThis.isSecureContext||!globalThis.crypto?.subtle||!globalThis.indexedDB)throw Error('Sicherer Kontext / lokaler Speicher nicht verfügbar');
  return new Promise((ok,fail)=>{
    const req=indexedDB.open(NAME,1);let blocked=false;
    req.onupgradeneeded=()=>{req.result.createObjectStore('vault');};
    req.onblocked=()=>{blocked=true;fail(Error('Repository durch anderen Tab blockiert'));};
    req.onerror=()=>fail(req.error);
    req.onsuccess=()=>{const db=req.result;if(blocked){db.close();return;}db.onversionchange=()=>db.close();ok(db);};
  });
}
async function tx(mode,fn){
  const db=await openDb();
  try{return await new Promise((ok,fail)=>{
    const t=db.transaction('vault',mode),store=t.objectStore('vault');let value,error;
    t.oncomplete=()=>ok(value);t.onabort=()=>fail(error??t.error??Error('Transaktion abgebrochen'));t.onerror=()=>{};
    const reject=e=>{error=e;t.abort();};
    try{fn(store,x=>value=x,reject);}catch(e){reject(e);}
  });}finally{db.close();}
}
function get(){return tx('readonly',(s,done)=>{const r=s.get('state');r.onsuccess=()=>done(r.result);});}
export async function repositoryExists(){return Boolean(await get());}
export async function createRepository(pass){
  const id=crypto.randomUUID(),{root,header}=await makeRoot(pass,id);
  const snapshot=await sealSnapshot(root,id,emptyState());
  await tx('readwrite',(s,done,reject)=>{const r=s.get('state');r.onsuccess=()=>{if(r.result){reject(Error('Repository existiert bereits'));return;}s.add({header,snapshot},'state');done(true);};});
  return new Repository(id,root);
}
export async function openRepository(pass){
  const state=await get();if(!state)throw Error('Repository fehlt');
  const root=await openRoot(pass,state.header);validateState(await openSnapshot(root,state.header.id,state.snapshot));
  return new Repository(state.header.id,root);
}
class Repository{
  #id;#root;
  constructor(id,root){this.#id=id;this.#root=root;}
  lock(){this.#root=null;}
  #key(){if(!this.#root)throw Error('Repository gesperrt');return this.#root;}
  async #read(){
    const root=this.#key(),current=await get();
    if(current?.header?.id!==this.#id)throw Error('Repository geändert');
    const state=validateState(await openSnapshot(root,this.#id,current.snapshot));this.#key();return {current,state};
  }
  async revision(){return (await this.#read()).state.revision;}
  async profiles(){return selectProfiles((await this.#read()).state);}
  async probes(subjectId,dataClass){return selectProbes((await this.#read()).state,subjectId,dataClass);}
  async history(subjectId,dataClass,entityId){return selectHistory((await this.#read()).state,subjectId,dataClass,entityId);}
  async commit(command,expectedRepositoryRevision){
    const root=this.#key(),{current,state}=await this.#read();
    if(state.revision!==expectedRepositoryRevision)throw Error('Repository-Revisionskonflikt');
    const {state:next,record}=applyCommand(state,command);
    const snapshot=await sealSnapshot(root,this.#id,next);this.#key();
    // CAS uses authenticated snapshot read plus ciphertext identity to detect concurrent replacement.
    const expectedCipher=new Uint8Array(current.snapshot.ciphertext);
    return tx('readwrite',(s,done,reject)=>{const r=s.get('state');r.onsuccess=()=>{
      const v=r.result,actual=v?.snapshot?.ciphertext?new Uint8Array(v.snapshot.ciphertext):null;
      if(!this.#root||v?.header?.id!==this.#id||v?.snapshot?.revision!==expectedRepositoryRevision||!actual||actual.length!==expectedCipher.length||!actual.every((b,i)=>b===expectedCipher[i])){
        reject(Error('Repository gesperrt oder Revisionskonflikt'));return;
      }
      s.put({header:v.header,snapshot},'state');done(structuredClone(record));
    };});
  }
}
