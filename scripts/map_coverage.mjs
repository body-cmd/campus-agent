import {readFileSync} from 'node:fs';
import {coverage} from '../static/map-routing.js';
const read = path => readFileSync(new URL('../static/'+path,import.meta.url),'utf8');
const path = read('map.js').match(/data\/gdut-map\/campus\.\w+\.geojson/)[0];
console.log(path,coverage(JSON.parse(read(path))));
