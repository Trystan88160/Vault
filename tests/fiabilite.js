/* Test de fiabilité de Vault : synchro, session, hors ligne, mot de passe, suppression.
   Tout se passe contre un faux Supabase, avec de fausses données.
   Lancer : node tests/fiabilite.js   (demande Playwright et Chromium) */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), http = require('http');
const RACINE = path.join(__dirname, '..');
const TYPES = { '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png' };

/* ── Faux Supabase ── */
function nouveauServeur() {
  const s = { comptes: { 'a@x.fr': { id: 'ua', mdp: 'secret1' }, 'b@x.fr': { id: 'ub', mdp: 'secret2' } },
    lignes: {}, historique: [], appels: [], horloge: 0, generation: 1, refreshRefuse: false };
  s.heure = () => new Date(Date.now() - 3600000 + (++s.horloge) * 1000).toISOString().replace('Z', '');   // colonne sans fuseau
  s.jeton = (email, gen = s.generation) => {
    const c = { sub: s.comptes[email].id, email, gen, exp: Math.floor(Date.now() / 1000) + 3600 };
    return 'x.' + Buffer.from(JSON.stringify(c)).toString('base64url') + '.y';
  };
  s.repondre = async route => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    const corps = req.postData() ? JSON.parse(req.postData()) : null;
    const json = (status, body) => route.fulfill({ status, json: body });
    s.appels.push({ m, chemin: u.pathname, u, corps });
    if (u.pathname === '/auth/v1/token') {
      if (u.searchParams.get('grant_type') === 'password') {
        const c = s.comptes[corps.email];
        if (!c || c.mdp !== corps.password) return json(400, { error_description: 'Invalid login credentials' });
        return json(200, { user: { id: c.id, email: corps.email }, access_token: s.jeton(corps.email), refresh_token: 'r:' + corps.email });
      }
      const email = corps.refresh_token.slice(2);
      if (s.refreshRefuse || !s.comptes[email]) return json(400, { error_description: 'Invalid Refresh Token' });
      return json(200, { user: { id: s.comptes[email].id, email }, access_token: s.jeton(email), refresh_token: corps.refresh_token });
    }
    if (u.pathname === '/auth/v1/recover') return json(200, {});
    if (u.pathname === '/auth/v1/logout') return route.fulfill({ status: 204, body: '' });
    let c = null;
    try { c = JSON.parse(Buffer.from((req.headers().authorization || '').split('.')[1], 'base64url')); } catch (e) {}
    if (!c || c.gen !== s.generation || !s.comptes[c.email]) return json(401, { message: 'JWT expired' });
    if (u.pathname === '/auth/v1/user') {
      if (m === 'PUT') s.comptes[c.email].mdp = corps.password;
      return json(200, { id: c.sub, email: c.email });
    }
    if (u.pathname === '/rest/v1/rpc/supprimer_mon_compte') {
      delete s.comptes[c.email]; delete s.lignes[c.sub];
      return route.fulfill({ status: 204, body: '' });
    }
    if (u.pathname === '/rest/v1/suivi_history') {
      if (m === 'GET') {
        const id = u.searchParams.get('id');
        return json(200, id ? s.historique.filter(h => 'eq.' + h.id === id) : []);
      }
      return route.fulfill({ status: 201, body: '' });
    }
    const ligne = s.lignes[c.sub];
    if (m === 'GET') return json(200, ligne ? [ligne] : []);
    if (m === 'POST') {
      if (ligne && !(req.headers().prefer || '').includes('merge-duplicates')) return json(409, { message: 'duplicate key' });
      s.lignes[c.sub] = { data: corps.data, updated_at: s.heure() };
      return json(201, [{ updated_at: s.lignes[c.sub].updated_at }]);
    }
    if (m === 'PATCH') {
      if (!ligne || u.searchParams.get('updated_at') !== 'eq.' + ligne.updated_at) return json(200, []);
      s.lignes[c.sub] = { data: corps.data, updated_at: s.heure() };
      return json(200, [{ updated_at: s.lignes[c.sub].updated_at }]);
    }
    return json(405, {});
  };
  return s;
}

let echecs = 0;
const verifier = (nom, ok, detail = '') => { console.log((ok ? 'OK   ' : 'ÉCHEC') + ' ' + nom + (ok ? '' : ' ' + detail)); if (!ok) echecs++; };
const attendre = ms => new Promise(r => setTimeout(r, ms));

