(()=>{
'use strict';
const root=document.querySelector('[data-product-id]');if(!root)return;
const lang=document.documentElement.lang||'fr',id=root.dataset.productId;
let initialized=false;
const TXT={fr:{missing:'Œuvre introuvable',unavailable:'Cette référence n’est pas disponible.',from:'À partir de',stock:'Disponible à la commande · Réf. ',size:'Format',frame:'Cadre'},ar:{missing:'اللوحة غير موجودة',unavailable:'هذا المرجع غير متوفر.',from:'ابتداءً من',stock:'متوفر للطلب · المرجع ',size:'المقاس',frame:'الإطار'},en:{missing:'Artwork not found',unavailable:'This reference is unavailable.',from:'From',stock:'Available to order · Ref. ',size:'Size',frame:'Frame'}}[lang];
function init(){
 if(initialized)return;const p=getProduct?.(id);if(!p){root.innerHTML=`<div class="container empty-state"><h1>${TXT.missing}</h1><p>${TXT.unavailable}</p></div>`;initialized=true;return}
 initialized=true;const L=p.locale[lang];window.trackEvent?.('view_item',{product_id:id,value:p.basePrice,currency:'MAD'});
 // Hydrate the static SEO page with live Supabase product data before interactions.
 const info=root.querySelector('.product-info');
 if(info){const eye=info.querySelector('.eyebrow'),h1=info.querySelector('h1'),lead=info.querySelector('.lead'),stock=info.querySelector('.stock');if(eye)eye.textContent=L.category||p.category||'';if(h1)h1.textContent=L.name;if(lead)lead.textContent=L.short||'';if(stock)stock.textContent=TXT.stock+(p.sku||id);const d=info.querySelector('.accordions details:first-child p');if(d)d.textContent=L.long||L.short||''}
 const currentCrumb=root.querySelector('.crumbs [aria-current="page"]');if(currentCrumb)currentCrumb.textContent=L.name;
 let qty=1,imgIndex=0,touchX=null;
 const main=root.querySelector('[data-main-image]'),thumbBox=root.querySelector('.thumbs'),imgs=(p.images||[]).filter(Boolean);
 if(thumbBox&&imgs.length){thumbBox.innerHTML=imgs.map((src,i)=>`<button type="button" class="${i===0?'active':''}" data-thumb aria-label="${UI.esc(L.name)}"><img src="${UI.esc(src)}" width="120" height="150" alt=""></button>`).join('')}
 const thumbs=[...root.querySelectorAll('[data-thumb]')];
 const setImage=i=>{if(!imgs.length||!main)return;imgIndex=(i+imgs.length)%imgs.length;main.src=imgs[imgIndex];main.alt=L.name;thumbs.forEach((x,j)=>x.classList.toggle('active',j===imgIndex))};
 if(imgs.length)setImage(0);thumbs.forEach((b,i)=>b.addEventListener('click',()=>setImage(i)));
 main?.addEventListener('touchstart',e=>{touchX=e.changedTouches[0].clientX},{passive:true});main?.addEventListener('touchend',e=>{if(touchX==null)return;const dx=e.changedTouches[0].clientX-touchX;if(Math.abs(dx)>40)setImage(imgIndex+(dx<0?1:-1));touchX=null},{passive:true});
 root.querySelectorAll('.variant').forEach(x=>x.remove());
 const price=()=>Number(p.basePrice);
 const oldPrice=()=>(p.compareAt&&p.compareAt>p.basePrice)?Number(p.compareAt):Number(p.basePrice);
 const sync=()=>{const current=price(),compare=oldPrice();root.querySelectorAll('.price').forEach(box=>{box.innerHTML=`<span>${TXT.from}</span>${compare>current?`<span class="price-inline price-stack"><span class="price-old">${UI.money(compare)}</span><strong class="price-new" data-live-price data-money>${UI.money(current)}</strong></span>`:`<strong data-live-price data-money>${UI.money(current)}</strong>`}`});root.querySelectorAll('[data-qty-value]').forEach(x=>x.value=qty)};
 root.querySelectorAll('[data-qty-minus]').forEach(b=>b.addEventListener('click',()=>{qty=Math.max(1,qty-1);sync()}));root.querySelectorAll('[data-qty-plus]').forEach(b=>b.addEventListener('click',()=>{qty=Math.min(9,qty+1);sync()}));
 const add=()=>{Cart.add({productId:id,qty});UI.toast(UI.T.added)};root.querySelectorAll('[data-product-add]').forEach(b=>b.addEventListener('click',add));root.querySelectorAll('[data-buy-now]').forEach(b=>b.addEventListener('click',()=>{add();location.href=sitePath(lang==='fr'?'/checkout.html':lang==='ar'?'/ar/checkout.html':'/en/checkout.html')}));
 const wish=root.querySelector('[data-product-wish]');if(wish){const s=()=>wish.classList.toggle('active',Wishlist.has(id));s();wish.addEventListener('click',()=>{Wishlist.toggle(id);s()})}
 try{const k='mbart_recent_v1',a=JSON.parse(localStorage.getItem(k)||'[]').filter(x=>x!==id),recent=a.map(getProduct).filter(Boolean).slice(0,4);localStorage.setItem(k,JSON.stringify([id,...a].slice(0,5)));const g=document.querySelector('[data-recent-grid]');if(g){g.innerHTML=recent.map(x=>`<article class="product-card"><div class="product-media"><a href="${productUrl(x,lang)}"><img src="${x.images[0]}" width="720" height="900" loading="lazy" alt="${UI.esc(x.locale[lang].name)}"></a></div><div class="product-meta"><h3><a href="${productUrl(x,lang)}">${UI.esc(x.locale[lang].name)}</a></h3>${x.compareAt&&x.compareAt>x.basePrice?`<div class="price-inline"><span class="price-old">${UI.money(x.compareAt)}</span><strong class="price-new">${UI.money(x.basePrice)}</strong></div>`:`<strong>${UI.money(x.basePrice)}</strong>`}</div></article>`).join('');g.closest('section').hidden=!recent.length}}catch{}
 sync();
}
if(window.MBBackend?.ready?.()){
 document.addEventListener('products:loaded',init,{once:true});
 setTimeout(init,3500);
}else init();
})();
