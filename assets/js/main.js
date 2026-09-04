(function(){'use strict';
const q=(s,c=document)=>c.querySelector(s),qa=(s,c=document)=>Array.from(c.querySelectorAll(s));
const nav=q('.nav-links'),toggle=q('.nav-toggle');
if(toggle&&nav){toggle.addEventListener('click',()=>{const open=nav.classList.toggle('open');toggle.setAttribute('aria-expanded',String(open));});qa('a',nav).forEach(a=>a.addEventListener('click',()=>{nav.classList.remove('open');toggle.setAttribute('aria-expanded','false');}));}
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
if(!reduced&&'IntersectionObserver'in window){const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('is-visible');io.unobserve(e.target)}}),{rootMargin:'0px 0px -8%'});qa('.reveal').forEach(el=>io.observe(el));}else qa('.reveal').forEach(el=>el.classList.add('is-visible'));
const bt=q('.back-to-top');if(bt){addEventListener('scroll',()=>bt.style.display=scrollY>700?'grid':'none',{passive:true});bt.addEventListener('click',()=>scrollTo({top:0,behavior:reduced?'auto':'smooth'}));}
function loadGA(){const id=(window.TUTELA_CONFIG||{}).gaMeasurementId;if(!id||q('script[data-ga]'))return;const s=document.createElement('script');s.async=true;s.dataset.ga='1';s.src='https://www.googletagmanager.com/gtag/js?id='+encodeURIComponent(id);document.head.appendChild(s);window.dataLayer=window.dataLayer||[];window.gtag=function(){dataLayer.push(arguments)};gtag('js',new Date());gtag('config',id,{anonymize_ip:true});}
const banner=q('.cookie-banner');const KEY='tutela_consent_v1';let consent='';try{consent=localStorage.getItem(KEY)||''}catch(e){}
if(consent==='analytics')loadGA();if(banner&&!consent)banner.hidden=false;
qa('[data-consent]').forEach(b=>b.addEventListener('click',()=>{const value=b.dataset.consent;try{localStorage.setItem(KEY,value)}catch(e){}if(banner)banner.hidden=true;if(value==='analytics')loadGA();}));
qa('[data-cookie-settings]').forEach(b=>b.addEventListener('click',e=>{e.preventDefault();try{localStorage.removeItem(KEY)}catch(err){}if(banner)banner.hidden=false;}));
qa('.depesche-signup').forEach(f=>f.addEventListener('submit',function(e){e.preventDefault();const btn=q('button[type=submit]',f),ok=q('.depesche-ok',f),err=q('.depesche-error',f);if(btn)btn.disabled=true;if(ok)ok.hidden=true;if(err)err.hidden=true;fetch(f.action,{method:'POST',body:new URLSearchParams(new FormData(f))}).then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);if(ok)ok.hidden=false;f.reset();}).catch(()=>{if(err)err.hidden=false;}).finally(()=>{if(btn)btn.disabled=false;});}));
const cf=q('#contact-form');if(cf){cf.addEventListener('submit',e=>{e.preventDefault();const fd=new FormData(cf);const subject='Tutela-Anfrage: '+(fd.get('topic')||'Allgemein');const body=['Name: '+(fd.get('name')||''),'E-Mail: '+(fd.get('email')||''),'','Nachricht:',fd.get('message')||''].join('\n');location.href='mailto:info@3xb.me?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body);});}
})();
