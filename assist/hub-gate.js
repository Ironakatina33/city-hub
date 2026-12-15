(()=>{
 'use strict';
 const login='https://city-ornano.fr/compte/?next=assist';
 const endpoint='https://planning.city-ornano.fr/api/hub/accounts/assist-ticket';
 const root=document.documentElement;
 let pending=null,access=null,renew=0;
 function check(){
  if(pending)return pending;
  pending=(async()=>{
   try{
    const r=await fetch(endpoint,{credentials:'include',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
    if(!r.ok)throw Error();
    const next=await r.json();
    if(next.authenticated!==true){root.dataset.hubAccess='locked';location.replace(login);return false}
    if(!next.ticket||!next.scope)throw Error();
    if(access&&(next.scope!==access.scope||next.owner!==access.owner)){
     root.dataset.hubAccess='locked';location.reload();return false;
    }
    access=next;renew=Date.now()+60000;root.dataset.hubAccess='member';return true;
   }catch{
    renew=0;root.dataset.hubAccess='locked';
    const p=document.querySelector('#hubGateStatus p');
    if(p)p.textContent='Session City Hub indisponible. Actualise la page pour réessayer.';
    return false;
   }
  })().finally(()=>{pending=null});
  return pending;
 }
 async function ticket(){
  if((pending||Date.now()>=renew)&&!await check())throw Error('Connexion City Hub requise.');
  return access.ticket;
 }
  async function draftKey() {
    if (!access?.owner || root.dataset.hubAccess !== 'member') throw Error('Session requise');
    const {scope}=access;
    if (!scope) throw Error("Session requise");
    const bytes = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode("assist6:" + scope),
    );
    return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, [
      "encrypt",
      "decrypt",
    ]);
  }
 window.CityHubGate={ready:check(),check,ticket,draftKey};
 window.addEventListener('pageshow',e=>{if(e.persisted){root.dataset.hubAccess='checking';check()}});
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden){root.dataset.hubAccess='checking';renew=0}
  else check();
 });
 window.addEventListener('focus',check);
 setInterval(()=>{if(!document.hidden)check()},60000);
})();
