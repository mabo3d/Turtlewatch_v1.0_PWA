// Recognition only: never a medical interpretation, never a confirmed measurement.
const aliases=[['TSH',['TSH','TSH basal','TSH-basal','Thyreoidea-stimulierendes Hormon']],['FT3',['fT3','freies T3','free T3']],['FT4',['fT4','freies T4','free T4']],['TPO_AB',['TPO-AK','TPO AK','Anti-TPO','TPO-Antikörper']],['TG_AB',['TG-AK','Tg AK','Anti-Tg']],['TRAK',['TRAK','TSH-Rezeptor-AK']],['FERRITIN',['Ferritin']],['VITD',['25-OH-Vitamin D','25 OH Vitamin D','Vitamin D']],['HGB',['Hämoglobin','Haemoglobin','Hb','HGB']],['CRP',['CRP']],['WBC',['Leukozyten','WBC']],['RBC',['Erythrozyten','RBC']],['PLT',['Thrombozyten','PLT']],['FE',['Eisen']],['B12',['Vitamin B12','B12']],['CREAT',['Kreatinin','Creatinin']],['EGFR',['eGFR','GFR']],['CHOL',['Gesamtcholesterin','Cholesterin']],['HDL',['HDL-Cholesterin','HDL']],['LDL',['LDL-Cholesterin','LDL']]];
const fold=v=>String(v??'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
const map=new Map(aliases.flatMap(([id,labels])=>labels.map(label=>[fold(label),id])));
const texts=aliases.flatMap(([,a])=>a).sort((a,b)=>b.length-a.length);
const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const names=new RegExp('^('+texts.map(esc).join('|')+')(?=\\s|[:;|]|$)','i');
export function recognizeParameter(raw){return map.get(fold(raw))??null;}
export function readNumber(raw){
  const original=String(raw??'').trim();
  const match=original.match(/^(<=|>=|≤|≥|<|>|=)?\s*([+-]?\d+(?:[.,]\d+)?)$/);
  if(!match)return {value:null,comparator:null,issue:'Wert nicht eindeutig numerisch'};
  // 1.234/1,234 can be decimal or thousands; never resolve without user/context.
  const part=match[2];
  if(/^[+-]?\d{1,3}[.,]\d{3}$/.test(part))return {value:null,comparator:null,issue:'Dezimal-/Tausendertrennung prüfen'};
  const value=Number(part.replace(',','.'));
  return Number.isFinite(value)?{value,comparator:({'<':'LT','<=':'LTE','≤':'LTE','>':'GT','>=':'GTE','≥':'GTE','=':'EQ'})[match[1]]??'EQ',issue:null}:{value:null,comparator:null,issue:'Ungültige Zahl'};
}
function dateValid(y,m,d){const t=new Date(Date.UTC(+y,+m-1,+d));return t.getUTCFullYear()===+y&&t.getUTCMonth()===+m-1&&t.getUTCDate()===+d;}
export function normalizeDate(raw){
 const s=String(raw??'').trim();let m=s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
 if(m&&dateValid(m[1],m[2],m[3]))return s;
 m=s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
 if(m&&dateValid(m[3],m[2],m[1]))return [m[3],m[2].padStart(2,'0'),m[1].padStart(2,'0')].join('-');
 return null;
}
export function candidate({label='',value='',unit='',reference='',date='',flag='',source,rawText='',issues=[]}){
 const rawLabel=String(label),rawValue=String(value),rawUnit=String(unit),rawReference=String(reference),rawDate=String(date),rawFlag=String(flag);
 const n=readNumber(rawValue),analyteId=recognizeParameter(rawLabel),collectedAt=normalizeDate(rawDate);
 const notes=[...issues];if(!analyteId)notes.push('Parameterzuordnung offen');if(n.issue)notes.push(n.issue);if(!rawUnit)notes.push('Einheit fehlt');if(!rawReference)notes.push('Laborreferenz fehlt');if(!collectedAt)notes.push('Entnahmedatum fehlt / prüfen');
 return {rowId:crypto.randomUUID(),environment:'synthetic',reviewStatus:'pending',disposition:'open',analyteId,rawLabel,rawValue,rawUnit,rawReference,rawDate,rawFlag,rawText,source,value:n.value,comparator:n.comparator,collectedAt,unit:null,unitStatus:'unknown',reference:null,issues:notes};
}
// A labeled collection date is only a suggestion; multiple different labels remain unresolved.
function dateHint(lines){
 const hits=new Set();
 for(const l of lines){const m=l.text.match(/(?:Blutentnahme|Entnahmedatum|Probenentnahme|Abnahme(?:datum)?|sample date)\s*[:=]?\s*(\d{1,2}\.\d{1,2}\.\d{4}|\d{4}-\d{2}-\d{2})/i);if(m&&normalizeDate(m[1]))hits.add(m[1]);}
 return hits.size===1?[...hits][0]:'';
}
export function recognizeLines(lines){
 const hint=dateHint(lines),out=[];
 for(const l of lines){
  const original=String(l.text??'').trim();const label=original.match(names);if(!label)continue;
  const rest=original.slice(label[0].length).replace(/^\s*[:;|]?\s*/,'');
  const chunks=rest.split(/\s*\|\s*|\t+| {2,}/).filter(Boolean);
  let val,unit='',ref='',flag='';
  if(chunks.length>=2){[val,unit,ref='',flag='']=chunks;}
  else {
   const m=rest.match(/^((?:[<>]=?|[≤≥=])?\s*[+-]?\d+(?:[.,]\d+)?)(?:\s*([+\-↑↓HL*]+))?(?:\s+([^\s]+))?(?:\s+(.+))?$/i);
   if(m){val=m[1];flag=m[2]??'';unit=m[3]??'';ref=m[4]??'';}
   else val=rest;
  }
  out.push(candidate({label:label[1],value:val??'',unit,reference:ref,date:hint,flag,source:l.source,rawText:original,issues:hint?['Entnahmedatum aus Dokumentkopf prüfen']:[]}));
 }
 return out;
}
const headers={label:['parameter','analyt','analyte','untersuchung','test','bezeichnung','laborwert'],value:['wert','value','ergebnis','result','messwert'],unit:['einheit','unit'],reference:['referenz','referenzbereich','normbereich','reference','reference range'],date:['entnahmedatum','blutentnahme','datum','date'],flag:['flag','status','kennzeichnung']};
export function recognizeTable(rows,sheet){
 const out=[],warnings=[];let mapping=null;
 for(const row of rows){
  const cells=row.cells.map(c=>fold(c.text));const next={};
  for(const [key,names] of Object.entries(headers)){const matches=cells.map((c,i)=>names.includes(c)?i:-1).filter(i=>i>=0);if(matches.length===1)next[key]=matches[0];}
  if(next.label!==undefined&&next.value!==undefined){mapping=next;continue;}
  if(!mapping)continue;
  const at=k=>row.cells[mapping[k]]??{text:''};
  const label=at('label');if(!label.text.trim())continue;
  const value=at('value'),issues=[];
  if(value.formula)issues.push(value.cached?'Formelwert aus gespeichertem Ergebnis; keine Formelausführung':'Formel ohne gespeichertes Ergebnis');
  out.push(candidate({label:label.text,value:value.text,unit:at('unit').text,reference:at('reference').text,date:at('date').text,flag:at('flag').text,source:{type:'xlsx',sheet,row:row.number,column:mapping.value+1},rawText:row.cells.map(c=>c.text).join(' | '),issues}));
 }
 if(!mapping)warnings.push('Kein eindeutiger Parameter-/Wert-Spaltenkopf erkannt; Rohzellen prüfen.');
 return {candidates:out,warnings};
}
