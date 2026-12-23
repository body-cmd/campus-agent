// Client-side commit joke slot machine backed by vendored ngerakines/commitment (MIT).
// Zero backend, zero external requests, respects prefers-reduced-motion.
(function initCommitmentSlot() {
  const TYPES = ['fix', 'feat', 'chore', 'refactor', 'docs', 'style', 'test', 'perf'];
  const SCOPES = ['campus', 'library', 'dorm', 'coffee', 'exam', 'lab', 'wifi', 'slides'];
  const TAGS = ['wip', 'yolo', 'final', 'v2', 'urgent', 'chill', 'lgtm', 'oops'];
  const NAMES = ['a teammate', 'the intern', 'someone', 'my roommate', 'future me'];

  const PROFANITY_RE = /\b(fuck|shit|damn|asshole|bitch|crap|bastard|dick|cock|pussy|porn|sex|hell|ass|bullshit|goddamn|wtf|stfu|f\*ck|s\*it|8=+D)\w*\b/i;

  const valType = document.getElementById('val-type');
  const valScope = document.getElementById('val-scope');
  const valMood = document.getElementById('val-mood');
  const reels = [
    document.getElementById('reel-type'),
    document.getElementById('reel-scope'),
    document.getElementById('reel-mood'),
  ];
  const outputEl = document.getElementById('commit-output');
  const countEl = document.getElementById('commit-count');
  const spinBtn = document.getElementById('cmt-spin');
  const copyBtn = document.getElementById('cmt-copy');
  const reducedMq = window.matchMedia?.('(prefers-reduced-motion: reduce)');

  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  let pool = ['Works on my machine.', 'It compiles, ship it.', 'Minor tweaks before the deadline.'];
  let lastCmd = '';
  let spinning = false;
  let pulls = 0;

  function cleanLines(text) {
    return text
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(l => l.length >= 6 && l.length <= 120)
      .filter(l => !/<br|&gt;|&lt;|8={3,}|^[.\s]+$/i.test(l))
      .filter(l => !PROFANITY_RE.test(l));
  }

  function fillPlaceholders(msg) {
    const name = pick(NAMES);
    return msg
      .replace(/XUPPERNAMEX/g, name.toUpperCase())
      .replace(/XLOWERNAMEX/g, name.toLowerCase())
      .replace(/XNAMEX/g, name)
      .replace(/XNUM(\d+),(\d+)X/g, (_, a, b) => String(Number(a) + Math.floor(Math.random() * Math.max(1, Number(b) - Number(a) + 1))))
      .replace(/XNUM(\d+)X/g, (_, n) => String(100 + Math.floor(Math.random() * Number(n))))
      .replace(/XNUM/g, String(10 + Math.floor(Math.random() * 890)));
  }

  function renderResult(type, scope, tag, rawMsg) {
    valType.textContent = type;
    valScope.textContent = scope;
    valMood.textContent = tag;
    const msg = fillPlaceholders(rawMsg);
    const full = `${type}(${scope}): ${msg} [${tag}]`;
    lastCmd = `git commit -m "${full.replace(/"/g, "'")}"`;
    outputEl.textContent = full;
    outputEl.dataset.pulls = String(pulls);
    copyBtn.textContent = '复制命令';
  }

  function pullOnce() {
    if (spinning) return;
    pulls += 1;
    const nextType = pick(TYPES);
    const nextScope = pick(SCOPES);
    const nextTag = pick(TAGS);
    const nextMsg = pick(pool);

    if (reducedMq?.matches) {
      renderResult(nextType, nextScope, nextTag, nextMsg);
      return;
    }

    spinning = true;
    spinBtn.disabled = true;
    reels.forEach(r => r?.classList.add('is-spinning'));
    let ticks = 0;
    const timer = setInterval(() => {
      ticks += 1;
      valType.textContent = pick(TYPES);
      valScope.textContent = pick(SCOPES);
      valMood.textContent = pick(TAGS);
      if (ticks >= 6) {
        clearInterval(timer);
        reels.forEach(r => r?.classList.remove('is-spinning'));
        renderResult(nextType, nextScope, nextTag, nextMsg);
        spinBtn.disabled = false;
        spinBtn.textContent = '再拉一次';
        spinning = false;
      }
    }, 65);
  }

  spinBtn?.addEventListener('click', pullOnce);
  copyBtn?.addEventListener('click', async () => {
    if (!lastCmd) return;
    try {
      await navigator.clipboard.writeText(lastCmd);
      copyBtn.textContent = '已复制';
    } catch {
      copyBtn.textContent = '请手动复制';
    }
  });

  fetch('/static/vendor/commitment/commit_messages.txt')
    .then(r => (r.ok ? r.text() : ''))
    .then(txt => {
      const cleaned = cleanLines(txt);
      if (cleaned.length) pool = cleaned;
      countEl.textContent = `已从本地词库加载 ${pool.length} 条可用 commit 梗`;
      renderResult(pick(TYPES), pick(SCOPES), pick(TAGS), pick(pool));
    })
    .catch(() => {
      countEl.textContent = `词库加载回退 · ${pool.length} 条内置梗`;
      renderResult(pick(TYPES), pick(SCOPES), pick(TAGS), pick(pool));
    });
})();
