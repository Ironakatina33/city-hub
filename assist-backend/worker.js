import seed from "./seed.json";
import starter from "./starter-v1.json";
const headers={"content-type":"application/json; charset=utf-8","cache-control":"private, no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer"};
const response=(body,status=200,extra={})=>new Response(JSON.stringify(body),{status,headers:{...headers,...extra}});
const fail=(msg,status=400)=>response({error:msg},status);
const enc=new TextEncoder(),hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,"0")).join("");
const constant=(a,b)=>{if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0};


const schema=["CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY CHECK(id=1),rev INTEGER NOT NULL,data TEXT NOT NULL)","CREATE TABLE IF NOT EXISTS history (rev INTEGER PRIMARY KEY,saved TEXT NOT NULL,data TEXT NOT NULL)","CREATE TABLE IF NOT EXISTS attempts (ip TEXT NOT NULL,bucket INTEGER NOT NULL,n INTEGER NOT NULL,PRIMARY KEY(ip,bucket))","CREATE TABLE IF NOT EXISTS assist_auth (id INTEGER PRIMARY KEY CHECK(id=1),salt TEXT NOT NULL,team_hash TEXT NOT NULL,manager_hash TEXT NOT NULL)","CREATE TABLE IF NOT EXISTS assist_sessions (token_hash TEXT PRIMARY KEY,role TEXT NOT NULL,expires INTEGER NOT NULL)","CREATE TABLE IF NOT EXISTS assist_photos (id TEXT PRIMARY KEY,data TEXT NOT NULL,created INTEGER NOT NULL)","CREATE TRIGGER IF NOT EXISTS snapshot_state BEFORE UPDATE ON state BEGIN INSERT OR IGNORE INTO history(rev,saved,data) VALUES(OLD.rev,datetime('now'),OLD.data); DELETE FROM history WHERE rev < NEW.rev-25; END"];
let ready;
async function ensure(env){if(!ready)ready=env.DB.batch(schema.map(s=>env.DB.prepare(s))).catch(e=>{ready=null;throw e});await ready}
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
async function digest(s){return hex(await crypto.subtle.digest("SHA-256",enc.encode(s)))}
async function derive(s,salt){const key=await crypto.subtle.importKey("raw",enc.encode(s),"PBKDF2",false,["deriveBits"]);return "v2:"+hex(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:enc.encode(salt),iterations:100000},key,256))}
async function matches(s,salt,stored){if(typeof s!=="string"||s.length>128)return false;return constant(stored,stored.startsWith("v2:")?await derive(s,salt):await digest(salt+"."+s.toUpperCase()))}
function rawToken(req){return (req.headers.get("cookie")||"").split(";").map(s=>s.trim()).find(s=>s.startsWith("cityassist_session="))?.slice(19)||""}
async function hubAccess(req,env){
 const ticket=req.headers.get('X-Assist-Ticket')||'';
 if(!/^[a-f0-9]{64}$/.test(ticket))return null;
 const result=await env.HUB_ACCOUNTS.fetch('https://planning.city-ornano.fr/api/hub/accounts/assist-verify',{
  headers:{'X-Assist-Ticket':ticket},redirect:'manual'
 });
 if(result.status===401)return null;
 if(!result.ok)throw Error('City Hub indisponible');
 const access=await result.json();
 if(typeof access.owner!=='boolean'||!/^[a-f0-9]{64}$/.test(access.scope))throw Error('Session invalide');
 return access;
}
async function roleOf(req,env,access){
 if(access.owner)return 'manager';
 const token=rawToken(req);
 if(!/^[a-f0-9]{64}$/.test(token))return '';
 const row=await env.DB.prepare("SELECT expires FROM assist_sessions WHERE token_hash=? AND role='team'")
  .bind(await digest(access.scope+':'+token)).first();
 return row&&row.expires>Date.now()?'team':'';
}
const cookie=(value,age)=>"cityassist_session="+value+"; Path=/assist/api/; Secure; HttpOnly; SameSite=Strict; Max-Age="+age;
async function newTeamSession(env,scope){
 const age=604800,t=random();
 await env.DB.batch([
  env.DB.prepare("DELETE FROM assist_sessions WHERE expires<?").bind(Date.now()),
  env.DB.prepare("INSERT INTO assist_sessions(token_hash,role,expires) VALUES(?,'team',?)")
   .bind(await digest(scope+':'+t),Date.now()+age*1000)
 ]);
 return response({role:'team'},200,{'set-cookie':cookie(t,age)});
}
async function limit(req,env){const ip=await digest(req.headers.get("cf-connecting-ip")||"unknown"),bucket=Math.floor(Date.now()/900000);await env.DB.batch([env.DB.prepare("INSERT INTO attempts(ip,bucket,n) VALUES(?,?,1) ON CONFLICT(ip,bucket) DO UPDATE SET n=n+1").bind(ip,bucket),env.DB.prepare("DELETE FROM attempts WHERE bucket<?").bind(bucket-4)]);let local=(await env.DB.prepare("SELECT n FROM attempts WHERE ip=? AND bucket=?").bind(ip,bucket).first()).n;let total=(await env.DB.prepare("SELECT SUM(n) AS n FROM attempts WHERE bucket=? AND ip NOT LIKE 'question:%'").bind(bucket).first()).n;return local<=8&&total<=30}
async function limitQuestion(req,env){const ip="question:"+await digest(req.headers.get("cf-connecting-ip")||"unknown"),bucket=Math.floor(Date.now()/900000);await env.DB.batch([env.DB.prepare("INSERT INTO attempts(ip,bucket,n) VALUES(?,?,1) ON CONFLICT(ip,bucket) DO UPDATE SET n=n+1").bind(ip,bucket),env.DB.prepare("DELETE FROM attempts WHERE bucket<?").bind(bucket-4)]);let r=await env.DB.prepare("SELECT n FROM attempts WHERE ip=? AND bucket=?").bind(ip,bucket).first();return r.n<=2}
const teamOk=s=>typeof s==="string"&&/^\d{6}$/.test(s)&&!/^([0-9])\1{5}$/.test(s)&&!["123456","654321","012345","123123","112233","121212","123321","000001","010101","111222","123789"].includes(s);

