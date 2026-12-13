import {facetChoices, parseFacets, scentProfile} from './facets.js';
import {pyramidFor, pyramidView} from './pyramids.js';
import {today} from './model.js';

export const escapeHTML=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const esc=escapeHTML;
const filled=v=>v!==null && v!==undefined && v!=='';
const folded=s=>String(s).toLocaleLowerCase('de-DE').normalize('NFC').trim();

export function searchableNotes(f,book){
  const p=pyramidFor(f,book);
  if(!p) return f.notes||[];
  const {kopfnote,herznote,basisnote}=p.duftpyramide;
  return [...new Set([...(f.notes||[]),...p.hersteller.duftnoten,...p.hersteller.weitereNuancen,...kopfnote,...herznote,...basisnote])];
}

export function facetPicker(cache,p,selected){
  const list=facetChoices(cache.tests,p.id);
  const controls=['',...list].map(value=>`<button class="facet" type="button" data-action="choose-facet" data-facet="${esc(value)}" aria-pressed="${selected===value}">${esc(value||'Offen für alles')}</button>`).join('');
  return `<div class="facet-box"><span class="mini-title">Deine Facetten</span>
    <h2 id="facet-question">Wie möchtest du dich heute fühlen?</h2>
    <input type="hidden" name="desiredFacet" value="${esc(selected)}">
    ${list.length?`<div class="facet-list" role="group" aria-labelledby="facet-question">${controls}</div>
    <p class="subtle">Passende Düfte kommen zuerst. Innerhalb der Auswahl entscheidet der Kontext.</p>`:
    `<p>Halte beim Dufttest fest, wie du dich mit einem Duft fühlst. Dann kannst du hier eine deiner Facetten wählen.</p>
    <button type="button" class="secondary action" data-action="start-test">Erste Facette erfassen</button>`}
    </div>`;
}

// Suggestions are optional. Only a confirmed word in the facet field is saved.
const vocabulary=[
  ['Gelassenheit',/\b(ruhig\w*|ruhe|gelassen\w*|entspannt\w*|ausgeglichen\w*)\b/iu],
  ['Geborgenheit',/\b(geborgen\w*|behütet\w*|kuschel\w*|vertraut\w*)\b/iu],
  ['Wachheit',/\b(wach\w*|hellwach\w*|aufmerksam\w*|konzentriert\w*)\b/iu],
  ['Selbstvertrauen',/\b(selbstbewusst\w*|selbstsicher\w*|selbstvertrauen|souverän\w*)\b/iu],
  ['Leichtigkeit',/\b(unbeschwert\w*|leicht\w*|beschwingt\w*)\b/iu],
  ['Neugier',/\b(neugier\w*|neugierig\w*|entdeck\w*)\b/iu],
  ['Verspieltheit',/\b(verspielt\w*|spielerisch\w*)\b/iu],
  ['Zufriedenheit',/\b(zufrieden\w*|erfüllt\w*)\b/iu],
  ['Klarheit',/\b(klar\w*|aufgeräumt\w*|fokussiert\w*)\b/iu]
];
export function facetSuggestions(association,known,entered){
  const text=folded(association);
  const selected=new Set(parseFacets(entered).map(folded));
  const found=/\b(nicht|keine?|nie|weniger|ohne|weder)\b/iu.test(text)?[]:vocabulary.filter(([,re])=>re.test(text)).map(([label])=>label);
  return parseFacets([...found,...known]).filter(label=>!selected.has(folded(label))).slice(0,12);
}
export function hintButtons(association,known,entered){
  const items=facetSuggestions(association,known,entered);
  if(!items.length) return '';
  return `<span class="subtle">Aus deinen Stichworten und bisherigen Facetten · zum Übernehmen antippen</span><div class="facet-list">${items.map(f=>`<button class="facet" type="button" data-action="add-facet" data-facet="${esc(f)}">+ ${esc(f)}</button>`).join('')}</div>`;
}
export function ranking(cache,p){
  const scored=cache.catalog.map(f=>({f,...scentProfile(cache.tests,p.id,f.id)}))
    .filter(s=>filled(s.personalRating10))
    .sort((a,b)=>b.personalRating10-a.personalRating10 || a.f.name.localeCompare(b.f.name,'de'));
  if(!scored.length)return '';
  let place=0,previous=null;
  const rows=scored.map(({f,personalRating10,facets},i)=>{
    if(previous!==personalRating10)place=i+1;
    previous=personalRating10;
    return `<li><span class="place">${place}.</span><div><strong>${esc(f.name)}</strong><div class="subtle">${esc(f.brand)} · ${esc(f.concentration)}${facets.length?' · '+esc(facets.join(' · ')):''}</div></div><span class="score10">${esc(personalRating10)}/10</span></li>`;
  }).join('');
  return `<details class="ranking"><summary>Meine Rangliste · ${scored.length} bewertet</summary><ol>${rows}</ol></details>`;
}

