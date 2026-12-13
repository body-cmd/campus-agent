import test from 'node:test';
import assert from 'node:assert/strict';
import { studyReply } from '../static/study-tools.js';

test('weighted mean supports Chinese punctuation and fractional credits', () => {
  assert.match(studyReply('加权均分 90 3，85 2'), /88\.00 .*5 学分/);
  assert.match(studyReply('计算加权均分：80×1.5\n100×0.5'), /85\.00/);
  for (const input of ['101 3', '80 0', '80 2, 90', '90 -2']) {
    assert.match(studyReply('加权均分 ' + input), /每行/);
  }
});

test('short plans include all stages and allocate the requested minutes', () => {
  const reply = studyReply('复习计划 高数 1天 每天25分钟');
  assert.match(reply, /第 1 天.*考点.*练习.*模拟/);
  assert.match(reply, /20 分钟.*5 分钟/);
  assert.match(studyReply('复习计划 英语 7天'), /第 5–7 天/);
  assert.match(studyReply('复习计划 英语 0天'), /请输入/);
});

test('ordinary school questions stay in chat', () => {
  assert.equal(studyReply('清华大学图书馆在哪里？'), null);
  assert.equal(studyReply('加权均分 怎么算？'), null);
});
