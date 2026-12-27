import { agendaFor } from './agenda.js';
import { newsForDisplay } from './news-display.js';
import { fetchDirectWeather } from './morning-brief.js';
import {
  buildFactQuestion, downloadPostcard, hasStamp, loadCampusPhotoElement,
  loadSchoolPhotos, readPassport, recordStamp, renderPostcardCanvas, stampCount,
} from './passport.js';
import { copyTextSafe } from './qa-share-feedback.js';
import { buildCompareDeepLink, resolveComparePair } from './compare-deeplink.js';

const el = id => document.getElementById(id);
const node = (tag, text) => Object.assign(document.createElement(tag), {textContent: text});

/** Fill `target` with `text`, keeping each clause together so lines break between phrases, not inside them. */
export function setPhrases(target, text) {
  const parts = String(text).split(/( · )|(?<=[，。；：、！？])|(?=（)|(?<=[\u4e00-\u9fff] )(?=[\u4e00-\u9fff])/);
  target.replaceChildren(...parts.filter(part => part).map(part => {
    if (part === ' · ') return document.createTextNode(part);
    const span = document.createElement('span');
    span.className = 'ph';
    span.textContent = part;
    return span;
  }));
}

const lang = document.documentElement.lang.split('-')[0];
const zh = lang === 'zh';
const en = lang === 'en';
const language = document.documentElement.lang;
const words = new Map();
for (const row of `校历|Calendar|学年暦|학사 일정
上个月|Previous month|前月|이전 달
下个月|Next month|翌月|다음 달
查看校历 ↗|Official calendar ↗|学年暦を見る ↗|학사 일정 보기 ↗
常见问题|Common questions|よくある質問|자주 묻는 질문
示例问题|Examples|質問例|예시 질문
宿舍合买分摊|Split a purchase|共同購入の割り勘|공동 구매 정산
总金额（元）|Total (CNY)|合計（元）|총액(위안)
人数|People|人数|인원
几人|How many?|何人？|몇 명?
图书馆|Library|図書館|도서관
按常规时段估算，假期及临时调整以公告为准。|Regular hours only. Check notices for exceptions.|通常の開館時間です。臨時変更はお知らせをご確認ください。|정규 운영 시간 기준입니다. 변경 사항은 공지를 확인하세요.
馆方安排 ↗|Library notice ↗|開館案内 ↗|도서관 안내 ↗
快捷提问|Quick questions|すぐに質問|빠른 질문
本月暂无已核实节点|No verified dates this month|今月の確認済み日程はありません|이번 달 확인된 일정 없음
输入金额和人数，自动分摊|Enter the total and group size.|金額と人数を入力してください|금액과 인원을 입력하세요
金额须为正数，最多两位小数，人数为 1–9999 的整数|Positive total, up to 2 decimals. 1–9999 people.|正の金額を小数第2位まで、人数は1〜9999人で入力|양수 금액(소수점 둘째 자리까지), 1~9999명
每人|Each|一人あたり|1인당
暂无核实的开放时间|Hours unverified|開館時間は未確認です|운영 시간 미확인
开放中|Open|開館中|운영 중
已闭馆|Closed|閉館中|운영 종료
校历和时段暂不可用，点击重试|Data unavailable. Retry|再読み込み|다시 시도
正在读取校历与时段…|Loading…|読み込み中…|불러오는 중…
暂无已核实节点|No verified dates|確認済み日程なし|확인된 일정 없음
校历倒计时|Next event|次の予定|다음 일정
倒计时|Countdown|あと|남은 시간
天|d|日|일
小时|h|時間|시간
北京时间|Beijing|北京時間|베이징 시간
当地时间|Local time|現地時間|현지 시간
冬假开始|Winter break begins|冬季休業開始|겨울방학 시작
冬假最后一天|Last day of winter break|冬季休業最終日|겨울방학 마지막 날
春季学期开课|Spring classes begin|春学期の授業開始|봄학기 개강
春季学期开始|Spring term begins|春学期開始|봄학기 시작
秋季学期结束|Autumn term ends|秋学期終了|가을학기 종강
学期结束|Term ends|学期終了|학기 종료
冬季学期开始|Winter term begins|冬学期開始|겨울 학기 시작
期末考试开始|Exams begin|試験開始|기말시험 시작
秋季学期考试结束|Autumn exams end|秋学期試験終了|가을학기 시험 종료
年末休校开始|Year-end shutdown begins|年末休業開始|연말 휴교 시작
第一学期开课|Semester 1 begins|第1学期開始|1학기 개강
第二学期开课|Semester 2 begins|第2学期開始|2학기 개강
学期休假开始|Semester break begins|学期間休暇開始|학기 휴식 시작
冬季学期开课|Winter session begins|冬学期の授業開始|겨울 학기 개강
全校冬季休校开始|Winter closure begins|冬季閉鎖の開始|겨울 휴교 시작
独立活动期（IAP）开始|IAP begins|IAP開始|IAP 시작
圣诞前夕校假|Christmas Eve holiday|クリスマスイブの休業|크리스마스 이브 휴일
假期闭馆|Closed for holidays|休業のため閉館|휴일 휴관
休校期间，开放以馆方公告为准|Break period: check library notice|休業期間中は図書館の告知を確認|휴교 기간: 도서관 공지 확인
今日时段未列出|No hours listed today|本日の時間は未掲載|오늘 운영 시간 미게재
元旦|New Year’s Day|元日|새해 첫날
寒假开始|Winter break|冬休み開始|겨울방학 시작
精确与自然科学学院寒假开始|Exact and Natural Sciences winter break|理学部の冬休み開始|자연과학부 겨울방학 시작
冬季学习与研究假开始|Winter vacation / study / research break|冬季休暇・学習研究期間開始|겨울방학 및 학습·연구 기간 시작
国立教育学院教育学本科一年级第二学期开课|NIE BA/BSc (Education) Year 1 · Semester 2|国立教育学院教育学部1年・第2学期開始|국립교육원 교육학부 1학년 2학기 개강
暑假开始|Summer break|夏休み開始|여름방학 시작
寒假最后一天|Last day of winter break|冬休み最終日|겨울방학 마지막 날
校庆日|Anniversary|創立記念日|개교기념일
报到注册开始|Registration|登録開始|등록 시작
学生注册日|Student registration day|学生登録日|학생 등록일
大学城、龙洞、东风路、揭阳|University Town, Longdong, Dongfeng Rd, Jieyang|大学城・龍洞・東風路・掲陽|대학성·룽둥·둥펑루·제양
番禺|Panyu|番禺|판위
华工图书馆|SCUT Library|華南理工大学図書館|화남이공대 도서관
南校园|South Campus|南キャンパス|남캠퍼스
石牌校园|Shipai Campus|石牌キャンパス|스파이 캠퍼스
石牌校区|Shipai Campus|石牌キャンパス|스파이 캠퍼스
图书馆几点开门？|When does the library open?|図書館の開館時間は？|도서관 운영 시간은?
学校官网在哪里？|Where is the official website?|公式サイトは？|공식 웹사이트는?
这学期的校历在哪？|Where is the academic calendar?|学年暦はどこですか？|학사 일정은 어디에 있나요?
图书馆周末几点闭馆？|Weekend library hours?|週末の図書館の開館時間は？|주말 도서관 운영 시간은?
馆藏怎么查？|Library catalogue?|図書館の蔵書検索は？|도서관 소장 자료 검색은?
今日课程|Today’s classes|今日の授業|오늘 수업
管理课表 ↗|Manage timetable ↗|時間割を管理 ↗|시간표 관리 ↗
今天暂无剩余课程|No remaining classes today|本日の残りの授業はありません|오늘 남은 수업이 없습니다
今日|Today|今日|오늘
今|今|今|오늘
校园当地时间|Campus local time|現地時刻|캠퍼스 현지 시각
天气|Weather|天気|날씨
未接入实时天气|Live weather not connected|リアルタイム天気未連携|실시간 날씨 미연동
下一节课|Next class|次の授業|다음 수업
最近截止|Next deadline|直近の締め切り|가장 가까운 마감
暂无|None|なし|없음
单|Odd|奇|홀
双|Even|偶|짝
进行中|In progress|進行中|진행 중
下一节|Next|次|다음
校园晨报|Morning brief|朝の便り|아침 브리핑
天气暂不可用|Weather unavailable|天気を取得できません|날씨를 불러올 수 없음
动态未配置|News search not configured|ニュース検索未設定|뉴스 검색 미설정
暂无最新动态|No recent campus items|最近の学内ニュースなし|최근 학내 소식 없음
数据来源|Source|出典|출처
更新于|Updated|更新|업데이트
核对于|Checked|確認日|확인일
微风|Wind|風速|바람
未核实|Unverified|未確認|미확인
已核实校历|Verified calendar|確認済み学事暦|확인된 학사일정
未核实快照，请核对来源|Unverified snapshot — please check source|未確認スナップショット・出典をご確認ください|미확인 스냅샷 — 출처를 확인하세요
暂无已核实来源（未核实）|No verified source yet (unverified)|確認済み出典なし（未確認）|확인된 출처 없음 (미확인)
未核实提醒|Unverified notice|未確認の注意|미확인 안내
校园护照|Campus passport|キャンパスパスポート|캠퍼스 여권
已集章|Collected|収集済み|수집 완료
已盖章|Stamped|押印済み|스탬프 완료
未盖章：访问学校主页或答对 1 道事实题即可解锁|Not stamped yet: visit the school hub or answer 1 verified fact question|未押印：大学ページ訪問または確認済み事実クイズ1問で解放|미발급: 학교 허브 방문 또는 사실 퀴즈 1문제로 잠금 해제
下载明信片 PNG|Download postcard PNG|ポストカード PNG を保存|엽서 PNG 저장
答题解锁|Unlock via quiz|クイズで解放|퀴즈로 잠금 해제
答对了，已盖章|Correct — stamped!|正解！押印しました|정답! 스탬프 완료
再试一次|Try another option|別の選択肢をお試しください|다시 선택해 보세요
当前学校暂无已核实事实题，访问学校主页即可盖章|No verified quiz fact yet — visit the school hub to stamp|確認済み問題が未掲載のため、大学ページ訪問で押印できます|확인된 퀴즈 정보가 없어 학교 허브 방문으로 스탬프 가능
双校对决|Head-to-head|2校比較|두 대학 비교
Agent 裁决|Cited verdict|根拠付き判定|출처 기반 판정
对比学校 A|School A|学校 A|학교 A
对比学校 B|School B|学校 B|학교 B
官方入口|Official links|公式リンク|공식 링크
两项已核实|Hours & calendar verified|開館・暦とも確認済|운영시간·일정 확인
仅图书馆|Library only|図書館のみ|도서관만 확인
仅校历|Calendar only|暦のみ|일정만 확인
裁决仅基于已核实官方来源，未核实项不作臆测|Verdicts cite verified official sources only; unverified items are never guessed.|確認済みの公式情報のみを根拠とし、未確認項目は推測しません。|검증된 공식 출처만 인용하며 미확인 항목은 추측하지 않습니다.`.split('\n')) {
  const fields = row.split('|');
  words.set(fields[0], fields[({zh:0, en:1, ja:2, ko:3})[lang] ?? 1]);
}
const t = text => words.get(text) || text;
export const nodeName = t;

