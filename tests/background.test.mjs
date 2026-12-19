import test from 'node:test';
import assert from 'node:assert/strict';

test('school background resolves selected photo and falls back to rice paper', async () => {
  const props = new Map();
  globalThis.document = { body: { style: { setProperty(k,v){props.set(k,v)}, removeProperty(k){props.delete(k)} }, setAttribute(k,v){this[k]=v}, removeAttribute(k){delete this[k]} } };
  globalThis.fetch = async () => ({ok:true, json: async()=>({gdut:'https://img/gdut.jpg'})});
  const mod = await import(`../static/school-background.js?${Date.now()}`);
  await mod.setSchoolBackground('gdut');
  assert.equal(props.get('--school-background-image'), 'url("https://img/gdut.jpg")');
  await mod.setSchoolBackground('unknown');
  assert.equal(props.has('--school-background-image'), false);
  assert.equal(document.body['data-school-background'], undefined);
});

test('a school cannot inherit another school photo', async () => {
  const props = new Map();
  globalThis.document.body.style = {setProperty(k,v){props.set(k,v)},removeProperty(k){props.delete(k)}};
  globalThis.fetch = async () => ({ok:true,json:async()=>({gdut:'https://img/gdut.jpg', tsinghua:'https://img/thu.jpg'})});
  const {setSchoolBackground} = await import('../static/school-background.js');
  await setSchoolBackground('harvard');
  assert.equal(props.has('--school-background-image'), false);
});
