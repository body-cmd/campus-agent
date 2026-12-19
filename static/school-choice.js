const key = 'campus-agent:default-school:v1';

// A chat reply can arrive before the school directory, including after a failed load.
export function pendingSchoolChoices(render) {
  let pending = null;
  function flush(directory) {
    if (!pending || !directory.size) return;
    const { ids, item } = pending;
    pending = null;
    if (!item.isConnected) return;
    const choices = [...new Set(ids)].map(id => directory.get(id)).filter(Boolean);
    if (choices.length > 1) render(item, choices);
  }
  return {
    offer(ids, item, directory) {
      pending = { ids, item };
      flush(directory);
    },
    flush,
    clear() { pending = null; },
  };
}

export function savedSchool() {
  try { return localStorage.getItem(key) || ''; }
  catch { return ''; }
}

// An explicit empty school selects a personal workspace even with a default.
export function requestedSchool(query = location.search) {
  const params = new URLSearchParams(query);
  return params.get('school') ?? (params.has('draft') ? '' : savedSchool());
}

const PREFERENCE_COPY = Object.freeze({
  'zh-CN': {
    selected: '★ 已设为我的学校 · 取消',
    unselected: '☆ 设为我的学校',
    title: '仅在此浏览器记住，下次打开时自动选择',
    unavailable: '浏览器不允许保存偏好',
  },
  'zh-TW': {
    selected: '★ 已設為我的學校 · 取消',
    unselected: '☆ 設為我的學校',
    title: '僅在此瀏覽器記住，下次開啟時自動選擇',
    unavailable: '瀏覽器不允許儲存偏好',
  },
  en: {
    selected: '★ My school · Remove',
    unselected: '☆ Set as my school',
    title: 'Remember in this browser only',
    unavailable: 'Storage unavailable',
  },
  ja: {
    selected: '★ マイスクール · 解除',
    unselected: '☆ マイスクールに設定',
    title: 'このブラウザにのみ保存されます（次回自動で選択）',
    unavailable: 'ブラウザに保存できません',
  },
  ko: {
    selected: '★ 내 학교 · 삭제',
    unselected: '☆ 내 학교로 설정',
    title: '이 브라우저에만 저장됩니다(다음 방문 시 자동 선택)',
    unavailable: '브라우저에 저장할 수 없습니다',
  },
  es: {
    selected: '★ Mi universidad · Quitar',
    unselected: '☆ Establecer como mi universidad',
    title: 'Recordar solo en este navegador',
    unavailable: 'Almacenamiento no disponible',
  },
  fr: {
    selected: '★ Mon établissement · Retirer',
    unselected: '☆ Définir comme mon établissement',
    title: 'Mémoriser uniquement dans ce navigateur',
    unavailable: 'Stockage indisponible',
  },
});

export function schoolPreference(button, current, language) {
  const copy = PREFERENCE_COPY[language] || PREFERENCE_COPY.en;
  function render() {
    const id = current();
    const selected = !!id && savedSchool() === id;
    button.hidden = !id;
    button.setAttribute('aria-pressed', String(selected));
    button.textContent = selected ? copy.selected : copy.unselected;
    button.title = copy.title;
  }
  button.onclick = () => {
    const id = current();
    if (!id) return;
    try {
      if (savedSchool() === id) localStorage.removeItem(key);
      else localStorage.setItem(key,id);
      render();
    } catch {
      button.textContent = copy.unavailable;
    }
  };
  window.addEventListener('storage', render);
  window.addEventListener('pageshow', render);
  render();
  return render;
}