function renderMonth(data, offset) {
  const date = new Date(data.today + 'T00:00:00Z');
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + offset);
  const prefix = date.toISOString().slice(0, 7);
  el('month').textContent = date.toLocaleDateString(language, {year:'numeric', month:'long', timeZone:'UTC'});
  const cells = Array.from({length:7}, (_, i) => node('small', new Date(2024, 0, i+1).toLocaleDateString(language, {weekday:'short'})));
  const notes = [];
  const pad = (date.getUTCDay() + 6) % 7;
  for (let i = 0; i < pad; i++) cells.push(node('span', ''));
  while (date.toISOString().startsWith(prefix)) {
    const key = date.toISOString().slice(0, 10);
    const cell = node('span', date.getUTCDate());
    if (key === data.today) cell.setAttribute('aria-current', 'date');
    if (data.events[key]) {
      cell.className = 'marked';
      notes.push(date.getUTCDate() + ' · ' + t(data.events[key]));
    }
    cells.push(cell);
    date.setUTCDate(date.getUTCDate() + 1);
  }
  el('days').replaceChildren(...cells);
  el('dates').textContent = notes.join(' · ') || t('本月暂无已核实节点');
}

function split() {
  const amount = el('amount').value.trim();
  const count = Number(el('people').value);
  const out = el('share');
  if (!amount || !el('people').value) {
    out.textContent = t('输入金额和人数，自动分摊');
    return;
  }
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(amount) || +amount <= 0 ||
      !Number.isSafeInteger(count) || count < 1 || count > 9999) {
    out.textContent = t('金额须为正数，最多两位小数，人数为 1–9999 的整数');
    return;
  }
  const cents = Math.round(Number(amount) * 100);
  const base = Math.floor(cents / count);
  const extra = cents % count;
  const pay = n => '¥' + (n / 100).toFixed(2);
  out.textContent = extra ? extra + ' × ' + pay(base + 1) + ' + ' + (count - extra) + ' × ' + pay(base)
    : t('每人') + ' ' + pay(base);
}

function quickQuestions() {
  const localized = {
    ja: [['訪問者','図書館の開館時間は？'],['保護者','公式サイトは？'],['新入生','学年暦はどこですか？']],
    ko: [['방문자','도서관 운영 시간은?'],['학부모','공식 웹사이트는?'],['신입생','학사 일정은 어디에 있나요?']],
    fr: [['Visiteurs','Horaires de la bibliothèque ?'],['Parents','Site officiel ?'],['Étudiants','Calendrier universitaire ?']],
    es: [['Visitantes','¿Horarios de la biblioteca?'],['Familias','¿Sitio web oficial?'],['Estudiantes','¿Calendario académico?']],
    'zh-TW': [['訪客','圖書館幾點閉館？'],['家長','學校官網在哪裡？'],['新生','這學期的校曆在哪？']],
  };
  const examples = localized[language] ?? (zh ? [['访客','图书馆几点闭馆？'],['家长','学校官网在哪里？'],['新生','这学期的校历在哪？']] :
    [['Visitors','What are the library hours?'],['Parents','Where is the official website?'],['New students','Where is the academic calendar?']]);
  return examples;
}

