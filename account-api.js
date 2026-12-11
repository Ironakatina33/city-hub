(() => {
  'use strict';
  const origin = 'https://planning.city-ornano.fr';
  const base = origin + '/api/hub/accounts/';
  const encoder = new TextEncoder();

  async function proof(login, password) {
    const length = Array.from(password).length;
    if (length < 15 || length > 128 || !password.trim()) {
      throw new Error('Choisis un mot de passe de 15 à 128 caractères.');
    }
    const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
    const result = await crypto.subtle.deriveBits({
      name: 'PBKDF2', hash: 'SHA-256',
      salt: encoder.encode('city-ornano.fr:accounts:v1:' + login.trim().toLowerCase()), iterations: 600000,
    }, key, 256);
    return Array.from(new Uint8Array(result), byte => byte.toString(16).padStart(2, '0')).join('');
  }

  window.CityAccounts = {
    base, proof,
    invitation: hash => /^#invitation=([a-f0-9]{64})&login=([a-z0-9._-]{2,32})$/i.exec(hash),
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
