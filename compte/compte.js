(() => {
  'use strict';

  const api = window.CityAccounts;
  const $ = id => document.getElementById(id);
  const main = document.querySelector('main');
  const hash = api.invitation(location.hash);
  let token = hash?.[1] || null;
  let activationLogin = hash?.[2] || null;
  let selected = null;
  if (hash) history.replaceState(history.state, '', location.pathname + location.search);
  const next = new URLSearchParams(location.search).get('next');
  const destinations = new Map([['planning',api.planning],['fle','https://fle.city-ornano.fr/'],['fle-hub','https://fle.city-ornano.fr/hub/'],['fle-preparation','https://fle.city-ornano.fr/hub/preparation.html'],['assist','/assist/']]);
  const destination = destinations.get(next) || '../';
  const openPlanning = destinations.has(next);
  const registry = $('users');
  const notice = $('notice');
  const inviteDialog = $('inviteDialog');
  let account = null;
  let busy = false;
  let photoUrl = null;

  try {
    if (JSON.parse(localStorage.getItem('cityhub.theme.v1')) === 'dark') {
      document.documentElement.dataset.theme = 'dark';
    }
  } catch {}

  $('accountTheme').addEventListener('click',()=>{const theme=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=theme;try{localStorage.setItem('cityhub.theme.v1',JSON.stringify(theme));}catch{}});
  $('profileSearch').addEventListener('input',()=>{const value=$('profileSearch').value.toLocaleLowerCase('fr').trim();for(const button of $('accountChoices').querySelectorAll('button'))button.hidden=!button.textContent.toLocaleLowerCase('fr').includes(value);});
  function message(value = '', error = false) {
    notice.textContent = value;
    notice.dataset.error = String(error);
  }

  function text(tag, value) {
    const element = document.createElement(tag);
    element.textContent = value;
    return element;
  }

  async function guarded(action) {
    if (busy) return;
    busy = true;
    const buttons = [...main.querySelectorAll('button:not(:disabled)')];
    for (const button of buttons) button.disabled = true;
    message();
    try { await action(); }
    catch (error) {
      message(error instanceof TypeError || error.name === 'TimeoutError' ? 'City Hub est momentanément indisponible.' : error.message, true);
      window.scrollTo({top: 0, behavior: 'instant'});
    } finally {
      busy = false;
      for (const button of buttons) button.disabled = false;
    }
  }

  function write(path, method, body) {
    return api.request(path, {method, body, csrf: account?.csrf});
  }

  async function legacyRequest(path, body, csrf) {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (csrf) headers['X-CSRF-Token'] = csrf;
    const response = await fetch(new URL('api/' + path, api.planning), {
      method: body === undefined ? 'GET' : 'POST',
      headers, credentials:'include', cache:'no-store', redirect:'error',
      body:body === undefined ? undefined : JSON.stringify(body),
      signal:AbortSignal.timeout(15000)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || 'Accès administrateur indisponible.');
    return data;
  }
  async function loadBootstrap() {
    const select = $('bootstrapForm').elements.login;
    select.replaceChildren(new Option('Choisir un administrateur',''));
    const {profiles} = await legacyRequest('profiles');
    for (const person of profiles.filter(p=>p.role === 'admin' && typeof p.login === 'string')) {
      select.append(new Option(person.name,person.login));
    }
    if (select.options.length === 2) select.selectedIndex = 1;
    if (select.options.length === 1) select.options[0].text = 'Aucun administrateur existant';
  }
  $('bootstrapLogin').addEventListener('toggle',()=>{
    if ($('bootstrapLogin').open) guarded(loadBootstrap);
  });
  function selectPerson(person) {
    selected = person;
    $('accountChoices').hidden = Boolean(person);
    $('profileSearchLabel').hidden = Boolean(person);
    if (!person) {$('profileSearch').value='';for(const button of $('accountChoices').querySelectorAll('button'))button.hidden=false;}
    $('backChoice').hidden = !person;
    $('loginForm').hidden = !person;
    $('chooserHelp').textContent = person ? (person.enrolled ? 'Bienvenue !' : 'Configure ton premier accès.') : 'Choisis ton profil pour accéder à ton espace.';
    if (!person) return;
    const form = $('loginForm');
    form.reset();
    form.elements.login.value = person.login;
    $('selectedName').textContent = person.name;
    const field = form.elements.password;
    const legacy = person.enrolled && !person.pin;
    field.maxLength = legacy ? 128 : 4;
    field.inputMode = legacy ? 'text' : 'numeric';
    field.pattern = legacy ? '.*' : '[0-9]{4}';
    $('loginLabel').firstChild.textContent = legacy ? 'Ancien mot de passe ' : 'Code PIN ';
    $('firstAccess').hidden = person.enrolled;
    form.elements.invitation.required = !person.enrolled;
    $('loginSubmit').textContent = person.enrolled ? 'Se connecter' : 'Créer mon code';
    field.focus();
  }
  async function loadChoices() {
    const {profiles} = await api.request('profiles');
    const list = $('accountChoices');
    list.replaceChildren();
    for (const person of profiles) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'account-choice';
      const avatar = text('span', person.name.trim().split(/\s+/).slice(0,2).map(p=>p[0]).join('').toUpperCase());
      avatar.className = 'profile-avatar';
      const labels = document.createElement('span');
      labels.append(text('strong',person.name),text('small',person.owner ? 'Responsable' : person.enrolled ? 'Employé' : 'Première connexion'));
      button.append(avatar,labels);
      button.addEventListener('click',()=>selectPerson(person));
      list.append(button);
    }
    if (!profiles.length) list.append(text('p','Aucun compte disponible. Pour la première installation, utilise Administration ci-dessous. Sinon, contacte Andrew ou Antoine.'));
    selectPerson(null);
  }
  $('backChoice').addEventListener('click',()=>selectPerson(null));
  function pin(value) {
    if (!/^\d{4}$/.test(value)) throw new Error('Choisis exactement quatre chiffres.');
    return value;
  }
  function render() {
    const user = account?.user;
    $('inviteView').hidden = !token;
    $('loginView').hidden = Boolean(token || user || account?.bootstrap);
    $('bootstrapLogin').hidden = Boolean(token || user || account?.bootstrap || account?.required);
    $('accountView').hidden = !user || Boolean(token);
    $('gestion').hidden = !(account?.bootstrap || user?.owner) || Boolean(token);
    $('bootstrapExit').hidden = !account?.bootstrap || Boolean(token);
    $('managementTitle').textContent = user?.owner ? 'Gestion de l’équipe' : 'Activation des comptes patrons';
    $('createEmployee').hidden = !user?.owner;
    $('enforce').hidden = !user?.owner || account.required;
    $('retry').hidden = true;
    if (!user) return;

    $('accountName').textContent = user.name;
    $('accountLogin').textContent = user.login + (user.owner ? ' · Responsable' : '');
    $('profileForm').elements.email.value = user.email;
    $('profileForm').elements.phone.value = user.phone;
    $('removePhoto').hidden = !user.hasPhoto;
    $('initials').textContent = user.name.trim().split(/\s+/).slice(0, 2)
      .map(word => Array.from(word)[0]).join('').toLocaleUpperCase('fr');
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    photoUrl = null;
    if (user.hasPhoto) showPhoto(user);
  }

  async function showPhoto(user) {
    try {
      const blob = await api.request('photo');
      if (account?.user !== user) return;
      photoUrl = URL.createObjectURL(blob);
      const photo = new Image();
      photo.alt = '';
      photo.src = photoUrl;
      $('initials').append(photo);
    } catch {}
  }

  function actionButton(label, action, primary = false) {
    const button = text('button', label);
    button.type = 'button';
    button.className = 'acct-btn' + (primary ? '' : ' acct-secondary');
    button.addEventListener('click', () => guarded(action));
    return button;
  }

  function showInvitation(person, invite) {
    $('inviteTitle').textContent = person.enrolled ? 'Lien de réinitialisation' : 'Lien de première connexion';
    $('inviteRecipient').textContent = person.name + ' · Lien valable 48 h';
    $('inviteLink').value = invite;
    $('copyStatus').textContent = '';
    inviteDialog.showModal();
    $('inviteLink').select();
  }

  async function openInvite(person) {
    const {invite} = await write('users/' + person.id + '/invite', 'POST');
    showInvitation(person, invite);
    await loadUsers();
  }

  function ownerOptions(users, name) {
    const select = $('ownerForm').elements[name];
    select.replaceChildren(new Option('Choisir', ''));
    for (const person of users) {
      if ((person.active || name === 'antoine') && person.name.trim().split(/\s+/)[0].toLocaleLowerCase('fr') === name) {
        select.append(new Option(person.name + ' · ' + person.login, String(person.id)));
      }
    }
    if (name === 'antoine' && select.options.length === 1) {
      select.append(new Option('Créer le profil Antoine', 'new'));
    }
    if (select.options.length === 2) select.selectedIndex = 1;
  }

  async function loadUsers() {
    const {users, ownersConfigured} = await api.request('users');
    $('setup').hidden = ownersConfigured || !account.bootstrap;
    if (!$('setup').hidden) {
      ownerOptions(users, 'andrew');
      ownerOptions(users, 'antoine');
    }
    registry.replaceChildren();
    for (const person of users) {
      const item = document.createElement('li');
      const info = document.createElement('div');
      const status = person.active ? person.enrolled ? 'Compte activé' : person.invited ? 'Invitation en cours' : 'À inviter' : 'Accès suspendu';
      info.append(text('strong', person.name), text('small', [
        person.owner ? 'Responsable' : null, status,
      ].filter(Boolean).join(' · ')));
      const actions = document.createElement('div');
      actions.className = 'acct-buttons';
      if (person.active && (account.user?.owner || (person.owner && !person.enrolled))) {
        actions.append(actionButton(person.enrolled ? 'Créer un lien de réinitialisation' : 'Créer un lien de première connexion', async () => {
          if (person.enrolled && !confirm('Créer un nouveau lien d’activation pour ' + person.name + ' ?')) return;
          await openInvite(person);
        }, true));
      }
      if (account.user?.owner && !person.owner) actions.append(actionButton(person.active ? 'Suspendre' : 'Réactiver', async () => {
        if (person.active && !confirm('Suspendre l’accès de ' + person.name + ' ?')) return;
        await write('users/' + person.id, 'PATCH', {active: !person.active});
        await loadUsers();
      }));
      item.append(info, actions);
      registry.append(item);
    }
  }

  async function reload() {
    account = await api.request('status');
    render();
    if (!$('gestion').hidden) await loadUsers();
    if (!account.user && !token && !account.bootstrap) await loadChoices();
  }

  function onSubmit(id, handler) {
    $(id).addEventListener('submit', event => {
      event.preventDefault();
      const form = event.currentTarget;
      const values = Object.fromEntries(new FormData(form));
      guarded(() => handler(values, form));
    });
  }

  async function signedIn(path, body, form) {
    await write(path, 'POST', body);
    form.reset();
    token = null;
    await reload();
    if (!account.user) throw new Error('Le navigateur n’a pas ouvert la session City Hub.');
    location.replace(destination);
  }

  onSubmit('bootstrapForm', async ({login,pin},form) => {
    await legacyRequest('login',{login,pin});
    form.reset();
    await reload();
    if (!account.bootstrap) {
      const current = await legacyRequest('me');
      if (current.user?.role === 'admin' && current.csrf) await legacyRequest('logout',{},current.csrf);
      await reload();
      throw new Error('L’installation initiale est déjà terminée. Connecte-toi avec ton compte City Hub.');
    }
    $('bootstrapLogin').open = false;
    message('Accès administrateur vérifié. Configure Andrew et Antoine ci-dessous.');
  });
  onSubmit('loginForm', async ({login, password, invitation}, form) => {
    if (!selected || selected.login !== login) throw new Error('Choisis ton profil.');
    if (!selected.enrolled) {
      let match;
      try { match = api.invitation(new URL(invitation).hash); } catch {}
      if (!match || match[2].toLowerCase() !== login.toLowerCase()) throw new Error('Le lien privé ne correspond pas à ce profil.');
      token = match[1]; activationLogin = login;
      $('inviteForm').elements.password.value = pin(password);
      $('inviteForm').elements.confirm.value = '';
      render();
      $('inviteForm').elements.confirm.focus();
      return;
    }
    const credential = selected.pin ? {pin:pin(password)} : {proof:await api.proof(login,password)};
    await signedIn('login', {login,...credential}, form);
  });
  onSubmit('inviteForm', async ({password, confirm}, form) => {
    if (password !== confirm) throw new Error('Les mots de passe doivent être identiques.');
    const login = activationLogin;
    await signedIn('activate', {token, login, pin:pin(password)}, form);
  });
  onSubmit('profileForm', async (values) => {
    await write('profile', 'PATCH', values);
    await reload();
    message('Coordonnées enregistrées.');
  });
  onSubmit('passwordForm', async ({current, password, confirm}, form) => {
    if (password !== confirm) throw new Error('Les mots de passe doivent être identiques.');
    const login = account.user.login;
    const previous = /^\d{4}$/.test(current) ? {currentPin:current} : {current:await api.proof(login,current)};
    await write('password', 'POST', {...previous,pin:pin(password)});
    form.reset();
    await reload();
    message('Mot de passe modifié. Les autres sessions ont été déconnectées.');
  });

  async function jpeg(file) {
    if (!file.size || file.size > 8 * 1024 * 1024) throw new Error('Choisis une image de 8 Mo maximum.');
    let image;
    try { image = await createImageBitmap(file); }
    catch { throw new Error('Impossible d’ouvrir cette photo. Essaie un JPEG, PNG ou WebP.'); }
    try {
      const size = Math.min(image.width, image.height);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = Math.min(size, 512);
      const context = canvas.getContext('2d', {alpha:false});
      context.drawImage(image, (image.width - size) / 2, (image.height - size) / 2,
        size, size, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.86));
      if (!blob) throw new Error('Impossible de convertir cette photo.');
      return blob;
    } finally { image.close(); }
  }

  onSubmit('photoForm', async ({photo}, form) => {
    await write('photo', 'PUT', await jpeg(photo));
    form.reset();
    await reload();
    message('Photo enregistrée.');
  });
  $('removePhoto').addEventListener('click', () => guarded(async () => {
    await write('photo', 'DELETE');
    await reload();
    message('Photo retirée.');
  }));
  onSubmit('ownerForm', async values => {
    await write('owners', 'POST', values);
    await reload();
    message('Andrew et Antoine peuvent maintenant recevoir leur invitation.');
  });
  onSubmit('createForm', async (values, form) => {
    const {person, invite} = await write('users', 'POST', values);
    form.reset();
    $('createEmployee').open = false;
    showInvitation(person, invite);
    await loadUsers();
  });
  $('enforceButton').addEventListener('click', () => guarded(async () => {
    if (!confirm('Activer la connexion obligatoire pour les membres de l’équipe ?')) return;
    await write('require', 'POST');
    await reload();
    message('La connexion est désormais obligatoire.');
  }));
  $('bootstrapExit').addEventListener('click',()=>guarded(async()=>{
    const current=await legacyRequest('me');
    if(current.csrf) await legacyRequest('logout',{},current.csrf);
    await reload();
    message('Accès administrateur fermé.');
  }));
  $('logout').addEventListener('click', () => guarded(async () => {
    await write('logout', 'POST');
    await reload();
    message('Tu es déconnecté.');
  }));
  $('cancelInvite').addEventListener('click', () => {
    token = null;
    $('inviteForm').reset();
    render();
    guarded(loadChoices);
  });
  $('closeInvitation').addEventListener('click', () => inviteDialog.close());
  inviteDialog.addEventListener('close', () => { $('inviteLink').value = ''; });
  $('copyLink').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('inviteLink').value);
      $('copyStatus').textContent = 'Lien copié.';
    } catch {
      $('inviteLink').select();
      $('copyStatus').textContent = 'Le lien est sélectionné. Copie-le depuis le champ.';
    }
  });

  async function start() {
    try {
      await reload();
      message();
      if (openPlanning && account.user && !token) location.replace(destination);
    } catch {
      message('Impossible de vérifier la session. Réessaie dans un instant.', true);
      $('retry').hidden = false;
    }
  }

  $('retry').addEventListener('click', start);
  start();
})();