export function exampleQuestions() {
  return ['图书馆几点开门？', '学校官网在哪里？', '这学期的校历在哪？', '图书馆周末几点闭馆？', '馆藏怎么查？'].map(t)
    .concat(quickQuestions().map(([,q]) => q));
}

function readLocalPlanner(school, section) {
  try {
    const read = scope => {
      const parsed = JSON.parse(localStorage.getItem(`campus-agent:planner:v1:${scope}:${section}`) ?? '[]');
      return Array.isArray(parsed) ? parsed : [];
    };
    const scoped = school ? read(school) : [];
    return scoped.length ? scoped : read('personal');
  } catch {
    return [];
  }
}

function weatherSvg(condition) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '24');
  svg.setAttribute('height', '24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', '#292720');
  svg.setAttribute('stroke-width', '1.5');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const add = (tag, attrs) => {
    const p = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) p.setAttribute(k, v);
    svg.append(p);
  };
  if (condition === 'clear') {
    add('circle', { cx: '12', cy: '12', r: '4' });
    add('path', { d: 'M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1' });
  } else if (condition === 'partly_cloudy') {
    add('path', { d: 'M12 3v2M5.6 5.6L7 7M3 12h2M15.5 11.5a3.5 3.5 0 00-6.2-2.2' });
    add('path', { d: 'M7 18h10a3 3 0 00.4-6A4.5 4.5 0 008.7 11 3 3 0 007 18z' });
  } else if (condition === 'cloudy') {
    add('path', { d: 'M6 18h12a3.5 3.5 0 00.4-7 5 5 0 00-9.6-1.4A3.5 3.5 0 006 18z' });
  } else if (condition === 'fog') {
    add('path', { d: 'M4 9h16M3 13h18M5 17h14' });
  } else if (condition === 'rain') {
    add('path', { d: 'M6 14h12a3 3 0 00.3-6 4.5 4.5 0 00-8.6-1.2A3 3 0 006 14z' });
    add('path', { d: 'M9 17l-1 3M13 17l-1 3M17 17l-1 3' });
  } else if (condition === 'snow') {
    add('path', { d: 'M6 14h12a3 3 0 00.3-6 4.5 4.5 0 00-8.6-1.2A3 3 0 006 14z' });
    add('path', { d: 'M9 18h.01M12 19h.01M15 18h.01' });
  } else if (condition === 'storm') {
    add('path', { d: 'M6 14h12a3 3 0 00.3-6 4.5 4.5 0 00-8.6-1.2A3 3 0 006 14z' });
    add('path', { d: 'M13 14l-2.5 4h3L11.5 22' });
  } else {
    add('circle', { cx: '12', cy: '12', r: '8' });
    add('path', { d: 'M9 12h6' });
  }
  return svg;
}


function renderMorningBriefSkeleton() {
  const root = el('morning-brief-body');
  if (!root) return;
  const s1 = document.createElement('div');
  s1.className = 'mb-skeleton';
  s1.setAttribute('aria-hidden', 'true');
  const s2 = document.createElement('div');
  s2.className = 'mb-skeleton';
  s2.setAttribute('aria-hidden', 'true');
  root.replaceChildren(s1, s2);
}

function renderMorningBrief(ctx, dashboardData = null) {
  const root = el('morning-brief-body');
  if (!root) return;
  const w = ctx?.weather;
  const weatherBox = document.createElement('div');
  weatherBox.className = 'mb-weather';
  weatherBox.append(weatherSvg(w?.condition));
  const wText = document.createElement('div');
  if (w?.status === 'ok' && typeof w.temperature_c === 'number') {
    const label = zh ? w.label_zh : w.label_en;
    const temp = node('strong', `${w.temperature_c.toFixed(1)}°C · ${label}`);
    const wind = w.wind_speed_kmh !== null && w.wind_speed_kmh !== undefined
      ? ` · ${t('微风')} ${w.wind_speed_kmh} km/h` : '';
    const meta = node('small', `${w.attribution}${wind} · ${t('更新于')} ${(w.fetched_at || '').slice(11, 16)} UTC`);
    wText.append(temp, meta);
  } else {
    wText.append(node('strong', t('天气暂不可用')), node('small', w?.attribution || ''));
  }
  weatherBox.append(wText);

  const newsBox = document.createElement('div');
  newsBox.className = 'mb-news';
  const ul = document.createElement('ul');
  const nextCal = dashboardData?.remaining;
  if (nextCal) {
    const li = document.createElement('li');
    const calText = `${nextCal.date} ${t(nextCal.name)}`;
    if (dashboardData.source) {
      li.append(Object.assign(node('a', calText), { href: dashboardData.source, target: '_blank', rel: 'noopener' }));
    } else {
      li.append(node('span', calText));
    }
    li.append(node('small', ` · ${t('已核实校历')}`));
    ul.append(li);
  }
  const n = ctx?.news;
  if (n?.status === 'ok' && n.items?.length) {
    for (const item of newsForDisplay(n.items, zh).slice(0, nextCal ? 1 : 2)) {
      const li = document.createElement('li');
      const a = Object.assign(node('a', item.label), { href: item.url, target: '_blank', rel: 'noopener' });
      if (item.label !== item.title) a.title = item.title;
      li.append(a);
      if (item.date) li.append(node('small', ` · ${item.date}`));
      ul.append(li);
    }
    const notice = zh ? (n.notice_zh || '未核实快照，请核对来源') : (n.notice_en || t('未核实快照，请核对来源'));
    if (ul.childElementCount) newsBox.append(ul);
    newsBox.append(node('small', `${notice} · ${t('数据来源')}: ${n.source || 'search'} · ${t('核对于')} ${(n.last_checked || '').slice(0, 10)}`));
  } else {
    if (ul.childElementCount) newsBox.append(ul);
    const msg = n?.status === 'unconfigured' ? t('动态未配置') : t('暂无最新动态');
    newsBox.append(node('small', `${msg} · ${t('核对于')} ${(n?.last_checked || '').slice(0, 10)}`));
  }
  root.replaceChildren(weatherBox, newsBox);

  // Sync weather one-liner on Today seal card when live Open-Meteo succeeded.
  const sealWeather = document.querySelector('.today-seal-dl dd[data-slot="weather"]');
  if (sealWeather) {
    sealWeather.textContent = w?.status === 'ok' && typeof w.temperature_c === 'number'
      ? `${w.temperature_c.toFixed(1)}°C · ${zh ? w.label_zh : w.label_en}`
      : t('天气暂不可用');
  }
}

function passportSvg() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '20');
  svg.setAttribute('height', '20');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', '#292720');
  svg.setAttribute('stroke-width', '1.5');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const rect = document.createElementNS(ns, 'rect');
  rect.setAttribute('x', '4'); rect.setAttribute('y', '3'); rect.setAttribute('width', '16'); rect.setAttribute('height', '18'); rect.setAttribute('rx', '2');
  const circle = document.createElementNS(ns, 'circle');
  circle.setAttribute('cx', '12'); circle.setAttribute('cy', '11'); circle.setAttribute('r', '3.5');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M8 17h8');
  svg.append(rect, circle, path);
  return svg;
}

function compareSvg() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '20');
  svg.setAttribute('height', '20');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', '#292720');
  svg.setAttribute('stroke-width', '1.5');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', 'M12 4v16M5 8h14M7 8l-3 6h6l-3-6zM17 8l-3 6h6l-3-6zM8 20h8');
  svg.append(p);
  return svg;
}

