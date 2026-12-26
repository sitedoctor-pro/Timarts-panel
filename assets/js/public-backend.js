(()=>{
'use strict';
const cfg=window.MB_ART_SUPABASE||{};
const ready=()=>/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(cfg.url||'') && cfg.anonKey && !/YOUR_|CHANGE_ME/i.test(cfg.anonKey);
const headers=()=>({'apikey':cfg.anonKey,'Authorization':`Bearer ${cfg.anonKey}`,'Content-Type':'application/json','Accept':'application/json'});
async function request(path,{method='GET',body,keepalive=false,prefer}={}){
 if(!ready())throw Object.assign(new Error('SUPABASE_NOT_CONFIGURED'),{code:'SUPABASE_NOT_CONFIGURED'});
 const h=headers(); if(prefer)h.Prefer=prefer;
 const res=await fetch(cfg.url+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body),keepalive});
 const text=await res.text();let data=null;try{data=text?JSON.parse(text):null}catch{data=text}
 if(!res.ok){const err=new Error(data?.message||data?.error_description||data?.error||`HTTP ${res.status}`);err.status=res.status;err.data=data;throw err}
 return {data,response:res};
}
const rpc=(name,body={},opts={})=>request('/rest/v1/rpc/'+name,{method:'POST',body,...opts});
const rest=(path,opts={})=>request('/rest/v1/'+path,opts);
function relUrl(u){if(!u)return '';if(/^(?:https?:)?\/\//i.test(u)||u.startsWith('data:'))return u;return window.sitePath?sitePath(u):u}
async function fetchProducts(){const {data}=await rest('products?select=*,product_images(*)&status=eq.active&order=featured.desc,created_at.desc');return (Array.isArray(data)?data:[]).map(row=>({...row,main_image_url:relUrl(row.main_image_url),product_images:(row.product_images||[]).sort((a,b)=>(a.sort_order||0)-(b.sort_order||0)).map(x=>({...x,image_url:relUrl(x.image_url)}))}))}
async function validateCoupon(code,items){const {data}=await rpc('validate_coupon',{p_code:String(code||'').trim(),p_items:items||[]});return data}
async function submitOrder(payload){const {data}=await rpc('submit_order',payload);return data}
async function submitReview(payload){const {data}=await rpc('submit_review',payload);return data}
async function subscribeNewsletter(email,language='fr',source='website'){const {data}=await rpc('subscribe_newsletter',{p_email:String(email||'').trim(),p_language:language,p_source:source});return data}
async function submitMessage(payload){const {data}=await rpc('submit_message',payload);return data}
async function fetchReviews(language='fr',limit=12,offset=0){const {data}=await rpc('public_reviews',{p_language:language,p_limit:limit,p_offset:offset});return data||{rows:[],total:0}}
function uuid(){return crypto.randomUUID?crypto.randomUUID():'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0,v=c==='x'?r:(r&3|8);return v.toString(16)})}
const LS_VIS='mbart_visitor_id_v1',SS_SES='mbart_session_id_v1';
function visitor(){let v='';try{v=localStorage.getItem(LS_VIS)||''}catch{}if(!v){v=uuid();try{localStorage.setItem(LS_VIS,v)}catch{}}return v}
function session(){let v='';try{v=sessionStorage.getItem(SS_SES)||''}catch{}if(!v){v=uuid();try{sessionStorage.setItem(SS_SES,v)}catch{}}return v}
async function initAnalytics(){if(!ready())return;const lang=document.documentElement.lang||'fr',u=new URL(location.href),sid=session(),vid=visitor(),page=location.pathname||'/';let sent=false;try{sent=sessionStorage.getItem('mbart_session_sent_v1')==='1'}catch{}
 try{if(!sent){await rpc('track_session',{p_visitor_id:vid,p_session_id:sid,p_language:lang,p_landing_page:page,p_referrer:document.referrer||null,p_utm_source:u.searchParams.get('utm_source'),p_utm_medium:u.searchParams.get('utm_medium'),p_utm_campaign:u.searchParams.get('utm_campaign'),p_device_type:innerWidth<768?'mobile':innerWidth<1024?'tablet':'desktop',p_browser:navigator.userAgent.slice(0,180)});try{sessionStorage.setItem('mbart_session_sent_v1','1')}catch{}}
 await rpc('track_page_view',{p_visitor_id:vid,p_session_id:sid,p_page_path:page,p_page_title:document.title,p_language:lang,p_referrer:document.referrer||null});}catch(e){console.warn('[MB.ART analytics]',e.message)}
}
function track(name,detail={}){if(!ready())return;rpc('track_event',{p_visitor_id:visitor(),p_session_id:session(),p_event_name:String(name||'event').slice(0,80),p_page_path:location.pathname||'/',p_section_id:null,p_language:document.documentElement.lang||'fr',p_data:detail||{}},{keepalive:true}).catch(()=>{})}
document.addEventListener('analytics:event',e=>track(e.detail?.event||'event',e.detail||{}));
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initAnalytics,{once:true});else initAnalytics();
window.MBBackend={ready,request,rest,rpc,fetchProducts,validateCoupon,submitOrder,submitReview,subscribeNewsletter,submitMessage,fetchReviews,visitor,session,track};
})();
