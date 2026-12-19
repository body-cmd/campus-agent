import test from 'node:test';
import assert from 'node:assert/strict';
import { renderTutorMarkdown } from '../static/studio-tutor.js';
import { renderMarkdown } from '../static/markdown.js';
import { studioTranslator } from '../static/studio-copy.js';
import { languages } from '../static/i18n.js';

const message = '## **Steps**\n- Read <x>\n* Check\n1. Add\n2. Solve\n\nDone';
test('Tutor groups list types, formats headings and escapes untrusted text', () => {
  assert.equal(renderTutorMarkdown(message),
    '<h2><strong>Steps</strong></h2><ul><li>Read &lt;x&gt;</li><li>Check</li></ul><ol><li>Add</li><li>Solve</li></ol><p>Done</p>');
  assert.equal(renderTutorMarkdown('# <img>\r\n+ [x](javascript:bad)'),
    '<h1>&lt;img&gt;</h1><ul><li>[x](javascript:bad)</li></ul>');
});

test('chat keeps its exact paragraph and line-break output for the same reply', () => {
  assert.equal(renderMarkdown(message),
    '<p>## <strong>Steps</strong><br>- Read &lt;x&gt;<br>* Check<br>1. Add<br>2. Solve</p><p>Done</p>');
});

test('Studio has a tutor label and offline lesson for every shared language', () => {
  const labels = Object.keys(languages).map(code => {
    const t = studioTranslator(code);
    return [t('Tutor', '作业辅导'), t('Solve 3(x − 2) = 15.', '解方程 3(x − 2) = 15。')];
  });
  assert.deepEqual(labels, [
    ['作业辅导', '解方程 3(x − 2) = 15。'],
    ['作業輔導', '解方程 3(x − 2) = 15。'],
    ['Tutor', 'Solve 3(x − 2) = 15.'],
    ['学習相談', '3(x − 2) = 15 を解こう。'],
    ['학습 도우미', '3(x − 2) = 15를 푸세요.'],
    ['Tutor', 'Resuelve 3(x − 2) = 15.'],
    ['Tuteur', 'Résolvez 3(x − 2) = 15.'],
  ]);
});