function tubeSmallSvg() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '20');
  svg.setAttribute('height', '20');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', '#292720');
  svg.setAttribute('stroke-width', '1.5');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', 'M8 10h8v9a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-9zM10 10L9 3M13 10l2-7M8 14h8');
  svg.append(p);
  return svg;
}

function playSmallSvg() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '20');
  svg.setAttribute('height', '20');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', '#292720');
  svg.setAttribute('stroke-width', '1.5');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const rect = document.createElementNS(ns, 'rect');
  rect.setAttribute('x', '3'); rect.setAttribute('y', '5'); rect.setAttribute('width', '18'); rect.setAttribute('height', '14'); rect.setAttribute('rx', '2');
  const tri = document.createElementNS(ns, 'path');
  tri.setAttribute('d', 'M10 9l5 3-5 3z');
  svg.append(rect, tri);
  return svg;
}

function tileGridSvg() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '20');
  svg.setAttribute('height', '20');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', '#292720');
  svg.setAttribute('stroke-width', '1.5');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const [x, y] of [[4, 4], [13, 4], [4, 13], [13, 13]]) {
    const r = document.createElementNS(ns, 'rect');
    r.setAttribute('x', String(x));
    r.setAttribute('y', String(y));
    r.setAttribute('width', '7');
    r.setAttribute('height', '7');
    r.setAttribute('rx', '1.5');
    svg.append(r);
  }
  return svg;
}

function wheelSmallSvg() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '20');
  svg.setAttribute('height', '20');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', '#292720');
  svg.setAttribute('stroke-width', '1.5');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const circle = document.createElementNS(ns, 'circle');
  circle.setAttribute('cx', '12'); circle.setAttribute('cy', '12'); circle.setAttribute('r', '8.5');
  const spokes = document.createElementNS(ns, 'path');
  spokes.setAttribute('d', 'M12 3.5v17M3.5 12h17M6 6l12 12M18 6L6 18');
  svg.append(circle, spokes);
  return svg;
}

function pacmanSmallSvg() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '20');
  svg.setAttribute('height', '20');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', '#292720');
  svg.setAttribute('stroke-width', '1.5');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const mouth = document.createElementNS(ns, 'path');
  mouth.setAttribute('d', 'M19.5 7.5a8.5 8.5 0 1 0 0 9L12 12l7.5-4.5Z');
  const dot = document.createElementNS(ns, 'circle');
  dot.setAttribute('cx', '18.5'); dot.setAttribute('cy', '12'); dot.setAttribute('r', '1');
  dot.setAttribute('fill', '#292720');
  svg.append(mouth, dot);
  return svg;
}

function numTileSvg() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '20');
  svg.setAttribute('height', '20');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', '#292720');
  svg.setAttribute('stroke-width', '1.5');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const box = document.createElementNS(ns, 'rect');
  box.setAttribute('x', '3.5'); box.setAttribute('y', '3.5'); box.setAttribute('width', '17'); box.setAttribute('height', '17'); box.setAttribute('rx', '2.5');
  const grid = document.createElementNS(ns, 'path');
  grid.setAttribute('d', 'M12 3.5v17M3.5 12h17');
  svg.append(box, grid);
  return svg;
}

function tetrisSmallSvg() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '20');
  svg.setAttribute('height', '20');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', '#292720');
  svg.setAttribute('stroke-width', '1.5');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const [x, y] of [[9, 4], [4, 10], [9, 10], [14, 10]]) {
    const r = document.createElementNS(ns, 'rect');
    r.setAttribute('x', String(x)); r.setAttribute('y', String(y));
    r.setAttribute('width', '5'); r.setAttribute('height', '5');
    svg.append(r);
  }
  return svg;
}

function mineSmallSvg() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '20');
  svg.setAttribute('height', '20');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', '#292720');
  svg.setAttribute('stroke-width', '1.5');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const c = document.createElementNS(ns, 'circle');
  c.setAttribute('cx', '12'); c.setAttribute('cy', '12'); c.setAttribute('r', '5.5');
  const rays = document.createElementNS(ns, 'path');
  rays.setAttribute('d', 'M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1');
  svg.append(c, rays);
  return svg;
}

function lunarSmallSvg() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '20');
  svg.setAttribute('height', '20');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', '#292720');
  svg.setAttribute('stroke-width', '1.5');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', 'M19 14.5A7.5 7.5 0 1 1 9.5 5a6 6 0 0 0 9.5 9.5Z');
  svg.append(p);
  return svg;
}

function commitSmallSvg() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '20');
  svg.setAttribute('height', '20');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', '#292720');
  svg.setAttribute('stroke-width', '1.5');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const c = document.createElementNS(ns, 'circle');
  c.setAttribute('cx', '12'); c.setAttribute('cy', '12'); c.setAttribute('r', '3.5');
  const line = document.createElementNS(ns, 'path');
  line.setAttribute('d', 'M3 12h5.5M15.5 12H21');
  svg.append(c, line);
  return svg;
}

const FOOD_PILOT_IDS = new Set(['gdut', 'scut', 'tsinghua', 'pku', 'fudan']);
const VIDEO_SCHOOL_IDS = new Set(['gdut', 'scut', 'tsinghua', 'pku', 'fudan', 'zju', 'sjtu', 'sysu', 'oxford', 'harvard']);

