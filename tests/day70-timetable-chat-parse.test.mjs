import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  MAX_CHAT_MESSAGE_LEN,
  buildScheduleParsePrompt,
  isDuplicateCourse,
  parseScheduleChatJson,
  parseScheduleViaChat,
} from '../static/timetable-chat-parse.js';
import { plannerStore } from '../static/planner-store.js';

function makeSseResponse(chunks, status = 200) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      for (const c of chunks) {
        controller.enqueue(encoder.encode(c));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

test('Day 70 buildScheduleParsePrompt wraps pasted text within POST /chat 4000-char limit', () => {
  const prompt = buildScheduleParsePrompt('周一 08:30-10:05 高等数学 @教一201 1-16周');
  assert.match(prompt, /JSON/);
  assert.match(prompt, /高等数学/);
  assert.ok(prompt.length <= MAX_CHAT_MESSAGE_LEN);
  assert.throws(() => buildScheduleParsePrompt('   '));
  assert.throws(() => buildScheduleParsePrompt('课'.repeat(MAX_CHAT_MESSAGE_LEN)));
});

test('Day 70 parseScheduleChatJson parses clean and fenced JSON and rejects invalid payloads', () => {
  const fenced = '好的，解析如下：\n```json\n[{"name":"高等数学","weekday":1,"start":"08:30","end":"10:05","location":"教一201","weeks":"3-12周"},{"name":"坏课程","weekday":9,"start":"08:00","end":"09:00"}]\n```';
  const res = parseScheduleChatJson(fenced);
  assert.equal(res.ok, true);
  assert.equal(res.candidates.length, 1);
  assert.deepEqual(res.candidates[0], {
    name: '高等数学',
    weekday: 1,
    start: '08:30',
    end: '10:05',
    location: '教一201',
    weeks: '3-12周',
  });
  assert.equal(res.warnings.length, 1);

  assert.equal(parseScheduleChatJson('模拟回答：今天天气不错').ok, false);
  assert.equal(parseScheduleChatJson('[]').ok, false);
  assert.equal(parseScheduleChatJson('[{"name":"错时间","weekday":1,"start":"10:00","end":"09:00"}]').ok, false);
});

test('Day 70 parseScheduleViaChat calls POST /chat contract, deduplicates, and persists cleanly', async () => {
  let captured = null;
  const mockFetch = async (url, init) => {
    captured = { url, method: init.method, body: JSON.parse(init.body) };
    return makeSseResponse([
      'data: {"content":"```json\\n["}\n\n',
      'data: {"content":"{\\"name\\":\\"高等数学\\",\\"weekday\\":1,\\"start\\":\\"08:30\\",\\"end\\":\\"10:05\\",\\"location\\":\\"教一201\\",\\"weeks\\":\\"3-12周\\"},"}\n\n',
      'data: {"content":"{\\"name\\":\\"操作系统\\",\\"weekday\\":4,\\"start\\":\\"14:00\\",\\"end\\":\\"15:40\\",\\"location\\":\\"工学1号馆302\\",\\"weeks\\":\\"1-16周\\"}"}\n\n',
      'data: {"content":"]\\n```"}\n\n',
      'data: [DONE]\n\n',
    ]);
  };

  const result = await parseScheduleViaChat('周一 高等数学\n周四 操作系统', {
    fetchImpl: mockFetch,
    school: 'gdut',
    language: 'zh-CN',
  });

  assert.equal(captured.url, '/chat');
  assert.equal(captured.method, 'POST');
  assert.deepEqual(captured.body.history, []);
  assert.equal(captured.body.school, 'gdut');
  assert.equal(captured.body.language, 'zh-CN');
  assert.equal(result.ok, true);
  assert.equal(result.mode, 'llm');
  assert.equal(result.candidates.length, 2);

  // Dedupe & persistence check
  const backing = new Map();
  const storage = {
    getItem: k => (backing.has(k) ? backing.get(k) : null),
    setItem: (k, v) => backing.set(k, String(v)),
  };
  const store = plannerStore(storage, 'personal', 'timetable');
  store.write([{ id: 'e1', name: '高等数学', weekday: 1, start: '08:30', end: '10:05', location: '教一201', weeks: '3-12周' }]);

  assert.equal(isDuplicateCourse(store.read(), result.candidates[0]), true);
  assert.equal(isDuplicateCourse(store.read(), result.candidates[1]), false);

  const additions = result.candidates.filter(c => !isDuplicateCourse(store.read(), c)).map(c => ({ id: 'n1', ...c }));
  store.write(store.read().concat(additions));
  const reloaded = plannerStore(storage, 'personal', 'timetable');
  assert.equal(reloaded.read().length, 2);
  assert.equal(reloaded.read()[1].name, '操作系统');
  assert.equal(reloaded.read()[1].weeks, '1-16周');
});

test('Day 70 wires /chat parse button, editable preview, privacy note, and paper-ink CSS', () => {
  const src = readFileSync(new URL('../static/timetable.js', import.meta.url), 'utf8');
  assert.match(src, /parse-chat-preview/);
  assert.match(src, /parseScheduleViaChat/);
  assert.match(src, /tt-parse-edit-grid/);
  assert.match(src, /不索要教务密码或 Cookie/);

  const css = readFileSync(new URL('../static/planner.css', import.meta.url), 'utf8');
  const d70Css = css.slice(css.indexOf('/* Day 70'));
  assert.ok(css.includes('/* Day 70'));
  assert.doesNotMatch(d70Css, /#a63224/i);
  assert.match(d70Css, /prefers-reduced-motion: reduce/);
});