async function appareil(navigateur, serveur, { session = 'a@x.fr', local = null, adresse = 'https://vault.test/index.html' } = {}) {
  const ctx = await navigateur.newContext({ serviceWorkers: 'block' });
  const a = { ctx, horsLigne: false, erreurs: [] };
  await ctx.route('**/*', async route => {
    const u = new URL(route.request().url());
    if (u.hostname === 'vault.test') {
      const f = path.join(RACINE, u.pathname.slice(1) || 'index.html');
      return route.fulfill({ body: fs.readFileSync(f), contentType: TYPES[path.extname(f)] });
    }
    if (u.hostname.endsWith('supabase.co')) return a.horsLigne ? route.abort('internetdisconnected') : serveur.repondre(route);
    return route.fulfill({ body: '', contentType: 'application/javascript' });
  });
  const stockage = { ...(local || {}) };
  if (session) stockage.sb_session = JSON.stringify({ access_token: serveur.jeton(session), refresh_token: 'r:' + session });
  await ctx.addInitScript(st => {
    window.Chart = class { destroy() {} update() {} }; window.Chart.defaults = { font: {}, plugins: {} }; window.Chart.register = () => {};
    if (!sessionStorage.getItem('pret')) { sessionStorage.setItem('pret', '1'); Object.entries(st).forEach(([k, v]) => localStorage.setItem(k, v)); }
  }, stockage);
  a.page = await ctx.newPage();
  a.page.on('pageerror', e => a.erreurs.push(e.message));
  await a.page.goto(adresse);
  await attendre(900);
  return a;
}

const donnees = notes => ({ depenses: notes.map(n => ({ id: n, date: '2026-12-01', categorie: 'MANGER', montant: 10, note: n })),
  revenus: [], budgets: { MANGER: 100, BAR: 50 }, parametres: { onboardingDone: true } });
const notes = serveur => (serveur.lignes.ua?.data.depenses || []).map(d => d.note).sort().join(',');
const ajouter = (a, n) => a.page.evaluate(n => { app.data.depenses.push({ id: n, date: '2026-12-02', categorie: 'MANGER', montant: 5, note: n }); app.save(); }, n);
const retour = a => a.page.evaluate(() => { app._dernierRafraichi = 0; return app._rafraichirDepuisCloud(); });
const locales = a => a.page.evaluate(() => app.data.depenses.map(d => d.note).sort().join(','));