function mountHomeBento(choice, enter, schools = []) {
  const root = el('bento-root');
  if (!root) return;
  const board = document.createElement('div');
  board.id = 'board';
  board.className = 'qa-board';

  // Card 1: Fun-entry row (4 ink-line SVG tiles with real verified metrics)
  const funCard = document.createElement('section');
  funCard.className = 'qa-fun-card';
  const funHead = document.createElement('header');
  const funTitle = node('h3', zh ? '趣味探索' : en ? 'Explore' : 'Explore');
  const funSub = node('small', zh ? '真实数据 · 无评分无排名' : en ? 'Verified data · No ratings' : 'Verified data');
  funHead.append(funTitle, funSub);
  const funRow = document.createElement('div');
  funRow.className = 'qa-fun-row';

  const makeTile = ({ id, svg, label, metric, href }) => {
    const a = document.createElement('a');
    a.className = 'qa-fun-tile';
    a.id = id;
    a.href = href;
    const text = document.createElement('span');
    text.className = 'qa-fun-text';
    text.append(node('strong', label), node('small', metric));
    a.append(svg, text, Object.assign(node('span', '↗'), { className: 'qa-fun-arrow', 'aria-hidden': 'true' }));
    return a;
  };

  const stamped = stampCount(readPassport(localStorage));
  const tileCompare = makeTile({
    id: 'qa-fun-compare',
    svg: compareSvg(),
    label: zh ? '双校对决' : 'Compare',
    metric: zh ? '99/100 校已核实引用' : '99/100 cited schools',
    href: '/campus/gdut#compare-title',
  });
  const tilePassport = makeTile({
    id: 'qa-fun-passport',
    svg: passportSvg(),
    label: zh ? '校园护照' : 'Passport',
    metric: zh
      ? (stamped > 0 ? `100/100 张照片 · 已盖 ${stamped} 章` : '100/100 张校园照片')
      : (stamped > 0 ? `100/100 photos · ${stamped} stamped` : '100/100 campus photos'),
    href: '/campus/gdut#passport-title',
  });
  const tileLot = makeTile({
    id: 'qa-fun-lot',
    svg: tubeSmallSvg(),
    label: zh ? '校园签筒' : 'Food lot',
    metric: zh ? '5 校 111 处 OSM 地点' : '5 schools · 111 OSM spots',
    href: '/campus/gdut#hub-lot-card',
  });
  const tileWatch = makeTile({
    id: 'qa-fun-watch',
    svg: playSmallSvg(),
    label: zh ? '视频架' : 'Watch',
    metric: zh ? '10 校 32 条官方播放器' : '10 schools · 32 videos',
    href: '/watch',
  });
  const tileXlegex = makeTile({
    id: 'qa-fun-xlegex',
    svg: tileGridSvg(),
    label: zh ? '兔了个兔' : 'Match-3',
    metric: zh ? 'MIT · 三消小游戏' : 'MIT · Match-3 game',
    href: '/games/xlegex',
  });
  const tileWheel = makeTile({
    id: 'qa-fun-wheel',
    svg: wheelSmallSvg(),
    label: zh ? '今晚肝什么' : 'Spin wheel',
    metric: zh ? 'MIT · 转盘抽签' : 'MIT · Decision wheel',
    href: '/games/wheel',
  });
  const tilePacman = makeTile({
    id: 'qa-fun-pacman',
    svg: pacmanSmallSvg(),
    label: zh ? '吃豆人' : 'Pac-Man',
    metric: zh ? 'MIT · 街机迷宫' : 'MIT · Arcade maze',
    href: '/games/pacman',
  });
  const tile2048 = makeTile({
    id: 'qa-fun-2048',
    svg: numTileSvg(),
    label: '2048',
    metric: zh ? 'MIT · 数字合并' : 'MIT · Number puzzle',
    href: '/games/2048',
  });
  const tileTetris = makeTile({
    id: 'qa-fun-tetris',
    svg: tetrisSmallSvg(),
    label: zh ? '俄罗斯方块' : 'Tetris',
    metric: zh ? 'MIT · 经典消除' : 'MIT · Classic blocks',
    href: '/games/tetris',
  });
  const tileMinesweeper = makeTile({
    id: 'qa-fun-minesweeper',
    svg: mineSmallSvg(),
    label: zh ? 'emoji 扫雷' : 'Minesweeper',
    metric: zh ? 'MIT · 经典排雷' : 'MIT · Classic grid',
    href: '/games/minesweeper',
  });
  const tileLunar = makeTile({
    id: 'qa-fun-lunar',
    svg: lunarSmallSvg(),
    label: zh ? '今日宜忌' : 'Daily almanac',
    metric: zh ? 'MIT · 农历抽签' : 'MIT · Lunar card',
    href: '/games/lunar',
  });
  const tileCommitment = makeTile({
    id: 'qa-fun-commitment',
    svg: commitSmallSvg(),
    label: zh ? 'Commit 老虎机' : 'Commit slot',
    metric: zh ? 'MIT · 梗词库' : 'MIT · Joke commits',
    href: '/games/commitment',
  });
  funRow.append(tileCompare, tilePassport, tileLot, tileWatch, tileXlegex, tileWheel, tilePacman, tile2048, tileTetris, tileMinesweeper, tileLunar, tileCommitment);
  funCard.append(funHead, funRow);

  function syncFunLinks() {
    const sid = choice?.value || 'gdut';
    tileCompare.href = `/campus/${encodeURIComponent(sid)}#compare-title`;
    tilePassport.href = `/campus/${encodeURIComponent(sid)}#passport-title`;
    tileLot.href = `/campus/${encodeURIComponent(FOOD_PILOT_IDS.has(sid) ? sid : 'gdut')}#hub-lot-card`;
    tileWatch.href = VIDEO_SCHOOL_IDS.has(sid) ? `/watch?school=${encodeURIComponent(sid)}` : '/watch';
  }
  syncFunLinks();
  choice?.addEventListener?.('change', syncFunLinks);

  // Card 2: 100-school verification coverage (live from /campus/trust)
  const trustCard = document.createElement('section');
  trustCard.id = 'qa-trust-card';
  trustCard.className = 'qa-support-card olive';
  const trustHead = document.createElement('header');
  trustHead.append(node('h3', zh ? '100 校核实覆盖' : 'Verified coverage'));
  const trustStat = node('strong', '99 / 100');
  trustStat.className = 'qa-stat';
  const trustDesc = node('p', '');
  setPhrases(trustDesc, zh ? '74 校两项齐全 · 14 仅图书馆 · 11 仅校历 · 1 未核实' : '74 both · 14 library · 11 calendar · 1 unverified');
  trustDesc.className = 'qa-desc';
  const trustLink = node('a', zh ? '查看数据可信度 ↗' : 'View trust report ↗');
  trustLink.href = '/trust';
  trustCard.append(trustHead, trustStat, trustDesc, trustLink);

  // Card 3: Featured cited duel (live from /campus/compare?a=gdut&b=scut)
  const duelCard = document.createElement('section');
  duelCard.id = 'qa-compare-card';
  duelCard.className = 'qa-support-card tea';
  const duelHead = document.createElement('header');
  duelHead.append(node('h3', zh ? '热门双校对决' : 'Featured duel'));
  const duelPair = node('strong', zh ? '广工 vs 华工' : 'GDUT vs SCUT');
  duelPair.className = 'qa-stat-sm';
  const duelDesc = node('p', '');
  setPhrases(duelDesc, zh ? '基于已核实官方来源对比图书馆时段与校历节点。' : 'Compare library hours and calendar dates with citations.');
  duelDesc.className = 'qa-desc';
  const duelBtn = node('button', zh ? '问 AI 对比 →' : 'Ask AI to compare →');
  duelBtn.type = 'button';
  duelBtn.className = 'qa-inline-cta';
  duelBtn.onclick = () => enter(zh ? '对比广东工业大学和华南理工大学的图书馆开放时间' : 'Compare GDUT and SCUT library hours');
  duelCard.append(duelHead, duelPair, duelDesc, duelBtn);

  // Card 4: Quick-jump global schools
  const schoolsCard = document.createElement('section');
  schoolsCard.id = 'qa-schools-card';
  schoolsCard.className = 'qa-support-card';
  const schoolsHead = document.createElement('header');
  schoolsHead.append(node('h3', zh ? '快速选校直达' : 'Quick school hubs'));
  const picksWrap = document.createElement('div');
  picksWrap.className = 'qa-school-picks';
  const featuredIds = ['gdut', 'scut', 'tsinghua', 'pku', 'oxford', 'mit'];
  const bySchoolId = new Map(schools.map(s => [s.id, s]));
  const pickList = featuredIds.map(id => bySchoolId.get(id)).filter(Boolean);
  if (!pickList.length) pickList.push(...schools.slice(0, 6));
  for (const s of pickList.slice(0, 6)) {
    const a = document.createElement('a');
    a.className = 'qa-school-chip';
    a.href = `/campus/${encodeURIComponent(s.id)}`;
    a.textContent = zh ? (s.name || s.id) : (s.english_name || s.name || s.id);
    picksWrap.append(a);
  }
  const dirLink = node('a', zh ? '全部 100 校 ↗' : 'All 100 schools ↗');
  dirLink.href = '/schools';
  schoolsCard.append(schoolsHead, picksWrap, dirLink);

  board.append(funCard, trustCard, duelCard, schoolsCard);
  root.replaceChildren(board);

  // Hydrate live verified counts without blocking first paint
  fetch('/campus/trust')
    .then(r => (r.ok ? r.json() : null))
    .then(data => {
      const tot = data?.totals;
      if (!tot) return;
      trustStat.textContent = `${tot.verified_any} / ${tot.schools}`;
      setPhrases(trustDesc, zh
        ? `${tot.verified_both} 校两项齐全 · ${tot.library_only} 仅图书馆 · ${tot.calendar_only} 仅校历 · ${tot.unverified} 未核实`
        : `${tot.verified_both} both · ${tot.library_only} library · ${tot.calendar_only} calendar · ${tot.unverified} unverified`);
      if (tot.photos) {
        const sub = tilePassport.querySelector('small');
        if (sub) {
          sub.textContent = zh
            ? (stamped > 0 ? `${tot.photos}/${tot.schools} 张照片 · 已盖 ${stamped} 章` : `${tot.photos}/${tot.schools} 张校园照片`)
            : (stamped > 0 ? `${tot.photos}/${tot.schools} photos · ${stamped} stamped` : `${tot.photos}/${tot.schools} campus photos`);
        }
      }
      const compareSub = tileCompare.querySelector('small');
      if (compareSub) {
        compareSub.textContent = zh
          ? `${tot.verified_any}/${tot.schools} 校已核实引用`
          : `${tot.verified_any}/${tot.schools} cited schools`;
      }
    })
    .catch(() => {});

  fetch('/campus/compare?a=gdut&b=scut')
    .then(r => (r.ok ? r.json() : null))
    .then(data => {
      if (!data?.verdict?.length) return;
      const citeCount = data.verdict.reduce((n, item) => n + (Array.isArray(item.citations) ? item.citations.length : 0), 0);
      const first = data.verdict[0]?.summary || '';
      if (first) {
        setPhrases(duelDesc, zh ? `${first} 共 ${citeCount} 条官方引用。` : `${first} (${citeCount} official citations)`);
      }
    })
    .catch(() => {});
}

