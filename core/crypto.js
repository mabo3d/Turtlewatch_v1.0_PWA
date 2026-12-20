// Authenticated Web Crypto primitives; no persistent secrets.
import {ENVIRONMENT} from './contracts.js';
export const FORMAT=1, ITERATIONS=600000;
const enc=new TextEncoder();
export const aad=(...x)=>enc.encode(JSON.stringify(['TW',FORMAT,ENVIRONMENT,...x]));
export async function kek(pass,salt){
  if(typeof pass!=='string'||pass.length<12)throw Error('Test-Passphrase zu kurz');
  const material=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:ITERATIONS,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export const encrypt=(key,iv,additionalData,data)=>crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData,tagLength:128},key,data);
export const decrypt=(key,iv,additionalData,data)=>crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData,tagLength:128},key,data);
export function nonce(n){const iv=new Uint8Array(12);new DataView(iv.buffer).setBigUint64(4,BigInt(n));return iv;}
