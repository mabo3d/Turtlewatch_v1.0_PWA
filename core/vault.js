import {validateTestRecord} from './contracts.js';
import {FORMAT,ITERATIONS,aad,kek,encrypt,decrypt,nonce} from './crypto.js';
const DB_NAME='turtlewatch-synthetic-v1';
const enc=new TextEncoder(), dec=new TextDecoder('utf-8',{fatal:true});
const bytes=n=>crypto.getRandomValues(new Uint8Array(n));
function available(){if(!globalThis.isSecureContext||!crypto.subtle||!globalThis.indexedDB)throw Error('Sicherer Kontext / lokaler Speicher nicht verfügbar');}
function database(){
  available();
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(DB_NAME,1);
    req.onupgradeneeded=()=>{req.result.createObjectStore('meta');req.result.createObjectStore('revisions');};
    req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Datenbank durch anderen Tab blockiert'));
    req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>db.close();resolve(db);};
  });
}
async function transaction(stores,mode,work){
  const db=await database();
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction(stores,mode);let value,error;
    tx.oncomplete=()=>resolve(value);tx.onabort=()=>reject(error||tx.error||Error('Transaktion abgebrochen'));tx.onerror=()=>{};
    const fail=e=>{error=e;tx.abort();};
    try{work(tx,v=>value=v,fail);}catch(e){fail(e);}
  });}finally{db.close();}
}
const read=(store,key)=>transaction([store],'readonly',(tx,done)=>{const r=tx.objectStore(store).get(key);r.onsuccess=()=>done(r.result);});
export async function exists(){return Boolean(await read('meta','vault'));}
export async function initialize(pass){
  const id=crypto.randomUUID(), salt=bytes(16), iv=bytes(12), raw=bytes(32);
  try{
    const wrapped=await encrypt(await kek(pass,salt),iv,aad('wrap',id,ITERATIONS),raw);
    const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
    await transaction(['meta'],'readwrite',(tx,done,fail)=>{
      const s=tx.objectStore('meta'), r=s.get('vault');
      r.onsuccess=()=>{if(r.result){fail(Error('Tresor existiert bereits'));return;}
        s.add({format:FORMAT,id,salt,iv,wrapped,iterations:ITERATIONS,counter:0,head:0},'vault');done(true);};
    });
    return new Session(id,key);
  }finally{raw.fill(0);}
}
export async function unlock(pass){
  const m=await read('meta','vault');if(!m||m.format!==FORMAT||m.iterations!==ITERATIONS)throw Error('Tresorformat nicht unterstützt');
  let raw;
  try{raw=new Uint8Array(await decrypt(await kek(pass,m.salt),m.iv,aad('wrap',m.id,ITERATIONS),m.wrapped));
    const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
    return new Session(m.id,key);
  }catch{throw Error('Passphrase falsch oder Tresor beschädigt');}finally{raw?.fill(0);}
}
// Allocate a monotonically increasing nonce before encryption, committing the reservation separately.
// Crashes waste numbers, never reuse them. Restore/rekey not implemented: never restore this counter.
async function reserve(id,expected){
  return transaction(['meta'],'readwrite',(tx,done,fail)=>{
    const s=tx.objectStore('meta'),r=s.get('vault');
    r.onsuccess=()=>{const m=r.result;
      if(!m||m.id!==id||m.head!==expected){fail(Error('Revisionskonflikt: neu lesen'));return;}
      if(!Number.isSafeInteger(m.counter)||m.counter<0||m.counter>=Number.MAX_SAFE_INTEGER){fail(Error('Nonce-Limit erreicht'));return;}
      m.counter++;s.put(m,'vault');done(m.counter);
    };
  });
}
class Session{
  #id;#key;
  constructor(id,key){this.#id=id;this.#key=key;}
  lock(){this.#key=null;}
  #require(){if(!this.#key)throw Error('Tresor gesperrt');return this.#key;}
  async read(revision=null){
    const key=this.#require(),m=await read('meta','vault');
    if(!m||m.id!==this.#id)throw Error('Tresor geändert');
    const rev=revision??m.head;if(rev===0)return null;
    const r=await read('revisions',rev);
    if(!r||r.revision!==rev)throw Error('Revision fehlt');
    const result=validateTestRecord(JSON.parse(dec.decode(await decrypt(key,r.iv,aad('revision',this.#id,rev),r.ciphertext))));
    this.#require();if(result.revision!==rev)throw Error('Revision stimmt nicht');return result;
  }
  async save(record,expected){
    const key=this.#require();validateTestRecord(record);
    if(record.revision!==expected+1)throw Error('Ungültige Folge-Revision');
    const prev=await this.read();
    if((prev?.revision??0)!==expected||(prev&&prev.id!==record.id))throw Error('Revisionskonflikt: neu lesen');
    const counter=await reserve(this.#id,expected),iv=nonce(counter);
    const ciphertext=await encrypt(key,iv,aad('revision',this.#id,record.revision),enc.encode(JSON.stringify(record)));
    this.#require();
    return transaction(['meta','revisions'],'readwrite',(tx,done,fail)=>{
      const s=tx.objectStore('meta'),r=s.get('vault');
      r.onsuccess=()=>{const m=r.result;
        if(!this.#key||m?.id!==this.#id||m.head!==expected){fail(Error('Gesperrt oder Revisionskonflikt'));return;}
        tx.objectStore('revisions').add({revision:record.revision,iv,ciphertext},record.revision);
        m.head=record.revision;s.put(m,'vault');done(record.revision);
      };
    });
  }
}
