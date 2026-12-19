import { studentTranslator } from './student-copy.js';

const labels = {
  'zh-CN': ['我的课表', '截止提醒', '复习计划', '加权均分'],
  'zh-TW': ['我的課表', '截止提醒', '複習計畫', '加權平均'],
  en: ['Timetable', 'Deadlines', 'Study plan', 'Weighted mean'],
  fr: ['Emploi du temps', 'Échéances', 'Révisions', 'Moyenne pondérée'],
  es: ['Horario', 'Entregas', 'Plan de estudio', 'Media ponderada'],
  ja: ['時間割', '締め切り', '復習計画', '加重平均'],
  ko: ['시간표', '마감일', '학습 계획', '가중 평균'],
};

function average(text, translate) {
  const pairs = text.trim().split(/[\n,，;；]+/);
  let total = 0, credits = 0;
  for (const pair of pairs) {
    const match = /^(\d+(?:\.\d+)?)\s*(?:[xX×*\/]|\s+)\s*(\d+(?:\.\d+)?)$/.exec(pair.trim());
    if (!match || +match[1] > 100 || !(+match[2] >= .0001 && +match[2] <= 1000)) {
      return translate('每行填写分数和学分','One score and credit weight per line') + ' (0–100 / 0.0001–1000)';
    }
    total += match[1] * match[2];
    credits += +match[2];
  }
  const mean = (total / credits).toFixed(2);
  return `${translate('加权均分','Weighted mean')} ${mean} · ${+credits.toFixed(4)} ${translate('学分','credits')}`;
}

function plan(topic, days, minutes, translate) {
  if (!topic.trim() || !Number.isInteger(days) || days < 1 || days > 90 ||
      !Number.isInteger(minutes) || minutes < 10 || minutes > 480) {
    return translate('请输入科目、天数（1–90）和每天的分钟数（10–480）。','Enter a subject, days (1–90) and daily minutes (10–480).');
  }
  const stages = translate('梳理考点，标出薄弱章节|分章练习，记录错因|限时模拟，重做错题',
    'Map topics and identify gaps|Practice by topic and log mistakes|Take a timed test and revisit mistakes').split('|');
  const n = Math.min(3, days);
  const lines = [`${topic} · ${translate('每天投入的分钟数','Minutes per day')}: ${minutes}`];
  for (let i = 0; i < n; i++) {
    const start = Math.floor(i * days / n) + 1;
    const end = Math.floor((i + 1) * days / n);
    const range = start === end ? start : start + '–' + end;
    lines.push(translate('第 {range} 天','Day {range}').replace('{range}',range) + ' · ' + stages.slice(i, i === n - 1 ? 3 : i + 1).join(' / '));
  }
  const review = Math.round(minutes * .2);
  lines.push(translate('每天用 {task} 分钟完成任务，最后 {review} 分钟合上笔记回忆要点。',
    'Tasks: {task} min · Recall without notes: {review} min').replace('{task}',minutes-review).replace('{review}',review));
  return lines.join('\n');
}

export function studyReply(message, language = 'zh-CN') {
  const translate = studentTranslator(language);
  const input = message.normalize('NFKC');
  const scores = /^(?:计算|帮我算)?加权均分[\s:]+(\d[\s\S]*)$/.exec(input);
  if (scores) return average(scores[1], translate);
  const match = /^(?:帮我)?(?:制定)?复习计划[\s:]+(.{1,60}?)\s*(\d+)天(?:[,\s]*每天\s*(\d+)分钟)?$/.exec(input);
  if (match) return plan(match[1], +match[2], +(match[3] ?? 60), translate);
  return null;
}

const paths = [
  'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16M8 14h2m4 0h2m-8 3h2',
  'M21 12a9 9 0 1 1-9-9h3M8 11l4 4 9-10',
  'M3 5q5-2 9 1 4-3 9-1v14q-5-2-9 1-4-3-9-1zM12 6v14',
  'M5 3h14v18H5zM8 7h8M9 12h.1m5.9 0h.1M9 16h.1m5.9 0h.1',
];

export function installStudyTools(container, language) {
  const translate = studentTranslator(language);
  const dialog = document.createElement('dialog');
  dialog.className = 'study';
  dialog.setAttribute('aria-labelledby', 'tool-title');
  document.body.append(dialog);
  function openTool(index, title) {
    const isPlan = index === 2;
    dialog.innerHTML = `<form>
      <h2 id="tool-title">${title}</h2>
      ${isPlan ? `
        <label>${translate('复习科目','Subject')}<input name="topic" maxlength="60" required placeholder="${translate('高等数学','Calculus')}"></label>
        <label>${translate('复习天数','Days')}<input name="days" type="number" required min="1" max="90" value="7"></label>
        <label>${translate('每天投入的分钟数','Minutes per day')}<input name="minutes" type="number" required min="10" max="480" value="60"></label>` :
        `<label>${translate('每行输入一门课的分数和学分，用空格隔开','One score and credit weight per line')}<textarea name="scores" rows="5" required placeholder="90 3&#10;85 2"></textarea></label>`}
      <p class="hint">${translate('仅在本页计算。','Calculated locally in your browser.')}</p>
      <output></output>
      <div><button class="quiet-button" type="button">${translate('关闭','Close')}</button>
      <button class="button">${isPlan ? translate('生成计划','Create plan') : translate('计算均分','Calculate')}</button></div>
    </form>`;
    dialog.querySelector('button').onclick = () => dialog.close();
    const form = dialog.querySelector('form');
    form.oninput = () => form.querySelector('output').value = '';
    form.onsubmit = event => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(form));
      form.querySelector('output').value = isPlan ? plan(data.topic, +data.days, +data.minutes, translate) : average(data.scores, translate);
    };
    dialog.showModal();
  }
  (labels[language] ?? labels.en).forEach((title, i) => {
    const item = document.createElement(i < 2 ? 'a' : 'button');
    if (i < 2) item.href = '/planner#' + ['timetable', 'deadlines'][i];
    else item.onclick = () => openTool(i, title);
    item.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[i]}"/></svg>${title}`;
    container.append(item);
  });
}