(async () => {
  const navigateur = await chromium.launch();
  const tous = [];
  const ouvrir = async (s, o) => { const a = await appareil(navigateur, s, o); tous.push(a); return a; };

  /* 1. Deux appareils restés ouverts */
  let s = nouveauServeur(); s.lignes.ua = { data: donnees(['ancienne', 'a-supprimer']), updated_at: s.heure() };
  const tel = await ouvrir(s), pc = await ouvrir(s);
  await ajouter(pc, 'pc'); await attendre(400);
  await ajouter(tel, 'tel'); await attendre(600);
  verifier('deux appareils : aucune saisie perdue', notes(s) === 'a-supprimer,ancienne,pc,tel', notes(s));

  await retour(pc);
  verifier('retour sur l\'appli : les nouveautés apparaissent', (await locales(pc)).includes('tel'), await locales(pc));

  await pc.page.evaluate(() => { app.data.depenses = app.data.depenses.filter(d => d.note !== 'a-supprimer'); app.data.budgets.BAR = 70; app.save(); });
  await attendre(400);
  await tel.page.evaluate(() => { app.data.budgets.MANGER = 120; app.save(); });
  await attendre(600);
  verifier('une dépense supprimée ne revient pas', !notes(s).includes('a-supprimer'), notes(s));
  verifier('deux budgets changés sur deux appareils : les deux gardés', s.lignes.ua.data.budgets.BAR === 70 && s.lignes.ua.data.budgets.MANGER === 120, JSON.stringify(s.lignes.ua.data.budgets));

  /* 2. Les deux hors ligne */
  await retour(pc); tel.horsLigne = pc.horsLigne = true;
  await ajouter(tel, 'hl-tel'); await ajouter(pc, 'hl-pc'); await attendre(500);
  tel.horsLigne = pc.horsLigne = false;
  await retour(tel); await retour(pc);
  verifier('saisies hors ligne des deux appareils réunies', notes(s).includes('hl-pc') && notes(s).includes('hl-tel'), notes(s));

  /* 3. Session expirée pendant l'utilisation */
  s.generation++;
  await ajouter(pc, 'apres-1h'); await attendre(800);
  verifier('jeton expiré : renouvelé et saisie envoyée', notes(s).includes('apres-1h'), notes(s));

  s.generation++; s.refreshRefuse = true;
  await ajouter(pc, 'session-morte'); await attendre(800);
  verifier('session refusée : écran de reconnexion', await pc.page.isVisible('#auth-password'));
  s.refreshRefuse = false;
  await pc.page.fill('#auth-email', 'a@x.fr'); await pc.page.fill('#auth-password', 'secret1'); await pc.page.click('#auth-submit');
  await attendre(1800);
  verifier('après reconnexion, la saisie en attente est envoyée', notes(s).includes('session-morte'), notes(s));

  /* 4. Ouverture sans réseau */
  const avion = await ouvrir(s);
  avion.horsLigne = true;
  await avion.page.reload(); await attendre(1200);
  verifier('hors ligne : on reste connecté', !(await avion.page.isVisible('#auth-password')) && await avion.page.evaluate(() => !!localStorage.getItem('sb_session')));
  verifier('hors ligne : les données sont là', (await locales(avion)).includes('ancienne'), await locales(avion));
  await ajouter(avion, 'dans-l-avion'); await attendre(300);
  avion.horsLigne = false; await retour(avion);
  verifier('retour du réseau : la saisie est envoyée', notes(s).includes('dans-l-avion'), notes(s));

  /* 5. Deux comptes sur le même appareil */
  s = nouveauServeur(); s.lignes.ua = { data: donnees(['prive-a']), updated_at: s.heure() };
  const partage = await ouvrir(s);
  partage.horsLigne = true; await ajouter(partage, 'a-en-attente'); await attendre(300); partage.horsLigne = false;
  await partage.page.evaluate(() => localStorage.setItem('sb_session', JSON.stringify({ access_token: 'x.e30.y', refresh_token: 'r:inconnu' })));
  await partage.page.reload(); await attendre(1000);
  await partage.page.fill('#auth-email', 'b@x.fr'); await partage.page.fill('#auth-password', 'secret2'); await partage.page.click('#auth-submit');
  await attendre(1500);
  verifier('le compte B ne voit ni ne reçoit les données de A', !(await locales(partage)).includes('a') && !JSON.stringify(s.lignes.ub || {}).includes('prive-a'), await locales(partage));
  await partage.page.evaluate(() => app.signOut()).catch(() => {}); await attendre(1000);
  await partage.page.fill('#auth-email', 'a@x.fr'); await partage.page.fill('#auth-password', 'secret1'); await partage.page.click('#auth-submit');
  await attendre(1500);
  verifier('A retrouve sa saisie jamais envoyée', notes(s).includes('a-en-attente'), notes(s));

  /* 6. Première ouverture après la mise à jour (ancienne copie locale) */
  s = nouveauServeur(); s.lignes.ua = { data: donnees(['cloud']), updated_at: s.heure() };
  const ancien = await ouvrir(s, { local: { suiviFinancier: JSON.stringify(donnees(['cloud', 'pas-envoyee'])), suiviFinancierDirty: '1', suiviFinancierTime: String(Date.now()) } });
  await attendre(500);
  verifier('mise à jour : la saisie en attente de l\'ancienne version est gardée', notes(s) === 'cloud,pas-envoyee', notes(s));

  /* 7. Restaurer une copie de l'historique remplace bien le cloud */
  s.historique.push({ id: 7, data: donnees(['copie']) });
  await ancien.page.evaluate(() => { app._snapshotDuJour = async () => true; app.showModal = (t, m, ok) => ok(); app.restaurerHistorique(7); });
  await attendre(1800);
  verifier('restauration : la copie remplace les données', notes(s) === 'copie', notes(s));

  /* 8. Mot de passe oublié */
  s = nouveauServeur();
  const oubli = await ouvrir(s, { session: null });
  await oubli.page.click('#auth-forgot a'); await oubli.page.fill('#auth-email', 'a@x.fr'); await oubli.page.click('#auth-submit');
  await attendre(500);
  const recup = s.appels.find(x => x.chemin === '/auth/v1/recover');
  verifier('mot de passe oublié : e-mail demandé avec la bonne adresse de retour', recup?.corps.email === 'a@x.fr' && recup.u.searchParams.get('redirect_to') === 'https://vault.test/index.html');
  const lien = await ouvrir(s, { session: null, adresse: `https://vault.test/index.html#access_token=${s.jeton('a@x.fr')}&refresh_token=r:a@x.fr&type=recovery` });
  verifier('lien reçu : écran « nouveau mot de passe », adresse nettoyée', await lien.page.isVisible('#auth-password2') && !(await lien.page.isVisible('#auth-email')) && !lien.page.url().includes('access_token'));
  await lien.page.fill('#auth-password', 'nouveau123'); await lien.page.fill('#auth-password2', 'nouveau123'); await lien.page.click('#auth-submit');
  await attendre(1500);
  verifier('nouveau mot de passe enregistré et connecté', s.comptes['a@x.fr'].mdp === 'nouveau123' && !(await lien.page.isVisible('#auth-password')));
  const perime = await ouvrir(s, { session: null, adresse: 'https://vault.test/index.html#error=access_denied&error_code=otp_expired' });
  verifier('lien périmé : message clair', (await perime.page.innerText('#auth-error')).includes('expiré'));

  /* 9. Suppression du compte */
  s = nouveauServeur(); s.lignes.ua = { data: donnees(['x']), updated_at: s.heure() };
  const fin = await ouvrir(s);
  await fin.page.evaluate(() => app.ouvrirSuppressionCompte()); await attendre(400);
  await fin.page.fill('#suppr-mdp', 'faux'); await fin.page.click('#suppr-ok'); await attendre(500);
  verifier('suppression : mauvais mot de passe refusé', !!s.comptes['a@x.fr'] && await fin.page.isVisible('#suppr-erreur'));
  await fin.page.fill('#suppr-mdp', 'secret1'); await fin.page.click('#suppr-ok'); await attendre(1500);
  const restes = await fin.page.evaluate(() => Object.keys(localStorage).filter(k => /sb_session|suiviFinancier|vault(EnAttente|SnapDay)/.test(k)));
  verifier('suppression : compte, données et copie locale effacés', !s.comptes['a@x.fr'] && !s.lignes.ua && !restes.length && await fin.page.isVisible('#auth-password'), restes.join());

  /* 10. L'application elle-même s'ouvre sans réseau (service worker) */
  s = nouveauServeur(); s.lignes.ua = { data: donnees(['sw']), updated_at: s.heure() };
  const web = http.createServer((q, r) => {
    const f = path.join(RACINE, new URL(q.url, 'http://x').pathname.slice(1) || 'index.html');
    if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
    r.setHeader('Content-Type', TYPES[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f));
  });
  await new Promise(ok => web.listen(0, ok));
  const ctx = await navigateur.newContext();
  let coupe = false;
  await ctx.route('https://*.supabase.co/**', r => coupe ? r.abort() : s.repondre(r));
  await ctx.addInitScript(j => { window.Chart = class { destroy() {} }; window.Chart.defaults = { font: {}, plugins: {} }; window.Chart.register = () => {};
    localStorage.setItem('sb_session', JSON.stringify({ access_token: j, refresh_token: 'r:a@x.fr' })); }, s.jeton('a@x.fr'));
  const p = await ctx.newPage();
  const url = `http://localhost:${web.address().port}/`;
  await p.goto(url); await p.evaluate(() => navigator.serviceWorker.ready); await attendre(1500);
  coupe = true; web.closeAllConnections(); await new Promise(ok => web.close(ok));
  await p.reload().catch(() => {}); await attendre(2500);
  const ouvert = await p.evaluate(() => typeof app !== 'undefined' && app.data.depenses.some(d => d.note === 'sw')).catch(() => false);
  verifier('serveur injoignable : Vault s\'ouvre quand même avec les données', ouvert);

  const erreurs = [...new Set(tous.flatMap(a => a.erreurs))];
  verifier('aucune erreur JavaScript', !erreurs.length, erreurs.join(' | '));
  await navigateur.close();
  console.log(echecs ? `\n${echecs} échec(s)` : '\nTout est bon');
  process.exit(echecs ? 1 : 0);
})();
