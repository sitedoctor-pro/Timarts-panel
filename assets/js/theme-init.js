try {
  if (localStorage.getItem('timarts_admin_theme') === 'dark') {
    document.documentElement.setAttribute('data-theme', 'dark');
  }
  if (localStorage.getItem('timarts_admin_sidebar') === 'collapsed') {
    document.documentElement.classList.add('sb-pre-collapsed');
  }
} catch {}
