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
      registerInstallment: (id, data) => post(`/clients/${id}/installments`, data)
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
      list:   () => Promise.reject(new Error('Gastos: API REST pendiente en el backend.')),
      create: () => Promise.reject(new Error('Gastos: API REST pendiente en el backend.'))
    },

    reportes: {
      ventas: () => Promise.reject(new Error('Reportes: API REST pendiente en el backend.'))
    },

    /* Alias legacy usados en pantallas antiguas */
    sucursales:  (params) => get(`/branches${toQuery(params)}`),
    proveedores: (search) => get(`/providers${search ? toQuery({ search }) : ''}`)
  };

})();
