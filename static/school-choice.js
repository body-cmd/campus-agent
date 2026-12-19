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

export function schoolPreference(button, current, language) {
  const zh = language.startsWith('zh');
  function render() {
    const id = current();
    const selected = !!id && savedSchool() === id;
    button.hidden = !id;
    button.setAttribute('aria-pressed', String(selected));
    button.textContent = selected
      ? ({'zh-CN':'★ 已设为我的学校 · 取消','zh-TW':'★ 已設為我的學校 · 取消',en:'★ My school · Remove',ja:'★ マイスクール · 解除',ko:'★ 내 학교 · 삭제',es:'★ Mi universidad · Quitar',fr:'★ Mon établissement · Retirer'}[language] || '★ My school · Remove')
      : (zh ? '☆ 设为我的学校' : '☆ Set as my school');
    button.title = zh ? '仅在此浏览器记住，下次打开时自动选择' : 'Remember in this browser only';
  }
  button.onclick = () => {
    const id = current();
    if (!id) return;
    try {
      if (savedSchool() === id) localStorage.removeItem(key);
      else localStorage.setItem(key,id);
      render();
    } catch {
      button.textContent = zh ? '浏览器不允许保存偏好' : 'Storage unavailable';
    }
  };
  window.addEventListener('storage', render);
  window.addEventListener('pageshow', render);
  render();
  return render;
}