const config=env=>env.DB.prepare("SELECT salt,team_hash FROM assist_auth WHERE id=1").first();
const photoId=s=>typeof s==="string"&&/^[a-f0-9-]{36}$/.test(s);
const imageOk=s=>typeof s==="string"&&s.length<=480000&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s);
async function body(req){let s=await req.text();if(s.length>1700000)throw Error("Contenu trop volumineux (1,7 Mo max).");try{return JSON.parse(s)}catch{throw Error("Requête JSON invalide.")}}
function mergeStarter(data){if(data.starterVersion===1)return null;const fresh=new Map(starter.map(x=>[x.id,x]));const baseline=new Map(seed.docs.map(x=>[x.id,x]));const same=(a,b)=>a&&b&&Object.keys(a).length===Object.keys(b).length&&Object.keys(b).every(k=>JSON.stringify(a[k])===JSON.stringify(b[k]));return {...data,starterVersion:1,docs:data.docs.map(x=>fresh.has(x.id)&&same(x,baseline.get(x.id))?fresh.get(x.id):x)}}
async function read(env){for(let i=0;i<5;i++){let r=await env.DB.prepare("SELECT rev,data FROM state WHERE id=1").first();if(!r){const initial=mergeStarter(seed);await env.DB.prepare("INSERT OR IGNORE INTO state(id,rev,data) VALUES(1,0,?)").bind(JSON.stringify(initial)).run();continue}const data=JSON.parse(r.data),next=mergeStarter(data);if(!next)return {rev:r.rev,data};if(await write(env,r.rev,next))return {rev:r.rev+1,data:next}}throw Error("Initialisation concurrente, réessayer")}
const canSee=(d,role)=>role==="manager"||d.status==="published"&&(role==="team"||d.visibility==="public");
const canSeeBlock=(d,b,role)=>canSee(d,role)&&(role==="manager"||role==="team"||b.protected!==true);
const stub=(d,title)=>({id:d.id,category:d.category,title,type:d.type,keywords:"",code:"",blocks:[],status:d.status,updated:"",note:""});
function publicData(data,role){if(role==="manager")return data;const docs=[];for(const d of data.docs){if(d.status==="trash")continue;if(d.status!=="published"){const original=seed.docs.find(x=>x.id===d.id);if(original)docs.push({...stub(d,original.title),category:original.category,type:original.type,keywords:original.keywords});continue}
if(!canSee(d,role)){docs.push({pinUntil:d.pinUntil,...stub(d,d.visibility==="team"?d.title:"Fiche réservée à l’équipe"),locked:true});continue}
const lockedCode=role!=="team"&&d.protectedCode===true&&!!d.code;
docs.push({pinUntil:d.pinUntil,id:d.id,category:d.category,title:d.title,type:d.type,keywords:d.keywords,code:lockedCode?"":d.code,lockedCode,blocks:d.blocks.map(b=>canSeeBlock(d,b,role)?{kind:b.kind,text:b.text}:{kind:b.kind,text:"",locked:true}),status:d.status,updated:d.updated,note:d.note,visibility:d.visibility||"team",protectedCode:!!d.protectedCode,starter:d.starter===true})}
return{categories:data.categories,docs,questions:[]}}
function canReadPhoto(data,id,role){return role==="manager"||data.docs.some(d=>d.blocks.some(b=>b.kind==="image"&&b.text==="photo:"+id&&canSeeBlock(d,b,role)))}
function valid(d){if(!d||!Array.isArray(d.categories)||!Array.isArray(d.docs)||!Array.isArray(d.questions)||d.categories.length>100||d.docs.length>1000||d.questions.length>1000)return false;let ids=new Set(),did=new Set();for(let c of d.categories){if(typeof c.id!=="string"||ids.has(c.id)||typeof c.name!=="string"||!c.name.trim()||typeof c.icon!=="string")return false;ids.add(c.id)}for(let x of d.docs){if(typeof x.id!=="string"||did.has(x.id)||!ids.has(x.category)||typeof x.title!=="string"||!x.title.trim()||!["guide","checklist","code"].includes(x.type)||!["draft","published","trash"].includes(x.status)||!["keywords","note","code","updated"].every(k=>typeof x[k]==="string")||!Array.isArray(x.blocks)||x.blocks.length>100)return false;did.add(x.id);
if(x.pinUntil!==undefined&&(typeof x.pinUntil!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(x.pinUntil)||!Number.isFinite(Date.parse(x.pinUntil))))return false;
if(x.visibility!==undefined&&!["public","team"].includes(x.visibility))return false;if(x.protectedCode!==undefined&&typeof x.protectedCode!=="boolean")return false;if(!x.blocks.every(b=>["text","steps","checklist","warning","image","link"].includes(b.kind)&&typeof b.text==="string"&&(b.protected===undefined||typeof b.protected==="boolean")))return false;if(x.status==="published"&&!(x.type==="code"?x.code.trim():x.note.trim()||x.blocks.some(b=>b.text.trim())))return false}return d.questions.every(q=>typeof q.id==="string"&&typeof q.text==="string"&&typeof q.created==="string"&&["open","closed"].includes(q.status))}
async function write(env,rev,data){let s=JSON.stringify(data);if(s.length>1500000)throw Error("Base trop volumineuse (1,5 Mo max). Réduire les photos.");let r=await env.DB.prepare("UPDATE state SET data=?,rev=rev+1 WHERE id=1 AND rev=? RETURNING rev").bind(s,rev).first();return !!r}

