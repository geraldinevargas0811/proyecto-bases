/* ============================================================
   GASTOS.JS — Gestión de gastos (Sprint 5)
   ============================================================ */

const Gastos = (() => {

  const $ = (id) => document.getElementById(id);

  const TYPE_LABELS = {
    PERSONAL: 'Personal',
    MAINTENANCE: 'Mantenimiento',
    RENT: 'Arriendo',
    SERVICES: 'Servicios',
    EMPLOYEE: 'Empleados',
    OTHER: 'Otros'
  };

  function formatMoney(n) {
    const v = Number(n);
    if (Number.isNaN(v)) return '—';
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      maximumFractionDigits: 0
    }).format(v);
  }

  function normalizeFecha(isoOrDate) {
    if (!isoOrDate) return '';
    if (typeof isoOrDate === 'string' && isoOrDate.includes('T')) return isoOrDate.slice(0, 10);
    return isoOrDate;
  }

  function getFilters() {
    return {
      tipo: $('filtro-tipo').value || undefined,
      from: $('filtro-desde').value || undefined,
      to: $('filtro-hasta').value || undefined,
      sucursal: $('filtro-sucursal').value || undefined
    };
  }

  function setLoading(loading) {
    const loader = $('gastos-loading');
    const wrap = $('gastos-table-wrap');
    if (loader) loader.style.display = loading ? 'flex' : 'none';
    if (wrap && loader) wrap.style.display = loading ? 'none' : (wrap.style.display === 'none' ? 'none' : '');
  }

  function resetTableState() {
    $('gastos-total').textContent = '—';
    $('gastos-table-wrap').style.display = 'none';
    $('gastos-empty').style.display = 'none';
    $('gastos-body').innerHTML = '';
  }

  function renderTable(list) {
    const total = Array.isArray(list) ? list.length : 0;
    $('gastos-total').textContent = `${total} gasto(s)`;

    if (!total) {
      $('gastos-table-wrap').style.display = 'none';
      $('gastos-empty').style.display = 'block';
      return;
    }

    $('gastos-empty').style.display = 'none';
    $('gastos-table-wrap').style.display = 'block';

    $('gastos-body').innerHTML = list.map(g => {
      const fecha = normalizeFecha(g.date || g.fecha || g.gastoFecha || g.createdAt || g.day || '');
      const tipo = g.type || g.tipo || g.gastoType || '';
      const suc = g.branchName || g.branch || g.sucursal || (g.branch && g.branch.name) || '';
      const desc = g.description || g.descripcion || g.desc || '';
      const monto = g.total ?? g.monto ?? g.amount ?? 0;

      const tipoKey = (typeof tipo === 'string') ? tipo.toUpperCase() : tipo;
      const tipoLabel = TYPE_LABELS[tipoKey] || (tipo || '—');

      return `
        <tr>
          <td>${fecha || '—'}</td>
          <td>${tipoLabel}</td>
          <td>${desc || '—'}</td>
          <td class="text-right">${formatMoney(monto)}</td>
          <td>${suc || '—'}</td>
        </tr>
      `;
    }).join('');
  }

  function toastError(msg) {
    if (window.UI?.toast) UI.toast(msg, 'error');
    else alert(msg);
  }

  async function loadSucursalOptions() {
    const selCreate = $('gasto-sucursal');
    const selFilter = $('filtro-sucursal');
    if (!selCreate || !selFilter) return;

    const user = Auth.getUser();
    const userBranchId = user?.branchId;

    let branches = [];
    try {
      const raw = await API.branches.list();
      branches = API.unwrapList(raw);
    } catch {
      branches = [
        { id: '1', name: 'Centro' },
        { id: '2', name: 'Norte' },
        { id: '3', name: 'Sur' }
      ];
    }

    selCreate.innerHTML = '<option value="">Selecciona sucursal</option>';
    selFilter.innerHTML = '<option value="">Todas</option>';

    branches.forEach(b => {
      const id = b.id ?? b.idBranch;
      const name = b.name || b.nombre || `Sucursal ${id}`;

      const opt1 = document.createElement('option');
      opt1.value = String(id);
      opt1.textContent = name;
      selCreate.appendChild(opt1);

      const opt2 = document.createElement('option');
      opt2.value = String(id);
      opt2.textContent = name;
      selFilter.appendChild(opt2);
    });

    if (userBranchId != null) {
      const exists = Array.from(selCreate.options).some(o => o.value === String(userBranchId));
      if (exists) selCreate.value = String(userBranchId);
    }
  }

  async function loadGastos() {
    resetTableState();
    setLoading(true);

    const filters = getFilters();

    try {
      const data = await API.gastos.list({
        sucursal: filters.sucursal,
        tipo: filters.tipo,
        from: filters.from,
        to: filters.to
      });

      const list = API.unwrapList(data);
      renderTable(list);
      setLoading(false);
    } catch (err) {
      console.warn('[Gastos] Error cargando gastos:', err);

      // fallback UI mínimo (no mock persistente): para no romper el sprint.
      const mock = [
        { date: '2026-05-01', type: 'SERVICES', description: 'Internet y conectividad', total: 220000, branchName: 'Centro' },
        { date: '2026-05-03', type: 'RENT', description: 'Arriendo local', total: 780000, branchName: 'Norte' },
        { date: '2026-05-10', type: 'MAINTENANCE', description: 'Mantenimiento equipos', total: 310000, branchName: 'Sur' }
      ];

      renderTable(mock);
      $('gastos-total').textContent = `${mock.length} gasto(s) (ejemplo)`;
      setLoading(false);
      toastError(err.message || 'Error al cargar gastos.');
    }
  }

  function bindFormSubmit() {
    const form = $('gastos-form');
    const btn = $('btn-submit-gasto');

    form.addEventListener('submit', async (e) => {
      e.preventDefault();

      const tipo = $('gasto-tipo');
      const monto = $('gasto-monto');
      const fecha = $('gasto-fecha');
      const desc = $('gasto-descripcion');
      const suc = $('gasto-sucursal');

      const isValid = Validaciones.validateForm([
        { type: 'select', input: tipo, label: 'Tipo de gasto' },
        { type: 'money', input: monto, label: 'Monto' },
        { type: 'required', input: fecha, label: 'Fecha' },
        { type: 'select', input: suc, label: 'Sucursal' }
      ]);

      if (!isValid) {
        UI.toast('Revisa los campos del formulario.', 'warning');
        return;
      }

      const payload = {
        type: tipo.value,
        monto: Number(monto.value),
        fecha: fecha.value,
        descripcion: desc.value.trim() || undefined,
        sucursal: suc.value
      };

      try {
        UI.setLoading(btn, true);
        await API.gastos.create(payload);
        UI.toast('Gasto registrado correctamente.', 'success');
        form.reset();
        await loadSucursalOptions();
        await loadGastos();
      } catch (err) {
        toastError(err.message || 'Error al registrar el gasto.');
      } finally {
        UI.setLoading(btn, false);
      }
    });

    $('btn-reset-filtros').addEventListener('click', async () => {
      $('filtro-tipo').value = '';
      $('filtro-desde').value = '';
      $('filtro-hasta').value = '';
      $('filtro-sucursal').value = '';
      await loadGastos();
    });

    $('gastos-filtros').addEventListener('submit', async (e) => {
      e.preventDefault();
      const { from, to } = getFilters();
      if (from && to && from > to) {
        UI.toast('La fecha desde no puede ser posterior a la fecha hasta.', 'warning');
        return;
      }
      await loadGastos();
    });
  }

  function init() {
    bindFormSubmit();
    resetTableState();
    loadSucursalOptions().then(loadGastos);
  }

  return { init, loadGastos };

})();

