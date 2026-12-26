// Resolve project-root paths on normal hosting AND when opening HTML files directly.
window.sitePath = function(path){
  const root = document.documentElement.dataset.root || './';
  if (!path) return root;
  if (/^(?:[a-z]+:)?\/\//i.test(path) || path.startsWith('mailto:') || path.startsWith('tel:') || path.startsWith('#')) return path;
  if (path === '/') return root + 'index.html';
  if (path.startsWith('/')) return root + path.slice(1);
  return path;
};

window.SITE_CONFIG = {
  brand: 'MB.ART',
  statement: {
    fr: 'Des œuvres murales contemporaines pensées pour donner du caractère aux espaces marocains.',
    ar: 'لوحات جدارية معاصرة تمنح المساحات المغربية شخصية وهوية بصرية مميزة.',
    en: 'Contemporary wall art created to give Moroccan interiors a distinctive visual identity.'
  },
  phone: '+212 645 065 224',
  whatsapp: '212645065224',
  email: '',
  instagram: 'https://www.instagram.com/mbarektimari/',
  facebook: '',
  tiktok: '',
  pinterest: '',
  city: {fr:'Maroc', ar:'المغرب', en:'Morocco'},
  deliveryFee: 35,
  freeDeliveryThreshold: 799,
  currency: 'MAD',
  businessHours: {fr:'Lun–Sam · 09:00–19:00', ar:'الإثنين–السبت · 09:00–19:00', en:'Mon–Sat · 09:00–19:00'},
  orderConfirmation: {fr:'Merci, votre commande a bien été enregistrée.', ar:'شكراً، تم تسجيل طلبك بنجاح.', en:'Thanks, your order has been received.'},
  cities: ['Casablanca','Rabat','Salé','Marrakech','Fès','Tanger','Agadir','Meknès','Kénitra','Tétouan','Oujda','El Jadida','Mohammedia','Béni Mellal','Safi','Nador','Khouribga','Settat','Ifrane','Essaouira'],
  demo: false
};
