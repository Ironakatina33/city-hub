(()=>{'use strict';
const app=document.documentElement.dataset.hubApp;
const login='https://city-ornano.fr/compte/?next='+ (app==='fle'?'fle':'assist');
const endpoint='https://planning.city-ornano.fr/api/hub/accounts/access';
let checking=null;
function check(){
 if(checking)return checking;
 document.documentElement.dataset.hubAccess='checking';
 checking=(async()=>{
   try{
     const response=await fetch(endpoint,{credentials:'include',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
     if(!response.ok)throw Error('session');
     const data=await response.json();
     if(data.authenticated!==true){document.documentElement.dataset.hubAccess='locked';location.replace(login);return false;}
     document.documentElement.dataset.hubAccess='member';return true;
   }catch{
     document.documentElement.dataset.hubAccess='locked';
     location.replace(login);return false;
   }
 })().finally(()=>{checking=null;});
 return checking;
}
window.CityHubGate={ready:check(),check};
window.addEventListener('pageshow',e=>{if(e.persisted)check();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});
setInterval(()=>{if(!document.hidden)check();},60000);
})();