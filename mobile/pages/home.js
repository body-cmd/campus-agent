const form = document.querySelector('form');
const status = document.querySelector('[role=status]');
const offline = '当前离线，校园问答不可用。课表、竞赛和地图仍可使用。';
function connectivity() {
  form.querySelector('button').disabled = !navigator.onLine;
  if (!navigator.onLine) status.textContent = offline;
  else if (status.textContent === offline) status.textContent = '';
}
window.addEventListener('offline', connectivity);
window.addEventListener('online', connectivity);
connectivity();

form.onsubmit = async event => {
  event.preventDefault();
  const message = form.querySelector('textarea').value.trim();
  if (!message || !navigator.onLine) return connectivity();
  const button = form.querySelector('button');
  button.disabled = true;
  status.textContent = '正在查询…';
  try {
    const frames = await window.__TAURI__.core.invoke('ask', { message });
    let answer = '';
    for (const line of frames.split(/\r?\n/)) {
      if (!line.startsWith('data:') || line.endsWith('[DONE]')) continue;
      const frame = JSON.parse(line.slice(5));
      if (frame.error) throw Error();
      answer += frame.content || '';
    }
    if (!answer) throw Error();
    status.textContent = answer;
  } catch {
    status.textContent = '校园问答暂不可用，请检查网络后重试。';
  } finally {
    connectivity();
  }
};
