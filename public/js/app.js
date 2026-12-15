
(function(){
'use strict';
const DEFAULT_LOGO='/img/logo.png';
const $=id=>document.getElementById(id);
const clone=o=>o==null?o:JSON.parse(JSON.stringify(o));
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>Math.round(+n||0).toLocaleString('fr-FR').replace(/\u202f|\u00a0/g,' ');
const pct=n=>(Math.round(n*100)/100).toLocaleString('fr-FR')+' %';
const MOIS=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
const moisLib=p=>{ if(!p) return '—'; const [y,m]=p.split('-').map(Number); return MOIS[m-1][0].toUpperCase()+MOIS[m-1].slice(1)+' '+y; };
const dFr=s=>{ if(!s) return '—'; const d=new Date(s+'T00:00:00'); return isNaN(d)?'—':d.toLocaleDateString('fr-FR'); };
const dash=s=>s?esc(s):'<span style="color:#A9AFC6">—</span>';
const lsGet=(k,d)=>{ try{ const v=JSON.parse(localStorage.getItem(k)); return v==null?d:v; }catch(e){ return d; } };
const lsSet=(k,v)=>{ try{ localStorage.setItem(k,JSON.stringify(v)); }catch(e){} };
const today=new Date();
const ym=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const lastDayOf=p=>{ const [y,m]=p.split('-').map(Number); return iso(new Date(y,m,0)); };
const initials=n=>(n||'?').split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0].toUpperCase()).join('')||'?';

let toastT;
function toast(msg){ const t=$('toast'); t.textContent=msg; t.hidden=false; clearTimeout(toastT); toastT=setTimeout(()=>t.hidden=true,4200); }
function ask(title,text,yes){ return new Promise(res=>{ const m=$('modal'); $('mTitle').textContent=title; $('mText').textContent=text; $('mYes').textContent=yes||'Confirmer'; m.hidden=false; $('mYes').focus();
  const done=v=>{ m.hidden=true; $('mYes').onclick=$('mNo').onclick=null; res(v); }; $('mYes').onclick=()=>done(true); $('mNo').onclick=()=>done(false); }); }

// ---------- nombre en lettres ----------
const U=["zéro","un","deux","trois","quatre","cinq","six","sept","huit","neuf","dix","onze","douze","treize","quatorze","quinze","seize","dix-sept","dix-huit","dix-neuf"];
const D=["","dix","vingt","trente","quarante","cinquante","soixante","soixante","quatre-vingt","quatre-vingt"];
function deux(n){ if(n<20) return U[n]; const d=Math.floor(n/10),u=n%10;
  if(d===7||d===9) return D[d]+(d===7&&u===1?"-et-":"-")+U[10+u];
  if(u===0) return d===8?"quatre-vingts":D[d];
  if(u===1&&d!==8) return D[d]+"-et-un"; return D[d]+"-"+U[u]; }
function trois(n,inv){ const c=Math.floor(n/100),r=n%100; let s="";
  if(c>0){ s=c===1?"cent":U[c]+"-cent"; if(r===0&&c>1&&!inv) s+="s"; }
  if(r>0){ let t=deux(r); if(inv&&t==="quatre-vingts") t="quatre-vingt"; s+=(s?"-":"")+t; } return s; }
function lettres(n){ n=Math.round(Math.abs(n)); if(n===0) return "zéro";
  const mi=Math.floor(n/1e9),mo=Math.floor(n/1e6)%1000,k=Math.floor(n/1e3)%1000,r=n%1000,p=[];
  if(mi) p.push(trois(mi)+"-milliard"+(mi>1?"s":"")); if(mo) p.push(trois(mo)+"-million"+(mo>1?"s":""));
  if(k) p.push(k===1?"mille":trois(k,true)+"-mille"); if(r) p.push(trois(r)); return p.join("-"); }

// ---------- modèles de données ----------
const CO_FIELDS=[['emp_nom','Raison sociale','GENIUS GROUPS SAS','full'],['emp_adresse','Adresse',"Abidjan, Côte d'Ivoire",'full'],['emp_tel','Téléphone',''],['emp_mail','E-mail',''],['emp_rccm','RCCM',''],['emp_ncc','N° compte contribuable',''],['emp_cnps','N° employeur CNPS','']];
const PARAMS=[['p_plaf_ret','Plafond retraite (FCFA)',3375000],['p_plaf_pf','Plafond PF / maternité (FCFA)',75000],['p_plaf_at','Plafond accident du travail (FCFA)',75000],['p_ret_s','Retraite salarié (%)',6.3],['p_ret_p','Retraite employeur (%)',7.7],['p_pf','Prestations familiales (%)',5],['p_mat','Assurance maternité (%)',0.75],['p_at','Accident du travail (%)',2],['p_cmu_s','CMU salarié / personne',500],['p_cmu_p','CMU employeur / personne',500]];
function defaultCompany(){ const fields={},params={}; CO_FIELDS.forEach(([k,,d])=>fields[k]=d); PARAMS.forEach(([k,,d])=>params[k]=d); return {fields,extras:[],params,logo:null}; }
function normCompany(d){ const c=defaultCompany(); if(!d) return c; const src=d.fields||d;
  CO_FIELDS.forEach(([k])=>{ if(src[k]!=null) c.fields[k]=String(src[k]); });
  if(Array.isArray(d.extras)) c.extras=d.extras.map(x=>({l:String(x.l||''),v:String(x.v||'')}));
  const ps=d.params||d; PARAMS.forEach(([k])=>{ if(ps[k]!=null&&ps[k]!==''&&!isNaN(+ps[k])) c.params[k]=+ps[k]; });
  if(typeof d.logo==='string'&&d.logo.startsWith('data:image/')) c.logo=d.logo; return c; }

const STATUTS=['Actif','Suspendu','Départ'];
const FIXED=c=>c==='CDD'||c==='Alternance';
const stCls=v=>({'Actif':'actif','Suspendu':'suspendu','Départ':'depart'})[v]||'actif';
const statutOf=p=>(p&&p.fields&&p.fields.statut)||'Actif';
const stPill=v=>`<span class="st-pill ${stCls(v)}"><i></i>${esc(v)}</span>`;
const OPT={statut:STATUTS,per_mode:['Virement bancaire','Mobile money','Chèque','Espèces'],sal_contrat:['CDI','CDD','Alternance'],sal_situation:['Célibataire','Marié(e)','Divorcé(e)','Veuf(ve)'],stg_type:['Stage école','Stage de qualification','Stage de pré-emploi']};
const PF_COMMON=[['statut','Statut','statut','full'],['sal_nom','Nom et prénoms','text','full'],['sal_matricule','Matricule','text'],['sal_cnps','N° CNPS','text'],['sal_poste','Poste / service','text'],['sal_dept','Département','text'],['sal_adresse','Adresse','text'],['sal_tel','Téléphone','text'],['sal_mail','E-mail','text'],['per_mode','Mode de paiement','select'],['per_banque','Banque / compte','text']];
const PF_SAL=[['sal_categorie','Catégorie','text'],['sal_contrat','Type de contrat','select'],['sal_fin_contrat','Fin du contrat (CDD / alternance)','date'],['sal_embauche',"Date d'embauche",'date'],['sal_situation','Situation familiale','select'],['sal_enfants','Enfants à charge','number'],['cmu_pers','Personnes couvertes CMU','number'],['cg_ant','Solde de congés (jours)','number']];
const PF_STG=[['stg_type','Type de stage','select','full'],['stg_debut','Début du stage','date'],['stg_fin','Fin du stage','date'],['stg_ecole','Établissement','text'],['stg_tuteur','Maître de stage','text']];
function defaultPerson(type){ const fields={}; [...PF_COMMON,...PF_SAL,...PF_STG].forEach(([k,,t])=>fields[k]=t==='select'?OPT[k][0]:(t==='number'?'0':'')); fields.cmu_pers='1'; fields.base='0'; fields.statut='Actif';
  return {id:null,type:type||'salarie',fields,lists:type==='stagiaire'?{stg:[{l:'Indemnité de stage',m:0}]}:{comp:[{l:'Sursalaire',m:0}],ind:[{l:'Indemnité de transport',m:0}]}}; }
function personLists(p){ const L=p.lists||{}; return p.type==='stagiaire'?{stg:clone(L.stg||[])}:{comp:clone(L.comp||[]),ind:clone(L.ind||[])}; }
function personAmount(p){ const L=p.lists||{}; if(p.type==='stagiaire') return (L.stg||[]).reduce((s,x)=>s+(+x.m||0),0);
  return (+(p.fields&&p.fields.base)||0)+(L.comp||[]).reduce((s,x)=>s+(+x.m||0),0); }


// ---------- état ----------
const S={pRoute:{mode:'list'}, V:null, view:'home', company:defaultCompany(), persons:[], bulletins:[], drafts:[], admins:[], catalog:{}, me:null,
  B:null, PE:null, segP:'all', stP:'all', segB:'all', coDraft:null, coDirty:false, snaps:{}, stats:null, mailConfigured:false};
const isAdmin=()=>!!(S.me&&S.me.role==='admin');
const can=p=>isAdmin()||!!(S.me&&S.me.permissions&&S.me.permissions.includes(p));

// ---------- accès au serveur ----------
async function api(method,url,body){
  const opt={method,headers:{'Accept':'application/json'},credentials:'same-origin'};
  if(body!==undefined){ opt.headers['Content-Type']='application/json'; opt.body=JSON.stringify(body); }
  let res;
  try{ res=await fetch('/api'+url,opt); }catch(e){ throw {message:'Serveur injoignable. Vérifie ta connexion.'}; }
  let data=null; try{ data=await res.json(); }catch(e){}
  if(res.status===401&&url!=='/login'&&url!=='/status'){ showAuth(); throw {message:(data&&data.error)||'Session expirée, reconnecte-toi.',status:401}; }
  if(!res.ok) throw {message:(data&&data.error)||('Erreur '+res.status),status:res.status};
  return data;
}
function storeError(e){ toast((e&&e.message)||'Opération impossible, réessaie.'); }

function applyBootstrap(d){
  S.me=d.me; S.company=normCompany(d.company); S.persons=d.persons||[]; S.drafts=d.drafts||[]; S.bulletins=d.bulletins||[];
  S.admins=d.admins||[]; S.catalog=d.permissionsCatalog||{}; S.mailConfigured=!!d.mailConfigured;
}
async function refresh(silent){
  try{ const d=await api('GET','/bootstrap'); applyBootstrap(d); paintUser(); paintNav(); paintLogos(); onData(); }
  catch(e){ if(!silent) storeError(e); }
}
let pollT=null;
function startPolling(){ clearInterval(pollT); pollT=setInterval(()=>{ if(document.visibilityState==='visible'&&S.me) refresh(true); },30000); }
document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='visible'&&S.me) refresh(true); });

// ---------- connexion ----------
function showAuth(setup){
  S.me=null; clearInterval(pollT);
  document.body.classList.add('signed-out');
  const box=$('authBox');
  box.innerHTML=`
    <div class="auth-logo"><img class="logoImg" alt="Logo GENIUS GROUPS"></div>
    <h1>GENIUS GROUPS</h1><div class="slogan">SKILLS FACTORY</div>
    <p class="muted">${setup?'Premier démarrage : crée le compte administrateur.':'Connecte-toi pour accéder à la paie.'}</p>
    <form id="authForm" class="auth-form" novalidate>
      ${setup?'<label class="f">Nom et prénoms<input name="name" autocomplete="name" required></label>':''}
      <label class="f">E-mail<input name="email" type="email" autocomplete="username" required></label>
      <label class="f">Mot de passe<input name="password" type="password" autocomplete="${setup?'new-password':'current-password'}" required minlength="8"></label>
      ${setup?'<label class="f">Confirmer le mot de passe<input name="password2" type="password" autocomplete="new-password" required></label>':''}
      <p class="auth-err" id="authErr" role="alert" hidden></p>
      <button type="submit" class="primary">${setup?'Créer le compte administrateur':'Se connecter'}</button>
    </form>`;
  paintLogos();
  const f=$('authForm'); f.querySelector('input').focus();
  f.onsubmit=async e=>{ e.preventDefault(); const v=Object.fromEntries(new FormData(f)); const err=$('authErr'); err.hidden=true;
    if(setup&&v.password!==v.password2){ err.textContent='Les deux mots de passe ne correspondent pas.'; err.hidden=false; return; }
    const btn=f.querySelector('button[type=submit]'); btn.disabled=true;
    try{ const r=await api('POST',setup?'/setup':'/login',v); await enterApp(); if(r&&r.seeded) toast(`Données reprises : ${r.seeded.personsCreated} fiches, ${r.seeded.bulletinsCreated} bulletins émis et l'entreprise.`); }
    catch(x){ err.textContent=x.message; err.hidden=false; btn.disabled=false; } };
}
async function enterApp(){
  const d=await api('GET','/bootstrap'); applyBootstrap(d);
  document.body.classList.remove('signed-out');
  paintUser(); paintNav(); paintLogos(); startPolling(); route();
}

// ---------- menu utilisateur ----------
function paintUser(){
  const b=$('userBtn'); if(!S.me){ b.hidden=true; return; } b.hidden=false;
  b.innerHTML=`<span class="uav">${esc(initials(S.me.name))}</span><span class="un"><b>${esc(S.me.name)}</b><small>${isAdmin()?'Administrateur':'Compte simple'}</small></span>`;
}
$('userBtn').onclick=()=>{
  const m=openPanel(`<h3>${esc(S.me.name)}</h3><p class="muted" style="margin:0 0 10px">${esc(S.me.email)} · ${isAdmin()?'Administrateur':'Compte simple'}</p>
    ${!isAdmin()&&S.me.permissions.length?`<p class="sub" style="margin-top:0">Droits délégués</p><ul class="perm-ul">${S.me.permissions.map(p=>`<li>${esc(S.catalog[p]||p)}</li>`).join('')}</ul>`:''}
    <details><summary>Changer mon mot de passe</summary>
      <form id="pwForm" class="grid" novalidate>
        <label class="f full">Mot de passe actuel<input type="password" name="current" autocomplete="current-password"></label>
        <label class="f full">Nouveau mot de passe (8 caractères min.)<input type="password" name="next" autocomplete="new-password"></label>
        <div class="full"><button type="submit" class="primary small">Enregistrer</button></div></form></details>
    <div class="btns"><button type="button" class="danger" id="logoutBtn">Se déconnecter</button><button type="button" data-close>Fermer</button></div>`);
  m.querySelector('#pwForm').onsubmit=async e=>{ e.preventDefault(); const v=Object.fromEntries(new FormData(e.target));
    try{ await api('POST','/me/password',v); toast('Mot de passe modifié.'); closePanel(); }catch(x){ storeError(x); } };
  m.querySelector('#logoutBtn').onclick=async()=>{ try{ await api('POST','/logout'); }catch(e){} closePanel(); S.B=null; showAuth(false); };
};

// ---------- panneau modal générique ----------
function openPanel(html,wide){
  const m=$('panel'); m.querySelector('.box').innerHTML=html; m.querySelector('.box').classList.toggle('wide',!!wide); m.hidden=false;
  const f=m.querySelector('input,select,button:not([data-close])'); if(f) setTimeout(()=>f.focus(),30);
  m.querySelectorAll('[data-close]').forEach(b=>b.onclick=closePanel);
  return m;
}
function closePanel(){ $('panel').hidden=true; }
$('panel').addEventListener('click',e=>{ if(e.target.id==='panel') closePanel(); });
document.addEventListener('keydown',e=>{ if(e.key==='Escape'&&!$('panel').hidden) closePanel(); });

