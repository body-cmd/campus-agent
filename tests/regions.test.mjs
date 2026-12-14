import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizeSchoolQuery, schoolKeywords} from '../static/i18n.js';

const read = name => JSON.parse(readFileSync(new URL('../app/'+name+'.json',import.meta.url),'utf8'));

test('every directory entry has one area and a supported campus clock',()=>{
  const areas = read('school_areas');
  const schools = ['gdut','world','china','extended'].flatMap(s=>read('schools_'+s));
  assert.deepEqual(areas.flatMap(a=>a.ids).sort(),schools.map(s=>s.id).sort());
  for(const area of areas) assert.ok(new Intl.DateTimeFormat('en',{timeZone:area.zone}).format(new Date()));
});

test('search handles full-width, accent and regional names',()=>{
  const school = read('schools_extended').find(x=>x.id==='epfl');
  const terms = schoolKeywords({...school,area:{name:'瑞士',en:'Switzerland'}});
  for(const q of ['ＥＰＦＬ','Ecole polytechnique','瑞士','Switzerland']) assert.ok(terms.includes(normalizeSchoolQuery(q)));
});
