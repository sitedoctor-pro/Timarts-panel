(()=>{
'use strict';
const LAST='mbart_last_order_v1';
const normPhone=v=>{let s=String(v||'').replace(/[\s.()-]/g,'');if(/^0[67]\d{8}$/.test(s))return '+212'+s.slice(1);if(/^212[67]\d{8}$/.test(s))return '+'+s;return s};
const validPhone=v=>/^\+?212[67]\d{8}$/.test(normPhone(v));
function itemPayload(i){const p=getProduct(i.productId);return {product_key:i.productId,quantity:Number(i.qty)||1,client_unit_price:Cart.linePrice(i),name:p?.locale?.[document.documentElement.lang||'fr']?.name||i.productId,options:{}}}
async function submit({customer,items,promo=''}){if(!items?.length)throw new Error('empty_cart');if(!window.MBBackend?.ready?.())throw new Error('SUPABASE_NOT_CONFIGURED');const order=await MBBackend.submitOrder({p_customer_name:customer.name,p_phone:normPhone(customer.phone),p_email:customer.email||null,p_city:customer.city,p_address:customer.address||null,p_district:customer.district||null,p_note:customer.note||null,p_language:document.documentElement.lang||'fr',p_coupon_code:promo||null,p_items:items.map(itemPayload),p_visitor_id:MBBackend.visitor(),p_session_id:MBBackend.session()});
 try{localStorage.setItem(LAST,JSON.stringify(order))}catch{};window.trackEvent?.('purchase',{order_id:order.order_number||order.id,value:Number(order.total_amount||0),currency:'MAD'});return order}
const last=()=>{try{const order=JSON.parse(localStorage.getItem(LAST)||'null');return order?.offline?null:order}catch{return null}};
window.OrderService={submit,last,normPhone,validPhone,itemPayload};
})();
