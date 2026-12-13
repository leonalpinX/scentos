import test from 'node:test';
import assert from 'node:assert/strict';
import {parseFacets,facetChoices,scentProfile} from '../facets.js';
import {recommend} from '../recommendation.js';

const row=(fragranceId,extra={})=>({
  id:'test-'+fragranceId,profileId:'a',fragranceId,date:'2025-01-01',...extra
});
const catalog=['A','B','C','D'].map(id=>({id,brand:'Test',name:id}));
const run=(tests,options={})=>recommend({
  profile:{id:'a'},catalog,tests,when:new Date(2025,0,1,12),
  collections:catalog.map(f=>({profileId:'a',fragranceId:f.id,status:'vorhanden'})),...options
});

test('Facetten aus Text und Listen bleiben eindeutig und behalten ihre Schreibweise',()=>{
  assert.deepEqual(parseFacets(' Leicht , ,LEICHT , ganz    ruhig, '),['Leicht','ganz ruhig']);
  assert.deepEqual(parseFacets([' KühL ',null,'ku\u0308hl','frisch, frisch']),['KühL','frisch']);
  assert.deepEqual(parseFacets(undefined),[]);
});

test('Je Profil und Duft zählt pro Angabe der letzte ausgefüllte Test',()=>{
  const tests=[
    row('A',{id:'old',facets:['alt'],association:'  Wald  ',personalRating10:7,updatedAt:'2026-01-01T09:00:00Z'}),
    row('A',{id:'mid',date:'2025-01-02',facets:['neu','ruhig'],association:'  ',personalRating10:null}),
    row('A',{id:'new',date:'2025-01-03',facets:[],personalRating10:0}),
    row('A',{id:'other',date:'2025-01-04',profileId:'b',facets:['fremd'],association:'See',personalRating10:10}),
    row('B',{id:'other-scent',date:'2025-01-05',facets:['klar','Ruhig'],personalRating10:9})
  ];
  const expected={facets:['neu','ruhig'],association:'Wald',personalRating10:0};
  assert.deepEqual(scentProfile(tests,'a','A'),expected);
  assert.deepEqual(scentProfile([...tests].reverse(),'a','A'),expected);
  assert.deepEqual(scentProfile(tests,'b','B'),{facets:[],association:'',personalRating10:null});
  assert.deepEqual(facetChoices(tests,'a'),['klar','neu','ruhig']);
  assert.deepEqual(facetChoices(tests,'b'),['fremd']);
});

test('Am gleichen Testtag entscheidet die Bearbeitungszeit, sonst die kleinere ID',()=>{
  const older=row('A',{id:'test-alpha',personalRating10:4,facets:['alt']});
  const newer=row('A',{id:'test-02-alpha',personalRating10:8,facets:['neu']});
  for(const rows of [[older,newer],[newer,older]]){
    assert.equal(scentProfile(rows,'a','A').personalRating10,8);
    assert.deepEqual(facetChoices(rows,'a'),['neu']);
  }
  const edit={...older,updatedAt:'2025-01-01T09:00:00Z'};
  assert.equal(scentProfile([newer,edit],'a','A').personalRating10,4);
  assert.equal(scentProfile([{...newer,updatedAt:'2025-01-01T10:30:00+02:00'},edit],'a','A').personalRating10,4);
});

test('Die persönliche Bewertung einschließlich null Punkten ersetzt den bisherigen Mittelwert',()=>{
  const tests=[
    row('A',{overall:5,personalRating10:0}),row('B',{overall:1,personalRating10:9}),
    row('C',{overall:5,personalRating10:11}),row('C',{id:'second',overall:1,personalRating10:null}),
    row('C',{id:'foreign',profileId:'b',personalRating10:10})
  ];
  const out=run(tests,{catalog:catalog.slice(0,3)});
  assert.deepEqual(out.map(r=>r.fragrance.id),['B','C','A']);
  assert.deepEqual(out.map(r=>r.breakdown.rating.value),[.9,.5,0]);
  assert.match(out[0].breakdown.rating.details,/9\/10/);
  assert.match(out[1].breakdown.rating.details,/3,0\/5/);
  assert.match(out[2].breakdown.rating.details,/0\/10/);
});

test('Nur exakte eigene Facetten haben Vorrang, ohne Score oder Filter zu verändern',()=>{
  const tests=[
    row('A',{personalRating10:10,facets:['sehr ruhig'],association:'ruhig'}),
    row('B',{personalRating10:9}),row('C',{personalRating10:8,facets:['Ruhig']}),
    row('D',{personalRating10:0,facets:['ruhig'],association:'Früher Morgen'}),
    row('B',{id:'foreign',profileId:'b',facets:['ruhig'],association:'privat'})
  ];
  const normal=run(tests);
  assert.deepEqual(normal.map(r=>r.fragrance.id),['A','B','C']);
  assert.deepEqual(run(tests,{desiredFacet:' '}),normal);
  assert.deepEqual(run(tests,{desiredFacet:'unbekannt'}),normal);
  const ranked=run(tests,{desiredFacet:'  RUHIG  '});
  assert.deepEqual(ranked.map(r=>[r.fragrance.id,r.facetMatch]),[['C',true],['D',true],['A',false]]);
  assert.equal(ranked[0].score,normal[2].score);
  assert.match(ranked[1].reason,/ruhig.*Früher Morgen/);
  assert.doesNotMatch(JSON.stringify(ranked),/privat/);
  const limited=run(tests,{desiredFacet:'ruhig',approvedOnly:true,profile:{id:'a',approver:{mode:'named'}},
    approvals:[{profileId:'a',fragranceId:'A',approved:true}]});
  assert.deepEqual(limited.map(r=>r.fragrance.id),['A']);
});
