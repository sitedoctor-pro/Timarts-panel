(() => {
  'use strict';

  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const db = window.MegaDB;

  const THEME_KEY = 'timarts_admin_theme';
  const SIDEBAR_KEY = 'timarts_admin_sidebar';

  function refreshIcons() {
    try {
      window.lucide?.createIcons({ attrs: { 'stroke-width': 1.75 } });
    } catch {}
  }

  function money(v) {
    return new Intl.NumberFormat('fr-MA', { maximumFractionDigits: 2 }).format(Number(v || 0)) + ' MAD';
  }

  function fmtDate(v, withTime = true) {
    if (!v) return '-';
    const d = new Date(v);
    if (isNaN(d)) return '-';
    return new Intl.DateTimeFormat(
      'fr-MA',
      withTime
        ? { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
        : { day: '2-digit', month: 'short', year: 'numeric' }
    ).format(d);
  }

  function initials(n = '') {
    return (
      n
        .trim()
        .split(/\s+/)
        .map((x) => x[0])
        .slice(0, 2)
        .join('')
        .toUpperCase() || '?'
    );
  }

  function escapeHtml(s = '') {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  const labels = {
    new: 'Nouveau',
    confirmed: 'Confirmé',
    processing: 'En préparation',
    shipped: 'Expédié',
    delivered: 'Livré',
    cancelled: 'Annulé',
    returned: 'Retourné',
    pending: 'En attente',
    approved: 'Approuvé',
    rejected: 'Rejeté'
  };

  function statusLabel(s) {
    return labels[s] || s;
  }

  function cssStatus(s) {
    return s === 'shipped' ? 'shipping' : s;
  }

  function toast(msg, type = 'ok') {
    let st = $('.toast-stack');
    if (!st) {
      st = document.createElement('div');
      st.className = 'toast-stack';
      st.setAttribute('aria-live', 'polite');
      document.body.append(st);
    }
    const t = document.createElement('div');
    t.className = 'toast ' + (type === 'error' ? 'error' : type === 'info' ? 'info' : '');
    const iconName = type === 'error' ? 'alert-circle' : type === 'info' ? 'info' : 'check-circle-2';
    t.innerHTML = `<i data-lucide="${iconName}" aria-hidden="true"></i><span>${escapeHtml(msg)}</span>`;
    st.append(t);
    refreshIcons();
    setTimeout(() => {
      t.classList.add('leaving');
      setTimeout(() => t.remove(), 220);
    }, 3400);
  }

  // Accessible Confirmation Dialog (replaces window.confirm)
  let confirmDialog = null;
  function adminConfirm({ title = 'Confirmation', message = '', confirmLabel = 'Confirmer', danger = true } = {}) {
    return new Promise((resolve) => {
      if (!confirmDialog) {
        confirmDialog = document.createElement('dialog');
        confirmDialog.className = 'admin-dialog';
        confirmDialog.innerHTML = `
          <div class="confirm-body">
            <h2 data-cf-title></h2>
            <p data-cf-msg></p>
          </div>
          <div class="confirm-actions">
            <button type="button" class="btn btn-secondary btn-sm" data-cf-cancel>Annuler</button>
            <button type="button" class="btn btn-sm" data-cf-ok></button>
          </div>
        `;
        document.body.append(confirmDialog);
      }

      confirmDialog.querySelector('[data-cf-title]').textContent = title;
      confirmDialog.querySelector('[data-cf-msg]').textContent = message;
      const okBtn = confirmDialog.querySelector('[data-cf-ok]');
      const cancelBtn = confirmDialog.querySelector('[data-cf-cancel]');
      okBtn.textContent = confirmLabel;
      okBtn.className = `btn btn-sm ${danger ? 'btn-danger' : 'btn-primary'}`;

      const cleanup = (res) => {
        okBtn.onclick = null;
        cancelBtn.onclick = null;
        confirmDialog.oncancel = null;
        if (window.MicroUI?.closeDialog) window.MicroUI.closeDialog(confirmDialog);
        else if (confirmDialog.open && confirmDialog.close) confirmDialog.close();
        else confirmDialog.removeAttribute('open');
        resolve(res);
      };

      okBtn.onclick = () => cleanup(true);
      cancelBtn.onclick = () => cleanup(false);
      confirmDialog.oncancel = (e) => {
        e.preventDefault();
        cleanup(false);
      };

      if (window.MicroUI?.openDialog) window.MicroUI.openDialog(confirmDialog, document.activeElement);
      else if (confirmDialog.showModal) confirmDialog.showModal();
      else confirmDialog.setAttribute('open', '');
      cancelBtn.focus();
    });
  }

  function debounce(fn, wait = 400) {
    let t;
    return (...args) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...args), wait);
    };
  }

  function safeFilePart(v = '') {
    return String(v || '').trim().replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'backup';
  }

  function downloadJSON(data, filename) {
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1200);
    return true;
  }

  async function fetchAllAdmin(resource, { select = '*', order = 'created_at.asc', pageSize = 1000 } = {}) {
    const rows = [];
    let offset = 0;
    while (true) {
      const q = `${resource}?select=${encodeURIComponent(select)}${order ? `&order=${encodeURIComponent(order)}` : ''}&limit=${pageSize}&offset=${offset}`;
      const { data } = await db.adminRest(q);
      const batch = Array.isArray(data) ? data : [];
      rows.push(...batch);
      if (batch.length < pageSize) break;
      offset += batch.length;
      if (offset > 1000000) throw new Error('Backup trop volumineux. Export interrompu.');
    }
    return rows;
  }

  function setBadge(kind, value) {
    document.querySelectorAll(`[data-nav-badge="${kind}"]`).forEach((el) => {
      const n = Number(value || 0);
      el.textContent = String(n);
      el.classList.toggle('is-zero', n === 0);
    });
  }

  function countFromRange(response) {
    const raw = response?.headers?.get('content-range') || '';
    const total = raw.split('/')[1];
    return total && total !== '*' ? Number(total) || 0 : 0;
  }

  async function exactAdminCount(resource, filter = '') {
    const q = `${resource}?select=id&limit=1${filter ? `&${filter}` : ''}`;
    const { response } = await db.adminRest(q, { headers: { Prefer: 'count=exact' } });
    return countFromRange(response);
  }

  async function loadNavCounts() {
    try {
      const [totalOrders, totalReviews, totalSubscribers, newMessages] = await Promise.all([
        exactAdminCount('orders'),
        exactAdminCount('reviews'),
        exactAdminCount('newsletter_subscribers', 'status=eq.subscribed'),
        exactAdminCount('messages', 'status=eq.new')
      ]);
      setBadge('orders', totalOrders);
      setBadge('reviews', totalReviews);
      setBadge('newsletter', totalSubscribers);
      setBadge('messages', newMessages);
      return { orders: totalOrders, reviews: totalReviews, newsletter: totalSubscribers, messages: newMessages };
    } catch (e) {
      if (e?.code === 'AUTH_REQUIRED') return null;
      console.warn('Navigation counters:', e);
      return null;
    }
  }

  // Theme toggle (light / dark)
  function applyTheme(dark) {
    if (dark) {
      document.documentElement.setAttribute('data-theme', 'dark');
      localStorage.setItem(THEME_KEY, 'dark');
    } else {
      document.documentElement.removeAttribute('data-theme');
      localStorage.setItem(THEME_KEY, 'light');
    }
    $$('[data-theme-toggle]').forEach((btn) => {
      btn.innerHTML = `<i data-lucide="${dark ? 'sun' : 'moon'}" aria-hidden="true"></i>`;
      btn.setAttribute('aria-label', dark ? 'Passer en thème clair' : 'Passer en thème sombre');
    });
    refreshIcons();
  }

  // Command Palette (Ctrl+K)
  let cmdDialog = null;
  function initCommandPalette() {
    const baseCommands = [
      { label: 'Analytics · Vue d’ensemble', hint: 'Page', icon: 'layout-dashboard', run: () => (location.href = 'index.html') },
      { label: 'Commandes · Gestion et suivi', hint: 'Page', icon: 'shopping-bag', run: () => (location.href = 'orders.html') },
      { label: 'Œuvres · Ajouter ou modifier', hint: 'Page', icon: 'palette', run: () => (location.href = 'products.html') },
      { label: 'Coupons de réduction', hint: 'Page', icon: 'ticket', run: () => (location.href = 'coupons.html') },
      { label: 'Avis · Modération', hint: 'Page', icon: 'star', run: () => (location.href = 'reviews.html') },
      { label: 'Newsletter · Abonnés', hint: 'Page', icon: 'newspaper', run: () => (location.href = 'newsletter.html') },
      { label: 'Messages · Boîte de réception', hint: 'Page', icon: 'mail', run: () => (location.href = 'messages.html') },
      { label: 'Basculer le thème clair / sombre', hint: 'Action', icon: 'moon', run: () => applyTheme(document.documentElement.getAttribute('data-theme') !== 'dark') },
      { label: 'Ouvrir le site public timarts.com', hint: 'Lien', icon: 'external-link', run: () => window.open('../website/index.html', '_blank', 'noopener,noreferrer') }
    ];

    function ensureCmd() {
      if (cmdDialog) return cmdDialog;
      cmdDialog = document.createElement('dialog');
      cmdDialog.className = 'admin-dialog';
      cmdDialog.setAttribute('aria-label', 'Recherche rapide');
      cmdDialog.innerHTML = `
        <div class="cmd-head">
          <i data-lucide="search" aria-hidden="true"></i>
          <input type="search" id="cmdInput" placeholder="Aller à une page, une action ou une commande…" autocomplete="off">
          <button type="button" class="icon-btn" data-cmd-close aria-label="Fermer"><i data-lucide="x" aria-hidden="true"></i></button>
        </div>
        <ul class="cmd-list" id="cmdList"></ul>
      `;
      document.body.append(cmdDialog);
      refreshIcons();

      const input = $('#cmdInput', cmdDialog);
      const list = $('#cmdList', cmdDialog);
      let items = [];
      let activeIdx = 0;

      const close = () => {
        if (window.MicroUI?.closeDialog) window.MicroUI.closeDialog(cmdDialog);
        else if (cmdDialog.close) cmdDialog.close();
        else cmdDialog.removeAttribute('open');
      };
      $('[data-cmd-close]', cmdDialog)?.addEventListener('click', close);
      cmdDialog.addEventListener('cancel', (e) => {
        e.preventDefault();
        close();
      });
      cmdDialog.addEventListener('click', (e) => {
        if (e.target === cmdDialog) close();
      });

      function buildItems(query) {
        const q = query.trim().toLowerCase();
        const dynamic = [];
        orders.slice(0, 20).forEach((o) => {
          dynamic.push({
            label: `${o.order_number} · ${o.customer_name} (${o.city})`,
            hint: statusLabel(o.status),
            icon: 'shopping-bag',
            run: () => openOrder(o.id)
          });
        });
        const all = [...baseCommands, ...dynamic];
        items = q ? all.filter((x) => `${x.label} ${x.hint}`.toLowerCase().includes(q)) : all.slice(0, 12);
        activeIdx = 0;
        list.innerHTML = items.length
          ? items
              .map(
                (it, idx) => `
              <li>
                <button type="button" class="cmd-item ${idx === 0 ? 'is-active' : ''}" data-cmd-idx="${idx}">
                  <span class="cmd-item-left"><i data-lucide="${it.icon}" aria-hidden="true"></i><span>${escapeHtml(it.label)}</span></span>
                  <small>${escapeHtml(it.hint)}</small>
                </button>
              </li>`
              )
              .join('')
          : '<li class="empty-state"><span>Aucun résultat</span></li>';
        refreshIcons();
        $$('[data-cmd-idx]', list).forEach((b) => {
          b.addEventListener('click', () => {
            const it = items[Number(b.dataset.cmdIdx)];
            close();
            it?.run?.();
          });
        });
      }

      input.addEventListener('input', () => buildItems(input.value));
      input.addEventListener('keydown', (e) => {
        if (!items.length) return;
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          activeIdx = (activeIdx + 1) % items.length;
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          activeIdx = (activeIdx - 1 + items.length) % items.length;
        } else if (e.key === 'Enter') {
          e.preventDefault();
          const it = items[activeIdx];
          close();
          it?.run?.();
          return;
        } else {
          return;
        }
        $$('[data-cmd-idx]', list).forEach((b, i) => b.classList.toggle('is-active', i === activeIdx));
      });

      cmdDialog._openFresh = () => {
        input.value = '';
        buildItems('');
        if (cmdDialog.showModal) cmdDialog.showModal();
        else cmdDialog.setAttribute('open', '');
        input.focus();
      };
      return cmdDialog;
    }

    const openCmd = () => ensureCmd()._openFresh();
    $$('[data-cmd-open]').forEach((b) => b.addEventListener('click', openCmd));
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openCmd();
      }
    });
  }

  function initShell() {
    const sidebar = $('.sidebar');
    const scrim = $('.menu-scrim');
    const toggle = $('.mobile-toggle');

    // Apply persisted dark mode & sidebar collapsed state
    applyTheme(localStorage.getItem(THEME_KEY) === 'dark');
    if (localStorage.getItem(SIDEBAR_KEY) === 'collapsed') {
      document.body.classList.add('sidebar-collapsed');
    }

    $$('[data-theme-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        applyTheme(document.documentElement.getAttribute('data-theme') !== 'dark');
      });
    });

    const collapseBtn = $('[data-sidebar-collapse]');
    const syncCollapseIcon = () => {
      const collapsed = document.body.classList.contains('sidebar-collapsed');
      if (collapseBtn) {
        collapseBtn.innerHTML = `<i data-lucide="${collapsed ? 'panel-left-open' : 'panel-left-close'}" aria-hidden="true"></i>`;
        collapseBtn.setAttribute('aria-label', collapsed ? 'Déplier le menu' : 'Réduire le menu');
        refreshIcons();
      }
    };
    syncCollapseIcon();
    collapseBtn?.addEventListener('click', () => {
      const collapsed = document.body.classList.toggle('sidebar-collapsed');
      localStorage.setItem(SIDEBAR_KEY, collapsed ? 'collapsed' : 'expanded');
      syncCollapseIcon();
    });

    const closeMenu = () => {
      sidebar?.classList.remove('open');
      scrim?.classList.remove('show');
      toggle?.setAttribute('aria-expanded', 'false');
    };

    const toggleMenu = () => {
      const open = sidebar?.classList.toggle('open');
      scrim?.classList.toggle('show', !!open);
      toggle?.setAttribute('aria-expanded', String(!!open));
    };

    toggle?.addEventListener('click', toggleMenu);
    $$('[data-open-mobile-menu]').forEach((b) => b.addEventListener('click', toggleMenu));
    scrim?.addEventListener('click', closeMenu);
    $$('.side-link').forEach((a) => a.addEventListener('click', closeMenu));

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeMenu();
        closeDrawer();
      }
    });

    initCommandPalette();
    window.AdminAuth.initLogout();
    refreshIcons();
    loadNavCounts();
  }

  // Interactive SVG Line/Area Chart with tooltips
  function lineChart(data, labelsArr) {
    const svg = $('#lineChart');
    const tip = $('#chartTooltip');
    if (!svg) return;
    const W = 760,
      H = 250,
      p = { l: 42, r: 20, t: 20, b: 34 };
    data = data.length ? data : [0, 0];
    labelsArr = labelsArr.length ? labelsArr : ['', ''];
    const max = Math.max(1, ...data) * 1.15;
    const X = (i) => p.l + (i * (W - p.l - p.r)) / Math.max(1, data.length - 1);
    const Y = (v) => p.t + ((max - v) / max) * (H - p.t - p.b);

    let html =
      '<defs><linearGradient id="chartFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--accent-strong)" stop-opacity=".22"/><stop offset="1" stop-color="var(--accent-strong)" stop-opacity="0"/></linearGradient></defs>';
    for (let i = 0; i < 5; i++) {
      const y = p.t + (i * (H - p.t - p.b)) / 4;
      html += `<line class="chart-grid-line" x1="${p.l}" x2="${W - p.r}" y1="${y}" y2="${y}"/>`;
    }
    const pts = data.map((v, i) => [X(i), Y(v), v, labelsArr[i] || '']);
    const line = pts.map((q, i) => (i ? 'L' : 'M') + q[0] + ' ' + q[1]).join(' ');
    const area = `M ${pts[0][0]} ${H - p.b} ${pts.map((q) => 'L ' + q[0] + ' ' + q[1]).join(' ')} L ${pts[pts.length - 1][0]} ${H - p.b} Z`;
    html += `<path class="chart-area" d="${area}"/><path class="chart-line" d="${line}"/>`;

    const step = Math.max(1, Math.ceil(data.length / 10));
    pts.forEach((q, i) => {
      if (i === pts.length - 1 || i % step === 0) {
        html += `<circle class="chart-dot" tabindex="0" cx="${q[0]}" cy="${q[1]}" r="4.5" data-val="${q[2]}" data-lbl="${escapeHtml(q[3])}"/>`;
      }
    });
    const lblStep = Math.max(1, Math.ceil(labelsArr.length / 6));
    labelsArr.forEach((l, i) => {
      if (i === 0 || i === labelsArr.length - 1 || i % lblStep === 0) {
        html += `<text class="chart-label" x="${X(i)}" y="${H - 8}" text-anchor="middle">${escapeHtml(l)}</text>`;
      }
    });

    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = html;

    // Smoothly draw the SVG curve on render (respecting prefers-reduced-motion)
    const linePath = svg.querySelector('.chart-line');
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (linePath && !reduced && typeof linePath.getTotalLength === 'function') {
      try {
        const len = linePath.getTotalLength();
        if (len > 0 && Number.isFinite(len)) {
          linePath.style.strokeDasharray = `${len}`;
          linePath.style.strokeDashoffset = `${len}`;
          linePath.classList.add('is-animated');
        }
      } catch {}
    }

    if (tip) {
      const wrap = svg.parentElement;
      const showTip = (dot) => {
        const rect = dot.getBoundingClientRect();
        const wrapRect = wrap.getBoundingClientRect();
        tip.textContent = `${dot.dataset.lbl} · ${dot.dataset.val} vues`;
        tip.style.left = `${rect.left - wrapRect.left + rect.width / 2}px`;
        tip.style.top = `${rect.top - wrapRect.top}px`;
        tip.hidden = false;
      };
      const hideTip = () => {
        tip.hidden = true;
      };
      $$('.chart-dot', svg).forEach((dot) => {
        dot.addEventListener('mouseenter', () => showTip(dot));
        dot.addEventListener('focus', () => showTip(dot));
        dot.addEventListener('mouseleave', hideTip);
        dot.addEventListener('blur', hideTip);
      });
    }
  }

  let analyticsDays = 7;
  async function rpcAnalytics(days) {
    const { data } = await db.adminRpc('admin_dashboard', { p_days: days });
    return data;
  }

  function renderAnalyticsSkeleton() {
    $$('.kpi-card').forEach((c) => c.classList.add('is-loading'));
    $('.chart-wrap')?.classList.add('is-loading');
    $('.donut')?.classList.add('is-loading');
    const tb = $('#recentOrdersBody');
    if (tb) tb.innerHTML = skeletonTableRows(5, 4);
    const tp = $('#topPagesList');
    if (tp) tp.innerHTML = skeletonListRows(4);
  }

  function clearAnalyticsLoading() {
    $$('.kpi-card').forEach((c) => c.classList.remove('is-loading'));
    $('.chart-wrap')?.classList.remove('is-loading');
    $('.donut')?.classList.remove('is-loading');
  }

  function skeletonListRows(count = 3) {
    return `<div class="sk-li-stack" aria-hidden="true">${Array.from(
      { length: count },
      () => `
      <div class="sk-li-row">
        <div class="sk sk-li-avatar"></div>
        <div class="sk-li-lines">
          <div class="sk sk-li-line w-70"></div>
          <div class="sk sk-li-line w-40"></div>
        </div>
        <div class="sk sk-li-pill"></div>
      </div>`
    ).join('')}</div>`;
  }

  function skeletonTableRows(colspan = 5, count = 4) {
    return `<tr><td colspan="${colspan}">${skeletonListRows(count)}</td></tr>`;
  }

  function skeletonCards(count = 3, withThumb = false) {
    return `<div class="sk-li-stack" aria-hidden="true">${Array.from(
      { length: count },
      () => `
      <div class="sk-li-card">
        <div class="sk-li-card-head">
          <div class="sk ${withThumb ? 'sk-li-thumb' : 'sk-li-avatar'}"></div>
          <div class="sk-li-lines">
            <div class="sk sk-li-line w-70"></div>
            <div class="sk sk-li-line w-40"></div>
          </div>
          <div class="sk sk-li-pill"></div>
        </div>
        <div class="sk sk-li-line w-85"></div>
        <div class="sk sk-li-line w-55"></div>
      </div>`
    ).join('')}</div>`;
  }

  function renderAnalytics(d) {
    clearAnalyticsLoading();
    $('#kpiPageViews').textContent = new Intl.NumberFormat('fr-MA').format(d.page_views || 0);
    $('#kpiVisitors').textContent = new Intl.NumberFormat('fr-MA').format(d.visitors || 0);
    $('#kpiOrdersToday').textContent = String(d.orders_today || 0);
    $('#kpiRevenueToday').textContent = new Intl.NumberFormat('fr-MA').format(d.revenue_today || 0);
    $('#kpiSessionsSub').textContent = `${new Intl.NumberFormat('fr-MA').format(d.sessions || 0)} sessions`;
    $('#kpiPagesPerSession').textContent = `${(d.sessions ? (d.page_views || 0) / d.sessions : 0).toFixed(1).replace('.', ',')} page(s) / session`;
    $('#kpiOrdersSub').textContent = `${d.active_orders_today || 0} confirmées / en cours`;
    const deliveredToday = Number(d.delivered_orders_today || 0);
    $('#kpiRevenueSub').textContent = `${deliveredToday} livrée(s) · panier moyen ${deliveredToday ? Math.round((d.revenue_today || 0) / deliveredToday) : 0} MAD`;

    const daily = d.daily || [];
    lineChart(
      daily.map((x) => Number(x.page_views || 0)),
      daily.map((x) => new Intl.DateTimeFormat('fr-MA', { day: 'numeric', month: 'short' }).format(new Date(x.day + 'T12:00:00')))
    );

    const src = d.traffic_sources || [];
    const sourceTotalRaw = src.reduce((a, x) => a + Number(x.sessions || 0), 0);
    const total = sourceTotalRaw || 1;
    const order = ['Google / SEO', 'Direct', 'Social', 'Autres'];
    const sourceKeys = ['google', 'direct', 'social', 'other'];
    const map = Object.fromEntries(src.map((x) => [x.source, Number(x.sessions || 0)]));
    const counts = order.map((k) => map[k] || 0);
    const pct = counts.map((v) => Math.round((v * 100) / total));
    const donut = $('.donut');
    if (donut) {
      donut.style.background = `conic-gradient(var(--series-1) 0 ${pct[0]}%, var(--series-2) ${pct[0]}% ${pct[0] + pct[1]}%, var(--series-3) ${pct[0] + pct[1]}% ${pct[0] + pct[1] + pct[2]}%, var(--series-4) ${pct[0] + pct[1] + pct[2]}% 100%)`;
    }
    $('#sourceTotal').textContent = new Intl.NumberFormat('fr-MA').format(sourceTotalRaw);
    sourceKeys.forEach((key, i) => {
      const el = $(`[data-source="${key}"]`);
      if (el) {
        el.innerHTML = `<span class="source-pct">${pct[i] || 0}%</span><span class="source-exact">${new Intl.NumberFormat('fr-MA').format(counts[i] || 0)}</span>`;
      }
    });

    const tb = $('#recentOrdersBody');
    if (tb) {
      tb.innerHTML = (d.recent_orders || []).length
        ? (d.recent_orders || [])
            .map(
              (o) =>
                `<tr><td data-label="Commande"><span class="order-id">${escapeHtml(o.order_number)}</span><div class="table-sub">${fmtDate(o.created_at)}</div></td><td data-label="Client">${escapeHtml(o.customer_name)}</td><td data-label="Ville">${escapeHtml(o.city)}</td><td data-label="Total" class="table-main">${money(o.total_amount)}</td><td data-label="Statut"><span class="status ${escapeHtml(cssStatus(o.status))}">${escapeHtml(statusLabel(o.status))}</span></td></tr>`
            )
            .join('')
        : `<tr><td colspan="5"><div class="empty-state"><strong>Aucune commande</strong><span>Les nouvelles commandes apparaîtront ici.</span></div></td></tr>`;
    }

    const tp = $('#topPagesList');
    if (tp) {
      tp.innerHTML = (d.top_pages || []).length
        ? (d.top_pages || [])
            .map(
              (x, i) =>
                `<div class="mini-row"><div class="mini-rank">${String(i + 1).padStart(2, '0')}</div><div class="mini-copy"><strong>${escapeHtml(x.page_path)}</strong><span>${escapeHtml(x.language || '')}</span></div><div class="mini-value"><strong>${new Intl.NumberFormat('fr-MA').format(x.page_views || 0)}</strong><span>vues</span></div></div>`
            )
            .join('')
        : `<div class="empty-state"><strong>Aucune page vue</strong><span>Les statistiques commenceront dès les premières visites.</span></div>`;
    }
    updateLastSync();
  }

  async function loadAnalytics(days = analyticsDays, { silent = false } = {}) {
    analyticsDays = days;
    if (!silent) renderAnalyticsSkeleton();
    progressStart();
    try {
      renderAnalytics(await rpcAnalytics(days));
    } catch (e) {
      clearAnalyticsLoading();
      toast(e.message || 'Impossible de charger les analytics.', 'error');
    } finally {
      progressDone();
    }
  }

  async function backupAndCleanAnalytics() {
    const btn = $('#cleanAnalytics');
    if (!btn) return;
    const original = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = 'Préparation du backup…';
    try {
      const [sessions, pageViews, events] = await Promise.all([
        fetchAllAdmin('analytics_sessions'),
        fetchAllAdmin('page_views'),
        fetchAllAdmin('analytics_events')
      ]);
      const totalRows = sessions.length + pageViews.length + events.length;
      if (totalRows === 0) {
        toast('Aucune donnée Analytics à nettoyer.', 'info');
        return;
      }
      const exportedAt = new Date().toISOString();
      downloadJSON(
        {
          format: 'timarts Analytics Backup',
          version: 1,
          exported_at: exportedAt,
          counts: { analytics_sessions: sessions.length, page_views: pageViews.length, analytics_events: events.length, total: totalRows },
          analytics_sessions: sessions,
          page_views: pageViews,
          analytics_events: events
        },
        `timarts-analytics-backup-${exportedAt.replace(/[:.]/g, '-')}.json`
      );

      const ok = await adminConfirm({
        title: 'Nettoyer les données Analytics',
        message: `Backup JSON téléchargé (${totalRows} ligne(s)).\n\nConfirmer la suppression définitive des statistiques ?\nLes commandes, œuvres et avis ne seront pas touchés.`,
        confirmLabel: 'Supprimer les stats',
        danger: true
      });
      if (!ok) {
        toast('Nettoyage annulé. Le backup JSON reste téléchargé.', 'info');
        return;
      }
      btn.textContent = 'Suppression…';
      await db.adminRest('analytics_events?id=not.is.null', { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      await db.adminRest('page_views?id=not.is.null', { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      await db.adminRest('analytics_sessions?id=not.is.null', { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      toast(`${totalRows} donnée(s) Analytics supprimée(s).`);
      await loadAnalytics(analyticsDays, { silent: true });
    } catch (e) {
      toast(e.message || 'Impossible de nettoyer les Analytics.', 'error');
    } finally {
      btn.disabled = false;
      btn.innerHTML = original;
      refreshIcons();
    }
  }

  function initAnalytics() {
    if (document.body.dataset.page !== 'analytics') return;
    loadAnalytics(7);
    $$('[data-period]').forEach((b) =>
      b.addEventListener('click', () => {
        $$('[data-period]').forEach((x) => x.classList.toggle('active', x === b));
        loadAnalytics(+b.dataset.period);
      })
    );
    $('#cleanAnalytics')?.addEventListener('click', backupAndCleanAnalytics);
  }

  // Orders: sortable, filterable, paginated table + one-tap drawer
  let orders = [];
  let orderSort = { col: 'created_at', dir: 'desc' };
  let orderPage = 1;
  const ORDER_PAGE_SIZE = 15;

  function renderOrdersSkeleton() {
    const tb = $('#ordersBody');
    if (tb) {
      tb.innerHTML = skeletonTableRows(7, 5);
    }
  }

  function orderRow(o) {
    const idAttr = escapeHtml(o.id);
    return `
      <tr>
        <td data-label="Commande">
          <button type="button" class="order-id action-link" data-open-order="${idAttr}">${escapeHtml(o.order_number)}</button>
          <div class="table-sub">${fmtDate(o.created_at)}</div>
        </td>
        <td data-label="Client">
          <div class="customer">
            <div class="customer-avatar" aria-hidden="true">${escapeHtml(initials(o.customer_name))}</div>
            <div>
              <div class="table-main">${escapeHtml(o.customer_name)}</div>
              <div class="table-sub">${escapeHtml(o.phone)}</div>
            </div>
          </div>
        </td>
        <td data-label="Ville">${escapeHtml(o.city)}</td>
        <td data-label="Œuvre(s)">
          <div class="table-main">${escapeHtml((o.items_summary || '').split('\n')[0] || `${o.quantity} œuvre(s)`)}</div>
          <div class="table-sub">${Number(o.quantity || 1)} pièce(s)</div>
        </td>
        <td data-label="Total" class="table-main">${money(o.total_amount)}</td>
        <td data-label="Statut"><span class="status ${escapeHtml(cssStatus(o.status))}">${escapeHtml(statusLabel(o.status))}</span></td>
        <td data-label="Actions" class="text-right">
          <button type="button" class="action-btn" aria-label="Voir la commande" data-open-order="${idAttr}">
            <i data-lucide="chevron-right" aria-hidden="true"></i>
          </button>
        </td>
      </tr>
    `;
  }

  function filteredOrders() {
    const v = ($('#orderSearch')?.value || '').trim().toLowerCase();
    const st = $('#statusFilter')?.value || 'all';
    const list = orders.filter(
      (o) =>
        (!v || [o.order_number, o.customer_name, o.phone, o.city, o.items_summary].join(' ').toLowerCase().includes(v)) &&
        (st === 'all' || o.status === st)
    );

    const mul = orderSort.dir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      if (orderSort.col === 'total_amount') return (Number(a.total_amount || 0) - Number(b.total_amount || 0)) * mul;
      if (orderSort.col === 'city') return String(a.city || '').localeCompare(String(b.city || '')) * mul;
      if (orderSort.col === 'status') return String(a.status || '').localeCompare(String(b.status || '')) * mul;
      return (new Date(a.created_at) - new Date(b.created_at)) * mul;
    });
    return list;
  }

  function renderOrders() {
    const tb = $('#ordersBody');
    if (!tb) return;
    const all = filteredOrders();
    const totalPages = Math.max(1, Math.ceil(all.length / ORDER_PAGE_SIZE));
    orderPage = Math.min(orderPage, totalPages);
    const start = (orderPage - 1) * ORDER_PAGE_SIZE;
    const rows = all.slice(start, start + ORDER_PAGE_SIZE);

    tb.innerHTML = rows.length
      ? rows.map(orderRow).join('')
      : `<tr><td colspan="7"><div class="empty-state"><strong>Aucune commande trouvée</strong><span>Modifiez vos critères de recherche ou de filtre.</span></div></td></tr>`;

    $$('[data-open-order]', tb).forEach((b) => b.addEventListener('click', () => openOrder(b.dataset.openOrder)));

    const counts = { all: orders.length, new: 0, confirmed: 0, shipped: 0, delivered: 0 };
    orders.forEach((o) => {
      if (counts[o.status] != null) counts[o.status]++;
    });
    Object.entries(counts).forEach(([k, v]) => {
      const el = $(`[data-order-count="${k}"]`);
      if (el) el.textContent = String(v);
    });

    const pag = $('#ordersPagination');
    if (pag) {
      pag.innerHTML = `
        <span>${all.length} commande(s) · Page ${orderPage} / ${totalPages}</span>
        <div class="pagination-actions">
          <button type="button" class="btn btn-sm btn-secondary" data-order-prev ${orderPage <= 1 ? 'disabled' : ''}>Précédent</button>
          <button type="button" class="btn btn-sm btn-secondary" data-order-next ${orderPage >= totalPages ? 'disabled' : ''}>Suivant</button>
        </div>
      `;
      $('[data-order-prev]', pag)?.addEventListener('click', () => {
        orderPage = Math.max(1, orderPage - 1);
        renderOrders();
      });
      $('[data-order-next]', pag)?.addEventListener('click', () => {
        orderPage = Math.min(totalPages, orderPage + 1);
        renderOrders();
      });
    }

    refreshIcons();
    updateLastSync();
  }

  async function loadOrders({ silent = false } = {}) {
    if (!silent) renderOrdersSkeleton();
    try {
      const { data } = await db.adminRest('orders?select=*,order_items(*)&order=created_at.desc&limit=500');
      orders = Array.isArray(data) ? data : [];
      renderOrders();
    } catch (e) {
      if (e.code !== 'AUTH_REQUIRED') toast(e.message, 'error');
    }
  }

  function openOrder(id) {
    const o = orders.find((x) => x.id === id);
    const d = $('#orderDrawer');
    const s = $('#drawerScrim');
    if (!o || !d) return;

    $('#drawerOrderId').textContent = o.order_number;
    $('#drawerCustomer').textContent = o.customer_name;
    $('#drawerPhone').textContent = o.phone;
    $('#drawerCity').textContent = o.city;
    $('#drawerDate').textContent = fmtDate(o.created_at);
    $('#drawerAddress').textContent = [o.address, o.district].filter(Boolean).join(', ') || '-';

    const noteRow = $('#drawerNoteRow');
    if (noteRow) {
      noteRow.hidden = !o.note;
      if (o.note) $('#drawerNote').textContent = o.note;
    }

    const its = Array.isArray(o.order_items) ? o.order_items : [];
    $('#drawerProduct').textContent = its.length ? its.map((i) => i.product_name).join(' · ') : o.items_summary || '-';
    const delivEl = $('#drawerDelivery');
    if (delivEl) delivEl.textContent = Number(o.delivery_amount || 0) > 0 ? money(o.delivery_amount) : 'Offerte';
    $('#drawerTotal').textContent = money(o.total_amount);

    const sel = $('#drawerStatus');
    sel.value = o.status;
    sel.dataset.id = o.id;

    // One-tap status pills
    const quickWrap = $('#drawerQuickStatus');
    if (quickWrap) {
      const quickKeys = ['confirmed', 'processing', 'shipped', 'delivered', 'cancelled'];
      quickWrap.innerHTML = quickKeys
        .map(
          (k) =>
            `<button type="button" class="quick-status-btn ${o.status === k ? 'active' : ''}" data-quick-status="${k}">${escapeHtml(statusLabel(k))}</button>`
        )
        .join('');
      $$('[data-quick-status]', quickWrap).forEach((btn) => {
        btn.addEventListener('click', () => updateOrderStatus(o.id, btn.dataset.quickStatus));
      });
    }

    const del = $('#deleteOrder');
    if (del) del.dataset.id = o.id;
    $$('[data-confirm-channel]').forEach((b) => (b.dataset.id = o.id));

    const delivBtn = $('#markOrderDelivered');
    if (delivBtn) {
      delivBtn.dataset.id = o.id;
      const alreadyDelivered = o.status === 'delivered';
      const inactive = ['cancelled', 'returned'].includes(o.status);
      delivBtn.hidden = alreadyDelivered || inactive;
    }

    const copyIdBtn = $('#copyOrderId');
    if (copyIdBtn) {
      copyIdBtn.onclick = () => window.MicroUI?.copy?.(o.order_number, copyIdBtn, () => toast('Numéro de commande copié.', 'info'));
    }
    const copyPhoneBtn = $('#copyOrderPhone');
    if (copyPhoneBtn) {
      copyPhoneBtn.onclick = () => window.MicroUI?.copy?.(o.phone, copyPhoneBtn, () => toast('Téléphone copié.', 'info'));
    }

    const meta = $('#drawerContactMeta');
    if (meta) {
      meta.textContent = o.contacted_at
        ? `Dernier contact : ${fmtDate(o.contacted_at)} · ${o.contact_channel === 'whatsapp' ? 'WhatsApp' : 'Téléphone'}`
        : 'Aucun contact enregistré';
    }

    d.classList.add('open');
    s.classList.add('show');
  }

  function closeDrawer() {
    $('#orderDrawer')?.classList.remove('open');
    $('#drawerScrim')?.classList.remove('show');
  }

  async function updateOrderStatus(id, status) {
    const o = orders.find((x) => x.id === id);
    if (!o || o.status === status) return;

    if (status === 'delivered') {
      const ok = await adminConfirm({
        title: `Confirmer la livraison de ${o.order_number || 'cette commande'} ?`,
        message: 'Une fois livrée, chaque peinture associée passera au statut « Vendue » sur timarts.com.',
        confirmLabel: 'Confirmer la livraison',
        danger: false
      });
      if (!ok) {
        const sel = $('#drawerStatus');
        if (sel && sel.dataset.id === id) sel.value = o.status;
        return;
      }
    }

    if (status === 'cancelled' || status === 'returned') {
      const ok = await adminConfirm({
        title: status === 'cancelled' ? `Annuler ${o.order_number || 'cette commande'} ?` : `Marquer ${o.order_number || 'cette commande'} retournée ?`,
        message: 'Le stock de la peinture sera automatiquement restauré et elle redeviendra « Disponible » sur le site.',
        confirmLabel: status === 'cancelled' ? 'Confirmer l’annulation' : 'Confirmer le retour',
        danger: true
      });
      if (!ok) {
        const sel = $('#drawerStatus');
        if (sel && sel.dataset.id === id) sel.value = o.status;
        return;
      }
    }

    progressStart();
    try {
      await db.adminRest(`orders?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: { status },
        headers: { Prefer: 'return=minimal' }
      });
      o.status = status;
      renderOrders();
      openOrder(id);
      loadNavCounts();
      toast(`Statut mis à jour : ${statusLabel(status)}.`);
    } catch (e) {
      const sel = $('#drawerStatus');
      if (sel && sel.dataset.id === id) sel.value = o.status;
      toast(e.message, 'error');
    } finally {
      progressDone();
    }
  }

  async function confirmAndContact(id, channel) {
    const o = orders.find((x) => x.id === id);
    if (!o) return;
    const now = new Date().toISOString();
    try {
      await db.adminRest(`orders?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: { status: 'confirmed', confirmed_at: o.confirmed_at || now, contact_channel: channel, contacted_at: now },
        headers: { Prefer: 'return=minimal' }
      });
      Object.assign(o, { status: 'confirmed', confirmed_at: o.confirmed_at || now, contact_channel: channel, contacted_at: now });
      renderOrders();
      loadNavCounts();
      openOrder(id);

      const digits = String(o.phone || '').replace(/\D/g, '').replace(/^0/, '212');
      if (channel === 'whatsapp') {
        const text = `Bonjour ${o.customer_name || ''}, nous confirmons votre commande timarts ${o.order_number || ''}.`;
        window.open(`https://wa.me/${digits}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
        toast('Commande confirmée · WhatsApp ouvert.');
      } else {
        location.href = `tel:${String(o.phone || '').replace(/\s/g, '')}`;
        toast('Commande confirmée · appel lancé.');
      }
    } catch (e) {
      toast(e.message || 'Impossible de confirmer la commande.', 'error');
    }
  }

  async function deleteOrderSafely(id) {
    const o = orders.find((x) => x.id === id);
    if (!o) return;
    const btn = $('#deleteOrder');
    const original = btn?.innerHTML || '';
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Backup…';
    }
    try {
      const exportedAt = new Date().toISOString();
      downloadJSON(
        { format: 'timarts Order Backup', version: 1, exported_at: exportedAt, order: o },
        `timarts-commande-${safeFilePart(o.order_number || o.id)}-${exportedAt.slice(0, 10)}.json`
      );
      const ok = await adminConfirm({
        title: `Supprimer ${o.order_number || 'la commande'} ?`,
        message: 'Le backup JSON a été téléchargé.\nCette suppression est définitive (le stock de l’œuvre sera restauré si la commande était active).',
        confirmLabel: 'Supprimer définitivement',
        danger: true
      });
      if (!ok) {
        toast('Suppression annulée. Le backup JSON reste téléchargé.', 'info');
        return;
      }
      await db.adminRest(`orders?id=eq.${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Prefer: 'return=minimal' }
      });
      orders = orders.filter((x) => x.id !== id);
      closeDrawer();
      renderOrders();
      loadNavCounts();
      toast('Commande supprimée.');
    } catch (e) {
      toast(e.message || 'Impossible de supprimer la commande.', 'error');
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = original;
        refreshIcons();
      }
    }
  }

  function csvSafeCell(v) {
    const raw = String(v ?? '').replace(/\r?\n/g, ' ');
    // Neutralize Excel/Sheets formula injection (=, +, -, @, tab)
    const safe = /^[=+\-@\t\r]/.test(raw) ? "'" + raw : raw;
    return '"' + safe.replace(/"/g, '""') + '"';
  }

  function exportCSV() {
    const rows = filteredOrders();
    const head = ['Commande', 'Date', 'Client', 'Téléphone', 'Ville', 'Adresse', 'Œuvres', 'Total MAD', 'Statut'];
    const csv = [
      head,
      ...rows.map((o) => [
        o.order_number,
        o.created_at,
        o.customer_name,
        o.phone,
        o.city,
        [o.address, o.district].filter(Boolean).join(', '),
        (o.items_summary || '').replace(/\n/g, ' | '),
        o.total_amount,
        statusLabel(o.status)
      ])
    ]
      .map((r) => r.map(csvSafeCell).join(','))
      .join('\n');

    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `timarts-commandes-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast(`${rows.length} commande(s) exportée(s).`);
  }

  function initOrders() {
    if (document.body.dataset.page !== 'orders') return;
    loadOrders();
    $('#orderSearch')?.addEventListener('input', () => {
      orderPage = 1;
      renderOrders();
    });
    $('#statusFilter')?.addEventListener('change', () => {
      orderPage = 1;
      $$('[data-quick-filter]').forEach((b) => b.classList.toggle('active', b.dataset.quickFilter === $('#statusFilter').value));
      renderOrders();
    });
    $$('[data-quick-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.quickFilter;
        if ($('#statusFilter')) $('#statusFilter').value = val;
        $$('[data-quick-filter]').forEach((b) => b.classList.toggle('active', b === btn));
        orderPage = 1;
        renderOrders();
      });
    });
    $$('[data-sort-col]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const col = btn.dataset.sortCol;
        orderSort = { col, dir: orderSort.col === col && orderSort.dir === 'desc' ? 'asc' : 'desc' };
        renderOrders();
      });
    });
    $('#exportCsv')?.addEventListener('click', exportCSV);
    $('#drawerClose')?.addEventListener('click', closeDrawer);
    $('#drawerScrim')?.addEventListener('click', closeDrawer);
    $('#drawerStatus')?.addEventListener('change', (e) => updateOrderStatus(e.target.dataset.id, e.target.value));
    $('#markOrderDelivered')?.addEventListener('click', (e) => updateOrderStatus(e.currentTarget.dataset.id, 'delivered'));
    $('#deleteOrder')?.addEventListener('click', (e) => deleteOrderSafely(e.currentTarget.dataset.id));
    $$('[data-confirm-channel]').forEach((b) => b.addEventListener('click', () => confirmAndContact(b.dataset.id, b.dataset.confirmChannel)));
  }

  // Reviews moderation
  let reviews = [];
  function renderReviewsSkeleton() {
    const g = $('#reviewsGrid');
    if (g) g.innerHTML = skeletonCards(3, false);
  }

  function reviewCard(r) {
    const idAttr = escapeHtml(r.id);
    const stars = '★'.repeat(Math.max(0, Math.min(5, Number(r.rating) || 0))) + '☆'.repeat(Math.max(0, 5 - (Number(r.rating) || 0)));
    return `
      <article class="review-card">
        <div class="review-top">
          <div class="review-avatar" aria-hidden="true">${escapeHtml(initials(r.customer_name))}</div>
          <div class="review-meta">
            <strong>${escapeHtml(r.customer_name)}</strong>
            <span>${fmtDate(r.created_at, false)}${r.verified_purchase ? ' · Achat vérifié' : ''}</span>
          </div>
          <span class="status ${escapeHtml(r.status)}">${escapeHtml(statusLabel(r.status))}</span>
        </div>
        <div class="stars" aria-label="${Number(r.rating) || 0} étoiles">${stars}</div>
        <p class="review-text">${escapeHtml(r.review_text)}</p>
        <div class="review-actions">
          ${r.status !== 'approved' ? `<button type="button" class="btn btn-sm btn-success" data-review-action="approved" data-id="${idAttr}"><i data-lucide="check" aria-hidden="true"></i><span>Approuver</span></button>` : ''}
          ${r.status !== 'rejected' ? `<button type="button" class="btn btn-sm btn-danger-soft" data-review-action="rejected" data-id="${idAttr}"><i data-lucide="x" aria-hidden="true"></i><span>Rejeter</span></button>` : ''}
          <button type="button" class="btn btn-sm btn-neutral" data-review-action="delete" data-id="${idAttr}"><i data-lucide="trash-2" aria-hidden="true"></i><span>Supprimer</span></button>
        </div>
      </article>
    `;
  }

  function filteredReviews() {
    const v = ($('#reviewSearch')?.value || '').trim().toLowerCase();
    const st = $('#reviewFilter')?.value || 'all';
    return reviews.filter((r) => (!v || [r.customer_name, r.review_text].join(' ').toLowerCase().includes(v)) && (st === 'all' || r.status === st));
  }

  function renderReviews() {
    const g = $('#reviewsGrid');
    if (!g) return;
    const rows = filteredReviews();
    g.innerHTML = rows.length ? rows.map(reviewCard).join('') : `<div class="panel empty-state"><strong>Aucun avis</strong><span>Aucun résultat pour ce filtre.</span></div>`;
    $$('[data-review-action]', g).forEach((b) => b.addEventListener('click', () => reviewAction(b.dataset.id, b.dataset.reviewAction)));

    const approved = reviews.filter((r) => r.status === 'approved');
    const avg = approved.length ? approved.reduce((a, r) => a + Number(r.rating), 0) / approved.length : 0;
    $('#avgRating').textContent = approved.length ? `${avg.toFixed(1)} / 5` : '-';
    $('#pendingCount').textContent = String(reviews.filter((r) => r.status === 'pending').length);
    $('#approvedCount').textContent = String(approved.length);
    $('#rejectedCount').textContent = String(reviews.filter((r) => r.status === 'rejected').length);
    refreshIcons();
    updateLastSync();
  }

  async function loadReviews({ silent = false } = {}) {
    if (!silent) renderReviewsSkeleton();
    try {
      const { data } = await db.adminRest('reviews?select=*&order=created_at.desc&limit=500');
      reviews = Array.isArray(data) ? data : [];
      renderReviews();
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  async function reviewAction(id, action) {
    if (action === 'delete') {
      const ok = await adminConfirm({
        title: 'Supprimer cet avis ?',
        message: 'Cette action est définitive.',
        confirmLabel: 'Supprimer',
        danger: true
      });
      if (!ok) return;
    }
    try {
      if (action === 'delete') {
        await db.adminRest(`reviews?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      } else {
        await db.adminRest(`reviews?id=eq.${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: { status: action, approved_at: action === 'approved' ? new Date().toISOString() : null },
          headers: { Prefer: 'return=minimal' }
        });
      }
      toast(action === 'delete' ? 'Avis supprimé.' : action === 'approved' ? 'Avis approuvé.' : 'Avis rejeté.');
      await loadReviews({ silent: true });
      loadNavCounts();
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  function initReviews() {
    if (document.body.dataset.page !== 'reviews') return;
    loadReviews();
    $('#reviewSearch')?.addEventListener('input', renderReviews);
    $('#reviewFilter')?.addEventListener('change', renderReviews);
  }

  // Realtime sync
  let realtimeController = null;
  let fallbackPoll = null;
  let realtimeSubscribed = false;

  function updateLastSync() {
    const el = $('[data-last-sync]');
    if (el) el.textContent = 'Mis à jour ' + new Intl.DateTimeFormat('fr-MA', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date());
  }

  function setRealtimeUI(state, detail = '') {
    const el = $('#realtimeStatus');
    if (!el) return;
    const key = String(state || '').toUpperCase();
    el.dataset.state = key.toLowerCase();
    const isLost = ['ERROR', 'CLOSED', 'RECONNECTING', 'AUTH_REQUIRED'].includes(key);
    el.hidden = !isLost;
    const label = el.querySelector('[data-realtime-label]');
    const map = {
      RECONNECTING: 'Reconnexion…',
      ERROR: 'Connexion perdue',
      CLOSED: 'Connexion perdue',
      AUTH_REQUIRED: 'Session expirée'
    };
    if (label && map[key]) label.textContent = map[key];
    el.title = detail ? `${map[key] || key} · ${detail}` : (map[key] || key);
    if (key === 'SUBSCRIBED') {
      realtimeSubscribed = true;
      stopFallback();
      updateLastSync();
    } else if (['ERROR', 'CLOSED', 'RECONNECTING'].includes(key)) {
      realtimeSubscribed = false;
      startFallback();
    }
    if (key === 'AUTH_REQUIRED') location.replace('login.html');
  }

  async function refreshCurrentPage({ silent = true } = {}) {
    const page = document.body.dataset.page;
    if (page === 'analytics') return loadAnalytics(analyticsDays, { silent });
    if (page === 'orders') return loadOrders({ silent });
    if (page === 'reviews') return loadReviews({ silent });
    if (window.MBAdminPage?.refresh) return window.MBAdminPage.refresh();
  }

  const realtimeRefresh = debounce(() => refreshCurrentPage({ silent: true }), 350);

  function handleRealtimeChange(change) {
    if (change.event === 'INSERT' && change.table === 'orders') toast('Nouvelle commande reçue.', 'info');
    if (change.event === 'INSERT' && change.table === 'reviews') toast('Nouvel avis en attente.', 'info');
    if (change.event === 'INSERT' && change.table === 'messages') toast('Nouveau message reçu.', 'info');
    if (change.event === 'INSERT' && change.table === 'newsletter_subscribers') toast('Nouvel abonné newsletter.', 'info');
    if (['orders', 'reviews', 'newsletter_subscribers', 'messages'].includes(change.table)) loadNavCounts();
    realtimeRefresh();
  }

  function startFallback() {
    if (fallbackPoll) return;
    fallbackPoll = setInterval(() => {
      refreshCurrentPage({ silent: true });
      loadNavCounts();
    }, 20000);
  }

  function stopFallback() {
    if (fallbackPoll) {
      clearInterval(fallbackPoll);
      fallbackPoll = null;
    }
  }

  function initRealtime() {
    realtimeController = db.subscribeAdminRealtime({
      tables: [
        'analytics_sessions',
        'page_views',
        'analytics_events',
        'orders',
        'order_items',
        'products',
        'product_images',
        'coupons',
        'coupon_products',
        'reviews',
        'newsletter_subscribers',
        'messages'
      ],
      onChange: handleRealtimeChange,
      onStatus: setRealtimeUI
    });
    $('#realtimeStatus')?.addEventListener('click', () => {
      refreshCurrentPage({ silent: true });
      if (!realtimeSubscribed) realtimeController?.reconnect?.();
      toast('Reconnexion demandée.', 'info');
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        refreshCurrentPage({ silent: true });
        loadNavCounts();
      }
    });
    window.addEventListener('beforeunload', () => realtimeController?.close?.());
    setTimeout(() => {
      if (!realtimeSubscribed) startFallback();
    }, 9000);
  }

  function progressStart() {}
  function progressDone() {}
  function initNavProgress() {}

  // Expose shared helpers to admin-extra.js
  window.AdminUI = {
    toast,
    confirm: adminConfirm,
    refreshIcons,
    money,
    fmtDate,
    escapeHtml,
    loadNavCounts,
    skeletonTableRows,
    skeletonCards,
    progressStart,
    progressDone
  };

  async function boot() {
    initNavProgress();
    const s = await window.AdminAuth.requireAdmin();
    if (!s) return;
    const cd = $('#currentDate');
    if (cd) cd.textContent = new Intl.DateTimeFormat('fr-MA', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
    initShell();
    initAnalytics();
    initOrders();
    initReviews();
    initRealtime();
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
