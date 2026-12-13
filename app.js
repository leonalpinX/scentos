import {parseFacets,facetChoices} from './facets.js';
import {pyramidView,pyramidFor} from './pyramids.js';
import {facetPicker,testsScreen,searchableNotes,hintButtons,escapeHTML as esc} from './experience.js';
import {dbOpen,getAll,get,put,remove,readState,seedIfEmpty,safeImport} from './db.js';
import {approvalLabel,associationKey,validateFragrance,validateProfile,newId,COLLECTION_STATES,DEFAULT_PROFILE_ID,today,VERSION} from './model.js';
import {recommend,OCCASION_OPTIONS} from './recommendation.js';
import {weatherAt} from './weather.js';
const $=s=>document.querySelector(s);
const view=$('#view'), messages=$('#messages'), profileSelector=$('#active-profile');
let activeProfileId=DEFAULT_PROFILE_ID,tab='recommend',editCatalogId=null,editTestId=null,cache=null;
let book={duefte:[]},targetId=null,requestSeq=0;
const neutralContext=()=>({desiredFacet:'',occasion:'kein_anlass',customOccasion:'',city:'',weatherMode:'none',manualTemperature:'',when:'',includeOrdered:false,approvedOnly:false});
let recommendationContext=neutralContext();
let recommendationResults=null,recommendationWeather=null,recommendationMessage='';
function resetRecommendation(switchProfile=false){
 requestSeq++;
 recommendationResults=null;recommendationWeather=null;recommendationMessage='';
 if(switchProfile)recommendationContext=neutralContext();
}
const words=s=>String(s??'').split(',').map(x=>x.trim()).filter(Boolean);
const opt=(value,text,selected=false)=>`<option value="${esc(value)}" ${selected?'selected':''}>${esc(text)}</option>`;
const nf=value=>(value==null?'':String(value));
const current=()=>cache.profiles.find(p=>p.id===activeProfileId);
const catalogs=()=>[...cache.catalog].sort((a,b)=>a.brand.localeCompare(b.brand,'de')||a.name.localeCompare(b.name,'de'));
const collectionFor=id=>cache.collections.find(x=>x.key===associationKey(activeProfileId,id));
const approvalFor=id=>cache.approvals.find(x=>x.key===associationKey(activeProfileId,id));
function announce(message,error=false){messages.innerHTML=`<div class="toast ${error?'error':''}">${esc(message)}</div>`;}
function field(title,name,value='',options={}){
  const {type='text',wide=false,required=false,placeholder='',min='',max='',step=''}=options;
  return `<label class="field ${wide?'wide':''}"><span>${esc(title)}</span><input type="${type}" name="${esc(name)}" ${step?'step="'+step+'"':''} value="${esc(value)}" placeholder="${esc(placeholder)}" ${required?'required':''} ${min!==''?`min="${min}"`:''} ${max!==''?`max="${max}"`:''}></label>`;
}
function dropdown(name,values,selected){return `<select name="${name}">${values.map(x=>opt(x[0],x[1],String(x[0])===String(selected))).join('')}</select>`;}
function panel(title,subtitle,content){return `<section class="panel"><h2>${esc(title)}</h2><p class="muted">${esc(subtitle)}</p>${content}</section>`;}
async function refresh(){const names=['catalog','profiles','collections','approvals','tests','wearLogs','settings'];cache=Object.fromEntries(await Promise.all(names.map(async n=>[n,await getAll(n)])));if(!cache.profiles.find(x=>x.id===activeProfileId))activeProfileId=cache.profiles[0]?.id||null;profileSelector.innerHTML=cache.profiles.map(x=>opt(x.id,x.name,x.id===activeProfileId)).join('');view.innerHTML=render();}
function render(){switch(tab){case 'recommend':return recommendationView();case 'catalog':return catalogView();case 'collection':return collectionView();case 'profile':return profileView();case 'tests':return testsView();case 'backup':return backupView();}}
function recField(label,name,value='',extra={}){return field(label,name,value,extra);}
function recommendationView(){
 const p=current();if(!p)return panel('Meine Duftempfehlung','',`<div class="empty">Lege zuerst ein Profil an.</div>`);
 const c=recommendationContext;
 if(c.desiredFacet&&!facetChoices(cache.tests,p.id).includes(c.desiredFacet))c.desiredFacet='';
 const owned=cache.collections.some(x=>x.profileId===p.id&&x.status==='vorhanden');
 const onboarding=owned?'':'<div class="notice">Wähle deine verfügbaren Düfte in der Sammlung aus. <button type="button" class="plain-link" data-action="go-collection">Sammlung öffnen</button></div>';
 const weatherText=recommendationWeather?`<div class="notice"><strong>${esc(recommendationWeather.city)}</strong> · ${esc(recommendationWeather.temperature)} °C (gefühlt ${esc(recommendationWeather.feelsLike??'–')} °C) · Feuchte: ${esc(recommendationWeather.humidity??'–')} % · ${recommendationWeather.forecast?'Regenrisiko':'Niederschlag'}: ${esc(recommendationWeather.precipitation??'–')} ${recommendationWeather.forecast?'%':'mm'} · ${recommendationWeather.forecast?'Prognose':'aktuelle Messwerte'} von <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a>.</div>`:'';
 const contextText=recommendationMessage?`<div class="notice">${esc(recommendationMessage)}</div>`:'';
 const filters=`<div class="rec-checks"><label><input name="includeOrdered" type="checkbox" ${c.includeOrdered?'checked':''}> Auch bestellte Proben berücksichtigen</label><label><input name="approvedOnly" type="checkbox" ${c.approvedOnly?'checked':''} ${p.approver?.mode==='none'?'disabled':''}> ${esc(approvalLabel(p)?'Nur mit Freigabe von '+p.approver.name:'Freigabe deaktiviert')}</label></div>`;
 const form=`<form id="recommend-form" class="stack">${facetPicker(cache,p,c.desiredFacet)}${onboarding}<div class="form-grid rec-fields"><label class="field"><span>Anlass</span>${dropdown('occasion',OCCASION_OPTIONS,c.occasion)}</label>
 ${recField('Eigener Anlass hat Vorrang','customOccasion',c.customOccasion,{placeholder:'z. B. Galerie, Weinprobe'})}
 <label class="field"><span>Wetterbezug</span>${dropdown('weatherMode',[['auto','Automatisch über Open-Meteo'],['manual','Temperatur manuell eingeben'],['none','Wetter nicht berücksichtigen']],c.weatherMode)}</label>
 ${recField('Geplanter Zeitpunkt (optional)','when',c.when,{type:'datetime-local'})}
 <div id="rec-city" ${c.weatherMode==='auto'?'':'hidden'}>${recField('Ort für Wetter (ohne GPS)','city',c.city,{placeholder:'Ortsname'})}</div>
 <div id="rec-temp" ${c.weatherMode==='none'?'hidden':''}>${recField('Temperatur in °C','manualTemperature',c.manualTemperature,{type:'number',min:-60,max:60,step:'any',placeholder:'Optional, z. B. 10'})}</div></div>
 ${filters}<button class="primary action" type="submit">Meine Top 3 berechnen</button></form>`;
 let resultHtml='';
 if(recommendationResults){
  resultHtml=`<h3 class="rec-heading">Deine Vorschläge</h3><p class="subtle">${c.desiredFacet?(recommendationResults.some(r=>r.facetMatch)?'Deine Facette hat Vorrang. Die Punktzahl zeigt die Passung zum übrigen Kontext.':'Keine direkte Übereinstimmung für „'+esc(c.desiredFacet)+'“. Hier siehst du Alternativen aus deiner Sammlung.'):'Die Punktzahl berücksichtigt Anlass, Wetter, Zeit, Bewertung und Profil.'}</p>`;
  if(!recommendationResults.length)resultHtml+='<div class="empty">Für diesen Filter keine geeigneten Düfte in deiner Sammlung. Prüfe den Besitzstatus oder den Approval-Filter.</div>';
  else resultHtml+=`<div class="item-list">${recommendationResults.map((r,i)=>{
   const f=r.fragrance;const factorNames={occasion:'Anlass',weather:'Wetter',time:'Tageszeit',rating:'Deine Bewertung',season:'Jahreszeit',profile:'Persönliche Eigenschaften'};
   const parts=Object.entries(r.breakdown).map(([k,v])=>`<li><strong>${esc(factorNames[k])}</strong> (${Math.round(v.weight*10)/10} %): ${esc(v.details)}${v.value===.5?' · neutral':''}</li>`).join('');
   const approval=r.approval===true?'<span class="pill">Freigegeben</span>':r.approval===false?'<span class="pill secondary-pill">Abgelehnt</span>':'<span class="pill secondary-pill">Freigabe offen</span>';
   return `<article class="item rec-result">${c.desiredFacet?`<div class="result-type">${r.facetMatch?'Passende Facette · '+esc(c.desiredFacet):'Alternative'}</div>`:''}<div class="row"><div><span class="brandname">#${i+1} · ${esc(f.brand)}</span><h3>${esc(f.name)} <small>${esc(f.concentration||'')}</small></h3></div><div class="rec-score" aria-label="Kontextwert ${r.score} von 100">${r.score.toLocaleString('de-DE',{maximumFractionDigits:1})}<span>/100</span></div></div><div class="row"><span class="pill">${esc(r.status==='vorhanden'?'In deiner Sammlung':'Bestellte Probe')}</span>${p.approver?.mode==='none'?'':approval}</div><p>${esc(r.reason)}</p><details><summary>Warum dieser Duft?</summary><ul class="rec-factors">${parts}</ul></details>${pyramidView(f,book)}<button class="plain-link" type="button" data-action="start-test" data-id="${esc(f.id)}">Dufttest erfassen</button></article>`;
  }).join('')}</div>`;
 }
 return `<section class="panel recommendations">${form}<div id="rec-output" aria-live="polite">${weatherText}${contextText}${resultHtml}</div><p class="subtle">Nur bei automatischem Wetter wird der Ortsname an <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a> übermittelt. Deine Dufttests bleiben lokal.</p></section>`;
}

function catalogView(){
 const f=cache.catalog.find(x=>x.id===editCatalogId)||{};
 const form=`<form id="catalog-form" class="stack"><div class="form-grid">
 ${field('Marke *','brand',f.brand??'',{required:true})}${field('Duftname *','name',f.name??'',{required:true})}
 ${field('Konzentration / Version','concentration',f.concentration??'',{placeholder:'z. B. Eau de Parfum'})}${field('Kollektion','collection',f.collection??'')}
 ${field('Duftnoten (kommagetrennt)','notes',f.notes?.join(', ')??'',{wide:true})}${field('Tags (kommagetrennt)','tags',f.tags?.join(', ')??'',{wide:true})}
 ${field('Datenquelle / URL','source',f.source??'',{wide:true})}
 </div><div class="controls"><button class="primary action" type="submit">${editCatalogId?'Änderungen speichern':'Parfum zum Katalog hinzufügen'}</button>${editCatalogId?'<button class="secondary action" type="button" data-action="cancel-catalog">Abbrechen</button>':''}</div></form>`;
 const cards=catalogs().map(x=>`<article class="card" data-scent="${esc(x.id)}"><span class="brandname">${esc(x.brand)}</span><h3>${esc(x.name)}</h3><div><span class="pill">${esc(x.concentration||'Ohne Konzentrationsangabe')}</span></div><p class="muted">${esc((x.notes?.length?x.notes:pyramidFor(x,book)?.hersteller.duftnoten||[]).join(' · ')||'Noch keine Duftnoten')}</p>${pyramidView(x,book)}<button type="button" class="plain-link" data-action="start-test" data-id="${esc(x.id)}">Duft testen</button><div class="controls"><button class="secondary action" data-action="edit-catalog" data-id="${esc(x.id)}">Bearbeiten</button></div></article>`).join('');
 return panel('Zentraler Duftkatalog',`${cache.catalog.length} Düfte, gemeinsam für alle Profile auf diesem Gerät.`,
 `<details class="catalog-editor" ${editCatalogId?'open':''}><summary>Parfum ${editCatalogId?'bearbeiten':'manuell ergänzen'}</summary><p class="subtle">Die Konzentration unterscheidet Varianten desselben Dufts. Persönliche Bewertungen gehören in die Dufttests.</p>${form}</details><label class="field"><span>Im Katalog suchen</span><input id="catalog-search" class="search" placeholder="Marke, Duft oder Note" type="search"></label><div id="catalog-results" class="card-grid">${cards}</div>`);
}
function collectionView(){const profile=current();if(!profile)return panel('Meine Sammlung','',`<div class="empty">Lege zuerst ein Profil an.</div>`);
 const mine=cache.collections.filter(x=>x.profileId===profile.id);const label=approvalLabel(profile);
 const rows=catalogs().map(f=>{
  const own=collectionFor(f.id),approval=approvalFor(f.id);
  const approvalEditor=label?`<form class="approval-form" data-id="${esc(f.id)}"><p class="subtle">${esc(label)} · lokal eingetragen</p><div class="row"><label class="field"><span>Freigabe</span>${dropdown('approved',[['pending','Noch nicht getestet'],['approved','Freigegeben'],['rejected','Abgelehnt']],approval?.approved===true?'approved':approval?.approved===false?'rejected':'pending')}</label><label class="field"><span>Kommentar</span><input name="note" value="${esc(approval?.note||'')}" placeholder="Optional"></label><button class="secondary action" type="submit">Freigabe speichern</button></div></form>`:'<p class="notice">Kotaro Lives Alone · Freigabe deaktiviert.</p>';
  return `<article class="item"><div class="row"><div><strong>${esc(f.brand)} · ${esc(f.name)}</strong><div class="subtle">${esc(f.concentration||'')}</div></div><span class="pill secondary-pill">${esc(own?.status||'Nicht in Sammlung')}</span></div><form class="collection-form" data-id="${esc(f.id)}"><div class="row"><label class="field"><span>Mein Status</span>${dropdown('status',[['none','Nicht in Sammlung'],...COLLECTION_STATES.map(x=>[x,x])],own?.status??'none')}</label><label class="field"><span>Menge (ml, optional)</span><input name="amountMl" type="number" step="0.1" min="0" value="${esc(nf(own?.amountMl))}"></label><button type="submit" class="secondary action">Sammlung speichern</button></div></form>${approvalEditor}</article>`;
 }).join('');
 return panel('Meine Sammlung',`${profile.name}: ${mine.length} Einträge. Nur dieses Profil wird geändert.`,rows?`<div class="item-list">${rows}</div>`:'<div class="empty">Keine Düfte im Katalog.</div>');
}
function profileView(){const p=current();
 const editor=p?`<form id="profile-form" class="stack"><div class="form-grid">${field('Profilname','name',p.name,{required:true})}
 <label class="field"><span>Approver-Konfiguration</span>${dropdown('approverMode',[['named','Name frei wählen'],['none','Kotaro Lives Alone']],p.approver.mode)}</label>
 <div class="approver-name-field" ${p.approver.mode==='none'?'hidden':''}>${field('Approver-Name','approverName',p.approver.name)}</div>
 ${field('Persönliche Eigenschaften, maximal fünf (kommagetrennt)','traits',p.traits.join(', '),{wide:true,placeholder:'Noch keine Eigenschaften erfasst'})}</div><button class="primary action" type="submit">Profil speichern</button></form>`:'';
 const solo=p?.approver?.mode==='none';
 return panel('Profile & Approver','Jedes Profil verwaltet seine eigene Sammlung und Freigabekonfiguration.',
 `${p?`<div class="notice">Aktives Profil: <strong>${esc(p.name)}</strong>. ${solo?'Approval ist deaktiviert (Kotaro Lives Alone).':`Dynamisches Label: <strong>${esc(approvalLabel(p))}</strong>.`}</div>`:''}<h3>Aktives Profil bearbeiten</h3>${editor}<hr style="border:0;border-top:1px solid #ebe9e1;margin:24px 0"><h3>Neues Profil anlegen</h3><form id="new-profile-form" class="stack"><div class="form-grid">${field('Profilname *','name','',{required:true})}<label class="field"><span>Approver</span>${dropdown('approverMode',[['named','Name frei wählen'],['none','Kotaro Lives Alone']],'named')}</label><div class="approver-name-field">${field('Name der freigebenden Person','approverName','')}</div></div><button class="secondary action" type="submit">Neues Profil erstellen</button></form><p class="subtle">Der Approver ist individuell pro Profil einstellbar. Persönliche Freigaben werden nur in diesem Browser gespeichert. Persönliche Eigenschaften fließen mit bis zu 5 % in die Bewertung des Kontexts ein.</p>`);
}
function testsView(){
 const p=current();
 return p?testsScreen({cache,p,editId:editTestId,targetId,book,field,option:opt,catalogs:catalogs()}):panel('Dufttests','','Bitte zuerst ein Profil anlegen.');
}
function backupView(){return panel('Lokale Datensicherung','JSON-Export und additive Importfunktion. Bestehende Einträge werden beim Import nicht überschrieben.',
 `<div class="notice warning"><strong>Wichtig:</strong> Lokale Browserdaten können bei Löschung des Website-Speichers verloren gehen. Der Export sichert die Daten in einer JSON-Datei. Keine Cloud-Synchronisierung.</div><div class="stack"><button id="export-data" class="primary action" type="button">Alle Profile und den Katalog als JSON exportieren</button><form id="import-form" class="stack"><label class="field"><span>ScentOS-Sicherung oder ursprüngliche v0.2-Masterdata-Datei importieren</span><input name="file" type="file" accept=".json,application/json" required></label><button class="secondary action" type="submit">Fehlende Einträge importieren</button></form></div><p class="subtle">Import ist absichtlich nur ergänzend: gleiche Schlüssel oder bereits bekannte Düfte werden übersprungen. Eine vollständige Wiederherstellung mit Überschreiben vorhandener Daten gehört nicht zu diesem Entwicklungsstand.</p>`);}

const inputVal=(form,name)=>form.elements.namedItem(name)?.value??'';
function getSubmittedProfile(form,existing={}){return validateProfile({
 id:existing.id??newId('profile'),name:inputVal(form,'name'),traits:form.id==='new-profile-form'?[]:words(inputVal(form,'traits')),
 approver:{mode:inputVal(form,'approverMode'),name:inputVal(form,'approverName')}
});}
async function handleSubmit(form){
 if(form.id==='recommend-form'){
  const seq=++requestSeq;
  const c={desiredFacet:inputVal(form,'desiredFacet'),occasion:inputVal(form,'occasion'),customOccasion:inputVal(form,'customOccasion').trim(),city:inputVal(form,'city').trim(),weatherMode:inputVal(form,'weatherMode'),manualTemperature:inputVal(form,'manualTemperature'),when:inputVal(form,'when'),includeOrdered:form.elements.namedItem('includeOrdered')?.checked===true,approvedOnly:form.elements.namedItem('approvedOnly')?.checked===true};
  const manual=c.weatherMode==='none'||c.manualTemperature===''?null:Number(c.manualTemperature);
  if(manual!==null&&(!Number.isFinite(manual)||manual < -60||manual>60))throw new Error('Die manuelle Temperatur muss zwischen -60 und 60 °C liegen.');
  const when=c.when?new Date(c.when):new Date();
  if(!Number.isFinite(when.getTime()))throw new Error('Ungültiger Zeitpunkt.');
  recommendationContext=c;
  recommendationWeather=null;recommendationMessage='';
  let temp=null,latitude=50.87;
  if(c.weatherMode==='manual'){
   temp=manual;recommendationMessage=temp===null?'Keine Temperatur eingegeben: Wetter wird neutral gewertet.':`Manuelle Temperatur: ${temp} °C`;
  } else if(c.weatherMode==='auto'){
   try {
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),8500);
    let w;
    try {w=await weatherAt(c.city,{when,signal:controller.signal});}
    finally {clearTimeout(timeout);}
    if(seq!==requestSeq)return;
    recommendationWeather=w;latitude=w.latitude;
    temp=Number.isFinite(w.feelsLike)?w.feelsLike:w.temperature;
    recommendationMessage=`Wetterheuristik nutzt ${temp} °C als gefühlte Temperatur. Luftfeuchte und Niederschlag sind sichtbar, aber noch nicht Teil des vorläufigen Scores.`;
   } catch(error) {
    if(seq!==requestSeq)return;
    temp=manual;recommendationMessage=manual!==null?`Wetter nicht abrufbar (${error.message}). Manuell eingegebene ${manual} °C verwendet.`:`Wetter nicht abrufbar (${error.message}). Wetterfaktor neutral; Empfehlung funktioniert auch offline.`;
   }
  } else recommendationMessage='Wetter bewusst nicht berücksichtigt (neutraler Wetterfaktor).';
  const profile=current();
  recommendationResults=recommend({...cache,profile,desiredFacet:c.desiredFacet,occasion:c.customOccasion?'sonstiges':c.occasion,customOccasion:c.customOccasion,temperature:temp,when,latitude,includeOrdered:c.includeOrdered,approvedOnly:c.approvedOnly});
  view.innerHTML=render();messages.innerHTML='';
  $('#rec-output')?.scrollIntoView({block:'nearest'});return;
 }
 resetRecommendation();
 if(form.id==='catalog-form'){
  const all=await getAll('catalog');const old=editCatalogId?all.find(x=>x.id===editCatalogId):null;
  const proposal={...(old||{}),id:old?.id||newId('scent'),brand:inputVal(form,'brand'),name:inputVal(form,'name'),concentration:inputVal(form,'concentration'),collection:inputVal(form,'collection'),notes:words(inputVal(form,'notes')),tags:words(inputVal(form,'tags')),source:inputVal(form,'source'),occasions:old?.occasions||[],seasons:old?.seasons||[]};
  await put('catalog',validateFragrance(proposal,all,old?.id));editCatalogId=null;await refresh();announce('Katalogeintrag lokal gespeichert.');return;
 }
 if(form.id==='profile-form'){
  await put('profiles',getSubmittedProfile(form,current()));await refresh();announce('Profil und Approver lokal gespeichert.');return;
 }
 if(form.id==='new-profile-form'){
  const p=getSubmittedProfile(form);await put('profiles',p);activeProfileId=p.id;resetRecommendation(true);await refresh();announce('Neues getrenntes Profil angelegt.');return;
 }
 if(form.classList.contains('collection-form')){
  const id=form.dataset.id,key=associationKey(activeProfileId,id),status=inputVal(form,'status');
  if(status==='none'){await remove('collections',key);}else{
    if(!COLLECTION_STATES.includes(status))throw new Error('Ungültiger Sammlungsstatus.');
    const raw=inputVal(form,'amountMl');const amount=raw===''?null:Number(raw);
    if(amount!==null&&(!Number.isFinite(amount)||amount<0))throw new Error('Ungültige Menge.');
    const old=await get('collections',key);await put('collections',{...old,key,profileId:activeProfileId,fragranceId:id,status,amountMl:amount,note:old?.note||''});
  }
  await refresh();announce('Sammlungsstatus nur für das aktive Profil gespeichert.');return;
 }
 if(form.classList.contains('approval-form')){
  const p=current();if(p?.approver?.mode==='none')throw new Error('Dieses Profil benötigt keine Freigabe.');
  const key=associationKey(activeProfileId,form.dataset.id),v=inputVal(form,'approved');
  if(!['pending','approved','rejected'].includes(v))throw new Error('Ungültiger Approval-Zustand.');
  const approved=v==='pending'?null:v==='approved';
  await put('approvals',{key,profileId:activeProfileId,fragranceId:form.dataset.id,approved,note:inputVal(form,'note')});
  await refresh();announce('Freigabe lokal erfasst.');return;
 }
 if(form.id==='test-form'){
  const fragranceId=inputVal(form,'fragranceId');if(!cache.catalog.some(x=>x.id===fragranceId))throw new Error('Unbekannter Duft.');
  const n=name=>{const x=inputVal(form,name);return x===''?null:Number(x);};
  const ranges=[['firstImpression',1,5],['sillage',1,5],['personalRating10',0,10],['longevityHours',0,240]];
  for(const [name,min,max] of ranges){const v=n(name);if(v!==null&&(!Number.isFinite(v)||v<min||v>max))throw new Error(`Ungültiger Wert bei ${name}.`);}
  const existing=editTestId?await get('tests',editTestId):null;
  if(editTestId&&(!existing||existing.profileId!==activeProfileId))throw new Error('Dieser Dufttest gehört nicht zum aktiven Profil.');
  if(n('personalRating10')!==null&&!Number.isInteger(n('personalRating10')))throw new Error('Bitte ganze Punkte von 0 bis 10 vergeben.');
  const facets=parseFacets(inputVal(form,'facets')),association=inputVal(form,'association').trim(),note=inputVal(form,'note');
  if(!facets.length&&!association&&!note.trim()&&!ranges.some(([name])=>n(name)!==null)&&existing?.overall==null)throw new Error('Gib mindestens eine Bewertung, eine Facette oder einen Eindruck ein.');
  await put('tests',{...existing,id:existing?.id??newId('test'),profileId:activeProfileId,fragranceId,date:inputVal(form,'date'),
   firstImpression:n('firstImpression'),sillage:n('sillage'),longevityHours:n('longevityHours'),overall:existing?.overall??null,
   personalRating10:n('personalRating10'),association,facets,note,updatedAt:new Date().toISOString()});
  editTestId=null;targetId=fragranceId;await refresh();
  announce('Dufttest gespeichert. '+(collectionFor(fragranceId)?.status==='vorhanden'?'Du kannst deine Facetten jetzt in den Empfehlungen auswählen.':'Für Empfehlungen kannst du den Duft in deiner Sammlung als vorhanden markieren.'));return;
 }
 if(form.id==='import-form'){
  const file=form.elements.namedItem('file')?.files?.[0];if(!file)throw new Error('JSON-Datei auswählen.');
  if(file.size>5_000_000)throw new Error('Die Importdatei darf maximal 5 MB groß sein.');
  const data=JSON.parse(await file.text());
  if(data?.format==='scentos-duftpyramiden-v1')throw new Error('Die Duftpyramiden sind bereits im Katalog integriert. Wähle hier eine persönliche Sicherung.');
  const results=await safeImport(data);await refresh();
  announce(`Import abgeschlossen: ${Object.values(results.added).reduce((a,b)=>a+b,0)} Einträge ergänzt; ${Object.values(results.skipped).reduce((a,b)=>a+b,0)} vorhandene übersprungen.`);return;
 }
}
view.addEventListener('submit',async e=>{
 e.preventDefault();
 const form=e.target;
 if(form.dataset.busy)return;
 form.dataset.busy='1';
 const submit=form.querySelector('[type="submit"]');
 if(submit)submit.disabled=true;
 const editing=form.id!=='recommend-form';
 if(editing)profileSelector.disabled=true;
 try{await handleSubmit(form);}
 catch(err){announce(err.message||String(err),true);}
 finally{
  delete form.dataset.busy;
  if(submit)submit.disabled=false;
  if(editing)profileSelector.disabled=false;
 }
});
function updateSuggestions(form){
 const container=$('#facet-suggestions');
 if(container)container.innerHTML=hintButtons(inputVal(form,'association'),facetChoices(cache.tests,activeProfileId),inputVal(form,'facets'));
}
function changeTab(name){
 const next=$('.tabs button[data-tab="'+name+'"]');
 if(next)next.click();
}
view.addEventListener('click',async e=>{
 const btn=e.target.closest('[data-action],#export-data');if(!btn)return;
 if(btn.dataset.action==='choose-facet'){
  const form=btn.closest('form');
  form.elements.namedItem('desiredFacet').value=btn.dataset.facet;
  for(const chip of form.querySelectorAll('[data-action="choose-facet"]'))chip.setAttribute('aria-pressed',String(chip===btn));
  resetRecommendation();$('#rec-output').innerHTML='';return;
 }
 if(btn.dataset.action==='add-facet'){
  const form=btn.closest('form'),input=form.elements.namedItem('facets');
  input.value=parseFacets([input.value,btn.dataset.facet]).join(', ');
  updateSuggestions(form);return;
 }
 if(btn.dataset.action==='start-test'){targetId=btn.dataset.id||null;changeTab('tests');return;}
 if(btn.dataset.action==='go-collection'){changeTab('collection');return;}
 if(btn.id==='export-data'){
  try{const state=await readState();const blob=new Blob([JSON.stringify({...state,appVersion:VERSION},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`scentos-backup-${today()}.json`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);announce('JSON-Datensicherung erstellt.');}catch(err){announce(err.message,true);}return;
 }
 if(btn.dataset.action==='edit-catalog'){editCatalogId=btn.dataset.id;await refresh();$('#catalog-form')?.scrollIntoView({behavior:'smooth'});}
 if(btn.dataset.action==='cancel-catalog'){editCatalogId=null;await refresh();}
 if(btn.dataset.action==='edit-test'){editTestId=btn.dataset.id;await refresh();$('#test-form')?.scrollIntoView({behavior:'smooth'});}
 if(btn.dataset.action==='cancel-test'){editTestId=null;await refresh();}
});
view.addEventListener('input',e=>{
 if(['association','facets'].includes(e.target.name))updateSuggestions(e.target.form);
 if(e.target.form?.id==='recommend-form'){resetRecommendation();$('#rec-output').innerHTML='';}
 if(e.target.id==='catalog-search'){
  const q=e.target.value.toLocaleLowerCase('de-DE');
  for(const card of view.querySelectorAll('[data-scent]')){
   const x=cache.catalog.find(f=>f.id===card.dataset.scent);
   card.hidden=!`${x.brand} ${x.name} ${searchableNotes(x,book).join(' ')} ${x.tags?.join(' ')}`.toLocaleLowerCase('de-DE').includes(q);
  }
 }
});
view.addEventListener('change',e=>{
 if(e.target.name==='weatherMode'){
  $('#rec-city').hidden=e.target.value!=='auto';
  $('#rec-temp').hidden=e.target.value==='none';
  if(e.target.value==='none')e.target.form.elements.namedItem('manualTemperature').value='';
 }
 if(e.target.name==='fragranceId'&&e.target.form?.id==='test-form'){
  const f=cache.catalog.find(x=>x.id===e.target.value);
  $('#test-pyramid').innerHTML=f?pyramidView(f,book):'';
 }
 if(e.target.name==='approverMode'){
  const wrap=e.target.closest('form');const input=wrap.querySelector('.approver-name-field');
  if(input){input.hidden=e.target.value==='none';const name=input.querySelector('input');name.required=e.target.value==='named';}
 }
});
profileSelector.addEventListener('change',async e=>{activeProfileId=e.target.value;editTestId=null;targetId=null;resetRecommendation(true);await refresh();messages.innerHTML='';});
$('.tabs').addEventListener('click',async e=>{const button=e.target.closest('button[data-tab]');if(!button)return;requestSeq++;tab=button.dataset.tab;if(tab!=='tests')targetId=null;editCatalogId=null;editTestId=null;for(const b of $('.tabs').querySelectorAll('button'))b.classList.toggle('active',b===button);await refresh();messages.innerHTML='';});
async function main(){
 try{
  const json=async path=>{const response=await fetch(path);if(!response.ok)throw new Error('Katalogdatei nicht geladen.');return response.json();};
  const [seed,reference]=await Promise.all([json('./scentos_public_catalog.json').catch(()=>null),json('./scentos_pyramids.json').catch(()=>null),dbOpen()]);
  if(seed)await seedIfEmpty(seed);
  else if(!(await getAll('profiles')).length)throw new Error('Katalog fehlt. Bitte die App einmal mit Internetverbindung öffnen.');
  if(reference?.duefte)book=reference;
  await refresh();
  if(!book.duefte.length)announce('Die Duftpyramiden sind derzeit nicht verfügbar. Die lokalen Daten bleiben erhalten.',true);
  if('serviceWorker' in navigator && location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
 }catch(err){announce(`Start fehlgeschlagen: ${err.message}. Starte die Anwendung über http://localhost oder HTTPS.`,true);view.innerHTML='<div class="panel"><h2>Speicher nicht verfügbar</h2><p>Für diese PWA wird IndexedDB benötigt. Browser-Einstellungen für Website-Daten prüfen.</p></div>';}
}
main();
