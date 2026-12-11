(() => {
  'use strict';
  const root = document.documentElement;
  const mode = document.getElementById('accessMessage');
  const entry = document.getElementById('accountLink');
  const retry = document.getElementById('accessRetry');
  const invite = /^#invitation=([a-f0-9]{64})$/.exec(location.hash);
  if (invite) {
    location.replace('./compte/' + invite[0]);
    return;
  }

  let checking = false;
  async function check() {
    if (checking) return;
    checking = true;
    retry.hidden = true;
    try {
      const result = await window.CityAccounts.request('status');
      root.dataset.access = result.user ? 'member' : result.required ? 'locked' : 'preview';
      mode.textContent = result.user
        ? 'Connecté · ' + result.user.name
        : result.required ? 'Connecte-toi pour ouvrir les outils du magasin.' : 'Active ou retrouve ton compte personnel.';
      entry.textContent = result.user ? 'Mon compte' : result.bootstrap ? 'Configurer les comptes' : 'Se connecter';
      entry.hidden = false;
      if (result.user) {
        const planningCard = document.querySelector('[data-app="planning"]');
        if (planningCard) planningCard.href = window.CityAccounts.planning;
      }
      window.dispatchEvent(new Event('city-account-access'));
    } catch {
      root.dataset.access = 'locked';
      mode.textContent = 'La connexion est momentanément indisponible.';
      entry.hidden = true;
      retry.hidden = false;
    } finally {
      checking = false;
    }
  }

  retry.addEventListener('click', check);
  window.addEventListener('city-legacy-session', check);
  window.addEventListener('pageshow', event => { if (event.persisted) check(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  check();
})();
