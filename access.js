(() => {
  'use strict';
  const root = document.documentElement;
  const $ = id => document.getElementById(id);
  const api = window.CityAccounts;
  const invitation = api.invitation(location.hash);
  if (invitation) { location.replace('./compte/' + invitation[0]); return; }
  let checking = false, photoUrl = null;
  async function check() {
    if (checking) return;
    checking = true;
    $('accessRetry').hidden = true;
    try {
      const result = await api.request('status');
      if (!result.user) {
        root.dataset.access = 'locked';
        location.replace('./compte/');
        return;
      }
      const user = result.user;
      root.dataset.access = 'member';
      $('introTitle').textContent = 'Bonjour, ' + user.name.split(' ')[0] + ' !';
      $('accountTitle').textContent = user.name;
      $('accessMessage').textContent = user.owner ? 'Direction' : user.role==='manager' ? 'Responsable' : 'Espace personnel';
      $('staffLink').hidden = !user.owner;
      $('accountLink').textContent = 'Mon compte';
      $('accountLink').hidden = false;
      const avatar = $('accountAvatar');
      avatar.textContent = user.name.trim().split(/\s+/).slice(0,2).map(p=>p[0]).join('').toUpperCase();
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      if (user.hasPhoto) api.request('photo').then(blob=>{
        photoUrl = URL.createObjectURL(blob);
        const img = new Image(); img.alt = ''; img.src = photoUrl; avatar.append(img);
      }).catch(()=>{});
      $('nextService').hidden = false;
      $('nextServiceLabel').textContent = 'PROCHAIN SERVICE';
      $('nextServiceDate').textContent = 'Chargement…';
      $('nextServiceTime').textContent = '';
      try {
        const {shift} = await api.request('next-shift');
        if (!shift) {
          $('nextServiceDate').textContent = 'Aucun service prévu';
          $('nextServiceTime').textContent = 'Consulte ton planning pour les mises à jour.';
        } else {
          $('nextServiceLabel').textContent = shift.ongoing ? 'SERVICE EN COURS' : 'PROCHAIN SERVICE';
          const date = new Date(shift.work_date + 'T12:00:00+01:00');
          $('nextServiceDate').textContent = new Intl.DateTimeFormat('fr-FR',{weekday:'long',day:'numeric',month:'long',timeZone:'Europe/Paris'}).format(date);
          $('nextServiceTime').textContent = shift.starts_at.slice(0,5) + ' – ' + shift.ends_at.slice(0,5);
        }
      } catch {
        $('nextServiceDate').textContent = 'Horaires indisponibles';
        $('nextServiceTime').textContent = 'Ouvre City Équipe pour les consulter.';
      }
    } catch {
      root.dataset.access = 'locked';
      $('accessMessage').textContent = 'Connexion indisponible. Réessaie.';
      $('staffLink').hidden = true;
      $('accountLink').hidden = true;
      $('accessRetry').hidden = false;
    } finally { checking = false; }
  }
  $('accessRetry').addEventListener('click',check);
  window.addEventListener('pageshow', event=>{if(event.persisted)check();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});
  check();
})();
