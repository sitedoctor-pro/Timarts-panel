(()=>{
  window.trackEvent=(name,detail={})=>{
    const payload={event:name,...detail};
    if(Array.isArray(window.dataLayer)) window.dataLayer.push(payload);
    document.dispatchEvent(new CustomEvent('analytics:event',{detail:payload}));
  };
  document.addEventListener('click',e=>{
    const el=e.target.closest('[data-event]');
    if(el) trackEvent(el.dataset.event,{label:el.dataset.eventLabel||el.textContent.trim().slice(0,80)});
    const a=e.target.closest('a[href*="wa.me/"]');
    if(a&&!el) trackEvent('whatsapp_click',{href:a.getAttribute('href')});
  });
})();
