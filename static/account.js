import {accountCopy} from './account-copy.js';
import {robustFetch} from './fetch-utils.js';
import {language, translate} from './i18n.js';
const $ = id => document.getElementById(id);
const en = !language.startsWith('zh');
const t = (zh,english) => en ? english : zh;
if (en) {
  document.title = 'Sign-in management · Campus Assistant';
  for (const item of document.querySelectorAll('[data-en]')) item.textContent = item.dataset.en;
  const nav = document.querySelector('header nav');
  if (nav) nav.setAttribute('aria-label', 'Navigation');
  $('language').textContent = '中文';
  $('language').href = '?lang=zh-CN';
}
for (const item of document.querySelectorAll('[data-account-copy]')) {
  item.textContent = translate(accountCopy, item.dataset.accountCopy);
}
const errors = {
  invalid_input:t('请检查用户名和密码格式。','Check your username and password format.'),
  invalid_credentials:t('用户名或密码有误。','Incorrect username or password.'),
  username_taken:t('此用户名已被使用。','Username already in use.'),
  account_changed:t('登录账号有变化，请刷新后再操作。','Account changed. Refresh before continuing.'),
  rate_limited:t('尝试次数过多，请稍后重试。','Too many attempts. Try again later.'),
};
let busy = false;
async function request(action,body) {
  const response = await robustFetch('/api/account/'+action,body ? {
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
  } : {cache:'no-store'});
  const data = await response.json();
  if (action==='sessions' && data.detail==='unauthenticated') return {};
  if (!response.ok) throw new Error(data.detail);
  return data;
}
async function update(action,body) {
  if (busy) return;
  busy = true;
  for (const button of document.querySelectorAll('button')) button.disabled = true;
  $('status').textContent = t('正在更新…','Updating…');
  try {
    if (action) {
      await request(action,body);
      $('access').reset();
    }
    const {username,others} = await request('sessions');
    $('access').hidden = !!username;
    $('active').hidden = !username;
    $('name').textContent = username || '';
    $('count').textContent = others ?? 0;
    $('status').textContent = action==='logout-others' ? t('已退出其他会话。','Other sessions signed out.') : '';
  } catch (error) {
    $('status').textContent = errors[error.message] || t('无法更新登录状态，请刷新。','Could not update sign-in status. Please refresh.');
    if (action && !['login','register'].includes(action)) $('active').hidden = true;
  } finally {
    for (const button of document.querySelectorAll('button')) button.disabled = false;
    $('others').disabled = Number($('count').textContent)===0;
    busy = false;
  }
}
$('access').onsubmit = event => {
  event.preventDefault();
  update(event.submitter?.value || 'login',Object.fromEntries(new FormData(event.target)));
};
$('refresh').onclick = ()=>update();
$('logout').onclick = ()=>update('logout',{username:$('name').textContent});
$('others').onclick = ()=>{
  if (confirm(t('确认退出其他所有会话？','Sign out all other sessions?'))) {
    update('logout-others',{username:$('name').textContent});
  }
};
window.addEventListener('pageshow',()=>update());
