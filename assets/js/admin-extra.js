(() => {
  'use strict';

  const page = document.body.dataset.page || '';
  if (!['products', 'coupons', 'newsletter', 'messages'].includes(page)) return;

  const db = window.MegaDB;
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];

  const esc = (s = '') =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const date = (v) =>
    v
      ? new Intl.DateTimeFormat('fr-MA', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(v))
      : '-';
  const money = (v) => new Intl.NumberFormat('fr-MA', { maximumFractionDigits: 2 }).format(Number(v || 0)) + ' MAD';
  const notify = (msg, type = 'ok') => window.AdminUI?.toast?.(msg, type);
  const confirmModal = (opts) => (window.AdminUI?.confirm ? window.AdminUI.confirm(opts) : Promise.resolve(true));
  const refreshIcons = () => window.AdminUI?.refreshIcons?.();
  const uuid = () => db.uuid();
  const safe = (s) =>
    String(s || 'file')
      .normalize('NFKD')
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(-80) || 'file';

  function csvSafeCell(v) {
    const raw = String(v ?? '').replace(/\r?\n/g, ' ');
    const safe = /^[=+\-@\t\r]/.test(raw) ? "'" + raw : raw;
    return '"' + safe.replace(/"/g, '""') + '"';
  }

  function csvDownload(rows, name) {
    const csv = rows.map((r) => r.map(csvSafeCell).join(',')).join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 800);
  }

  // Client-side image compression to WebP via Canvas (max 1600px, quality 0.85)
  async function compressToWebP(file, maxDim = 1600, quality = 0.85) {
    if (!file || !file.type?.startsWith('image/')) return file;
    try {
      const bitmap = await createImageBitmap(file);
      let { width, height } = bitmap;
      if (width > maxDim || height > maxDim) {
        const ratio = Math.min(maxDim / width, maxDim / height);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bitmap, 0, 0, width, height);
      bitmap.close?.();

      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', quality));
      if (!blob || blob.type !== 'image/webp') return file;
      const baseName = safe(file.name).replace(/\.[a-z0-9]+$/i, '') || 'painting';
      return new File([blob], `${baseName}.webp`, { type: 'image/webp' });
    } catch {
      return file;
    }
  }

  async function uploadImage(file, productId, kind = 'secondary') {
    const compressed = await compressToWebP(file);
    const bucket = (window.MB_ART_SUPABASE || {}).storageBucket || 'product-images';
    const path = `products/${productId}/${Date.now()}-${kind}-${safe(compressed.name)}`;
    await db.storageUpload(bucket, path, compressed, { upsert: true });
    return { path, url: db.storagePublicUrl(bucket, path) };
  }

  // ============================================================
  // ARTWORKS / PRODUCTS (Unique originals, WebP DnD, Reorder, Sold)
  // ============================================================
  let products = [];
  let pendingMainFile = null;
  // Secondary queue entries: { kind: 'existing', id, storage_path, url } | { kind: 'new', file, previewUrl }
  let secondaryQueue = [];
  let removedExistingSecondary = [];

  function slugify(str) {
    return String(str || '')
      .trim()
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  function renderMainPreview(url) {
    const box = $('#mainImagePreview');
    if (!box) return;
    if (!url) {
      box.innerHTML = '';
      return;
    }
    box.innerHTML = `
      <div class="file-preview">
        <img src="${esc(url)}" alt="">
        <div class="file-preview-actions">
          <button type="button" data-clear-main aria-label="Retirer l’image"><i data-lucide="x" aria-hidden="true"></i></button>
        </div>
      </div>
    `;
    $('[data-clear-main]', box)?.addEventListener('click', () => {
      pendingMainFile = null;
      if ($('#mainImage')) $('#mainImage').value = '';
      const f = $('#productForm');
      if (f) {
        f.elements.main_image_url.value = '';
        f.elements.main_image_path.value = '';
      }
      renderMainPreview('');
    });
    refreshIcons();
  }

  function renderSecondaryPreviews() {
    const box = $('#secondaryPreview');
    if (!box) return;
    if (!secondaryQueue.length) {
      box.innerHTML = '';
      return;
    }
    box.innerHTML = secondaryQueue
      .map(
        (item, idx) => `
      <div class="file-preview">
        <img src="${esc(item.url || item.previewUrl)}" alt="">
        <div class="file-preview-actions">
          <button type="button" data-sec-left="${idx}" ${idx === 0 ? 'disabled' : ''} aria-label="Déplacer avant"><i data-lucide="chevron-left" aria-hidden="true"></i></button>
          <button type="button" data-sec-right="${idx}" ${idx === secondaryQueue.length - 1 ? 'disabled' : ''} aria-label="Déplacer après"><i data-lucide="chevron-right" aria-hidden="true"></i></button>
          <button type="button" data-sec-del="${idx}" aria-label="Supprimer"><i data-lucide="trash-2" aria-hidden="true"></i></button>
        </div>
      </div>`
      )
      .join('');

    $$('[data-sec-left]', box).forEach((b) =>
      b.addEventListener('click', () => {
        const i = Number(b.dataset.secLeft);
        if (i <= 0) return;
        [secondaryQueue[i - 1], secondaryQueue[i]] = [secondaryQueue[i], secondaryQueue[i - 1]];
        renderSecondaryPreviews();
      })
    );
    $$('[data-sec-right]', box).forEach((b) =>
      b.addEventListener('click', () => {
        const i = Number(b.dataset.secRight);
        if (i >= secondaryQueue.length - 1) return;
        [secondaryQueue[i + 1], secondaryQueue[i]] = [secondaryQueue[i], secondaryQueue[i + 1]];
        renderSecondaryPreviews();
      })
    );
    $$('[data-sec-del]', box).forEach((b) =>
      b.addEventListener('click', () => {
        const i = Number(b.dataset.secDel);
        const [removed] = secondaryQueue.splice(i, 1);
        if (removed?.kind === 'existing') removedExistingSecondary.push(removed);
        if (removed?.previewUrl) URL.revokeObjectURL(removed.previewUrl);
        renderSecondaryPreviews();
      })
    );
    refreshIcons();
  }

  function wireDropzone(zoneSel, onFiles) {
    const zone = $(zoneSel);
    if (!zone) return;
    ['dragenter', 'dragover'].forEach((ev) =>
      zone.addEventListener(ev, (e) => {
        e.preventDefault();
        zone.classList.add('is-dragover');
      })
    );
    ['dragleave', 'drop'].forEach((ev) =>
      zone.addEventListener(ev, (e) => {
        e.preventDefault();
        zone.classList.remove('is-dragover');
      })
    );
    zone.addEventListener('drop', (e) => {
      const files = [...(e.dataTransfer?.files || [])].filter((f) => f.type?.startsWith('image/'));
      if (files.length) onFiles(files);
    });
  }

  function switchLangTab(langCode) {
    $$('[data-lang-tab]').forEach((b) => {
      const on = b.dataset.langTab === langCode;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
    });
    $$('[data-lang-pane]').forEach((p) => p.classList.toggle('active', p.dataset.langPane === langCode));
  }

  function generateSkuFromTitle(title) {
    const clean = slugify(title).replace(/-/g, '').toUpperCase().slice(0, 5) || 'WORK';
    const num = String((products.length || 0) + 1).padStart(3, '0');
    return `TIM-${clean}-${num}`;
  }

  function validateProductForm(form) {
    $$('[data-lang-tab]').forEach((t) => t.classList.remove('has-error'));
    let firstBadTab = null;
    let firstBadInput = null;

    for (const langCode of ['fr', 'ar', 'en']) {
      const pane = $(`[data-lang-pane="${langCode}"]`, form);
      const invalid = [...pane.querySelectorAll('[required]')].find((el) => !el.value.trim());
      if (invalid) {
        $(`[data-lang-tab="${langCode}"]`, form)?.classList.add('has-error');
        if (!firstBadTab) {
          firstBadTab = langCode;
          firstBadInput = invalid;
        }
      }
    }

    if (firstBadTab) {
      switchLangTab(firstBadTab);
      firstBadInput?.focus();
      notify(`Complétez les champs obligatoires dans l’onglet ${firstBadTab.toUpperCase()}.`, 'error');
      return false;
    }

    // Auto-fill slug and SKU from FR title if user left Advanced empty
    const titleFr = form.elements.name_fr?.value?.trim() || '';
    if (form.elements.legacy_key && !form.elements.legacy_key.value.trim()) {
      form.elements.legacy_key.value = slugify(titleFr) || `oeuvre-${Date.now().toString(36)}`;
    }
    if (form.elements.sku && !form.elements.sku.value.trim()) {
      form.elements.sku.value = generateSkuFromTitle(titleFr);
    }

    const coreInvalid = [...form.querySelectorAll('.form-section [required]')].find((el) => !el.value.trim());
    if (coreInvalid) {
      coreInvalid.focus();
      notify('Vérifiez le prix de l’œuvre.', 'error');
      return false;
    }

    return true;
  }

  function resolveAvailability(p) {
    const raw = String(p?.availability || '').toLowerCase();
    if (['available', 'reserved', 'sold', 'unavailable'].includes(raw)) return raw;
    if (Number(p?.stock_qty ?? 1) > 0) return 'available';
    return p?.manual_sold ? 'sold' : 'unavailable';
  }

  const AVAIL_META = {
    available: { label: 'Disponible', cls: 'avail-available' },
    reserved: { label: 'Réservée', cls: 'avail-reserved' },
    sold: { label: 'Vendue', cls: 'avail-sold' },
    unavailable: { label: 'Indisponible', cls: 'avail-unavailable' }
  };

  function hasAvailabilitySchema() {
    return products.some((p) => Object.prototype.hasOwnProperty.call(p, 'manual_sold') || Object.prototype.hasOwnProperty.call(p, 'availability'));
  }

  function productPayload(form) {
    const fd = new FormData(form);
    const slug = slugify(fd.get('legacy_key'));
    const stockMode = String(fd.get('stock_qty') ?? '1');
    const stockQty = stockMode === '1' ? 1 : 0;
    const manualSold = stockMode === '0_sold';
    const payload = {
      options: { sizes: [], frames: [] },
      sku: String(fd.get('sku') || '').trim() || null,
      legacy_key: slug,
      slug,
      slug_fr: slug,
      slug_ar: slug,
      slug_en: slug,
      category: String(fd.get('category') || '').trim() || null,
      price_old: fd.get('price_old') ? Number(fd.get('price_old')) : null,
      price_new: Number(fd.get('price_new') || 0),
      stock_qty: stockQty,
      orientation: fd.get('orientation') || 'portrait',
      status: fd.get('status') || 'active',
      featured: fd.get('featured') === 'on',
      is_new: fd.get('is_new') === 'on',
      name_fr: String(fd.get('name_fr') || '').trim(),
      short_description_fr: String(fd.get('short_description_fr') || '').trim(),
      description_fr: String(fd.get('description_fr') || '').trim(),
      name_ar: String(fd.get('name_ar') || '').trim(),
      short_description_ar: String(fd.get('short_description_ar') || '').trim(),
      description_ar: String(fd.get('description_ar') || '').trim(),
      name_en: String(fd.get('name_en') || '').trim(),
      short_description_en: String(fd.get('short_description_en') || '').trim(),
      description_en: String(fd.get('description_en') || '').trim()
    };

    if (hasAvailabilitySchema()) {
      payload.manual_sold = manualSold;
    }

    // Artwork metadata columns added by migrations/001_timarts.sql
    const widthVal = fd.get('width_cm');
    const heightVal = fd.get('height_cm');
    const yearVal = fd.get('year');
    const techVal = String(fd.get('technique') || '').trim();
    if (widthVal !== null && widthVal !== '') payload.width_cm = Number(widthVal);
    if (heightVal !== null && heightVal !== '') payload.height_cm = Number(heightVal);
    if (yearVal !== null && yearVal !== '') payload.year = Number(yearVal);
    if (techVal) payload.technique = techVal;

    return payload;
  }

  function resetProduct() {
    const f = $('#productForm');
    if (!f) return;
    f.reset();
    f.elements.id.value = '';
    f.elements.main_image_url.value = '';
    f.elements.main_image_path.value = '';
    f.elements.stock_qty.value = '1';
    f.elements.status.value = 'active';
    if (f.elements.legacy_key) f.elements.legacy_key.dataset.manual = '';
    if (f.elements.sku) f.elements.sku.dataset.manual = '';
    if ($('#productAdvanced')) $('#productAdvanced').open = false;
    pendingMainFile = null;
    secondaryQueue.forEach((x) => x.previewUrl && URL.revokeObjectURL(x.previewUrl));
    secondaryQueue = [];
    removedExistingSecondary = [];
    $('#productFormTitle').textContent = 'Ajouter une œuvre';
    renderMainPreview('');
    renderSecondaryPreviews();
    $$('[data-lang-tab]').forEach((t) => t.classList.remove('has-error'));
    switchLangTab('fr');
  }

  function safeAdminImg(url) {
    const s = String(url || '').trim();
    if (!s) return 'assets/brand/mark-transparent.png';
    if (/^(?:https?:\/\/|blob:|data:image\/(?:png|jpeg|webp|avif|gif|svg\+xml)[;,]|(?:\.?\/)?[a-z0-9_./-]+$)/i.test(s)) return s;
    return 'assets/brand/mark-transparent.png';
  }

  function productCard(p) {
    const avail = resolveAvailability(p);
    const meta = AVAIL_META[avail] || AVAIL_META.unavailable;
    const isSold = avail === 'sold';
    const isReserved = avail === 'reserved';
    const dims = p.width_cm && p.height_cm ? `${p.width_cm} × ${p.height_cm} cm` : '';
    const subParts = [dims, p.technique, p.year, money(p.price_new)].filter(Boolean).join(' · ');
    const idAttr = esc(p.id);
    return `
      <div class="product-admin-card" data-product-card="${idAttr}">
        <img class="product-admin-thumb" src="${esc(safeAdminImg(p.main_image_url))}" alt="">
        <div>
          <strong>${esc(p.name_fr)}</strong>
          <div class="table-sub">${esc(subParts)}</div>
          <div class="tag-list">
            <span class="status ${esc(meta.cls)}">${esc(meta.label)}</span>
            <span class="tag">${esc(p.status)}</span>
            ${p.featured ? '<span class="tag">Mise en avant</span>' : ''}
          </div>
        </div>
        <div class="row-actions">
          ${isReserved
            ? `<a class="btn btn-sm btn-secondary" href="orders.html">Voir commande</a>`
            : `<button type="button" class="btn btn-sm ${avail !== 'available' ? 'btn-success' : 'btn-neutral'}" data-toggle-sold="${idAttr}">
                ${avail !== 'available' ? 'Remettre disponible' : 'Marquer vendue'}
              </button>`}
          <button type="button" class="btn btn-sm btn-secondary" data-edit-product="${idAttr}">Modifier</button>
          <button type="button" class="btn btn-sm btn-danger-soft" data-delete-product="${idAttr}">Supprimer</button>
        </div>
      </div>
    `;
  }

  function renderProducts() {
    const q = ($('#productSearch')?.value || '').toLowerCase();
    const availFilter = $('#productAvailabilityFilter')?.value || 'all';
    const rows = products.filter((p) => {
      const matchesQ = !q || [p.name_fr, p.name_ar, p.name_en, p.sku, p.legacy_key, p.technique].join(' ').toLowerCase().includes(q);
      const matchesAvail = availFilter === 'all' || resolveAvailability(p) === availFilter;
      return matchesQ && matchesAvail;
    });
    $('#productCount').textContent = `${rows.length}${availFilter !== 'all' || q ? ' / ' + products.length : ''}`;
    $('#productList').innerHTML = rows.length
      ? rows.map(productCard).join('')
      : '<div class="empty-state"><strong>Aucune œuvre</strong><span>Modifiez le filtre ou ajoutez une peinture originale depuis le formulaire.</span></div>';

    $$('[data-toggle-sold]').forEach((b) => b.addEventListener('click', () => toggleSold(b.dataset.toggleSold)));
    $$('[data-edit-product]').forEach((b) => b.addEventListener('click', () => editProduct(b.dataset.editProduct)));
    $$('[data-delete-product]').forEach((b) => b.addEventListener('click', () => deleteProduct(b.dataset.deleteProduct)));
  }

  async function loadProducts() {
    const list = $('#productList');
    if (list && !products.length) {
      list.innerHTML = window.AdminUI?.skeletonCards ? window.AdminUI.skeletonCards(3, true) : '<div class="sk sk-card"></div>';
    }
    window.AdminUI?.progressStart?.();
    try {
      const { data } = await db.adminRest('products?select=*,product_images(*)&order=created_at.desc');
      products = Array.isArray(data) ? data : [];
      renderProducts();
    } finally {
      window.AdminUI?.progressDone?.();
    }
  }

  async function toggleSold(id) {
    const p = products.find((x) => x.id === id);
    if (!p) return;
    const current = resolveAvailability(p);
    const makeAvailable = current !== 'available';
    const nextQty = makeAvailable ? 1 : 0;
    const nextManual = !makeAvailable;

    if (!makeAvailable) {
      const ok = await confirmModal({
        title: `Marquer « ${p.name_fr} » comme vendue ?`,
        message: 'Utilisez cette action pour une vente hors site (galerie ou atelier). Elle apparaîtra comme « Vendue » sur timarts.com.',
        confirmLabel: 'Marquer vendue',
        danger: false
      });
      if (!ok) return;
    }

    const patchBody = { stock_qty: nextQty, updated_at: new Date().toISOString() };
    if (hasAvailabilitySchema()) patchBody.manual_sold = nextManual;

    try {
      try {
        await db.adminRest(`products?id=eq.${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: patchBody,
          headers: { Prefer: 'return=minimal' }
        });
      } catch (err) {
        // Graceful fallback if migration 001 has not been applied yet
        if (patchBody.manual_sold !== undefined && /manual_sold|column/i.test(String(err?.message || ''))) {
          delete patchBody.manual_sold;
          await db.adminRest(`products?id=eq.${encodeURIComponent(id)}`, {
            method: 'PATCH',
            body: patchBody,
            headers: { Prefer: 'return=minimal' }
          });
        } else {
          throw err;
        }
      }
      p.stock_qty = nextQty;
      if (hasAvailabilitySchema()) {
        p.manual_sold = nextManual;
        p.availability = makeAvailable ? 'available' : 'sold';
      }
      renderProducts();
      notify(makeAvailable ? 'Œuvre remise disponible.' : 'Œuvre marquée comme vendue.');
    } catch (e) {
      notify(e.message, 'error');
    }
  }

  function editProduct(id) {
    const p = products.find((x) => x.id === id);
    const f = $('#productForm');
    if (!p || !f) return;
    resetProduct();

    const keys = [
      'sku', 'legacy_key', 'category', 'price_old', 'price_new',
      'width_cm', 'height_cm', 'year', 'technique', 'orientation', 'status',
      'featured', 'is_new',
      'name_fr', 'short_description_fr', 'description_fr',
      'name_ar', 'short_description_ar', 'description_ar',
      'name_en', 'short_description_en', 'description_en'
    ];
    keys.forEach((k) => {
      if (!f.elements[k] || p[k] == null) return;
      if (f.elements[k].type === 'checkbox') f.elements[k].checked = !!p[k];
      else f.elements[k].value = p[k];
    });
    if (f.elements.stock_qty) {
      const av = resolveAvailability(p);
      f.elements.stock_qty.value = av === 'available' ? '1' : av === 'sold' ? '0_sold' : '0_unavail';
    }
    f.elements.id.value = p.id;
    f.elements.main_image_url.value = p.main_image_url || '';
    f.elements.main_image_path.value = p.main_image_path || '';
    if (f.elements.legacy_key) f.elements.legacy_key.dataset.manual = '1';
    if (f.elements.sku) f.elements.sku.dataset.manual = '1';
    $('#productFormTitle').textContent = 'Modifier l’œuvre';

    renderMainPreview(p.main_image_url || '');
    secondaryQueue = [...(p.product_images || [])]
      .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
      .map((img) => ({ kind: 'existing', id: img.id, storage_path: img.storage_path, url: img.image_url }));
    renderSecondaryPreviews();
    scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function saveProduct(e) {
    e.preventDefault();
    const f = e.currentTarget;
    if (!validateProductForm(f)) return;

    const btn = f.querySelector('[type="submit"]');
    const status = $('#productStatus');
    window.MicroUI?.setSubmit?.(btn, 'loading', 'Enregistrement…');
    status.textContent = 'Compression WebP et enregistrement…';

    try {
      const existingId = f.elements.id.value;
      const id = existingId || uuid();
      const payload = { ...productPayload(f), updated_at: new Date().toISOString() };

      if (pendingMainFile) {
        const u = await uploadImage(pendingMainFile, id, 'main');
        payload.main_image_path = u.path;
        payload.main_image_url = u.url;
      } else if (!existingId && !f.elements.main_image_url.value) {
        throw new Error('L’image principale est obligatoire.');
      }

      const saved = await db.adminRest(
        existingId ? `products?id=eq.${encodeURIComponent(id)}` : 'products',
        {
          method: existingId ? 'PATCH' : 'POST',
          body: existingId ? payload : { id, ...payload },
          headers: { Prefer: 'return=representation' }
        }
      );
      const productId = Array.isArray(saved) ? saved[0]?.id : saved?.id;
      if (!productId) {
        throw new Error('Œuvre non enregistrée (supprimée ou accès refusé). Cliquez sur « Réinitialiser » puis réessayez.');
      }

      // Delete removed secondary images from DB & Storage
      const bucket = (window.MB_ART_SUPABASE || {}).storageBucket || 'product-images';
      for (const rem of removedExistingSecondary) {
        await db.adminRest(`product_images?id=eq.${encodeURIComponent(rem.id)}`, {
          method: 'DELETE',
          headers: { Prefer: 'return=minimal' }
        });
        if (rem.storage_path) {
          try {
            await db.storageRemove(bucket, [rem.storage_path]);
          } catch {}
        }
      }

      // Save reordered / new secondary images
      for (let i = 0; i < secondaryQueue.length; i++) {
        const item = secondaryQueue[i];
        if (item.kind === 'existing') {
          await db.adminRest(`product_images?id=eq.${encodeURIComponent(item.id)}`, {
            method: 'PATCH',
            body: { sort_order: i + 1 },
            headers: { Prefer: 'return=minimal' }
          });
        } else if (item.kind === 'new') {
          const u = await uploadImage(item.file, id, 'secondary');
          await db.adminRest('product_images', {
            method: 'POST',
            body: {
              product_id: productId,
              storage_path: u.path,
              image_url: u.url,
              sort_order: i + 1,
              alt_fr: payload.name_fr,
              alt_ar: payload.name_ar,
              alt_en: payload.name_en
            },
            headers: { Prefer: 'return=minimal' }
          });
        }
      }

      notify(existingId ? 'Œuvre mise à jour.' : 'Œuvre ajoutée.');
      status.textContent = 'Enregistré.';
      window.MicroUI?.setSubmit?.(btn, 'success', 'Enregistré');
      setTimeout(() => window.MicroUI?.setSubmit?.(btn, 'idle'), 1400);
      resetProduct();
      await loadProducts();
    } catch (err) {
      console.error(err);
      status.textContent = err.message || 'Erreur lors de l’enregistrement.';
      notify(status.textContent, 'error');
      window.MicroUI?.setSubmit?.(btn, 'error');
    }
  }

  async function deleteProduct(id) {
    const p = products.find((x) => x.id === id);
    if (!p) return;
    const ok = await confirmModal({
      title: `Supprimer « ${p.name_fr} » ?`,
      message: 'L’œuvre et ses photos seront définitivement supprimées.',
      confirmLabel: 'Supprimer',
      danger: true
    });
    if (!ok) return;

    try {
      const cardEl = $(`[data-product-card="${CSS.escape(id)}"]`);
      const paths = [p.main_image_path, ...(p.product_images || []).map((x) => x.storage_path)].filter(Boolean);
      await db.adminRest(`products?id=eq.${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Prefer: 'return=minimal' }
      });
      if (paths.length) {
        try {
          await db.storageRemove((window.MB_ART_SUPABASE || {}).storageBucket || 'product-images', paths);
        } catch {}
      }
      if ($('#productForm')?.elements.id.value === id) resetProduct();
      notify('Œuvre supprimée.');
      if (window.MicroUI?.collapseRow && cardEl) {
        window.MicroUI.collapseRow(cardEl, () => loadProducts());
      } else {
        await loadProducts();
      }
    } catch (e) {
      notify(e.message, 'error');
    }
  }

  function initProducts() {
    const f = $('#productForm');
    if (!f) return;

    $$('[data-lang-tab]').forEach((b) => b.addEventListener('click', () => switchLangTab(b.dataset.langTab)));

    // Auto-generate slug and SKU from FR title unless manually edited
    f.elements.legacy_key?.addEventListener('input', () => {
      f.elements.legacy_key.dataset.manual = f.elements.legacy_key.value.trim() ? '1' : '';
    });
    f.elements.sku?.addEventListener('input', () => {
      f.elements.sku.dataset.manual = f.elements.sku.value.trim() ? '1' : '';
    });
    f.elements.name_fr?.addEventListener('input', () => {
      const title = f.elements.name_fr.value.trim();
      if (f.elements.legacy_key && !f.elements.legacy_key.dataset.manual) {
        f.elements.legacy_key.value = slugify(title);
      }
      if (f.elements.sku && !f.elements.sku.dataset.manual) {
        f.elements.sku.value = title ? generateSkuFromTitle(title) : '';
      }
    });

    const handleMainFile = (file) => {
      if (!file) return;
      pendingMainFile = file;
      const preview = URL.createObjectURL(file);
      renderMainPreview(preview);
    };

    const handleSecondaryFiles = (files) => {
      files.forEach((file) => {
        secondaryQueue.push({ kind: 'new', file, previewUrl: URL.createObjectURL(file) });
      });
      renderSecondaryPreviews();
    };

    $('#mainImage')?.addEventListener('change', (e) => handleMainFile(e.target.files?.[0]));
    $('#secondaryImages')?.addEventListener('change', (e) => {
      handleSecondaryFiles([...(e.target.files || [])]);
      e.target.value = '';
    });

    wireDropzone('[data-dropzone="main"]', (files) => handleMainFile(files[0]));
    wireDropzone('[data-dropzone="secondary"]', handleSecondaryFiles);

    f.addEventListener('submit', saveProduct);
    $('#resetProduct')?.addEventListener('click', resetProduct);
    $('#newProduct')?.addEventListener('click', () => {
      resetProduct();
      scrollTo({ top: 0, behavior: 'smooth' });
    });
    $('#productAvailabilityFilter')?.addEventListener('change', renderProducts);
    $('#productSearch')?.addEventListener('input', renderProducts);
    loadProducts().catch((e) => notify(e.message, 'error'));
  }

  // ============================================================
  // COUPONS
  // ============================================================
  let coupons = [];
  let couponProducts = [];

  async function loadCouponData() {
    if (!$('#couponList').children.length) {
      $('#couponList').innerHTML = window.AdminUI?.skeletonCards ? window.AdminUI.skeletonCards(3, false) : '<div class="sk sk-card"></div>';
    }
    window.AdminUI?.progressStart?.();
    try {
      const [{ data: ps }, { data: cs }] = await Promise.all([
        db.adminRest('products?select=id,name_fr,legacy_key,status&order=name_fr.asc'),
        db.adminRest('coupons?select=*,coupon_products(product_id)&order=created_at.desc')
      ]);
      couponProducts = Array.isArray(ps) ? ps : [];
      coupons = Array.isArray(cs) ? cs : [];
      const sel = $('#couponProducts');
      if (sel) {
        sel.innerHTML = couponProducts
          .map((p) => `<option value="${esc(p.id)}">${esc(p.name_fr)}${p.status !== 'active' ? ' [' + esc(p.status) + ']' : ''}</option>`)
          .join('');
      }
      renderCoupons();
    } finally {
      window.AdminUI?.progressDone?.();
    }
  }

  function resetCoupon() {
    const f = $('#couponForm');
    if (!f) return;
    f.reset();
    f.elements.id.value = '';
    f.elements.active.checked = true;
    $('#couponFormTitle').textContent = 'Nouveau coupon';
    [...$('#couponProducts').options].forEach((o) => (o.selected = false));
  }

  function couponCard(c) {
    const names = (c.coupon_products || [])
      .map((m) => couponProducts.find((p) => p.id === m.product_id)?.name_fr)
      .filter(Boolean)
      .join(', ');
    const idAttr = esc(c.id);
    return `
      <div class="message-card">
        <div class="message-head">
          <div>
            <strong>${esc(c.code)}</strong>
            <div class="table-sub">${c.discount_type === 'percent' ? Number(c.discount_value) + '%' : money(c.discount_value)} · ${Number(c.redemptions || 0)} utilisation(s)</div>
          </div>
          <span class="status ${c.active ? 'approved' : 'rejected'}">${c.active ? 'Actif' : 'Inactif'}</span>
        </div>
        <p class="table-sub">${esc(names || 'Aucune œuvre associée')}</p>
        <div class="message-actions">
          <button type="button" class="btn btn-sm btn-secondary" data-edit-coupon="${idAttr}">Modifier</button>
          <button type="button" class="btn btn-sm btn-danger-soft" data-delete-coupon="${idAttr}">Supprimer</button>
        </div>
      </div>
    `;
  }

  function renderCoupons() {
    $('#couponCount').textContent = `${coupons.length} coupon(s)`;
    $('#couponList').innerHTML = coupons.length
      ? coupons.map(couponCard).join('')
      : '<div class="empty-state"><strong>Aucun coupon</strong></div>';
    $$('[data-edit-coupon]').forEach((b) => b.addEventListener('click', () => editCoupon(b.dataset.editCoupon)));
    $$('[data-delete-coupon]').forEach((b) => b.addEventListener('click', () => deleteCoupon(b.dataset.deleteCoupon)));
  }

  function editCoupon(id) {
    const c = coupons.find((x) => x.id === id);
    const f = $('#couponForm');
    if (!c || !f) return;
    resetCoupon();
    for (const k of ['code', 'discount_type', 'discount_value', 'min_order_amount', 'max_redemptions']) {
      if (f.elements[k] && c[k] != null) f.elements[k].value = c[k];
    }
    f.elements.id.value = c.id;
    f.elements.active.checked = !!c.active;
    const local = (v) => (v ? new Date(v).toISOString().slice(0, 16) : '');
    f.elements.starts_at.value = local(c.starts_at);
    f.elements.ends_at.value = local(c.ends_at);
    const ids = new Set((c.coupon_products || []).map((x) => x.product_id));
    [...$('#couponProducts').options].forEach((o) => (o.selected = ids.has(o.value)));
    $('#couponFormTitle').textContent = 'Modifier le coupon';
    scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function saveCoupon(e) {
    e.preventDefault();
    const f = e.currentTarget;
    const ids = [...$('#couponProducts').selectedOptions].map((o) => o.value);
    if (!ids.length) {
      notify('Sélectionnez au moins une œuvre.', 'error');
      return;
    }
    const btn = f.querySelector('[type="submit"]');
    btn.disabled = true;
    try {
      const fd = new FormData(f);
      const id = fd.get('id') || uuid();
      const payload = {
        code: String(fd.get('code')).trim().toUpperCase(),
        discount_type: fd.get('discount_type'),
        discount_value: Number(fd.get('discount_value')),
        min_order_amount: Number(fd.get('min_order_amount') || 0),
        max_redemptions: fd.get('max_redemptions') ? Number(fd.get('max_redemptions')) : null,
        starts_at: fd.get('starts_at') ? new Date(fd.get('starts_at')).toISOString() : null,
        ends_at: fd.get('ends_at') ? new Date(fd.get('ends_at')).toISOString() : null,
        active: fd.get('active') === 'on',
        updated_at: new Date().toISOString()
      };
      if (fd.get('id')) {
        await db.adminRest(`coupons?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', body: payload, headers: { Prefer: 'return=minimal' } });
      } else {
        await db.adminRest('coupons', { method: 'POST', body: { id, ...payload }, headers: { Prefer: 'return=minimal' } });
      }
      await db.adminRest(`coupon_products?coupon_id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      await db.adminRest('coupon_products', { method: 'POST', body: ids.map((product_id) => ({ coupon_id: id, product_id })), headers: { Prefer: 'return=minimal' } });
      notify('Coupon enregistré.');
      resetCoupon();
      await loadCouponData();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  }

  async function deleteCoupon(id) {
    const ok = await confirmModal({
      title: 'Supprimer ce coupon ?',
      message: 'Cette suppression est définitive.',
      confirmLabel: 'Supprimer',
      danger: true
    });
    if (!ok) return;
    try {
      await db.adminRest(`coupons?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      notify('Coupon supprimé.');
      await loadCouponData();
    } catch (e) {
      notify(e.message, 'error');
    }
  }

  function initCoupons() {
    const f = $('#couponForm');
    if (!f) return;
    f.addEventListener('submit', saveCoupon);
    $('#resetCoupon')?.addEventListener('click', resetCoupon);
    loadCouponData().catch((e) => notify(e.message, 'error'));
  }

  // ============================================================
  // NEWSLETTER (with pagination & skeletons)
  // ============================================================
  let subscribers = [];
  let subPage = 1;
  const SUB_PAGE_SIZE = 20;

  async function loadSubscribers() {
    const tb = $('#subscriberBody');
    if (tb && !subscribers.length) {
      tb.innerHTML = window.AdminUI?.skeletonTableRows ? window.AdminUI.skeletonTableRows(6, 4) : '<tr><td colspan="6"><div class="sk sk-row"></div></td></tr>';
    }
    window.AdminUI?.progressStart?.();
    try {
      const { data } = await db.adminRest('newsletter_subscribers?select=*&order=created_at.desc&limit=2000');
      subscribers = Array.isArray(data) ? data : [];
      renderSubscribers();
    } finally {
      window.AdminUI?.progressDone?.();
    }
  }

  function filteredSubscribers() {
    const q = ($('#subscriberSearch')?.value || '').toLowerCase();
    const st = $('#subscriberFilter')?.value || 'all';
    return subscribers.filter((s) => (!q || s.email.toLowerCase().includes(q)) && (st === 'all' || s.status === st));
  }

  function renderSubscribers() {
    const all = filteredSubscribers();
    const totalPages = Math.max(1, Math.ceil(all.length / SUB_PAGE_SIZE));
    subPage = Math.min(subPage, totalPages);
    const rows = all.slice((subPage - 1) * SUB_PAGE_SIZE, subPage * SUB_PAGE_SIZE);
    const tb = $('#subscriberBody');

    tb.innerHTML = rows.length
      ? rows
          .map(
            (s) => `
          <tr>
            <td data-label="E-mail"><strong>${esc(s.email)}</strong></td>
            <td data-label="Langue">${esc(s.language || '')}</td>
            <td data-label="Source">${esc(s.source || '')}</td>
            <td data-label="Statut"><span class="status ${s.status === 'subscribed' ? 'approved' : 'rejected'}">${esc(s.status)}</span></td>
            <td data-label="Date">${date(s.created_at)}</td>
            <td data-label="Actions" class="text-right">
              <button type="button" class="action-btn" title="Changer le statut" aria-label="Changer le statut" data-toggle-subscriber="${esc(s.id)}"><i data-lucide="repeat" aria-hidden="true"></i></button>
              <button type="button" class="action-btn" title="Supprimer" aria-label="Supprimer" data-delete-subscriber="${esc(s.id)}"><i data-lucide="trash-2" aria-hidden="true"></i></button>
            </td>
          </tr>`
          )
          .join('')
      : '<tr><td colspan="6"><div class="empty-state"><strong>Aucun abonné</strong></div></td></tr>';

    $$('[data-toggle-subscriber]', tb).forEach((b) => b.addEventListener('click', () => toggleSubscriber(b.dataset.toggleSubscriber)));
    $$('[data-delete-subscriber]', tb).forEach((b) => b.addEventListener('click', () => deleteSubscriber(b.dataset.deleteSubscriber)));

    const pag = $('#subscriberPagination');
    if (pag) {
      pag.innerHTML = `
        <span>${all.length} abonné(s) · Page ${subPage} / ${totalPages}</span>
        <div class="pagination-actions">
          <button type="button" class="btn btn-sm btn-secondary" data-sub-prev ${subPage <= 1 ? 'disabled' : ''}>Précédent</button>
          <button type="button" class="btn btn-sm btn-secondary" data-sub-next ${subPage >= totalPages ? 'disabled' : ''}>Suivant</button>
        </div>
      `;
      $('[data-sub-prev]', pag)?.addEventListener('click', () => {
        subPage = Math.max(1, subPage - 1);
        renderSubscribers();
      });
      $('[data-sub-next]', pag)?.addEventListener('click', () => {
        subPage = Math.min(totalPages, subPage + 1);
        renderSubscribers();
      });
    }
    refreshIcons();
  }

  async function toggleSubscriber(id) {
    const s = subscribers.find((x) => x.id === id);
    if (!s) return;
    const status = s.status === 'subscribed' ? 'unsubscribed' : 'subscribed';
    try {
      await db.adminRest(`newsletter_subscribers?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: { status, updated_at: new Date().toISOString() },
        headers: { Prefer: 'return=minimal' }
      });
      await loadSubscribers();
      window.AdminUI?.loadNavCounts?.();
    } catch (e) {
      notify(e.message, 'error');
    }
  }

  async function deleteSubscriber(id) {
    const ok = await confirmModal({
      title: 'Supprimer cet abonné ?',
      message: 'Cette adresse sera retirée définitivement.',
      confirmLabel: 'Supprimer',
      danger: true
    });
    if (!ok) return;
    try {
      await db.adminRest(`newsletter_subscribers?id=eq.${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Prefer: 'return=minimal' }
      });
      await loadSubscribers();
      window.AdminUI?.loadNavCounts?.();
      notify('Abonné supprimé.');
    } catch (e) {
      notify(e.message, 'error');
    }
  }

  function initNewsletter() {
    if (!$('#subscriberBody')) return;
    $('#subscriberSearch')?.addEventListener('input', () => {
      subPage = 1;
      renderSubscribers();
    });
    $('#subscriberFilter')?.addEventListener('change', () => {
      subPage = 1;
      renderSubscribers();
    });
    $('#exportSubscribers')?.addEventListener('click', () => {
      const rows = filteredSubscribers();
      csvDownload(
        [['Email', 'Langue', 'Source', 'Statut', 'Date'], ...rows.map((s) => [s.email, s.language, s.source, s.status, s.created_at])],
        `timarts-newsletter-${new Date().toISOString().slice(0, 10)}.csv`
      );
      notify(`${rows.length} abonné(s) exporté(s).`);
    });
    loadSubscribers().catch((e) => notify(e.message, 'error'));
  }

  // ============================================================
  // MESSAGES
  // ============================================================
  let messages = [];

  async function loadMessages() {
    const list = $('#messageList');
    if (list && !messages.length) {
      list.innerHTML = window.AdminUI?.skeletonCards ? window.AdminUI.skeletonCards(3, false) : '<div class="sk sk-card"></div>';
    }
    window.AdminUI?.progressStart?.();
    try {
      const { data } = await db.adminRest('messages?select=*&order=created_at.desc&limit=1000');
      messages = Array.isArray(data) ? data : [];
      renderMessages();
    } finally {
      window.AdminUI?.progressDone?.();
    }
  }

  function filteredMessages() {
    const q = ($('#messageSearch')?.value || '').toLowerCase();
    const st = $('#messageFilter')?.value || 'all';
    return messages.filter(
      (m) => (!q || [m.name, m.email, m.phone, m.subject, m.message].join(' ').toLowerCase().includes(q)) && (st === 'all' || m.status === st)
    );
  }

  function renderMessages() {
    const list = $('#messageList');
    const rows = filteredMessages();
    list.innerHTML = rows.length
      ? rows
          .map((m) => {
            const idAttr = esc(m.id);
            const digits = String(m.phone || '').replace(/\D/g, '').replace(/^0/, '212');
            return `
            <article class="message-card ${m.status === 'new' ? 'unread' : ''}">
              <div class="message-head">
                <div><strong>${esc(m.name)}</strong><div class="table-sub">${date(m.created_at)} · ${esc(m.language || '')}</div></div>
                <span class="status ${m.status === 'new' ? 'pending' : m.status === 'replied' ? 'approved' : ''}">${esc(m.status)}</span>
              </div>
              <div class="table-sub">${esc(m.email || '')}${m.email && m.phone ? ' · ' : ''}${esc(m.phone || '')}${m.subject ? ' · ' + esc(m.subject) : ''}</div>
              <div class="message-body">${esc(m.message)}</div>
              <div class="message-actions">
                ${m.phone ? `<a class="btn btn-sm btn-call" href="tel:${esc(String(m.phone).replace(/\s/g, ''))}"><i data-lucide="phone" aria-hidden="true"></i><span>Appeler</span></a>` : ''}
                ${m.phone ? `<a class="btn btn-sm btn-whatsapp" target="_blank" rel="noopener" href="https://wa.me/${esc(digits)}"><img src="https://cdn.simpleicons.org/whatsapp/FFFFFF" width="14" height="14" alt="" aria-hidden="true"><span>WhatsApp</span></a>` : ''}
                ${m.email ? `<a class="btn btn-sm btn-secondary" href="mailto:${encodeURIComponent(m.email)}">E-mail</a>` : ''}
                <button type="button" class="btn btn-sm btn-secondary" data-message-status="read" data-id="${idAttr}">Lu</button>
                <button type="button" class="btn btn-sm btn-success" data-message-status="replied" data-id="${idAttr}">Répondu</button>
                <button type="button" class="btn btn-sm btn-neutral" data-message-status="archived" data-id="${idAttr}">Archiver</button>
                <button type="button" class="btn btn-sm btn-danger-soft" data-delete-message="${idAttr}">Supprimer</button>
              </div>
            </article>`;
          })
          .join('')
      : '<div class="empty-state"><strong>Aucun message</strong></div>';

    $$('[data-message-status]', list).forEach((b) => b.addEventListener('click', () => setMessageStatus(b.dataset.id, b.dataset.messageStatus)));
    $$('[data-delete-message]', list).forEach((b) => b.addEventListener('click', () => deleteMessage(b.dataset.deleteMessage)));
    refreshIcons();
  }

  async function setMessageStatus(id, status) {
    try {
      await db.adminRest(`messages?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: { status, updated_at: new Date().toISOString() },
        headers: { Prefer: 'return=minimal' }
      });
      await loadMessages();
      window.AdminUI?.loadNavCounts?.();
    } catch (e) {
      notify(e.message, 'error');
    }
  }

  async function deleteMessage(id) {
    const ok = await confirmModal({
      title: 'Supprimer ce message ?',
      message: 'Cette suppression est définitive.',
      confirmLabel: 'Supprimer',
      danger: true
    });
    if (!ok) return;
    try {
      await db.adminRest(`messages?id=eq.${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Prefer: 'return=minimal' }
      });
      await loadMessages();
      window.AdminUI?.loadNavCounts?.();
      notify('Message supprimé.');
    } catch (e) {
      notify(e.message, 'error');
    }
  }

  function initMessages() {
    if (!$('#messageList')) return;
    $('#messageSearch')?.addEventListener('input', renderMessages);
    $('#messageFilter')?.addEventListener('change', renderMessages);
    loadMessages().catch((e) => notify(e.message, 'error'));
  }

  async function refresh() {
    if (page === 'products') return loadProducts();
    if (page === 'coupons') return loadCouponData();
    if (page === 'newsletter') return loadSubscribers();
    if (page === 'messages') return loadMessages();
  }

  window.MBAdminPage = { refresh };

  async function boot() {
    const s = await window.AdminAuth.requireAdmin();
    if (!s) return;
    if (page === 'products') initProducts();
    if (page === 'coupons') initCoupons();
    if (page === 'newsletter') initNewsletter();
    if (page === 'messages') initMessages();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();
