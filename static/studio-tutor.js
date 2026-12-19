import {robustFetch} from './fetch-utils.js';
import { renderMarkdown } from './markdown.js';

// Studio alone recognizes block markers. The shared renderer still escapes
// every piece of model text and validates links, including inside list items.
export function renderTutorMarkdown(raw) {
  const blocks = [];
  let tag = '', lines = [];
  function flush() {
    if (!lines.length) return;
    if (!tag) blocks.push(renderMarkdown(lines.join('\n')));
    else blocks.push(`<${tag}>${lines.join('')}</${tag}>`);
    lines = [];
    tag = '';
  }
  for (const line of raw.split(/\r\n?|\n/)) {
    const heading = /^ {0,3}(#{1,6})\s+(.+)$/.exec(line);
    const item = /^ {0,3}([-+*]|\d{1,9}[.)])\s+(.+)$/.exec(line);
    const next = item ? (/^\d/.test(item[1]) ? 'ol' : 'ul') : '';
    if (heading || next !== tag || !line.trim()) flush();
    if (heading || item) {
      // A single line always renders as one paragraph. Keep its inline HTML.
      const html = renderMarkdown((heading || item)[2]).slice(3, -4);
      if (heading) {
        const level = heading[1].length;
        blocks.push(`<h${level}>${html}</h${level}>`);
      } else {
        tag = next;
        lines.push(`<li>${html}</li>`);
      }
    } else if (line.trim()) lines.push(line);
  }
  flush();
  return blocks.join('');
}