export default{async fetch(req,env){const u=new URL(req.url);
if(!u.pathname.startsWith("/assist/api/"))return env.ASSETS?env.ASSETS.fetch(req):new Response("Not found",{status:404});
try{const path=u.pathname.slice("/assist/api/".length),method=req.method;
if(!env.DB)return path==="session"?response({configured:false,reason:"Base D1 non liée."}):fail("Base D1 non liée.",503);
if(method!=="GET"&&req.headers.get("origin")!==u.origin)return fail("Origine refusée.",403);
if(method!=="GET"&&!req.headers.get("content-type")?.startsWith("application/json"))return fail("Format JSON requis.",415);
const access=await hubAccess(req,env);
if(!access)return fail("Reconnecte-toi au City Hub.",401);
await ensure(env);
const auth=await config(env),role=await roleOf(req,env,access);
if(path==="session"&&(method==="GET"||method==="POST"))return response({configured:true,setupRequired:false,role,version:"3.0.0"});

if(path==="data-read"&&method==="POST"){let r=await read(env);return response({rev:r.rev,role,data:publicData(r.data,role)})}

if(path==="login"&&method==="POST"){
 if(!auth)return fail("Le PIN équipe doit être défini par un responsable.",409);
 if(!await limit(req,env))return fail("Trop de tentatives. Réessaie dans 15 minutes.",429);
 const {code}=await body(req);
 if(typeof code!=="string"||!/^\d{6}$/.test(code)||!await matches(code,auth.salt,auth.team_hash))return fail("PIN équipe incorrect.",403);
 return newTeamSession(env,access.scope);
}
if(path==="logout"&&method==="POST"){const t=rawToken(req);if(/^[a-f0-9]{64}$/.test(t))await env.DB.prepare("DELETE FROM assist_sessions WHERE token_hash=?").bind(await digest(access.scope+':'+t)).run();return response({ok:true},200,{"set-cookie":cookie("",0)})}
if(!role&&!["questions","photo-read"].includes(path))return fail("Connexion requise.",401);
if(path==="rotate"&&method==="POST"){
 if(!access.owner)return fail("Gestionnaire requis.",403);
 const {team}=await body(req);
 if(!teamOk(team))return fail("Choisis un PIN équipe à 6 chiffres moins évident.");
 const salt=random(),hash=await derive(team,salt);
 await env.DB.batch([
  env.DB.prepare("INSERT INTO assist_auth(id,salt,team_hash,manager_hash) VALUES(1,?,?,'') ON CONFLICT(id) DO UPDATE SET salt=excluded.salt,team_hash=excluded.team_hash,manager_hash=''").bind(salt,hash),
  env.DB.prepare("DELETE FROM assist_sessions")
 ]);
 return response({ok:true});
}

if(path==="data"&&method==="PUT"){if(role!=="manager")return fail("Gestionnaire requis.",403);let b=await body(req);if(!Number.isInteger(b.rev)||!valid(b.data))return fail("Structure invalide.");if(!await write(env,b.rev,b.data))return fail("Une autre modification est intervenue. Ferme l’éditeur, actualise puis réessaie.",409);return response({rev:b.rev+1,data:b.data})}
if(path==="questions"&&method==="POST"){if(!role&&!await limitQuestion(req,env))return fail("Trop de propositions. Réessaie dans 15 minutes.",429);let b=await body(req),t=typeof b.text==="string"?b.text.trim():"";if(!t||t.length>1500)return fail("Question : 1 à 1500 caractères.");for(let i=0;i<4;i++){let r=await read(env);if(r.data.questions.length>=1000)return fail("Limite de questions atteinte.",409);r.data.questions.push({id:crypto.randomUUID(),text:t,status:"open",created:new Date().toISOString()});if(await write(env,r.rev,r.data))return response({ok:true})}return fail("Modification concurrente. Réessaie.",409)}
if(path==="photo"&&method==="POST"){if(role!=="manager")return fail("Gestionnaire requis.",403);let b=await body(req);if(!imageOk(b.data))return fail("Photo invalide (PNG/JPEG/WebP, 350 Ko max).");let id=crypto.randomUUID();await env.DB.prepare("INSERT INTO assist_photos(id,data,created) VALUES(?,?,?)").bind(id,b.data,Date.now()).run();return response({id})}
if(path==="photo-read"&&method==="POST"){let b=await body(req);if(!photoId(b.id))return fail("Photo invalide.");if(role!=="manager"){let r=await read(env);if(!canReadPhoto(r.data,b.id,role))return fail("Photo non accessible.",403)}let row=await env.DB.prepare("SELECT data FROM assist_photos WHERE id=?").bind(b.id).first();return row?response({data:row.data}):fail("Photo introuvable.",404)}
if(path==="history"&&method==="POST"){if(role!=="manager")return fail("Gestionnaire requis.",403);let b=await body(req),id=b.id,rows=await env.DB.prepare("SELECT h.saved,j.value AS doc FROM history h,json_each(h.data,'$.docs') j WHERE json_extract(j.value,'$.id')=? ORDER BY h.rev DESC LIMIT 25").bind(id).all(),items=[],last="";for(let row of rows.results){let d=JSON.parse(row.doc);if(!d)continue;let str=JSON.stringify(d);if(last===str)continue;last=str;items.push({saved:row.saved,doc:d})}return response({items})}
return fail("Route inconnue.",404)}catch(e){const msg=String(e?.message||"");return fail(msg.startsWith("Contenu trop volumineux")||msg.startsWith("Requête JSON invalide")||msg.startsWith("Base trop volumineuse")?msg:"Erreur du service partagé.",500)}}};
