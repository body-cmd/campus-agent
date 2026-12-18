import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mountTutor} from '../static/studio-tutor.js';

function panel(options = {}) {
  const nodes = new Map();
  const root = {
    querySelector(key) {
      if (!nodes.has(key)) {
        const p = {};
        assert.ok(this.innerHTML.includes(key.slice(1,-1).replace('=', '="')), key);
        nodes.set(key, {focus(){}, querySelector:() => p, textContent:''});
      }
      return nodes.get(key);
    }
  };
  const state = {};
  mountTutor(root, {
    demo:false, en:true, load:() => null, save:value => state.saved = value,
    download:(...args) => state.file = args, toDoc:text => state.doc = text,
    notify:message => state.warning = message, ...options
  });
  const get = key => root.querySelector('[' + key + ']');
  return {state, get, click:key => get('data-' + key).onclick(),
    question:get('name=question'), work:get('name=work'), mode:get('name=mode'),
    status:get('role=status'), answer:get('data-answer')};
}

const headers = {'Content-Type':'text/event-stream; charset=utf-8'};

test('demo matches Chinese topics, keeps work local and exports only the lesson', async t => {
  const fetch = t.mock.method(globalThis,'fetch', () => {});
  const p = panel({en:false, demo:true, load:() => ({mode:'hint', work:'private'})});
  p.question.value = '牛顿第二定律';
  p.question.oninput();
  p.click('local');
  assert.equal(p.state.saved.topic, 2);
  assert.equal(p.get('data-hint').open, true);
  assert.equal(p.get('data-steps').open, false);
  p.click('notes');
  assert.match(p.state.doc,/向右.*3 m\/s²/s);
  assert.doesNotMatch(p.state.doc,/private/);
  await p.click('send');
  assert.equal(fetch.mock.callCount(), 0);
  p.click('clear');
  assert.equal(p.state.saved.work, '');
  assert.equal(p.state.saved.question, '');
});

test('online hint streams UTF-8 across byte boundaries, omits hidden work and supports export', async t => {
  const bytes = new TextEncoder().encode(': ping\r\ndata: {"content":"学"}\r\n\r\ndata: {"content":"<b>"}\n\ndata: [DONE]\n\n');
  const fetch = t.mock.method(globalThis,'fetch', async () => new Response(new ReadableStream({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
    }
  }),{headers}));
  const p = panel({load:() => ({mode:'hint', question:'probability', work:'private'})});
  p.click('local');
  assert.equal(fetch.mock.callCount(), 0);
  await p.click('send');
  const [url, request] = fetch.mock.calls[0].arguments;
  assert.equal(url, '/chat');
  assert.equal(request.method, 'POST');
  assert.match(JSON.parse(request.body).message, /one helpful hint.*probability/s);
  assert.doesNotMatch(request.body, /private/);
  assert.equal(p.answer.textContent,'学<b>');
  assert.match(p.status.textContent,/complete/);
  p.click('doc');
  p.click('save');
  assert.equal(p.state.doc, '学<b>');
  assert.equal(p.state.file[1],p.state.doc);
});

test('check mode requires work, enforces message limit and sends localized request', async t => {
  const fetch = t.mock.method(globalThis,'fetch', async () => new Response('data: {"error":"服务忙"}\n\n',{headers}));
  const p = panel({en:false});
  p.mode.value = 'check';
  p.mode.onchange();
  p.question.value = 'x'.repeat(3000);
  await p.click('send');
  p.work.value = 'y'.repeat(2000);
  await p.click('send');
  assert.equal(fetch.mock.callCount(),0);
  p.question.value = '2x = 4';
  p.work.value = 'x = 3';
  await p.click('send');
  const body = JSON.parse(fetch.mock.calls[0].arguments[1].body);
  assert.equal(body.language, 'zh-CN');
  assert.match(body.message,/检查.*2x = 4.*x = 3/s);
  assert.match(p.status.textContent,/服务忙/);
});

for (const [name, response, expected] of [
  ['rate limit', () => new Response(null,{status:429}), /Too many/],
  ['HTML', () => new Response('<html>'), /format/],
  ['empty', () => new Response('data: [DONE]\n\n',{headers}), /Empty/],
  ['truncated', () => new Response('data: {"content":"part"}\n\n',{headers}), /early/],
  ['invalid JSON', () => new Response('data: !\n\n',{headers}), /finish/],
  ['network', () => { throw new TypeError(); }, /finish/]
]) {
  test(name + ' leaves offline lessons and retry available', async t => {
    t.mock.method(globalThis,'fetch',response);
    const p = panel();
    p.question.value = 'essay';
    await p.click('send');
    assert.match(p.status.textContent,expected);
    assert.equal(p.get('data-send').hidden,false);
    assert.equal(p.get('data-local').disabled,false);
    p.click('local');
    assert.match(p.status.textContent,/Writing/);
  });
}

test('renders partial content before completion and keeps it after a stream error', async t => {
  let stream;
  const encoder = new TextEncoder();
  t.mock.method(globalThis, 'fetch', async () => new Response(new ReadableStream({
    start(controller) { stream = controller; }
  }), {headers}));
  const p = panel();
  p.question.value = 'Explain a loop';
  const pending = p.click('send');
  stream.enqueue(encoder.encode('data: {"content":"First step"}\n\n'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(p.answer.textContent, 'First step');
  assert.equal(p.question.disabled, true);
  stream.enqueue(encoder.encode('data: {"error":"Interrupted"}\n\n'));
  await pending;
  assert.match(p.status.textContent, /Interrupted/);
  assert.equal(p.answer.textContent, 'First step');
  assert.equal(p.question.disabled, false);
});

test('stop aborts an in-flight request without replacing cancellation status', async t => {
  t.mock.method(globalThis,'fetch', (_, {signal}) => new Promise((resolve,reject) => {
    signal.addEventListener('abort', () => reject(signal.reason));
  }));
  const p = panel();
  p.question.value = 'What is molarity?';
  const pending = p.click('send');
  p.click('stop');
  await pending;
  assert.match(p.status.textContent,/Stopped/);
  assert.equal(p.question.disabled,false);
});
