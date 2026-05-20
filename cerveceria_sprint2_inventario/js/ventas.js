/* ============================================================
   VENTAS.JS — Registro rápido de ventas (Sprint 3)
   ============================================================ */

const Ventas = (() => {

  let catalog     = [];
  let cart        = [];
  let branches    = [];
  let clients     = [];
  let selectedMethod = null;
  let selectedClient = null;
  let branchId    = null;

  const $ = id => document.getElementById(id);

  function fmt(n) {
    return '$' + Math.round(Number(n) || 0).toLocaleString('es-CO');
  }

  function normalizeProduct(raw) {
    const id = raw.idProduct ?? raw.id ?? raw.productId;
    return {
      id,
      code:   raw.code || `PRD-${String(id).padStart(3, '0')}`,
      name:   raw.name || raw.productName || 'Producto',
      price:  Number(raw.price ?? raw.unitPrice ?? 0),
      stock:  Number(raw.stock ?? 0),
      minStock: Number(raw.minStock ?? raw.min_stock ?? 0),
      type:   raw.type || raw.productType
    };
  }

  function normalizeClient(raw) {
    return {
      id:      raw.idClient ?? raw.id,
      name:    raw.name,
      telephone: raw.telephone,
      email:   raw.email,
      balance: Number(raw.balance ?? 0)
    };
  }

  async function init() {
    await loadBranches();
    await loadCatalog();
    await loadClients();
    attachListeners();
    renderCart();
  }

  function resolveBranchId() {
    const sel = $('sucursal-sel')?.value;
    if (sel) return parseInt(sel, 10);
    const userBranch = Auth.getUser()?.branchId;
    if (userBranch != null) return userBranch;
    return branches[0]?.id ?? null;
  }

  async function loadBranches() {
    try {
      const data = await API.branches.list({ size: 100 });
      branches = API.unwrapList(data).map(b => ({
        id:   b.id ?? b.idBranch,
        name: b.name
      }));
      const sel = $('sucursal-sel');
      if (!sel) return;
      sel.innerHTML = branches.map(b =>
        `<option value="${b.id}">${b.name}</option>`
      ).join('');
      branchId = resolveBranchId();
      if (branchId) sel.value = String(branchId);
    } catch (err) {
      UI.toast(err.message || 'No se pudieron cargar las sucursales.', 'error');
    }
  }

  async function loadCatalog() {
    branchId = resolveBranchId();
    if (!branchId) return;
    try {
      const data = await API.products.forSale(branchId);
      catalog = API.unwrapList(data)
        .map(normalizeProduct)
        .filter(p => p.stock > 0 || p.stock === undefined);
    } catch (err) {
      UI.toast(err.message || 'No se pudo cargar el catálogo.', 'error');
      catalog = [];
    }
  }

  async function loadClients(search = '') {
    try {
      const data = await API.clients.list({
        search: search || undefined,
        active: true,
        size: 100
      });
      clients = API.unwrapList(data).map(normalizeClient);
    } catch {
      clients = [];
    }
  }

  function attachListeners() {
    $('sucursal-sel')?.addEventListener('change', async () => {
      cart = [];
      await loadCatalog();
      renderCart();
    });

    const searchInput = $('product-search');
    const suggestionBox = $('product-suggestions');
    if (searchInput && suggestionBox) {
      const debounced = debounce(() => renderProductSuggestions(), 200);
      searchInput.addEventListener('input', debounced);
      searchInput.addEventListener('focus', () => {
        if (searchInput.value.trim()) renderProductSuggestions();
      });
      document.addEventListener('click', e => {
        if (!e.target.closest('.product-search-wrap')) {
          suggestionBox.classList.remove('open');
        }
      });
    }

    document.querySelectorAll('.pay-pill').forEach(pill => {
      pill.addEventListener('click', () => {
        document.querySelectorAll('.pay-pill').forEach(p => p.classList.remove('selected'));
        pill.classList.add('selected');
        selectedMethod = pill.dataset.method;
        $('payment-error').style.display = 'none';
        updateClientSection();
      });
    });

    $('client-search')?.addEventListener('input', debounce(async () => {
      await loadClients($('client-search').value.trim());
      renderClientSuggestions();
    }, 250));

    $('btn-confirmar')?.addEventListener('click', openConfirmModal);
    $('btn-do-confirm')?.addEventListener('click', submitSale);

    document.addEventListener('click', e => {
      if (!e.target.closest('.product-search-wrap')) {
        $('product-suggestions')?.classList.remove('open');
        $('client-suggestions')?.classList.remove('open');
      }
    });
  }

  function debounce(fn, ms) {
    let t;
    return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  }

  function updateClientSection() {
    const sec = $('client-section');
    const hint = $('client-hint');
    if (!sec) return;
    sec.style.display = '';
    if (hint) {
      hint.textContent = selectedMethod === 'CREDIT'
        ? 'Obligatorio para ventas a crédito (fiado).'
        : 'Opcional — asocia la venta a un cliente.';
    }
  }

  function renderProductSuggestions() {
    const q = ($('product-search')?.value || '').trim().toLowerCase();
    const box = $('product-suggestions');
    if (!box) return;
    if (!q) { box.classList.remove('open'); return; }

    const results = catalog.filter(p =>
      p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q)
    ).slice(0, 12);

    if (results.length === 0) {
      box.innerHTML = `<div class="suggestion-item"><span class="s-name" style="color:var(--gray-text)">Sin resultados</span></div>`;
    } else {
      box.innerHTML = results.map(p => `
        <div class="suggestion-item" data-id="${p.id}">
          <div>
            <div class="s-name">${esc(p.name)}</div>
            <div class="s-meta">${esc(p.code)} · Stock: ${p.stock}</div>
          </div>
          <span class="s-price">${fmt(p.price)}</span>
        </div>
      `).join('');
      box.querySelectorAll('.suggestion-item[data-id]').forEach(el => {
        el.addEventListener('click', () => addProduct(parseInt(el.dataset.id, 10)));
      });
    }
    box.classList.add('open');
  }

  function renderClientSuggestions() {
    const q = ($('client-search')?.value || '').trim().toLowerCase();
    const box = $('client-suggestions');
    if (!box || selectedClient) return;
    if (!q) { box.classList.remove('open'); box.innerHTML = ''; return; }

    const results = clients.filter(c =>
      c.name.toLowerCase().includes(q) ||
      (c.telephone && c.telephone.includes(q))
    ).slice(0, 8);

    box.innerHTML = results.length
      ? results.map(c => `
          <div class="suggestion-item" data-client-id="${c.id}">
            <div>
              <div class="s-name">${esc(c.name)}</div>
              <div class="s-meta">${esc(c.telephone || 'Sin teléfono')} · Saldo: ${fmt(c.balance)}</div>
            </div>
          </div>
        `).join('')
      : `<div class="suggestion-item"><span class="s-name" style="color:var(--gray-text)">Sin clientes</span></div>`;

    box.querySelectorAll('[data-client-id]').forEach(el => {
      el.addEventListener('click', () => selectClient(parseInt(el.dataset.clientId, 10)));
    });
    box.classList.add('open');
  }

  function selectClient(id) {
    const c = clients.find(x => x.id === id);
    if (!c) return;
    selectedClient = c;
    $('client-search').style.display = 'none';
    $('client-suggestions')?.classList.remove('open');
    $('client-selected').style.display = '';
    $('client-name-display').textContent = c.name;
    $('client-balance-display').textContent = `Saldo: ${fmt(c.balance)}`;
    $('client-error').style.display = 'none';
  }

  function clearClient() {
    selectedClient = null;
    const search = $('client-search');
    if (search) { search.value = ''; search.style.display = ''; }
    $('client-selected').style.display = 'none';
    $('client-suggestions')?.classList.remove('open');
  }

  function addProduct(id) {
    const product = catalog.find(p => p.id === id);
    if (!product) return;
    if (product.stock === 0) {
      UI.toast('Sin stock disponible.', 'error');
      return;
    }
    const existing = cart.find(i => i.product.id === id);
    if (existing) {
      existing.quantity = Math.min(existing.quantity + 1, product.stock);
    } else {
      cart.push({ product, quantity: 1 });
    }
    $('product-search').value = '';
    $('product-suggestions')?.classList.remove('open');
    UI.toast(`${product.name} agregado.`, 'success', 1500);
    renderCart();
  }

  function changeQty(idx, val) {
    const n = parseInt(val, 10);
    cart[idx].quantity = isNaN(n) || n < 1 ? 1 : n;
    renderCart();
  }

  function removeItem(idx) {
    cart.splice(idx, 1);
    renderCart();
  }

  function clearCart() {
    cart = [];
    selectedMethod = null;
    selectedClient = null;
    document.querySelectorAll('.pay-pill').forEach(p => p.classList.remove('selected'));
    $('product-search').value = '';
    clearClient();
    $('notes').value = '';
    $('stock-error').style.display = 'none';
    renderCart();
  }

  function renderCart() {
    const empty = $('empty-cart');
    const table = $('items-table');
    const tbody = $('items-body');
    if (!tbody) return;

    if (cart.length === 0) {
      if (empty) empty.style.display = '';
      if (table) table.style.display = 'none';
      recalculate();
      return;
    }

    if (empty) empty.style.display = 'none';
    if (table) table.style.display = '';
    let hasStockIssue = false;

    tbody.innerHTML = cart.map((item, idx) => {
      const over = item.quantity > item.product.stock;
      if (over) hasStockIssue = true;
      return `
        <tr class="${over ? 'out-of-stock' : ''}">
          <td>
            <div style="font-weight:500">${esc(item.product.name)}</div>
            <div style="font-size:11px;color:var(--gray-text)">${esc(item.product.code)}</div>
            <div style="font-size:11px;margin-top:2px" class="${item.product.stock <= item.product.minStock ? 'stock-low' : 'stock-ok'}">
              Stock: ${item.product.stock}
            </div>
          </td>
          <td style="text-align:center">
            <input class="qty-input ${over ? 'invalid' : ''}" type="number" min="1" max="${item.product.stock}"
                   value="${item.quantity}" onchange="Ventas.changeQty(${idx}, this.value)" />
          </td>
          <td style="text-align:right;color:var(--text-sub)">${fmt(item.product.price)}</td>
          <td style="text-align:right;font-weight:500">${fmt(item.product.price * item.quantity)}</td>
          <td style="text-align:center">
            <button type="button" class="remove-item" onclick="Ventas.removeItem(${idx})" title="Quitar">✕</button>
          </td>
        </tr>`;
    }).join('');

    const errBox = $('stock-error');
    if (errBox) errBox.style.display = hasStockIssue ? 'flex' : 'none';
    recalculate();
  }

  function recalculate() {
    const total = cart.reduce((s, i) => s + i.product.price * i.quantity, 0);
    const units = cart.reduce((s, i) => s + i.quantity, 0);
    if ($('total-display')) $('total-display').textContent = fmt(total);
    if ($('total-items-label')) {
      $('total-items-label').textContent = units === 1 ? '1 producto' : `${units} productos`;
    }
    if ($('items-count')) {
      $('items-count').textContent = cart.length === 1 ? '1 item' : `${cart.length} items`;
    }
  }

  function openConfirmModal() {
    if (cart.length === 0) {
      UI.toast('Agrega al menos un producto.', 'error');
      return;
    }
    if (!selectedMethod) {
      $('payment-error').style.display = 'flex';
      return;
    }
    if (selectedMethod === 'CREDIT' && !selectedClient) {
      $('client-error').style.display = 'flex';
      return;
    }
    if (cart.some(i => i.quantity > i.product.stock)) {
      UI.toast('Ajusta las cantidades: stock insuficiente.', 'error');
      return;
    }

    const total = cart.reduce((s, i) => s + i.product.price * i.quantity, 0);
    const labels = { CASH: 'Efectivo', CARD: 'Tarjeta', TRANSFER: 'Transferencia', CREDIT: 'Crédito (fiado)' };

    $('confirm-summary').innerHTML = `
      <p style="margin-bottom:10px"><strong>Resumen de la venta</strong></p>
      ${cart.map(i => `
        <div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px solid var(--gray-light)">
          <span>${esc(i.product.name)} × ${i.quantity}</span>
          <span style="font-weight:500">${fmt(i.product.price * i.quantity)}</span>
        </div>
      `).join('')}
      <div style="display:flex;justify-content:space-between;padding:12px 0 4px;font-size:15px">
        <strong>Total</strong>
        <strong style="color:var(--navy)">${fmt(total)}</strong>
      </div>
      <p style="color:var(--gray-text);font-size:12px;margin-top:4px">
        Método: <strong>${labels[selectedMethod]}</strong>
        ${selectedClient ? ` · Cliente: <strong>${esc(selectedClient.name)}</strong>` : ''}
      </p>`;

    $('modal-confirm').classList.add('open');
  }

  function buildSalePayload() {
    branchId = resolveBranchId();
    const details = cart.map(i => ({
      idProduct:  i.product.id,
      quantity:   i.quantity,
      unitPrice:  i.product.price,
      subtotal:   i.product.price * i.quantity
    }));
    const total = details.reduce((s, d) => s + d.subtotal, 0);
    return {
      idBranch:    branchId,
      idClient:    selectedClient?.id ?? null,
      paymentType: selectedMethod,
      notes:       $('notes')?.value?.trim() || null,
      total,
      details
    };
  }

  async function submitSale() {
    const btn = $('btn-do-confirm');
    UI.setLoading(btn, true);
    try {
      await API.sales.create(buildSalePayload());
      $('modal-confirm').classList.remove('open');
      UI.toast('¡Venta registrada exitosamente!', 'success');
      clearCart();
      await loadCatalog();
    } catch (err) {
      UI.toast(err.message || 'Error al registrar la venta.', 'error');
    } finally {
      UI.setLoading(btn, false);
    }
  }

  function esc(str) {
    return String(str || '').replace(/[&<>"']/g, c => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  return {
    init,
    addProduct,
    changeQty,
    removeItem,
    clearCart,
    clearClient,
    openConfirmModal,
    submitSale
  };

})();