// ---------- thème ----------
const SUN='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const MOON='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
function applyTheme(t){ document.documentElement.dataset.theme=t; const b=$('themeBtn'); b.innerHTML=t==='dark'?SUN:MOON; b.setAttribute('aria-label',t==='dark'?'Passer en mode jour':'Passer en mode nuit'); b.title=b.getAttribute('aria-label'); }
$('themeBtn').onclick=()=>{ const t=document.documentElement.dataset.theme==='dark'?'light':'dark'; lsSet('gg-theme',t); applyTheme(t); if(S.view==='tableau') renderDashboard(); };
function logoSrc(){ return S.company.logo||DEFAULT_LOGO; }
function paintLogos(){ document.querySelectorAll('.logoImg').forEach(i=>i.src=logoSrc()); }

// ---------- navigation ----------
const VIEWS=['home','bulletin','personnel','emis','tableau','entreprise','comptes','journal','apercu'];
const VIEW_OK={tableau:()=>can('dashboard'),comptes:()=>isAdmin(),journal:()=>can('audit')};
function paintNav(){ document.querySelectorAll('[data-nav]').forEach(a=>{ const ok=VIEW_OK[a.dataset.nav]; a.hidden=ok?!ok():false; }); }
function go(path){ const h='#/'+(path==='home'?'':path); if(location.hash!==h) location.hash=h; else route(); }
function route(){
  if(!S.me) return;
  const parts=location.hash.replace(/^#\/?/,'').split('/').filter(Boolean).map(decodeURIComponent);
  let v=parts[0]||'home';
  if(!VIEWS.includes(v)||(VIEW_OK[v]&&!VIEW_OK[v]())) v='home';
  S.view=v;
  if(v==='personnel'){
    if(parts[1]==='nouveau') S.pRoute={mode:'new'};
    else if(parts[1]&&parts[2]==='modifier') S.pRoute={mode:'edit',id:parts[1]};
    else if(parts[1]) S.pRoute={mode:'detail',id:parts[1]};
    else S.pRoute={mode:'list'};
    S.PE=null;
  }
  if(v==='apercu') S.apId=parts[1]||null;
  VIEWS.forEach(x=>$('v-'+x).hidden=x!==S.view);
  const navKey=S.view==='apercu'?'emis':S.view;
  document.querySelectorAll('[data-nav]').forEach(a=>{ if(a.dataset.nav===navKey) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current'); });
  renderView(); window.scrollTo(0,0);
}
window.addEventListener('hashchange',route);
function renderView(){ ({home:renderHome,bulletin:renderBulletin,personnel:renderPersonnel,emis:renderEmis,tableau:renderDashboard,entreprise:renderEntreprise,comptes:renderComptes,journal:renderJournal,apercu:renderApercu})[S.view](); }
function onData(){
  if(S.view==='home') renderHome();
  else if(S.view==='personnel'){ if(S.pRoute.mode==='list') renderPList(); else if(S.pRoute.mode==='detail') renderPDetail(); }
  else if(S.view==='emis') renderEmisList();
  else if(S.view==='bulletin') renderBulletinHeader();
  else if(S.view==='entreprise'&&!S.coDirty) renderEntreprise();
}


// ---------- ACCUEIL ----------
const IC={
  bulletin:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></svg>',
  personnel:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20a6.5 6.5 0 0 0-4-6"/></svg>',
  emis:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16v16H4z"/><path d="M8 12l3 3 5-6"/></svg>',
  tableau:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  entreprise:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18M5 21V7l7-4 7 4v14"/><path d="M9 21v-5h6v5M9 10h.01M15 10h.01M12 10h.01"/></svg>'
};
function renderHome(){
  const nS=S.persons.filter(p=>p.type!=='stagiaire').length, nT=S.persons.filter(p=>p.type==='stagiaire').length;
  const cur=ym(today), thisMonth=S.bulletins.filter(b=>b.periode===cur), net=thisMonth.reduce((s,b)=>s+(+b.net||0),0);
  const miss=['emp_rccm','emp_ncc','emp_cnps','emp_tel'].filter(k=>!S.company.fields[k]).length;
  const tile=(v,c,title,desc,kpi,cta)=>`<a class="tile" href="#/${v}" style="--c:${c}"><span class="ic">${IC[v]}</span><h2>${title}</h2><p>${desc}</p><div class="kpi">${kpi}</div><span class="go">${cta} →</span></a>`;
  const dr=[...S.drafts].sort((a,b)=>(b.majLe||'').localeCompare(a.majLe||'')).slice(0,5);
  const last=S.bulletins.slice(0,5);
  $('v-home').innerHTML=`
    <div class="hero">
      <div class="lg"><img class="logoImg" alt="Logo GENIUS GROUPS"></div>
      <div class="tx"><div class="kick">${esc(S.company.fields.emp_nom||'GENIUS GROUPS')} · Gestion de la paie</div>
        <h1>GENIUS GROUPS</h1><span class="slogan">SKILLS FACTORY</span>
        <p>Bonjour ${esc((S.me&&S.me.name||'').split(' ')[0])} — prépare, numérote et archive les bulletins de paie des salariés et les bulletins d'indemnité des stagiaires.</p></div>
    </div>
    <div class="tiles">
      ${tile('bulletin','var(--blue)','Bulletin','Prépare et émets un bulletin à partir d\'une fiche.',`<b>${S.drafts.length}</b> en cours`,'Préparer')}
      ${tile('personnel','var(--violet)','Personnel','Fiches, coordonnées et rémunérations de base.',`<b>${nS}</b> salarié${nS>1?'s':''} · <b>${nT}</b> stagiaire${nT>1?'s':''}`,'Gérer')}
      ${tile('emis','var(--accent)','Émis',`Historique numéroté des bulletins.`,`<b>${thisMonth.length}</b> en ${esc(moisLib(cur).toLowerCase())} · ${fmt(net)} FCFA`,'Consulter')}
      ${can('dashboard')?tile('tableau','#2E9E6B','Tableau de bord','Totaux bruts, nets, CNPS et impôts ; évolution des salaires.',`<b>${fmt(net)}</b> net ce mois`,'Analyser'):''}
      ${tile('entreprise','var(--orange)','Entreprise','Coordonnées et paramètres communs à tous les bulletins.',miss?`<b>${miss}</b> info${miss>1?'s':''} à compléter`:'<b>✓</b> Complète','Configurer')}
    </div>
    <div class="home-lists">
      <div class="card"><h3>Bulletins en cours</h3>
        <div class="rowlist">${dr.length?dr.map(d=>{ const p=S.persons.find(x=>x.id===d.id); return `<div class="r"><div class="t"><b>${esc(p?p.nom:(d.nom||'—'))}</b><span>${esc(moisLib(d.periode))} · brouillon</span></div><button type="button" class="small" data-open-draft="${esc(d.id)}">Reprendre</button></div>`; }).join(''):'<div class="empty">Aucun bulletin en cours.</div>'}</div></div>
      <div class="card"><h3>Derniers bulletins émis</h3>
        <div class="rowlist">${last.length?last.map(b=>`<div class="r"><div class="t"><b class="mono">${esc(b.id)}</b><span>${esc(b.nom)} · ${esc(moisLib(b.periode))} · ${fmt(b.net)} FCFA</span></div><button type="button" class="small" data-open-b="${esc(b.id)}">Ouvrir</button></div>`).join(''):'<div class="empty">Aucun bulletin émis pour l\'instant.</div>'}</div></div>
    </div>`;
  paintLogos();
}
document.addEventListener('click',e=>{
  const od=e.target.closest('[data-open-draft]'); if(od){ preparePerson(od.dataset.openDraft); return; }
  const ob=e.target.closest('[data-open-b]'); if(ob){ openIssued(ob.dataset.openB); return; }
});


// ---------- champs génériques ----------
function input(scope,key,label,type,full,value){
  const cls='f'+(full?' full':'');
  if(type==='statut') return `<div class="${cls}"><span>${label}</span><div class="stseg" role="radiogroup" aria-label="${label}">${STATUTS.map(o=>`<button type="button" role="radio" class="${stCls(o)}" aria-checked="${o===(value||'Actif')}" data-setv-s="${scope}" data-k="${key}" data-v="${esc(o)}"><i></i>${esc(o)}</button>`).join('')}</div></div>`;
  if(type==='select') return `<label class="${cls}">${label}<select data-s="${scope}" data-k="${key}">${OPT[key].map(o=>`<option${o===value?' selected':''}>${esc(o)}</option>`).join('')}</select></label>`;
  const attrs=type==='number'?' step="any"':'';
  return `<label class="${cls}">${label}<input type="${type}"${attrs} data-s="${scope}" data-k="${key}" value="${esc(value==null?'':value)}"></label>`;
}
function listEd(scope,key,arr,ph,valKey,addLbl){
  valKey=valKey||'m';
  return `<div class="list">${arr.map((it,i)=>`<div class="li">
      <input aria-label="Libellé" data-s="${scope}" data-l="${key}" data-i="${i}" data-f="l" value="${esc(it.l)}" placeholder="${esc(ph)}">
      <input aria-label="${valKey==='m'?'Montant':'Valeur'}" ${valKey==='m'?'type="number" min="0"':''} data-s="${scope}" data-l="${key}" data-i="${i}" data-f="${valKey}" value="${esc(it[valKey]==null?'':it[valKey])}">
      <button class="del" type="button" aria-label="Retirer ${esc(it.l||'cette ligne')}" data-del-s="${scope}" data-l="${key}" data-i="${i}">×</button></div>`).join('')}</div>
    <button class="add" type="button" data-add-s="${scope}" data-l="${key}">+ ${addLbl||'Ajouter une ligne'}</button>`;
}
function scopeTarget(s){ return {b:S.B&&S.B.m, bp:S.B&&S.B.p, bl:S.B&&S.B.lists, pe:S.PE&&S.PE.fields, pel:S.PE&&S.PE.lists, co:S.coDraft&&S.coDraft.fields, cop:S.coDraft&&S.coDraft.params, cox:S.coDraft&&{x:S.coDraft.extras}}[s]; }
document.addEventListener('input',e=>{
  const t=e.target, s=t.dataset.s; if(!s) return;
  const tgt=scopeTarget(s); if(!tgt) return;
  if(t.dataset.l!=null){ const arr=tgt[t.dataset.l]; const it=arr&&arr[+t.dataset.i]; if(!it) return; it[t.dataset.f]=t.dataset.f==='m'?(parseFloat(t.value)||0):t.value; if(t.tagName==='SELECT'){ changed(s); return; } }
  else tgt[t.dataset.k]= (s==='cop') ? (parseFloat(t.value)||0) : t.value;
  if(s==='b'&&t.dataset.k==='per_mois'&&t.value){
    const mn=minMonth(S.B);
    if(mn&&t.value<mn){ t.value=mn; tgt.per_mois=mn; toast(minMonthMsg(S.B)); }
    if(tgt.per_paiement&&tgt.per_paiement.slice(0,7)!==tgt.per_mois){ tgt.per_paiement=lastDayOf(tgt.per_mois); const pd=document.querySelector('[data-s="b"][data-k="per_paiement"]'); if(pd) pd.value=tgt.per_paiement; }
  }
  changed(s);
});
document.addEventListener('change',e=>{ const t=e.target; if(t.tagName==='SELECT'&&t.dataset.s&&t.dataset.k){ const tgt=scopeTarget(t.dataset.s); if(tgt){ tgt[t.dataset.k]=t.value; changed(t.dataset.s); if(t.dataset.s==='pe'&&t.dataset.k==='sal_contrat') renderPEdit(); } } });
document.addEventListener('click',e=>{
  const sv=e.target.closest('[data-setv-s]');
  if(sv){ const tgt=scopeTarget(sv.dataset.setvS); if(!tgt) return; tgt[sv.dataset.k]=sv.dataset.v;
    sv.parentNode.querySelectorAll('button').forEach(b=>b.setAttribute('aria-checked',String(b===sv))); changed(sv.dataset.setvS); return; }
  const a=e.target.closest('[data-add-s]'), d=e.target.closest('[data-del-s]');
  const btn=a||d; if(!btn) return;
  const s=btn.dataset.addS||btn.dataset.delS, tgt=scopeTarget(s); if(!tgt) return;
  const arr=tgt[btn.dataset.l]||(tgt[btn.dataset.l]=[]);
  if(a) arr.push(s==='cox'?{l:'',v:''}:(btn.dataset.l==='imp'?{l:'',m:0,part:'sal'}:{l:'',m:0})); else arr.splice(+btn.dataset.i,1);
  changed(s,true);
  if(a){ const ins=document.querySelectorAll(`[data-s="${s}"][data-l="${btn.dataset.l}"][data-f="l"]`); if(ins.length) ins[ins.length-1].focus(); }
});
function changed(scope,structural){
  if(scope[0]==='b'){ bulletinChanged(structural); }
  else if(scope==='pe'||scope==='pel'){ if(structural) renderPEdit(); }
  else { S.coDirty=true; const dm=$('coDirty'); if(dm) dm.hidden=false; if(structural) renderEntreprise(true); }
}

function impEd(arr){
  return `<div class="list">${arr.map((it,i)=>`<div class="li li3">
      <input aria-label="Libellé de l'impôt" data-s="bl" data-l="imp" data-i="${i}" data-f="l" value="${esc(it.l)}" placeholder="ex. Contribution nationale">
      <input aria-label="Montant" type="number" min="0" data-s="bl" data-l="imp" data-i="${i}" data-f="m" value="${esc(it.m==null?'':it.m)}">
      <select aria-label="Part" data-s="bl" data-l="imp" data-i="${i}" data-f="part"><option value="sal"${it.part!=='pat'?' selected':''}>Salariale</option><option value="pat"${it.part==='pat'?' selected':''}>Patronale</option></select>
      <button class="del" type="button" aria-label="Retirer ${esc(it.l||'cet impôt')}" data-del-s="bl" data-l="imp" data-i="${i}">×</button></div>`).join('')}</div>
    <button class="add" type="button" data-add-s="bl" data-l="imp">+ Ajouter un impôt</button>`;
}


// ---------- BULLETIN ----------
function minMonth(B){ if(!B||!B.p) return ''; const d=B.type==='stagiaire'?B.p.stg_debut:B.p.sal_embauche; return d?d.slice(0,7):''; }
function minMonthMsg(B){ return B.type==='stagiaire'?'Le mois de paie ne peut pas précéder le début du stage ('+dFr(B.p.stg_debut)+').':"Le mois de paie ne peut pas précéder la date d'embauche ("+dFr(B.p.sal_embauche)+').'; }
function freshBulletin(p){
  let per=ym(today); const mn=minMonth({type:p.type,p:p.fields}); if(mn&&per<mn) per=mn;
  return {personId:p.id, type:p.type, p:clone(p.fields), lists:Object.assign(personLists(p),{imp:[]}),
    m:{per_mois:per, per_paiement:lastDayOf(per), per_mode:p.fields.per_mode||OPT.per_mode[0], per_banque:p.fields.per_banque||'', its:'0', avance:'0', acompte:'0', autre_lib:'Autre retenue', autre_mt:'0', jours:'30', heures:'173.33', cg_ant:p.fields.cg_ant||'0', cg_pris:'0'},
    issued:null, co:null};
}
async function preparePerson(id){
  const p=S.persons.find(x=>x.id===id); if(!p){ toast('Fiche introuvable.'); return; }
  const st=statutOf(p);
  if(st!=='Actif'&&!(S.B&&S.B.personId===id)){ const ok=await ask('Statut : '+st,`${p.fields.sal_nom||'Cette personne'} est en statut « ${st} ». Préparer un bulletin quand même ?`,'Préparer'); if(!ok) return; }
  const d=S.drafts.find(x=>x.id===id);
  if(d&&d.data){ S.B=Object.assign(freshBulletin(p),clone(d.data),{personId:id,type:p.type,p:Object.assign(clone(p.fields),{base:(d.data.p&&d.data.p.base!=null)?d.data.p.base:p.fields.base}),issued:null,co:null}); toast('Bulletin en cours repris ('+moisLib(S.B.m.per_mois)+').'); }
  else S.B=freshBulletin(p);
  lsSet('gg-cur',{personId:id});
  go('bulletin'); if(S.view==='bulletin') renderBulletin();
}
function convertSnapshot(b){
  const s=b.snapshot||{};
  return {personId:b.personId||null,type:s.type||b.type,p:s.p||{},lists:s.lists||{},m:s.m||{},co:normCompany(s.co),regle:s.regle||null};
}
function openIssued(id){ go('apercu/'+encodeURIComponent(id)); }
async function renderApercu(){
  const id=S.apId, tools=$('apTools');
  $('apStage').appendChild($('stage'));
  let b=S.snaps[id];
  if(!b){ S.V=null; $('stage').style.visibility='hidden';
    tools.innerHTML=`<button type="button" class="ghost small" id="apBack">← Retour</button><span class="muted">Chargement du bulletin…</span>`; $('apBack').onclick=apBack;
    try{ const r=await api('GET','/bulletins/'+encodeURIComponent(id)); b=S.snaps[id]=r.bulletin; }
    catch(e){ tools.innerHTML=`<button type="button" class="ghost small" id="apBack">← Retour</button><span class="muted">${esc(e.message)}</span>`; $('apBack').onclick=apBack; return; }
    if(S.view!=='apercu'||S.apId!==id) return; }
  $('stage').style.visibility='';
  S.V=Object.assign(convertSnapshot(b),{issued:{id:b.id,emisLe:b.emisLe}});
  const st=b.type==='stagiaire';
  tools.innerHTML=`
    <button type="button" class="ghost small" id="apBack">← Retour</button>
    <div class="ap-t"><b class="mono">${esc(b.id)}</b><span>${esc(b.nom)} · ${st?'Stagiaire':'Salarié'} · ${esc(moisLib(b.periode))} · net ${fmt(b.net)} FCFA · émis le ${new Date(b.emisLe).toLocaleDateString('fr-FR')}${b.emisPar?' par '+esc(b.emisPar):''}</span></div>
    <span class="ro"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>Lecture seule</span>
    <button type="button" class="primary" id="apPrint">Imprimer / PDF</button>`;
  $('apBack').onclick=apBack; $('apPrint').onclick=()=>window.print();
  renderSheet(S.V); fit();
}
function apBack(){ if(history.length>1) history.back(); else go('emis'); }
let draftT, lastDraftJson='';
function bulletinChanged(structural){
  const B=S.B; if(!B) return;
  if(structural) renderBulletinForm();
  renderSheet(B);
  if(B.personId){ clearTimeout(draftT); draftT=setTimeout(saveCurrentDraft,1500); }
}
async function saveCurrentDraft(){
  const B=S.B; if(!B||B.issued||!B.personId) return;
  const data={lists:B.lists,m:B.m,p:{base:B.p.base}};
  const json=JSON.stringify(data); if(json===lastDraftJson) return; lastDraftJson=json;
  try{ await api('PUT','/drafts/'+encodeURIComponent(B.personId),{data});
    const i=S.drafts.findIndex(x=>x.id===B.personId), d={id:B.personId,personId:B.personId,periode:B.m.per_mois,data:clone(data),majLe:new Date().toISOString(),updatedBy:S.me.name};
    if(i>=0) S.drafts[i]=d; else S.drafts.push(d); }catch(e){ lastDraftJson=''; storeError(e); }
}
function renderBulletin(){
  $('bStageSlot').appendChild($('stage')); $('stage').style.visibility='';
  if(!S.B){ const cur=lsGet('gg-cur',null);
    if(cur&&cur.personId&&S.persons.find(x=>x.id===cur.personId)){ const p=S.persons.find(x=>x.id===cur.personId); const d=S.drafts.find(x=>x.id===p.id); S.B=freshBulletin(p); if(d&&d.data) Object.assign(S.B,clone(d.data),{p:Object.assign(clone(p.fields),{base:(d.data.p&&d.data.p.base!=null)?d.data.p.base:p.fields.base})}); }
  }
  renderBulletinForm(); renderSheet(S.B); fit();
}
function personOptions(sel){
  const P=[...S.persons].sort((a,b)=>(a.fields.sal_nom||'').localeCompare(b.fields.sal_nom||'','fr'));
  const g=t=>P.filter(p=>p.type===t).map(p=>{ const st=statutOf(p); return `<option value="${esc(p.id)}"${p.id===sel?' selected':''}>${esc(p.fields.sal_nom||'Sans nom')} — ${esc(p.fields.sal_matricule||'')}${st!=='Actif'?' ('+esc(st)+')':''}</option>`; }).join('');
  return `<option value="">— Choisir une personne —</option><optgroup label="Salariés">${g('salarie')}</optgroup><optgroup label="Stagiaires">${g('stagiaire')}</optgroup>`;
}
function renderBulletinHeader(){
  const B=S.B, box=$('bHead'); if(!box) return;
  const sel=$('personSel'); if(sel&&document.activeElement!==sel) sel.innerHTML=personOptions(B&&B.personId);
  if(!B){ box.innerHTML=''; return; }
  const st=B.type==='stagiaire';
  const nE=S.bulletins.filter(b=>b.personId&&b.personId===B.personId).length;
  box.innerHTML=`
    <div class="who"><div class="av ${st?'stg':''}">${esc(initials(B.p.sal_nom))}</div>
      <div class="t"><b>${esc(B.p.sal_nom||'—')}</b><span>${st?'Stagiaire':'Salarié'} · ${esc(B.p.sal_matricule||'')} · ${nE} bulletin${nE>1?'s':''} émis</span><div style="margin-top:3px">${stPill(B.p.statut||'Actif')}</div></div>
      ${B.personId?`<button type="button" class="small ghost" id="btnSeeFiche">Fiche</button>`:''}</div>
    <div class="state"><span>Brouillon (non émis) · enregistré automatiquement</span><b></b></div>
    <div class="actions">
      <button class="primary" type="button" id="btnIssue">Émettre et imprimer</button>
      ${B.personId?'<button type="button" class="ghost" id="btnDiscard">Repartir de la fiche</button>':''}
    </div>
    <p class="hint warn" id="fitWarn" hidden>Trop de lignes pour une seule page : regroupe certains compléments ou indemnités.</p>`;
  const sf=$('btnSeeFiche'); if(sf) sf.onclick=()=>go('personnel/'+encodeURIComponent(B.personId));
  $('btnIssue').onclick=issueCurrent;
  const dc=$('btnDiscard'); if(dc) dc.onclick=async()=>{ const ok=await ask('Repartir de la fiche','Le bulletin en cours sera remplacé par les montants de la fiche.','Repartir'); if(!ok) return;
    const p=S.persons.find(x=>x.id===B.personId); if(!p) return; try{ await api('DELETE','/drafts/'+encodeURIComponent(p.id)); S.drafts=S.drafts.filter(x=>x.id!==p.id); }catch(e){} lastDraftJson=''; S.B=freshBulletin(p); renderBulletin(); };
}
function renderBulletinForm(){
  const B=S.B, ed=$('bEditor');
  const top=`<h2 style="font-family:'DM Serif Display',Georgia,serif;font-weight:400;font-size:24px;margin:0 0 10px">Bulletin</h2>
    <label class="f">Personne<select id="personSel">${personOptions(B&&B.personId)}</select></label>
    <div id="bHead"></div>`;
  if(!B){
    ed.innerHTML=top+`<div class="empty" style="margin-top:14px">${S.persons.length?'Choisis une personne pour préparer son bulletin.':'Aucune fiche enregistrée. Commence par ajouter ton personnel.'}<div style="margin-top:10px"><button type="button" class="primary small" id="goPers">Aller au personnel</button></div></div>`;
    $('personSel').onchange=e=>{ if(e.target.value) preparePerson(e.target.value); };
    $('goPers').onclick=()=>go('personnel'); return;
  }
  const st=B.type==='stagiaire', m=B.m;
  ed.innerHTML=top+`
    <details open><summary>Période</summary><div class="grid">
      <label class="f">Mois de paie<input type="month" data-s="b" data-k="per_mois" value="${esc(m.per_mois)}"${minMonth(B)?` min="${esc(minMonth(B))}"`:''}></label>
      <label class="f">Date de paiement<input type="date" data-s="b" data-k="per_paiement" value="${esc(m.per_paiement)}"></label>
      ${input('b','per_mode','Mode de paiement','select',true,m.per_mode)}
      ${input('b','per_banque','Banque / compte','text',true,m.per_banque)}</div></details>
    ${st?`<details open><summary>Indemnités du mois (FCFA)</summary>${listEd('bl','stg',B.lists.stg||[],'ex. Indemnité de stage')}
      <p class="hint">Pré-remplies depuis la fiche ; les changements ici ne concernent que ce bulletin.</p></details>`
    :`<details open><summary>Rémunération du mois (FCFA)</summary>
      <div class="grid"><label class="f full">Salaire de base<input type="number" min="0" data-s="bp" data-k="base" value="${esc(B.p.base||0)}"></label></div>
      <p class="sub">Compléments imposables</p>${listEd('bl','comp',B.lists.comp||[],'ex. Prime de rendement')}
      <p class="sub">Indemnités</p>${listEd('bl','ind',B.lists.ind||[],'ex. Indemnité de transport')}
      <p class="hint">Pré-remplie depuis la fiche ; les changements ici ne concernent que ce bulletin.</p></details>
      <details open><summary>Impôts sur salaire</summary><div class="grid">
        <label class="f full">Montant ITS retenu (FCFA)<input type="number" min="0" data-s="b" data-k="its" value="${esc(m.its)}"></label></div>
        <p class="hint warn" id="itsHint">Saisis l'ITS calculé pour ce salarié.</p>
        <p class="sub">Autres impôts (facultatif)</p>${impEd(B.lists.imp||(B.lists.imp=[]))}
        <p class="hint">Chaque impôt ajouté est retenu au salarié (part salariale) ou payé par l'entreprise (part patronale).</p></details>`}
    <details open><summary>${st?'Présence et retenues du mois':'Temps de travail, retenues et congés'}</summary><div class="grid">
      <label class="f">Avance<input type="number" min="0" data-s="b" data-k="avance" value="${esc(m.avance)}"></label>
      <label class="f">Acompte<input type="number" min="0" data-s="b" data-k="acompte" value="${esc(m.acompte)}"></label>
      <label class="f full">Autre retenue (libellé)<input data-s="b" data-k="autre_lib" value="${esc(m.autre_lib)}"></label>
      <label class="f full">Autre retenue (montant)<input type="number" min="0" data-s="b" data-k="autre_mt" value="${esc(m.autre_mt)}"></label>
      <label class="f">${st?'Heures de présence':'Heures travaillées'}<input type="number" min="0" step="0.01" data-s="b" data-k="heures" value="${esc(m.heures==null?'':m.heures)}"></label>
      ${st?'':`<label class="f">Jours travaillés<input type="number" min="0" data-s="b" data-k="jours" value="${esc(m.jours)}"></label>
      <label class="f">Congés pris (j)<input type="number" min="0" step="0.5" data-s="b" data-k="cg_pris" value="${esc(m.cg_pris)}"></label>
      <label class="f full">Solde de congés antérieur (j)<input type="number" step="0.1" data-s="b" data-k="cg_ant" value="${esc(m.cg_ant)}"></label>`}</div>
      ${st?'':'<p class="hint">À l\'émission, le nouveau solde de congés est reporté sur la fiche.</p>'}</details>`;
  $('personSel').onchange=e=>{ if(e.target.value) preparePerson(e.target.value); };
  renderBulletinHeader();
}

async function issueCurrent(){
  const B=S.B; if(!B) return;
  if(!B.personId){ toast('Ce bulletin n\'est lié à aucune fiche.'); return; }
  if(!B.m.per_mois){ toast('Choisis le mois de paie.'); return; }
  const mn=minMonth(B); if(mn&&B.m.per_mois<mn){ toast(minMonthMsg(B)); return; }
  if(B.type!=='stagiaire'&&!(+B.m.its)){ const ok=await ask('ITS à zéro','Aucun ITS n\'est saisi pour ce salarié. Émettre quand même ?','Émettre'); if(!ok) return; }
  const per=B.m.per_mois;
  const already=S.bulletins.find(b=>b.periode===per&&b.personId===B.personId);
  if(already){ const ok=await ask('Bulletin déjà émis',`${already.nom} a déjà le bulletin ${already.id} pour ${moisLib(per)}. Émettre un nouveau bulletin avec un autre numéro ?`,'Émettre un nouveau'); if(!ok) return; }
  const btn=$('btnIssue'); btn.disabled=true; btn.textContent='Émission…';
  try{
    clearTimeout(draftT);
    const r=await api('POST','/bulletins',{personId:B.personId,data:{lists:clone(B.lists),m:clone(B.m),p:{base:B.p.base}}});
    const b=r.bulletin; lastDraftJson='';
    S.snaps[b.id]=b; const meta=Object.assign({},b); delete meta.snapshot; S.bulletins.unshift(meta);
    S.drafts=S.drafts.filter(x=>x.id!==B.personId);
    S.B=null; lsSet('gg-cur',null); refresh(true);
    toast('Bulletin '+b.id+' émis.');
    go('apercu/'+encodeURIComponent(b.id));
    setTimeout(()=>window.print(),450);
  }catch(e){ storeError(e); const b2=$('btnIssue'); if(b2){ b2.disabled=false; b2.textContent='Émettre et imprimer'; } }
}


// ---------- rendu de la feuille ----------
let calc={};
function renderSheet(B){
  const co=(B&&B.issued&&B.co)?B.co:S.company, F=co.fields;
  const pv=k=>(B&&B.p&&B.p[k])||'', mv=k=>(B&&B.m&&B.m[k])||'';
  const stg=!!(B&&B.type==='stagiaire');
  const r=PaieCalc.compute({type:stg?'stagiaire':'salarie',p:(B&&B.p)||{},lists:(B&&B.lists)||{},m:(B&&B.m)||{},co,regle:B&&B.issued?B.regle:null});
  const P=r.params, pn=k=>+P[k]||0;
  document.querySelectorAll('#sheet [data-o]').forEach(n=>n.innerHTML=dash(F[n.dataset.o]));
  $('o_contact').textContent=[F.emp_tel,F.emp_mail].filter(Boolean).join('  |  ');
  $('o_ids').textContent=[F.emp_rccm&&'RCCM '+F.emp_rccm,F.emp_ncc&&'NCC '+F.emp_ncc,F.emp_cnps&&'CNPS '+F.emp_cnps].filter(Boolean).join('  |  ');
  const kv=pairs=>pairs.map(([a,b])=>`<dt>${a}</dt><dd>${b}</dd>`).join('');
  $('o_emp').innerHTML=kv([['Raison sociale',dash(F.emp_nom)],['Adresse',dash(F.emp_adresse)],['N° employeur CNPS',dash(F.emp_cnps)],['N° contribuable',dash(F.emp_ncc)],['RCCM',dash(F.emp_rccm)],...(co.extras||[]).filter(x=>x.l||x.v).map(x=>[esc(x.l),dash(x.v)])]);
  const pm=mv('per_mois'); let perTxt='—', perEnd=new Date();
  if(pm){ const [y,m]=pm.split('-').map(Number), last=new Date(y,m,0); perEnd=last; perTxt='Du 01/'+String(m).padStart(2,'0')+'/'+y+' au '+last.toLocaleDateString('fr-FR'); }
  $('o_periode').textContent=moisLib(pm);
  $('o_paymeta').innerHTML=esc(perTxt)+'<br>Payé le '+dFr(mv('per_paiement'))+(mv('per_mode')?' par '+esc(mv('per_mode').toLowerCase()):'')+(mv('per_banque')?' ('+esc(mv('per_banque'))+')':'');
  $('o_title').textContent=stg?'Indemnité de stage':'Bulletin de paie';
  $('o_tag').textContent=stg?'Stagiaire':'';
  $('o_who').textContent=stg?'Stagiaire':'Salarié';
  $('o_signwho').textContent=stg?'Le stagiaire':'Le salarié';
  const issued=B&&B.issued, di=$('o_docid');
  if(issued){ di.textContent='N° '+issued.id; di.className='docid'; } else { di.textContent="N° attribué à l'émission"; di.className='docid draft'; }
  $('wm').hidden=!!issued;

  const R=[];
  const sec=t=>R.push(`<tr class="section"><td colspan="5">${t}</td><td class="col-pat" colspan="2"></td></tr>`);
  const row=(lib,b,tx,g,rt,tp,p,cls)=>R.push(`<tr><td>${lib}</td><td class="num">${b!=null?fmt(b):''}</td><td class="num">${tx||''}</td><td class="num gain">${g?fmt(g):''}</td><td class="num ${cls||'ret'}">${typeof rt==='string'?rt:(rt?fmt(rt):'')}</td><td class="num pat col-pat">${tp||''}</td><td class="num pat col-pat">${p?fmt(p):''}</td></tr>`);
  const sub=(lib,g)=>R.push(`<tr class="subtotal"><td>${lib}</td><td></td><td></td><td class="num gain">${fmt(g)}</td><td></td><td class="col-pat"></td><td class="col-pat"></td></tr>`);
  const retenues=()=>{ if(r.divers){ sec('Autres retenues'); if(r.avance) row('Avance',null,'',0,r.avance); if(r.acompte) row('Acompte',null,'',0,r.acompte); if(r.autre) row(esc(r.autreLib),null,'',0,r.autre); } };
  const contact=[pv('sal_adresse'),pv('sal_tel')].filter(Boolean).join(' / ');
  const hFmt=h=>(Math.round(h*100)/100).toLocaleString('fr-FR');
  if(!stg){
    let ans=0; const emb=pv('sal_embauche');
    if(emb){ const e=new Date(emb+'T00:00:00'); ans=perEnd.getFullYear()-e.getFullYear(); if(perEnd.getMonth()<e.getMonth()||(perEnd.getMonth()===e.getMonth()&&perEnd.getDate()<e.getDate())) ans--; ans=Math.max(0,ans); }
    const enf=Math.max(0,Math.floor(+pv('sal_enfants')||0));
    $('o_person').innerHTML=kv([['Nom et prénoms',dash(pv('sal_nom'))],['Matricule / N° CNPS',dash(pv('sal_matricule'))+' / '+dash(pv('sal_cnps'))],['Emploi / catégorie',dash(pv('sal_poste'))+' / '+dash(pv('sal_categorie'))],['Département',dash(pv('sal_dept'))],['Adresse / téléphone',dash(contact)],['Embauche / ancienneté',dFr(emb)+' / '+ans+' an'+(ans>1?'s':'')],['Contrat / situation',esc(pv('sal_contrat')||'—')+(FIXED(pv('sal_contrat'))&&pv('sal_fin_contrat')?' au '+dFr(pv('sal_fin_contrat')):'')+' / '+esc(pv('sal_situation')||'—')+', '+enf+' enfant'+(enf>1?'s':'')]]);
    sec('Rémunération'); row('Salaire de base',null,'',r.base); r.comps.forEach(x=>row(esc(x.l||'Complément'),null,'',x.m)); sub('Salaire brut imposable',r.bi);
    r.inds.forEach(x=>row(esc(x.l||'Indemnité'),null,'',x.m)); sub('Salaire brut total',r.bt);
    sec('Cotisations sociales CNPS et CMU');
    row('Retraite générale',r.baseRet,pct(pn('p_ret_s')),0,r.retS,pct(pn('p_ret_p')),r.retP);
    row('Prestations familiales',r.basePF,'',0,0,pct(pn('p_pf')),r.pf);
    row('Assurance maternité',r.basePF,'',0,0,pct(pn('p_mat')),r.mat);
    row('Accident du travail',r.baseAT,'',0,0,pct(pn('p_at')),r.at);
    row(`Couverture maladie universelle (${r.pers} pers.)`,null,fmt(pn('p_cmu_s'))+'/p',0,r.cmuS,fmt(pn('p_cmu_p'))+'/p',r.cmuP);
    sec('Impôts sur salaire'); row('Impôt sur les traitements et salaires (ITS)',r.bi,'',0,r.its);
    r.impsSal.forEach(x=>row(esc(x.l||'Autre impôt'),r.bi,'',0,x.m));
    r.impsPat.forEach(x=>row(esc(x.l||'Autre impôt')+' (part patronale)',r.bi,'',0,0,'',x.m));
    retenues();
    R.push(`<tr class="total"><td>Totaux</td><td></td><td></td><td class="num gain">${fmt(r.bt)}</td><td class="num ret">${fmt(r.totRet)}</td><td class="col-pat"></td><td class="num pat col-pat">${fmt(r.totPat)}</td></tr>`);
    $('o_recap').innerHTML=kv([['Brut imposable',`<span class="num">${fmt(r.bi)}</span>`],['Total retenues',`<span class="num">${fmt(r.totRet)}</span>`],['Charges patronales',`<span class="num">${fmt(r.totPat)}</span>`],['Coût employeur',`<span class="num">${fmt(r.coutEmployeur)}</span>`]]);
    $('o_box2t').textContent='Congés (jours)';
    $('o_box2').innerHTML=kv([['Solde antérieur',r.cgAnt.toLocaleString('fr-FR')],['Acquis ce mois','2,2'],['Pris ce mois',r.cgPris.toLocaleString('fr-FR')],['Nouveau solde',r.cgSolde.toLocaleString('fr-FR')]]);
    $('o_wide').innerHTML=`<div class="sum-row"><span>Jours / heures travaillés</span><strong class="num">${fmt(r.jours)} j / ${hFmt(r.heures)} h</strong></div>`;
    $('o_legal').textContent="Bulletin établi conformément au Code du travail ivoirien (loi n° 2015-532 du 20 juillet 2015) et aux textes CNPS et fiscaux en vigueur. Conservez ce bulletin sans limitation de durée.";
  } else {
    const deb=pv('stg_debut'), fin=pv('stg_fin'); let duree='—';
    if(deb&&fin){ const a=new Date(deb+'T00:00:00'), b=new Date(fin+'T00:00:00'); const mths=(b.getFullYear()-a.getFullYear())*12+(b.getMonth()-a.getMonth())+(b.getDate()>=a.getDate()-1?1:0); duree=mths>0?mths+' mois':'—'; }
    $('o_person').innerHTML=kv([['Nom et prénoms',dash(pv('sal_nom'))],['Matricule / N° CNPS',dash(pv('sal_matricule'))+' / '+dash(pv('sal_cnps'))],['Poste / département',dash(pv('sal_poste'))+' / '+dash(pv('sal_dept'))],['Adresse / téléphone',dash(contact)],['Type de stage',dash(pv('stg_type'))],['Période de stage',dFr(deb)+' au '+dFr(fin)],['Établissement',dash(pv('stg_ecole'))]]);
    sec('Indemnités de stage'); if(!r.stg.length) row('Indemnité de stage',null,'',0); r.stg.forEach(x=>row(esc(x.l||'Indemnité'),null,'',x.m)); sub('Total des indemnités',r.tot);
    sec('Cotisations et impôt'); row('Cotisations salariales CNPS et ITS',null,'',0,'Exonéré','',0,'note'); row('Accident du travail / maladie professionnelle',r.baseAT,'',0,0,pct(pn('p_at')),r.at);
    retenues();
    R.push(`<tr class="total"><td>Totaux</td><td></td><td></td><td class="num gain">${fmt(r.tot)}</td><td class="num ret">${fmt(r.totRet)}</td><td class="col-pat"></td><td class="num pat col-pat">${fmt(r.totPat)}</td></tr>`);
    $('o_recap').innerHTML=kv([['Total indemnités',`<span class="num">${fmt(r.tot)}</span>`],['Total retenues',`<span class="num">${fmt(r.totRet)}</span>`],['Part patronale CNPS',`<span class="num">${fmt(r.totPat)}</span>`],['Coût employeur',`<span class="num">${fmt(r.coutEmployeur)}</span>`]]);
    $('o_box2t').textContent='Stage'; $('o_box2').innerHTML=kv([['Début',dFr(deb)],['Fin',dFr(fin)],['Durée',duree]]);
    $('o_wide').innerHTML=`<div class="sum-row"><span>Heures de présence du mois</span><strong class="num">${hFmt(r.heures)} h</strong></div>`;
    $('o_legal').textContent="Indemnité de stage non constitutive de salaire, exonérée d'ITS et de cotisations salariales. Stagiaire déclaré à la CNPS par l'employeur au titre de l'assurance accident du travail et maladie professionnelle.";
  }
  calc=r;
  $('rows').innerHTML=R.join('');
  $('o_net').textContent=fmt(r.net);
  $('o_words').textContent='Arrêté à la somme de '+(r.net<0?'moins ':'')+lettres(r.net)+' francs CFA.';
  $('o_edit').textContent="Date d'émission : "+(issued?new Date(issued.emisLe).toLocaleDateString('fr-FR'):'—');
  $('logoBox').innerHTML=`<img src="${esc(logoSrc())}" alt="Logo">`;
  const ih=$('itsHint'); if(ih) ih.style.display=r.its?'none':'';
  const sh=$('sheet'); sh.classList.remove('c1','c2'); const over=()=>sh.scrollHeight>sh.clientHeight+1;
  if(over()) sh.classList.add('c1'); if(over()){ sh.classList.remove('c1'); sh.classList.add('c2'); }
  const fw=$('fitWarn'); if(fw) fw.hidden=!over();
}
function fit(){ if(S.view!=='bulletin'&&S.view!=='apercu') return; const stage=$('stage'), inner=$('stageInner'), sheet=$('sheet'); const s=Math.min(1,stage.clientWidth/sheet.offsetWidth);
  inner.style.transform=`scale(${s})`; inner.style.width=sheet.offsetWidth+'px'; stage.style.height=(sheet.offsetHeight*s)+'px'; }
window.addEventListener('resize',fit);


// ---------- PERSONNEL ----------
function renderPersonnel(){
  const R=S.pRoute, list=R.mode==='list';
  $('pList').hidden=!list; $('pDetailWrap').hidden=list;
  if(list) return renderPList();
  if(R.mode==='new'){ if(!S.PE) S.PE=defaultPerson('salarie'); return renderPEdit(); }
  const p=S.persons.find(x=>x.id===R.id);
  if(!p){ $('pDetail').innerHTML=`<button type="button" class="small ghost" id="pNfBack">← Personnel</button><div class="empty" style="margin-top:12px">Fiche introuvable.</div>`; $('pNfBack').onclick=()=>go('personnel'); return; }
  if(R.mode==='edit'){ if(!S.PE||S.PE.id!==p.id){ const d=defaultPerson(p.type); S.PE={id:p.id,type:p.type,fields:Object.assign(d.fields,clone(p.fields)),lists:Object.assign(d.lists,personLists(p))}; } return renderPEdit(); }
  renderPDetail();
}
$('qP').oninput=renderPList; $('stP').onchange=e=>{ S.stP=e.target.value; renderPList(); };
$('segP').onclick=e=>{ const b=e.target.closest('button'); if(!b) return; S.segP=b.dataset.v; [...$('segP').children].forEach(x=>x.setAttribute('aria-pressed',String(x===b))); renderPList(); };
$('btnAddPerson').onclick=()=>go('personnel/nouveau');
const nbE=id=>S.bulletins.filter(b=>b.personId===id).length;
function renderPList(){
  const q=$('qP').value.trim().toLowerCase();
  const all=S.persons;
  const P=[...all].sort((a,b)=>(a.fields.sal_nom||'').localeCompare(b.fields.sal_nom||'','fr')).filter(p=>(S.segP==='all'||p.type===S.segP)&&(S.stP==='all'||statutOf(p)===S.stP)&&(!q||[p.fields.sal_nom,p.fields.sal_poste,p.fields.sal_matricule,p.fields.sal_tel].join(' ').toLowerCase().includes(q)));
  const cnt=v=>all.filter(p=>statutOf(p)===v).length;
  $('sumP').innerHTML=`<span><b>${P.length}</b> personne${P.length>1?'s':''} affichée${P.length>1?'s':''}</span><span>${stPill('Actif')} <b>${cnt('Actif')}</b></span><span>${stPill('Suspendu')} <b>${cnt('Suspendu')}</b></span><span>${stPill('Départ')} <b>${cnt('Départ')}</b></span>`;
  $('listP').innerHTML=P.length?`<table class="btable ptable"><thead><tr><th>Nom</th><th>Matricule</th><th>Catégorie</th><th>Poste</th><th>Statut</th><th class="num">Émis</th><th class="num">En cours</th><th></th></tr></thead><tbody>
    ${P.map(p=>{ const st=p.type==='stagiaire', d=S.drafts.some(x=>x.id===p.id);
      return `<tr class="clickable" data-prow="${esc(p.id)}" tabindex="0" aria-label="Voir la fiche de ${esc(p.fields.sal_nom||'')}">
        <td><span class="nmcell"><span class="av ${st?'stg':''}">${esc(initials(p.fields.sal_nom))}</span><b>${esc(p.fields.sal_nom||'Sans nom')}</b></span></td>
        <td class="mono">${esc(p.fields.sal_matricule||'')}</td>
        <td><span class="badge ${st?'stg':''}">${st?'Stagiaire':'Salarié'}</span></td>
        <td>${dash(p.fields.sal_poste)}</td>
        <td>${stPill(statutOf(p))}</td>
        <td class="num">${nbE(p.id)}</td><td class="num">${d?1:0}</td>
        <td><button type="button" class="small" data-prow="${esc(p.id)}">Voir</button></td></tr>`; }).join('')}</tbody></table>`
    :`<div class="empty">${all.length?'Aucune personne pour ces filtres.':'Aucune fiche. Clique sur « Ajouter une personne ».'}</div>`;
}
$('listP').addEventListener('click',e=>{ const r=e.target.closest('[data-prow]'); if(r) go('personnel/'+encodeURIComponent(r.dataset.prow)); });
$('listP').addEventListener('keydown',e=>{ if(e.key!=='Enter'&&e.key!==' ') return; const r=e.target.closest('tr[data-prow]'); if(r&&e.target===r){ e.preventDefault(); go('personnel/'+encodeURIComponent(r.dataset.prow)); } });
function dlRows(rows){ return `<dl class="dl">${rows.map(([a,b])=>`<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>`; }
function renderPDetail(){
  const box=$('pDetail'), p=S.persons.find(x=>x.id===S.pRoute.id);
  if(!p) return renderPersonnel();
  const st=p.type==='stagiaire', F=p.fields, L=p.lists||{};
  const mine=S.bulletins.filter(b=>b.personId===p.id), draft=S.drafts.find(x=>x.id===p.id), lastB=mine[0];
  box.innerHTML=`
    <button type="button" class="small ghost" id="pBack">← Personnel</button>
    <div class="pd-head" style="margin-top:12px"><div class="av ${st?'stg':''}">${esc(initials(F.sal_nom))}</div>
      <div class="t"><h2>${esc(F.sal_nom||'Sans nom')}</h2><div class="muted">${esc(F.sal_matricule||'')} · ${esc(F.sal_poste||'—')} <span class="badge ${st?'stg':''}">${st?'Stagiaire':'Salarié'}</span> ${stPill(statutOf(p))}</div></div>
      <div class="actions" style="margin:0"><button type="button" class="primary" id="pPrep">Préparer le bulletin</button><button type="button" id="pEdit">Modifier</button>${can('persons_delete')?'<button type="button" class="ghost danger" id="pDel">Supprimer</button>':''}</div></div>
    <div class="stats">
      <div class="stat"><span>Bulletins émis</span><b>${mine.length}</b><small>${lastB?'Dernier : '+esc(moisLib(lastB.periode)):'Aucun pour l\'instant'}</small></div>
      <div class="stat"><span>En cours</span><b>${draft?1:0}</b><small>${draft?'Brouillon '+esc(moisLib(draft.periode)):'Aucun brouillon'}</small></div>
      <div class="stat"><span>${st?'Indemnités de base':'Brut imposable de base'}</span><b>${fmt(personAmount(p))}</b><small>FCFA par mois</small></div>
    </div>
    <div class="sect"><h3>Identité et coordonnées</h3>${dlRows([['Statut',stPill(statutOf(p))],['Nom et prénoms',dash(F.sal_nom)],['Matricule',dash(F.sal_matricule)],['N° CNPS',dash(F.sal_cnps)],['Adresse',dash(F.sal_adresse)],['Téléphone',dash(F.sal_tel)],['E-mail',dash(F.sal_mail)],['Mode de paiement',dash(F.per_mode)],['Banque / compte',dash(F.per_banque)]])}</div>
    <div class="sect"><h3>${st?'Stage':'Emploi'}</h3>${dlRows(st?[['Poste / service',dash(F.sal_poste)],['Département',dash(F.sal_dept)],['Type de stage',dash(F.stg_type)],['Période',dFr(F.stg_debut)+' au '+dFr(F.stg_fin)],['Établissement',dash(F.stg_ecole)],['Maître de stage',dash(F.stg_tuteur)]]
      :[['Poste / service',dash(F.sal_poste)],['Département',dash(F.sal_dept)],['Catégorie',dash(F.sal_categorie)],['Contrat',dash(F.sal_contrat)+(FIXED(F.sal_contrat)?' — fin le '+dFr(F.sal_fin_contrat):'')],["Date d'embauche",dFr(F.sal_embauche)],['Situation familiale',dash(F.sal_situation)+', '+(+F.sal_enfants||0)+' enfant(s)'],['Personnes couvertes CMU',esc(F.cmu_pers||'1')],['Solde de congés',esc(F.cg_ant||'0')+' j']])}</div>
    <div class="sect"><h3>${st?'Indemnités de base':'Rémunération de base'}</h3>${dlRows(st?(L.stg||[]).map(x=>[esc(x.l||'Indemnité'),fmt(x.m)+' FCFA'])
      :[['Salaire de base',fmt(F.base)+' FCFA'],...(L.comp||[]).map(x=>[esc(x.l||'Complément'),fmt(x.m)+' FCFA']),...(L.ind||[]).map(x=>[esc(x.l||'Indemnité'),fmt(x.m)+' FCFA'])])}</div>
    <p class="hint">Fiche créée le ${new Date(p.createdAt).toLocaleString('fr-FR')}${p.createdBy?' par '+esc(p.createdBy):''}${p.updatedAt&&p.updatedAt!==p.createdAt?` · modifiée le ${new Date(p.updatedAt).toLocaleString('fr-FR')}${p.updatedBy?' par '+esc(p.updatedBy):''}`:''}</p>
    <div class="sect"><h3>Bulletins</h3><div class="rowlist">
      ${draft?`<div class="r"><div class="t"><b>Brouillon · ${esc(moisLib(draft.periode))}</b><span>En cours, non émis</span></div><button type="button" class="small" id="pDraft">Reprendre</button></div>`:''}
      ${mine.map(b=>`<div class="r"><div class="t"><b class="mono">${esc(b.id)}</b><span>${esc(moisLib(b.periode))} · net ${fmt(b.net)} FCFA</span></div><button type="button" class="small" data-open-b="${esc(b.id)}">Ouvrir</button></div>`).join('')}
      ${!draft&&!mine.length?'<div class="empty">Aucun bulletin pour cette personne.</div>':''}</div></div>`;
  $('pBack').onclick=()=>go('personnel');
  $('pPrep').onclick=()=>preparePerson(p.id);
  const pd=$('pDraft'); if(pd) pd.onclick=()=>preparePerson(p.id);
  $('pEdit').onclick=()=>go('personnel/'+encodeURIComponent(p.id)+'/modifier');
  if($('pDel')) $('pDel').onclick=async()=>{ const ok=await ask('Supprimer la fiche',`Supprimer la fiche de ${F.sal_nom||'cette personne'} ? Les bulletins déjà émis restent dans l'historique. Pour garder la fiche, passe plutôt son statut à « Départ ».`,'Supprimer'); if(!ok) return;
    try{ await api('DELETE','/persons/'+encodeURIComponent(p.id)); S.persons=S.persons.filter(x=>x.id!==p.id); S.drafts=S.drafts.filter(x=>x.id!==p.id); if(S.B&&S.B.personId===p.id) S.B=null; go('personnel'); toast('Fiche supprimée.'); }catch(e){ storeError(e); } };
}
function nextMatricule(type){ const pre=type==='stagiaire'?'GG-S':'GG-'; const used=new Set(S.persons.map(p=>p.fields.sal_matricule));
  let n=S.persons.filter(p=>p.type===type).length+1, m; do{ m=pre+String(n).padStart(type==='stagiaire'?3:4,'0'); n++; }while(used.has(m)); return m; }
function renderPEdit(){
  const PE=S.PE, st=PE.type==='stagiaire', F=PE.fields;
  const fields=(arr)=>arr.filter(([k])=>k!=='sal_fin_contrat'||FIXED(F.sal_contrat)).map(([k,l,t,full])=>input('pe',k,l,t,full,F[k])).join('');
  $('pDetail').innerHTML=`
    <button type="button" class="small ghost" id="peBack">← ${PE.id?'Fiche':'Personnel'}</button>
    <h2 style="margin:12px 0 4px;font-family:'DM Serif Display',Georgia,serif;font-weight:400;font-size:26px">${PE.id?'Modifier la fiche':'Nouvelle fiche'}</h2>
    <p class="muted" style="margin:0 0 12px">Ces informations pré-remplissent chaque bulletin de la personne.</p>
    <div class="toggle" role="group" aria-label="Catégorie" style="max-width:420px"><button type="button" data-ptype="salarie" aria-pressed="${!st}">Salarié</button><button type="button" data-ptype="stagiaire" aria-pressed="${st}">Stagiaire</button></div>
    <details open><summary>Identité et coordonnées</summary><div class="grid">${fields(PF_COMMON)}</div>
      <p class="hint">Matricule laissé vide : il sera attribué automatiquement.</p></details>
    <details open><summary>${st?'Stage':'Emploi'}</summary><div class="grid">${fields(st?PF_STG:PF_SAL)}</div></details>
    ${st?`<details open><summary>Indemnités de base (FCFA)</summary>${listEd('pel','stg',PE.lists.stg||[],'ex. Indemnité de stage')}</details>`
      :`<details open><summary>Rémunération de base (FCFA)</summary><div class="grid">${input('pe','base','Salaire de base','number',true,F.base)}</div>
        <p class="sub">Compléments imposables</p>${listEd('pel','comp',PE.lists.comp||[],'ex. Prime de rendement')}
        <p class="sub">Indemnités</p>${listEd('pel','ind',PE.lists.ind||[],'ex. Indemnité de transport')}</details>`}
    <div class="savebar"><button type="button" class="primary" id="peSave">Enregistrer la fiche</button><button type="button" class="ghost" id="peCancel">Annuler</button></div>`;
  const back=()=>go(PE.id?'personnel/'+encodeURIComponent(PE.id):'personnel');
  $('peBack').onclick=back; $('peCancel').onclick=back;
  $('pDetail').querySelectorAll('[data-ptype]').forEach(b=>b.onclick=()=>{ PE.type=b.dataset.ptype; if(!PE.lists[PE.type==='stagiaire'?'stg':'comp']) Object.assign(PE.lists,defaultPerson(PE.type).lists); renderPEdit(); });
  $('peSave').onclick=async()=>{
    if(!(F.sal_nom||'').trim()){ toast('Indique au moins le nom et les prénoms.'); return; }
    if(!(F.sal_matricule||'').trim()) F.sal_matricule=nextMatricule(PE.type);
    const dup=S.persons.find(x=>x.fields.sal_matricule===F.sal_matricule&&x.id!==PE.id); if(dup){ toast('Ce matricule est déjà utilisé par '+dup.fields.sal_nom+'.'); return; }
    if(PE.type==='stagiaire'&&F.stg_debut&&F.stg_fin&&F.stg_fin<F.stg_debut){ toast('La fin du stage précède son début.'); return; }
    if(PE.type!=='stagiaire'&&FIXED(F.sal_contrat)){ if(!F.sal_fin_contrat){ toast('Indique la date de fin du contrat ('+F.sal_contrat+').'); return; } if(F.sal_embauche&&F.sal_fin_contrat<F.sal_embauche){ toast("La fin du contrat précède la date d'embauche."); return; } }
    if(!FIXED(F.sal_contrat)) F.sal_fin_contrat='';
    const doc={id:PE.id,type:PE.type,nom:F.sal_nom.trim(),matricule:F.sal_matricule,poste:F.sal_poste||'',fields:clone(F),lists:PE.type==='stagiaire'?{stg:clone(PE.lists.stg||[])}:{comp:clone(PE.lists.comp||[]),ind:clone(PE.lists.ind||[])},majLe:new Date().toISOString()};
    try{ const r=await api(PE.id?'PUT':'POST',PE.id?'/persons/'+encodeURIComponent(PE.id):'/persons',doc); const id=r.person.id;
      const i=S.persons.findIndex(x=>x.id===id); if(i>=0) S.persons[i]=r.person; else S.persons.push(r.person);
      if(S.B&&S.B.personId===id){ S.B.p=Object.assign(clone(doc.fields),{base:S.B.p.base}); S.B.type=doc.type; }
      S.PE=null; go('personnel/'+encodeURIComponent(id)); toast('Fiche enregistrée : '+doc.nom+' ('+doc.matricule+').'); }catch(e){ storeError(e); } };
}


// ---------- IMPORT / EXPORT EXCEL ----------
const XCOLS=[
 ['type','Type de personnel (Salarié / Stagiaire)'],['statut','Statut (Actif / Suspendu / Départ)'],['sal_nom','Nom et prénoms *'],['sal_matricule','Matricule'],['sal_cnps','N° CNPS'],
 ['sal_poste','Poste / service'],['sal_dept','Département'],['sal_adresse','Adresse'],['sal_tel','Téléphone'],['sal_mail','E-mail'],['per_mode','Mode de paiement'],['per_banque','Banque / compte'],
 ['sal_categorie','Catégorie professionnelle'],['sal_contrat','Type de contrat (CDI / CDD / Alternance)'],['sal_embauche',"Date d'embauche"],['sal_fin_contrat','Date de fin de contrat (CDD / alternance)'],
 ['sal_situation','Situation familiale'],['sal_enfants','Enfants à charge'],['cmu_pers','Personnes couvertes CMU'],['cg_ant','Solde de congés (jours)'],['base','Salaire de base'],
 ['c1l','Complément 1 - libellé'],['c1m','Complément 1 - montant'],['c2l','Complément 2 - libellé'],['c2m','Complément 2 - montant'],['c3l','Complément 3 - libellé'],['c3m','Complément 3 - montant'],
 ['i1l','Indemnité 1 - libellé'],['i1m','Indemnité 1 - montant'],['i2l','Indemnité 2 - libellé'],['i2m','Indemnité 2 - montant'],['i3l','Indemnité 3 - libellé'],['i3m','Indemnité 3 - montant'],
 ['stg_type','Type de stage'],['stg_debut','Début du stage'],['stg_fin','Fin du stage'],['stg_ecole','Établissement'],['stg_tuteur','Maître de stage']];
const DATE_KEYS=['sal_embauche','sal_fin_contrat','stg_debut','stg_fin'];
const NUM_KEYS=['sal_enfants','cmu_pers','cg_ant','base','c1m','c2m','c3m','i1m','i2m','i3m'];
const norm=v=>String(v==null?'':v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const HMAP={}; XCOLS.forEach(([k,h])=>{ HMAP[norm(h)]=k; HMAP[norm(h.replace(/\s*\(.*\)\s*|\s*\*\s*/g,''))]=k; });
Object.assign(HMAP,{nom:'sal_nom',nomprenoms:'sal_nom',nomsetprenoms:'sal_nom',type:'type',typepersonnel:'type',contrat:'sal_contrat',categorie:'sal_categorie',poste:'sal_poste',telephone:'sal_tel',email:'sal_mail',mail:'sal_mail',cnps:'sal_cnps',ncnps:'sal_cnps',numerocnps:'sal_cnps',dateembauche:'sal_embauche',embauche:'sal_embauche',finducontrat:'sal_fin_contrat',datefincontrat:'sal_fin_contrat',salaire:'base',salairebase:'base',enfants:'sal_enfants',situation:'sal_situation'});
function pickOpt(key,v){ const n=norm(v); if(!n) return '';
  const rules={statut:[['susp','Suspendu'],['dep','Départ'],['act','Actif']],sal_contrat:[['altern','Alternance'],['apprent','Alternance'],['cdd','CDD'],['cdi','CDI']],
    sal_situation:[['mari','Marié(e)'],['divor','Divorcé(e)'],['veu','Veuf(ve)'],['celib','Célibataire']],
    per_mode:[['mobile','Mobile money'],['money','Mobile money'],['cheq','Chèque'],['espe','Espèces'],['cash','Espèces'],['vir','Virement bancaire'],['banc','Virement bancaire']],
    stg_type:[['qualif','Stage de qualification'],['pre','Stage de pré-emploi'],['emploi','Stage de pré-emploi'],['ecol','Stage école'],['acad','Stage école']]}[key];
  const hit=(rules||[]).find(([frag])=>n.includes(frag)); return hit?hit[1]:null; }
function xDate(v){ if(v==null||v==='') return '';
  if(typeof v==='number'&&isFinite(v)){ const d=new Date(Math.round((v-25569)*86400000)); return d.getUTCFullYear()+'-'+String(d.getUTCMonth()+1).padStart(2,'0')+'-'+String(d.getUTCDate()).padStart(2,'0'); }
  if(v instanceof Date&&!isNaN(v)) return iso(v);
  const t=String(v).trim(); let m;
  if((m=t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');
  if((m=t.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/))){ const y=m[3].length===2?'20'+m[3]:m[3]; return y+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0'); }
  return null; }
function xNum(v){ if(v==null||v==='') return ''; if(typeof v==='number') return v; const n=parseFloat(String(v).replace(/fcfa|f\b|cfa/gi,'').replace(/[\s\u00a0\u202f]/g,'').replace(',','.')); return isNaN(n)?null:n; }
function lib(){ return window.XLSX||null; }

async function saveBlob(filename,blob){
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=filename; document.body.appendChild(a); a.click(); setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); },1500);
}
function personToRow(p){ const F=p.fields||{}, L=p.lists||{}, r={};
  XCOLS.forEach(([k])=>r[k]='');
  r.type=p.type==='stagiaire'?'Stagiaire':'Salarié'; r.statut=statutOf(p);
  Object.keys(F).forEach(k=>{ if(k in r) r[k]=F[k]; });
  NUM_KEYS.forEach(k=>{ if(r[k]!==''&&r[k]!=null) r[k]=+r[k]||0; });
  DATE_KEYS.forEach(k=>{ if(r[k]) r[k]=dFr(r[k]); });
  if(p.type==='stagiaire'){ ['sal_categorie','sal_contrat','sal_embauche','sal_fin_contrat','sal_situation','sal_enfants','cmu_pers','cg_ant','base'].forEach(k=>r[k]=''); }
  else ['stg_type','stg_debut','stg_fin','stg_ecole','stg_tuteur'].forEach(k=>r[k]='');
  const C=p.type==='stagiaire'?[]:(L.comp||[]), I=p.type==='stagiaire'?(L.stg||[]):(L.ind||[]);
  C.slice(0,3).forEach((x,i)=>{ r['c'+(i+1)+'l']=x.l; r['c'+(i+1)+'m']=+x.m||0; });
  I.slice(0,3).forEach((x,i)=>{ r['i'+(i+1)+'l']=x.l; r['i'+(i+1)+'m']=+x.m||0; });
  return XCOLS.map(([k])=>r[k]); }
function buildWorkbook(rows){
  const X=lib(); const wb=X.utils.book_new();
  const ws=X.utils.aoa_to_sheet([XCOLS.map(c=>c[1]),...rows]);
  ws['!cols']=XCOLS.map(([k,h])=>({wch:Math.max(14,Math.min(34,h.length+2))}));
  X.utils.book_append_sheet(wb,ws,'Personnel');
  const info=[['Modèle d\'import du personnel — GENIUS GROUPS'],[''],['Une ligne par personne, à partir de la ligne 2 de l\'onglet « Personnel ». Ne renomme pas les en-têtes.'],
    ['Seul « Nom et prénoms » est obligatoire. Matricule vide : attribué automatiquement. Matricule déjà existant : la fiche est mise à jour.'],[''],
    ['Colonne','Valeurs acceptées'],['Type de personnel','Salarié ou Stagiaire (Salarié par défaut)'],['Statut','Actif, Suspendu ou Départ (Actif par défaut)'],['Type de contrat','CDI, CDD ou Alternance — pour un CDD ou une alternance, la date de fin de contrat est obligatoire'],
    ['Situation familiale','Célibataire, Marié(e), Divorcé(e), Veuf(ve)'],['Mode de paiement','Virement bancaire, Mobile money, Chèque, Espèces'],['Type de stage','Stage école, Stage de qualification, Stage de pré-emploi'],
    ['Dates','Format date Excel ou JJ/MM/AAAA'],['Montants','En FCFA, sans séparateur ni devise'],['Compléments','Salariés uniquement : primes et compléments imposables (jusqu\'à 3)'],['Indemnités','Salariés : indemnités ; stagiaires : indemnités de stage (jusqu\'à 3)'],
    ['Colonnes salarié','Catégorie professionnelle, contrat, embauche, situation, enfants, CMU, congés, salaire de base'],['Colonnes stagiaire','Type de stage, début, fin, établissement, maître de stage']];
  const wi=X.utils.aoa_to_sheet(info); wi['!cols']=[{wch:26},{wch:95}]; X.utils.book_append_sheet(wb,wi,'Instructions');
  const ex=X.utils.aoa_to_sheet([XCOLS.map(c=>c[1]),
    ['Salarié','Actif','KOUASSI Aya Marie','','','Comptable','Finance','Cocody, Abidjan','+225 07 00 00 00 00','aya@exemple.ci','Virement bancaire','Banque ****1234','Agent de maîtrise','CDD','15/01/2026','14/01/2027','Marié(e)',2,4,0,350000,'Sursalaire',25000,'Prime de rendement',15000,'','','Indemnité de transport',30000,'','','','','','','','',''],
    ['Stagiaire','Actif','DIALLO Ibrahim','','','Assistant marketing','Communication','Yopougon, Abidjan','+225 05 00 00 00 00','','Mobile money','','','','','','','','','','','','','','','','','Indemnité de stage',75000,'Indemnité de transport',20000,'','','Stage école','01/09/2026','28/02/2027','INP-HB','Responsable marketing']]);
  ex['!cols']=ws['!cols']; X.utils.book_append_sheet(wb,ex,'Exemple');
  return new Blob([X.write(wb,{bookType:'xlsx',type:'array'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
$('btnTpl').onclick=()=>{ if(!lib()){ toast('Module Excel en cours de chargement, réessaie dans un instant.'); return; } saveBlob('modele_import_personnel_GENIUS.xlsx',buildWorkbook([])); };
$('btnExport').onclick=()=>{ if(!lib()){ toast('Module Excel en cours de chargement, réessaie dans un instant.'); return; } if(!S.persons.length){ toast('Aucune fiche à exporter.'); return; }
  const P=[...S.persons].sort((a,b)=>(a.fields.sal_nom||'').localeCompare(b.fields.sal_nom||'','fr'));
  saveBlob('personnel_GENIUS_'+iso(new Date())+'.xlsx',buildWorkbook(P.map(personToRow))); };
$('btnImport').onclick=()=>{ if(!lib()){ toast('Module Excel en cours de chargement, réessaie dans un instant.'); return; } $('fileImport').click(); };
$('fileImport').onchange=async e=>{ const f=e.target.files[0]; e.target.value=''; if(!f) return;
  try{ const buf=await f.arrayBuffer(); const wb=lib().read(buf,{type:'array'}); parseImport(wb,f.name); }
  catch(err){ toast('Fichier illisible : choisis un fichier Excel (.xlsx, .xls) ou CSV.'); } };

function parseImport(wb,fname){
  const X=lib(); const name=wb.SheetNames.find(n=>norm(n)==='personnel')||wb.SheetNames[0];
  const aoa=X.utils.sheet_to_json(wb.Sheets[name],{header:1,raw:true,defval:''});
  let hr=aoa.findIndex(r=>r.some(c=>HMAP[norm(c)]==='sal_nom'));
  if(hr<0){ toast('Colonne « Nom et prénoms » introuvable. Utilise le modèle Excel.'); return; }
  const map=aoa[hr].map(h=>HMAP[norm(h)]||null);
  const usedMat=new Set(S.persons.map(p=>p.fields.sal_matricule).filter(Boolean)), seenMat=new Set();
  const counters={salarie:S.persons.filter(p=>p.type!=='stagiaire').length,stagiaire:S.persons.filter(p=>p.type==='stagiaire').length};
  const items=[];
  for(let i=hr+1;i<aoa.length;i++){
    const raw=aoa[i]; if(!raw||raw.every(c=>String(c).trim()==='')) continue;
    const r={}; map.forEach((k,j)=>{ if(k&&r[k]===undefined) r[k]=raw[j]; });
    const it={line:i+1,notes:[],action:'create'};
    const nom=String(r.sal_nom||'').trim();
    if(!nom){ items.push(Object.assign(it,{action:'skip',nom:'—',notes:['Nom manquant']})); continue; }
    const type=norm(r.type).includes('stag')?'stagiaire':'salarie';
    const F={}; let bad=false;
    ['sal_nom','sal_matricule','sal_cnps','sal_poste','sal_dept','sal_adresse','sal_tel','sal_mail','per_banque','sal_categorie','stg_ecole','stg_tuteur'].forEach(k=>{ if(r[k]!==undefined&&String(r[k]).trim()!=='') F[k]=String(r[k]).trim(); });
    ['statut','sal_contrat','sal_situation','per_mode','stg_type'].forEach(k=>{ if(r[k]===undefined||String(r[k]).trim()==='') return; const v=pickOpt(k,r[k]); if(v) F[k]=v; else it.notes.push('Valeur « '+String(r[k]).trim()+' » non reconnue ('+k.replace('sal_','').replace('per_','').replace('stg_','')+')'); });
    DATE_KEYS.forEach(k=>{ if(r[k]===undefined||r[k]==='') return; const d=xDate(r[k]); if(d) F[k]=d; else it.notes.push('Date illisible : '+r[k]); });
    ['sal_enfants','cmu_pers','cg_ant','base'].forEach(k=>{ if(r[k]===undefined||r[k]==='') return; const n=xNum(r[k]); if(n!=null) F[k]=String(n); else it.notes.push('Nombre illisible : '+r[k]); });
    const lst=(p)=>[1,2,3].map(n=>({l:String(r[p+n+'l']||'').trim(),m:xNum(r[p+n+'m'])})).filter(x=>x.l||x.m).map(x=>({l:x.l||'Montant',m:+x.m||0}));
    const comp=lst('c'), ind=lst('i');
    if(type==='salarie'&&FIXED(F.sal_contrat)&&!F.sal_fin_contrat) it.notes.push(F.sal_contrat+' sans date de fin : à compléter');
    if(type==='salarie'&&FIXED(F.sal_contrat)&&F.sal_fin_contrat&&F.sal_embauche&&F.sal_fin_contrat<F.sal_embauche){ it.notes.push('Fin de contrat avant l\'embauche'); }
    const mat=F.sal_matricule;
    if(mat&&seenMat.has(mat)){ items.push(Object.assign(it,{action:'skip',nom,type,notes:['Matricule '+mat+' en double dans le fichier']})); continue; }
    if(mat) seenMat.add(mat);
    const ex=mat?S.persons.find(p=>p.fields.sal_matricule===mat):null;
    if(ex){ it.action='update'; it.target=ex.id; if(ex.type!==type) it.notes.push('Catégorie changée : '+(type==='stagiaire'?'Stagiaire':'Salarié')); }
    else{ if(!mat){ const pre=type==='stagiaire'?'GG-S':'GG-'; let n=++counters[type], m; do{ m=pre+String(n).padStart(type==='stagiaire'?3:4,'0'); n++; }while(usedMat.has(m)); counters[type]=n-1; F.sal_matricule=m; it.notes.push('Matricule attribué : '+m); }
      usedMat.add(F.sal_matricule);
      if(S.persons.some(p=>norm(p.fields.sal_nom)===norm(nom))) it.notes.push('Un homonyme existe déjà'); }
    Object.assign(it,{nom,type,F,comp,ind,statut:F.statut||(ex?statutOf(ex):'Actif')});
    items.push(it);
  }
  S.imp={fname,items}; renderImport();
}
function renderImport(){
  const box=$('impPanel'); const I=S.imp;
  if(!I){ box.hidden=true; box.innerHTML=''; return; }
  const c=a=>I.items.filter(x=>x.action===a).length, nOk=c('create')+c('update');
  box.hidden=false;
  box.innerHTML=`<div class="imp-head"><div><h3>Import : ${esc(I.fname)}</h3>
      <div class="sum" style="margin:4px 0 0"><span><b>${c('create')}</b> nouvelle${c('create')>1?'s':''} fiche${c('create')>1?'s':''}</span><span><b>${c('update')}</b> mise${c('update')>1?'s':''} à jour</span><span><b>${c('skip')}</b> ligne${c('skip')>1?'s':''} ignorée${c('skip')>1?'s':''}</span></div></div>
      <div class="actions" style="margin:0"><button type="button" class="primary" id="impGo" ${nOk?'':'disabled'}>Importer ${nOk} fiche${nOk>1?'s':''}</button><button type="button" class="ghost" id="impCancel">Annuler</button></div></div>
    <div class="imp-scroll"><table class="btable"><thead><tr><th>Ligne</th><th>Nom</th><th>Catégorie</th><th>Statut</th><th>Action</th><th>Remarques</th></tr></thead><tbody>
    ${I.items.map(x=>`<tr><td class="mono">${x.line}</td><td><b>${esc(x.nom)}</b>${x.F&&x.F.sal_matricule?`<div class="muted mono" style="font-size:12px">${esc(x.F.sal_matricule)}</div>`:''}</td>
      <td>${x.type?`<span class="badge ${x.type==='stagiaire'?'stg':''}">${x.type==='stagiaire'?'Stagiaire':'Salarié'}</span>`:''}</td><td>${x.statut?stPill(x.statut):''}</td>
      <td><span class="act-${x.action}">${{create:'Créer',update:'Mettre à jour',skip:'Ignorée'}[x.action]}</span></td><td class="muted" style="font-size:12.5px">${x.notes.map(esc).join(' · ')||'—'}</td></tr>`).join('')}</tbody></table></div>`;
  $('impCancel').onclick=()=>{ S.imp=null; renderImport(); };
  $('impGo').onclick=runImport;
}
async function runImport(){
  const items=S.imp.items.filter(x=>x.action!=='skip'); const btn=$('impGo'); btn.disabled=true; $('impCancel').disabled=true; btn.textContent='Import…';
  const payload=items.map(x=>{
    if(x.action==='update'){ const ex=S.persons.find(p=>p.id===x.target); const d=defaultPerson(x.type);
      const fields=Object.assign(d.fields,clone(ex.fields),x.F); const lists=ex.type===x.type?Object.assign(d.lists,personLists(ex)):d.lists;
      if(x.type==='stagiaire'){ if(x.ind.length) lists.stg=x.ind; } else { if(x.comp.length) lists.comp=x.comp; if(x.ind.length) lists.ind=x.ind; }
      if(!FIXED(fields.sal_contrat)) fields.sal_fin_contrat='';
      return {id:ex.id,type:x.type,fields,lists}; }
    const d=defaultPerson(x.type); const fields=Object.assign(d.fields,x.F); const lists=d.lists;
    if(x.type==='stagiaire'){ lists.stg=x.ind.length?x.ind:lists.stg; } else { lists.comp=x.comp.length?x.comp:[]; lists.ind=x.ind.length?x.ind:[]; }
    if(!FIXED(fields.sal_contrat)) fields.sal_fin_contrat='';
    return {type:x.type,fields,lists}; });
  try{ const r=await api('POST','/persons/import',{fileName:S.imp.fname,items:payload});
    S.imp=null; renderImport(); await refresh(true);
    toast(`${r.created} fiche${r.created>1?'s':''} créée${r.created>1?'s':''}, ${r.updated} mise${r.updated>1?'s':''} à jour${r.errors.length?' · '+r.errors.length+' rejetée(s)':''}.`); }
  catch(e){ storeError(e); btn.disabled=false; $('impCancel').disabled=false; btn.textContent='Importer'; }
}


// ---------- ÉMIS ----------
function renderEmis(){ if(!$('mB').dataset.init){ $('mB').value=''; $('mB').dataset.init='1'; } renderEmisList(); }
$('qB').oninput=renderEmisList; $('mB').oninput=renderEmisList; $('mBclear').onclick=()=>{ $('mB').value=''; renderEmisList(); };
$('segB').onclick=e=>{ const b=e.target.closest('button'); if(!b) return; S.segB=b.dataset.v; [...$('segB').children].forEach(x=>x.setAttribute('aria-pressed',String(x===b))); renderEmisList(); };
function renderEmisList(){
  const q=$('qB').value.trim().toLowerCase(), mo=$('mB').value;
  const items=S.bulletins.filter(b=>(S.segB==='all'||b.type===S.segB)&&(!mo||b.periode===mo)&&(!q||[b.id,b.nom,b.matricule,b.emisPar].join(' ').toLowerCase().includes(q)));
  const net=items.reduce((s,b)=>s+(+b.net||0),0), brut=items.reduce((s,b)=>s+(+b.brut||0),0);
  $('sumB').innerHTML=`<span><b>${items.length}</b> bulletin${items.length>1?'s':''}</span><span>Brut total <b>${fmt(brut)} FCFA</b></span><span>Net total <b>${fmt(net)} FCFA</b></span>`;
  $('listB').innerHTML=items.length?`<table class="btable"><thead><tr><th>N° de bulletin</th><th>Nom</th><th>Statut</th><th>Période</th><th class="num">Net</th><th>Émis le</th><th>Émis par</th><th></th></tr></thead><tbody>
    ${items.map(b=>`<tr><td class="mono"><b>${esc(b.id)}</b></td><td>${esc(b.nom)}</td><td><span class="badge ${b.type==='stagiaire'?'stg':''}">${b.type==='stagiaire'?'Stagiaire':'Salarié'}</span></td><td>${esc(moisLib(b.periode))}</td><td class="num">${fmt(b.net)} FCFA</td><td>${new Date(b.emisLe).toLocaleDateString('fr-FR')}</td><td>${dash(b.emisPar)}</td>
      <td><div class="actions" style="margin:0;flex-wrap:nowrap"><button type="button" class="small" data-open-b="${esc(b.id)}">Ouvrir</button><button type="button" class="small ghost danger" data-del-b="${esc(b.id)}" aria-label="Supprimer le bulletin ${esc(b.id)}">Supprimer</button></div></td></tr>`).join('')}</tbody></table>`
    :`<div class="empty">${S.bulletins.length?'Aucun bulletin pour ces filtres.':'Aucun bulletin émis pour l\'instant.'}</div>`;
}
function removeBulletinLocal(id){ S.bulletins=S.bulletins.filter(x=>x.id!==id); delete S.snaps[id]; renderEmisList(); }
$('listB').addEventListener('click',async e=>{
  const d=e.target.closest('[data-del-b]'); if(!d) return; const b=S.bulletins.find(x=>x.id===d.dataset.delB); if(!b) return;
  const what=`${b.id} — ${b.nom}, ${moisLib(b.periode)}, net ${fmt(b.net)} FCFA`;
  if(can('delete_direct')){
    const ok=await ask('Supprimer le bulletin',`Supprimer définitivement le bulletin ${what} ? Cette action est irréversible et son numéro ne sera pas réattribué.`,'Supprimer'); if(!ok) return;
    try{ await api('DELETE','/bulletins/'+encodeURIComponent(b.id)); removeBulletinLocal(b.id); toast('Bulletin '+b.id+' supprimé.'); }catch(err){ storeError(err); }
    return;
  }
  if(!S.admins.length){ toast('Aucun administrateur actif pour autoriser la suppression.'); return; }
  const m=openPanel(`<h3>Demande de suppression</h3>
    <p class="muted" style="margin:0 0 12px">${esc(what)}</p>
    <p style="margin:0 0 10px">La suppression doit être autorisée par un administrateur. Choisis-le : il reçoit un code par e-mail, à saisir ici.</p>
    <label class="f">Administrateur<select id="drAdmin">${S.admins.map(a=>`<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></label>
    <div id="drStep2" hidden style="margin-top:14px">
      <p id="drInfo" class="hint" style="margin:0 0 8px"></p>
      <label class="f">Code reçu par l'administrateur<input id="drCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="6 chiffres" style="font-size:20px;letter-spacing:.3em;text-align:center"></label>
    </div>
    <div class="btns"><button type="button" data-close>Annuler</button><button type="button" class="primary" id="drSend">Envoyer le code</button><button type="button" class="danger" id="drOk" hidden>Supprimer le bulletin</button></div>`);
  let rid=null;
  m.querySelector('#drSend').onclick=async()=>{
    const btn=m.querySelector('#drSend'); btn.disabled=true;
    try{ const r=await api('POST','/bulletins/'+encodeURIComponent(b.id)+'/delete-requests',{adminId:m.querySelector('#drAdmin').value});
      rid=r.requestId; m.querySelector('#drStep2').hidden=false; m.querySelector('#drOk').hidden=false; btn.textContent='Renvoyer un code';
      m.querySelector('#drInfo').textContent=r.dev?`E-mail non configuré sur le serveur : le code destiné à ${r.admin} a été écrit dans les journaux du serveur. Valable 15 minutes.`
        :`Code envoyé à ${r.admin}. Demande-lui de te le communiquer ; il est valable 15 minutes.`;
      m.querySelector('#drCode').focus(); }
    catch(err){ storeError(err); }
    btn.disabled=false;
  };
  m.querySelector('#drOk').onclick=async()=>{
    const code=m.querySelector('#drCode').value.trim(); if(!/^\d{6}$/.test(code)){ toast('Saisis le code à 6 chiffres.'); return; }
    try{ await api('POST','/delete-requests/'+rid+'/confirm',{code}); closePanel(); removeBulletinLocal(b.id); toast('Bulletin '+b.id+' supprimé avec autorisation.'); }
    catch(err){ storeError(err); }
  };
});


// ---------- ENTREPRISE ----------
function renderEntreprise(keepDirty){
  if(!keepDirty||!S.coDraft){ S.coDraft=clone(S.company); S.coDirty=false; }
  const C=S.coDraft, ro=!can('company');
  $('entBody').innerHTML=`
    <div class="card">
      <h2>Coordonnées de l'entreprise</h2>
      ${ro?'<p class="hint warn" style="margin-top:0">Lecture seule : la modification est réservée aux administrateurs et aux comptes autorisés.</p>':''}
      <fieldset class="plain" ${ro?'disabled':''}>
      <div class="logo-edit"><div class="lg"><img id="coLogo" alt="Logo"></div>
        ${ro?'':`<div><label class="f">Logo du bulletin<input type="file" id="coLogoIn" accept="image/png,image/jpeg,image/webp"></label>
        <button type="button" class="small ghost" id="coLogoReset" style="margin-top:6px">Logo GENIUS par défaut</button></div>`}</div>
      <div class="grid">${CO_FIELDS.map(([k,l,,full])=>input('co',k,l,'text',full==='full',C.fields[k])).join('')}</div>
      <p class="sub">Éléments complémentaires (facultatifs)</p>
      <p class="hint" style="margin-top:2px">Ex. capital social, site web, siège : ils s'ajoutent au bloc Employeur de chaque bulletin.</p>
      ${listEd('cox','x',C.extras,'Libellé (ex. Capital social)','v')}
      </fieldset>
      ${ro?'':`<div class="savebar"><button type="button" class="primary" id="coSave">Enregistrer</button><span class="dirty" id="coDirty" ${S.coDirty?'':'hidden'}>Modifications non enregistrées</span></div>`}
      ${S.company.updatedAt?`<p class="hint">Dernière modification : ${new Date(S.company.updatedAt).toLocaleString('fr-FR')}${S.company.updatedBy?' par '+esc(S.company.updatedBy):''}</p>`:''}
    </div>
    <div class="card">
      <h2>Paramètres CNPS</h2>
      <p class="muted" style="margin:0">Taux et plafonds appliqués à tous les bulletins.</p>
      <fieldset class="plain" ${ro?'disabled':''}><div class="grid">${PARAMS.map(([k,l])=>`<label class="f">${l}<input type="number" step="any" data-s="cop" data-k="${k}" value="${esc(C.params[k])}"></label>`).join('')}</div></fieldset>
      <p class="hint">Les cotisations CNPS sont calculées sur le <b>salaire brut total</b> : le plafond s'applique seulement si le brut total le dépasse, sinon le taux s'applique directement au brut total. Les impôts portent sur le brut imposable et sont saisis manuellement. Fais valider les taux en vigueur par ton cabinet comptable ou la CNPS.</p>
    </div>
    ${can('payments')?`<div class="card ent-pay"><h2>Paiements CNPS et impôts</h2>
      <p class="muted" style="margin:0 0 10px">Montants dus par mois (parts salariale + patronale) d'après les bulletins émis. Marque ce qui a été versé.</p>
      <div id="payList"><div class="empty">Chargement…</div></div></div>`:''}`;
  $('coLogo').src=C.logo||DEFAULT_LOGO;
  if(!ro){
    $('coLogoIn').onchange=e=>{ const file=e.target.files[0]; if(!file) return; if(file.size>280000){ toast('Image trop lourde (280 Ko max). Réduis-la puis réessaie.'); return; }
      const r=new FileReader(); r.onload=()=>{ C.logo=r.result; $('coLogo').src=C.logo; changed('co'); }; r.readAsDataURL(file); };
    $('coLogoReset').onclick=()=>{ C.logo=null; $('coLogo').src=DEFAULT_LOGO; changed('co'); };
    $('coSave').onclick=async()=>{ const c=clone(C); c.extras=c.extras.filter(x=>(x.l||'').trim()||(x.v||'').trim());
      try{ const r=await api('PUT','/company',c); S.company=normCompany(r.company); S.company.updatedAt=r.company.updatedAt; S.company.updatedBy=r.company.updatedBy;
        S.coDraft=clone(S.company); S.coDirty=false; paintLogos(); renderEntreprise(true); toast('Informations de l\'entreprise enregistrées.'); }catch(e){ storeError(e); } };
  }
  if(can('payments')) loadPayments();
}
async function loadStats(){ const r=await api('GET','/stats'); S.stats=r.months; return r.months; }
const paidState=(due,paid)=>{ const a=paid?+paid.amount||0:0; if(!due&&!a) return ['—','']; if(a>=due&&due>0) return ['Payé','actif']; if(a>0) return ['Partiel','suspendu']; return ['À payer','depart']; };
async function loadPayments(){
  const box=$('payList'); if(!box) return;
  let months; try{ months=await loadStats(); }catch(e){ box.innerHTML=`<div class="empty">${esc(e.message)}</div>`; return; }
  if(!$('payList')) return;
  if(!months.length){ box.innerHTML='<div class="empty">Aucun bulletin émis : rien à payer pour l\'instant.</div>'; return; }
  const cell=(m,kind)=>{ const due=kind==='cnps'?m.cnpsSal+m.cnpsPat:m.impotsSal+m.impotsPat, p=kind==='cnps'?m.paidCnps:m.paidImpots, [lbl,cls]=paidState(due,p);
    return `<td class="num">${fmt(due)}</td><td>${cls?`<span class="st-pill ${cls}"><i></i>${lbl}</span>`:'—'}${p?`<div class="muted" style="font-size:11.5px">${fmt(p.amount)} F${p.paidAt?' le '+dFr(p.paidAt):''}</div>`:''}</td>
      <td><button type="button" class="small" data-pay="${m.periode}|${kind}">${p?'Modifier':'Marquer payé'}</button></td>`; };
  box.innerHTML=`<div class="tscroll"><table class="btable"><thead><tr><th>Mois</th><th class="num">CNPS dû</th><th>État</th><th></th><th class="num">Impôts dus</th><th>État</th><th></th></tr></thead><tbody>
    ${months.map(m=>`<tr><td><b>${esc(moisLib(m.periode))}</b><div class="muted" style="font-size:11.5px">${m.n} bulletin${m.n>1?'s':''}</div></td>${cell(m,'cnps')}${cell(m,'impots')}</tr>`).join('')}</tbody></table></div>`;
  box.onclick=e=>{ const b=e.target.closest('[data-pay]'); if(!b) return; const [per,kind]=b.dataset.pay.split('|'); payDialog(months.find(x=>x.periode===per),kind); };
}
function payDialog(m,kind){
  const due=kind==='cnps'?m.cnpsSal+m.cnpsPat:m.impotsSal+m.impotsPat, p=kind==='cnps'?m.paidCnps:m.paidImpots, lab=kind==='cnps'?'CNPS':'Impôts';
  const sal=kind==='cnps'?m.cnpsSal:m.impotsSal, pat=kind==='cnps'?m.cnpsPat:m.impotsPat;
  const box=openPanel(`<h3>${lab} — ${esc(moisLib(m.periode))}</h3>
    <p class="muted" style="margin:0 0 10px">Montant dû : <b>${fmt(due)} FCFA</b> (part salariale ${fmt(sal)} + part patronale ${fmt(pat)})</p>
    <form id="payForm" class="grid" novalidate>
      <label class="f">Montant versé (FCFA)<input type="number" min="0" name="amount" value="${esc(p?p.amount:due)}"></label>
      <label class="f">Date du versement<input type="date" name="paidAt" value="${esc(p&&p.paidAt?p.paidAt:iso(new Date()))}"></label>
      <label class="f full">Référence (quittance, virement…)<input name="reference" value="${esc(p&&p.reference||'')}"></label>
      <label class="f full">Note<input name="note" value="${esc(p&&p.note||'')}"></label>
    </form>
    ${p&&p.updatedBy?`<p class="hint">Dernière mise à jour par ${esc(p.updatedBy)} le ${new Date(p.updatedAt).toLocaleString('fr-FR')}</p>`:''}
    <div class="btns">${p?'<button type="button" class="danger ghost" id="payDel">Annuler le paiement</button>':''}<button type="button" data-close>Fermer</button><button type="button" class="primary" id="paySave">Enregistrer</button></div>`);
  box.querySelector('#paySave').onclick=async()=>{ const v=Object.fromEntries(new FormData(box.querySelector('#payForm')));
    try{ await api('PUT',`/payments/${m.periode}/${kind}`,v); closePanel(); toast(`Paiement ${lab} de ${moisLib(m.periode)} enregistré.`); loadPayments(); }catch(e){ storeError(e); } };
  const del=box.querySelector('#payDel'); if(del) del.onclick=async()=>{ const ok=await ask('Annuler le paiement',`Retirer le paiement ${lab} enregistré pour ${moisLib(m.periode)} ?`,'Retirer'); if(!ok) return;
    try{ await api('DELETE',`/payments/${m.periode}/${kind}`); closePanel(); loadPayments(); }catch(e){ storeError(e); } };
}


// ---------- TABLEAU DE BORD ----------
async function renderDashboard(){
  const box=$('dashBody');
  if(!S.stats) box.innerHTML='<div class="empty">Chargement…</div>';
  let months; try{ months=await loadStats(); }catch(e){ box.innerHTML=`<div class="empty">${esc(e.message)}</div>`; return; }
  if(S.view!=='tableau') return;
  const by={}; months.forEach(m=>by[m.periode]=m);
  // 6 derniers mois calendaires (jusqu'au mois le plus récent avec des bulletins ou le mois courant)
  const lastP=[ym(today),...months.map(m=>m.periode)].sort().pop();
  const [ly,lm]=lastP.split('-').map(Number), last6=[];
  for(let i=5;i>=0;i--){ const d=new Date(ly,lm-1-i,1); last6.push(ym(d)); }
  const zero=p=>({periode:p,n:0,brut:0,net:0,cnpsSal:0,cnpsPat:0,impotsSal:0,impotsPat:0,paidCnps:null,paidImpots:null});
  const series=last6.map(p=>by[p]||zero(p));
  if(!S.dashMonth||!by[S.dashMonth]) S.dashMonth=(months[0]&&months[0].periode)||ym(today);
  const m=by[S.dashMonth]||zero(S.dashMonth);
  const cnps=m.cnpsSal+m.cnpsPat, imp=m.impotsSal+m.impotsPat;
  const pc=m.paidCnps?+m.paidCnps.amount||0:0, pi=m.paidImpots?+m.paidImpots.amount||0:0;
  const kpi=(lab,val,sub,cls)=>`<div class="kpi-card ${cls||''}"><span>${lab}</span><b>${fmt(val)}</b><small>${sub}</small></div>`;
  const totDue=months.reduce((s,x)=>s+x.cnpsSal+x.cnpsPat+x.impotsSal+x.impotsPat,0), totPaid=months.reduce((s,x)=>s+(x.paidCnps?+x.paidCnps.amount||0:0)+(x.paidImpots?+x.paidImpots.amount||0:0),0);
  box.innerHTML=`
    <div class="card"><div class="dash-head"><h2>Synthèse du mois</h2>
      <label class="f" style="flex-direction:row;align-items:center;gap:8px">Mois<select id="dashMonth">${(months.length?months:[m]).map(x=>`<option value="${x.periode}"${x.periode===S.dashMonth?' selected':''}>${esc(moisLib(x.periode))}</option>`).join('')}</select></label></div>
      <div class="kpis">
        ${kpi('Salaires bruts',m.brut,`${m.n} bulletin${m.n>1?'s':''} · FCFA`)}
        ${kpi('Salaires nets',m.net,'FCFA versés au personnel')}
        ${kpi('Total CNPS à verser',cnps,`salariale ${fmt(m.cnpsSal)} · patronale ${fmt(m.cnpsPat)}`,'k-cnps')}
        ${kpi('Total impôts à verser',imp,`salariale ${fmt(m.impotsSal)} · patronale ${fmt(m.impotsPat)}`,'k-imp')}
        ${kpi('Déjà payé (CNPS + impôts)',pc+pi,`CNPS ${fmt(pc)} · impôts ${fmt(pi)}`,'k-ok')}
        ${kpi('Reste à payer',Math.max(0,cnps+imp-pc-pi),'CNPS + impôts du mois',(cnps+imp-pc-pi)>0?'k-due':'k-ok')}
      </div></div>
    <div class="card"><div class="dash-head"><h2>Évolution des salaires — 6 derniers mois</h2></div>${chartSVG(series)}</div>
    <div class="card"><div class="dash-head"><h2>Récapitulatif mensuel</h2><span class="muted">Reste dû au total : <b>${fmt(Math.max(0,totDue-totPaid))} FCFA</b></span></div>
      ${months.length?`<div class="tscroll"><table class="btable dtable"><thead><tr><th>Mois</th><th class="num">Bulletins</th><th class="num">Brut</th><th class="num">Net</th><th class="num">CNPS sal.</th><th class="num">CNPS pat.</th><th class="num">CNPS total</th><th class="num">Payé CNPS</th><th class="num">Impôts sal.</th><th class="num">Impôts pat.</th><th class="num">Impôts total</th><th class="num">Payé impôts</th><th class="num">Reste</th></tr></thead><tbody>
      ${months.map(x=>{ const c=x.cnpsSal+x.cnpsPat, i=x.impotsSal+x.impotsPat, p1=x.paidCnps?+x.paidCnps.amount||0:0, p2=x.paidImpots?+x.paidImpots.amount||0:0, rest=Math.max(0,c+i-p1-p2);
        return `<tr><td><b>${esc(moisLib(x.periode))}</b></td><td class="num">${x.n}</td><td class="num">${fmt(x.brut)}</td><td class="num">${fmt(x.net)}</td><td class="num">${fmt(x.cnpsSal)}</td><td class="num">${fmt(x.cnpsPat)}</td><td class="num"><b>${fmt(c)}</b></td><td class="num">${fmt(p1)}</td><td class="num">${fmt(x.impotsSal)}</td><td class="num">${fmt(x.impotsPat)}</td><td class="num"><b>${fmt(i)}</b></td><td class="num">${fmt(p2)}</td><td class="num ${rest?'due':'ok'}"><b>${fmt(rest)}</b></td></tr>`; }).join('')}</tbody></table></div>`:'<div class="empty">Aucun bulletin émis pour l\'instant.</div>'}
      ${can('payments')?'<p class="hint">Les paiements se marquent dans <a href="#/entreprise">Entreprise › Paiements CNPS et impôts</a>.</p>':''}</div>`;
  $('dashMonth').onchange=e=>{ S.dashMonth=e.target.value; renderDashboard(); };
}
function chartSVG(series){
  const W=760,H=300,pl=70,pr=18,pt=20,pb=46, iw=W-pl-pr, ih=H-pt-pb;
  const vals=series.flatMap(s=>[s.brut,s.net,s.cnpsSal+s.cnpsPat+s.impotsSal+s.impotsPat]);
  let max=Math.max(1,...vals); { const raw=max/4, mag=Math.pow(10,Math.floor(Math.log10(raw))), f=raw/mag, nf=f<=1?1:f<=2?2:f<=2.5?2.5:f<=5?5:10; max=nf*mag*4; }
  const y=v=>pt+ih-(v/max)*ih, gw=iw/series.length, bw=Math.min(26,gw*0.26);
  const short=n=>n>=1e6?(Math.round(n/1e5)/10).toLocaleString('fr-FR')+' M':n>=1e3?Math.round(n/1e3).toLocaleString('fr-FR')+' k':String(n);
  let g='';
  for(let i=0;i<=4;i++){ const v=max*i/4, yy=y(v); g+=`<line x1="${pl}" x2="${W-pr}" y1="${yy}" y2="${yy}" class="grid-l"/><text x="${pl-8}" y="${yy+4}" text-anchor="end" class="ax">${short(v)}</text>`; }
  const pts=[];
  series.forEach((s,i)=>{ const cx=pl+gw*i+gw/2, ch=s.cnpsSal+s.cnpsPat+s.impotsSal+s.impotsPat;
    g+=`<rect x="${cx-bw-2}" y="${y(s.brut)}" width="${bw}" height="${pt+ih-y(s.brut)}" rx="3" class="b-brut"><title>${moisLib(s.periode)} — brut ${fmt(s.brut)} FCFA</title></rect>`;
    g+=`<rect x="${cx+2}" y="${y(s.net)}" width="${bw}" height="${pt+ih-y(s.net)}" rx="3" class="b-net"><title>${moisLib(s.periode)} — net ${fmt(s.net)} FCFA</title></rect>`;
    const [mm,yy]=[MOIS[+s.periode.slice(5)-1].slice(0,4)+'.',s.periode.slice(2,4)];
    g+=`<text x="${cx}" y="${H-pb+18}" text-anchor="middle" class="ax">${mm} ${yy}</text>`;
    pts.push([cx,y(ch),ch,s.periode]); });
  g+=`<polyline points="${pts.map(p=>p[0]+','+p[1]).join(' ')}" class="l-ch" fill="none"/>`;
  pts.forEach(p=>g+=`<circle cx="${p[0]}" cy="${p[1]}" r="4" class="d-ch"><title>${moisLib(p[3])} — CNPS + impôts ${fmt(p[2])} FCFA</title></circle>`);
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Évolution des salaires bruts et nets et des charges CNPS et impôts sur 6 mois">${g}</svg>
    <div class="legend"><span><i class="lg-brut"></i>Brut</span><span><i class="lg-net"></i>Net</span><span><i class="lg-ch"></i>CNPS + impôts (sal. + pat.)</span></div></div>`;
}

// ---------- COMPTES ----------
async function renderComptes(){
  const box=$('usersBody'); box.innerHTML='<div class="empty">Chargement…</div>';
  let r; try{ r=await api('GET','/users'); }catch(e){ box.innerHTML=`<div class="empty">${esc(e.message)}</div>`; return; }
  S.users=r.users; S.catalog=r.catalog;
  box.innerHTML=`<div class="card"><div class="tscroll"><table class="btable"><thead><tr><th>Nom</th><th>E-mail</th><th>Rôle</th><th>Droits délégués</th><th>État</th><th>Dernière connexion</th><th></th></tr></thead><tbody>
    ${r.users.map(u=>`<tr><td><span class="nmcell"><span class="av">${esc(initials(u.name))}</span><b>${esc(u.name)}</b></span></td><td>${esc(u.email)}</td>
      <td><span class="badge ${u.role==='admin'?'':'stg'}">${u.role==='admin'?'Administrateur':'Compte simple'}</span></td>
      <td style="font-size:12.5px">${u.role==='admin'?'<span class="muted">Tous</span>':(u.permissions.length?u.permissions.map(p=>esc(r.catalog[p]||p)).join('<br>'):'<span class="muted">Aucun</span>')}</td>
      <td>${u.active?'<span class="st-pill actif"><i></i>Actif</span>':'<span class="st-pill depart"><i></i>Désactivé</span>'}</td>
      <td>${u.lastLoginAt?new Date(u.lastLoginAt).toLocaleString('fr-FR'):'<span class="muted">Jamais</span>'}</td>
      <td><button type="button" class="small" data-uedit="${u.id}">Modifier</button></td></tr>`).join('')}</tbody></table></div></div>
    <div class="card"><h2>Sauvegarde</h2><p class="muted" style="margin:0 0 10px">Télécharge une copie complète de la base (personnel, bulletins, paiements, comptes, journal). Conserve-la en lieu sûr.</p>
      <a class="btnlink" href="/api/admin/backup">Télécharger une sauvegarde</a></div>
    <div class="card"><h2>Reprise de l'ancienne version</h2>
      <p class="muted" style="margin:0 0 10px">Importe le fichier <b>reprise-paie-genius.json</b> : fiches du personnel, informations de l'entreprise et bulletins déjà émis, avec leurs numéros et dates d'origine. Tu peux relancer l'import sans risque de doublons.</p>
      <label class="f">Fichier de reprise (.json)<input type="file" id="lgFile" accept=".json,application/json"></label>
      <label class="chk" style="margin-top:10px"><input type="checkbox" id="lgCo"> Remplacer les informations de l'entreprise déjà saisies</label>
      <div id="lgOut" style="margin-top:10px"></div></div>`;
  $('lgFile').onchange=async e=>{ const f=e.target.files[0]; if(!f) return; let data;
    try{ data=JSON.parse(await f.text()); }catch(x){ $('lgOut').innerHTML='<p class="hint warn">Fichier illisible.</p>'; return; }
    if(data.format!=='genius-paie-artifact'){ $('lgOut').innerHTML='<p class="hint warn">Ce fichier n\'est pas un export de l\'ancienne version.</p>'; return; }
    $('lgOut').innerHTML=`<p style="margin:0 0 8px">Contenu : <b>${(data.persons||[]).length}</b> fiche(s), <b>${(data.bulletins||[]).length}</b> bulletin(s) émis${data.company?', informations de l\'entreprise':''}.</p><button type="button" class="primary" id="lgGo">Importer</button>`;
    $('lgGo').onclick=async()=>{ $('lgGo').disabled=true;
      try{ const r=await api('POST','/admin/import-legacy',{data,overwriteCompany:$('lgCo').checked}); await refresh(true);
        $('lgOut').innerHTML=`<p style="margin:0"><b>Reprise terminée.</b> Personnel : ${r.personsCreated} créée(s), ${r.personsSkipped} déjà présente(s). Bulletins : ${r.bulletinsCreated} repris, ${r.bulletinsSkipped} déjà présent(s). Entreprise : ${r.company?'reprise':'conservée'}.</p>${r.notes.length?`<ul class="perm-ul">${r.notes.map(n=>`<li>${esc(n)}</li>`).join('')}</ul>`:''}`;
        toast('Reprise terminée.'); }
      catch(x){ storeError(x); $('lgGo').disabled=false; } }; };
  box.querySelectorAll('[data-uedit]').forEach(b=>b.onclick=()=>userDialog(r.users.find(u=>u.id===+b.dataset.uedit)));
}
$('btnAddUser').onclick=()=>userDialog(null);
function userDialog(u){
  const isNew=!u; u=u||{name:'',email:'',role:'user',permissions:[],active:true};
  const box=openPanel(`<h3>${isNew?'Nouveau compte':'Modifier le compte'}</h3>
    <form id="uForm" class="grid" novalidate>
      <label class="f full">Nom et prénoms<input name="name" value="${esc(u.name)}" autocomplete="off"></label>
      <label class="f full">E-mail<input name="email" type="email" value="${esc(u.email)}" autocomplete="off"></label>
      <label class="f full">${isNew?'Mot de passe (8 caractères min.)':'Nouveau mot de passe (laisser vide pour ne pas changer)'}<input name="password" type="password" autocomplete="new-password"></label>
      <div class="f full"><span>Rôle</span><div class="toggle" role="group" aria-label="Rôle"><button type="button" data-role="user" aria-pressed="${u.role!=='admin'}">Compte simple</button><button type="button" data-role="admin" aria-pressed="${u.role==='admin'}">Administrateur</button></div></div>
      <div class="f full" id="uPerms" ${u.role==='admin'?'hidden':''}><span>Options réservées à l'admin, autorisées pour ce compte</span>
        <div class="perm-grid">${Object.entries(S.catalog).map(([k,l])=>`<label class="chk"><input type="checkbox" name="perm" value="${k}"${u.permissions.includes(k)?' checked':''}> ${esc(l)}</label>`).join('')}</div></div>
      ${isNew?'':`<label class="chk full"><input type="checkbox" name="active"${u.active?' checked':''}> Compte actif (décocher pour bloquer l'accès)</label>`}
    </form>
    <p class="hint">Les comptes simples préparent et émettent les bulletins, gèrent le personnel et consultent l'historique. La suppression d'un bulletin demande un code envoyé à un administrateur.</p>
    <div class="btns"><button type="button" data-close>Annuler</button><button type="button" class="primary" id="uSave">${isNew?'Créer le compte':'Enregistrer'}</button></div>`);
  let role=u.role;
  box.querySelectorAll('[data-role]').forEach(b=>b.onclick=()=>{ role=b.dataset.role; box.querySelectorAll('[data-role]').forEach(x=>x.setAttribute('aria-pressed',String(x===b))); box.querySelector('#uPerms').hidden=role==='admin'; });
  box.querySelector('#uSave').onclick=async()=>{
    const f=box.querySelector('#uForm'), fd=new FormData(f);
    const body={name:fd.get('name'),email:fd.get('email'),role,permissions:fd.getAll('perm')};
    if(fd.get('password')) body.password=fd.get('password');
    if(!isNew) body.active=!!f.querySelector('[name=active]').checked;
    try{ await api(isNew?'POST':'PUT',isNew?'/users':'/users/'+u.id,body); closePanel(); toast(isNew?'Compte créé.':'Compte mis à jour.');
      if(!isNew&&u.id===S.me.id) await refresh(true); else refresh(true); renderComptes(); }
    catch(e){ storeError(e); }
  };
}

// ---------- JOURNAL ----------
const ACT_LABEL={'auth.login':'Connexion','auth.logout':'Déconnexion','auth.login_failed':'Échec de connexion','setup':'Installation',
  'user.create':'Compte créé','user.update':'Compte modifié','user.password':'Mot de passe modifié',
  'person.create':'Fiche créée','person.update':'Fiche modifiée','person.delete':'Fiche supprimée','person.import':'Import Excel',
  'bulletin.issue':'Bulletin émis','bulletin.delete_request':'Demande de suppression','bulletin.delete':'Bulletin supprimé','bulletin.delete_code_failed':'Code de suppression erroné',
  'company.update':'Entreprise modifiée','payment.update':'Paiement enregistré','payment.delete':'Paiement annulé','admin.backup':'Sauvegarde téléchargée','admin.import_legacy':'Reprise ancienne version'};
const ACT_CLS=a=>a.startsWith('bulletin.delete')||a.endsWith('delete')||a==='auth.login_failed'?'depart':a.startsWith('bulletin')?'actif':a.startsWith('payment')||a.startsWith('company')?'suspendu':'';
let jState={entries:[],done:false};
function renderJournal(){
  if(!$('jUser').dataset.init){ $('jUser').dataset.init='1';
    ['jUser','jAct','jFrom','jTo'].forEach(id=>$(id).onchange=()=>loadJournal(true)); let t; $('jQ').oninput=()=>{ clearTimeout(t); t=setTimeout(()=>loadJournal(true),300); };
    $('jMore').onclick=()=>loadJournal(false); }
  loadJournal(true);
}
async function loadJournal(reset){
  if(reset) jState={entries:[],done:false};
  const qs=new URLSearchParams({limit:'60'});
  if($('jUser').value) qs.set('user',$('jUser').value); if($('jAct').value) qs.set('action',$('jAct').value);
  if($('jQ').value.trim()) qs.set('q',$('jQ').value.trim()); if($('jFrom').value) qs.set('from',$('jFrom').value); if($('jTo').value) qs.set('to',$('jTo').value);
  if(!reset&&jState.entries.length) qs.set('before',jState.entries[jState.entries.length-1].id);
  let r; try{ r=await api('GET','/audit?'+qs); }catch(e){ $('jList').innerHTML=`<div class="empty">${esc(e.message)}</div>`; return; }
  const sel=$('jUser'), cur=sel.value; sel.innerHTML='<option value="">Tous les utilisateurs</option>'+r.users.map(u=>`<option value="${u.id}"${String(u.id)===cur?' selected':''}>${esc(u.name)}</option>`).join('');
  jState.entries=jState.entries.concat(r.entries); jState.done=r.entries.length<60;
  $('jList').innerHTML=jState.entries.length?`<div class="tscroll"><table class="btable"><thead><tr><th>Date et heure</th><th>Utilisateur</th><th>Action</th><th>Détail</th></tr></thead><tbody>
    ${jState.entries.map(x=>`<tr><td class="mono" style="white-space:nowrap">${new Date(x.at).toLocaleString('fr-FR')}</td><td>${x.userName?esc(x.userName):'<span class="muted">—</span>'}</td>
      <td><span class="st-pill ${ACT_CLS(x.action)||'neutral'}"><i></i>${esc(ACT_LABEL[x.action]||x.action)}</span></td><td style="font-size:13px">${esc(x.summary||'')}${x.details&&x.details.champs&&x.details.champs.length?`<div class="muted" style="font-size:11.5px">Champs : ${esc(x.details.champs.join(', '))}</div>`:''}</td></tr>`).join('')}</tbody></table></div>`
    :'<div class="empty">Aucune activité pour ces filtres.</div>';
  $('jMore').hidden=jState.done;
}


// ---------- démarrage ----------
applyTheme(lsGet('gg-theme','light'));
paintLogos();
(async()=>{
  try{ const st=await api('GET','/status');
    if(st.needsSetup) return showAuth(true);
    if(!st.user) return showAuth(false);
    await enterApp(); }
  catch(e){ $('authBox').innerHTML=`<p class="auth-err">${esc(e.message||'Serveur injoignable.')}</p>`; document.body.classList.add('signed-out'); }
})();
if(document.fonts&&document.fonts.ready) document.fonts.ready.then(fit);
})();
