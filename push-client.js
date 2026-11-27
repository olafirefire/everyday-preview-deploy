(()=>{'use strict';
const API='https://everyday-notifications-pilot.onrender.com';
const KEY='everyday-push-device-v1',PENDING='everyday-push-pending';
let connected=false,syncing=false,revision=0,retryDelay=3000,timer=null;
function msg(message){window.dispatchEvent(new CustomEvent('everyday:push-status',{detail:{message,connected}}))}
function decode(s){const raw=atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4));return Uint8Array.from(raw,c=>c.charCodeAt(0))}
function credentials(){
 let value;try{value=JSON.parse(localStorage.getItem(KEY)||'null')}catch{}
 if(value?.id&&value?.token)return value;
 const bytes=crypto.getRandomValues(new Uint8Array(32));
 value={id:crypto.randomUUID(),token:btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,'')};
 localStorage.setItem(KEY,JSON.stringify(value));return value;
}
async function call(route,data=null,needsAuth=false,method=null){
 const headers={'content-type':'application/json'};
 if(needsAuth){const c=credentials();headers['x-device-id']=c.id;headers['x-device-token']=c.token}
 const verb=method||(data===null?'GET':'POST');
 const response=await fetch(API+route,{
  method:verb,headers,body:data===null?undefined:JSON.stringify(data),
  signal:AbortSignal.timeout(20000),cache:'no-store'
 });
 const body=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(body.error||'Notification service unavailable');
 return body;
}
function queueSync(delay=250){
 if(timer!==null)return;
 timer=window.setTimeout(()=>{timer=null;void syncAll()},delay);
}
function markPending(){
 revision++;
 localStorage.setItem(PENDING,'1');
 if(connected)queueSync();
}
async function syncAll(){
 if(!connected||syncing||!navigator.onLine)return false;
 syncing=true;
 const atStart=revision;let failed=false;
 try{
  const get=window.everydayPushRecords;
  if(typeof get!=='function')throw Error('Reminder records are not ready');
  const rows=get();
  if(!Array.isArray(rows))throw Error('Invalid reminder list');
  for(const record of rows){
   const future=(record.alerts||[]).filter(t=>Date.parse(t)>Date.now()+30000).slice(0,6);
   await call('/api/jobs',{itemId:record.id,alerts:record.status==='active'?future:[]},true);
  }
  if(revision===atStart){localStorage.removeItem(PENDING);msg('Reminders synchronized')}
  else localStorage.setItem(PENDING,'1');
  retryDelay=3000;
  return true;
 }catch(error){
  failed=true;
  localStorage.setItem(PENDING,'1');
  msg('Saved on this device; background reminders await connection');
  console.warn('Everyday reminder sync deferred:',error.message);
  return false;
 }finally{
  syncing=false;
  if(failed){
   queueSync(retryDelay);
   retryDelay=Math.min(retryDelay*2,60000);
  }else if(revision!==atStart){
   queueSync(150); // Do not lose edits that arrived during a long sync.
  }
 }
}
async function registerDevice(reg){
 const response=await call('/api/key');
 if(!response.publicKey)throw Error('Push service is not yet configured');
 let subscription=await reg.pushManager.getSubscription();
 if(!subscription)subscription=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:decode(response.publicKey)});
 const cred=credentials();
 await call('/api/device',{id:cred.id,token:cred.token,subscription:subscription.toJSON()});
 connected=true;
 msg('Background alerts connected');
 await syncAll();
}
async function enable(){
 if(!('PushManager' in window)||!('serviceWorker' in navigator)||!('Notification' in window)){msg('This device does not support background alerts');return false}
 try{
  const perm=Notification.permission==='default'?await Notification.requestPermission():Notification.permission;
  if(perm!=='granted'){msg('Notification permission was not granted');return false}
  await registerDevice(await navigator.serviceWorker.ready);
  try{await call('/api/test',{},true);msg('Test notification requested')}catch{msg('Connected, but the test push was unsuccessful')}
  return true;
 }catch(error){
  connected=false;msg('Background alerts are not available on this device');
  console.warn('Everyday push registration:',error.message);return false;
 }
}
async function restore(){
 if(!('Notification' in window)||Notification.permission!=='granted'||!('PushManager' in window)||!localStorage.getItem(KEY))return false;
 try{
  const reg=await navigator.serviceWorker.ready;
  const subscription=await reg.pushManager.getSubscription();
  if(!subscription)return false;
  const cred=credentials();
  await call('/api/device',{id:cred.id,token:cred.token,subscription:subscription.toJSON()});
  connected=true;msg('Background alerts connected');await syncAll();return true;
 }catch(error){connected=false;msg('Background push connection unavailable');return false}
}
async function disable(){
 if(!localStorage.getItem(KEY)){connected=false;return true}
 try{
  await call('/api/device',null,true,'DELETE');
  if('serviceWorker' in navigator){
   const reg=await navigator.serviceWorker.ready;
   const subscription=await reg.pushManager?.getSubscription();
   if(subscription)await subscription.unsubscribe();
  }
  localStorage.removeItem(KEY);localStorage.removeItem(PENDING);
  connected=false;msg('Background alerts disconnected');return true;
 }catch(error){msg('Unable to disconnect background alerts; retry online');return false}
}
window.EverydayPush={
 enable,syncAll,disable,
 test:()=>call('/api/test',{},true),
 get connected(){return connected}
};
window.addEventListener('everyday:records-changed',markPending);
window.addEventListener('online',()=>{void restore().then(ok=>{if(!ok&&connected)queueSync()})});
window.addEventListener('focus',()=>{if(localStorage.getItem(PENDING)){if(connected)queueSync();else void restore()}});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&localStorage.getItem(PENDING)){if(connected)queueSync();else void restore()}});
document.addEventListener('DOMContentLoaded',()=>{void restore()});
window.setInterval(()=>{if(localStorage.getItem(PENDING)){if(connected)queueSync();else if(navigator.onLine)void restore()}},60000);
})();
