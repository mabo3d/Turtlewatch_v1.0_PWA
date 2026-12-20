import {unzipSync,strFromU8} from '../vendor/excel/fflate.mjs';
import {recognizeTable} from './recognition.js';
const get=(n,tag)=>[...n.getElementsByTagNameNS('*',tag)];
const first=(n,tag)=>get(n,tag)[0];
const text=(n,tag)=>first(n,tag)?.textContent??'';
function xml(files,path,required=true){
 const bytes=files[path];if(!bytes){if(required)throw Error('Excel-Struktur fehlt: '+path);return null;}
 const source=strFromU8(bytes);if(/<!DOCTYPE|<!ENTITY/i.test(source))throw Error('XML mit externen Entitäten nicht unterstützt');
 const doc=new DOMParser().parseFromString(source,'application/xml');if(doc.querySelector('parsererror'))throw Error('Ungültiges Excel-XML');return doc;
}
function targetPath(t){
 const u=new URL(t,'https://xlsx.invalid/xl/workbook.xml');
 if(u.origin!=='https://xlsx.invalid'||!u.pathname.startsWith('/xl/worksheets/')||u.search||u.hash)throw Error('Nichtlokale oder ungültige Blattreferenz');
 return u.pathname.slice(1);
}
function column(ref){
 const m=String(ref).match(/^([A-Z]+)\d+$/i);if(!m)throw Error('Ungültiger Zellbezug');
 let v=0;for(const c of m[1].toUpperCase())v=v*26+c.charCodeAt(0)-64;return v-1;
}
function excelDate(raw,date1904){
 const n=Number(raw);if(!Number.isFinite(n)||!Number.isInteger(n)||n<0||(!date1904&&n===60))return null;
 const epoch=date1904?Date.UTC(1904,0,1):Date.UTC(1899,11,31);
 const d=new Date(epoch+(n-(!date1904&&n>60?1:0))*86400000);
 return Number.isFinite(d.getTime())&&d.getUTCFullYear()>=1900&&d.getUTCFullYear()<=2100?d.toISOString().slice(0,10):null;
}
function isDateFormat(id,custom){
 if([14,15,16,17,22].includes(id))return true;
 const f=custom.get(id);return !!f&&/[dy]/i.test(f.replace(/"[^"]*"|\\.|\[[^\]]*\]/g,''))&&/m/i.test(f);
}
export function extractXlsx(buffer){
 const bytes=new Uint8Array(buffer);
 if(bytes.length>15*1024*1024||bytes[0]!==80||bytes[1]!==75)throw Error('Nur gültige XLSX-Dateien bis 15 MiB');
 let expanded=0,count=0;
 const files=unzipSync(bytes,{filter:f=>{
  if(++count>2000)throw Error('Zu viele ZIP-Einträge');
  if(f.name.startsWith('/')||f.name.split('/').includes('..'))throw Error('Ungültiger ZIP-Pfad');
  if(/vbaProject|activeX|externalLinks|embeddings|\.bin$/i.test(f.name))throw Error('Aktive/extern verknüpfte Arbeitsmappe nicht unterstützt');
  if(!f.name.endsWith('.xml')&&!f.name.endsWith('.rels'))return false;
  expanded+=f.originalSize;if(expanded>48*1024*1024||f.originalSize>16*1024*1024)throw Error('Excel-Entpacklimit überschritten');return true;
 }});
 const wb=xml(files,'xl/workbook.xml'),rels=xml(files,'xl/_rels/workbook.xml.rels');
 const paths=new Map(get(rels,'Relationship').filter(r=>r.getAttribute('Type')?.endsWith('/worksheet')&&r.getAttribute('TargetMode')!=='External').map(r=>[r.getAttribute('Id'),targetPath(r.getAttribute('Target'))]));
 const sharedDoc=xml(files,'xl/sharedStrings.xml',false),shared=sharedDoc?get(sharedDoc,'si').map(si=>get(si,'t').map(t=>t.textContent).join('')):[];
 const styles=xml(files,'xl/styles.xml',false);
 const custom=new Map(styles?get(styles,'numFmt').map(el=>[+el.getAttribute('numFmtId'),el.getAttribute('formatCode')]):[]);
 const xfs=styles?get(first(styles,'cellXfs')??styles,'xf').map(el=>+el.getAttribute('numFmtId')):[];
 const date1904=['1','true'].includes(first(wb,'workbookPr')?.getAttribute('date1904'));
 const sheets=get(wb,'sheet');if(sheets.length>20)throw Error('Maximal 20 Arbeitsblätter');
 const result={candidates:[],warnings:[],raw:[],kind:'xlsx'};let total=0;
 for(const sheet of sheets){
  const name=sheet.getAttribute('name')??'Blatt',rid=sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')??sheet.getAttribute('r:id');
  if(!paths.has(rid)){result.warnings.push(name+': Blatt nicht unterstützt');continue;}
  const doc=xml(files,paths.get(rid)),rows=[];
  for(const row of get(doc,'row')){
   if(++total>5000)throw Error('Maximal 5000 Tabellenzeilen');
   const cells=[];
   for(const c of get(row,'c')){
    const i=column(c.getAttribute('r'));if(i>=100)throw Error('Maximal 100 Spalten');
    const t=c.getAttribute('t'),raw=text(c,'v'),formula=!!first(c,'f'),cached=!!first(c,'v')&&raw!=='';
    let value=raw;
    if(t==='s'){if(!/^\d+$/.test(raw)||+raw>=shared.length)throw Error('Ungültiger Shared-String');value=shared[+raw];}
    else if(t==='inlineStr')value=get(c,'t').map(x=>x.textContent).join('');
    else if(t==='e')value='';
    else if((!t||t==='n')&&raw&&isDateFormat(xfs[+c.getAttribute('s')],custom))value=excelDate(raw,date1904)??raw;
    if(formula&&!cached)value='';
    if(value.length>8000)throw Error('Excel-Zelltext zu lang');
    cells[i]={text:value,raw,formula,cached};
   }
   for(let i=0;i<cells.length;i++)cells[i]??={text:'',raw:'',formula:false,cached:false};
   rows.push({number:+row.getAttribute('r')||rows.length+1,cells});
  }
  const parsed=recognizeTable(rows,name);result.candidates.push(...parsed.candidates);result.warnings.push(...parsed.warnings.map(x=>name+': '+x));
  result.raw.push({sheet:name,rows});
 }
 return result;
}
