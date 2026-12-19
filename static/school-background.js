let photosPromise;
const photoUrl = value => typeof value === 'string' ? value : (value && (value.url || value.src || value.photo));
async function photos() {
  if (!photosPromise) photosPromise = fetch('/static/data/school-photos.json', {cache:'no-store'}).then(r => r.ok ? r.json() : {}).catch(() => ({}));
  return photosPromise;
}
export async function setSchoolBackground(schoolId) {
  const token = (setSchoolBackground.token = (setSchoolBackground.token || 0) + 1);
  const data = await photos();
  if (token !== setSchoolBackground.token) return;
  const value = Array.isArray(data) ? data.find(x => x.id === schoolId || x.schoolId === schoolId) : data[schoolId];
  const url = photoUrl(value);
  if (!url) { document.body.removeAttribute('data-school-background'); document.body.style.removeProperty('--school-background-image'); return; }
  document.body.style.setProperty('--school-background-image', `url(${JSON.stringify(url)})`);
  document.body.setAttribute('data-school-background', schoolId);
}
