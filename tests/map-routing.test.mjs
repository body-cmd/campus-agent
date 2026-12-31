import test from 'node:test';
import assert from 'node:assert/strict';
import {walker} from '../static/map-routing.js';

const entrance = (id,node,building_id,verified=true) => ({id,properties:{
  kind:building_id?'entrance':'gate',osm_ref:'node/'+node,building_id,verified,name:id}});
const building = (id,entrance_ids) => ({id,properties:{name:id,kind:'building',navigable:true,entrance_ids}});
const road = (node_ids,coordinates,extra={}) => ({geometry:{coordinates},properties:{
  highway:'footway',node_ids,walk_segments:node_ids.slice(1).map((_,i)=>i),...extra}});
const points = [[0,0],[0.001,0],[0.001,0.001]];
const data = {walk_speed_m_per_min:80,features:[
  building('A',['a','far']),building('B',['b']),building('C',['c']),building('D',['d']),
  entrance('a',1,'A'),entrance('far',4,'A'),entrance('b',3,'B'),entrance('c',5,'C'),
  entrance('d',2,'D',false),entrance('gate',4,null),
  road([1,2,3],points,{highway:'steps'}),road([4,1],[[-0.001,0],points[0]],{'oneway:foot':'yes'}),
  // An overpass shares coordinates but not OSM node IDs.
  road([5,6],[points[1],[0.001,-0.001]]),
]};
test('A* chooses reachable entrances, follows bends, measures each segment and respects foot direction',()=>{
  const {route,places}=walker(data);
  const path=route('A','B');
  assert.deepEqual(path.coordinates,points);
  assert.ok(Math.abs(path.distance-222.39)<0.01);
  assert.equal(path.minutes,path.distance/80);
  assert.equal(path.steps,true);
  assert.deepEqual(route('B','A').coordinates,[...points].reverse());
  assert.equal(route('gate','B').coordinates.length,4);
  assert.equal(route('B','gate'),null);
  assert.equal(route('A','C'),null);
  assert.ok(!places.has('D'));
  assert.equal(route('A','D'),null);
  assert.equal(route('A','unknown'),null);
});
