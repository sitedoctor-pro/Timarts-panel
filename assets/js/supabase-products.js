(()=>{
'use strict';
function imgUrl(v){if(!v)return '';if(/^(?:https?:)?\/\//i.test(v)||v.startsWith('data:'))return v;return sitePath(v)}
function mapRow(r){const secondary=(r.product_images||[]).map(x=>x.image_url).filter(Boolean);const imgs=[r.main_image_url,...secondary].filter(Boolean).map(imgUrl);return {
 id:r.legacy_key||r.slug||r.id,dbId:r.id,dynamic:true,sku:r.sku||'',category:r.category||'art',basePrice:Number(r.price_new||0),compareAt:Number(r.price_old||0),orientation:r.orientation||'portrait',palette:Array.isArray(r.palette)?r.palette:[],stock:Number(r.stock_qty??1)>0,featured:!!r.featured,new:!!r.is_new,
 slug:{fr:r.slug_fr||r.slug||r.id,en:r.slug_en||r.slug||r.id,ar:r.slug_ar||r.slug||r.id},
 locale:{fr:{name:r.name_fr||'',category:r.category_fr||r.category||'',short:r.short_description_fr||'',long:r.description_fr||''},ar:{name:r.name_ar||'',category:r.category_ar||r.category||'',short:r.short_description_ar||'',long:r.description_ar||''},en:{name:r.name_en||'',category:r.category_en||r.category||'',short:r.short_description_en||'',long:r.description_en||''}},
 sizes:[],frames:[],images:imgs,related:Array.isArray(r.related_keys)?r.related_keys:[],status:r.status
 }}
window.productUrl=function(p,lang=document.documentElement.lang||'fr'){const base=lang==='fr'?'/product.html':lang==='ar'?'/ar/product.html':'/en/product.html';return sitePath(`${base}?id=${encodeURIComponent(p.dbId||p.id)}`)};
function publish(rows){window.PRODUCTS=(rows||[]).map(mapRow);window.getProduct=id=>window.PRODUCTS.find(p=>p.id===id||p.dbId===id);window.getProductBySlug=(slug,lang='fr')=>window.PRODUCTS.find(p=>p.slug?.[lang]===slug||p.id===slug);document.dispatchEvent(new CustomEvent('products:loaded',{detail:{count:window.PRODUCTS.length}}));}
async function sync(){if(!window.MBBackend?.ready?.()){publish([]);return}try{const rows=await MBBackend.fetchProducts();publish(Array.isArray(rows)?rows:[])}catch(e){console.warn('[MB.ART products] Supabase:',e.message);publish([])}}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',sync,{once:true});else sync();
})();
