(()=>{
 const KEY='atelier_nasma_wishlist_v1';
 const read=()=>{try{return JSON.parse(localStorage.getItem(KEY)||'[]')}catch{return []}};
 const save=ids=>{localStorage.setItem(KEY,JSON.stringify([...new Set(ids)]));document.dispatchEvent(new CustomEvent('wishlist:change'));};
 const has=id=>read().includes(id);
 const toggle=id=>{const a=read(),was=has(id);was?save(a.filter(x=>x!==id)):save([...a,id]);if(!was){window.trackEvent?.('wishlist_add',{product_id:id});window.UI?.toast(window.UI.page('Ajouté aux favoris','تمت الإضافة إلى المفضلة','Added to wishlist'))}return has(id)};
 window.Wishlist={read,save,has,toggle};
})();