export function testsScreen({cache,p,editId,targetId,book,field,option,catalogs}){
  const entries=cache.tests.filter(t=>t.profileId===p.id)
    .sort((a,b)=>String(b.date).localeCompare(String(a.date))||String(b.updatedAt||'').localeCompare(String(a.updatedAt||''))||String(a.id).localeCompare(String(b.id)));
  const edit=entries.find(t=>t.id===editId)||{};
  const initialId=edit.fragranceId??targetId??catalogs[0]?.id;
  const known=facetChoices(entries,p.id);
  const options=catalogs.map(f=>option(f.id,`${f.brand} · ${f.name} (${f.concentration||'ohne Konzentration'})`,f.id===initialId)).join('');
  const initial=cache.catalog.find(f=>f.id===initialId);
  const score=edit.personalRating10;
  const form=`<form id="test-form" class="stack">
  <div class="form-grid">
    <label class="field"><span>Duft</span><select name="fragranceId" required>${options}</select></label>
    ${field('Testdatum','date',edit.date??today(),{type:'date',required:true})}
    <div class="wide" id="test-pyramid">${initial?pyramidView(initial,book):''}</div>
  </div>
  <div class="facet-box">
    <span class="mini-title">Dein Eindruck</span>
    <h2><label for="scent-story">Wie fühlst du dich mit diesem Duft?</label></h2>
    <div class="stack">
      <label class="field"><span>Deine Assoziation</span><textarea id="scent-story" name="association" rows="3" placeholder="Eine Stimmung, eine Szene oder eine Erinnerung …">${esc(edit.association)}</textarea></label>
      ${field('Deine Facetten, mit Komma trennen','facets',parseFacets(edit.facets||[]).join(', '),{placeholder:'z. B. Gelassenheit, Leichtigkeit'})}
      <div id="facet-suggestions">${hintButtons(edit.association||'',known,edit.facets||[])}</div>
      ${field('Deine Bewertung von 0 bis 10','personalRating10',score??'',{type:'number',min:0,max:10,placeholder:'Offen'})}
      ${filled(edit.overall)?`<div class="subtle">Bisherige Bewertung · ${esc(edit.overall)}/5. Sie bleibt im Test erhalten.</div>`:''}
    </div>
  </div>
  <details class="more-test"${editId?' open':''}><summary>Duftwirkung und Notizen</summary><div class="form-grid">
    ${field('Erster Eindruck (1–5)','firstImpression',edit.firstImpression??'',{type:'number',min:1,max:5})}
    ${field('Sillage (1–5)','sillage',edit.sillage??'',{type:'number',min:1,max:5})}
    ${field('Haltbarkeit in Stunden','longevityHours',edit.longevityHours??'',{type:'number',min:0,max:240,step:'any'})}
    <label class="field wide"><span>Weitere Notizen</span><textarea name="note" rows="2">${esc(edit.note)}</textarea></label>
  </div></details>
  <div class="controls"><button class="primary action" type="submit">${editId?'Änderungen speichern':'Dufttest speichern'}</button>${editId?'<button class="secondary action" type="button" data-action="cancel-test">Abbrechen</button>':''}</div>
  </form>`;
  const history=entries.map(t=>{
    const f=cache.catalog.find(x=>x.id===t.fragranceId);
    const stats=[['Erster Eindruck',t.firstImpression,'/5'],['Sillage',t.sillage,'/5'],['Haltbarkeit',t.longevityHours,' h'],['Frühere Skala',t.overall,'/5']]
      .filter(([,v])=>filled(v)).map(([label,v,unit])=>esc(label+' '+v+unit)).join(' · ');
    return `<article class="item"><div class="row"><strong>${esc(f?.name||t.fragranceId)}${filled(t.personalRating10)?' · '+esc(t.personalRating10)+'/10':''}</strong><span class="subtle">${esc(t.date)}</span></div><div class="subtle">${esc(f?.concentration)}</div>
      <div class="facet-list">${parseFacets(t.facets||[]).map(v=>`<span class="pill">${esc(v)}</span>`).join('')}</div>
      ${t.association?`<p class="association">${esc(t.association)}</p>`:''}
      ${stats?`<p class="muted">${stats}</p>`:''}${t.note?`<p class="journal-note">${esc(t.note)}</p>`:''}
      <button class="secondary action" type="button" data-action="edit-test" data-id="${esc(t.id)}">Test bearbeiten</button></article>`;
  }).join('');
  return `<section class="panel"><span class="mini-title">Dufttests · ${esc(p.name)}</span>
    ${ranking(cache,p)}${form}<h3 class="rec-heading">Bisherige Dufttests</h3>
    ${history?`<div class="item-list">${history}</div>`:'<p class="muted">Noch kein Eintrag. Lass dir beim Testen Zeit und trag am besten einen Duft pro Tag.</p>'}</section>`;
}
