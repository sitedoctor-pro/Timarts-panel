(()=>{
'use strict';
const root=document.querySelector('[data-confirmation]');if(!root)return;
const lang=document.documentElement.lang||'fr',o=OrderService.last(),requested=new URLSearchParams(location.search).get('order');
const orderKey=o?(o.order_number||o.id):'';
if(!o||(requested&&requested!==orderKey&&requested!==o.id)){
 root.innerHTML=`<h1>${lang==='fr'?'Commande introuvable':lang==='ar'?'لم نعثر على الطلب':'Order not found'}</h1><p>${lang==='fr'?'Aucune commande récente n’est enregistrée sur cet appareil.':lang==='ar'?'لا يوجد طلب حديث محفوظ على هذا الجهاز.':'No recent order is saved on this device.'}</p>`;return;
}
const customerName=o.customer_name||o.customer?.name||'';
const cityValue=o.city||o.customer?.city||'—';
const total=Number(o.total_amount??o.total??0);
root.querySelector('[data-order-id]').textContent=orderKey;
root.querySelector('[data-customer-first]').textContent=customerName.split(/\s+/)[0]||'';
root.querySelector('[data-order-total]').textContent=UI.money(total);
const items=Array.isArray(o.items)?o.items:[];
const list=root.querySelector('[data-order-items]');
list.innerHTML=items.map(i=>{
 const productKey=i.product_key||i.productId||'',p=getProduct?.(productKey);
 const name=i.product_name||p?.locale?.[lang]?.name||productKey;
 const qty=Number(i.quantity??i.qty??1),unit=Number(i.unit_price??i.unitPrice??0);
 return `<div><span>${UI.esc(name)} × ${qty}</span><strong>${UI.money(unit*qty)}</strong></div>`;
}).join('');
const city=root.querySelector('[data-order-city]');if(city)city.textContent=cityValue;
const wa=root.querySelector('[data-order-wa]');if(wa){const txt=lang==='ar'?`مرحباً، أحتاج مساعدة بخصوص الطلب ${orderKey}.`:lang==='fr'?`Bonjour, j’ai besoin d’aide concernant la commande ${orderKey}.`:`Hello, I need help with order ${orderKey}.`;wa.href=`https://wa.me/${SITE_CONFIG.whatsapp}?text=${encodeURIComponent(txt)}`}
})();
