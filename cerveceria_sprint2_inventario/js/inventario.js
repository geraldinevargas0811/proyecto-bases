/* ============================================================
   INVENTARIO.JS — Cervecería Bodega Coco Bonita
   Lógica del módulo de inventario: listado, búsqueda,
   filtros, CRUD de productos, entradas de stock
   ============================================================ */

const Inventario = (() => {

  /* ---- Estado local ---- */
  let productos   = [];
  let proveedores = [];
  let sucursales  = [];
  let editingId   = null;
  let entradaProductoId = null;

  /* ---- Refs DOM ---- */
  const $ = id => document.getElementById(id);

  /* ============================================================
     CARGA INICIAL
     ============================================================ */
  async function init() {
    await Promise.all([loadSucursales(), loadProveedores()]);
    await loadProductos();
    attachListeners();
  }

  async function loadProductos() {
    showTableSkeleton();
    try {
      productos = await API.get('/productos');
      renderTable(applyCurrentFilters(productos));
      updateStockBadge(productos);
      updateMetricCards(productos);
    } catch (err) {
      UI.toast(err.message, 'error');
      renderTable([]);
    }
  }

  async function loadSucursales() {
    try {
      sucursales = await API.get('/sucursales');
      ['filter-sucursal', 'form-sucursal', 'entrada-sucursal'].forEach(id => {
        populateSelect(id, sucursales, 'id_branch', 'name',
          id === 'filter-sucursal' ? 'Todas las sucursales' : 'Selecciona sucursal');
      });
    } catch { /* silencioso */ }
  }

  async function loadProveedores() {
    try {
      proveedores = await API.get('/proveedores');
      populateSelect('form-proveedor', proveedores, 'id_provider', 'name', 'Selecciona proveedor');
    } catch { /* silencioso */ }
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
    }[p.type] || `<span class="badge badge-gray">${esc(p.type)}</span>`;

    const code = p.code || `PRD-${String(p.id_product).padStart(3,'0')}`;

    return `
      <tr data-id="${p.id_product}">
        <td><code class="product-code">${esc(code)}</code></td>
        <td>
          <p class="fw-500" style="color:var(--text-main);margin-bottom:2px">${esc(p.name)}</p>
          ${p.description ? `<p style="font-size:11px;color:var(--gray-text)">${esc(p.description)}</p>` : ''}
        </td>
        <td>${tipoBadge}</td>
        <td style="color:var(--text-sub)">${esc(p.provider_name || '—')}</td>
        <td class="text-right mono" style="color:var(--gray-text)">$${fmt(p.cost)}</td>
        <td class="text-right mono fw-500" style="color:var(--navy)">$${fmt(p.price)}</td>
        <td>
          <div class="stock-display">
            <span class="stock-num ${stockCls}">${stock}</span>
            <span class="stock-min-label">mín. ${minStock}</span>
            ${isLow || isEmpty ? `<div class="stock-bar-wrap"><div class="stock-bar-fill" style="width:${isEmpty ? 0 : Math.min((stock/minStock)*100,100)}%;background:${isEmpty ? 'var(--red)' : 'var(--amber)'}"></div></div>` : ''}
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
            <button class="btn btn-secondary btn-sm" title="Editar producto"
                    onclick="Inventario.openEdit(${p.id_product})">
              Editar
            </button>
            <button class="btn btn-danger btn-sm btn-icon" title="Desactivar producto"
                    onclick="Inventario.confirmDelete(${p.id_product}, '${esc(p.name).replace(/'/g, "\\'")}')">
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

  function updateStockBadge(data) {
    const low  = data.filter(p => (p.stock ?? 0) <= (p.min_stock ?? 0)).length;
    const el   = $('badge-stock');
    if (!el) return;
    el.textContent   = low;
    el.style.display = low > 0 ? 'inline-block' : 'none';

    // Alerta top
    const alertEl = $('stock-global-alert');
    if (alertEl) {
      if (low > 0) {
        alertEl.style.display = 'flex';
        alertEl.querySelector('#stock-alert-count').textContent =
          `${low} producto${low !== 1 ? 's' : ''}`;
      } else {
        alertEl.style.display = 'none';
      }
    }
  }

  function updateMetricCards(data) {
    const total   = data.length;
    const lowCount = data.filter(p => (p.stock ?? 0) <= (p.min_stock ?? 0) && (p.stock ?? 0) > 0).length;
    const empty   = data.filter(p => (p.stock ?? 0) === 0).length;

    setText('metric-total',   total);
    setText('metric-low',     lowCount);
    setText('metric-empty',   empty);

    const lastMovDate = $('metric-last-mov');
    if (lastMovDate) lastMovDate.textContent = 'Hoy';
  }

  function setText(id, val) {
    const el = $(id);
    if (el) el.textContent = val;
  }

  /* ============================================================
     BÚSQUEDA Y FILTROS
     ============================================================ */
  function applyCurrentFilters(data) {
    const query    = ($('search-input')?.value  || '').toLowerCase().trim();
    const sucId    = $('filter-sucursal')?.value || '';
    const stockFil = $('filter-stock')?.value   || '';

    return data.filter(p => {
      const matchQ = !query ||
        (p.name || '').toLowerCase().includes(query) ||
        (p.code || '').toLowerCase().includes(query) ||
        (p.provider_name || '').toLowerCase().includes(query) ||
        (p.description || '').toLowerCase().includes(query);

      const matchS = !sucId || String(p.id_branch) === sucId;

      const s  = p.stock    ?? 0;
      const ms = p.min_stock ?? 0;
      const matchSt = !stockFil ||
        (stockFil === 'ok'    && s > ms)     ||
        (stockFil === 'low'   && s <= ms && s > 0) ||
        (stockFil === 'empty' && s === 0);

      return matchQ && matchS && matchSt;
    });
  }

  function attachListeners() {
    const debounce = (fn, ms) => {
      let t;
      return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
    };

    $('search-input')?.addEventListener('input', debounce(() => {
      renderTable(applyCurrentFilters(productos));
    }, 250));

    ['filter-sucursal', 'filter-stock'].forEach(id => {
      $(id)?.addEventListener('change', () => {
        renderTable(applyCurrentFilters(productos));
      });
    });

    // Botón limpiar filtros
    $('btn-clear-filters')?.addEventListener('click', () => {
      $('search-input').value   = '';
      $('filter-sucursal').value = '';
      $('filter-stock').value   = '';
      renderTable(productos);
    });

    // Backdrop modals
    document.querySelectorAll('.modal-overlay').forEach(m => {
      m.addEventListener('click', e => {
        if (e.target === m) m.classList.remove('open');
      });
    });

    // Toggle proveedor según tipo
    $('form-type')?.addEventListener('change', e => {
      const isMade = e.target.value === 'MADE';
      const wrap   = $('proveedor-wrap');
      if (wrap) {
        wrap.classList.toggle('field-disabled', isMade);
        wrap.querySelector('select').disabled = isMade;
        if (isMade) wrap.querySelector('select').value = '';
        // Nota aclaratoria
        const nota = $('proveedor-nota');
        if (nota) nota.style.display = isMade ? 'block' : 'none';
      }
    });
  }

  /* ============================================================
     MODAL CREAR / EDITAR PRODUCTO
     ============================================================ */
  function openCreate() {
    editingId = null;
    resetForm('product-form');
    $('modal-product-title').textContent = 'Nuevo producto';
    $('btn-save-product').textContent    = 'Guardar producto';
    clearAllErrors('product-form');
    $('form-type')?.dispatchEvent(new Event('change'));
    openModal('modal-product');
    setTimeout(() => $('form-name')?.focus(), 150);
  }

  function openEdit(id) {
    const p = productos.find(x => x.id_product === id);
    if (!p) { UI.toast('Producto no encontrado.', 'error'); return; }

    editingId = id;
    $('modal-product-title').textContent = 'Editar producto';
    $('btn-save-product').textContent    = 'Guardar cambios';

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
    const btn = $('btn-save-product');
    const type = getVal('form-type');

    const payload = {
      name:        getVal('form-name').trim(),
      description: getVal('form-description').trim(),
      type,
      id_provider: type !== 'MADE' ? (parseInt(getVal('form-proveedor')) || null) : null,
      cost:        parseFloat(getVal('form-cost'))   || 0,
      price:       parseFloat(getVal('form-price'))  || 0,
      id_branch:   parseInt(getVal('form-sucursal')) || null,
      min_stock:   parseInt(getVal('form-min-stock')) || 0
    };

    const rules = [
      { type: 'required', input: $('form-name'),     label: 'El nombre' },
      { type: 'money',    input: $('form-cost'),     label: 'El costo de compra' },
      { type: 'money',    input: $('form-price'),    label: 'El precio de venta' },
      { type: 'select',   input: $('form-sucursal'), label: 'una sucursal' }
    ];
    if (type !== 'MADE') {
      rules.push({ type: 'select', input: $('form-proveedor'), label: 'un proveedor' });
    }
    if (!Validaciones.validateForm(rules)) return;

    UI.setLoading(btn, true);
    try {
      if (editingId) {
        await API.put(`/productos/${editingId}`, payload);
        UI.toast('Producto actualizado correctamente.', 'success');
      } else {
        await API.post('/productos', payload);
        UI.toast('Producto creado correctamente.', 'success');
      }
      closeModal('modal-product');
      await loadProductos();
    } catch (err) {
      UI.toast(err.message, 'error');
    } finally {
      UI.setLoading(btn, false);
    }
  }

  /* ============================================================
     MODAL ENTRADA DE INVENTARIO
     ============================================================ */
  function openEntrada(idProducto) {
    entradaProductoId = idProducto;
    const p = productos.find(x => x.id_product === idProducto);
    resetForm('entrada-form');
    clearAllErrors('entrada-form');

    if (p) {
      $('entrada-producto-nombre').textContent = p.name;
      setText('entrada-stock-actual', p.stock ?? 0);
      setVal('entrada-sucursal', p.id_branch || '');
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

    UI.setLoading(btn, true);
    try {
      await API.post('/inventario/entradas', {
        id_product: entradaProductoId,
        id_branch:  parseInt(getVal('entrada-sucursal')),
        quantity:   parseInt(getVal('entrada-cantidad')),
        reason:     getVal('entrada-razon') || 'PURCHASE',
        notes:      getVal('entrada-notas') || null
      });
      UI.toast('Entrada de inventario registrada correctamente.', 'success');
      closeModal('modal-entrada');
      await loadProductos();
    } catch (err) {
      UI.toast(err.message, 'error');
    } finally {
      UI.setLoading(btn, false);
    }
  }

  /* ============================================================
     ELIMINAR / DESACTIVAR
     ============================================================ */
  function confirmDelete(id, nombre) {
    $('delete-product-name').textContent = nombre;
    $('btn-confirm-delete').onclick      = () => deleteProduct(id);
    openModal('modal-delete');
  }

  async function deleteProduct(id) {
    const btn = $('btn-confirm-delete');
    UI.setLoading(btn, true);
    try {
      await API.del(`/productos/${id}`);
      UI.toast('Producto desactivado correctamente.', 'success');
      closeModal('modal-delete');
      await loadProductos();
    } catch (err) {
      UI.toast(err.message, 'error');
    } finally {
      UI.setLoading(btn, false);
    }
  }

  /* ============================================================
     HELPERS INTERNOS
     ============================================================ */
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

  /* ---- Public API ---- */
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
