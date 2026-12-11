(()=>{'use strict';
const app=document.documentElement.dataset.hubApp;
const login='https://city-ornano.fr/compte/?next='+ (['fle','fle-hub','fle-preparation','assist'].includes(app)?app:'assist');
const endpoint='https://planning.city-ornano.fr/api/hub/accounts/access';
let checking=null;
function check(){
 if(checking)return checking;
 if(document.documentElement.dataset.hubAccess!=='member')document.documentElement.dataset.hubAccess='checking';
 checking=(async()=>{
   try{
     const response=await fetch(endpoint,{credentials:'include',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
     if(!response.ok)throw Error('session');
     const data=await response.json();
     if(data.authenticated!==true){document.documentElement.dataset.hubAccess='locked';location.replace(login);return false;}
     document.documentElement.dataset.hubAccess='member';return true;
   }catch{
     document.documentElement.dataset.hubAccess='locked';
     const status=document.getElementById('hubGateStatus');
     if(status){const p=status.querySelector('p');if(p)p.textContent='Impossible de vérifier ta session. Réactualise la page ou reviens au Hub.';}
     return false;
   }
 })().finally(()=>{checking=null;});
 return checking;
}
window.CityHubGate={ready:check(),check};
window.addEventListener('pageshow',e=>{if(e.persisted)check();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});
setInterval(()=>{if(!document.hidden)check();},60000);
})();