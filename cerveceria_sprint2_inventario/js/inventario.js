/* ============================================================
   INVENTARIO.JS — Cervecería Bodega Coco Bonita
   Inventario por sucursal (GET /inventory) y entradas (POST /inventory/entries)
   Catálogo de productos: pendiente en el backend (RF-INV-01)
   ============================================================ */

const Inventario = (() => {

  const PRODUCTS_API_READY = false;

  let productos   = [];
  let proveedores = [];
  let sucursales  = [];
  let editingId   = null;
  let entradaProductoId = null;

  const $ = id => document.getElementById(id);

  function branchName(idBranch) {
    const b = sucursales.find(s => s.id_branch === idBranch);
    return b?.name || '—';
  }

  /* ---- InventoryResponseDTO → fila de tabla ---- */
  function normalizeProduct(row) {
    if (!row) return row;
    const idBranch = row.idBranch ?? row.id_branch;
    return {
      id_product:    row.idProduct ?? row.id_product ?? row.productId,
      code:          row.code,
      name:          row.productName ?? row.name,
      description:   row.description,
      type:          row.productType ?? row.type,
      id_provider:   row.idProvider ?? row.id_provider,
      provider_name: row.providerName ?? row.provider_name,
      cost:          row.cost,
      price:         row.price,
      id_branch:     idBranch,
      branch_name:   row.branchName ?? row.branch_name ?? branchName(idBranch),
      stock:         row.stock ?? row.currentStock ?? 0,
      min_stock:     row.minStock ?? row.min_stock ?? 0
    };
  }

  function resolveBranchId() {
    const fromFilter = $('filter-sucursal')?.value;
    if (fromFilter) return parseInt(fromFilter, 10);
    const userBranch = Auth.getUser()?.branchId;
    if (userBranch != null) return userBranch;
    if (sucursales.length) return sucursales[0].id_branch;
    return null;
  }

  function toMovementPayload(form) {
    return {
      idProduct: form.id_product ?? form.idProduct,
      idBranch:  form.id_branch  ?? form.idBranch,
      quantity:  form.quantity,
      reason:    form.reason,
      notes:     form.notes
    };
  }

  function productsApiPending(action) {
    UI.toast(
      `La acción «${action}» del catálogo de productos estará disponible cuando el backend exponga /api/v1/products.`,
      'warning',
      5500
    );
  }

  /* ============================================================
     CARGA INICIAL
     ============================================================ */
  async function init() {
    await Promise.all([loadSucursales(), loadProveedores()]);
    await loadProductos();
    attachListeners();
    markPendingProductActions();
  }

  function markPendingProductActions() {
    if (PRODUCTS_API_READY) return;
    document.querySelectorAll('[data-products-api]').forEach(el => {
      el.title = 'Disponible cuando el backend implemente /api/v1/products';
      el.classList.add('btn-pending-api');
    });
  }

  async function loadProductos() {
    const idBranch = resolveBranchId();
    if (!idBranch) {
      renderTable([]);
      UI.toast('No hay sucursales cargadas. Verifica el backend.', 'warning');
      return;
    }

    const filterEl = $('filter-sucursal');
    if (filterEl && !filterEl.value) {
      filterEl.value = String(idBranch);
    }

    showTableSkeleton();
    try {
      const search = ($('search-input')?.value || '').trim();
      const data = await API.inventory.list({
        idBranch,
        search: search || undefined
      });
      productos = API.unwrapList(data).map(normalizeProduct);
      renderTable(applyStockFilter(productos));
      updateStockBadge();
      updateMetricCards(productos);
    } catch (err) {
      UI.toast(err.message, 'error');
      renderTable([]);
    }
  }

  async function loadSucursales() {
    try {
      const data = await API.branches.list({ size: 200 });
      sucursales = API.unwrapList(data).map(b => ({
        id_branch: b.id ?? b.idBranch ?? b.id_branch,
        name:      b.name
      }));
      ['filter-sucursal', 'form-sucursal', 'entrada-sucursal'].forEach(id => {
        populateSelect(id, sucursales, 'id_branch', 'name',
          id === 'filter-sucursal' ? 'Todas las sucursales' : 'Selecciona sucursal');
      });
    } catch (err) {
      UI.toast(err.message || 'No se pudieron cargar las sucursales.', 'error');
    }
  }

  async function loadProveedores() {
    try {
      const data = await API.providers.list();
      proveedores = API.unwrapList(data).map(p => ({
        id_provider: p.idProvider ?? p.id_provider ?? p.id,
        name:        p.name
      }));
      populateSelect('form-proveedor', proveedores, 'id_provider', 'name', 'Selecciona proveedor');
    } catch { /* silencioso — formulario de producto aún no operativo */ }
  }

  /* ============================================================
     RENDER TABLA
     ============================================================ */
  function renderTable(data) {
    const tbody = $('products-tbody');
    if (!tbody) return;

    const empty  = $('empty-state');
    const countEl = $('count-label');

    if (!data || data.length === 0) {
      tbody.innerHTML = '';
      if (empty)  empty.style.display  = 'flex';
      if (countEl) countEl.textContent = '0 productos';
      return;
    }

    if (empty)  empty.style.display  = 'none';
    if (countEl) countEl.textContent = `${data.length} producto${data.length !== 1 ? 's' : ''}`;

    tbody.innerHTML = data.map(buildRow).join('');
    tbody.querySelectorAll('tr').forEach((tr, i) => {
      tr.style.animationDelay = `${i * 25}ms`;
      tr.classList.add('row-fade-in');
    });
  }

  function buildRow(p) {
    const stock    = p.stock    ?? 0;
    const minStock = p.min_stock ?? 0;
    const isEmpty  = stock === 0;
    const isLow    = !isEmpty && stock <= minStock;
    const isOk     = !isEmpty && !isLow;

    const statusBadge = isEmpty
      ? `<span class="badge badge-red">Sin stock</span>`
      : isLow
        ? `<span class="badge badge-amber">Stock bajo ⚠</span>`
        : `<span class="badge badge-green">✓ OK</span>`;

    const stockCls = isEmpty ? 'num-red' : isLow ? 'num-amber' : 'num-green';

    const tipoBadge = {
      RESALE: `<span class="badge badge-blue">Reventa</span>`,
      SUPPLY: `<span class="badge badge-gray">Insumo</span>`,
      MADE:   `<span class="badge badge-navy">Elaborado</span>`
    }[p.type] || `<span class="badge badge-gray">${esc(p.type || '—')}</span>`;

    const code = p.code || `PRD-${String(p.id_product).padStart(3, '0')}`;

    return `
      <tr data-id="${p.id_product}">
        <td><code class="product-code">${esc(code)}</code></td>
        <td>
          <p class="fw-500" style="color:var(--text-main);margin-bottom:2px">${esc(p.name || '—')}</p>
          ${p.description ? `<p style="font-size:11px;color:var(--gray-text)">${esc(p.description)}</p>` : ''}
        </td>
        <td>${tipoBadge}</td>
        <td style="color:var(--text-sub)">${esc(p.provider_name || '—')}</td>
        <td class="text-right mono" style="color:var(--gray-text)">${p.cost != null ? '$' + fmt(p.cost) : '—'}</td>
        <td class="text-right mono fw-500" style="color:var(--navy)">${p.price != null ? '$' + fmt(p.price) : '—'}</td>
        <td>
          <div class="stock-display">
            <span class="stock-num ${stockCls}">${stock}</span>
            <span class="stock-min-label">mín. ${minStock}</span>
            ${isLow || isEmpty ? `<div class="stock-bar-wrap"><div class="stock-bar-fill" style="width:${isEmpty ? 0 : Math.min((stock / Math.max(minStock, 1)) * 100, 100)}%;background:${isEmpty ? 'var(--red)' : 'var(--amber)'}"></div></div>` : ''}
          </div>
        </td>
        <td style="color:var(--text-sub)">${esc(p.branch_name || '—')}</td>
        <td>${statusBadge}</td>
        <td>
          <div class="row-actions">
            <button class="btn btn-secondary btn-sm" title="Entrada de stock"
                    onclick="Inventario.openEntrada(${p.id_product})">
              + Stock
            </button>
            <button class="btn btn-secondary btn-sm" title="Editar producto (API pendiente)"
                    data-products-api onclick="Inventario.openEdit(${p.id_product})"
                    ${PRODUCTS_API_READY ? '' : 'disabled'}>
              Editar
            </button>
            <button class="btn btn-danger btn-sm btn-icon" title="Desactivar (API pendiente)"
                    data-products-api onclick="Inventario.confirmDelete(${p.id_product}, '${esc(p.name || '').replace(/'/g, "\\'")}')"
                    ${PRODUCTS_API_READY ? '' : 'disabled'}>
              ✕
            </button>
          </div>
        </td>
      </tr>`;
  }

  function showTableSkeleton() {
    const tbody = $('products-tbody');
    if (!tbody) return;
    tbody.innerHTML = Array(6).fill(0).map(() =>
      `<tr>${Array(10).fill(0).map(() =>
        `<td><div class="skeleton-line"></div></td>`).join('')}</tr>`
    ).join('');
  }

  function updateStockBadge() {
    const low = productos.filter(p => {
      const s = p.stock ?? 0;
      const ms = p.min_stock ?? 0;
      return s <= ms;
    }).length;

    const el = $('badge-stock');
    if (!el) return;
    el.textContent   = low;
    el.style.display = low > 0 ? 'inline-block' : 'none';

    const alertEl = $('stock-global-alert');
    if (alertEl) {
      if (low > 0) {
        alertEl.style.display = 'flex';
        const countNode = alertEl.querySelector('#stock-alert-count');
        if (countNode) {
          countNode.textContent = `${low} producto${low !== 1 ? 's' : ''}`;
        }
      } else {
        alertEl.style.display = 'none';
      }
    }
  }

  function updateMetricCards(data) {
    const total    = data.length;
    const lowCount = data.filter(p => (p.stock ?? 0) <= (p.min_stock ?? 0) && (p.stock ?? 0) > 0).length;
    const empty    = data.filter(p => (p.stock ?? 0) === 0).length;

    setText('metric-total', total);
    setText('metric-low',   lowCount);
    setText('metric-empty', empty);

    const lastMovDate = $('metric-last-mov');
    if (lastMovDate) lastMovDate.textContent = '—';
  }

  function setText(id, val) {
    const el = $(id);
    if (el) el.textContent = val;
  }

  function applyStockFilter(data) {
    const stockFil = $('filter-stock')?.value || '';
    if (!stockFil) return data;

    return data.filter(p => {
      const s  = p.stock    ?? 0;
      const ms = p.min_stock ?? 0;
      return (stockFil === 'ok'    && s > ms)     ||
             (stockFil === 'low'   && s <= ms && s > 0) ||
             (stockFil === 'empty' && s === 0);
    });
  }

  function attachListeners() {
    const debounce = (fn, ms) => {
      let t;
      return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
    };

    $('search-input')?.addEventListener('input', debounce(() => loadProductos(), 350));

    ['filter-sucursal', 'filter-stock'].forEach(id => {
      $(id)?.addEventListener('change', () => {
        if (id === 'filter-sucursal') loadProductos();
        else renderTable(applyStockFilter(productos));
      });
    });

    $('btn-clear-filters')?.addEventListener('click', () => {
      $('search-input').value    = '';
      $('filter-stock').value    = '';
      const branch = resolveBranchId();
      if ($('filter-sucursal') && branch) $('filter-sucursal').value = String(branch);
      loadProductos();
    });

    document.querySelectorAll('.modal-overlay').forEach(m => {
      m.addEventListener('click', e => {
        if (e.target === m) m.classList.remove('open');
      });
    });

    $('form-type')?.addEventListener('change', e => {
      const isMade = e.target.value === 'MADE';
      const wrap   = $('proveedor-wrap');
      if (wrap) {
        wrap.classList.toggle('field-disabled', isMade);
        wrap.querySelector('select').disabled = isMade;
        if (isMade) wrap.querySelector('select').value = '';
        const nota = $('proveedor-nota');
        if (nota) nota.style.display = isMade ? 'block' : 'none';
      }
    });
  }

  /* ============================================================
     MODAL CREAR / EDITAR PRODUCTO (API /products pendiente)
     ============================================================ */
  function openCreate() {
    if (!PRODUCTS_API_READY) {
      productsApiPending('crear producto');
      return;
    }
    editingId = null;
    resetForm('product-form');
    $('modal-product-title').textContent = 'Nuevo producto';
    $('btn-save-product').textContent    = 'Guardar producto';
    clearAllErrors('product-form');
    $('form-type')?.dispatchEvent(new Event('change'));
    openModal('modal-product');
    setTimeout(() => $('form-name')?.focus(), 150);
  }

  async function openEdit(id) {
    if (!PRODUCTS_API_READY) {
      productsApiPending('editar producto');
      return;
    }
    editingId = id;
    $('modal-product-title').textContent = 'Editar producto';
    $('btn-save-product').textContent    = 'Guardar cambios';

    const p = productos.find(x => x.id_product === id);
    if (!p) { UI.toast('Producto no encontrado en la lista.', 'error'); return; }

    setVal('form-name',        p.name        || '');
    setVal('form-description', p.description || '');
    setVal('form-type',        p.type        || 'RESALE');
    setVal('form-proveedor',   p.id_provider || '');
    setVal('form-cost',        p.cost        || '');
    setVal('form-price',       p.price       || '');
    setVal('form-sucursal',    p.id_branch   || '');
    setVal('form-min-stock',   p.min_stock   ?? 0);

    clearAllErrors('product-form');
    $('form-type')?.dispatchEvent(new Event('change'));
    openModal('modal-product');
  }

  async function saveProduct() {
    if (!PRODUCTS_API_READY) {
      productsApiPending('guardar producto');
      return;
    }
    const btn = $('btn-save-product');
    UI.setLoading(btn, true);
    try {
      UI.toast('Integración de catálogo pendiente en el backend.', 'info');
    } finally {
      UI.setLoading(btn, false);
    }
  }

  /* ============================================================
     MODAL ENTRADA DE INVENTARIO — POST /inventory/entries
     ============================================================ */
  function openEntrada(idProducto) {
    entradaProductoId = idProducto;
    const p = productos.find(x => x.id_product === idProducto);
    resetForm('entrada-form');
    clearAllErrors('entrada-form');

    if (p) {
      $('entrada-producto-nombre').textContent = p.name || `Producto #${idProducto}`;
      setText('entrada-stock-actual', p.stock ?? 0);
      setVal('entrada-sucursal', p.id_branch || resolveBranchId() || '');
    }
    $('entrada-razon').value = 'PURCHASE';
    openModal('modal-entrada');
    setTimeout(() => $('entrada-cantidad')?.focus(), 150);
  }

  async function saveEntrada() {
    const btn = $('btn-save-entrada');
    const rules = [
      { type: 'number', input: $('entrada-cantidad'), label: 'La cantidad' },
      { type: 'select', input: $('entrada-sucursal'), label: 'una sucursal' }
    ];
    if (!Validaciones.validateForm(rules)) return;

    const movement = toMovementPayload({
      id_product: entradaProductoId,
      id_branch:  parseInt(getVal('entrada-sucursal'), 10),
      quantity:   parseInt(getVal('entrada-cantidad'), 10),
      reason:     getVal('entrada-razon') || 'PURCHASE',
      notes:      getVal('entrada-notas') || null
    });

    UI.setLoading(btn, true);
    try {
      await API.inventory.registerEntry(movement);
      UI.toast('Entrada de inventario registrada correctamente.', 'success');
      closeModal('modal-entrada');
      await loadProductos();
    } catch (err) {
      UI.toast(err.message, 'error');
    } finally {
      UI.setLoading(btn, false);
    }
  }

  function confirmDelete(id, nombre) {
    if (!PRODUCTS_API_READY) {
      productsApiPending('desactivar producto');
      return;
    }
    $('delete-product-name').textContent = nombre;
    $('btn-confirm-delete').onclick      = () => deleteProduct(id);
    openModal('modal-delete');
  }

  async function deleteProduct(id) {
    const btn = $('btn-confirm-delete');
    UI.setLoading(btn, true);
    try {
      await API.products.remove(id);
      UI.toast('Producto desactivado correctamente.', 'success');
      closeModal('modal-delete');
      await loadProductos();
    } catch (err) {
      UI.toast(err.message, 'error');
    } finally {
      UI.setLoading(btn, false);
    }
  }

  function openModal(id)  { $(id)?.classList.add('open');    }
  function closeModal(id) { $(id)?.classList.remove('open'); }

  function resetForm(id) {
    const f = $(id);
    if (f) f.reset();
  }

  function clearAllErrors(formId) {
    const f = $(formId);
    if (!f) return;
    f.querySelectorAll('.form-control').forEach(el => Validaciones.clearState(el));
  }

  function setVal(id, val) {
    const el = $(id);
    if (el) el.value = val;
  }

  function getVal(id) {
    return $(id)?.value || '';
  }

  function fmt(n) {
    return Number(n || 0).toLocaleString('es-CO');
  }

  function esc(str) {
    return String(str || '').replace(/[&<>"']/g, c => (
      {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]
    ));
  }

  function populateSelect(selectId, data, valKey, labelKey, defaultLabel) {
    const el = $(selectId);
    if (!el) return;
    const prev = el.value;
    el.innerHTML = `<option value="">${defaultLabel}</option>` +
      data.map(d => `<option value="${d[valKey]}">${esc(d[labelKey])}</option>`).join('');
    if (prev) el.value = prev;
  }

  return {
    init,
    openCreate,
    openEdit,
    saveProduct,
    openEntrada,
    saveEntrada,
    confirmDelete,
    reload: loadProductos
  };

})();

document.addEventListener('DOMContentLoaded', () => Inventario.init());
