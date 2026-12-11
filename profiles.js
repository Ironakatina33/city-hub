(() => {
  'use strict';

  const planning = 'https://planning.city-ornano.fr';
  const profileKey = 'cityhub.view-profile';
  const $ = id => document.getElementById(id);
  const dialog = $('profileDialog');
  const list = $('profileChoices');
  const login = $('profileLogin');
  const pin = $('profilePin');
  const logout = $('profileLogout');
  const open = $('profileOpen');
  const planningLink = $('profilePlanning');
  const planningCard = document.querySelector('[data-app="planning"]');
  const placeholder = $('currentAvatar').firstElementChild.cloneNode(true);

  let people = [];
  let session = null;
  let consultation = null;
  let admin = null;
  let ready = false;
  let busy = false;
  let goToPlanning = false;

  const roleLabel = {
    employee: 'Consultation',
    manager: 'Manager · consultation',
    admin: 'Administration',
  };

  function rememberedProfile(value) {
    try {
      if (value === undefined) return Number(sessionStorage.getItem(profileKey));
      if (value === null) sessionStorage.removeItem(profileKey);
      else sessionStorage.setItem(profileKey, String(value));
    } catch {}
    return null;
  }

  function setStatus(message = '') {
    const status = $('profileStatus');
    status.textContent = message;
    status.hidden = !message;
  }

  async function request(path, body, csrf) {
    const options = {
      cache: 'no-store',
      credentials: 'include',
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
    };
    if (body) {
      options.method = 'POST';
      options.headers = { 'Content-Type': 'application/json' };
      if (csrf) options.headers['X-CSRF-Token'] = csrf;
      options.body = JSON.stringify(body);
    }
    const response = await fetch(planning + '/api/' + path, options);
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || 'City Équipe est momentanément indisponible.');
    return data;
  }

  function avatar(container, person) {
    container.replaceChildren();
    if (!person) {
      container.append(placeholder.cloneNode(true));
      return;
    }
    container.textContent = person.name.trim().split(/\s+/).slice(0, 2)
      .map(word => Array.from(word)[0]).join('').toLocaleUpperCase('fr');
    if (person.has_avatar) {
      const photo = new Image();
      photo.alt = '';
      photo.loading = 'lazy';
      photo.referrerPolicy = 'no-referrer';
      photo.addEventListener('error', () => photo.remove(), { once: true });
      photo.src = planning + '/api/avatars/' + person.id;
      container.append(photo);
    }
  }

  function planningURL() {
    return consultation && !session
      ? planning + '/#hub-profile=' + consultation.id
      : planning + '/';
  }

  function renderCard() {
    const person = ready && (session?.user || consultation);
    const withPhoto = person && (people.find(item => item.id === person.id) || person);
    avatar($('currentAvatar'), withPhoto);
    $('profileTitle').textContent = person ? person.name : 'Mon profil';
    $('profileSummary').textContent = person ? roleLabel[person.role] : 'Choisissez votre profil pour retrouver vos horaires.';
    open.firstChild.textContent = person ? 'Gérer mon profil ' : 'Choisir mon profil ';
    open.classList.toggle('profile-secondary', Boolean(person));
    planningLink.href = planningURL();
    planningLink.firstChild.textContent = session ? 'Ouvrir City Équipe ' : 'Mes horaires ';
    planningLink.hidden = !person;
    if (planningCard && document.documentElement.dataset.access === 'preview') {
      planningCard.href = ready ? planningURL() : planning + '/';
    }
  }

  function renderDialog() {
    if (!dialog.open) return;
    $('profileDialogTitle').textContent = admin?.name || (session ? 'Mon profil' : 'Qui êtes-vous ?');
    $('profileHelp').textContent = admin
      ? 'Utilisez votre code administrateur City Équipe.'
      : session
        ? 'Vous êtes connecté à City Équipe en tant qu’administrateur.'
        : 'Votre profil ouvre vos horaires en consultation.';
    login.hidden = !admin;
    list.hidden = !ready || !!admin || !!session;
    logout.hidden = !ready || !!admin || !(session || consultation);
    $('profileRetry').hidden = ready || busy;
    $('profileFallback').hidden = ready || busy;
    logout.disabled = busy;
    for (const button of login.querySelectorAll('button, input')) button.disabled = busy;
    list.replaceChildren();
    if (list.hidden) return;

    for (const person of people) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'profile-choice';
      button.disabled = busy;
      if (person.role !== 'admin') button.setAttribute('aria-pressed', String(person.id === consultation?.id));
      const icon = document.createElement('span');
      icon.className = 'profile-avatar';
      icon.setAttribute('aria-hidden', 'true');
      avatar(icon, person);
      const labels = document.createElement('span');
      const name = document.createElement('strong');
      const role = document.createElement('small');
      name.textContent = person.name;
      role.textContent = roleLabel[person.role];
      labels.append(name, role);
      button.append(icon, labels);
      button.addEventListener('click', () => selectProfile(person));
      list.append(button);
    }
  }

  function finishSelection() {
    const forward = dialog.open && goToPlanning;
    dialog.close();
    renderCard();
    if (forward) location.assign(planningURL());
  }

  function selectProfile(person) {
    if (person.role === 'admin') {
      admin = person;
      setStatus();
      renderDialog();
      pin.focus();
      return;
    }
    consultation = person;
    rememberedProfile(person.id);
    finishSelection();
  }

  async function refresh() {
    if (busy) return;
    busy = true;
    setStatus('Chargement des profils…');
    renderDialog();
    let message = '';
    try {
      const [roster, current] = await Promise.all([request('profiles'), request('me')]);
      people = roster.profiles.filter(person =>
        Number.isSafeInteger(person.id) && person.id > 0 &&
        typeof person.name === 'string' && Object.hasOwn(roleLabel, person.role));
      session = current.user?.role === 'admin' ? current : null;
      const id = rememberedProfile();
      consultation = session ? null : people.find(person => person.id === id && person.role !== 'admin');
      if (!consultation) rememberedProfile(null);
      ready = true;
      if (people.length === 0 && !session) message = 'Aucun profil actif dans City Équipe.';
    } catch {
      ready = false;
      message = 'Impossible de charger les profils. Vous pouvez ouvrir City Équipe directement.';
    } finally {
      busy = false;
      setStatus(message);
      renderCard();
      renderDialog();
    }
  }

  function showProfiles(forPlanning = false) {
    goToPlanning = forPlanning;
    dialog.showModal();
    renderDialog();
    if (!busy) refresh();
  }

  open.addEventListener('click', () => showProfiles());
  $('profileRetry').addEventListener('click', refresh);
  $('profileBack').addEventListener('click', () => {
    admin = null;
    pin.value = '';
    setStatus();
    renderDialog();
    list.firstElementChild?.focus();
  });
  planningCard?.addEventListener('click', event => {
    if (document.documentElement.dataset.access !== 'preview' || !ready || session || consultation || event.button !== 0 ||
        event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    showProfiles(true);
  });
  dialog.addEventListener('cancel', event => {
    if (busy && admin) event.preventDefault();
  });
  dialog.addEventListener('close', () => {
    admin = null;
    pin.value = '';
    goToPlanning = false;
  });

  login.addEventListener('submit', async event => {
    event.preventDefault();
    if (!admin || busy) return;
    busy = true;
    const credentials = { login: admin.login, pin: pin.value };
    pin.value = '';
    setStatus('Connexion…');
    renderDialog();
    try {
      await request('login', credentials);
      // Confirm the browser accepted the Planning cookie before showing a session.
      const current = await request('me');
      if (current.user?.role !== 'admin') throw new Error('Le navigateur n’a pas ouvert la session City Équipe.');
      session = current;
      consultation = null;
      rememberedProfile(null);
      finishSelection();
      window.dispatchEvent(new Event('city-legacy-session'));
    } catch (error) {
      setStatus(error instanceof TypeError ? 'City Équipe est momentanément inaccessible.' : error.message);
    } finally {
      busy = false;
      renderDialog();
      if (admin && dialog.open) pin.focus();
    }
  });

  logout.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    setStatus('Fermeture du profil…');
    renderDialog();
    try {
      if (session) {
        const current = await request('me');
        if (current.user) await request('logout', {}, current.csrf);
      }
      session = null;
      consultation = null;
      rememberedProfile(null);
      setStatus();
      renderCard();
      window.dispatchEvent(new Event('city-legacy-session'));
    } catch {
      setStatus('Impossible de fermer la session. Réessayez.');
    } finally {
      busy = false;
      renderDialog();
      list.firstElementChild?.focus();
    }
  });

  window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !dialog.open) refresh();
  });
  window.addEventListener('city-account-access', renderCard);
  refresh();
})();
