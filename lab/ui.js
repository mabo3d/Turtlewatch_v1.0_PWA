import {extractFile} from './adapters.js';
const $=id=>document.getElementById(id);
let controller=null,epoch=0,result=null;
const el=(tag,text)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;return x;};
function clear(){
 epoch++;controller?.abort();controller=null;result=null;$('lab-file').value='';$('lab-results').replaceChildren();$('lab-raw').textContent='';$('lab-warnings').replaceChildren();$('lab-progress').value=0;$('lab-status').textContent='';$('lab-cancel').disabled=true;$('lab-start').disabled=false;
}
function render(data){
 const panel=$('lab-results');panel.replaceChildren();
 $('lab-status').textContent=data.candidates.length+' unbestätigte Vorschläge. Keine Laborwerte gespeichert.';
 $('lab-warnings').replaceChildren(...data.warnings.map(x=>el('li',x)));
 if(!data.candidates.length)panel.append(el('p','Keine eindeutigen Laborzeilen erkannt. Rohtext prüfen.'));
 else for(const row of data.candidates){
  const card=el('article');card.className='card lab-row';card.append(el('h3',row.analyteId??'Parameter nicht zugeordnet'),el('p',row.source.sheet?'Blatt '+row.source.sheet+' · Zeile '+row.source.row:'Seite '+row.source.page+' · Zeile '+row.source.line));
  const fields=el('div');fields.className='lab-fields';
  for(const [key,name] of [['rawLabel','Parameter'],['rawValue','Messwert'],['rawUnit','Einheit'],['rawReference','Laborreferenz'],['rawDate','Entnahmedatum']]){
   const label=el('label',name),input=el('input');input.type='text';input.value=row[key];input.maxLength=500;input.autocomplete='off';input.addEventListener('input',()=>{row.correction??={};row.correction[key]=input.value;row.disposition='open';status.textContent='Korrekturentwurf';});label.append(input);fields.append(label);
  }
  card.append(fields);
  if(row.issues.length)card.append(el('p',row.issues.join(' · ')));
  const d=el('details'),summary=el('summary','Originalzeile');d.append(summary,el('pre',row.rawText));card.append(d);
  const review=el('button','Für spätere Übernahme vormerken'),discard=el('button','Verwerfen'),status=el('p','Unbestätigt');
  review.type=discard.type='button';review.onclick=()=>{row.disposition='staged';status.textContent='Vorgemerkt – nicht gespeichert';};discard.onclick=()=>{row.disposition='discarded';status.textContent='Verworfen – nicht gespeichert';};card.append(review,discard,status);panel.append(card);
 }
 $('lab-raw').textContent=data.kind==='xlsx'?data.raw.map(s=>s.sheet+'\n'+s.rows.map(r=>r.number+' | '+r.cells.map(c=>c.text).join(' | ')).join('\n')).join('\n\n'):data.raw.map(l=>'S.'+l.source.page+': '+l.text).join('\n');
}
export function initLab(){
 $('lab-clear').onclick=clear;
 $('lab-cancel').onclick=()=>{controller?.abort();$('lab-status').textContent='Abbruch angefordert';};
 $('lab-start').onclick=async()=>{
  if(!$('lab-fiction').checked){$('lab-status').textContent='Bitte bestätigen: ausschließlich fiktive Testdokumente.';return;}
  const file=$('lab-file').files[0];if(!file){$('lab-status').textContent='Bitte Datei auswählen.';return;}
  controller?.abort();const g=++epoch;controller=new AbortController();result=null;$('lab-results').replaceChildren();$('lab-raw').textContent='';$('lab-warnings').replaceChildren();$('lab-start').disabled=true;$('lab-cancel').disabled=false;
  try{const data=await extractFile(file,{signal:controller.signal,forceOCR:$('lab-force-ocr').checked,progress:(m,p)=>{if(g===epoch){$('lab-status').textContent=m;$('lab-progress').value=p;}}});
   if(g===epoch){result=data;render(data);}
  }catch(e){if(g===epoch)$('lab-status').textContent=e.name==='AbortError'?'Import abgebrochen':('Import fehlgeschlagen: '+e.message);}
  finally{if(g===epoch){controller=null;$('lab-start').disabled=false;$('lab-cancel').disabled=true;$('lab-file').value='';}}
 };
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();});
}
