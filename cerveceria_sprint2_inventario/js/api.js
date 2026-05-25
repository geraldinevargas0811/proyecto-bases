/* ============================================================
   API.JS — Cervecería Bodega Coco Bonita
   Capa de abstracción para llamadas HTTP al backend Spring Boot
   Alineado con proyectofinalDBBack (solo lectura en el repo)
   ============================================================ */

const API = (() => {

  /* Si el front se sirve en otro origen (Live Server, etc.), definir en HTML:
     <script>window.CBC_API_ORIGIN = 'http://localhost:8082';</script>
     antes de cargar api.js. Requiere CORS habilitado en el backend. */
  const API_ORIGIN = window.CBC_API_ORIGIN ?? '';
  const BASE_URL   = `${API_ORIGIN}/api/v1`;

  /* ---- Desenvuelve ApiResponse { success, message, data } del backend ---- */
  function unwrapPayload(body) {
    if (body && typeof body === 'object' && Object.prototype.hasOwnProperty.call(body, 'success')) {
      if (body.success === false) {
        throw new Error(body.message || 'Error en la solicitud.');
      }
      return body.data !== undefined && body.data !== null ? body.data : body;
    }
    return body;
  }

  /* ---- Normaliza respuestas paginadas (Spring Page) ---- */
  function unwrapList(data) {
    if (Array.isArray(data)) return data;
    if (data?.content && Array.isArray(data.content)) return data.content;
    if (data?.items && Array.isArray(data.items)) return data.items;
    return [];
  }

  function errorMessage(data, fallback) {
    return data?.message || data?.error || fallback;
  }

  /* ---- Fetch genérico con manejo de errores ---- */
  async function request(method, endpoint, body = null, options = {}) {
    const { auth = true, unwrap = true } = options;
    const headers = { 'Content-Type': 'application/json' };
    if (auth) {
      const token = Auth.getToken();
      if (token) headers['Authorization'] = `Bearer ${token}`;
    }

    const opts = { method, headers };
    if (body) opts.body = JSON.stringify(body);

    let response;
    try {
      response = await fetch(`${BASE_URL}${endpoint}`, opts);
    } catch {
      throw new Error('Sin conexión con el servidor. Verifica tu red.');
    }

    const parseJson = async () => {
      try { return await response.json(); }
      catch { return {}; }
    };

    if (response.status === 401) {
      const data = await parseJson();
      if (auth) {
        Auth.clearSession();
        window.location.href = 'login.html';
        return;
      }
      throw new Error(errorMessage(data, 'Credenciales incorrectas.'));
    }

    if (response.status === 403) {
      const data = await parseJson();
      throw new Error(errorMessage(data, 'No tienes permisos para realizar esta acción.'));
    }

    if (response.status === 404) {
      const data = await parseJson();
      throw new Error(errorMessage(data, 'El recurso solicitado no fue encontrado.'));
    }

    if (response.status >= 500) {
      const data = await parseJson();
      throw new Error(errorMessage(data, 'Error interno del servidor. Intenta nuevamente.'));
    }

    if (response.status === 400 || response.status === 409) {
      const data = await parseJson();
      if (unwrap) {
        try { unwrapPayload(data); }
        catch (e) { throw e; }
      }
      throw new Error(errorMessage(data, 'Datos inválidos. Revisa el formulario.'));
    }

    if (response.status === 204) return null;

    if (!response.ok) {
      const data = await parseJson();
      throw new Error(errorMessage(data, 'Error en la solicitud.'));
    }

    const raw = await parseJson();
    return unwrap ? unwrapPayload(raw) : raw;
  }

  /* ---- Shortcuts ---- */
  const get    = (endpoint, options)        => request('GET',    endpoint, null, options);
  const post   = (endpoint, body, options)  => request('POST',   endpoint, body, options);
  const put    = (endpoint, body, options)  => request('PUT',    endpoint, body, options);
  const patch  = (endpoint, body, options)  => request('PATCH',  endpoint, body, options);
  const del    = (endpoint, options)        => request('DELETE', endpoint, null, options);

  function toQuery(params = {}) {
    const q = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') q.set(k, v);
    });
    const s = q.toString();
    return s ? `?${s}` : '';
  }

  /* ---- Mock helpers (reportes / endpoints pendientes en backend) ---- */
  function fetchWithMock(realFn, mockFn) {
    return realFn().catch(err => {
      const msg = (err?.message || '').toLowerCase();
      const notReady = msg.includes('404') || msg.includes('no fue encontrado')
        || msg.includes('sin conexión') || msg.includes('pendiente');
      if (notReady || window.CBC_API_USE_MOCK) {
        console.warn('[API] Usando datos mock:', err?.message || err);
        return mockFn();
      }
      throw err;
    });
  }

  function mockSalesByDay(days) {
    const labels = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    const values = [1800000, 1200000, 2100000, 1600000, 2600000, 3200000, 2900000];
    const out = [];
    const today = new Date();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      const idx = d.getDay();
      out.push({
        date: d.toISOString().slice(0, 10),
        label: labels[idx],
        total: values[idx % values.length]
      });
    }
    return out;
  }

  const ReportMocks = {
    summary(params = {}) {
      const period = params.period || 'month';
      const base = {
        daySalesTotal: 487000,
        monthSalesTotal: 6240000,
        monthProfit: 4390000,
        monthExpenses: 1850000,
        pendingClientsCount: 5,
        transactionCount: 142,
        salesByDay: mockSalesByDay(7)
      };
      if (period === 'day') return { ...base, totalSales: base.daySalesTotal };
      if (period === 'custom') {
        return {
          ...base,
          totalSales: 2100000,
          totalIncome: 2100000,
          totalExpenses: 680000,
          netProfit: 1420000,
          transactionCount: 48
        };
      }
      return base;
    },
    topProducts(limit = 5) {
      return [
        { productName: 'Club Colombia', quantitySold: 214 },
        { productName: 'Águila', quantitySold: 178 },
        { productName: 'Costeña', quantitySold: 120 },
        { productName: 'Poker lata', quantitySold: 84 },
        { productName: 'Redds', quantitySold: 62 }
      ].slice(0, limit);
    },
    stockAlerts() {
      return [
        { id: 1, name: 'Club Colombia 330ml', stock: 8, stockMinimo: 20, branchName: 'Centro' },
        { id: 2, name: 'Águila botella', stock: 5, stockMinimo: 15, branchName: 'Centro' },
        { id: 3, name: 'Poker lata', stock: 3, stockMinimo: 12, branchName: 'Norte' }
      ];
    },
    clientBalances() {
      return [
        { id: 1, name: 'Ramón Torres', balance: 85000 },
        { id: 2, name: 'Fernando Ríos', balance: 135000 },
        { id: 3, name: 'María López', balance: 45000 },
        { id: 4, name: 'Carlos Méndez', balance: 32000 },
        { id: 5, name: 'Ana Gutiérrez', balance: 23000 }
      ];
    },
    outgoingsBalance(params) {
      const mult = params.from && params.to ? 0.6 : 1;
      return {
        totalIncome: Math.round(6240000 * mult),
        totalExpenses: Math.round(1850000 * mult),
        netProfit: Math.round(4390000 * mult)
      };
    },
    salesReport(params) {
      const page = Number(params.page ?? 0);
      const size = Number(params.size ?? 10);
      const methods = ['CASH', 'CARD', 'TRANSFER', 'CREDIT'];
      const clients = ['Consumidor final', 'Ramón Torres', 'Fernando Ríos', 'María López'];
      const users = ['Admin Coco', 'Juan Pérez', 'Laura Vega'];
      const all = Array.from({ length: 37 }, (_, i) => {
        const d = new Date();
        d.setDate(d.getDate() - (i % 14));
        return {
          id: 1000 + i,
          saleDate: d.toISOString(),
          date: d.toISOString().slice(0, 10),
          clientName: clients[i % clients.length],
          total: 45000 + (i * 3200),
          paymentMethod: methods[i % methods.length],
          userName: users[i % users.length]
        };
      });
      const start = page * size;
      const slice = all.slice(start, start + size);
      return {
        content: slice,
        items: slice,
        totalElements: all.length,
        totalPages: Math.ceil(all.length / size),
        number: page,
        size
      };
    }
  };

  function aggregateTopProducts(sales, limit) {
    const map = new Map();
    sales.forEach(sale => {
      const items = sale.items || sale.details || sale.lines || [];
      items.forEach(item => {
        const name = item.productName || item.name || `Producto ${item.productId || ''}`;
        const qty = Number(item.quantity || item.qty || 0);
        map.set(name, (map.get(name) || 0) + qty);
      });
    });
    return [...map.entries()]
      .map(([productName, quantitySold]) => ({ productName, quantitySold }))
      .sort((a, b) => b.quantitySold - a.quantitySold)
      .slice(0, limit);
  }

  /* ---- Endpoints por módulo (rutas reales del backend) ---- */
  return {
    BASE_URL,
    API_ORIGIN,
    get, post, put, patch, del,
    unwrapList,
    unwrapPayload,
    toQuery,

    auth: {
      register:       (data)  => post('/auth/register', data, { auth: false }),
      login:          (creds) => post('/auth/login', creds, { auth: false }),
      logout:         ()      => post('/auth/logout'),
      forgotPassword: (data)  => post('/auth/forgot-password', data, { auth: false }),
      resetPassword:  (data)  => post('/auth/reset-password', data, { auth: false }),
      changePassword: (data)  => put('/auth/change-password', data),
      me:             ()      => get('/auth/me'),
      auditLogs:      (params = {}) => get(`/audit${toQuery(params)}`)
    },

    branches: {
      list:   (params = {}) => get(`/branches${toQuery(params)}`),
      get:    (id)           => get(`/branches/${id}`),
      create: (data)         => post('/branches', data),
      update: (id, data)     => put(`/branches/${id}`, data),
      remove: (id)           => del(`/branches/${id}`)
    },

    providers: {
      list:   (search)       => get(`/providers${search ? toQuery({ search }) : ''}`),
      get:    (id)           => get(`/providers/${id}`),
      create: (data)         => post('/providers', data),
      update: (id, data)     => put(`/providers/${id}`, data),
      remove: (id)           => del(`/providers/${id}`)
    },

  inventory: {
      list: (params = {}) => {
        const { idBranch, branchId, search } = params;
        const id = idBranch ?? branchId;
        if (id == null) {
          return Promise.reject(new Error('Debes seleccionar una sucursal (idBranch).'));
        }
        return get(`/inventory${toQuery({ idBranch: id, search })}`);
      },
      getByProduct: (idProduct) => get(`/inventory/${idProduct}`),
      registerEntry: (data) => post('/inventory/entries', {
        idProduct: data.idProduct ?? data.productId,
        idBranch:  data.idBranch  ?? data.branchId,
        quantity:  data.quantity,
        reason:    data.reason || 'PURCHASE',
        notes:     data.notes ?? null
      }),
      movements: (params = {}) => get(`/inventory/movements${toQuery({
        idProduct: params.idProduct,
        idBranch:  params.idBranch ?? params.branchId,
        type:      params.type,
        reason:    params.reason,
        from:      params.from,
        to:        params.to
      })}`)
    },

    products: {
      list:   (params = {}) => get(`/products${toQuery(params)}`),
      get:    (id)           => get(`/products/${id}`),
      create: (data)         => post('/products', data),
      update: (id, data)     => put(`/products/${id}`, data),
      remove: (id)           => del(`/products/${id}`),
      alerts: (idBranch)     => get(`/products/alerts${toQuery({ idBranch })}`),
      /** Catálogo para ventas: intenta /products; si no existe, usa inventario de la sucursal */
      async forSale(idBranch, search) {
        try {
          const data = await get(`/products${toQuery({
            idBranch,
            search,
            active: true,
            forSale: true
          })}`);
          return unwrapList(data);
        } catch {
          const inv = await get(`/inventory${toQuery({
            idBranch,
            search: search || undefined
          })}`);
          return unwrapList(inv);
        }
      }
    },

    users: {
      list:       (params = {}) => get(`/users${toQuery(params)}`),
      get:        (id)           => get(`/users/${id}`),
      create:     (data)         => post('/users', data),
      update:     (id, data)      => put(`/users/${id}`, data),
      deactivate: (id)           => patch(`/users/${id}/deactivate`),
      activate:   (id)           => patch(`/users/${id}/activate`)
    },

    sales: {
      list:   (params = {}) => get(`/sales${toQuery(params)}`),
      get:    (id)           => get(`/sales/${id}`),
      create: (data)         => post('/sales', data)
    },

    clients: {
      list:   (params = {}) => get(`/clients${toQuery(params)}`),
      get:    (id)           => get(`/clients/${id}`),
      create: (data)         => post('/clients', data),
      update: (id, data)     => put(`/clients/${id}`, data),
      statement: (id)        => get(`/clients/${id}/account-statement`),
      registerInstallment: (id, data) => post(`/clients/${id}/installments`, data),
      balances: () => fetchWithMock(
        () => get('/clients/balances'),
        () => ReportMocks.clientBalances()
      )
    },

    ventas: {
      list:   (params) => get(`/sales${toQuery(params)}`),
      create: (data)   => post('/sales', data)
    },

    clientes: {
      list:            (params) => get(`/clients${toQuery(params)}`),
      create:          (data)   => post('/clients', data),
      statement:       (id)     => get(`/clients/${id}/account-statement`),
      registerInstallment: (id, data) => post(`/clients/${id}/installments`, data)
    },

    gastos: {
      create: (data) => post('/outgoings/register', {
        type: data.type,
        total: data.monto ?? data.amount,
        date: data.fecha,
        description: data.descripcion ?? data.description,
        branchId: data.sucursal ?? data.branchId
      }),
      list: (params = {}) => get(`/outgoings${toQuery({
        branchId: params.sucursal ?? params.branchId,
        type: params.tipo ?? params.type,
        from: params.from ?? params.fechaDesde,
        to: params.to ?? params.fechaHasta
      })}`),
      // Sprint 5 helper (opc. si se quiere reutilizar en dashboard)
      balance: (params = {}) => API.outgoings?.balance ? API.outgoings.balance(params) : Promise.reject(new Error('Balance no disponible'))
    },

    outgoings: {
      balance: (params = {}) => fetchWithMock(
        () => get(`/outgoings/balance${toQuery({
          from: params.from,
          to: params.to,
          branchId: params.branchId
        })}`),
        () => ReportMocks.outgoingsBalance(params)
      )
    },

    reports: {
      summary(params = {}) {
        const { period = 'month', from, to, branchId } = params;
        return fetchWithMock(
          () => get(`/reports/summary${toQuery({ period, from, to, branchId })}`),
          () => ReportMocks.summary(params)
        );
      },

      sales(params = {}) {
        const { from, to, branchId, page = 0, size = 10 } = params;
        return fetchWithMock(
          () => get(`/reports/sales${toQuery({ from, to, branchId, page, size })}`),
          () => ReportMocks.salesReport(params)
        );
      },

      topProducts(params = {}) {
        const { from, to, branchId, limit = 5 } = params;
        return fetchWithMock(
          async () => {
            const data = await get(`/sales${toQuery({ from, to, branchId, page: 0, size: 200 })}`);
            return aggregateTopProducts(unwrapList(data), limit);
          },
          () => ReportMocks.topProducts(limit)
        );
      },

      salesByDay(params = {}) {
        const { days = 7, branchId } = params;
        return fetchWithMock(
          async () => {
            const data = await get(`/reports/summary${toQuery({ period: 'week', branchId })}`);
            return data.salesByDay || data.dailySales || mockSalesByDay(days);
          },
          () => mockSalesByDay(days)
        );
      },

      stockAlerts(branchId) {
        const id = branchId ?? undefined;
        return fetchWithMock(
          () => get(`/inventory/products/alerts${toQuery({ branchId: id })}`)
            .catch(() => get(`/products/alerts${toQuery({ idBranch: id, branchId: id })}`)),
          () => ReportMocks.stockAlerts()
        );
      }
    },

    reportes: {
      ventas: (params) => fetchWithMock(
        () => get(`/reports/sales${toQuery(params)}`),
        () => ReportMocks.salesReport(params)
      ),
      resumen: (params) => fetchWithMock(
        () => get(`/reports/summary${toQuery(params)}`),
        () => ReportMocks.summary(params)
      )
    },

    /* Alias legacy usados en pantallas antiguas */
    sucursales:  (params) => get(`/branches${toQuery(params)}`),
    proveedores: (search) => get(`/providers${search ? toQuery({ search }) : ''}`)
  };

})();