function mountCompareCard(choice) {
  const selA = el('cmp-a');
  const selB = el('cmp-b');
  const body = el('compare-body');
  const copyBtn = el('cmp-copy-link');
  if (!selA || !selB || !body) return;
  const copyLabels = zh
    ? { idle: '复制链接', copied: '已复制', fail: '复制失败，请手动复制' }
    : { idle: 'Copy link', copied: 'Copied', fail: 'Copy failed' };
  let copyTimer = 0;
  if (copyBtn) {
    copyBtn.textContent = copyLabels.idle;
    copyBtn.onclick = async () => {
      const url = buildCompareDeepLink(location.origin, location.pathname, selA.value, selB.value);
      const ok = await copyTextSafe(url);
      clearTimeout(copyTimer);
      copyBtn.dataset.lastCopiedUrl = url;
      copyBtn.dataset.copyState = ok ? 'copied' : 'failed';
      copyBtn.classList.toggle('is-copied', ok);
      copyBtn.classList.toggle('is-failed', !ok);
      copyBtn.textContent = ok ? copyLabels.copied : copyLabels.fail;
      copyTimer = setTimeout(() => {
        copyBtn.classList.remove('is-copied', 'is-failed');
        copyBtn.textContent = copyLabels.idle;
        delete copyBtn.dataset.copyState;
      }, ok ? 2000 : 3000);
    };
  }
  const statusLabels = {
    both: t('两项已核实'),
    library: t('仅图书馆'),
    calendar: t('仅校历'),
    none: t('未核实'),
  };

  async function runCompare() {
    const a = selA.value;
    const b = selB.value;
    if (!a || !b || a === b) return;
    try {
      const res = await fetch(`/campus/compare?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}&lang=${encodeURIComponent(language)}`);
      if (!res.ok) return;
      const data = await res.json();
      const grid = document.createElement('div');
      grid.className = 'cmp-grid';
      for (const side of [data.a, data.b]) {
        const col = document.createElement('article');
        col.className = 'cmp-col';
        const head = document.createElement('header');
        head.append(node('strong', side.name), node('small', statusLabels[side.status] || statusLabels.none));
        const dl = document.createElement('dl');
        const add = (label, value, url) => {
          const dd = document.createElement('dd');
          if (url) {
            dd.append(Object.assign(node('a', `${value} ↗`), { href: url, target: '_blank', rel: 'noopener' }));
          } else {
            dd.textContent = value;
          }
          dl.append(node('dt', label), dd);
        };
        add(t('图书馆'), side.library.verified
          ? (side.library.span || t('今日时段未列出'))
          : t('未核实'), side.library.url);
        add(t('校历'), side.calendar.next_event
          ? `${side.calendar.next_event.date} ${t(side.calendar.next_event.name)}`
          : t('未核实'), side.calendar.url);
        add(t('当地时间'), `${side.clock} ${side.utc}`, null);
        add(t('官方入口'), `${side.resource_count}`, side.homepage_url);
        col.append(head, dl);
        grid.append(col);
      }

      const verdictBox = document.createElement('div');
      verdictBox.className = 'cmp-verdict';
      verdictBox.append(node('strong', t('Agent 裁决')));
      const ul = document.createElement('ul');
      for (const item of data.verdict) {
        const li = document.createElement('li');
        li.append(node('span', item.summary));
        if (item.citations?.length) {
          const cites = document.createElement('div');
          cites.className = 'cmp-cites';
          for (const c of item.citations) {
            cites.append(Object.assign(node('a', `${c.label} ↗`), { href: c.url, target: '_blank', rel: 'noopener' }));
          }
          li.append(cites);
        } else {
          const emptyCite = node('small', t('暂无已核实来源（未核实）'));
          emptyCite.className = 'cmp-cites';
          li.append(emptyCite);
        }
        ul.append(li);
      }
      verdictBox.append(ul);
      const parts = [];
      if (data.unverified_notice) {
        const noteText = zh ? data.unverified_note_zh : data.unverified_note_en;
        const notice = node('p', `${t('未核实提醒')}：${noteText || t('未核实')}`);
        notice.className = 'cmp-notice';
        parts.push(notice);
      }
      parts.push(grid, verdictBox);
      body.replaceChildren(...parts);
    } catch {
      body.replaceChildren(node('small', t('未核实')));
    }
  }

  function populate() {
    if (selA.dataset.ready) return;
    selA.dataset.ready = '1';
    fetch(`/campus/schools?lang=${encodeURIComponent(language)}`)
      .then(r => (r.ok ? r.json() : []))
      .then(schools => {
        for (const s of schools) {
          const label = zh ? s.name : (s.english_name || s.name);
          selA.append(new Option(label, s.id));
          selB.append(new Option(label, s.id));
        }
        const resolved = resolveComparePair(location.search, schools, choice.value);
        selA.value = resolved.schoolA;
        selB.value = resolved.schoolB;
        selA.onchange = selB.onchange = () => {
          if (selA.value === selB.value) return;
          runCompare();
        };
        runCompare().then(() => {
          if (resolved.fromDeepLink) {
            el('compare-title')?.scrollIntoView({ block: 'start', behavior: 'auto' });
          }
        });
      })
      .catch(() => {});
  }

  populate();
}

