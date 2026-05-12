/* ============================================================
   API.JS — Cervecería Bodega Coco Bonita
   Capa de abstracción para llamadas HTTP al backend Spring Boot
   ============================================================ */

const API = (() => {

  const BASE_URL = '/api';

  /* ---- Fetch genérico con manejo de errores ---- */
  async function request(method, endpoint, body = null) {
    const headers = Auth.authHeaders();
    const opts    = { method, headers };
    if (body) opts.body = JSON.stringify(body);

    let response;
    try {
      response = await fetch(`${BASE_URL}${endpoint}`, opts);
    } catch {
      throw new Error('Sin conexión con el servidor. Verifica tu red.');
    }

    // Token expirado / no autorizado
    if (response.status === 401) {
      Auth.clearSession();
      window.location.href = 'login.html';
      return;
    }

    // Forbid
    if (response.status === 403) {
      throw new Error('No tienes permisos para realizar esta acción.');
    }

    // Not found
    if (response.status === 404) {
      throw new Error('El recurso solicitado no fue encontrado.');
    }

    // Server error
    if (response.status >= 500) {
      throw new Error('Error interno del servidor. Intenta nuevamente.');
    }

    // Bad request con mensaje del backend
    if (response.status === 400) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.message || 'Datos inválidos. Revisa el formulario.');
    }

    // No content
    if (response.status === 204) return null;

    const data = await response.json();
    return data;
  }

  /* ---- Shortcuts ---- */
  const get    = (endpoint)        => request('GET',    endpoint);
  const post   = (endpoint, body)  => request('POST',   endpoint, body);
  const put    = (endpoint, body)  => request('PUT',    endpoint, body);
  const del    = (endpoint)        => request('DELETE', endpoint);

  /* ---- Endpoints por módulo ---- */
  return {
    get, post, put, del,

    auth: {
      login:  (creds) => post('/auth/login', creds),
      logout: ()      => post('/auth/logout')
    },

    productos: {
      list:    ()         => get('/productos'),
      create:  (p)        => post('/productos', p),
      update:  (id, p)    => put(`/productos/${id}`, p),
      remove:  (id)       => del(`/productos/${id}`)
    },

    ventas: {
      list:    ()         => get('/ventas'),
      create:  (v)        => post('/ventas', v)
    },

    clientes: {
      list:    ()         => get('/clientes'),
      create:  (c)        => post('/clientes', c),
      abonar:  (id, data) => post(`/clientes/${id}/abonos`, data)
    },

    gastos: {
      list:    ()         => get('/gastos'),
      create:  (g)        => post('/gastos', g)
    },

    reportes: {
      ventas:  (params)   => get(`/reportes/ventas?${new URLSearchParams(params)}`)
    }
  };

})();
