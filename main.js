import {initLab} from './lab/ui.js';
import {makeTestRecord} from './core/contracts.js';
import {exists,initialize,unlock} from './core/vault.js';
const $=id=>document.getElementById(id);
const modules=['Hauptdashboard','Tagesdokumentation','Befindenserfassung','Symptomverfolgung','Kalender','Dreimonatsverlauf','Medikamente','Supplementierung','Einflussfaktoren','Labor-Datenintegration','Befunderkennung','OCR/PDF','Parameterkatalog','Befundarchiv','Laboranalyse','Physiologische Simulation','Prognose','Prognosearchiv','Ist-Soll-Abweichung','Adaptives Lernen','Datenqualität','Wissensdatenbank','Modellversionierung','Import/Export','Backup/Restore','Einstellungen/Profile','Modulhilfe','PWA/Updates'];
const help={lab:'Nur fiktive Dateien. PDF, PNG, JPEG und XLSX werden lokal gelesen. Vorschläge mit dem Original vergleichen. Vormerken speichert nichts; die Vorschau wird beim Verlassen des Vordergrunds gelöscht.',dashboard:'Die Übersicht zeigt nur tatsächlich verfügbare Daten. Diese Version enthält noch keine Gesundheitsmodule.',vault:'Der Testtresor verwendet eine lokale IndexedDB und authentifizierte Verschlüsselung. Nur neutrale Testdaten. Kein Backup oder Sicherheitsreview – nicht für reale Daten einsetzen.',modules:'Diese Liste zeigt den Entwicklungsstand. Nicht implementierte Module sind keine anklickbaren Funktionen.',settings:'Die PWA speichert nur Programmressourcen im Cache. Installations- und Offline-Freigabe auf iPad stehen aus. Die Datenbank ist an Gerät und Origin gebunden.'};
let session=null,hasVault=false,busy=false,epoch=0,lastActivity=Date.now(),failedAt=0;
function route(){
  const target=location.hash.slice(1)||'dashboard';const valid=['dashboard','vault','lab','modules','settings'].includes(target)?target:'dashboard';
  document.querySelectorAll('.view').forEach(el=>el.hidden=el.id!==valid);
  document.querySelectorAll('#nav a').forEach(a=>a.getAttribute('href')==='#'+valid?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
}
window.addEventListener('hashchange',route);route();
initLab();
for(const name of modules){const el=document.createElement('article'),title=document.createElement('h2'),state=document.createElement('span');title.textContent=name;state.textContent=['Hauptdashboard','Einstellungen/Profile','Modulhilfe','PWA/Updates','Labor-Datenintegration','Befunderkennung','OCR/PDF'].includes(name)?'Grundgerüst · nicht abgenommen':'Geplant';el.append(title,state);$('module-list').append(el);}
document.querySelectorAll('[data-help]').forEach(b=>b.onclick=()=>{$('help-text').textContent=help[b.dataset.help];if(!$('help').open)$('help').showModal();});
function renderAuth(){
  $('auth').hidden=!!session;$('vault-open').hidden=!session;$('lock').hidden=!session;$('vault-status').textContent=session?'Testtresor geöffnet':'Gesperrt';
  $('auth-title').textContent=hasVault?'Testtresor entsperren':'Testtresor initialisieren';$('auth-button').textContent=hasVault?'Entsperren':'Testtresor anlegen';
}
function lock(){epoch++;session?.lock();session=null;$('passphrase').value='';$('demo-result').textContent='';$('vault-message').textContent='';renderAuth();}
$('lock').onclick=lock;
document.addEventListener('visibilitychange',()=>{if(document.hidden)lock();});
for(const event of ['pointerdown','keydown','input'])document.addEventListener(event,()=>lastActivity=Date.now(),{passive:true});
setInterval(()=>{if(session&&Date.now()-lastActivity>300000)lock();},1000);
$('auth-form').onsubmit=async e=>{
  e.preventDefault();if(busy)return;if(Date.now()-failedAt<1500){$('vault-message').textContent='Bitte kurz warten.';return;}
  const pass=$('passphrase').value;$('passphrase').value='';busy=true;$('auth-button').disabled=true;const generation=epoch;
  try{const next=hasVault?await unlock(pass):await initialize(pass);hasVault=true;
    if(epoch!==generation||document.hidden){next.lock();return;}session=next;lastActivity=Date.now();$('vault-message').textContent='';renderAuth();
  }catch(e){failedAt=Date.now();$('vault-message').textContent=e.message;try{hasVault=await exists();}catch{}renderAuth();}
  finally{busy=false;$('auth-button').disabled=false;}
};
async function demo(save){
  if(!session||busy)return;busy=true;const generation=epoch,s=session;$('save-demo').disabled=$('read-demo').disabled=true;
  try{let r=await s.read();if(save){r=makeTestRecord('Synthetischer Testwert',r);await s.save(r,r.revision-1);}
    if(generation===epoch)$('demo-result').textContent=r?'Testwert: '+r.payload+' · Revision '+r.revision:'Noch kein Datensatz vorhanden.';
  }catch(e){if(generation===epoch)$('demo-result').textContent=e.message;}
  finally{busy=false;$('save-demo').disabled=$('read-demo').disabled=false;}
}
$('save-demo').onclick=()=>demo(true);$('read-demo').onclick=()=>demo(false);
$('origin').textContent=location.origin;
$('request-persist').onclick=async()=>{try{$('persistent').textContent=await navigator.storage?.persist?.()?'Vom Browser zugesagt':'Nicht zugesagt / nicht verfügbar';}catch{$('persistent').textContent='Anfrage fehlgeschlagen';}};
async function verify(){
  const worker=navigator.serviceWorker?.controller;if(!worker){$('offline').textContent='Offline-Cache noch nicht aktiv';return;}
  try{const result=await new Promise((resolve,reject)=>{const c=new MessageChannel(),timer=setTimeout(()=>{c.port1.close();reject(Error());},3000);c.port1.onmessage=e=>{clearTimeout(timer);c.port1.close();resolve(e.data);};worker.postMessage('verify-shell',[c.port2]);});
    $('offline').textContent=result.ok?'App-Shell offline bereit':'App-Ressourcen unvollständig';
  }catch{$('offline').textContent='Offline-Status nicht verifiziert';}
}
$('refresh-cache').onclick=verify;
(async()=>{try{hasVault=await exists();renderAuth();}catch(e){$('auth-button').disabled=true;$('vault-message').textContent=e.message;}
  if(!isSecureContext||!navigator.serviceWorker){$('offline').textContent='Sicherer HTTPS-Kontext erforderlich';return;}
  try{navigator.serviceWorker.addEventListener('controllerchange',verify);await navigator.serviceWorker.register('./sw.js');await navigator.serviceWorker.ready;await verify();}catch{$('offline').textContent='Offline-Installation fehlgeschlagen';}
})();