// Each lesson pairs a concept with a problem, a first move, a solution and a check.
function lessons(t) {
  return [
    {
      match: /algebra|equation|\bx\b|\dx|代数|代數|대수|방정식|álgebra|ecuaci|équation|方程/i,
      title: t('Algebra · Linear equations', '代数 · 一元一次方程'),
      idea: t('Equality is a balance. Applying the same reversible operation to both sides preserves the solutions.', '等式像天平。对两边做相同的可逆运算，方程的解保持不变。'),
      problem: t('Solve 3(x − 2) = 15.', '解方程 3(x − 2) = 15。'),
      hint: t('Treat the parentheses as one quantity. What multiplies it?', '把括号内的式子看作一个整体。它乘了几？'),
      steps: t('Divide both sides by 3 to get x − 2 = 5. Add 2 to both sides, so x = 7.', '两边同除以 3，得到 x − 2 = 5。再同时加 2，得到 x = 7。'),
      check: t('Substitute into the original equation. Does 3(7 − 2) equal 15?', '把解代回原式。3(7 − 2) 等于 15 吗？')
    },
    {
      match: /probabil|statistics|coin|independent|概率|確率|機率|統計|硬幣|확률|통계|동전|estadística|statistique|moneda|统计|硬币|独立事件/i,
      title: t('Statistics · Independent events', '统计 · 独立事件'),
      idea: t('Independent events leave each other’s probabilities unchanged. Multiply their probabilities to find the chance of both.', '独立事件互不影响对方发生的概率。两者同时发生的概率等于各自概率的乘积。'),
      problem: t('Two independent fair coin flips. What is the chance of at least one head?', '独立抛两次均匀硬币，至少出现一次正面的概率是多少？'),
      hint: t('Which outcome has no heads?', '哪种结果一次正面都没有？'),
      steps: t('Two tails have probability ½ × ½ = ¼. All other outcomes qualify, so subtract from 1 to get ¾.', '两次都是反面的概率为 ½ × ½ = ¼。其余情况都符合要求，所以概率为 1 − ¼ = ¾。'),
      check: t('List HH, HT, TH, TT. Count each outcome once, including HH.', '列出正正、正反、反正、反反。正正也只算一次。')
    },
    {
      match: /physics|force|newton|accelerat|物理|牛頓|물리|가속도|física|fuerza|physique|accéléra|牛顿|加速度|合力/i,
      title: t('Physics · Net force', '物理 · 合力'),
      idea: t('For constant mass, acceleration points along the net force. Choose a positive direction before adding forces.', '质量不变时，加速度方向与合力方向相同。先选正方向，再将各力相加。'),
      problem: t('A 2 kg cart feels 10 N right and 4 N left. Find its acceleration.', '质量为 2 kg 的小车受到向右 10 N 和向左 4 N 的力，求加速度。'),
      hint: t('Take right as positive. What sign does the leftward force have?', '取向右为正。向左的力应该用什么符号？'),
      steps: t('Net force = 10 − 4 = 6 N. Divide by mass to get 6/2 = 3 m/s² to the right.', '合力为 10 − 4 = 6 N。除以质量得 6/2 = 3 m/s²，方向向右。'),
      check: t('Multiply mass by acceleration to recover 6 N. The larger force points right.', '质量乘以加速度应得到 6 N。较大的力向右。')
    },
    {
      match: /chemistry|molar|concentration|solution volume|化学|化學|濃度|화학|농도|química|concentración|chimie|浓度|摩尔/i,
      title: t('Chemistry · Molarity', '化学 · 物质的量浓度'),
      idea: t('Molarity measures moles of solute per litre of final solution.', '物质的量浓度表示每升最终溶液中溶质的物质的量。'),
      problem: t('A 250 mL solution contains 0.05 mol of sugar. Find its molarity.', '250 mL 糖溶液含糖 0.05 mol，求其物质的量浓度。'),
      hint: t('Convert millilitres to litres before dividing.', '先把毫升换算成升，再做除法。'),
      steps: t('250 mL = 0.25 L. Divide 0.05 mol by 0.25 L to get 0.20 mol/L.', '250 mL = 0.25 L。用 0.05 mol 除以 0.25 L，得到 0.20 mol/L。'),
      check: t('Four equal portions make one litre and contain 4 × 0.05 = 0.20 mol.', '四份等量溶液合计一升，共含糖 4 × 0.05 = 0.20 mol。')
    },
    {
      match: /python|code|loop|range\(|programming|编程|程式|迴圈|ループ|プログラミング|반복문|코드|bucle|código|boucle|循环|代码/i,
      title: t('Programming · Loop tracing', '编程 · 循环追踪'),
      idea: t('range(start, stop) includes start and excludes stop. Trace each update in order.', 'range(start, stop) 包含起点，不包含终点。按顺序记录每次更新。'),
      problem: t('What does this print?', '输出是什么？') + '\ns = 0\nfor i in range(1, 4):\n    s += i\nprint(s)',
      hint: t('List the values of i before computing s.', '先列出 i 的取值，再计算 s。'),
      steps: t('i runs through 1, 2, 3. The running total goes from 0 to 1, 3, then 6. The final line prints 6.', 'i 依次为 1、2、3。总和从 0 变为 1、3、6。最后一行输出 6。'),
      check: t('The print line is outside the loop. Expect one output and no addition of 4.', 'print 在循环外，只输出一次，求和时不包含 4。')
    },
    {
      match: /essay|evidence|writ|claim|argument|写作|論點|論文|作文|글쓰기|주장|redacción|ensayo|rédaction|dissertation|论点|论据|论文/i,
      title: t('Writing · Evidence and claims', '写作 · 论据与论点'),
      idea: t('A defensible claim matches the population and the outcome you measured. A preference survey alone cannot establish a causal effect.', '论点应与调查人群和测量指标相符。仅凭偏好调查无法证明因果关系。'),
      problem: t('18 of 30 classmates prefer recorded lectures. Can we claim recordings raise grades?', '30 名同学中有 18 人偏好录播课。能否据此断言录播能提高成绩？'),
      hint: t('What did the survey actually measure?', '问卷实际测量了什么？'),
      steps: t('18/30 = 60%. A supported sentence is “In our class survey, 60% of respondents preferred recordings.” Grades were never measured.', '18/30 = 60%。可以写成“在本班调查中，60% 的受访者更喜欢录播课。”调查没有测量成绩。'),
      check: t('Underline the group and verb in your claim. Can you point to evidence for both?', '画出论点中的群体和动词。两者都有对应证据吗？')
    }
  ];
}

class TutorError extends Error {}

export async function streamAnswer(response, append, t) {
  if (!response.ok) throw new TutorError(response.status === 429
    ? t('Too many requests. Try again later.', '请求过于频繁，请稍后重试。')
    : t('Tutor unavailable', '在线辅导暂不可用') + ' (' + response.status + ')');
  if (!response.body || !/^text\/event-stream(?:\s*;|$)/i.test(response.headers.get('content-type') || ''))
    throw new TutorError(t('Unexpected response format.', '响应格式异常。'));

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = '', data = [], skipLF = false;
  try {
    while (true) {
      const {value, done} = await reader.read();
      if (done) throw new TutorError(t('Connection ended early.', '连接提前中断。'));
      let chunk = decoder.decode(value, {stream:true});
      if (!chunk) continue;
      if (skipLF && chunk.startsWith('\n')) chunk = chunk.slice(1);
      skipLF = chunk.endsWith('\r');
      const lines = (pending + chunk).split(/\r\n|\r|\n/);
      pending = lines.pop();
      for (const line of lines) {
        if (line.startsWith('data:')) data.push(line.slice(5).trimStart());
        if (line || !data.length) continue;
        const raw = data.join('\n');
        data = [];
        if (raw === '[DONE]') return;
        if (!raw) continue;
        const event = JSON.parse(raw);
        if (typeof event.error === 'string' && event.error) throw new TutorError(event.error);
        if (typeof event.content === 'string') append(event.content);
      }
    }
  } finally {
    reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

const mounted = new WeakMap();

export function mountTutor(root, api) {
  mounted.get(root)?.();
  const t = api.t ?? ((en, zh) => api.en ? en : zh);
  const cards = lessons(t);
  const modes = {
    explain: [t('Guided explanation', '分步讲解'), t('Explain the key concept, walk through the reasoning and finish with a practice question.', '说明核心概念，逐步解释推理，最后出一道练习题。')],
    hint: [t('One hint', '给个提示'), t('Give just one helpful hint. Do not reveal the answer.', '只给一条有用的提示，不要透露答案。')],
    check: [t('Check my work', '检查解题过程'), t('Check my reasoning. Identify the first error and suggest how to fix it, or explain why it works.', '检查我的推理，指出第一处错误并提示如何修改，或解释为什么正确。')]
  };
  const questionLabel = t('Question or homework problem', '知识问题或作业题'),
    workLabel = t('My work', '我的解题过程'),
    answerLabel = t('Tutor reply', '辅导回复');
  root.innerHTML = `
    <div class="studio-tutor" lang="${api.language ?? t('en','zh-CN')}">
      <div class="tutor-draft">
        <label>${questionLabel}<textarea name="question" rows="4" maxlength="3600" dir="auto" spellcheck="false"></textarea></label>
        <label>${t('Help me with', '辅导方式')}<select name="mode">
          ${Object.entries(modes).map(([key,[label]]) => `<option value="${key}">${label}</option>`).join('')}
        </select></label>
        <label data-work hidden>${workLabel}<textarea name="work" rows="4" maxlength="3600" dir="auto" spellcheck="false"></textarea></label>
        <small>${api.demo ? t('Offline practice. Drafts stay on this device.', '离线练习。草稿仅保存在本机。')
          : t('Drafts stay here. “Ask online” sends your question and, in check mode only, your work. Omit personal details.', '草稿仅保存在本机。“在线提问”会发送问题，仅在检查模式下附上解题过程。请隐去个人信息。')}</small>
        <div class="tutor-actions">
          <button type="button" data-local>${t('Find offline lesson', '查找离线课程')}</button>
          <button type="button" data-send ${api.demo ? 'hidden' : ''}>${t('Ask online', '在线提问')}</button>
          <button type="button" data-stop hidden>${t('Stop', '停止')}</button>
          <button type="button" data-clear>${t('Clear draft', '清空草稿')}</button>
        </div>
        <div role="status"></div>
        <section data-reply hidden><h3>${answerLabel}</h3><div data-answer dir="auto"></div>
          <div class="tutor-actions"><button type="button" data-doc>${t('Add reply to document', '将回复加入文档')}</button>
          <button type="button" data-save>${t('Download reply', '下载回复')}</button></div>
        </section>
      </div>
      <section class="tutor-lessons">
        <label>${t('Offline library', '离线知识库')}<select name="topic">
          ${cards.map((c,i) => `<option value="${i}">${c.title}</option>`).join('')}
        </select></label>
        <p data-idea></p>
        <strong>${t('Try it', '试一试')}</strong>
        <p data-problem></p>
        <details data-hint><summary>${t('Hint', '提示')}</summary><p></p></details>
        <details data-steps><summary>${t('Worked example', '解题示范')}</summary><p></p></details>
        <details data-check><summary>${t('Self-check', '自查')}</summary><p></p></details>
        <button type="button" data-notes>${t('Add lesson to document', '将课程加入文档')}</button>
      </section>
    </div>`;
  const get = selector => root.querySelector(selector);
  const question = get('[name=question]'), work = get('[name=work]'), mode = get('[name=mode]'),
    topic = get('[name=topic]'), status = get('[role=status]'), answer = get('[data-answer]'),
    send = get('[data-send]'), stop = get('[data-stop]'), reply = get('[data-reply]');
  let active, storageWarning = false, raw = '';
  // Replies stream as plain text, then render as sanitized markdown once complete.
  function paint() {
    if (!globalThis.document) return;
    const template = document.createElement('template');
    template.innerHTML = renderTutorMarkdown(raw);
    answer.replaceChildren(template.content);
    answer.setAttribute('data-rendered', '');
  }
  function resetAnswer() {
    raw = answer.textContent = '';
    if (globalThis.document) answer.removeAttribute('data-rendered');
  }
  const warn = () => {
    if (!storageWarning) api.notify(t('Local draft storage unavailable.', '本地草稿存储不可用。'));
    storageWarning = true;
  };
  let saved;
  try { saved = api.load(); } catch { warn(); }
  question.value = typeof saved?.question === 'string' ? saved.question : '';
  work.value = typeof saved?.work === 'string' ? saved.work : '';
  mode.value = Object.hasOwn(modes, saved?.mode) ? saved.mode : 'explain';
  topic.value = String(Number.isInteger(saved?.topic) && cards[saved.topic] ? saved.topic : 0);
  const persist = () => {
    try {
      api.save({question:question.value, work:work.value, mode:mode.value, topic:Number(topic.value)});
    } catch { warn(); }
  };
  function showCard(open) {
    const card = cards[topic.value];
    get('[data-idea]').textContent = card.idea;
    get('[data-problem]').textContent = card.problem;
    for (const key of ['hint','steps','check']) {
      const section = get('[data-' + key + ']');
      section.querySelector('p').textContent = card[key];
      section.open = key === open;
    }
  }
  showCard();
  get('[data-work]').hidden = mode.value !== 'check';
  mode.onchange = () => {
    get('[data-work]').hidden = mode.value !== 'check';
    persist();
  };
  question.oninput = work.oninput = persist;
  topic.onchange = () => { showCard(); persist(); };
  get('[data-local]').onclick = () => {
    const index = cards.findIndex(c => c.match.test(question.value));
    if (index < 0 && question.value.trim()) {
      status.textContent = t('No topic match. Choose a lesson in the offline library.', '未匹配到主题，请在离线知识库中选择课程。');
    } else {
      if (index >= 0) topic.value = String(index);
      showCard(mode.value === 'explain' ? 'steps' : mode.value);
      persist();
      status.textContent = t('Practice example · ', '练习示例 · ') + cards[topic.value].title;
    }
    topic.focus();
  };
  get('[data-notes]').onclick = () => {
    const c = cards[topic.value];
    api.toDoc([c.title,c.idea,c.problem,c.hint,c.steps,c.check].join('\n\n'));
  };
  get('[data-doc]').onclick = () => api.toDoc(raw);
  get('[data-save]').onclick = () => api.download('tutor.txt', raw, 'text/plain;charset=utf-8');

  function busy(value) {
    stop.hidden = !value;
    send.hidden = value || api.demo;
    question.disabled = work.disabled = mode.disabled = get('[data-local]').disabled = value;
    get('[data-doc]').disabled = get('[data-save]').disabled = value || !raw.trim();
  }
  function cancel() {
    if (!active) return;
    active.abort();
    active = null;
    busy(false);
    status.textContent = t('Stopped. Reply may be incomplete.', '已停止，回复可能不完整。');
  }
  stop.onclick = () => { cancel(); send.focus(); };
  get('[data-clear]').onclick = () => {
    cancel();
    question.value = work.value = status.textContent = '';
    resetAnswer();
    reply.hidden = true;
    persist();
    question.focus();
  };
  send.onclick = async () => {
    if (api.demo || active) return;
    const check = mode.value === 'check';
    if (!question.value.trim() || (check && !work.value.trim())) {
      status.textContent = check ? t('Enter both your question and work.', '请填写题目和解题过程。') : t('Enter a question.', '请填写问题。');
      (question.value.trim() ? work : question).focus();
      return;
    }
    const message = [modes[mode.value][1], questionLabel, question.value.trim(),
      ...(check ? [workLabel, work.value.trim()] : [])].join('\n\n');
    if ([...message].length > 4000) {
      status.textContent = t('Shorten the question and work to 3,600 characters combined.', '请将题目与解题过程合计缩短至 3600 字以内。');
      return;
    }
    const controller = active = new AbortController();
    resetAnswer();
    reply.hidden = true;
    busy(true);
    stop.focus();
    status.textContent = t('Waiting for tutor…', '正在等待回复…');
    const timeout = setTimeout(() => controller.abort(), 90000);
    try {
      const response = await robustFetch('/chat', {
        method:'POST', signal:controller.signal,
        headers:{'Content-Type':'application/json', Accept:'text/event-stream'},
        body:JSON.stringify({message, language:api.language ?? t('en','zh-CN')})
      });
      if (active !== controller) return;
      await streamAnswer(response, chunk => {
        if (active !== controller) return;
        if (reply.hidden) status.textContent = t('Receiving reply…', '正在接收回复…');
        reply.hidden = false;
        raw += chunk;
        answer.textContent = raw;
      }, t);
      if (active !== controller) return;
      if (!raw.trim()) throw new TutorError(t('Empty reply.', '回复为空。'));
      paint();
      status.textContent = t('Reply complete. Verify important steps.', '回复完成，请核对关键步骤。');
    } catch (error) {
      if (active !== controller) return;
      const reason = error instanceof TutorError ? error.message : t('Could not finish the reply.', '未能完成回复。');
      status.textContent = reason + t(' Try again or use the offline library.', ' 请重试或使用离线知识库。');
    } finally {
      clearTimeout(timeout);
      if (active === controller) {
        active = null;
        const restore = root.ownerDocument?.activeElement === stop;
        busy(false);
        if (restore) send.focus();
      }
    }
  };
  mounted.set(root, cancel);
  return cancel;
}
