import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import vm from 'node:vm';
import {migrateLegacy,validateBackup,planAdditiveImport,STORES} from '../model.js';
import {ranking,facetSuggestions,facetPicker,searchableNotes,testsScreen} from '../experience.js';

const asset=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const seed=()=>migrateLegacy(JSON.parse(asset('scentos_public_catalog.json')));
const sample=(i,score,fields={})=>({id:'row-'+i,fragranceId:seed().catalog[i].id,profileId:'profile-demo',date:'2025-08-09',personalRating10:score,...fields});

test('Eine leere Sammlung beginnt ohne erfundene Stimmungen',()=>{
 const data=seed();
 assert.match(facetPicker(data,data.profiles[0],''),/Erste Facette/);
 assert.equal(ranking(data,data.profiles[0]),'');
 assert.deepEqual(facetSuggestions('',[],''),[]);
});
test('Vorschläge sind lokal, freiwillig und wiederholen bereits gewählte Begriffe nicht',()=>{
 assert.deepEqual(facetSuggestions('Ruhig und neugierig',[],''),['Gelassenheit','Neugier']);
 assert.deepEqual(facetSuggestions('nicht entspannt',[],''),[]);
 assert.deepEqual(facetSuggestions('Ruhig',['Licht','LICHT'],'gelassenheit'),['Licht']);
});
test('Gleiche Werte teilen einen Platz, 0 und fehlende Bewertung bleiben unterscheidbar',()=>{
 const data=seed();
 data.tests=[sample(0,6),sample(1,6),sample(2,0),sample(3,null),sample(4,10,{profileId:'profile-b'})];
 const html=ranking(data,data.profiles[0]);
 assert.deepEqual([...html.matchAll(/class="place">(\d+)\./g)].map(m=>m[1]),['1','1','3']);
 assert.match(html,/0\/10/);assert.doesNotMatch(html,/10\/10/);
});
test('Ältere Daten bleiben beim ergänzenden Import unverändert, Testdaten sind exportierbar',()=>{
 const original=seed();
 original.tests=[sample(0,null,{overall:4,note:'älter'})];
 const incoming=structuredClone(original);
 incoming.tests[0].note='andere Notiz';
 incoming.tests.push(sample(1,0,{association:'Wind',facets:['Klarheit']}));
 const plan=planAdditiveImport(validateBackup(incoming),original);
 assert.deepEqual(plan.insert.tests,[incoming.tests[1]]);
 const combined=validateBackup(JSON.parse(JSON.stringify({...original,tests:[...original.tests,...plan.insert.tests]})));
 assert.equal(combined.tests[0].note,'älter');
 assert.equal(combined.tests[0].overall,4);
 assert.deepEqual(combined.tests[1],incoming.tests[1]);
 assert.ok(STORES.every(k=>planAdditiveImport(incoming,combined).added[k]===0));
});
test('Freitext und Profiltrennung im Testformular und in der Facettenwahl',()=>{
 const cache=seed(),p=cache.profiles[0];
 cache.tests=[sample(0,8,{facets:['<test>'],association:'</textarea><em>Text</em>'}),sample(1,5,{profileId:'profile-b',association:'anderes Profil'})];
 const html=testsScreen({cache,p,editId:'row-0',book:null,catalogs:cache.catalog,option:()=>'',field:()=>''})+facetPicker(cache,p,'');
 assert.match(html,/&lt;test&gt;/);
 assert.match(html,/&lt;em&gt;/);
 assert.doesNotMatch(html,/<test>|<em>|anderes Profil/);
});
test('Katalogsuche findet auch sekundäre Quellen und behält manuelle Noten',()=>{
 const book=JSON.parse(asset('scentos_pyramids.json'));
 for(const f of seed().catalog){
  const all=searchableNotes({...f,notes:['Manuell']},book);
  assert.ok(all.includes('Manuell'));
  assert.ok(book.duefte.find(r=>r.id===f.id).duftpyramide.basisnote.every(n=>all.includes(n)));
 }
});
test('Offline-Cache deckt alle importierten Module und Kataloge ab',async()=>{
 const hooks={},paths=[];
 const caches={open:async()=>({addAll:async rows=>paths.push(...rows)})};
 const self={addEventListener:(type,fn)=>{hooks[type]=fn},skipWaiting:()=>{}};
 vm.runInNewContext(asset('sw.js'),{self,caches});
 let ready;hooks.install({waitUntil:promise=>ready=promise});await ready;
 const walk=new Set(['app.js']);
 for(const file of walk)for(const [,source] of asset(file).matchAll(/from ['"]\.\/(.+?\.js)['"]/g))walk.add(source);
 for(const name of [...walk,'scentos_public_catalog.json','scentos_pyramids.json','index.html','pyramids.css','styles.css','assets/icon.svg','manifest.webmanifest'])assert.ok(paths.includes('./'+name),name);
 for(const path of paths)assert.ok(existsSync(new URL('../'+path,import.meta.url)),path);
});
