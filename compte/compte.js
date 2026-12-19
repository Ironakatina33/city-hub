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
      const detail = error instanceof TypeError || error.name === 'TimeoutError' ? 'City Hub est momentanément indisponible.' : error.message;
      if (dialog.open) {
        $('staffError').textContent = detail;
        dialog.scrollTop = 0;
        return;
      }
      message(detail,true);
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
      labels.append(text('strong',person.name),text('small',person.owner ? 'Direction' : person.enrolled ? 'Compte activé' : 'Première connexion'));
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
    switchView();
    $('bootstrapExit').hidden = !account?.bootstrap || Boolean(token);
    $('managementTitle').textContent = user?.owner ? 'Équipe du magasin' : 'Activation de la direction';
    $('createEmployee').hidden = !user?.owner;
    $('enforce').hidden = !user?.owner || account.required;
    $('retry').hidden = true;
    if (!user) return;

    $('accountName').textContent = user.name;
    $('accountLogin').textContent = user.login + ' · ' + grade(user);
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
    if (dialog.open) dialog.close();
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

  const grade = person => person.owner ? 'Direction' : person.role === 'manager' ? 'Responsable' : 'Employé';
  const access = person => !person.active ? 'paused' : person.enrolled ? 'ready' : 'pending';
  const clean = value => value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr');
  const dialog = $('staffDialog');
  const staffForm = $('staffForm');
  let roster = [];
  let editing = null;
  let operation = null;

  function switchView() {
    const owner = Boolean(account?.user?.owner && !token);
    const team = owner && location.hash === '#gestion';
    $('accountNav').hidden = !owner;
    $('accountView').hidden = !account?.user || team || Boolean(token);
    $('gestion').hidden = !team && !(account?.bootstrap && !token);
    $('rosterTools').hidden = $('teamHelp').hidden = !owner;
    for (const link of $('accountNav').querySelectorAll('a')) {
      if ((link.hash === '#gestion') === team) link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    }
    document.title = (team ? 'Gestion de l’équipe' : 'Mon compte') + ' · City Hub';
    if (!owner) {
      roster = [];
      registry.replaceChildren();
      resetFilters();
      if (dialog.open) dialog.close();
      if (inviteDialog.open) inviteDialog.close();
    }
  }

  window.addEventListener('hashchange', () => {
    if (!account?.user?.owner || token) return;
    if (dialog.open) dialog.close();
    if (inviteDialog.open) inviteDialog.close();
    switchView();
    window.scrollTo(0,0);
    if (!$('gestion').hidden) guarded(loadUsers);
  });

  function resetFilters(){
    $('staffSearch').value = $('staffGrade').value = $('staffStatus').value = '';
  }
  function showRoster(){
    const search = clean($('staffSearch').value);
    const role = $('staffGrade').value;
    const status = $('staffStatus').value;
    const visible = roster.filter(person =>
      (!search || clean(person.name + ' ' + person.login).includes(search)) &&
      (!role || role === (person.owner ? 'owner' : person.role)) &&
      (!status || status === access(person))
    );
    const pending = roster.filter(person=>access(person)==='pending').length;
    $('teamSubtitle').textContent = account.user?.owner ?
      (visible.length===roster.length ? roster.length+' profils' : visible.length+' sur '+roster.length+' profils') +
      (pending ? ' · '+pending+' à activer' : '') : 'Première installation';
    registry.replaceChildren();
    $('noMatch').hidden = visible.length>0 || !account.user?.owner;
    for (const person of visible) {
      const row = document.createElement('li');
      row.className = 'roster-grid';
      row.dataset.status = access(person);
      const info = document.createElement('div');
      info.className = 'roster-person';
      const badge = text('span', person.name.trim().split(/\s+/).slice(0,2).map(p=>p[0]).join('').toLocaleUpperCase('fr'));
      badge.setAttribute('aria-hidden','true');
      const name = text('strong', person.name);
      if (person.id === account.user?.id) name.append(text('small','Moi'));
      if (roster.some(other=>other.id!==person.id && clean(other.name)===clean(person.name))) {
        name.append(text('em',person.login));
      }
      info.append(badge,name);
      const level = text('span',grade(person));
      level.className = 'roster-grade';
      level.dataset.role = person.owner ? 'owner' : person.role;
      const label = !person.active ? 'Suspendu' : person.enrolled ? 'Actif' : person.invited ? 'Lien créé' : 'À inviter';
      const state = text('span',label);
      state.className = 'roster-state';
      const action = text('span','Protégé');
      action.className = 'roster-lock';
      row.append(info,level,state);
      if (account.user?.owner && !person.owner) {
        const button = text('button','Gérer');
        button.type = 'button';
        button.className = 'acct-btn acct-secondary roster-edit';
        button.setAttribute('aria-label','Gérer le profil de '+person.name);
        button.addEventListener('click',()=>editProfile(person));
        row.append(button);
      } else if (person.owner && !person.enrolled && person.active) {
        row.append(actionButton('Inviter',()=>openInvite(person),true));
      } else if (person.owner) row.append(action);
      registry.append(row);
    }
  }

  async function loadUsers() {
    const current = account;
    const {users, ownersConfigured} = await api.request('users');
    if (account !== current) return;
    $('setup').hidden = ownersConfigured || !account.bootstrap;
    if (!$('setup').hidden) {
      ownerOptions(users,'andrew');
      ownerOptions(users,'antoine');
    }
    roster = users.sort((a,b)=>Number(b.active)-Number(a.active) || a.name.localeCompare(b.name,'fr'));
    showRoster();
  }

  function editProfile(person=null) {
    if (!account?.user?.owner || person?.owner || busy) return;
    editing = person;
    operation = null;
    staffForm.reset();
    $('staffFields').hidden = false;
    $('staffConfirm').hidden = true;
    $('staffTitle').textContent = person ? 'Modifier le profil' : 'Nouveau profil';
    $('staffLogin').textContent = person ? person.login + ' · ' + grade(person) :
      'Tu obtiendras un lien privé valable 48 h pour la création du PIN.';
    $('staffError').textContent = '';
    $('staffActions').hidden = !person;
    $('saveStaff').textContent = person ? 'Enregistrer' : 'Créer et obtenir le lien';
    if (person) {
      staffForm.elements.name.value = person.name;
      staffForm.elements.role.value = person.role;
      $('staffInvite').hidden = !person.active;
      $('staffInvite').textContent = person.enrolled ? 'Réinitialiser le PIN' : person.invited ? 'Renouveler le lien' : 'Créer le lien';
      $('staffToggle').textContent = person.active ? 'Suspendre l’accès' : 'Réactiver l’accès';
    }
    dialog.showModal();
    dialog.scrollTop = 0;
    if (!person) staffForm.elements.name.focus();
  }

  function prepareAction(action) {
    const p = editing;
    if (!p || busy) return;
    const n = p.upcoming;
    const impact = n===0 ? 'Aucun service à venir.' : n===1 ? '1 service à venir sera retiré.' : n+' services à venir seront retirés.';
    const options = {
      remove:['Supprimer le compte de '+p.name+' ?',impact+' Les congés et absences à partir de demain seront retirés. Les demandes en attente seront annulées.',
        'Le PIN, les coordonnées, la photo et les accès seront supprimés définitivement. Le nom et le planning passé seront conservés.',
        'Supprimer définitivement'],
      suspend:['Suspendre '+p.name+' ?','Toutes les sessions seront fermées et les liens invalidés. Son profil et ses horaires seront conservés.',
        'Tu pourras réactiver son accès ici.','Suspendre'],
      resume:['Réactiver '+p.name+' ?',p.enrolled?'Son PIN actuel fonctionnera à nouveau.':'Tu recevras un lien privé pour sa première connexion.',
        'Le profil réapparaîtra dans le planning.','Réactiver'],
      invite:[p.enrolled?'Réinitialiser le PIN de '+p.name+' ?':'Inviter '+p.name+' ?',
        'Le nouveau lien privé sera valable 48 h et remplacera le précédent.',
        p.enrolled?'Le PIN actuel reste valide jusqu’à l’utilisation du lien.':'Transmets le lien uniquement à la personne concernée.','Créer le lien'],
    };
    if (action==='remove' && !Number.isSafeInteger(n)) {
      $('staffError').textContent='Actualise la liste pour vérifier le planning avant la suppression.';
      return;
    }
    operation = action;
    const [title,impactText,detail,button] = options[action];
    $('staffError').textContent = '';
    $('staffTitle').textContent = title;
    $('actionImpact').textContent = impactText;
    $('actionDetail').textContent = detail;
    $('staffProceed').textContent = button;
    $('staffProceed').classList.toggle('remove-final',action==='remove');
    $('staffFields').hidden = true;
    $('staffConfirm').hidden = false;
    $('staffCancel').focus();
  }

  const expected = ({name,role,active}) => ({name,role,active});
  async function refreshAfter(messageText) {
    dialog.close();
    await loadUsers();
    message(messageText);
    window.scrollTo(0,0);
  }
  onSubmit('staffForm',async ({name,role})=>{
    if (!account?.user?.owner || editing?.owner || !dialog.open || operation) return;
    name = name.trim().replace(/\s+/g,' ');
    if (name.length<2) throw new Error('Indique au moins deux caractères.');
    if (editing) {
      await write('users/'+editing.id,'PATCH',{name,role,expected:expected(editing)});
      await refreshAfter('Profil de '+name+' mis à jour.');
    } else {
      const {person,invite} = await write('users','POST',{name,role});
      resetFilters();
      dialog.close();
      showInvitation(person,invite);
      await loadUsers();
    }
  });

  $('staffProceed').addEventListener('click',()=>guarded(async()=>{
    const p = editing;
    if (!account?.user?.owner || !p || p.owner || !operation) return;
    const path = 'users/'+p.id;
    if (operation==='remove') {
      await write(path,'DELETE',{confirm:p.login,upcoming:p.upcoming,expected:expected(p)});
      await refreshAfter('Compte de '+p.name+' supprimé.');
    } else if (operation==='invite') {
      await openInvite(p);
    } else {
      const active = operation==='resume';
      await write(path,'PATCH',{active,expected:expected(p)});
      if (active && !p.enrolled) {
        dialog.close();
        await loadUsers();
        await openInvite(p);
      } else {
        await refreshAfter('Accès de '+p.name+(active?' réactivé.':' suspendu.'));
      }
    }
  }));
  $('createEmployee').addEventListener('click',()=>editProfile());
  $('staffDelete').addEventListener('click',()=>prepareAction('remove'));
  $('staffInvite').addEventListener('click',()=>prepareAction('invite'));
  $('staffToggle').addEventListener('click',()=>prepareAction(editing.active?'suspend':'resume'));
  $('staffCancel').addEventListener('click',()=>{
    operation=null;
    $('staffError').textContent='';
    $('staffFields').hidden=false;
    $('staffConfirm').hidden=true;
    $('staffTitle').textContent='Modifier le profil';
    $('closeStaff').focus();
  });
  $('closeStaff').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
  $('staffSearch').addEventListener('input',showRoster);
  $('staffGrade').addEventListener('change',showRoster);
  $('staffStatus').addEventListener('change',showRoster);
  $('clearFilters').addEventListener('click',()=>{resetFilters();showRoster()});
  $('refreshUsers').addEventListener('click',()=>guarded(loadUsers));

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
    if (location.hash === '#gestion' && account.user.owner && !openPlanning) {
      window.scrollTo(0,0);
      return;
    }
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
