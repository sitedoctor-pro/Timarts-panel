window.PRODUCTS = [];
window.getProduct = id => window.PRODUCTS.find(p => p.id === id || p.dbId === id);
window.getProductBySlug = (slug, lang = 'fr') => window.PRODUCTS.find(p => p.slug?.[lang] === slug || p.id === slug);