function renderPassportCard(choice, data, coords) {
  const body = el('passport-body');
  const countEl = el('passport-count');
  if (!body || !countEl) return;
  const schoolId = choice.value;
  const passport = readPassport(localStorage);
  const count = stampCount(passport);
  const stamped = hasStamp(passport, schoolId);
  const stamp = passport.stamps[schoolId];
  const schoolLabel = choice.selectedOptions?.[0]?.textContent || stamp?.name || schoolId;
  countEl.textContent = `${t('已集章')} ${count} / 100`;

  const left = document.createElement('div');
  left.className = 'pp-info';
  const statusLine = node('p', stamped
    ? `${t('已盖章')} · ${stamp.stampedAt} (${stamp.via === 'quiz' ? t('答题解锁') : schoolId.toUpperCase()})`
    : t('未盖章：访问学校主页或答对 1 道事实题即可解锁'));
  statusLine.className = 'pp-status';
  left.append(statusLine);

  const feedback = node('small', '');
  feedback.className = 'pp-feedback';

  const canvas = document.createElement('canvas');
  canvas.className = 'pp-canvas';
  canvas.setAttribute('aria-label', `${schoolLabel} postcard preview`);
  let curState = { stamped, stamp, count, photoImage: null, photoCredit: '' };
  const draw = () => {
    renderPostcardCanvas(canvas, {
      schoolId,
      name: schoolLabel,
      englishName: curState.stamp?.englishName || '',
      stamped: curState.stamped,
      stampedAt: curState.stamp?.stampedAt || data.today,
      via: curState.stamp?.via || 'hub',
      totalStamps: curState.count,
      coordsText: coords?.verified ? `${coords.lat.toFixed(2)}, ${coords.lon.toFixed(2)}` : '',
      photoImage: curState.photoImage,
      photoCredit: curState.photoCredit,
    });
  };
  draw();
  loadSchoolPhotos().then(async photos => {
    const entry = photos?.[schoolId];
    if (!entry) return;
    const img = await loadCampusPhotoElement(entry);
    if (!img || !canvas.isConnected || choice.value !== schoolId) return;
    const creditParts = [];
    if (entry.author) creditParts.push(entry.author);
    if (entry.license) creditParts.push(entry.license);
    curState.photoImage = img;
    curState.photoCredit = creditParts.length ? `Photo: ${creditParts.join(' · ')}` : '';
    draw();
  });

  const downloadBtn = node('button', t('下载明信片 PNG'));
  downloadBtn.type = 'button';
  downloadBtn.className = 'pp-download';
  downloadBtn.disabled = !stamped;
  downloadBtn.onclick = () => downloadPostcard(canvas, schoolId);

  if (!stamped) {
    const q = buildFactQuestion(schoolLabel, data, language);
    if (q) {
      const quiz = document.createElement('div');
      quiz.className = 'pp-quiz';
      quiz.append(node('strong', q.prompt));
      const opts = document.createElement('div');
      opts.className = 'pp-opts';
      for (const option of q.options) {
        const btn = node('button', option);
        btn.type = 'button';
        btn.className = 'pp-opt';
        btn.onclick = () => {
          if (option === q.answer) {
            const res = recordStamp(localStorage, schoolId, {
              via: 'quiz',
              name: schoolLabel,
              date: data.today,
            });
            const nextCount = stampCount(res.passport);
            countEl.textContent = `${t('已集章')} ${nextCount} / 100`;
            statusLine.textContent = `${t('已盖章')} · ${data.today} (${t('答题解锁')})`;
            feedback.textContent = t('答对了，已盖章');
            downloadBtn.disabled = false;
            quiz.remove();
            curState = { ...curState, stamped: true, stamp: res.passport.stamps[schoolId], count: nextCount };
            draw();
          } else {
            feedback.textContent = t('再试一次');
          }
        };
        opts.append(btn);
      }
      quiz.append(opts);
      left.append(quiz);
    } else {
      left.append(node('small', t('当前学校暂无已核实事实题，访问学校主页即可盖章')));
    }
  }

  const actions = document.createElement('div');
  actions.className = 'pp-actions';
  actions.append(downloadBtn, Object.assign(node('a', `${schoolLabel} ↗`), { href: `/campus/${encodeURIComponent(schoolId)}` }));
  left.append(feedback, actions);

  body.replaceChildren(left, canvas);
}

function renderTodayCards(data, school) {
  const timetableRoot = el('timetable-today-list');
  const sealRoot = el('today-seal-body');
  if (!timetableRoot || !sealRoot) return;
  const courses = readLocalPlanner(school, 'timetable');
  const tasks = readLocalPlanner(school, 'deadlines');
  const now = new Date();
  const { classes, deadlines } = agendaFor(courses, tasks, now);
  const remaining = classes.filter(item => item.state !== 'ended').slice(0, 3);
  timetableRoot.replaceChildren();
  if (!remaining.length) {
    timetableRoot.append(node('p', t('今天暂无剩余课程')));
  } else {
    for (const { course, state } of remaining) {
      const row = document.createElement('div');
      row.className = 'tt-row' + (state === 'next' || (state === 'current' && !remaining.some(x => x.state === 'next')) ? ' is-next' : '');
      row.dataset.state = state;
      const meta = node('div', `${course.start}–${course.end}` + (course.location ? ` · ${course.location}` : ''));
      meta.className = 'tt-meta';
      const title = node('strong', course.name);
      if (course.parity === 'odd' || course.parity === 'even') {
        title.append(Object.assign(node('span', t(course.parity === 'odd' ? '单' : '双')), { className: 'tt-parity' }));
      }
      row.append(title, meta);
      if (state === 'current' || state === 'next') {
        const badge = node('small', t(state === 'current' ? '进行中' : '下一节'));
        badge.className = 'tt-state';
        row.append(badge);
      }
      timetableRoot.append(row);
    }
  }
  const dateObj = new Date(data.today + 'T12:00:00Z');
  const weekdayLabel = dateObj.toLocaleDateString(language, { weekday: 'long', timeZone: 'UTC' });
  const nextClass = remaining.find(x => x.state === 'next') ?? remaining[0];
  const nextDue = deadlines[0];
  const dl = document.createElement('dl');
  dl.className = 'today-seal-dl';
  const addRow = (label, value, slot) => {
    const dd = node('dd', value);
    if (slot) dd.dataset.slot = slot;
    dl.append(node('dt', label), dd);
  };
  addRow(t('校园当地时间'), `${data.clock} ${data.utc}`);
  addRow(t('天气'), t('未接入实时天气'), 'weather');
  addRow(t('下一节课'), nextClass ? `${nextClass.course.start} ${nextClass.course.name}` : t('暂无'));
  addRow(t('最近截止'), nextDue ? `${nextDue.task.dueDate} ${nextDue.task.title}` : t('暂无'));
  const dateHead = node('strong', data.today);
  dateHead.className = 'today-seal-date';
  const weekLine = node('small', weekdayLabel);
  weekLine.className = 'today-seal-week';
  sealRoot.replaceChildren(dateHead, weekLine, dl);
}

