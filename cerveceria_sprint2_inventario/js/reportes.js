/* ============================================================
   REPORTES.JS — Bodega Coco Bonita
   RF-REP-01, RF-REP-02, RF-REP-03
   ============================================================ */

const Reportes = (() => {

  const PAGE_SIZE = 10;
  let currentPage = 0;
  let totalPages = 1;
  let barChart = null;
  let filters = { from: '', to: '', branchId: '' };

  const $ = (id) => document.getElementById(id);

  const PAYMENT_LABELS = {
    CASH: 'Efectivo',
    CARD: 'Tarjeta',
    TRANSFER: 'Transferencia',
    CREDIT: 'Crédito'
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

  function formatDate(iso) {
    if (!iso) return '—';
    try {
      const d = new Date(iso);
      return d.toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch {
      return iso;
    }
  }

  function defaultDateRange() {
    const to = new Date();
    const from = new Date();
    from.setDate(from.getDate() - 30);
    return {
      from: from.toISOString().slice(0, 10),
      to: to.toISOString().slice(0, 10)
    };
  }

  function getFiltersFromForm() {
    return {
      from: $('filter-from').value,
      to: $('filter-to').value,
      branchId: $('filter-branch').value || undefined
    };
  }

  function setSummaryLoading(loading) {
    document.querySelectorAll('#report-summary-cards .card').forEach(c => {
      c.classList.toggle('card-loading', loading);
    });
  }

  function unwrapPage(data) {
    if (!data) return { items: [], totalPages: 0, totalElements: 0, number: 0 };
    const items = data.content || data.items || (Array.isArray(data) ? data : []);
    return {
      items,
      totalPages: data.totalPages ?? 1,
      totalElements: data.totalElements ?? items.length,
      number: data.number ?? 0
    };
  }

  function renderSummary(summary, balance, salesPage) {
    const txCount = summary.transactionCount
      ?? salesPage.totalElements
      ?? 0;
    const income = summary.totalIncome ?? summary.monthSalesTotal
      ?? balance.totalIncome ?? 0;
    const expenses = summary.totalExpenses ?? summary.monthExpenses
      ?? balance.totalExpenses ?? 0;
    const profit = summary.netProfit ?? summary.monthProfit
      ?? balance.netProfit ?? (income - expenses);

    $('rep-tx-count').textContent = String(txCount);
    $('rep-income').textContent = formatMoney(income);
    $('rep-expenses').textContent = formatMoney(expenses);
    $('rep-profit').textContent = formatMoney(profit);
    $('rep-profit').className = 'card-metric-value ' + (profit >= 0 ? 'text-green' : 'text-red');

    setSummaryLoading(false);
  }

  function renderBarChart(income, expenses) {
    const loader = $('bar-chart-loading');
    const canvas = $('income-expense-chart');
    loader.style.display = 'none';
    canvas.style.display = 'block';

    if (barChart) barChart.destroy();

    barChart = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: ['Ingresos', 'Gastos', 'Utilidad neta'],
        datasets: [{
          label: 'Monto ($)',
          data: [income, expenses, income - expenses],
          backgroundColor: ['#27AE60', '#E74C3C', '#2C5F8A'],
          borderRadius: 8,
          borderSkipped: false
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: { label: (ctx) => formatMoney(ctx.parsed.y) }
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            ticks: {
              callback: (v) => {
                if (Math.abs(v) >= 1000000) return '$' + (v / 1000000).toFixed(1) + 'M';
                if (Math.abs(v) >= 1000) return '$' + (v / 1000).toFixed(0) + 'K';
                return '$' + v;
              }
            }
          }
        }
      }
    });
  }

  function renderSalesTable(pageData) {
    const loader = $('sales-table-loading');
    const table = $('sales-report-table');
    const empty = $('sales-table-empty');
    const tbody = $('sales-report-body');
    const pagination = $('sales-pagination');

    loader.style.display = 'none';

    if (!pageData.items.length) {
      table.style.display = 'none';
      pagination.style.display = 'none';
      empty.style.display = 'block';
      $('sales-page-info').textContent = '0 ventas';
      return;
    }

    empty.style.display = 'none';
    table.style.display = 'table';
    pagination.style.display = 'flex';

    tbody.innerHTML = pageData.items.map(row => `
      <tr>
        <td>#${row.id ?? row.saleId ?? '—'}</td>
        <td>${formatDate(row.saleDate || row.date || row.createdAt)}</td>
        <td>${row.clientName || row.client?.name || 'Consumidor final'}</td>
        <td class="text-right fw-600">${formatMoney(row.total ?? row.totalAmount)}</td>
        <td><span class="badge badge-blue">${PAYMENT_LABELS[row.paymentMethod] || row.paymentMethod || '—'}</span></td>
        <td>${row.userName || row.user?.name || row.sellerName || '—'}</td>
      </tr>
    `).join('');

    currentPage = pageData.number;
    totalPages = Math.max(1, pageData.totalPages);
    $('sales-page-info').textContent =
      `${pageData.totalElements} venta(s) · Pág. ${currentPage + 1}/${totalPages}`;
    $('pagination-label').textContent = `Página ${currentPage + 1} de ${totalPages}`;
    $('btn-prev-page').disabled = currentPage <= 0;
    $('btn-next-page').disabled = currentPage >= totalPages - 1;
  }

  async function loadBranches() {
    const sel = $('filter-branch');
    try {
      const data = await API.branches.list();
      const list = API.unwrapList(data);
      list.forEach(b => {
        const opt = document.createElement('option');
        opt.value = b.id ?? b.idBranch;
        opt.textContent = b.name || b.nombre || `Sucursal ${opt.value}`;
        sel.appendChild(opt);
      });
    } catch {
      /* mock sucursales si el endpoint falla */
      ['Centro', 'Norte', 'Sur'].forEach((name, i) => {
        const opt = document.createElement('option');
        opt.value = String(i + 1);
        opt.textContent = name;
        sel.appendChild(opt);
      });
    }
  }

  async function loadReportData(page = 0) {
    setSummaryLoading(true);
    $('sales-table-loading').style.display = 'flex';
    $('sales-report-table').style.display = 'none';
    $('bar-chart-loading').style.display = 'flex';
    $('income-expense-chart').style.display = 'none';

    const params = {
      from: filters.from,
      to: filters.to,
      branchId: filters.branchId,
      page,
      size: PAGE_SIZE
    };

    try {
      const [summary, balance, salesRaw] = await Promise.all([
        API.reports.summary({ period: 'custom', ...params }),
        API.outgoings.balance(params),
        API.reports.sales(params)
      ]);

      const salesPage = unwrapPage(salesRaw);
      renderSummary(summary, balance, salesPage);
      renderSalesTable(salesPage);

      const income = summary.totalIncome ?? balance.totalIncome ?? 0;
      const expenses = summary.totalExpenses ?? balance.totalExpenses ?? 0;
      renderBarChart(income, expenses);
    } catch (err) {
      UI.toast(err.message || 'Error al cargar reportes.', 'error');
      setSummaryLoading(false);
      $('sales-table-loading').style.display = 'none';
      $('bar-chart-loading').style.display = 'none';
    }
  }

  function bindEvents() {
    $('filters-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const f = getFiltersFromForm();
      if (f.from > f.to) {
        UI.toast('La fecha "desde" no puede ser posterior a "hasta".', 'warning');
        return;
      }
      filters = f;
      currentPage = 0;
      const btn = $('btn-apply-filters');
      UI.setLoading(btn, true);
      loadReportData(0).finally(() => UI.setLoading(btn, false));
    });

    $('btn-prev-page').addEventListener('click', () => {
      if (currentPage > 0) loadReportData(currentPage - 1);
    });

    $('btn-next-page').addEventListener('click', () => {
      if (currentPage < totalPages - 1) loadReportData(currentPage + 1);
    });
  }

  async function init() {
    const range = defaultDateRange();
    $('filter-from').value = range.from;
    $('filter-to').value = range.to;
    filters = { ...range, branchId: undefined };

    bindEvents();
    await loadBranches();
    await loadReportData(0);
  }

  return { init, loadReportData };

})();
