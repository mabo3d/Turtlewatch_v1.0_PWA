import {recognizeLines} from './recognition.js';
import {extractXlsx} from './xlsx.js';
const vendor=new URL('../vendor/',import.meta.url);
const local=path=>new URL(path,vendor).href;
const FILE_LIMIT=15*1024*1024,MAX_PIXELS=8_000_000;
const halt=signal=>{if(signal?.aborted)throw new DOMException('Abgebrochen','AbortError');};
let tesseract;
async function loadOCR(){
 if(globalThis.Tesseract)return globalThis.Tesseract;
 tesseract??=new Promise((resolve,reject)=>{
  const el=document.createElement('script');el.src=local('ocr/tesseract.js');el.onload=()=>resolve(globalThis.Tesseract);el.onerror=()=>reject(Error('Lokale OCR-Ressourcen fehlen'));document.head.append(el);
 });try{return await tesseract;}catch(e){tesseract=null;throw e;}
}
async function ocrCanvas(canvas,opts){
 halt(opts.signal);const api=await loadOCR();let worker;
 const abort=()=>worker?.terminate().catch(()=>{});
 opts.signal?.addEventListener('abort',abort,{once:true});
 try{
  worker=await api.createWorker(['deu','eng'],1,{workerPath:local('ocr/worker.min.js'),corePath:local('ocr/core/'),langPath:local('ocr/lang/'),workerBlobURL:false,cacheMethod:'none',gzip:true,logger:m=>opts.progress?.('OCR: '+m.status,Math.round((m.progress??0)*100))});
  halt(opts.signal);
  const r=await worker.recognize(canvas);halt(opts.signal);return {text:r.data.text,confidence:r.data.confidence};
 }finally{opts.signal?.removeEventListener('abort',abort);if(worker)await worker.terminate().catch(()=>{});}
}
function canvasSize(w,h){if(!w||!h)throw Error('Bildgröße ungültig');const scale=Math.min(1,Math.sqrt(MAX_PIXELS/(w*h)),3200/Math.max(w,h));const c=document.createElement('canvas');c.width=Math.max(1,Math.floor(w*scale));c.height=Math.max(1,Math.floor(h*scale));return c;}
async function imageCanvas(file){
 const url=URL.createObjectURL(file);
 try{const img=new Image();img.src=url;await img.decode();const c=canvasSize(img.naturalWidth,img.naturalHeight);const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);return c;}finally{URL.revokeObjectURL(url);}
}
function linesOf(text,source){return text.split(/\r?\n/).map((text,i)=>({text,source:{...source,line:i+1}})).filter(l=>l.text.trim());}
function pdfLines(content,page){
 const grouped=[];
 for(const item of content.items){if(typeof item.str!=='string'||!item.transform)continue;
  const x=item.transform[4],y=item.transform[5];let row=grouped.find(r=>Math.abs(r.y-y)<=3);
  if(!row){row={y,items:[]};grouped.push(row);}row.items.push({x,text:item.str});
 }
 return grouped.sort((a,b)=>b.y-a.y).map((row,i)=>({text:row.items.sort((a,b)=>a.x-b.x).map(x=>x.text).filter(x=>x.trim()).join(' '),source:{type:'pdf-text',page,line:i+1,y:row.y}})).filter(r=>r.text.trim());
}
async function extractPdf(file,opts){
 const pdfjs=await import('../vendor/pdf/pdf.mjs');pdfjs.GlobalWorkerOptions.workerSrc=local('pdf/pdf.worker.mjs');
 const task=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),cMapUrl:local('pdf/cmaps/'),cMapPacked:true,standardFontDataUrl:local('pdf/standard_fonts/'),wasmUrl:local('pdf/wasm/'),iccUrl:local('pdf/iccs/'),enableXfa:false,useSystemFonts:false,disableFontFace:true,maxImageSize:MAX_PIXELS,isEvalSupported:false});
 const abort=()=>task.destroy().catch(()=>{});opts.signal?.addEventListener('abort',abort,{once:true});
 const lines=[],warnings=[];try{
  const doc=await task.promise;if(doc.numPages>15)throw Error('Maximal 15 PDF-Seiten pro Testimport');
  for(let n=1;n<=doc.numPages;n++){
   halt(opts.signal);opts.progress?.('PDF-Seite '+n+'/'+doc.numPages,Math.round((n-1)/doc.numPages*100));
   const page=await doc.getPage(n);let extracted=pdfLines(await page.getTextContent(),n);
   if(opts.forceOCR||extracted.map(l=>l.text).join('').trim().length<25){
    const viewport=page.getViewport({scale:2});const c=canvasSize(viewport.width,viewport.height);const scaled=page.getViewport({scale:2*c.width/viewport.width});
    try{await page.render({canvas:c,canvasContext:c.getContext('2d'),viewport:scaled}).promise;const r=await ocrCanvas(c,opts);extracted=linesOf(r.text,{type:'pdf-ocr',page:n,confidence:r.confidence});warnings.push('Seite '+n+': OCR-Vorschläge immer am Original prüfen.');}finally{c.width=c.height=1;}
   }
   lines.push(...extracted);page.cleanup();
  }
  return {kind:'pdf',candidates:recognizeLines(lines),raw:lines,warnings};
 }finally{opts.signal?.removeEventListener('abort',abort);await task.destroy().catch(()=>{});}
}
export async function extractFile(file,opts={}){
 if(!file||file.size<1||file.size>FILE_LIMIT)throw Error('Datei fehlt oder größer als 15 MiB');
 halt(opts.signal);const ext=file.name.split('.').pop().toLowerCase();
 opts.progress?.('Datei lokal prüfen',0);
 let result;
 if(ext==='xlsx')result=extractXlsx(await file.arrayBuffer());
 else if(ext==='pdf')result=await extractPdf(file,opts);
 else if(['png','jpg','jpeg'].includes(ext)){
  const canvas=await imageCanvas(file);try{const r=await ocrCanvas(canvas,opts);const lines=linesOf(r.text,{type:'image-ocr',page:1,confidence:r.confidence});result={kind:'image',candidates:recognizeLines(lines),raw:lines,warnings:['OCR-Vorschläge am Original prüfen.']};}finally{canvas.width=canvas.height=1;}
 }else throw Error('Unterstützt: PDF, PNG, JPEG, XLSX. XLS/XLSM und andere Formate nicht unterstützt.');
 halt(opts.signal);opts.progress?.('Prüfvorschau bereit',100);return result;
}
