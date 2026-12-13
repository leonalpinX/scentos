import {normalized} from './model.js';

// Die erste Schreibweise bleibt für die Anzeige erhalten.
export function parseFacets(textOrArray){
  const values=Array.isArray(textOrArray)?textOrArray:[textOrArray];
  const labels=new Map();
  for(const value of values){
    if(typeof value!=='string')continue;
    for(const part of value.split(',')){
      const label=part.trim().replace(/\s+/g,' ');
      const key=normalized(label);
      if(key&&!labels.has(key))labels.set(key,label);
    }
  }
  return [...labels.values()];
}

function timestamp(value){
  const ms=typeof value==='string'?Date.parse(value):NaN;
  return Number.isFinite(ms)?ms:-Infinity;
}

// Testtag hat Vorrang. Ohne Bearbeitungszeit entscheidet die kleinere ID.
function newestFirst(a,b){
  const dayA=a.date??'', dayB=b.date??'';
  if(dayA!==dayB)return dayA>dayB?-1:1;
  const timeA=timestamp(a.updatedAt), timeB=timestamp(b.updatedAt);
  if(timeA!==timeB)return timeA>timeB?-1:1;
  const idA=String(a.id??''), idB=String(b.id??'');
  return idA===idB?0:idA<idB?-1:1;
}

// Ein unvollständiger Test verdrängt keine früher erfassten Angaben.
export function scentProfile(tests,profileId,fragranceId){
  const result={facets:[],association:'',personalRating10:null};
  if(!profileId||!fragranceId)return result;
  const rows=tests.filter(t=>t.profileId===profileId&&t.fragranceId===fragranceId);
  for(const t of rows.sort(newestFirst)){
    if(!result.facets.length)result.facets=parseFacets(t.facets);
    if(!result.association&&typeof t.association==='string')result.association=t.association.trim();
    const rating=t.personalRating10;
    if(result.personalRating10===null&&Number.isFinite(rating)&&rating>=0&&rating<=10){
      result.personalRating10=rating;
    }
    if(result.facets.length&&result.association&&result.personalRating10!==null)break;
  }
  return result;
}

export function facetChoices(tests,profileId){
  const groups=new Map();
  for(const t of tests){
    if(t.profileId!==profileId||!t.fragranceId)continue;
    if(!groups.has(t.fragranceId))groups.set(t.fragranceId,[]);
    groups.get(t.fragranceId).push(t);
  }
  const labels=[];
  for(const [id,rows] of groups)labels.push(...scentProfile(rows,profileId,id).facets);
  return parseFacets(labels).sort((a,b)=>a.localeCompare(b,'de'));
}
