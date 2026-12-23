// Paper-ink daily almanac & campus fortune lot powered by vendored 6tail/lunar-javascript (MIT).
// Zero backend, zero external network requests, respects prefers-reduced-motion.
(function initCampusLunar() {
  const CAMPUS_LOTS = [
    { do: '宜：把拖延的作业先开个头', avoid: '忌：连刷 40 分钟短视频', tip: '哪怕只写两行标题，阻力就已经少了一大半。' },
    { do: '宜：去图书馆靠窗位坐一会儿', avoid: '忌：在床上“闭眼思考 5 分钟”', tip: '换个环境，脑子自动切进专注频道。' },
    { do: '宜：顺手备份今天写的代码/笔记', avoid: '忌：不提交就直接重构', tip: '未来的你一定会感谢现在点了保存的自己。' },
    { do: '宜：吃顿热乎饭再战', avoid: '忌：空腹硬扛高数题', tip: '血糖稳了，心态和解题速度都会稳。' },
    { do: '宜：操场快走或慢跑两圈', avoid: '忌：久坐 4 小时不动弹', tip: '十五分钟风吹过去，卡住的思路经常自己松开。' },
    { do: '宜：把明天最急的一件事写下来', avoid: '忌：睡前疯狂立十个 flag', tip: '清单只有一条时，完成率高得离谱。' },
    { do: '宜：找同学对一遍实验数据', avoid: '忌：自己默默死磕到半夜', tip: '两分钟一句提醒，胜过独自挠头两小时。' },
    { do: '宜：关掉无用标签页', avoid: '忌：同时开 63 个资料窗口', tip: '桌面清爽一点，内存和你都松一口气。' },
    { do: '宜：早睡一小时', avoid: '忌：凌晨一点复盘人生', tip: '大多数凌晨想不明白的事，睡醒就好了。' },
    { do: '宜：给好朋友发句问候', avoid: '忌：一个人硬咽所有小烦恼', tip: '聊两句食堂八卦，电量瞬间回满。' },
    { do: '宜：整理桌面和书包', avoid: '忌：明早出门现找校园卡', tip: '现在花三分钟，明天少慌十分钟。' },
    { do: '宜：安心看一集喜欢的番', avoid: '忌：边休息边内疚', tip: '休息就痛快休息，学习就痛快学习。' },
  ];

  function renderAlmanac() {
    if (!window.Solar?.fromDate) return;
    const solar = window.Solar.fromDate(new Date());
    const lunar = solar.getLunar();

    document.getElementById('solar-line').textContent = `${solar.toYmd()} · 星期${solar.getWeekInChinese()}`;
    document.getElementById('lunar-title').textContent = `${lunar.getMonthInChinese()}月${lunar.getDayInChinese()}`;
    document.getElementById('ganzhi-line').textContent = `${lunar.getYearInGanZhi()}(${lunar.getYearShengXiao()})年 · ${lunar.getMonthInGanZhi()}月 · ${lunar.getDayInGanZhi()}日`;

    const yiList = document.getElementById('yi-list');
    const jiList = document.getElementById('ji-list');
    const yiItems = lunar.getDayYi();
    const jiItems = lunar.getDayJi();
    yiList.replaceChildren(...(yiItems.length ? yiItems : ['无']).map(text => Object.assign(document.createElement('li'), { textContent: text })));
    jiList.replaceChildren(...(jiItems.length ? jiItems : ['无']).map(text => Object.assign(document.createElement('li'), { textContent: text })));

    const jq = lunar.getJieQi();
    const prevJq = lunar.getPrevJieQi?.();
    document.getElementById('jieqi-line').textContent = jq
      ? `节气：${jq}`
      : (prevJq ? `上一节气：${prevJq.getName()}` : '');
    document.getElementById('chong-line').textContent = `冲${lunar.getDayChongDesc()} · 财神${lunar.getDayPositionCaiDesc()}`;
  }

  let currentIdx = new Date().getDate() % CAMPUS_LOTS.length;
  const lotBody = document.getElementById('lot-body');
  const lotNum = document.getElementById('lot-num');
  const lotDo = document.getElementById('lot-do');
  const lotAvoid = document.getElementById('lot-avoid');
  const lotTip = document.getElementById('lot-tip');
  const reducedMq = window.matchMedia?.('(prefers-reduced-motion: reduce)');

  function renderLot(idx) {
    const lot = CAMPUS_LOTS[idx];
    lotBody.dataset.lotIndex = String(idx);
    lotNum.textContent = `第 ${idx + 1} 签 / 共 ${CAMPUS_LOTS.length} 签`;
    lotDo.textContent = lot.do;
    lotAvoid.textContent = lot.avoid;
    lotTip.textContent = lot.tip;
  }

  document.getElementById('lot-draw')?.addEventListener('click', () => {
    let next = Math.floor(Math.random() * CAMPUS_LOTS.length);
    if (next === currentIdx) next = (currentIdx + 1) % CAMPUS_LOTS.length;
    currentIdx = next;
    if (reducedMq?.matches) {
      renderLot(currentIdx);
      return;
    }
    lotBody.classList.add('is-fade');
    setTimeout(() => {
      renderLot(currentIdx);
      lotBody.classList.remove('is-fade');
    }, 120);
  });

  renderAlmanac();
  renderLot(currentIdx);
})();
