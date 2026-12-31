import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {sceneFeatures} from '../static/map-view.js';
import {directory,search} from '../static/map-search.js';

const read = path => readFileSync(new URL('../static/'+path,import.meta.url));
const dataURL = read('map.js').toString().match(/data\/gdut-map\/campus\.\w+\.geojson/)[0];
const rows = directory(JSON.parse(read(dataURL)).features);
test('campus search ranks names, aliases and attached shops and skips unnamed buildings', () => {
  assert.equal(rows.filter(r => r.kind === 'building').length,78);
  assert.equal(search(rows,' 图 书 馆 ')[0].name,'广东工业大学图书馆');
  const sample = ['教学二楼','二楼','讲堂','食堂'].map((name,i) => ({name,aliases:i===2?['二楼']:[],related:i===3?['二楼']:[]}));
  assert.deepEqual(search(sample,'二楼').map(r => r.name),['二楼','讲堂','教学二楼','食堂']);
  assert.equal(search([{name:'A座',aliases:[],related:[]}],'Ａ-座').length,1);
});

let chromium;
try { ({chromium} = createRequire(import.meta.url)('playwright')); }
catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
test('local WebGL selection, first visit SW cache, offline reload and SVG fallback', {skip:!chromium}, async t => {
  const server = createServer((req,res) => {
    const path = req.url === '/map' ? 'map.html' : req.url.replace(/^\/(static\/)?/,'');
    if (path.includes('..')) return res.writeHead(400).end();
    try {
      const body = read(path);
      res.setHeader('Content-Type',({js:'text/javascript',css:'text/css',html:'text/html',geojson:'application/geo+json'})[path.split('.').pop()] || 'text/plain');
      res.end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(() => server.close());
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--enable-unsafe-swiftshader']});
  t.after(() => browser.close());
  const origin = 'http://127.0.0.1:'+server.address().port;
  const context = await browser.newContext();
  const external = [];
  context.on('request',r => { if (/^https?:/.test(r.url()) && !r.url().startsWith(origin+'/')) external.push(r.url()); });
  const page = await context.newPage();
  page.on('pageerror',err => t.diagnostic(err.message));
  page.on('console',msg => {if(msg.type()==='error') t.diagnostic(msg.text().slice(0,180));});
  page.setDefaultTimeout(15000);
  await page.addInitScript(() => Object.defineProperty(navigator,'hardwareConcurrency',{value:2}));
  await page.goto(origin+'/map');
  await page.waitForSelector('#labels span');
  await page.evaluate(() => {
    const proto = window.maplibregl.Map.prototype;
    const set = proto.setFeatureState;
    proto.setFeatureState = function(target, state) {
      const result = set.call(this,target,state);
      window.scene = this;
      window.selected = this.getFeatureState(target).selected;
      return result;
    };
  });
  await page.fill('input','图书馆');
  await page.press('input','Enter');
  await page.waitForSelector('#card:not([hidden])');
  assert.match(page.url(),/#place=gdut-dxc-b-/);
  assert.match(await page.textContent('#card h2'),/图书馆/);
  assert.ok(await page.isDisabled('#to'));
  assert.ok(await page.isHidden('#to'));
  await page.waitForFunction(() => window.selected === true);
  const link = page.url();
  assert.equal(await page.getAttribute('#dimension','aria-pressed'),'false');
  await page.click('#dimension');
  await page.waitForFunction(() => scene.getPitch() >= 44.99 && scene.loaded());
  assert.ok(await page.isVisible('#height-note'));
  assert.ok(await page.isVisible('#slow'));
  assert.equal(page.url(),link);
  assert.match(await page.textContent('#card h2'),/图书馆/);
  // Hit a visible library extrusion through the real canvas, not the search control.
  const point = await page.evaluate(() => {
    const key = new URLSearchParams(location.hash.slice(1)).get('place');
    const canvas = scene.getCanvas().getBoundingClientRect();
    for (let dy=-80;dy<=80;dy+=5) {
      const x=canvas.width/2, y=canvas.height/2+dy;
      const hit=scene.queryRenderedFeatures([x,y],{layers:['volumes']})[0];
      if (hit?.properties.key === key && hit.state.selected) return [canvas.left+x,canvas.top+y];
    }
  });
  assert.ok(point);
  const camera = await page.evaluate(() => ({center:scene.getCenter().toArray(),zoom:scene.getZoom(),pitch:scene.getPitch()}));
  await page.click('#close');
  assert.equal(await page.isVisible('#card'),false);
  await page.evaluate(camera => scene.jumpTo(camera) && true, camera);
  await page.waitForFunction(() => scene.loaded());
  await page.mouse.click(...point);
  await page.waitForSelector('#card:not([hidden])');
  await page.click('#flat');
  await page.waitForFunction(() => scene.getPitch() === 0);
  assert.equal(await page.isVisible('#height-note'),false);
  assert.equal(page.url(),link);
  assert.match(await page.textContent('#card h2'),/图书馆/);
  await page.waitForFunction(() => document.querySelector('#offline').textContent.includes('已就绪'));
  await page.evaluate(() => fetch('/static/data/gdut-class-times.json'));
  assert.equal(await page.evaluate(async () => Boolean(await caches.match('/static/data/gdut-class-times.json'))),false);
  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector('#labels span');
  assert.match(await page.textContent('#card h2'),/图书馆/);
  await page.addInitScript(() => {HTMLCanvasElement.prototype.getContext = () => null;});
  await page.reload();
  await page.waitForSelector('#map svg .selected');
  await page.addInitScript(() => {
    const create = document.createElementNS.bind(document);
    document.createElementNS = (ns,...args) => {
      if (ns.includes('svg')) throw Error('no SVG');
      return create(ns,...args);
    };
  });
  await page.reload();
  await page.waitForSelector('.directory-only');
  await page.fill('input','第一饭堂');
  await page.press('input','Enter');
  await page.waitForFunction(() => document.querySelector('#card h2').textContent === '第一饭堂');
  // Test-only response. The released snapshot has no field-verified entrances.
  const demo = await browser.newContext({serviceWorkers:'block'});
  const sample = JSON.parse(read(dataURL));
  const pair = sample.features.filter(f => f.properties.kind==='building' && f.properties.searchable).slice(0,2);
  const [a,b] = pair.map(f => f.id);
  const [x,y] = pair[0].properties.label;
  const coords = [[x,y],[x+0.001,y],[x+0.001,y+0.001]];
  pair.forEach((f,i) => {
    const id='test-entry-'+i;
    Object.assign(f.properties,{navigable:true,entrance_ids:[id]});
    sample.features.push({id,properties:{kind:'entrance',verified:true,building_id:f.id,osm_ref:'node/'+(1+i*2)}});
  });
  sample.features.push({id:'test-road',properties:{kind:'highway',node_ids:[1,2,3],walk_segments:[0,1]},
    geometry:{type:'LineString',coordinates:coords}});
  await demo.route('**/*.geojson',r => r.fulfill({json:sample}));
  const testPage = await demo.newPage();
  testPage.setDefaultTimeout(15000);
  await testPage.goto(origin+'/map#from='+a+'&to='+b);
  await testPage.waitForSelector('#dimension:visible');
  assert.match(await testPage.textContent('#distance'),/214 米 · 预计步行 3 分钟/);
  await testPage.evaluate(() => {
    const proto = window.maplibregl.GeoJSONSource.prototype;
    const setData = proto.setData;
    proto.setData = function(data) {
      if (this.id === 'walk') window.drawn = data.features;
      return setData.call(this,data);
    };
  });
  await testPage.click('#dimension');
  await testPage.click('#swap');
  await testPage.waitForURL('**/map#from='+b+'&to='+a);
  assert.equal(await testPage.getAttribute('#dimension','aria-pressed'),'true');
  await testPage.waitForFunction(() => window.drawn?.length === 1);
  assert.deepEqual(await testPage.evaluate(() => window.drawn[0].geometry.coordinates),[...coords].reverse());
  await testPage.goto(origin+'/map#from='+a+'&to=invalid');
  await testPage.waitForFunction(() => document.querySelector('#distance').textContent.includes('无可用路径'));
  assert.ok(await testPage.isDisabled('#share'));
  assert.deepEqual(await testPage.evaluate(() => window.drawn),[]);
  await demo.close();
  assert.deepEqual(external,[]);
});

test('only known volumes rise above the floor or parent roof', () => {
  const features = sceneFeatures(JSON.parse(read(dataURL)));
  const main = features.filter(f => f.properties.group === 'building');
  assert.equal(main.filter(f => !('h' in f.properties)).length,10);
  const parts = features.filter(f => f.properties.group === 'part');
  assert.equal(parts.length,33);
  for (const {properties:p} of parts) {
    assert.equal(p.base,main.find(f => f.properties.key === p.key).properties.h);
    assert.ok(p.h > p.base);
  }
  const base = {id:'b',properties:{kind:'building',height_m:8,base_m:0}};
  const raised = {properties:{kind:'part',parent_id:'b',base_m:12,height_m:16}};
  assert.equal(sceneFeatures({features:[base,raised]})[1].properties.base,12);
});
