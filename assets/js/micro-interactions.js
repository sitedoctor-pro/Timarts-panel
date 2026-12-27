(() => {
  'use strict';

  const PRESS_SELECTOR = [
    '.btn', '.icon-btn', '.side-link', '.bottom-nav-link', '.segment',
    '.cmd-trigger', '.site-shortcut', '.realtime-chip', '.summary-pill',
    '.quick-status-btn', '.lang-tab', '.action-btn', '.pwa-install-btn',
    '.logout-btn', '.language-option', '.heart', '.zoom-trigger',
    '.social-icon-btn', '.mobile-sticky-btn', '.thumbs button',
    '.trust-link', '.wa', '.mi-copy-btn'
  ].join(',');

  const SPINNER_SVG = '<svg class="mi-spinner" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/></svg>';
  const CHECK_SVG = '<svg class="mi-check-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l4 4L19 7"/></svg>';

  const isReduced = () =>
    Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // Instant press feedback for mouse, touch, and keyboard (Space / Enter)
  let pressedEl = null;
  function clearPress() {
    if (!pressedEl) return;
    pressedEl.classList.remove('mi-pressed');
    pressedEl = null;
  }

  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const el = e.target?.closest?.(PRESS_SELECTOR);
    if (!el || el.disabled) return;
    clearPress();
    pressedEl = el;
    el.classList.add('mi-pressed');
  }, { passive: true });

  ['pointerup', 'pointercancel', 'blur'].forEach((ev) => {
    window.addEventListener(ev, clearPress, { passive: true });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    const el = document.activeElement?.closest?.(PRESS_SELECTOR);
    if (!el || el.disabled) return;
    if (e.key === ' ' && el.tagName === 'A') return;
    clearPress();
    pressedEl = el;
    el.classList.add('mi-pressed');
  });

  document.addEventListener('keyup', (e) => {
    if (e.key === ' ' || e.key === 'Enter') clearPress();
  });

  function pop(el) {
    if (!el || isReduced()) return;
    el.classList.remove('is-pop');
    void el.offsetWidth;
    el.classList.add('is-pop');
    setTimeout(() => el.classList.remove('is-pop'), 380);
  }

  function shake(el) {
    if (!el || isReduced()) return;
    el.classList.remove('mi-shake');
    void el.offsetWidth;
    el.classList.add('mi-shake');
    setTimeout(() => el.classList.remove('mi-shake'), 360);
  }

  // Interruptible modal / popover open from trigger origin
  const closingTimers = new WeakMap();

  function openDialog(dlg, triggerEl) {
    if (!dlg) return;
    const pending = closingTimers.get(dlg);
    if (pending) {
      clearTimeout(pending);
      closingTimers.delete(dlg);
    }
    dlg.classList.remove('is-closing');

    if (triggerEl && typeof triggerEl.getBoundingClientRect === 'function') {
      const r = triggerEl.getBoundingClientRect();
      const target = dlg.querySelector('.review-dialog-card, .lightbox-shell') || dlg;
      const xPct = Math.round(((r.left + r.width / 2) / Math.max(1, window.innerWidth)) * 100);
      const yPct = Math.round(((r.top + r.height / 2) / Math.max(1, window.innerHeight)) * 100);
      target.style.transformOrigin = `${xPct}% ${yPct}%`;
    }

    if (!dlg.open) {
      if (typeof dlg.showModal === 'function') dlg.showModal();
      else dlg.setAttribute('open', '');
    }
  }

  function closeDialog(dlg, { remove = false } = {}) {
    if (!dlg) return;
    if (!dlg.open && !dlg.hasAttribute('open')) {
      if (remove) dlg.remove();
      return;
    }
    const existing = closingTimers.get(dlg);
    if (existing) clearTimeout(existing);

    dlg.classList.add('is-closing');
    const delay = isReduced() ? 120 : 200;
    const timer = setTimeout(() => {
      closingTimers.delete(dlg);
      dlg.classList.remove('is-closing');
      if (typeof dlg.close === 'function' && dlg.open) dlg.close();
      else dlg.removeAttribute('open');
      if (remove) dlg.remove();
    }, delay);
    closingTimers.set(dlg, timer);
  }

  // Submit button state machine: idle -> loading (spinner) -> success (check) | error (shake)
  function setSubmit(btn, state, labelText) {
    if (!btn) return;
    if (!btn.dataset.miOrigHtml) {
      btn.dataset.miOrigHtml = btn.innerHTML;
    }
    if (state === 'loading') {
      btn.disabled = true;
      btn.classList.add('is-loading');
      btn.innerHTML = `${SPINNER_SVG}<span>${escapeHtml(labelText || btn.textContent.trim())}</span>`;
      return;
    }
    if (state === 'success') {
      btn.disabled = false;
      btn.classList.remove('is-loading');
      btn.innerHTML = `${CHECK_SVG}<span>${escapeHtml(labelText || btn.textContent.trim())}</span>`;
      pop(btn);
      return;
    }
    if (state === 'error') {
      btn.disabled = false;
      btn.classList.remove('is-loading');
      if (btn.dataset.miOrigHtml) btn.innerHTML = btn.dataset.miOrigHtml;
      shake(btn);
      window.UI?.refreshIcons?.();
      window.AdminUI?.refreshIcons?.();
      return;
    }
    // idle
    btn.disabled = false;
    btn.classList.remove('is-loading');
    if (btn.dataset.miOrigHtml) btn.innerHTML = btn.dataset.miOrigHtml;
    window.UI?.refreshIcons?.();
    window.AdminUI?.refreshIcons?.();
  }

  function flashCheck(btn, doneLabel, { duration = 1200, keep = false } = {}) {
    if (!btn) return;
    if (!btn.dataset.miOrigHtml) btn.dataset.miOrigHtml = btn.innerHTML;
    clearTimeout(btn._miFlashTimer);
    const hasLabel = doneLabel !== undefined && doneLabel !== null && doneLabel !== '';
    btn.innerHTML = hasLabel ? `${CHECK_SVG}<span>${escapeHtml(doneLabel)}</span>` : CHECK_SVG;
    pop(btn);
    if (!keep) {
      btn._miFlashTimer = setTimeout(() => {
        if (btn.dataset.miOrigHtml) btn.innerHTML = btn.dataset.miOrigHtml;
        window.UI?.refreshIcons?.();
        window.AdminUI?.refreshIcons?.();
      }, duration);
    }
  }

  async function copy(text, btn, onCopied) {
    const value = String(text || '').trim();
    if (!value) return false;
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        ok = true;
      }
    } catch {}
    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
        document.body.append(ta);
        ta.select();
        ok = document.execCommand('copy');
        ta.remove();
      } catch {}
    }
    if (ok) {
      if (btn) flashCheck(btn, '');
      onCopied?.();
    }
    return ok;
  }

  // Row collapse on delete (only transform + opacity; non-blocking)
  function collapseRow(el, onDone) {
    if (!el) {
      onDone?.();
      return;
    }
    el.classList.add('mi-collapsing');
    setTimeout(() => onDone?.(), isReduced() ? 110 : 190);
  }

  function escapeHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  window.MicroUI = {
    pop,
    shake,
    openDialog,
    closeDialog,
    setSubmit,
    flashCheck,
    copy,
    collapseRow,
    SPINNER_SVG,
    CHECK_SVG
  };
})();
