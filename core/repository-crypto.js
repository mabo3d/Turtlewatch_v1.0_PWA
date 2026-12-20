import {kek,encrypt,decrypt,ITERATIONS} from './crypto.js';
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
const bytes=n=>crypto.getRandomValues(new Uint8Array(n));
const context=(...args)=>enc.encode(JSON.stringify(['TW-REPO',2,'synthetic',...args]));
async function master(raw){return crypto.subtle.importKey('raw',raw,'HKDF',false,['deriveKey']);}
async function snapshotKey(root,salt,id,rev){return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt,info:context('snapshot-key',id,rev)},root,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
export async function makeRoot(pass,id){
  const salt=bytes(16),iv=bytes(12),raw=bytes(32);
  try{return {root:await master(raw),header:{format:2,id,iterations:ITERATIONS,salt,iv,wrapped:await encrypt(await kek(pass,salt),iv,context('wrap',id,ITERATIONS),raw)}};}
  finally{raw.fill(0);}
}
export async function openRoot(pass,h){
  if(!h||h.format!==2||h.iterations!==ITERATIONS||typeof h.id!=='string'||h.salt?.byteLength!==16||h.iv?.byteLength!==12)throw Error('Repository-Format nicht unterstützt');
  let raw;
  try{raw=new Uint8Array(await decrypt(await kek(pass,h.salt),h.iv,context('wrap',h.id,ITERATIONS),h.wrapped));return await master(raw);}
  catch{throw Error('Passphrase falsch oder Repository beschädigt');}finally{raw?.fill(0);}
}
// A fresh 256-bit salt derives a new per-write key; no persistent nonce counter.
// Even after a rollback/retry, salt + fresh independent IV avoid deterministic reuse.
// Full local rollback is not detectable without an independent trusted anchor.
export async function sealSnapshot(root,id,state){
  const salt=bytes(32),iv=bytes(12),revision=state.revision;
  const key=await snapshotKey(root,salt,id,revision);
  return {revision,salt,iv,ciphertext:await encrypt(key,iv,context('snapshot',id,revision),enc.encode(JSON.stringify(state)))};
}
export async function openSnapshot(root,id,record){
  if(!record||!Number.isSafeInteger(record.revision)||record.revision<0||record.salt?.byteLength!==32||record.iv?.byteLength!==12)throw Error('Ungültiger Snapshot');
  const key=await snapshotKey(root,record.salt,id,record.revision);
  const state=JSON.parse(dec.decode(await decrypt(key,record.iv,context('snapshot',id,record.revision),record.ciphertext)));
  if(state.revision!==record.revision)throw Error('Revisionskonflikt');
  return state;
}
