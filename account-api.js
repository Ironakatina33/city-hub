(() => {
  'use strict';
  const origin = 'https://planning.city-ornano.fr';
  const base = origin + '/api/hub/accounts/';
  window.CityAccounts = {
    base,
    planning: origin + '/',
    async request(path, options = {}) {
      const {method = 'GET', body, csrf} = options;
      const headers = {};
      if (method !== 'GET') {
        headers['Content-Type'] = body instanceof Blob ? 'image/jpeg' : 'application/json';
        if (csrf) headers['X-CSRF-Token'] = csrf;
      }
      const response = await fetch(base + path, {
        method, headers, credentials: 'include', cache: 'no-store', redirect: 'error',
        body: method === 'GET' ? undefined : body instanceof Blob ? body : JSON.stringify(body ?? {}),
        signal: AbortSignal.timeout(15000),
      });
      if (response.ok && path === 'photo' && method === 'GET') return response.blob();
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || 'Le compte n’est pas disponible.');
      return data;
    },
  };
})();
