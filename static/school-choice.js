const key = 'campus-agent:default-school:v1';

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
      ? (zh ? '★ 已设为我的学校 · 取消' : '★ My school · Remove')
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
