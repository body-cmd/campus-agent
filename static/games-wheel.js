// Paper-ink "今晚肝什么" spin wheel powered by vendored CrazyTim/spin-wheel (MIT).
// Zero backend, zero external network requests, respects prefers-reduced-motion.
(function initCampusWheel() {
  const OPTIONS = [
    { label: '去图书馆自习', backgroundColor: '#fbf8f0', line: '书本打开的那一刻，你已经赢了一半。' },
    { label: '刷 5 道题', backgroundColor: '#ebddc3', line: '不多不少，刷完刚好心安理得收工。' },
    { label: '操场跑两圈', backgroundColor: '#dfe3d5', line: '换换脑子，多巴胺比冰美式管用。' },
    { label: '看一集番剧', backgroundColor: '#f0dfd6', line: '合理充电也是生产力，看完记得收。' },
    { label: '早睡不熬夜', backgroundColor: '#fbf8f0', line: '今晚早睡一小时，明天精神值拉满。' },
    { label: '整理课程笔记', backgroundColor: '#ebddc3', line: '理清今天这一页，期末会感谢现在的你。' },
    { label: '去吃顿好的', backgroundColor: '#dfe3d5', line: '胃先饱了，灵感和干劲自然跟上。' },
    { label: '收拾书桌', backgroundColor: '#f0dfd6', line: '十分钟清空桌面，思路也跟着清爽。' },
  ];

  const container = document.getElementById('wheel-container');
  const spinBtn = document.getElementById('wheel-spin');
  const resultBox = document.getElementById('wheel-result');
  if (!container || !spinBtn || !resultBox || !window.spinWheel?.Wheel) return;

  const reducedMq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let spinning = false;
  let hasSpun = false;

  const wheel = new window.spinWheel.Wheel(container, {
    items: OPTIONS.map(({ label, backgroundColor }) => ({ label, backgroundColor })),
    borderColor: '#292720',
    borderWidth: 2,
    lineColor: '#b6ab98',
    lineWidth: 1,
    itemLabelColors: ['#292720'],
    itemLabelFont: 'system-ui, "PingFang SC", "Microsoft YaHei", sans-serif',
    itemLabelFontSizeMax: 22,
    itemLabelRadius: 0.88,
    itemLabelRadiusMax: 0.28,
    itemLabelAlign: 'right',
    itemLabelRotation: 0,
    pointerAngle: 0,
    radius: 0.96,
    isInteractive: !reducedMq?.matches,
    onSpin() {
      spinning = true;
      spinBtn.disabled = true;
      resultBox.replaceChildren(
        Object.assign(document.createElement('strong'), { textContent: '转盘旋转中…' }),
        Object.assign(document.createElement('p'), { textContent: '马上揭晓今晚的任务。' }),
      );
    },
    onRest(event) {
      spinning = false;
      hasSpun = true;
      const idx = typeof event?.currentIndex === 'number' ? event.currentIndex : 0;
      const picked = OPTIONS[idx] || OPTIONS[0];
      spinBtn.disabled = false;
      spinBtn.textContent = '再转一次';
      resultBox.dataset.settledIndex = String(idx);
      resultBox.replaceChildren(
        Object.assign(document.createElement('strong'), { textContent: `今晚安排：${picked.label}` }),
        Object.assign(document.createElement('p'), { textContent: picked.line }),
      );
    },
  });

  function showPicked(idx) {
    hasSpun = true;
    spinning = false;
    const picked = OPTIONS[idx] || OPTIONS[0];
    spinBtn.disabled = false;
    spinBtn.textContent = '再转一次';
    resultBox.dataset.settledIndex = String(idx);
    resultBox.replaceChildren(
      Object.assign(document.createElement('strong'), { textContent: `今晚安排：${picked.label}` }),
      Object.assign(document.createElement('p'), { textContent: picked.line }),
    );
  }

  spinBtn.addEventListener('click', () => {
    if (spinning) return;
    const target = Math.floor(Math.random() * OPTIONS.length);
    if (reducedMq?.matches) {
      const slice = 360 / OPTIONS.length;
      wheel.rotation = -(target * slice + slice / 2);
      showPicked(target);
      return;
    }
    spinning = true;
    spinBtn.disabled = true;
    spinBtn.textContent = hasSpun ? '旋转中…' : '旋转中…';
    wheel.spinToItem(target, 2600, true, 3, 1);
  });

  reducedMq?.addEventListener?.('change', () => {
    wheel.isInteractive = !reducedMq.matches;
  });
})();
