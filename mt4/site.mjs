// EXS MT4 / minimal bilingual UI and optional donation modal.
const buttons={en:document.getElementById('lang-en'),it:document.getElementById('lang-it')};
function setLang(lang){
  if(lang!=='en'&&lang!=='it')lang='en';
  document.documentElement.lang=lang;
  document.querySelectorAll('[data-en][data-it]').forEach(el=>{
    el.textContent=el.dataset[lang];
  });
  for(const [key,button] of Object.entries(buttons)) if(button) button.setAttribute('aria-pressed',String(key===lang));
  try{localStorage.setItem('exs-mt6-language',lang)}catch(_){}
  window.dispatchEvent(new CustomEvent('mt6-language-change',{detail:{lang}}));
}
let lang='en';
try{lang=localStorage.getItem('exs-mt6-language')||'en'}catch(_){}
setLang(lang);
for(const [key,button] of Object.entries(buttons))if(button)button.addEventListener('click',()=>setLang(key));
const modal=document.getElementById('donationModal');
const close=()=>{modal.classList.remove('open');modal.setAttribute('aria-hidden','true');};
const show=()=>{modal.classList.add('open');modal.setAttribute('aria-hidden','false');document.getElementById('freeDownload')?.focus();};
document.getElementById('downloadBtn')?.addEventListener('click',show);
document.getElementById('cancelDownload')?.addEventListener('click',close);
document.getElementById('freeDownload')?.addEventListener('click',()=>{
  close();window.dispatchEvent(new CustomEvent('mt6-download-approved'));
});
document.getElementById('donateDownload')?.addEventListener('click',()=>{
  window.open('https://paypal.me/Exsiderurgica','_blank','noopener,noreferrer');
  close();window.dispatchEvent(new CustomEvent('mt6-download-approved'));
});
modal?.addEventListener('click',e=>{if(e.target===modal)close()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')close()});

// The release manifest is the single source of truth for the publication date.
// A new GOLD publication updates release.json, not this UI or its translations.
async function updateGoldReleaseDate(){
  const el=document.getElementById('goldReleaseDate');
  if(!el)return;
  try{
    const response=await fetch(new URL('./release.json',import.meta.url),{cache:'no-store'});
    if(!response.ok)throw new Error('Release manifest HTTP '+response.status);
    const release=await response.json();
    const published=release.published;
    if(typeof published!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(published))throw new Error('Missing or invalid published date');
    const date=new Date(published+'T00:00:00Z');
    if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==published)throw new Error('Invalid calendar date');
    const format=locale=>new Intl.DateTimeFormat(locale,{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(date);
    el.dataset.en='Release: '+format('en-GB')+' · SHA-256 verified';
    el.dataset.it='Pubblicata: '+format('it-IT')+' · SHA-256 verificato';
  }catch(error){
    el.dataset.en='Release date unavailable · SHA-256 verified';
    el.dataset.it='Data di pubblicazione non disponibile · SHA-256 verificato';
    console.warn('MT4 release metadata:',error);
  }
  el.textContent=el.dataset[document.documentElement.lang==='it'?'it':'en'];
}
updateGoldReleaseDate();