export function mountBento(choice, enter, options = {}) {
  if (options?.mode === 'home') {
    mountHomeBento(choice, enter, options.schools || []);
    return;
  }
  el('bento-root').innerHTML = `  <div id="board" class="waiting">
    <button id="board-state">正在读取校历与时段…</button>
    <section class="live morning-brief"><header><h3>校园晨报</h3><small id="mb-coords"></small></header><div id="morning-brief-body"></div></section>
    <section class="live"><header><h3 id="month">校历</h3><button id="prev-month" aria-label="上个月">‹</button><button id="next-month" aria-label="下个月">›</button></header><div id="days"></div><small id="dates"></small></section>
    <section class="live tea"><h3 id="until"></h3><strong id="remaining"></strong><div id="event-date"></div><a id="event-link" target="_blank" rel="noopener">查看校历 ↗</a></section>
    <section><header><h3>常见问题</h3><small>示例问题</small></header><div id="popular"></div></section>
    <section class="clay"><h3>宿舍合买分摊</h3><div class="expenses"><label>总金额（元）<input id="amount" inputmode="decimal" placeholder="0.00"></label><label>人数<input id="people" inputmode="numeric" placeholder="几人"></label></div><output id="share" for="amount people"></output></section>
    <section class="live olive"><header><h3>图书馆</h3><small id="clock"></small></header><div id="hours"></div><small>按常规时段估算，假期及临时调整以公告为准。</small><a id="hours-link" target="_blank" rel="noopener">馆方安排 ↗</a></section>
    <section><h3>快捷提问</h3><div id="samples"></div></section>
    <section class="live today-seal-card"><header><h3>今日</h3><span class="seal-mark" aria-hidden="true">今</span></header><div id="today-seal-body"></div></section>
    <section class="live timetable-today"><header><h3>今日课程</h3><a href="/planner#timetable">管理课表 ↗</a></header><div id="timetable-today-list"></div></section>
    <section class="live passport-card"><header><h3 id="passport-title">校园护照</h3><small id="passport-count"></small></header><div id="passport-body"></div></section>
    <section class="live compare-card"><header><h3 id="compare-title">双校对决</h3><div class="cmp-head-meta"><small>裁决仅基于已核实官方来源，未核实项不作臆测</small><button type="button" id="cmp-copy-link" class="cmp-copy-btn">复制链接</button></div></header><div class="cmp-controls"><select id="cmp-a" aria-label="对比学校 A"></select><span aria-hidden="true">vs</span><select id="cmp-b" aria-label="对比学校 B"></select></div><div id="compare-body"></div></section>
  </div>`;
  const board = el('board');
  const walker = document.createTreeWalker(board, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) walker.currentNode.data = t(walker.currentNode.data);
  el('passport-title')?.prepend(passportSvg(), ' ');
  el('compare-title')?.prepend(compareSvg(), ' ');
  for (const button of board.querySelectorAll('[aria-label]')) button.ariaLabel = t(button.ariaLabel);
  el('people').placeholder = t('几人');
  const examples = quickQuestions();
  el('samples').replaceChildren(...examples.map(([role, question]) => {
    const button = document.createElement('button');
    const title = document.createElement('b');
    title.textContent = role;
    button.append(title, question);
    button.onclick = () => enter(question);
    return button;
  }));
  const questions = exampleQuestions().slice(0, 5);
  el('popular').replaceChildren(...questions.map(q => {
    const button = node('button', q);
    button.onclick = () => enter(q);
    return button;
  }));
  el('amount').oninput = el('people').oninput = split;
  split();
  let offset = 0;
  let request;
  async function load() {
    request?.abort();
    request = new AbortController();
    try {
      const r = await fetch('/campus/dashboard/' + encodeURIComponent(choice.value), {signal: request.signal});
      if (!r.ok) throw Error();
      const data = await r.json();
      renderMonth(data, offset);
      for (const [id, step] of [['prev-month', -1], ['next-month', 1]]) {
        el(id).onclick = () => renderMonth(data, offset += step);
      }
      const next = data.remaining;
      el('until').textContent = next ? t(next.name) + ' · ' + t('倒计时') : t('校历倒计时');
      el('remaining').textContent = next ? next.days + ' ' + t('天') + ' ' + next.hours + ' ' + t('小时') : t('暂无已核实节点');
      el('event-date').textContent = next ? next.date + ' · 00:00 ' + data.utc : '';
      el('clock').textContent = data.libraries.length ? (data.tz === 'Asia/Shanghai' ? t('北京时间') : t('当地时间') + ' ' + data.utc) + ' ' + data.clock : '';
      const list = el('hours');
      list.replaceChildren();
      const states = {open: '开放中', closed: '已闭馆', unlisted: '今日时段未列出', notice: '休校期间，开放以馆方公告为准'};
      for (const item of data.libraries) {
        const name = zh ? item.label : (t(item.label) !== item.label ? t(item.label) : item.label_en ?? item.label);
        const line = node('div', name);
        const status = item.closure_url && item.state === 'closed' ? '假期闭馆' : states[item.state] ?? states.closed;
        line.append(node('strong', t(status)), node('time', item.span ?? ''));
        const note = zh ? item.note : item.note_en;
        if (note) line.append(node('small', note));
        list.append(line);
      }
      if (!list.childElementCount) list.textContent = t('暂无核实的开放时间');
      for (const [id, url] of [['event-link', data.source], ['hours-link', data.hours_url]]) {
        el(id).hidden = !url;
        if (url) el(id).href = url;
      }
      renderTodayCards(data, choice.value);
      renderPassportCard(choice, data, null);
      mountCompareCard(choice);
      renderMorningBriefSkeleton();
      el('board').classList.remove('waiting');
      fetch('/campus/context/' + encodeURIComponent(choice.value) + '?include_weather=false', {signal: request.signal})
        .then(res => (res.ok ? res.json() : null))
        .then(async ctx => {
          if (!ctx) return;
          const coordLabel = el('mb-coords');
          if (coordLabel) {
            if (ctx.coords?.verified && ctx.coords.source) {
              coordLabel.replaceChildren(Object.assign(node('a', `${ctx.coords.lat.toFixed(2)}, ${ctx.coords.lon.toFixed(2)} ↗`), { href: ctx.coords.source, target: '_blank', rel: 'noopener' }));
            } else {
              coordLabel.textContent = t('未核实');
            }
          }
          renderPassportCard(choice, data, ctx.coords);
          // Fetch Open-Meteo directly from the browser (cached 45 min per school).
          const weather = await fetchDirectWeather(choice.value, ctx.coords, {
            storage: globalThis.localStorage,
            signal: request.signal,
          });
          renderMorningBrief({ ...ctx, weather }, data);
        })
        .catch(() => {});
    } catch (error) {
      if (error.name === 'AbortError') return;
      el('board').classList.add('waiting');
      el('board-state').textContent = t('校历和时段暂不可用，点击重试');
    }
  }
  function change() {
    offset = 0;
    el('board').classList.add('waiting');
    el('board-state').textContent = t('正在读取校历与时段…');
    load();
  }
  choice.addEventListener?.('change', change);
  el('board-state').onclick = change;
  change();
  const timer = setInterval(() => {
    if (el('entry')?.hidden) clearInterval(timer);
    else load();
  }, 30000);
}
