
const app = {
    data: {
        depenses: [],
        revenus: [],
        suiviPEA: [],
        patrimoine: [],
        categoriesEpargne: ['ÉPARGNE'],
        budgets: {
            BAR: 50,
            CIGARETTE: 20,
            VETEMENT: 100,
            LOISIR: 200,
            MANGER: 300,
            CARBU: 150,
            AUTRE: 50,
            'ÉPARGNE': 0
        },
        comptes: ['Livret A', 'Livret Jeune', 'PEA', 'CTO'],
        comptesLiquides: ['Livret A', 'Livret Jeune'],
        comptesPointage: [],
        modeles: [],
        scenarios: [],
        objectifs: [],
        recurrences: [],
        abonnements: [],
        notes: [],
        lignesPEA: [],
        allocationCible: {},
        classif503020: {},
        peaOutils: {},
        repartitionComptes: {},
        catEmojis: {},
        parametres: {
            theme: 'auto',
            lastBackup: null,
            googleSheetsUrl: '',
            salaire: 0
        }
    },
    charts: {},
    confirmCallback: null,
    inputCallback: null,
    showMoreState: {
        depenses: false,
        pea: false,
        patrimoine: false
    },

    async init() {

        /* Retour depuis l'e-mail « mot de passe oublié » (ou lien périmé) */
        const lien = new URLSearchParams(location.hash.slice(1));
        if (lien.has('access_token') || lien.has('error_code')) history.replaceState(null, '', location.pathname + location.search);
        if (lien.get('type') === 'recovery' && lien.get('access_token')) {
            this._recup = { access_token: lien.get('access_token'), refresh_token: lien.get('refresh_token') };
            this._hideLoader();
            this._showAuthScreen();
            this._modeAuth('nouveau');
            return;
        }

        this._showLoader();
        const isAuth = await this._checkAuth();
        this._hideLoader();

        if (!isAuth) {
            this._showAuthScreen();
            if (lien.has('error_code')) this._setAuthError('Ce lien a expiré ou a déjà été utilisé : redemande-en un.');
            return;
        }

        this._updateUserBadge();

        this._showLoader();
        await this.load();
        this._hideLoader();
        this._initApp();
    },

    _showAuthScreen() {
        const s = document.getElementById('auth-screen');
        if (s) s.style.display = 'flex';
    },

    _hideAuthScreen() {
        const s = document.getElementById('auth-screen');
        if (s) s.style.display = 'none';
    },

    showLogin()  { this._modeAuth('login'); },
    showSignup() { this._modeAuth('signup'); },
    showOubli()  { this._modeAuth('oubli'); },

    /* login · signup · oubli (demander le lien) · nouveau (choisir un mot de passe) */
    _modeAuth(mode) {
        this._auth.mode = mode;
        const textes = {
            login:   ['Connectez-vous pour accéder à vos données', 'Se connecter'],
            signup:  ['Créez votre compte gratuitement', "S'inscrire"],
            oubli:   ['Recevez un lien pour choisir un nouveau mot de passe', 'Recevoir le lien'],
            nouveau: ['Choisissez votre nouveau mot de passe', 'Enregistrer']
        };
        const voir = (id, oui) => { document.getElementById(id).style.display = oui ? 'block' : 'none'; };
        document.getElementById('auth-subtitle').textContent = textes[mode][0];
        const btn = document.getElementById('auth-submit');
        btn.textContent = textes[mode][1];
        btn.disabled = false;
        const mdp = document.getElementById('auth-password');
        mdp.placeholder = mode === 'nouveau' ? 'Nouveau mot de passe' : 'Mot de passe';
        mdp.autocomplete = mode === 'login' ? 'current-password' : 'new-password';
        voir('auth-email', mode !== 'nouveau');
        voir('auth-password', mode !== 'oubli');
        voir('auth-password2', mode === 'signup' || mode === 'nouveau');
        voir('auth-forgot', mode === 'login');
        voir('auth-consent', mode === 'signup');
        voir('auth-switch-login', mode === 'login');
        voir('auth-switch-signup', mode === 'signup' || mode === 'oubli');
        voir('auth-error', false);
        voir('auth-success', false);
    },

    _setAuthError(msg) {
        const el = document.getElementById('auth-error');
        el.textContent = msg; el.style.display = 'block';
        document.getElementById('auth-success').style.display = 'none';
    },

    _setAuthSuccess(msg) {
        const el = document.getElementById('auth-success');
        el.textContent = msg; el.style.display = 'block';
        document.getElementById('auth-error').style.display = 'none';
    },

    async _authMotDePasse(email, password, password2) {
        const btn = document.getElementById('auth-submit');
        const oubli = this._auth.mode === 'oubli';
        if (oubli && !email) { this._setAuthError('Saisis ton adresse e-mail.'); return; }
        if (!oubli && password.length < 6) { this._setAuthError('Le mot de passe doit faire au moins 6 caractères.'); return; }
        if (!oubli && password !== password2) { this._setAuthError('Les mots de passe ne correspondent pas.'); return; }
        const texte = btn.textContent;
        btn.disabled = true;
        btn.textContent = '⏳ Chargement…';
        try {
            if (oubli) {
                await this._demanderLien(email);
                this._setAuthSuccess('✅ Si un compte existe avec cette adresse, un e-mail vient de partir. Pense à regarder les indésirables.');
            } else {
                await this._enregistrerNouveauMotDePasse(password);
            }
        } catch(e) {
            this._setAuthError(e.message);
        }
        btn.disabled = false;
        btn.textContent = texte;
    },

    async authSubmit() {
        const btn = document.getElementById('auth-submit');
        const email = document.getElementById('auth-email').value.trim();
        const password = document.getElementById('auth-password').value;
        const password2 = document.getElementById('auth-password2').value;

        if (this._auth.mode === 'oubli' || this._auth.mode === 'nouveau') return this._authMotDePasse(email, password, password2);
        if (!email || !password) { this._setAuthError('Veuillez remplir tous les champs.'); return; }

        btn.disabled = true;
        btn.textContent = '⏳ Chargement…';

        try {
            if (this._auth.mode === 'signup') {
                if (password !== password2) { this._setAuthError('Les mots de passe ne correspondent pas.'); btn.disabled = false; btn.textContent = "S'inscrire"; return; }
                if (password.length < 6) { this._setAuthError('Le mot de passe doit faire au moins 6 caractères.'); btn.disabled = false; btn.textContent = "S'inscrire"; return; }
                await this._signUp(email, password);
            } else {
                await this._signIn(email, password);
                /* Reconnexion après une session expirée : repartir d'une page propre */
                if (this._aRecharger) { location.reload(); return; }
                this._hideAuthScreen();
                this._updateUserBadge();
                this._showLoader();
                await this.load();
                this._hideLoader();
                this._initApp();
            }
        } catch(e) {
            this._setAuthError(e.message);
            btn.disabled = false;
            btn.textContent = this._auth.mode === 'signup' ? "S'inscrire" : 'Se connecter';
        }
    },

    async _signIn(email, password) {
        const { url, key } = this._sb;
        const r = await fetch(`${url}/auth/v1/token?grant_type=password`, {
            method: 'POST',
            headers: { 'apikey': key, 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });
        const data = await r.json();
        if (!r.ok) throw new Error(data.error_description || data.msg || 'Email ou mot de passe incorrect');
        this._auth.user = data.user;
        this._auth.token = data.access_token;
        this._auth.refreshToken = data.refresh_token;
        this._ecrireSession();
    },

    async _signUp(email, password) {
        const { url, key } = this._sb;
        const r = await fetch(`${url}/auth/v1/signup`, {
            method: 'POST',
            headers: { 'apikey': key, 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });
        const data = await r.json();
        if (!r.ok) throw new Error(data.error_description || data.msg || "Inscription échouée");

        if (data.access_token) {
            this._auth.user = data.user;
            this._auth.token = data.access_token;
            this._auth.refreshToken = data.refresh_token;
            this._ecrireSession();
            this._hideAuthScreen();
            this._updateUserBadge();
            this._showLoader();
            await this.load();
            this._hideLoader();
            this._initApp();
        } else {
            this._setAuthSuccess('✅ Compte créé ! Vérifiez votre email pour confirmer votre inscription.');
            document.getElementById('auth-submit').disabled = false;
            document.getElementById('auth-submit').textContent = "S'inscrire";
        }
    },

    async _checkAuth() {
        const session = this._lireSession();
        if (!session) return false;
        this._auth.token = session.access_token;
        this._auth.refreshToken = session.refresh_token;
        try {
            const { url, key } = this._sb;
            const r = await fetch(`${url}/auth/v1/user`, {
                headers: { 'apikey': key, 'Authorization': `Bearer ${session.access_token}` },
                signal: AbortSignal.timeout(8000)
            });
            if (r.ok) {
                this._auth.user = await r.json();
                this._ecrireSession();
                return true;
            }
            if (r.status === 401 || r.status === 403) {
                const etat = await this._renouvelerSession();
                if (etat === 'ok') return true;
                if (etat === 'refusee') { localStorage.removeItem('sb_session'); return false; }
            }
        } catch(e) { console.warn('Auth check failed:', e); }
        /* Pas de réseau (ou Supabase en panne) : on garde la session et on travaille en local */
        this._auth.user = session.user || this._utilisateurDuJeton(session.access_token);
        return !!this._auth.user;
    },

    /* ── Mot de passe oublié ── */
    async _demanderLien(email) {
        const { url, key } = this._sb;
        const retour = location.origin + location.pathname;
        const r = await fetch(`${url}/auth/v1/recover?redirect_to=${encodeURIComponent(retour)}`, {
            method: 'POST',
            headers: { 'apikey': key, 'Content-Type': 'application/json' },
            body: JSON.stringify({ email })
        });
        if (r.status === 429) throw new Error('Trop de demandes : réessaie dans quelques minutes.');
        if (!r.ok) throw new Error("Impossible d'envoyer l'e-mail pour le moment.");
    },

    async _enregistrerNouveauMotDePasse(password) {
        const { url, key } = this._sb;
        const r = await fetch(`${url}/auth/v1/user`, {
            method: 'PUT',
            headers: { 'apikey': key, 'Authorization': `Bearer ${this._recup.access_token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ password })
        });
        const data = await r.json();
        if (!r.ok) throw new Error(r.status === 422
            ? "Choisis un mot de passe différent de l'ancien."
            : 'Ce lien a expiré : redemande-en un.');
        this._auth.user = data;
        this._auth.token = this._recup.access_token;
        this._auth.refreshToken = this._recup.refresh_token;
        this._ecrireSession();
        location.reload();
    },

    /* ── Suppression du compte ── */
    ouvrirSuppressionCompte() {
        if (document.getElementById('settings')?.classList.contains('open')) this.toggleSettings();
        let modal = document.getElementById('suppressionCompteModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'suppressionCompteModal';
            modal.className = 'modal';
            document.body.appendChild(modal);
        }
        modal.innerHTML = `
            <div class="modal-header"><h2 class="modal-title">⚠️ Supprimer mon compte</h2></div>
            <div class="modal-body">
                <p style="font-size:.84rem;line-height:1.6;margin:0 0 .75rem">Ton compte <b>${this._esc(this._auth.user?.email || '')}</b>, toutes tes données et leur historique seront effacés <b>définitivement</b>. Personne ne pourra les récupérer.</p>
                <button type="button" class="bl-link" style="padding:0 0 .75rem" onclick="app.backupData()">⬇ Exporter mes données d'abord (Excel)</button>
                <div class="form-group" style="margin:0"><label class="form-label">Ton mot de passe, pour confirmer</label>
                    <input type="password" class="form-input" id="suppr-mdp" autocomplete="current-password"></div>
                <div id="suppr-erreur" style="display:none;color:var(--danger);font-size:.78rem;margin-top:.5rem"></div>
            </div>
            <div class="modal-footer">
                <button class="vp-btn-cancel" onclick="app._fermerSuppressionCompte()">Annuler</button>
                <button class="vp-btn-save vp-btn-danger" id="suppr-ok" onclick="app.supprimerMonCompte()">Supprimer définitivement</button>
            </div>`;
        modal.classList.add('active');
        document.getElementById('overlay').classList.add('active');
    },

    _fermerSuppressionCompte() {
        document.getElementById('suppressionCompteModal')?.classList.remove('active');
        document.getElementById('overlay')?.classList.remove('active');
    },

    async supprimerMonCompte() {
        const mdp = document.getElementById('suppr-mdp').value;
        const erreur = document.getElementById('suppr-erreur');
        const btn = document.getElementById('suppr-ok');
        const echec = m => { erreur.textContent = m; erreur.style.display = 'block'; btn.disabled = false; };
        erreur.style.display = 'none';
        if (!mdp) return echec('Saisis ton mot de passe.');
        btn.disabled = true;
        const uid = this._auth.user.id;
        try {
            await this._syncPromise;
            try { await this._signIn(this._auth.user.email, mdp); }
            catch(e) { return echec('Mot de passe incorrect.'); }
            const r = await this._fetchConnecte(`${this._sb.url}/rest/v1/rpc/supprimer_mon_compte`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}'
            });
            if (!r.ok) throw new Error('HTTP ' + r.status);
        } catch(e) {
            return echec("La suppression a échoué, rien n'a été effacé (" + e.message + ').');
        }
        this._auth.user = null;          // plus aucun envoi vers le cloud
        this._lastSyncOk = true;
        ['sb_session', 'suiviFinancier', 'suiviFinancierTime', 'suiviFinancierDirty', 'suiviFinancierSync',
         'suiviFinancierBackup', 'vaultEnAttente_' + uid, 'vaultSnapDay_' + uid].forEach(k => localStorage.removeItem(k));
        location.reload();
    },

    _lireSession() {
        try { return JSON.parse(localStorage.getItem('sb_session')); } catch(e) { return null; }
    },

    _ecrireSession() {
        const u = this._auth.user;
        localStorage.setItem('sb_session', JSON.stringify({
            access_token: this._auth.token,
            refresh_token: this._auth.refreshToken,
            user: u ? { id: u.id, email: u.email } : null
        }));
    },

    _contenuJeton(jeton) {
        try { return JSON.parse(atob(jeton.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); } catch(e) { return null; }
    },

    _utilisateurDuJeton(jeton) {
        const c = this._contenuJeton(jeton);
        return c?.sub ? { id: c.sub, email: c.email || '' } : null;
    },

    /* 'ok' : nouveau jeton · 'refusee' : il faut se reconnecter · 'indisponible' : pas de réseau */
    _renouvelerSession() {
        if (this._renouvellement) return this._renouvellement;
        this._renouvellement = (async () => {
            /* Un autre onglet a peut-être déjà renouvelé la session */
            const s = this._lireSession();
            if (s && s.access_token !== this._auth.token && (this._contenuJeton(s.access_token)?.exp || 0) * 1000 > Date.now() + 60000) {
                this._auth.token = s.access_token;
                this._auth.refreshToken = s.refresh_token;
                this._auth.user = this._auth.user || s.user;
                return 'ok';
            }
            const refresh = s?.refresh_token || this._auth.refreshToken;
            if (!refresh) return 'refusee';
            try {
                const { url, key } = this._sb;
                const r = await fetch(`${url}/auth/v1/token?grant_type=refresh_token`, {
                    method: 'POST',
                    headers: { 'apikey': key, 'Content-Type': 'application/json' },
                    body: JSON.stringify({ refresh_token: refresh }),
                    signal: AbortSignal.timeout(8000)
                });
                if (r.status === 400 || r.status === 401 || r.status === 403) return 'refusee';
                if (!r.ok) return 'indisponible';
                const data = await r.json();
                this._auth.user = data.user;
                this._auth.token = data.access_token;
                this._auth.refreshToken = data.refresh_token;
                this._ecrireSession();
                return 'ok';
            } catch(e) { return 'indisponible'; }
        })().finally(() => { this._renouvellement = null; });
        return this._renouvellement;
    },

    /* Appel Supabase au nom de l'utilisateur : renouvelle le jeton s'il a expiré */
    async _fetchConnecte(adresse, options = {}) {
        const envoyer = () => fetch(adresse, {
            ...options,
            headers: { ...options.headers, 'apikey': this._sb.key, 'Authorization': `Bearer ${this._auth.token || this._sb.key}` },
            signal: AbortSignal.timeout(20000)
        });
        const exp = this._contenuJeton(this._auth.token || '')?.exp;
        if (exp && exp * 1000 < Date.now() + 30000) await this._renouvelerSession();
        let r = await envoyer();
        if (r.status === 401) {
            const etat = await this._renouvelerSession();
            if (etat === 'ok') r = await envoyer();
            else if (etat === 'refusee') this._sessionExpiree();
        }
        return r;
    },

    /* Les données restent sur l'appareil : elles seront envoyées après reconnexion */
    _sessionExpiree() {
        localStorage.removeItem('sb_session');
        this._showAuthScreen();
        this.showLogin();
        this._setAuthError('Ta session a expiré : reconnecte-toi. Tes modifications sont gardées sur cet appareil.');
        this._aRecharger = true;
    },

    async signOut() {
        if (localStorage.getItem('suiviFinancierDirty') === '1' && !await this._syncToSupabase()
            && !confirm("Certaines modifications ne sont pas encore enregistrées dans le cloud. Elles seront perdues si tu te déconnectes. Continuer ?")) return;
        try {
            const { url, key } = this._sb;
            await fetch(`${url}/auth/v1/logout`, {
                method: 'POST',
                headers: { 'apikey': key, 'Authorization': `Bearer ${this._auth.token}` }
            });
        } catch(e) {}
        this._auth = { user: null, token: null, refreshToken: null, mode: 'login' };
        localStorage.removeItem('sb_session');
        localStorage.removeItem('suiviFinancier');
        localStorage.removeItem('suiviFinancierTime');
        localStorage.removeItem('suiviFinancierDirty');
        localStorage.removeItem('suiviFinancierBackup');
        localStorage.removeItem('suiviFinancierSync');
        this._lastSyncOk = true;
        location.reload();
    },

    _updateUserBadge() {
        const email = this._auth.user?.email || '';
        const initial = email ? email[0].toUpperCase() : '?';
        const avatarEl = document.getElementById('user-avatar');
        const settingsAvatar = document.getElementById('settings-avatar');
        const settingsEmail = document.getElementById('settings-email');
        if (avatarEl) avatarEl.textContent = initial;
        if (settingsAvatar) settingsAvatar.textContent = initial;
        if (settingsEmail) settingsEmail.textContent = email;
    },

    _initApp() {
        /* Revenir sur Vault (autre appli, autre onglet, réveil du téléphone) : se mettre à jour */
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this._rafraichirDepuisCloud(); });
        window.addEventListener('focus', () => this._rafraichirDepuisCloud());

        const wrapper = document.getElementById('zoom-wrapper');
        if (wrapper) wrapper.style.display = '';
        this.initDates();
        this._initBudgetMonthLabel();
        this.applyTheme();
        if (this.data.parametres.zoom) this.setZoom(this.data.parametres.zoom);
        this.updateBudgetsUI();
        this.updateComptesUI();
        this.updateCategoriesSelects();
        this.checkBackupReminder();
        this.refresh();
        document.getElementById('overlay').onclick = () => {
            if (document.getElementById('settings').classList.contains('open')) {
                this.toggleSettings();
            }
            if (document.getElementById('confirmModal').classList.contains('active')) {
                this.closeModal();
            }
            if (document.getElementById('inputModal').classList.contains('active')) {
                this.closeInputModal();
            }
            if (document.getElementById('budgetsModal').classList.contains('active')) {
                this.closeBudgetsModal();
            }
            if (document.getElementById('comptesModal').classList.contains('active')) {
                this.closeComptesModal();
            }
        };
        document.getElementById('analyse-periode').onchange = () => this.toggleAnalyseFilters();
        this.initEmojiPicker();
        this.refreshObjectifs();
        this.refreshNotes();
        this.refreshRecurrences();
        this.refreshLignesPEA();
        this.refreshHeatmap();
        this.checkResumeHebdo();
        // Onboarding : uniquement pour un compte vraiment nouveau.
        // Le « déjà vu » est aussi stocké dans les données (cloud) pour ne pas
        // réapparaître sur chaque nouvel appareil.
        const obDejaVu = localStorage.getItem('vault_ob_done') || this.data.parametres.onboardingDone;
        const aDesDonnees = (this.data.depenses || []).length || (this.data.revenus || []).length
            || (this.data.comptesPointage || []).length;
        if (!obDejaVu && !aDesDonnees) {
            setTimeout(() => this._startOnboarding(), 900);
        }

        // Système popup unifié
        this._initVaultPopups();
        // Fermeture dropdowns budget au clic extérieur
        document.addEventListener('click', e => {
            const depWrap = document.getElementById('budget-dep-wrap');
            if (depWrap && !depWrap.contains(e.target)) {
                document.getElementById('budget-dep-menu')?.classList.remove('open');
            }
        });
        // Fermeture modales budget avec Échap
        document.addEventListener('keydown', e => {
            if (e.key === 'Escape') {
                ['modal-budget-comp','modal-budget-regle','modal-budget-rec','modal-budget-cashflow','modal-budget-analyse','modal-cat-detail','modal-bilan-annuel','modal-bilan-rapport','modal-pea-outils','modal-outil-projection','modal-outil-investir','modal-outil-perf','modal-analyse','modal-an-comparer','modal-an-tendances','modal-an-cashflow','modal-an-explorer'].forEach(id => {
                    document.getElementById(id)?.classList.remove('open');
                });
                const ov = document.getElementById('budget-modal-overlay');
                if (ov) ov.classList.remove('open');
                document.body.style.overflow = '';
            }
        });
        // Appliquer la mise en page sauvegardée — délai > 150ms pour passer après applyTheme
        setTimeout(() => this.applyAllLayouts(), 200);
    },

    /* ── Onboarding ─────────────────────────────────────── */
    _startOnboarding() {
        // 6 étapes : welcome, compte, revenu, catégories, dépense, done
        const STEPS = [
            {
                key: 'welcome',
                label: 'Bienvenue',
                title: 'Vault, ton espace financier',
                desc: 'Suis tes dépenses, gère ton budget et visualise ton patrimoine. Tout est synchronisé sur le cloud, privé et gratuit.',
                cta: 'Commencer →',
            },
            {
                key: 'account',
                label: 'Étape 1 / 4',
                title: 'Crée ton compte bancaire',
                desc: 'Ajoute ton compte courant avec son solde actuel. Vault calculera tes mouvements à partir de cette date.',
                cta: 'Suivant →',
                actionLabel: '🏦 Ajouter mon compte',
                actionFn: () => this.openAddComptePointage(),
            },
            {
                key: 'income',
                label: 'Étape 2 / 4',
                title: 'Saisis ton revenu mensuel',
                desc: 'Entre ton salaire net. Vault s\'en sert pour calculer ton taux d\'épargne et tes capacités budgétaires.',
                cta: 'Suivant →',
                actionLabel: '💰 Saisir mon revenu',
                actionFn: () => this.openBsRevenus(),
            },
            {
                key: 'categories',
                label: 'Étape 3 / 4',
                title: 'Configure tes catégories',
                desc: 'Adapte tes catégories de dépenses (Alimentation, Transport, Loyer…) et fixe un budget mensuel pour chacune. Tu peux en ajouter autant que tu veux.',
                cta: 'Suivant →',
                actionLabel: '🏷 Gérer les catégories',
                actionFn: () => this.toggleBudgetsPanel(),
            },
            {
                key: 'expense',
                label: 'Étape 4 / 4',
                title: 'Première dépense',
                desc: 'Ajoute ta première dépense. Pour remplir tout ton historique d\'un coup, importe le relevé CSV de ta banque : onglet Budget → ＋ Dépense ▾ → Import CSV bancaire (les doublons sont repérés automatiquement).',
                cta: 'Suivant →',
                actionLabel: '➕ Ajouter une dépense',
                actionFn: () => this.openBsDepenses(),
            },
            {
                key: 'done',
                label: 'Prêt !',
                title: 'Tu es prêt 🎉',
                desc: (window.matchMedia('(max-width:768px)').matches
                        ? 'Le bouton ＋ en bas à droite ajoute une dépense en un geste. Les onglets sont dans la barre du bas. '
                        : 'Pour ajouter une dépense, utilise le bouton « ＋ Dépense » de l\'onglet Budget. ')
                    + 'Le bouton « ? Aide » de chaque onglet explique ce qu\'il contient, et tes données sont sauvegardées chaque jour (⚙ → Historique). Bonne gestion !',
                cta: 'Explorer Vault',
            },
        ];

        const ILLU = {
            welcome:    `<svg viewBox="0 0 108 108" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="54" cy="54" r="48" fill="#ede7f6"/><rect x="24" y="36" width="60" height="44" rx="8" fill="#fff" stroke="#7c4dff" stroke-width="1.5"/><rect x="30" y="46" width="22" height="4" rx="2" fill="#7c4dff" opacity=".6"/><rect x="30" y="54" width="16" height="3" rx="1.5" fill="#c5cae9"/><rect x="30" y="61" width="20" height="3" rx="1.5" fill="#c5cae9"/><circle cx="70" cy="55" r="10" fill="#3f51b5"/><path d="M65 55l3.5 3.5L76 51" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
            account:    `<svg viewBox="0 0 108 108" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="54" cy="54" r="48" fill="#e8eaf6"/><rect x="18" y="40" width="72" height="42" rx="10" fill="#3f51b5"/><rect x="18" y="48" width="72" height="12" fill="#283593" opacity=".5"/><rect x="26" y="66" width="20" height="4" rx="2" fill="#fff" opacity=".5"/><rect x="26" y="74" width="28" height="3" rx="1.5" fill="#fff" opacity=".3"/><circle cx="76" cy="70" r="9" fill="#7c4dff"/><path d="M73 70h6M76 67v6" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>`,
            income:     `<svg viewBox="0 0 108 108" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="54" cy="54" r="48" fill="#e8f5e9"/><path d="M22 78L40 52l14 13 15-24 12 10" stroke="#43a047" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/><circle cx="40" cy="52" r="3.5" fill="#43a047"/><circle cx="54" cy="65" r="3.5" fill="#43a047"/><circle cx="69" cy="41" r="3.5" fill="#43a047"/><circle cx="54" cy="30" r="12" fill="#43a047"/><path d="M54 24v10M50 27h5a2 2 0 010 4h-4a2 2 0 010 4h5" stroke="#fff" stroke-width="1.5" stroke-linecap="round"/></svg>`,
            categories: `<svg viewBox="0 0 108 108" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="54" cy="54" r="48" fill="#fff8e1"/><rect x="20" y="32" width="32" height="20" rx="6" fill="#ffb300" opacity=".8"/><rect x="56" y="32" width="32" height="20" rx="6" fill="#7c4dff" opacity=".8"/><rect x="20" y="58" width="32" height="20" rx="6" fill="#3f51b5" opacity=".7"/><rect x="56" y="58" width="32" height="20" rx="6" fill="#43a047" opacity=".7"/><text x="36" y="46" text-anchor="middle" fill="#fff" font-size="8" font-family="sans-serif">🍔</text><text x="72" y="46" text-anchor="middle" fill="#fff" font-size="8" font-family="sans-serif">🚗</text><text x="36" y="72" text-anchor="middle" fill="#fff" font-size="8" font-family="sans-serif">🏠</text><text x="72" y="72" text-anchor="middle" fill="#fff" font-size="8" font-family="sans-serif">🎮</text></svg>`,
            expense:    `<svg viewBox="0 0 108 108" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="54" cy="54" r="48" fill="#fce4ec"/><rect x="24" y="46" width="60" height="34" rx="8" fill="#fff" stroke="#e53935" stroke-width="1.5"/><path d="M24 58h60" stroke="#e53935" stroke-width="1" opacity=".3"/><rect x="32" y="63" width="12" height="8" rx="3" fill="#e53935" opacity=".7"/><rect x="48" y="63" width="12" height="8" rx="3" fill="#ef9a9a"/><rect x="64" y="63" width="12" height="8" rx="3" fill="#ef9a9a"/><circle cx="54" cy="36" r="12" fill="#e53935"/><path d="M54 31v6M51 34h7" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>`,
            done:       `<svg viewBox="0 0 108 108" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="54" cy="54" r="48" fill="#ede7f6"/><circle cx="54" cy="54" r="26" fill="#7c4dff"/><path d="M42 54l8.5 8.5 16-17" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="54" cy="54" r="33" stroke="#7c4dff" stroke-width="1.5" stroke-dasharray="4 3" opacity=".35"/><circle cx="82" cy="24" r="7" fill="#43a047"/><path d="M79 24l2 2 4-4" stroke="#fff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
        };
        // Stocker pour que _obPause puisse y accéder
        this._obIllu = ILLU;

        // Empty state illustrations (pour usage dans refreshes)
        this._emptyIllus = {
            depenses: `<svg viewBox="0 0 110 110" fill="none"><circle cx="55" cy="55" r="50" fill="#f0f4ff"/><rect x="22" y="38" width="66" height="12" rx="5" fill="#c5cae9"/><rect x="22" y="56" width="66" height="12" rx="5" fill="#dce0f0"/><rect x="22" y="74" width="66" height="12" rx="5" fill="#c5cae9"/><rect x="22" y="38" width="8" height="12" rx="4" fill="#7c4dff" opacity=".7"/><rect x="22" y="74" width="8" height="12" rx="4" fill="#3f51b5" opacity=".5"/></svg>`,
            pea:      `<svg viewBox="0 0 110 110" fill="none"><circle cx="55" cy="55" r="50" fill="#f0f4ff"/><path d="M18 88L36 66l15 12L68 44l16 18" stroke="#c5cae9" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="5 3"/><circle cx="36" cy="66" r="4" fill="#c5cae9"/><circle cx="68" cy="44" r="4" fill="#c5cae9"/><circle cx="55" cy="72" r="16" fill="none" stroke="#7c4dff" stroke-width="1.5" stroke-dasharray="4 3"/><path d="M55 64v8M51 68h8" stroke="#7c4dff" stroke-width="1.5" stroke-linecap="round"/></svg>`,
            patrimoine: `<svg viewBox="0 0 110 110" fill="none"><circle cx="55" cy="55" r="50" fill="#f0f4ff"/><path d="M55 22L96 88H14Z" fill="#e8eaf6" stroke="#c5cae9" stroke-width="1.5"/><path d="M55 22L76 63H34Z" fill="#c5cae9" stroke="#7c4dff" stroke-width="1" opacity=".6"/><circle cx="55" cy="22" r="5" fill="#7c4dff"/></svg>`,
            bilan:    `<svg viewBox="0 0 110 110" fill="none"><circle cx="55" cy="55" r="50" fill="#f0f4ff"/><rect x="20" y="36" width="70" height="52" rx="8" fill="#e8eaf6"/><rect x="28" y="50" width="30" height="4" rx="2" fill="#c5cae9"/><rect x="28" y="60" width="22" height="4" rx="2" fill="#c5cae9"/><rect x="28" y="70" width="26" height="4" rx="2" fill="#c5cae9"/><circle cx="73" cy="60" r="12" fill="#7c4dff" opacity=".15"/><path d="M69 60h8M73 56v8" stroke="#7c4dff" stroke-width="1.5" stroke-linecap="round"/></svg>`,
        };

        let step = 0;
        const overlay = document.createElement('div');
        overlay.className = 'v-ob-overlay';
        overlay.innerHTML = `
          <div class="v-ob-card">
            <button class="v-ob-skip">Passer</button>
            <div class="v-ob-body" id="_ob_body">
              <div class="v-ob-illu" id="_ob_illu"></div>
              <div class="v-ob-label" id="_ob_label"></div>
              <h2 class="v-ob-title" id="_ob_title"></h2>
              <p class="v-ob-desc" id="_ob_desc"></p>
              <div class="v-ob-dots" id="_ob_dots"></div>
              <div id="_ob_action_wrap"></div>
              <div class="v-ob-actions">
                <button class="v-ob-btn-back" id="_ob_back" style="display:none">← Retour</button>
                <button class="v-ob-btn-next" id="_ob_next"></button>
              </div>
            </div>
          </div>`;
        document.body.appendChild(overlay);
        this._obOverlay = overlay;

        const render = (idx, dir = 1) => {
            this._obCurrentStep = idx;
            const body = document.getElementById('_ob_body');
            body.classList.add('exit');
            setTimeout(() => {
                const s = STEPS[idx];
                document.getElementById('_ob_illu').innerHTML = ILLU[s.key] || '';
                document.getElementById('_ob_label').textContent = s.label;
                document.getElementById('_ob_title').textContent = s.title;
                document.getElementById('_ob_desc').textContent = s.desc;
                document.getElementById('_ob_next').textContent = s.cta;
                document.getElementById('_ob_back').style.display = idx > 0 && idx < STEPS.length - 1 ? '' : 'none';
                document.getElementById('_ob_dots').innerHTML = STEPS.map((_,i) =>
                    `<span class="v-ob-dot${i===idx?' active':''}"></span>`).join('');
                // Bouton "Faire maintenant" si l'étape a une action
                const aw = document.getElementById('_ob_action_wrap');
                if (s.actionLabel && s.actionFn) {
                    aw.innerHTML = `<button class="v-ob-btn-action" id="_ob_action">${s.actionLabel}</button>`;
                    document.getElementById('_ob_action').onclick = () => {
                        // Masquer l'overlay sans marquer comme terminé
                        this._obPause();
                        setTimeout(() => { try { s.actionFn(); } catch(e){} }, 150);
                    };
                } else {
                    aw.innerHTML = '';
                }
                body.classList.remove('exit');
                body.classList.add('enter');
                requestAnimationFrame(() => body.classList.remove('enter'));
            }, 180);
        };

        document.getElementById('_ob_next').onclick = () => {
            if (step < STEPS.length - 1) { step++; render(step, 1); }
            else this._closeOnboarding();
        };
        document.getElementById('_ob_back').onclick = () => {
            if (step > 0) { step--; render(step, -1); }
        };
        overlay.querySelector('.v-ob-skip').onclick = () => this._closeOnboarding();

        this._obCurrentStep = 0;
        this._obSteps = STEPS;
        this._obRender = render;
        render(0);
    },

    // Pause : masque l'overlay, affiche le pill "reprendre"
    _obPause() {
        const o = this._obOverlay;
        if (!o) return;
        o.style.display = 'none';
        document.getElementById('_ob_resume_pill')?.remove();
        const pill = document.createElement('button');
        pill.id = '_ob_resume_pill';
        pill.className = 'v-ob-resume-pill';
        pill.innerHTML = '<span class="v-ob-pill-dot"></span> Reprendre le guide';
        pill.onclick = () => this._obAutoResume(false);
        document.body.appendChild(pill);
    },

    // Reprise auto (après save) ou manuelle (pill)
    // advance=true → passe à l'étape suivante ; false → reste sur l'étape courante
    _obAutoResume(advance = true) {
        document.getElementById('_ob_resume_pill')?.remove();
        const o = this._obOverlay;
        if (!o || !this._obRender || !this._obSteps) return;
        const steps = this._obSteps;
        const nextStep = advance
            ? Math.min(this._obCurrentStep + 1, steps.length - 1)
            : this._obCurrentStep;
        o.style.display = '';
        this._obRender(nextStep);
    },

    _closeOnboarding() {
        localStorage.setItem('vault_ob_done', '1');
        if (!this.data.parametres.onboardingDone) {
            this.data.parametres.onboardingDone = true;
            this.save();
        }
        document.getElementById('_ob_resume_pill')?.remove();
        const o = this._obOverlay;
        if (!o) return;
        o.classList.add('closing');
        setTimeout(() => o.remove(), 260);
        this._obOverlay = null;
    },

    /* ── Système popup unifié — retire les styles inline ─── */
    _initVaultPopups() {

        // 1. Créer l'overlay global unique pour les .modal
        const globalOverlay = document.createElement('div');
        globalOverlay.id = 'vp-global-overlay';
        globalOverlay.className = 'vp-overlay-bg';
        document.body.appendChild(globalOverlay);
        // Clic sur l'overlay ferme le modal actif
        // Fix : on ignore le click si le mousedown a commencé à l'intérieur du modal
        let _vpMouseDownInsideModal = false;
        document.addEventListener('mousedown', e => {
            const active = document.querySelector('.modal.active');
            _vpMouseDownInsideModal = !!(active && active.contains(e.target));
            this._vpMouseDownInside = _vpMouseDownInsideModal;   // lisible depuis les autres fonctions
        });
        globalOverlay.addEventListener('click', () => {
            if (_vpMouseDownInsideModal) return; // drag depuis l'intérieur → on ignore
            const active = document.querySelector('.modal.active');
            if (active) {
                const closeBtn = active.querySelector('[onclick*="close"], [onclick*="Close"], [onclick*="Modal"]');
                if (closeBtn) {
                    this._vpCloseModal(active);
                    setTimeout(() => closeBtn.click(), 200);
                } else {
                    this._vpCloseModal(active);
                }
            }
        });

        // ── Fix drag-out global : tous les .bs-overlay et budget-modal-overlay ──
        // Principe : on enregistre si le mousedown a commencé DANS le contenu du sheet.
        // Si oui, on bloque la fermeture même si le pointeur finit sur l'overlay.
        let _bsMouseDownInside = false;

        document.addEventListener('mousedown', e => {
            // .bs-overlay : le contenu est le premier enfant direct (le sheet)
            const bsOverlay = e.target.closest('.bs-overlay');
            if (bsOverlay) {
                const sheet = bsOverlay.querySelector(':scope > *:not([data-bs-close])') || bsOverlay.firstElementChild;
                _bsMouseDownInside = !!(sheet && sheet.contains(e.target));
            } else {
                _bsMouseDownInside = false;
            }

            // budget-modal-overlay : contenu = les .budget-modal-box.open
            const openBudgetModal = ['modal-budget-comp','modal-budget-regle','modal-budget-rec',
                'modal-budget-cashflow','modal-budget-analyse','budget-hist-complet-wrap',
                'modal-all-cats','modal-emoji-cat','modal-cat-detail','modal-bilan-annuel','modal-bilan-rapport','modal-pea-outils','modal-outil-projection','modal-outil-investir','modal-outil-perf','modal-analyse','modal-an-comparer','modal-an-tendances','modal-an-cashflow','modal-an-explorer']
                .map(id => document.getElementById(id))
                .find(el => el?.classList.contains('open'));
            this._budgetMouseDownInside = !!(openBudgetModal && openBudgetModal.contains(e.target));
        });

        // Attacher les handlers mouseup sur tous les .bs-overlay (remplace les onclick inline)
        document.querySelectorAll('.bs-overlay[data-bs-close]').forEach(overlay => {
            overlay.addEventListener('mouseup', e => {
                // Ferme seulement si : clic directement sur l'overlay ET pas de drag depuis l'intérieur
                if (e.target === overlay && !_bsMouseDownInside) {
                    // Format attendu : "app.nomMethode()" — appel direct, sans eval
                    const m = /^app\.(\w+)\(\)$/.exec(overlay.dataset.bsClose || '');
                    if (m && typeof app[m[1]] === 'function') {
                        try { app[m[1]](); } catch(err) { console.warn('bs-close error', err); }
                    }
                }
            });
        });

        // 2. Intercepter l'ouverture/fermeture des .modal via MutationObserver
        const obs = new MutationObserver(muts => {
            for (const m of muts) {
                if (m.type !== 'attributes' || m.attributeName !== 'class') continue;
                const el = m.target;
                if (!el.classList.contains('modal')) continue;
                if (el.classList.contains('active')) {
                    this._vpShowOverlay();
                    // Supprimer vpDone pour re-patcher si le innerHTML a changé
                    delete el.dataset.vpDone;
                    this._vpPatchModal(el);
                } else {
                    if (!document.querySelector('.modal.active')) this._vpHideOverlay();
                }
            }
            // Modals créés dynamiquement (objectif, récurrence, etc.)
            for (const m of muts) {
                for (const node of (m.addedNodes || [])) {
                    if (node.nodeType !== 1) continue;
                    if (node.classList?.contains('modal')) this._vpPatchModal(node);
                    node.querySelectorAll?.('.modal').forEach(n => this._vpPatchModal(n));
                }
            }
        });
        obs.observe(document.body, {
            childList: true, subtree: true,
            attributes: true, attributeFilter: ['class']
        });

        // 3. Patcher les .bs-sheet (bottom sheets) dès le départ
        document.querySelectorAll('.bs-sheet').forEach(sheet => this._vpPatchSheet(sheet));

        // 4. Patcher les .modal déjà dans le DOM
        document.querySelectorAll('.modal').forEach(m => this._vpPatchModal(m));
    },

    _vpShowOverlay() {
        const o = document.getElementById('vp-global-overlay');
        if (!o) return;
        o.classList.add('vp-active');
        requestAnimationFrame(() => o.classList.add('vp-visible'));
    },

    _vpHideOverlay() {
        const o = document.getElementById('vp-global-overlay');
        if (!o) return;
        o.classList.remove('vp-visible');
        setTimeout(() => o.classList.remove('vp-active'), 260);
    },

    // Ferme un bs-overlay avec animation de sortie propre
    _vpBsClose(overlayOrId) {
        const el = typeof overlayOrId === 'string'
            ? document.getElementById(overlayOrId)
            : overlayOrId;
        if (!el) return;
        el.classList.add('vp-bs-closing');
        el.classList.remove('open');
        setTimeout(() => el.classList.remove('vp-bs-closing'), 220);
    },

    _vpCloseModal(modal) {
        if (!modal) return;
        const isMobile = window.innerWidth <= 600;
        if (!isMobile) {
            modal.classList.add('closing');
            setTimeout(() => modal.classList.remove('active', 'closing'), 210);
        } else {
            modal.classList.add('closing');
            setTimeout(() => modal.classList.remove('active', 'closing'), 230);
        }
        setTimeout(() => {
            if (!document.querySelector('.modal.active')) this._vpHideOverlay();
        }, 50);
    },

    // Patch un .modal : retire styles inline, ajoute classes VP
    _vpPatchModal(modal) {
        if (modal.dataset.vpDone) return;
        modal.dataset.vpDone = '1';

        // Boutons ✕ : retirer tous les styles inline et ajouter .vp-close
        modal.querySelectorAll('button').forEach(btn => {
            const txt = btn.textContent.trim();
            const onclick = btn.getAttribute('onclick') || '';
            if (txt === '✕' || txt === '×' || onclick.includes('close') || onclick.includes('Close')) {
                btn.removeAttribute('style');
                btn.classList.add('vp-close');
            }
        });

        // Boutons footer
        this._vpPatchButtons(modal);

        // Pré-titre dans le header
        this._vpInjectPretitle(modal);
    },

    // Patch un .bs-sheet : retire styles inline, ajoute classes VP
    _vpPatchSheet(sheet) {
        if (sheet.dataset.vpDone) return;
        sheet.dataset.vpDone = '1';

        // Boutons ✕
        sheet.querySelectorAll('button').forEach(btn => {
            const txt = btn.textContent.trim();
            const onclick = btn.getAttribute('onclick') || '';
            if (txt === '✕' || txt === '×' || onclick.includes('close') || onclick.includes('Close')) {
                btn.removeAttribute('style');
                btn.classList.add('vp-close');
            }
        });

        // Boutons footer
        this._vpPatchButtons(sheet);
    },

    _vpPatchButtons(container) {
        // bs-btn-save / bs-btn-cancel → classes VP
        container.querySelectorAll('.bs-btn-save').forEach(b => {
            b.classList.add('vp-btn-save');
        });
        container.querySelectorAll('.bs-btn-cancel').forEach(b => {
            b.classList.add('vp-btn-cancel');
        });

        // Boutons modal-footer
        container.querySelectorAll('.modal-footer button, .modal-footer .btn').forEach(btn => {
            const onclick = btn.getAttribute('onclick') || '';
            const cls = btn.className || '';
            const txt = btn.textContent.trim().toLowerCase();
            if (
                cls.includes('btn-secondary') ||
                onclick.includes('close') || onclick.includes('Close') ||
                onclick.includes('annuler') || onclick.includes('cancel') ||
                txt === 'annuler' || txt === 'fermer'
            ) {
                btn.classList.add('vp-btn-cancel');
            } else if (btn.id === 'confirmBtn' || onclick.includes('supprimer') || txt.includes('supprimer') || txt.includes('réinit')) {
                btn.classList.add('vp-btn-save', 'vp-btn-danger');
            } else {
                btn.classList.add('vp-btn-save');
            }
        });
    },

    _vpInjectPretitle(modal) {
        const header = modal.querySelector('.modal-header');
        if (!header || header.querySelector('.vp-pretitle')) return;
        const titleEl = header.querySelector('.modal-title, h2');
        if (!titleEl) return;

        const PRE = [
            [/(objectif|répartir)/i,    'Bilan · Objectifs'],
            [/(récurrence|recurrence)/i, 'Budget · Récurrences'],
            [/(ligne.*pea|pea.*ligne|nouveau.*pea)/i, 'PEA · Portefeuille'],
            [/(retraite)/i,             'Projection · Retraite'],
            [/(simulat|scénario)/i,     'Simulateur PEA'],
            [/(confirm|supprimer)/i,    'Confirmation'],
            [/(personnalis|couleur)/i,  'Paramètres'],
            [/(calculat)/i,             'Outils PEA'],
            [/(catégorie|categorie)/i,  'Budget · Catégories'],
        ];

        const text = titleEl.textContent || '';
        let label = '';
        for (const [re, l] of PRE) { if (re.test(text)) { label = l; break; } }
        if (!label) return;

        const pre = document.createElement('div');
        pre.className = 'vp-pretitle';
        pre.textContent = label;
        pre.style.cssText = 'font-size:.62rem;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--accent-gradient-end);margin-bottom:.2rem;font-family:"DM Mono",monospace;display:block';

        const wrap = document.createElement('div');
        wrap.style.cssText = 'display:flex;flex-direction:column;flex:1;min-width:0';
        titleEl.parentNode.insertBefore(wrap, titleEl);
        wrap.appendChild(pre);
        wrap.appendChild(titleEl);
    },

    _showLoader() {
        const loader = document.createElement('div');
        loader.id = 'app-loader';
        loader.style.cssText = 'position:fixed;inset:0;background:var(--bg-primary);display:flex;flex-direction:column;align-items:center;justify-content:center;z-index:9999;gap:1rem;font-family:Outfit,sans-serif';
        loader.innerHTML = `
            <div style="width:48px;height:48px;border:4px solid var(--border-color);border-top-color:var(--accent-primary);border-radius:50%;animation:spin .8s linear infinite"></div>
            <div style="font-size:1.1rem;font-weight:600;color:var(--text-primary)">Chargement…</div>
            <div style="font-size:0.75rem;color:var(--text-tertiary)">Synchronisation avec le cloud</div>
            <style>@keyframes spin{to{transform:rotate(360deg)}}</style>
        `;
        document.body.appendChild(loader);
    },

    _hideLoader() {
        document.getElementById('app-loader')?.remove();
    },

    /* ── Fermeture modale avec animation ── */
    _closeModal(modalId, overlayId = 'overlay') {
        const modal = document.getElementById(modalId);
        if (!modal) return;
        modal.classList.remove('active');
        modal.classList.add('closing');
        modal.addEventListener('animationend', () => {
            modal.classList.remove('closing');
            const overlay = document.getElementById(overlayId);
            if (overlay) overlay.classList.remove('active');
        }, { once: true });
        // Fallback si animationend ne se déclenche pas
        setTimeout(() => {
            modal.classList.remove('closing');
            const overlay = document.getElementById(overlayId);
            if (overlay) overlay.classList.remove('active');
        }, 300);
    },

    // Échappe tous les caractères HTML dangereux — à utiliser sur toute
    // donnée externe (libellés bancaires, notes, catégories) avant injection dans innerHTML
    _esc(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    },

    formatCurrency(amount) {
        return amount.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' €';
    },

    _sb: {
        url: 'https://qtjpckemaqxhiavmzmfj.supabase.co',
        key: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InF0anBja2VtYXF4aGlhdm16bWZqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzIxMDQyNDQsImV4cCI6MjA4NzY4MDI0NH0.LfG_FEuQ2n05WzA_qPjI1_IKBEiY6USzkuo-7HK2D9U',
        table: 'suivi_data',
    },

    _auth: { user: null, token: null, refreshToken: null, mode: 'login' },

    async _sbFetch(method, { query = '', body, prefer } = {}) {
        const { url, table } = this._sb;
        return this._fetchConnecte(`${url}/rest/v1/${table}?${query}`, {
            method,
            headers: { 'Content-Type': 'application/json', ...(prefer ? { 'Prefer': prefer } : {}) },
            body: body ? JSON.stringify(body) : undefined
        });
    },

    async _ligneCloud(champs = 'data,updated_at') {
        const r = await this._sbFetch('GET', { query: `user_id=eq.${this._auth.user.id}&select=${champs}` });
        if (!r.ok) throw new Error(`Supabase ${r.status}: ${await r.text()}`);
        return (await r.json())?.[0] || null;
    },

    /* ── Fusion à trois : dernière version commune (base), cet appareil, cloud ──
       Ce qu'un seul côté a changé est gardé, une suppression reste une suppression,
       et si les deux ont modifié le même élément, cet appareil l'emporte. */
    _canon(v) {
        if (Array.isArray(v)) return '[' + v.map(x => this._canon(x)).join(',') + ']';
        if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + this._canon(v[k])).join(',') + '}';
        return JSON.stringify(v) ?? 'null';
    },

    _fusionner(base, local, distant) {
        const egal = (a, b) => this._canon(a) === this._canon(b);
        if (egal(local, distant) || egal(distant, base)) return local;
        if (egal(local, base)) return distant;
        if (Array.isArray(local) && Array.isArray(distant))
            return this._fusionnerListes(Array.isArray(base) ? base : [], local, distant);
        const objet = v => !!v && typeof v === 'object' && !Array.isArray(v);
        if (!objet(local) || !objet(distant)) return local;
        const b = objet(base) ? base : {};
        const out = {};
        new Set([...Object.keys(distant), ...Object.keys(local)]).forEach(k => {
            if (k in local && k in distant) { out[k] = this._fusionner(b[k], local[k], distant[k]); return; }
            const v = k in local ? local[k] : distant[k];
            // Absent d'un côté : supprimé là-bas, sauf si l'autre côté l'a ajouté ou modifié entre-temps
            if (!(k in b) || !egal(v, b[k])) out[k] = v;
        });
        return out;
    },

    _fusionnerListes(base, local, distant) {
        const indexer = liste => {
            const m = new Map(), vus = {};
            liste.forEach(x => {
                const k = x && typeof x === 'object' && x.id != null ? 'id:' + x.id : 'v:' + this._canon(x);
                vus[k] = (vus[k] || 0) + 1;
                m.set(k + '#' + vus[k], x);
            });
            return m;
        };
        const b = indexer(base), l = indexer(local), d = indexer(distant);
        const out = [];
        new Set([...d.keys(), ...l.keys()]).forEach(k => {
            if (l.has(k) && d.has(k)) { out.push(this._fusionner(b.get(k), l.get(k), d.get(k))); return; }
            const v = l.has(k) ? l.get(k) : d.get(k);
            if (!b.has(k) || this._canon(v) !== this._canon(b.get(k))) out.push(v);
        });
        return out;
    },

    /* ── Copie locale : données + dernière version commune avec le cloud ── */
    _ecrireLocal(dirty) {
        try {
            localStorage.setItem('suiviFinancier', JSON.stringify(this.data));
            localStorage.setItem('suiviFinancierDirty', dirty ? '1' : '0');
            localStorage.setItem('suiviFinancierSync', JSON.stringify({ owner: this._auth.user?.id, stamp: this._stamp, base: this._base }));
        } catch(e) { console.error('localStorage save error:', e); }
    },

    _lireLocal() {
        const uid = this._auth.user?.id;
        const lire = k => { try { return JSON.parse(localStorage.getItem(k)); } catch(e) { return null; } };
        let data = lire('suiviFinancier');
        let sync = lire('suiviFinancierSync') || {};
        let dirty = localStorage.getItem('suiviFinancierDirty');
        let time = parseInt(localStorage.getItem('suiviFinancierTime') || '0');
        /* Données d'un autre compte sur cet appareil : on ne les mélange jamais.
           Ses modifications jamais envoyées sont mises de côté pour lui. */
        if (sync.owner && uid && sync.owner !== uid) {
            if (data && dirty === '1') {
                try { localStorage.setItem('vaultEnAttente_' + sync.owner, JSON.stringify({ data, sync, time })); } catch(e) {}
            }
            ['suiviFinancier', 'suiviFinancierTime', 'suiviFinancierDirty', 'suiviFinancierSync', 'suiviFinancierBackup']
                .forEach(k => localStorage.removeItem(k));
            data = null; sync = {}; dirty = null; time = 0;
        }
        const attente = uid && lire('vaultEnAttente_' + uid);
        if (attente) {
            ({ data, sync, time } = attente);
            dirty = '1';
            localStorage.removeItem('vaultEnAttente_' + uid);
        }
        return { data, sync, dirty, time };
    },

    async load() {
        let ligne = null;
        let cloudOk = false;
        try {
            ligne = await this._ligneCloud();
            cloudOk = true;
        } catch(e) {
            console.warn('Supabase indisponible, fallback localStorage:', e.message);
        }

        const local = this._lireLocal();
        this._base = local.sync.base || null;
        this._stamp = local.sync.stamp || null;

        if (!cloudOk) {                                   // hors ligne : on travaille en local
            if (local.data) { this._applyLoaded(local.data); this._ecrireLocal(local.dirty === '1'); }
            return;
        }

        const cloud = ligne?.data || null;
        /* La colonne n'a pas de fuseau : l'heure enregistrée est en UTC */
        const heure = ligne?.updated_at || '';
        const cloudTime = heure ? Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(heure) ? heure : heure + 'Z') : 0;
        const dirty = local.dirty === null ? local.time > cloudTime : local.dirty === '1';
        const base = this._base ? JSON.parse(this._base) : null;
        this._stamp = ligne?.updated_at || null;
        this._base = cloud ? JSON.stringify(cloud) : null;

        let aEnvoyer = false;
        if (!cloud) {                                     // rien dans le cloud : on remonte le local
            if (local.data) { this._applyLoaded(local.data); aEnvoyer = true; }
        } else if (local.data && dirty && base) {         // modifs en attente : on les fusionne
            this._applyLoaded(this._fusionner(base, local.data, cloud));
            aEnvoyer = true;
        } else if (local.data && dirty && local.time > cloudTime) {
            this._applyLoaded(local.data);                // ancienne version de Vault, sans base
            aEnvoyer = true;
        } else {
            if (local.data && dirty) {
                try { localStorage.setItem('suiviFinancierBackup', JSON.stringify({ time: local.time, data: local.data })); } catch(e) {}
            }
            this._applyLoaded(cloud);
        }

        if (cloud || local.data) this._ecrireLocal(aEnvoyer);
        if (aEnvoyer) await this._syncToSupabase();
        /* Copie du jour (état à l'ouverture, avant toute modif) */
        if (cloud || local.data) this._snapshotDuJour();
    },

    /* ── Historique : une copie complète par jour, 30 jours glissants ── */
    _historyTable: 'suivi_history',
    _historyJours: 30,

    _jourLocal(d = new Date()) {
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    },

    async _historyFetch(method, query, body, prefer) {
        return this._fetchConnecte(`${this._sb.url}/rest/v1/${this._historyTable}?${query}`, {
            method,
            headers: { 'Content-Type': 'application/json', ...(prefer ? { 'Prefer': prefer } : {}) },
            body: body ? JSON.stringify(body) : undefined
        });
    },

    async _snapshotDuJour(kind = 'auto') {
        const userId = this._auth.user?.id;
        if (!userId) return;
        const jour = this._jourLocal();
        const flagKey = 'vaultSnapDay_' + userId;
        if (kind === 'auto') {
            try { if (localStorage.getItem(flagKey) === jour) return; } catch(e) {}
        }
        try {
            const r = await this._historyFetch('POST', 'select=id', {
                user_id: userId,
                jour,
                kind,
                nb_depenses: (this.data.depenses || []).length,
                data: this.data
            }, 'return=minimal');
            /* 409 = copie automatique du jour déjà faite (autre appareil) → OK */
            if (r.ok || r.status === 409) {
                if (kind === 'auto') try { localStorage.setItem(flagKey, jour); } catch(e) {}
                /* Nettoyage des copies de plus de 30 jours */
                const limite = new Date(); limite.setDate(limite.getDate() - this._historyJours);
                this._historyFetch('DELETE', `user_id=eq.${userId}&jour=lt.${this._jourLocal(limite)}`).catch(() => {});
                return true;
            }
            console.warn('Historique : copie impossible', r.status, await r.text());
        } catch(e) {
            console.warn('Historique : copie impossible', e.message);
        }
        return false;
    },

    async refreshHistorique() {
        const box = document.getElementById('history-list');
        if (!box || !this._auth.user?.id) return;
        box.innerHTML = '<div class="sp-mini-label">Chargement…</div>';
        try {
            const r = await this._historyFetch('GET',
                `user_id=eq.${this._auth.user.id}&select=id,jour,kind,nb_depenses,created_at&order=created_at.desc`);
            if (!r.ok) throw new Error(r.status === 404 ? 'table suivi_history absente dans Supabase' : 'HTTP ' + r.status);
            const rows = await r.json();
            if (!rows.length) {
                box.innerHTML = '<div class="sp-mini-label">Aucune copie pour l\'instant — la première est faite à la prochaine ouverture de Vault.</div>';
                return;
            }
            box.innerHTML = rows.map(h => {
                const d = new Date(h.created_at);
                const quand = d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })
                    + ' · ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
                const tag = h.kind === 'avant-restauration' ? ' <span style="color:var(--warning)">(avant restauration)</span>' : '';
                return `<div style="display:flex;align-items:center;gap:.5rem;padding:.45rem 0;border-bottom:1px solid var(--border-color);font-size:.78rem">
                    <div style="flex:1">${app._esc(quand)}${tag}<div style="font-size:.68rem;color:var(--text-tertiary)">${Number(h.nb_depenses) || 0} dépenses</div></div>
                    <button class="btn btn-secondary btn-small" onclick="app.restaurerHistorique(${Number(h.id)})">Restaurer</button>
                </div>`;
            }).join('');
        } catch(e) {
            box.innerHTML = `<div class="sp-mini-label" style="color:var(--danger)">Historique indisponible : ${app._esc(e.message)}</div>`;
        }
    },

    restaurerHistorique(id) {
        this.showModal(
            'Restaurer cette copie ?',
            'Tes données actuelles seront remplacées par cette copie. Une copie de l\'état actuel est gardée dans l\'historique : tu pourras revenir en arrière.',
            async () => {
                try {
                    const r = await this._historyFetch('GET', `id=eq.${Number(id)}&select=data`);
                    if (!r.ok) throw new Error('HTTP ' + r.status);
                    const snap = (await r.json())?.[0]?.data;
                    if (!snap) throw new Error('copie introuvable');
                    const ok = await this._snapshotDuJour('avant-restauration');
                    if (!ok) throw new Error('impossible de sauvegarder l\'état actuel, restauration annulée');
                    /* Repartir de la version actuelle du cloud : la copie la remplace entièrement */
                    await this._syncPromise;
                    const ligne = await this._ligneCloud();
                    this._base = ligne ? JSON.stringify(ligne.data) : null;
                    this._stamp = ligne?.updated_at || null;
                    this._applyLoaded(snap);
                    localStorage.setItem('suiviFinancierTime', Date.now().toString());
                    this._ecrireLocal(true);
                    if (!await this._syncToSupabase()) throw new Error('envoi impossible');
                    this.notify('✅ Copie restaurée', 'success');
                    setTimeout(() => location.reload(), 600);
                } catch(e) {
                    this.notify('Restauration échouée : ' + e.message, 'error');
                }
            }
        );
    },

    _applyLoaded(loaded) {
        this.data = {
            depenses:           loaded.depenses          || [],
            revenus:            loaded.revenus            || [],
            suiviPEA:           loaded.suiviPEA           || [],
            patrimoine:         loaded.patrimoine          || [],
            budgets:            loaded.budgets             || this.data.budgets,
            categoriesEpargne:  loaded.categoriesEpargne  || ['ÉPARGNE'],
            comptes:            loaded.comptes             || this.data.comptes,
            comptesLiquides:    loaded.comptesLiquides     || [],
            comptesPointage:    loaded.comptesPointage     || [],
            modeles:            loaded.modeles             || [],
            scenarios:          loaded.scenarios           || [],
            objectifs:          loaded.objectifs           || [],
            recurrences:        loaded.recurrences         || [],
            notes:              loaded.notes               || [],
            abonnements:        loaded.abonnements         || [],
            lignesPEA:          loaded.lignesPEA           || [],
            allocationCible:    loaded.allocationCible     || {},
            classif503020:      loaded.classif503020       || {},
            peaOutils:          loaded.peaOutils           || {},
            repartitionComptes: loaded.repartitionComptes  || {},
            chartColors:        loaded.chartColors          || {},
            hiddenCards:        loaded.hiddenCards          || {},
            cardOrder:          loaded.cardOrder            || {},
            cardLayout:         loaded.cardLayout           || {},
            categorieColors:    loaded.categorieColors      || {},
            catEmojis:          loaded.catEmojis             || {},
            parametres:         loaded.parametres          || this.data.parametres
        };
        if (!this.data.parametres.theme)  this.data.parametres.theme  = 'auto';
        if (!this.data.parametres.salaire) this.data.parametres.salaire = 0;
        const elSalaire = document.getElementById('set-salaire');
        if (elSalaire) {
            elSalaire.value = this.data.parametres.salaire || '';
            this._updateSalaireDisplay(this.data.parametres.salaire || 0);
        }
    },

    save() {
        const now = Date.now();
        try { localStorage.setItem('suiviFinancierTime', now.toString()); } catch(e) {}
        this._lastChange = now;
        this._lastSyncOk = false;
        this._ecrireLocal(true);
        this._syncToSupabase();
    },

    /* Un seul envoi à la fois ; les demandes arrivées entre-temps sont rejouées ensuite */
    _syncToSupabase() {
        if (!this._auth.user?.id) return Promise.resolve(false);
        if (this._syncPromise) { this._syncPending = true; return this._syncPromise; }
        this._syncPromise = (async () => {
            let ok = false;
            do {
                this._syncPending = false;
                ok = await this._envoyer();
            } while (ok && this._syncPending);
            return ok;
        })().finally(() => { this._syncPromise = null; });
        return this._syncPromise;
    },

    /* N'écrit que si le cloud n'a pas bougé depuis notre dernière version ;
       sinon fusionne avec ce qu'un autre appareil a envoyé, puis réessaie. */
    async _envoyer() {
        const dot   = document.getElementById('sync-dot');
        const label = document.getElementById('sync-label');
        if (dot)   dot.style.background = 'var(--warning)';
        if (label) label.textContent    = 'sync…';
        const uid = this._auth.user.id;
        let fusion = false;
        try {
            for (let essai = 0; essai < 5; essai++) {
                const envoi = JSON.stringify(this.data);
                const body = { user_id: uid, data: JSON.parse(envoi), updated_at: new Date().toISOString() };
                const r = await this._sbFetch(this._stamp ? 'PATCH' : 'POST', {
                    query: (this._stamp ? `user_id=eq.${uid}&updated_at=eq.${encodeURIComponent(this._stamp)}&` : '') + 'select=updated_at',
                    body,
                    prefer: 'return=representation'
                });
                if (!r.ok && r.status !== 409) throw new Error(`Supabase ${r.status}: ${await r.text()}`);
                const lignes = r.ok ? await r.json() : [];
                if (lignes.length) {
                    this._base = envoi;
                    this._stamp = lignes[0].updated_at;
                    const propre = JSON.stringify(this.data) === envoi;
                    this._ecrireLocal(!propre);
                    this._lastSyncOk = propre;
                    if (dot)   dot.style.background = 'var(--success)';
                    if (label) label.textContent    = 'sauvé ✓';
                    setTimeout(() => {
                        if (dot)   dot.style.background = 'var(--text-tertiary)';
                        if (label) label.textContent    = 'cloud';
                    }, 2500);
                    if (fusion) this._rafraichirInterface();
                    return true;
                }
                /* Un autre appareil a écrit entre-temps */
                const ligne = await this._ligneCloud();
                if (!ligne) { this._stamp = null; continue; }
                const base = this._base ? JSON.parse(this._base) : null;
                this._applyLoaded(this._fusionner(base, JSON.parse(JSON.stringify(this.data)), ligne.data || {}));
                this._base = JSON.stringify(ligne.data || {});
                this._stamp = ligne.updated_at;
                this._ecrireLocal(true);
                fusion = true;
            }
            throw new Error('le cloud change trop vite, réessaie dans un instant');
        } catch(e) {
            if (dot)   dot.style.background = 'var(--danger)';
            if (label) label.textContent    = 'erreur';
            this._lastSyncOk = false;
            console.error('Supabase sync error:', e.message);
            this.notify(navigator.onLine ? `☁️ Sync échouée : ${e.message}` : '☁️ Hors ligne : tes modifications sont gardées sur cet appareil', 'error');
            return false;
        }
    },

    /* Au retour sur Vault : envoyer ce qui attend, sinon récupérer les nouveautés du cloud */
    async _rafraichirDepuisCloud() {
        if (!this._auth.user?.id || this._syncPromise) return;
        if (Date.now() - (this._dernierRafraichi || 0) < 2000) return;
        this._dernierRafraichi = Date.now();
        try {
            if (localStorage.getItem('suiviFinancierDirty') === '1') { await this._syncToSupabase(); return; }
            const avant = this._stamp;
            const vu = await this._ligneCloud('updated_at');
            if (!vu || vu.updated_at === avant) return;
            const ligne = await this._ligneCloud();
            /* Un envoi est passé pendant le téléchargement : notre version est plus à jour */
            if (this._syncPromise || this._stamp !== avant) return;
            /* Une saisie a eu lieu pendant le téléchargement : la fusion s'en charge */
            if (localStorage.getItem('suiviFinancierDirty') === '1') { await this._syncToSupabase(); return; }
            if (!ligne?.data) return;
            this._applyLoaded(ligne.data);
            this._base = JSON.stringify(ligne.data);
            this._stamp = ligne.updated_at;
            this._ecrireLocal(false);
            this._rafraichirInterface();
        } catch(e) { console.warn('Actualisation impossible :', e.message); }
    },

    _rafraichirInterface() {
        ['_rafraichirApresTransaction', 'updateComptesUI', 'updateCategoriesSelects', 'refreshObjectifs', 'refreshNotes', 'applyAllLayouts']
            .forEach(f => { try { this[f](); } catch(e) { console.warn(f, e); } });
    },

    checkBackupReminder() {
        const lastBackup = this.data.parametres.lastBackup;
        if (!lastBackup) {

            return;
        }

        const daysSinceBackup = (Date.now() - lastBackup) / (1000 * 60 * 60 * 24);
        if (daysSinceBackup >= 7) {

        }
    },

    backupData() {
        this.data.parametres.lastBackup = Date.now();
        this._lastChange = null;
        this.save();
        const wb = XLSX.utils.book_new();

        const depenses = this.data.depenses.map(d => ({
            Date: d.date,
            Catégorie: d.categorie,
            Montant: d.montant,
            Note: d.note,
            ID: d.id
        }));
        const wsDepenses = XLSX.utils.json_to_sheet(depenses);
        XLSX.utils.book_append_sheet(wb, wsDepenses, "Dépenses");

        if (this.data.revenus && this.data.revenus.length > 0) {
            const revenus = this.data.revenus.map(r => ({
                Date: r.date, Mois: r.mois, Type: r.type, Montant: r.montant, Note: r.note, ID: r.id
            }));
            XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(revenus), "Revenus");
        }

        const pea = this.data.suiviPEA.map(p => ({
            Date: p.date,
            Valeur: p.valeur,
            Investi: p.investi,
            GainPerte: p.gainPerte,
            Performance: p.performance,
            Note: p.note,
            ID: p.id
        }));
        const wsPEA = XLSX.utils.json_to_sheet(pea);
        XLSX.utils.book_append_sheet(wb, wsPEA, "PEA");

        const patrimoine = this.data.patrimoine.map(p => {
            const obj = { Date: p.date || p.mois, Mois: p.mois, ID: p.id };
            this.data.comptes.forEach(compte => {
                obj[compte] = p[compte] || 0;
            });
            obj.Total = p.total;
            return obj;
        });
        const wsPatrimoine = XLSX.utils.json_to_sheet(patrimoine);
        XLSX.utils.book_append_sheet(wb, wsPatrimoine, "Patrimoine");

        const budgets = Object.keys(this.data.budgets).map(cat => ({
            Catégorie: cat,
            Budget: this.data.budgets[cat]
        }));
        const wsBudgets = XLSX.utils.json_to_sheet(budgets);
        XLSX.utils.book_append_sheet(wb, wsBudgets, "Budgets");

        const comptes = this.data.comptes.map((c, i) => ({ Ordre: i + 1, Compte: c }));
        const wsComptes = XLSX.utils.json_to_sheet(comptes);
        XLSX.utils.book_append_sheet(wb, wsComptes, "Comptes");

        const modeles = this.data.modeles.map(m => ({
            ID: m.id,
            Nom: m.nom,
            Lignes: JSON.stringify(m.lignes)
        }));
        if (modeles.length > 0) {
            const wsModeles = XLSX.utils.json_to_sheet(modeles);
            XLSX.utils.book_append_sheet(wb, wsModeles, "Modèles");
        }

        const scenarios = this.data.scenarios.map(s => ({
            ID: s.id,
            Nom: s.nom,
            Actuel: s.actuel,
            Mensuel: s.mensuel,
            Taux: s.taux,
            Années: s.annees
        }));
        if (scenarios.length > 0) {
            const wsScenarios = XLSX.utils.json_to_sheet(scenarios);
            XLSX.utils.book_append_sheet(wb, wsScenarios, "Scénarios");
        }

        if (this.data.objectifs.length > 0) {
            const wsObj = XLSX.utils.json_to_sheet(this.data.objectifs.map(o => ({
                ID: o.id, Nom: o.nom, Emoji: o.emoji,
                Cible: o.cible, Actuel: o.actuel, DateCible: o.dateTarget || ''
            })));
            XLSX.utils.book_append_sheet(wb, wsObj, "Objectifs");
        }

        if (this.data.notes.length > 0) {
            const wsNotes = XLSX.utils.json_to_sheet(this.data.notes.map(n => ({
                ID: n.id, Mois: n.mois, Tag: n.tag, Texte: n.texte
            })));
            XLSX.utils.book_append_sheet(wb, wsNotes, "Notes");
        }

        if (this.data.recurrences.length > 0) {
            const wsRec = XLSX.utils.json_to_sheet(this.data.recurrences.map(r => ({
                ID: r.id, Nom: r.nom, Emoji: r.emoji,
                Montant: r.montant, Jour: r.jour, Freq: r.freq, Actif: r.actif ? 1 : 0
            })));
            XLSX.utils.book_append_sheet(wb, wsRec, "Récurrences");
        }

        if (this.data.lignesPEA.length > 0) {
            const wsLignes = XLSX.utils.json_to_sheet(this.data.lignesPEA.map(l => ({
                ID: l.id, Nom: l.nom, ISIN: l.isin || '', Ticker: l.ticker || '',
                Parts: l.parts, PRU: l.pru, ValeurActuelle: l.valeurActuelle || l.pru
            })));
            XLSX.utils.book_append_sheet(wb, wsLignes, "LignesPEA");
        }

        if (Object.keys(this.data.allocationCible).length > 0) {
            const wsAlloc = XLSX.utils.json_to_sheet(
                Object.entries(this.data.allocationCible).map(([nom, pct]) => ({ Nom: nom, Cible: pct }))
            );
            XLSX.utils.book_append_sheet(wb, wsAlloc, "AllocationCible");
        }

        const wsParams = XLSX.utils.json_to_sheet([{
            Theme: this.data.parametres.theme || 'auto',
            Salaire: this.data.parametres.salaire || 0
        }]);
        XLSX.utils.book_append_sheet(wb, wsParams, "Paramètres");

        if (this.data.categorieColors && Object.keys(this.data.categorieColors).length > 0) {
            const wsColors = XLSX.utils.json_to_sheet(
                Object.entries(this.data.categorieColors).map(([compte, couleur]) => ({ Compte: compte, Couleur: couleur }))
            );
            XLSX.utils.book_append_sheet(wb, wsColors, "CouleurDonut");
        }

        if (this.data.chartColors && Object.keys(this.data.chartColors).length > 0) {
            const rows = [];
            Object.entries(this.data.chartColors).forEach(([theme, charts]) => {
                Object.entries(charts).forEach(([chartId, colors]) => {
                    (colors || []).forEach((col, i) => {
                        rows.push({ Theme: theme, ChartId: chartId, Index: i, Couleur: col });
                    });
                });
            });
            if (rows.length > 0) {
                XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "CouleurGraphiques");
            }
        }

        XLSX.writeFile(wb, 'suivi-financier-backup-' + app._jourLocal() + '.xlsx');

        this.data.parametres.lastBackup = Date.now();
        this.save();
        this.checkBackupReminder();
        this.notify('💾 Sauvegarde réussie', 'success');
    },

    importExcel() {
        const file = document.getElementById('import-excel').files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const workbook = XLSX.read(e.target.result, { type: 'binary' });

                if (workbook.SheetNames.includes('Dépenses')) {
                    const ws = workbook.Sheets['Dépenses'];
                    const data = XLSX.utils.sheet_to_json(ws);
                    this.data.depenses = data.map(d => ({
                        id: d.ID || crypto.randomUUID(),
                        categorie: d.Catégorie,
                        montant: d.Montant,
                        date: d.Date,
                        note: d.Note
                    }));
                }

                if (workbook.SheetNames.includes('PEA')) {
                    const ws = workbook.Sheets['PEA'];
                    const data = XLSX.utils.sheet_to_json(ws);
                    this.data.suiviPEA = data.map(p => ({
                        id: p.ID || crypto.randomUUID(),
                        date: p.Date,
                        valeur: p.Valeur,
                        investi: p.Investi,
                        gainPerte: p.GainPerte,
                        performance: p.Performance,
                        note: p.Note
                    }));
                }

                if (workbook.SheetNames.includes('Patrimoine')) {
                    const ws = workbook.Sheets['Patrimoine'];
                    const data = XLSX.utils.sheet_to_json(ws);
                    this.data.patrimoine = data.map(p => {
                        const obj = {
                            id: p.ID || crypto.randomUUID(),
                            mois: p.Mois,
                            total: p.Total
                        };
                        this.data.comptes.forEach(compte => {
                            if (p[compte] !== undefined) obj[compte] = p[compte];
                        });
                        return obj;
                    });
                }

                if (workbook.SheetNames.includes('Budgets')) {
                    const ws = workbook.Sheets['Budgets'];
                    const data = XLSX.utils.sheet_to_json(ws);
                    this.data.budgets = {};
                    data.forEach(b => {
                        this.data.budgets[b.Catégorie] = b.Budget;
                    });
                }

                if (workbook.SheetNames.includes('Comptes')) {
                    const ws = workbook.Sheets['Comptes'];
                    const data = XLSX.utils.sheet_to_json(ws);
                    this.data.comptes = data.sort((a, b) => a.Ordre - b.Ordre).map(c => c.Compte);
                }

                if (workbook.SheetNames.includes('Modèles')) {
                    const ws = workbook.Sheets['Modèles'];
                    const data = XLSX.utils.sheet_to_json(ws);
                    this.data.modeles = data.map(m => ({
                        id: m.ID,
                        nom: m.Nom,
                        lignes: JSON.parse(m.Lignes || '[]')
                    }));
                }

                if (workbook.SheetNames.includes('Scénarios')) {
                    const ws = workbook.Sheets['Scénarios'];
                    const data = XLSX.utils.sheet_to_json(ws);
                    this.data.scenarios = data.map(s => ({
                        id: s.ID,
                        nom: s.Nom,
                        actuel: s.Actuel,
                        mensuel: s.Mensuel,
                        taux: s.Taux,
                        annees: s.Années
                    }));
                }

                if (workbook.SheetNames.includes('Objectifs')) {
                    const ws = workbook.Sheets['Objectifs'];
                    this.data.objectifs = XLSX.utils.sheet_to_json(ws).map(o => ({
                        id: o.ID, nom: o.Nom, emoji: o.Emoji || '🎯',
                        cible: o.Cible, actuel: o.Actuel, dateTarget: o.DateCible || ''
                    }));
                }

                if (workbook.SheetNames.includes('Notes')) {
                    const ws = workbook.Sheets['Notes'];
                    this.data.notes = XLSX.utils.sheet_to_json(ws).map(n => ({
                        id: n.ID, mois: n.Mois, tag: n.Tag, texte: n.Texte
                    }));
                }

                if (workbook.SheetNames.includes('Récurrences')) {
                    const ws = workbook.Sheets['Récurrences'];
                    this.data.recurrences = XLSX.utils.sheet_to_json(ws).map(r => ({
                        id: r.ID, nom: r.Nom, emoji: r.Emoji || '💳',
                        montant: r.Montant, jour: r.Jour, freq: r.Freq, actif: r.Actif === 1
                    }));
                }

                if (workbook.SheetNames.includes('LignesPEA')) {
                    const ws = workbook.Sheets['LignesPEA'];
                    this.data.lignesPEA = XLSX.utils.sheet_to_json(ws).map(l => ({
                        id: l.ID, nom: l.Nom, isin: l.ISIN || '', ticker: l.Ticker || '',
                        parts: l.Parts, pru: l.PRU, valeurActuelle: l.ValeurActuelle || l.PRU
                    }));
                }

                if (workbook.SheetNames.includes('AllocationCible')) {
                    const ws = workbook.Sheets['AllocationCible'];
                    this.data.allocationCible = {};
                    XLSX.utils.sheet_to_json(ws).forEach(r => {
                        this.data.allocationCible[r.Nom] = r.Cible;
                    });
                }

                if (workbook.SheetNames.includes('Paramètres')) {
                    const ws = workbook.Sheets['Paramètres'];
                    const rows = XLSX.utils.sheet_to_json(ws);
                    if (rows.length > 0) {
                        if (rows[0].Salaire !== undefined) this.data.parametres.salaire = rows[0].Salaire;
                        if (rows[0].Theme) this.data.parametres.theme = rows[0].Theme;
                    }
                }

                if (workbook.SheetNames.includes('CouleurGraphiques')) {
                    const ws = workbook.Sheets['CouleurGraphiques'];
                    const rows = XLSX.utils.sheet_to_json(ws);
                    this.data.chartColors = this.data.chartColors || {};
                    rows.forEach(r => {
                        if (r.Theme && r.ChartId && r.Couleur) {
                            if (!this.data.chartColors[r.Theme]) this.data.chartColors[r.Theme] = {};
                            if (!this.data.chartColors[r.Theme][r.ChartId]) this.data.chartColors[r.Theme][r.ChartId] = [];
                            this.data.chartColors[r.Theme][r.ChartId][parseInt(r.Index) || 0] = r.Couleur;
                        }
                    });
                }
                if (workbook.SheetNames.includes('CouleurDonut')) {
                    const ws = workbook.Sheets['CouleurDonut'];
                    this.data.categorieColors = {};
                    XLSX.utils.sheet_to_json(ws).forEach(r => {
                        if (r.Compte && r.Couleur) this.data.categorieColors[r.Compte] = r.Couleur;
                    });
                }

                this.save();
                this.updateBudgetsUI();
                this.updateComptesUI();
                this.updateCategoriesSelects();
                this.notify('Restauration réussie', 'success');
                location.reload();
            } catch (err) {
                this.notify('Erreur lors de l\'import', 'error');
                console.error(err);
            }
        };
        reader.readAsBinaryString(file);
    },

    initDates() {
        const today = app._jourLocal();
        const month = today.slice(0, 7);
        document.getElementById('dep-date').value = today;
        document.getElementById('pea-date').value = today;
        document.getElementById('pat-mois').value = today;
        document.getElementById('rev-date').value = today;
        document.getElementById('analyse-mois').value = month;
        document.getElementById('analyse-annee').value = new Date().getFullYear();
        document.getElementById('note-mois').value = month;
    },

    switchTab(name) {
        document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));
        this.applyTabCards(name);

        const realName = name === 'objectifs' ? 'bilan' : name;
        const tab = document.getElementById('tab-' + realName);
        if (tab) tab.classList.add('active');
        document.querySelectorAll('.mtb-item').forEach(t => t.classList.toggle('active', t.dataset.tab === realName));
        this._currentTab = realName;
        const tbCustom = document.getElementById('tb-customize');
        if (tbCustom) tbCustom.style.visibility = ['dashboard', 'patrimoine', 'bilan'].includes(realName) ? '' : 'hidden';
        document.querySelectorAll('.nav-tab').forEach(t => {
            if (t.getAttribute('onclick') && t.getAttribute('onclick').includes("'" + realName + "'")) t.classList.add('active');
        });
        this._currentTab = realName;
        if (realName === 'dashboard') { this.refreshDashboard(); this.refreshHeatmap(); }
        if (realName === 'depenses') { this.analyseDepenses(); this.refreshRegle503020(); this.refreshRevenus(); this.refreshPointage(); }
        if (realName === 'bilan') { this.refreshNotes(); this.refreshBilanAnnuel(); }
        if (realName === 'patrimoine') { this.afficherPatrimoine(); this.refreshStatsPatrimoine(); }
        if (realName === 'pea') { this.refreshLignesPEA(); }

        try { localStorage.setItem('lastTab', realName); } catch(e) {}
    },

    toggleAvance() {
        document.getElementById('avance-panel').classList.toggle('open');
        document.getElementById('overlay').classList.toggle('active');
    },

    applyHeatmapColor() {
        const custom = this.getChartCustomColors('chart-heatmap');
        const hex = (custom && custom[0]) ? custom[0] : '#3f51b5';
        const r = parseInt(hex.substr(1,2),16), g = parseInt(hex.substr(3,2),16), b = parseInt(hex.substr(5,2),16);
        document.documentElement.style.setProperty('--heatmap-rgb', `${r},${g},${b}`);
        this.refreshHeatmap();
    },

    refreshHeatmap() {
        // Appliquer la couleur custom si elle existe
        const custom = this.getChartCustomColors('chart-heatmap');
        if (custom && custom[0]) {
            const hex = custom[0];
            const r = parseInt(hex.substr(1,2),16), g = parseInt(hex.substr(3,2),16), b = parseInt(hex.substr(5,2),16);
            document.documentElement.style.setProperty('--heatmap-rgb', `${r},${g},${b}`);
        }
        const now = new Date();
        const annee = now.getFullYear();
        const el = document.getElementById('heatmap-annee');
        if (el) el.textContent = annee;
        const moisLabels = ['Jan','Fév','Mar','Avr','Mai','Jun','Jul','Aoû','Sep','Oct','Nov','Déc'];
        const labels = document.getElementById('heatmap-months-labels');
        const grid = document.getElementById('heatmap-grid');
        if (!labels || !grid) return;
        const exclus = this.data.categoriesEpargne || ['ÉPARGNE'];
        const totaux = Array(12).fill(0);
        this.data.depenses.forEach(d => {
            const date = new Date(d.date);
            if (date.getFullYear() === annee && !exclus.some(e => d.categorie.toUpperCase().includes(e.toUpperCase())))
                totaux[date.getMonth()] += d.montant;
        });
        const max = Math.max(...totaux, 1);
        labels.innerHTML = moisLabels.map(m =>
            `<div style="font-family:DM Mono,monospace;font-size:0.5rem;color:var(--text-tertiary);text-align:center">${m}</div>`
        ).join('');
        grid.innerHTML = totaux.map((val, i) => {
            const intensity = val / max;
            const isCurrent = i === now.getMonth();
            const alpha = val === 0 ? 0 : (0.1 + intensity * 0.9);
            const bg = val === 0 ? 'var(--bg-secondary)' : `rgba(var(--heatmap-rgb),${alpha.toFixed(2)})`;
            return `<div
                title="${moisLabels[i]}: ${this.formatCurrency(val)}"
                onclick="app.heatmapClick(${i},'${annee}')"
                style="aspect-ratio:1;border-radius:5px;background:${bg};border:${isCurrent ? '2px solid var(--accent-primary)' : '1px solid var(--border-color)'};cursor:pointer;transition:transform .12s"
                onmouseover="this.style.transform='scale(1.2)'"
                onmouseout="this.style.transform='scale(1)'"></div>`;
        }).join('');
        const moisMax = totaux.indexOf(max);
        const legend = document.getElementById('heatmap-legend');
        if (legend && max > 0) legend.textContent = `Mois le + chargé : ${moisLabels[moisMax]} (${this.formatCurrency(max)})`;
    },

    heatmapClick(moisIndex, annee) {
        const moisStr = `${annee}-${String(moisIndex + 1).padStart(2,'0')}`;
        this.switchTab('depenses');
        this._anExp = { per: 'm:' + moisStr, du: '', au: '', q: '', cat: null };
        this.choisirAnalyse('explorer');
    },

    _simHorizon: 10,
    /* ── Bilan : calculs ─────────────────────────────────── */
    _blMois: ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'],
    _blMoisCourt: ['Jan','Fév','Mar','Avr','Mai','Juin','Juil','Août','Sep','Oct','Nov','Déc'],
    _blMoisAbr: ['janv.','févr.','mars','avr.','mai','juin','juil.','août','sept.','oct.','nov.','déc.'],

    _blEur(v) { return Math.round(v).toLocaleString('fr-FR') + ' €'; },
    _blSigne(v) { return (v >= 0 ? '+' : '−') + this._blEur(Math.abs(v)); },
    _blNomCat(cat) {
        const n = String(cat || '').replace(/^\p{Emoji}\s*/u, '').trim().toLowerCase();
        return n.charAt(0).toUpperCase() + n.slice(1);
    },
    _blCatLabel(cat) {
        const nom = String(cat || '').replace(/^\p{Emoji}\s*/u, '').trim() || cat;
        return `${this._getCatEmoji(cat)} ${app._esc(nom)}`;
    },
    _blBudgetTotal() {
        return Object.entries(this.data.budgets || {})
            .filter(([cat, v]) => v > 0 && !this._estCatEpargne(cat))
            .reduce((s, [, v]) => s + v, 0);
    },
    // Mois (AAAA-MM) qui contiennent au moins une dépense ou un revenu, jusqu'au mois en cours
    _blMoisDispo() {
        const cur = this._jourLocal().slice(0, 7);
        const set = new Set();
        (this.data.depenses || []).forEach(d => d.date && set.add(d.date.slice(0, 7)));
        (this.data.revenus || []).forEach(r => r.mois && set.add(r.mois));
        return [...set].filter(m => m <= cur).sort();
    },
    _blAnneesDispo() {
        return [...new Set(this._blMoisDispo().map(m => +m.slice(0, 4)))].sort();
    },
    _blPatrimoineTrie() {
        return (this.data.patrimoine || []).filter(p => p.mois)
            .sort((a, b) => (a.date || a.mois).localeCompare(b.date || b.mois));
    },

    _blStatsAnnee(annee) {
        const cur = this._jourLocal().slice(0, 7);
        const curY = +cur.slice(0, 4), curM = +cur.slice(5, 7) - 1;
        const mois = this._blMoisDispo().filter(m => m.startsWith(annee + '-')).map(m => +m.slice(5, 7) - 1);
        if (!mois.length) return null;
        const first = Math.min(...mois);
        const last = annee === curY ? curM : Math.max(...mois);
        const months = [];
        for (let m = first; m <= last; m++) months.push(m);

        const dep = Array(12).fill(0), vir = Array(12).fill(0), rev = Array(12).fill(0), parCat = {};
        (this.data.depenses || []).forEach(d => {
            if (!(d.date || '').startsWith(annee + '-')) return;
            const m = +d.date.slice(5, 7) - 1;
            if (this._estCatEpargne(d.categorie)) { vir[m] += d.montant; return; }
            dep[m] += d.montant;
            parCat[d.categorie] = (parCat[d.categorie] || 0) + d.montant;
        });
        let estime = false;
        months.forEach(m => {
            const r = this.getRevenusMois(annee, m);
            rev[m] = r.total;
            if (r.source !== 'reel') estime = true;
        });
        const totRev = months.reduce((s, m) => s + rev[m], 0);
        const totDep = months.reduce((s, m) => s + dep[m], 0);
        const totVir = months.reduce((s, m) => s + vir[m], 0);
        const garde = totRev - totDep;
        const taux = totRev > 0 ? garde / totRev * 100 : null;
        const enCours = annee === curY ? curM : -1;
        const complets = months.filter(m => m !== enCours);
        const pool = complets.length ? complets : months;
        const best = pool.reduce((b, m) => (rev[m] - dep[m] > rev[b] - dep[b] ? m : b), pool[0]);
        const cats = Object.entries(parCat).sort((a, b) => b[1] - a[1]);
        const budgetTotal = this._blBudgetTotal();
        const sousBudget = budgetTotal > 0 && complets.length ? complets.filter(m => dep[m] <= budgetTotal).length : null;

        const pats = this._blPatrimoineTrie();
        const patY = pats.filter(p => p.mois.startsWith(annee + '-'));
        const avant = pats.filter(p => p.mois < annee + '-01').pop();
        const patFin = patY.length ? patY[patY.length - 1].total : null;
        const debut = avant || patY[0];
        const patDelta = patFin != null && debut && debut !== patY[patY.length - 1] ? patFin - debut.total : null;
        const patDepuis = avant ? 'depuis le 1er janvier' : debut ? 'depuis ' + this._blMois[+debut.mois.slice(5, 7) - 1] : '';

        const pea = (this.data.suiviPEA || []).filter(p => (p.date || '').startsWith(annee + '-'))
            .sort((a, b) => a.date.localeCompare(b.date)).pop() || null;
        let peaPerf = null;
        if (pea) peaPerf = pea.investi > 0 ? (pea.valeur - pea.investi) / pea.investi * 100 : parseFloat(pea.performance);

        return { annee, months, first, last, enCours, complets, dep, vir, rev, totRev, totDep, totVir, garde, taux, estime,
                 best, cats, budgetTotal, sousBudget, patFin, patDelta, patDepuis, pea, peaPerf };
    },

    _blStatsMois(ym) {
        const y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1;
        const sommeCats = mo => {
            const parCat = {}; let dep = 0, vir = 0;
            (this.data.depenses || []).forEach(d => {
                if (!(d.date || '').startsWith(mo)) return;
                if (this._estCatEpargne(d.categorie)) { vir += d.montant; return; }
                dep += d.montant;
                parCat[d.categorie] = (parCat[d.categorie] || 0) + d.montant;
            });
            return { parCat, dep, vir };
        };
        const cur = sommeCats(ym);
        const r = this.getRevenusMois(y, m);
        const rev = r.total;
        const garde = rev - cur.dep;
        const taux = rev > 0 ? garde / rev * 100 : null;
        const budgetTotal = this._blBudgetTotal();
        const budgetPct = budgetTotal > 0 ? cur.dep / budgetTotal * 100 : null;

        // Moyenne par catégorie sur les 6 mois précédents qui ont des dépenses
        const moisAvant = [];
        for (let i = 1; i <= 6; i++) moisAvant.push(this._jourLocal(new Date(y, m - i, 1)).slice(0, 7));
        const actifs = moisAvant.filter(mo => (this.data.depenses || []).some(d => (d.date || '').startsWith(mo)));
        const moy = {};
        actifs.forEach(mo => Object.entries(sommeCats(mo).parCat).forEach(([c, v]) => { moy[c] = (moy[c] || 0) + v / actifs.length; }));

        const prevYm = moisAvant[0];
        const prev = (this.data.depenses || []).some(d => (d.date || '').startsWith(prevYm)) ? sommeCats(prevYm) : null;

        const pats = this._blPatrimoineTrie();
        const pat = pats.filter(p => p.mois === ym).pop() || null;
        const patPrev = pats.filter(p => p.mois < ym).pop() || null;

        const notes = (this.data.notes || []).filter(n => n.mois === ym);
        return { ym, y, m, ...cur, rev, estime: r.source !== 'reel', garde, taux, budgetTotal, budgetPct,
                 cats: Object.entries(cur.parCat).sort((a, b) => b[1] - a[1]), moy, nMoy: actifs.length,
                 prevYm, prev, pat, patPrev, notes, enCours: ym === this._jourLocal().slice(0, 7) };
    },

    _blRapportDefaut() {
        const dispo = this._blMoisDispo();
        const cur = this._jourLocal().slice(0, 7);
        return dispo.filter(m => m < cur).pop() || dispo[dispo.length - 1] || null;
    },

    /* ── Bilan : onglet ──────────────────────────────────── */
    refreshBilanAnnuel() {
        const heroEl = document.getElementById('bl-hero-tab');
        const repEl = document.getElementById('bl-reports');
        this.refreshObjectifs();
        if (document.getElementById('modal-bilan-annuel')?.classList.contains('open')) this._renderBilanAnnuel();
        if (document.getElementById('modal-bilan-rapport')?.classList.contains('open')) this._renderRapportMensuel();
        if (!heroEl || !repEl) return;

        const annees = this._blAnneesDispo();
        const curY = +this._jourLocal().slice(0, 4);
        const annee = annees.includes(curY) ? curY : annees[annees.length - 1];
        const s = annee ? this._blStatsAnnee(annee) : null;
        if (!s) {
            heroEl.innerHTML = `<div class="bl-hero"><div class="bl-lbl">Ton bilan</div>
                <div class="bl-big" style="font-size:1.6rem;margin-top:.6rem">Ton bilan se remplira tout seul</div>
                <div class="bl-sub" style="margin-top:.35rem">Ajoute tes premières dépenses et revenus dans l'onglet Budget : l'année et chaque mois seront résumés ici.</div></div>`;
            repEl.innerHTML = '';
            return;
        }

        const cols = [];
        cols.push(`<div><div class="bl-sub">${s.garde >= 0 ? 'Mis de côté' : 'Dépensé en trop'}</div>
            <div class="bl-big bl-big-sm">${this._blEur(Math.abs(s.garde))}</div>
            <div class="bl-sub">${s.taux != null ? Math.round(s.taux) + ' % de tes revenus' : 'revenus non renseignés'}</div></div>`);
        if (s.patFin != null) cols.push(`<div><div class="bl-sub">Patrimoine</div>
            <div class="bl-big bl-big-sm">${this._blEur(s.patFin)}</div>
            <div class="bl-sub"${s.patDelta != null ? ` style="color:${s.patDelta >= 0 ? '#b9f6ca' : '#ffcdd2'}"` : ''}>${s.patDelta != null ? this._blSigne(s.patDelta) + ' ' + s.patDepuis : 'dernier relevé'}</div></div>`);
        if (s.sousBudget != null) cols.push(`<div><div class="bl-sub">Mois sous ton budget</div>
            <div class="bl-big bl-big-sm">${s.sousBudget} / ${s.complets.length}</div>
            <div class="bl-sub">sous ${this._blEur(s.budgetTotal)} de dépenses</div></div>`);
        else cols.push(`<div><div class="bl-sub">Dépensé</div>
            <div class="bl-big bl-big-sm">${this._blEur(s.totDep)}</div>
            <div class="bl-sub">sur ${s.months.length} mois</div></div>`);
        heroEl.innerHTML = `<div class="bl-hero" role="button" tabindex="0" onclick="app.openBilanAnnuel(${annee})" style="cursor:pointer">
            <div class="bl-lbl">Ton année ${annee} en un coup d'œil</div>
            <div class="bl-row bl-st" style="margin-top:.8rem">${cols.join('')}</div></div>`;

        // Carte bilan annuel
        const best = s.complets.length ? `Meilleur mois : ${this._blMois[s.best]}` : '';
        const top = s.cats.length ? `plus gros poste : ${this._blNomCat(s.cats[0][0]).toLowerCase()}` : '';
        const resume = [best, top].filter(Boolean).join(' · ');
        const carteAn = `<div class="bl-rep">
            <div class="bl-rep-head"><div class="bl-lbl">Bilan annuel</div><span class="bl-rep-ico">🏅</span></div>
            <b class="bl-rep-title">${annee}${s.taux != null ? ' · ' + Math.round(s.taux) + ' % épargnés' : ''}</b>
            <div class="bl-sub">${resume.charAt(0).toUpperCase() + resume.slice(1) || '&nbsp;'}</div>
            <button class="bl-btn p" onclick="app.openBilanAnnuel(${annee})">Ouvrir le bilan ${annee} ›</button></div>`;

        // Carte rapport mensuel
        const dispo = this._blMoisDispo();
        if (!this._blRapportMois || !dispo.includes(this._blRapportMois)) this._blRapportMois = this._blRapportDefaut();
        const sel = this._blRapportMois;
        const chips = dispo.slice(-5).map(mo => {
            const nom = this._blMoisCourt[+mo.slice(5, 7) - 1];
            return `<button class="bl-chip${mo === sel ? ' on' : ''}" onclick="app._blChoisirMois('${mo}')">${nom}</button>`;
        }).join('');
        const sm = this._blStatsMois(sel);
        const nomMois = this._blMois[sm.m];
        const ligne = sm.rev > 0
            ? `${this._blEur(sm.dep)} dépensés · ${this._blSigne(sm.garde)} gardés`
            : `${this._blEur(sm.dep)} dépensés`;
        const carteMois = `<div class="bl-rep">
            <div class="bl-rep-head"><div class="bl-lbl">Rapport mensuel</div><span class="bl-rep-ico">📄</span></div>
            <div class="bl-chips">${chips}</div>
            <div class="bl-sub">${nomMois.charAt(0).toUpperCase() + nomMois.slice(1)}${sm.enCours ? ' (en cours)' : ''} : <b style="color:#1e2a4a">${ligne}</b></div>
            <button class="bl-btn p" onclick="app.openRapportMensuel('${sel}')">Ouvrir ${nomMois} ›</button></div>`;
        repEl.innerHTML = carteAn + carteMois;
    },

    _blChoisirMois(ym) {
        this._blRapportMois = ym;
        this.refreshBilanAnnuel();
    },

    _blOuvrirModal(id) {
        document.getElementById('budget-modal-overlay')?.classList.add('open');
        document.getElementById(id)?.classList.add('open');
        document.body.style.overflow = 'hidden';
    },
    closeBilanModal(id) {
        document.getElementById(id)?.classList.remove('open');
        if (!document.querySelector('.budget-modal-box.open')) {
            document.getElementById('budget-modal-overlay')?.classList.remove('open');
            document.body.style.overflow = '';
        }
    },

    /* ── Bilan annuel (fenêtre) ──────────────────────────── */
    openBilanAnnuel(annee) {
        const annees = this._blAnneesDispo();
        if (!annees.length) { this.notify('Pas encore de données pour un bilan', 'warning'); return; }
        this._blAnnee = annees.includes(+annee) ? +annee : annees[annees.length - 1];
        this._renderBilanAnnuel();
        this._blOuvrirModal('modal-bilan-annuel');
    },
    bilanAnneeNav(delta) {
        const annees = this._blAnneesDispo();
        const i = annees.indexOf(this._blAnnee) + delta;
        if (i < 0 || i >= annees.length) return;
        this._blAnnee = annees[i];
        this._renderBilanAnnuel();
    },
    _renderBilanAnnuel() {
        const body = document.getElementById('bl-annuel-body');
        if (!body) return;
        const annees = this._blAnneesDispo();
        const s = this._blStatsAnnee(this._blAnnee);
        if (!s) { body.innerHTML = ''; return; }
        const i = annees.indexOf(s.annee);
        const prevY = annees[i - 1], nextY = annees[i + 1];
        const curY = +this._jourLocal().slice(0, 4);
        const periode = s.first === 0 && s.last === 11 ? '' :
            ` <span style="opacity:.7">(${this._blMoisAbr[s.first]} → ${this._blMoisAbr[s.last]})</span>`;
        const intro = s.annee === curY ? 'Cette année' : 'En ' + s.annee;

        const tiles = [`<div class="bl-tile"><div class="bl-lbl">Revenus</div><b>${this._blEur(s.totRev)}</b></div>`,
                       `<div class="bl-tile"><div class="bl-lbl">Dépenses</div><b>${this._blEur(s.totDep)}</b></div>`];
        if (s.patFin != null) tiles.push(`<div class="bl-tile"><div class="bl-lbl">Patrimoine</div><b>${this._blEur(s.patFin)}${s.patDelta != null ? ` <small class="bl-tile-delta" style="color:${s.patDelta >= 0 ? '#b9f6ca' : '#ffcdd2'}">${this._blSigne(s.patDelta)}</small>` : ''}</b></div>`);
        else if (s.totVir > 0) tiles.push(`<div class="bl-tile"><div class="bl-lbl">Viré en épargne</div><b>${this._blEur(s.totVir)}</b></div>`);

        const hero = `<div class="bl-hero">
            <div class="bl-hero-top"><div class="bl-lbl">Bilan annuel · ${s.annee}${periode}</div>
              <div class="bl-pills bl-noprint">
                <button class="bl-pill" onclick="app.bilanAnneeNav(-1)" ${prevY ? '' : 'disabled'} title="Année précédente">‹${prevY ? ' ' + prevY : ''}</button>
                ${nextY ? `<button class="bl-pill" onclick="app.bilanAnneeNav(1)" title="Année suivante">${nextY} ›</button>` : ''}
                <button class="bl-pill" onclick="app.exportBilanPDF()" title="Imprimer ou enregistrer en PDF">⬇ PDF</button>
                <button class="bl-pill bl-x" onclick="app.closeBilanModal('modal-bilan-annuel')" title="Fermer">✕</button>
              </div></div>
            <div class="bl-sub" style="margin-top:.9rem">${s.garde >= 0 ? intro + ', tu as mis de côté' : intro + ', tes dépenses ont dépassé tes revenus de'}</div>
            <div class="bl-big">${this._blEur(Math.abs(s.garde))}</div>
            <div class="bl-sub" style="margin-top:.25rem">${s.taux != null ? `<b style="color:#fff">${Math.round(s.taux)} %</b> de tes revenus · repère conseillé : 20 %` : 'Renseigne tes revenus pour voir ton taux d\'épargne'}${s.estime ? ' · certains mois sont estimés avec ton salaire' : ''}</div>
            <div class="bl-row bl-tiles" style="margin-top:1.1rem">${tiles.join('')}</div></div>`;

        // Épargne mois par mois
        const cash = m => s.rev[m] - s.dep[m];
        const maxAbs = Math.max(1, ...s.months.map(m => Math.abs(cash(m))));
        const cols = Array.from({ length: 12 }, (_, m) => {
            if (!s.months.includes(m)) return `<div class="bl-col"><em></em><i class="bl-col-vide"></i><span>${this._blMoisCourt[m]}</span></div>`;
            const v = cash(m);
            const cls = [m === s.best && s.complets.length ? 'best' : '', v < 0 ? 'neg' : '', m === s.enCours ? 'part' : ''].filter(Boolean).join(' ');
            const h = Math.max(6, Math.abs(v) / maxAbs * 110);
            const label = (m === s.best && s.complets.length) || v < 0 ? this._blSigne(v) : '';
            return `<div class="bl-col ${cls}" title="${this._blMois[m]} : ${this._blSigne(v)} (revenus ${this._blEur(s.rev[m])} − dépenses ${this._blEur(s.dep[m])})"><em>${label}</em><i style="height:${h}px"></i><span>${this._blMoisCourt[m]}</span></div>`;
        }).join('');
        const legende = [s.complets.length ? '● vert = ton meilleur mois' : '', s.months.some(m => cash(m) < 0) ? '● rouge = dépenses > revenus' : '',
                         s.enCours >= 0 ? this._blMois[s.enCours] + ' est en cours' : ''].filter(Boolean).join(' · ');
        const carteCols = `<div class="bl-card"><div class="bl-card-head"><h3>Ton épargne mois par mois</h3><span class="bl-sub">revenus − dépenses</span></div>
            <div class="bl-cols">${cols}</div><div class="bl-sub" style="margin-top:.5rem">${legende}</div></div>`;

        // Faits marquants
        const facts = [];
        if (s.complets.length) {
            const v = cash(s.best);
            facts.push(['🏆', 'Meilleur mois', `${this._blMois[s.best].charAt(0).toUpperCase() + this._blMois[s.best].slice(1)} · ${this._blSigne(v)}`,
                        s.rev[s.best] > 0 ? Math.round(v / s.rev[s.best] * 100) + ' % épargnés' : '']);
        }
        if (s.cats.length) {
            const [c, v] = s.cats[0];
            facts.push([this._getCatEmoji(c), 'Plus gros poste', `${app._esc(this._blNomCat(c))} · ${this._blEur(v)}`,
                        s.totDep > 0 ? Math.round(v / s.totDep * 100) + ' % de tes dépenses' : '']);
        }
        if (s.pea && s.peaPerf != null && !isNaN(s.peaPerf)) {
            facts.push(['📈', 'PEA', `${s.peaPerf >= 0 ? '+' : '−'}${Math.abs(Math.round(s.peaPerf))} % · ${this._blEur(s.pea.valeur)}`,
                        s.pea.investi > 0 ? `pour ${this._blEur(s.pea.investi)} versés` : '']);
        } else if (s.totVir > 0) {
            facts.push(['💰', 'Viré en épargne', this._blEur(s.totVir), 'sur l\'année']);
        }
        const factsHtml = facts.length ? `<div class="bl-row bl-st bl-facts">${facts.map(([e, l, b, sub]) =>
            `<div class="bl-fact"><div class="bl-fact-e">${e}</div><div><div class="bl-lbl">${l}</div><b>${b}</b><div class="bl-sub">${sub}</div></div></div>`).join('')}</div>` : '';

        // Catégories
        const maxCat = s.cats.length ? s.cats[0][1] : 1;
        const catsHtml = s.cats.length ? s.cats.slice(0, 5).map(([c, v]) =>
            `<div class="bl-cat"><b>${this._blCatLabel(c)}</b><div class="bl-bar"><i style="width:${v / maxCat * 100}%"></i></div><div class="bl-v">${this._blEur(v)} · ${s.totDep > 0 ? Math.round(v / s.totDep * 100) : 0} %</div></div>`).join('')
            : '<div class="bl-sub">Aucune dépense sur cette période.</div>';
        const lignes = s.months.map(m => `<tr><td>${this._blMois[m].charAt(0).toUpperCase() + this._blMois[m].slice(1)}${m === s.enCours ? ' <span class="bl-sub">(en cours)</span>' : ''}</td>
            <td>${this._blEur(s.rev[m])}</td><td>${this._blEur(s.dep[m])}</td><td class="${cash(m) >= 0 ? 'bl-pos' : 'bl-neg'}">${this._blSigne(cash(m))}</td></tr>`).join('');
        const carteCats = `<div class="bl-card"><h3>Où est parti ton argent</h3>${catsHtml}
            <details class="bl-details"><summary>Voir le détail mois par mois ›</summary>
            <table class="bl-table"><thead><tr><th>Mois</th><th>Revenus</th><th>Dépenses</th><th>Gardé</th></tr></thead><tbody>${lignes}</tbody></table></details></div>`;

        body.innerHTML = `<div id="bl-annuel-print">${hero}${carteCols}${factsHtml}${carteCats}</div>`;
    },

    exportBilanPDF() {
        this._blImprimer(document.getElementById('bl-annuel-print'), 'Bilan ' + (this._blAnnee || ''));
    },

    /* ── Rapport mensuel (fenêtre) ───────────────────────── */
    openRapportMensuel(ym) {
        const dispo = this._blMoisDispo();
        if (!dispo.length) { this.notify('Pas encore de données pour un rapport', 'warning'); return; }
        this._blRapportMois = dispo.includes(ym) ? ym : this._blRapportDefaut();
        this._renderRapportMensuel();
        this._blOuvrirModal('modal-bilan-rapport');
    },
    rapportNav(delta) {
        const dispo = this._blMoisDispo();
        const i = dispo.indexOf(this._blRapportMois) + delta;
        if (i < 0 || i >= dispo.length) return;
        this._blRapportMois = dispo[i];
        this.refreshBilanAnnuel(); // re-rend la fenêtre ouverte et la carte de l'onglet
    },
    _renderRapportMensuel() {
        const body = document.getElementById('bl-rapport-body');
        if (!body || !this._blRapportMois) return;
        const dispo = this._blMoisDispo();
        const i = dispo.indexOf(this._blRapportMois);
        const s = this._blStatsMois(this._blRapportMois);
        const titre = this._blMois[s.m].charAt(0).toUpperCase() + this._blMois[s.m].slice(1) + ' ' + s.y;

        let verdict = '';
        if (s.enCours) verdict = '⏳ Mois en cours';
        else if (s.taux != null) verdict = s.taux >= 30 ? '✓ Très bon mois' : s.taux >= 15 ? '👍 Bon mois' : s.taux >= 0 ? '≈ Mois à l\'équilibre' : '⚠ Mois difficile';

        const tiles = [];
        if (s.rev > 0) tiles.push(`<div class="bl-tile"><div class="bl-lbl">Revenus${s.estime ? ' (estimés)' : ''}</div><b>${this._blEur(s.rev)}</b></div>`);
        tiles.push(`<div class="bl-tile"><div class="bl-lbl">Dépenses</div><b>${this._blEur(s.dep)}</b></div>`);
        if (s.budgetPct != null) tiles.push(`<div class="bl-tile"><div class="bl-lbl">Budget utilisé</div><b>${Math.round(s.budgetPct)} %</b></div>`);

        const hero = `<div class="bl-hero">
            <div class="bl-hero-nav">
              <button class="bl-pill bl-noprint" onclick="app.rapportNav(-1)" ${i > 0 ? '' : 'disabled'} title="Mois précédent">‹</button>
              <div style="text-align:center"><div class="bl-lbl">Rapport mensuel</div><div class="bl-hero-title">${titre}</div></div>
              <div class="bl-pills bl-noprint">
                <button class="bl-pill" onclick="app.rapportNav(1)" ${i < dispo.length - 1 ? '' : 'disabled'} title="Mois suivant">›</button>
                <button class="bl-pill bl-x" onclick="app.closeBilanModal('modal-bilan-rapport')" title="Fermer">✕</button>
              </div></div>
            ${verdict ? `<div style="text-align:center;margin-top:1rem"><span class="bl-pill bl-pill-static">${verdict}</span></div>` : ''}
            ${s.rev > 0 ? `<div class="bl-sub" style="text-align:center;margin-top:.65rem">${s.garde >= 0 ? 'Tu as gardé' : 'Tu as dépensé plus que tes revenus de'}</div>
              <div class="bl-big" style="text-align:center">${this._blEur(Math.abs(s.garde))}</div>
              <div class="bl-sub" style="text-align:center">${s.garde >= 0 ? Math.round(s.taux) + ' % de tes revenus' : 'à rattraper le mois prochain'}</div>`
            : `<div class="bl-sub" style="text-align:center;margin-top:.65rem">Tu as dépensé</div><div class="bl-big" style="text-align:center">${this._blEur(s.dep)}</div>
              <div class="bl-sub" style="text-align:center">ajoute tes revenus pour voir ce que tu as gardé</div>`}
            <div class="bl-row" style="margin-top:1.1rem">${tiles.join('')}</div></div>`;

        // Ce qui a compté
        let compte = '';
        if (s.cats.length) {
            const rows = s.cats.slice(0, 3).map(([c, v], k) => {
                const avg = s.moy[c];
                let delta = '';
                if (s.nMoy > 0 && avg != null && Math.abs(v - avg) >= 5) {
                    const d = v - avg;
                    delta = ` <span class="${d > 0 ? 'bl-up' : 'bl-down'}">${d > 0 ? '↑' : '↓'} ${this._blSigne(d)}${k === 0 ? ' vs ta moyenne' : ''}</span>`;
                } else if (s.nMoy > 0 && avg == null) {
                    delta = ' <span class="bl-sub">nouveau</span>';
                }
                return `<div class="bl-mini"><span>${this._blCatLabel(c)}</span><span><b>${this._blEur(v)}</b>${delta}</span></div>`;
            }).join('');
            let phrase = '';
            if (s.prev) {
                const prevNom = this._blMois[+s.prevYm.slice(5, 7) - 1];
                const diff = s.dep - s.prev.dep;
                const toutes = new Set([...Object.keys(s.parCat), ...Object.keys(s.prev.parCat)]);
                const deltas = [...toutes].map(c => [c, (s.parCat[c] || 0) - (s.prev.parCat[c] || 0)]);
                if (diff < -10) {
                    const [c, d] = deltas.sort((a, b) => a[1] - b[1])[0];
                    phrase = !s.parCat[c]
                        ? `Pas de ${app._esc(this._blNomCat(c).toLowerCase())} ce mois-ci : c'est ce qui fait la différence (${this._blSigne(diff)} de dépenses vs ${prevNom}).`
                        : `${app._esc(this._blNomCat(c))} en baisse de ${this._blEur(-d)} : c'est ce qui fait la différence (${this._blSigne(diff)} de dépenses vs ${prevNom}).`;
                } else if (diff > 10) {
                    const [c, d] = deltas.sort((a, b) => b[1] - a[1])[0];
                    phrase = `${app._esc(this._blNomCat(c))} : ${this._blSigne(d)} vs ${prevNom}, c'est ce qui pèse le plus (${this._blSigne(diff)} de dépenses au total).`;
                } else {
                    phrase = `Dépenses quasi identiques à ${prevNom} (${this._blSigne(diff)}).`;
                }
            }
            compte = `<div class="bl-card"><h3>Ce qui a compté</h3>${rows}${phrase ? `<div class="bl-sub" style="margin-top:.65rem">${phrase}</div>` : ''}</div>`;
        } else {
            compte = `<div class="bl-card"><h3>Ce qui a compté</h3><div class="bl-sub">Aucune dépense enregistrée ce mois-ci.</div></div>`;
        }

        const facts = [];
        if (s.vir > 0) facts.push(['💰', 'Épargne', this._blEur(s.vir) + ' virés', 'vers ton épargne']);
        if (s.pat) facts.push(['🏦', 'Patrimoine', this._blEur(s.pat.total), s.patPrev ? this._blSigne(s.pat.total - s.patPrev.total) + ' sur le mois' : 'premier relevé']);
        if (s.notes.length) {
            const n = s.notes[0];
            const txt = n.texte.length > 70 ? n.texte.slice(0, 70) + '…' : n.texte;
            facts.push(['📝', 'Ta note', app._esc(txt), s.notes.length > 1 ? `+ ${s.notes.length - 1} autre(s)` : app._esc(n.tag || '')]);
        }
        const factsHtml = facts.length ? `<div class="bl-row bl-st bl-facts">${facts.map(([e, l, b, sub]) =>
            `<div class="bl-fact"><div class="bl-fact-e">${e}</div><div><div class="bl-lbl">${l}</div><b>${b}</b><div class="bl-sub">${sub}</div></div></div>`).join('')}</div>` : '';

        body.innerHTML = `<div id="bl-rapport-print">${hero}${compte}${factsHtml}</div>
            <div class="bl-noprint" style="display:flex;justify-content:center;margin-top:.25rem"><button class="bl-btn" onclick="app.imprimerRapport()">🖨 Imprimer / PDF</button></div>`;
    },

    imprimerRapport() {
        const s = this._blRapportMois;
        this._blImprimer(document.getElementById('bl-rapport-print'), 'Rapport ' + (s || ''));
    },

    // Ouvre une page imprimable avec uniquement les styles du Bilan
    _blImprimer(el, titre) {
        if (!el) return;
        let css = '';
        for (const sheet of document.styleSheets) {
            let rules;
            try { rules = sheet.cssRules; } catch (e) { continue; }
            for (const r of rules) if (r.cssText.includes('.bl-')) css += r.cssText + '\n';
        }
        const w = window.open('', '_blank');
        if (!w) { this.notify('Autorise les fenêtres pop-up pour imprimer', 'warning'); return; }
        const html = el.innerHTML.replace(/<details/g, '<details open');
        w.document.write(`<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>${app._esc(titre)}</title>
            <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;700;800&family=DM+Mono:wght@400;500&family=Inter:wght@400;600;700&display=swap" rel="stylesheet">
            <style>*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
            body{margin:1.5rem auto;max-width:900px;padding:0 1rem;font-family:Inter,sans-serif;color:#1e2a4a;background:#f2f5fb}
            ${css}
            .bl-noprint{display:none!important}
            @media print{body{margin:0 auto;background:#fff}@page{margin:.8cm}.bl-card,.bl-hero,.bl-facts{break-inside:avoid}}</style>
            </head><body>${html}
            <div style="text-align:center;font:500 .6rem 'DM Mono',monospace;color:#a0aec0;margin-top:1rem">Généré le ${new Date().toLocaleDateString('fr-FR')} · Vault</div>
            <script>window.onload=()=>setTimeout(()=>window.print(),400)<\/script></body></html>`);
        w.document.close();
    },

    _helpContent: {
        dashboard: {
            title: '🏠 Dashboard',
            body: `
<p style="margin-bottom:.85rem;color:var(--text-secondary);font-size:.8rem">Le Dashboard est ta <strong>vue d'ensemble instantanée</strong>. Voici le rôle de chaque carte, dans l'ordre où elles apparaissent.</p>
<div style="display:flex;flex-direction:column;gap:.65rem">

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--accent-primary)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--accent-primary);font-weight:700;margin-bottom:.25rem">💎 Patrimoine Net</div>
    <p style="font-size:.79rem;margin:0"><strong>Ce qu'on voit :</strong> total de tous tes comptes du dernier mois saisi, et le taux d'épargne moyen sur 12 mois.<br>
    <strong>Taux d'épargne · 12 mois :</strong> moyenne de (Revenus − Dépenses) / Revenus sur les 12 derniers mois. Vert ≥ 20%, orange ≥ 10%, rouge &lt; 10%.<br>
    <strong>À surveiller :</strong> si le taux baisse mois après mois, tu dépenses plus que tu ne gagnes.</p>
  </div>

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--accent-secondary)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--accent-secondary);font-weight:700;margin-bottom:.25rem">📅 Ce mois vs mois dernier</div>
    <p style="font-size:.79rem;margin:0"><strong>Ce qu'on voit :</strong> dépenses du mois courant vs mois précédent, et l'état de ton PEA (valeur + plus-value).<br>
    <strong>À faire :</strong> si la variation est défavorable, identifie la catégorie responsable dans l'onglet Dépenses → État des catégories.</p>
  </div>

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--text-tertiary)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--text-tertiary);font-weight:700;margin-bottom:.25rem">📆 Récap de la semaine</div>
    <p style="font-size:.79rem;margin:0"><strong>Ce qu'on voit :</strong> résumé automatique des dépenses des 7 derniers jours — total, catégories touchées et comparaison avec la semaine précédente.<br>
    <strong>Score :</strong> emoji récapitulatif selon l'intensité de dépenses. Utile pour surveiller les petites dépenses du quotidien.</p>
  </div>

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--text-tertiary)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--text-tertiary);font-weight:700;margin-bottom:.25rem">⚡ Accès Rapide</div>
    <p style="font-size:.79rem;margin:0"><strong>Ce qu'on voit :</strong> raccourcis vers les actions fréquentes (saisir une dépense, ajouter un revenu, mettre à jour le PEA, ajouter au patrimoine).<br>
    <strong>Saisir dépense :</strong> bascule directement sur l'onglet Dépenses et ouvre la bottom sheet de saisie.</p>
  </div>

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--warning)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--warning);font-weight:700;margin-bottom:.25rem">🔔 Alertes Intelligentes</div>
    <p style="font-size:.79rem;margin:0"><strong>Ce qu'on voit :</strong> alertes triées par priorité — rouge = urgent, orange = attention, vert = bonne nouvelle.<br>
    <strong>Types :</strong> fonds d'urgence insuffisant 🛡️, taux d'épargne faible 📉, dépassement de budget 💸, dépense inhabituelle 🔍.<br>
    <strong>Astuce :</strong> la carte s'ouvre automatiquement s'il y a une alerte urgente.</p>
  </div>

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--success)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--success);font-weight:700;margin-bottom:.25rem">Évolution Patrimoine</div>
    <p style="font-size:.79rem;margin:0"><strong>Ce qu'on voit :</strong> courbe de ton patrimoine total mois par mois, alimentée par tes saisies dans l'onglet Patrimoine.<br>
    <strong>À analyser :</strong> la tendance doit être haussière. Un creux peut venir d'une dépense exceptionnelle ou d'une correction de marché (PEA).</p>
  </div>

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--accent-primary)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--accent-primary);font-weight:700;margin-bottom:.25rem">Répartition</div>
    <p style="font-size:.79rem;margin:0"><strong>Ce qu'on voit :</strong> graphe en anneau montrant la part de chaque compte dans ton patrimoine total (dernier mois saisi).<br>
    <strong>Personnaliser :</strong> clique 🎨 Couleurs pour attribuer une couleur à chaque compte.<br>
    <strong>À analyser :</strong> trop concentré sur un seul compte peut indiquer un déséquilibre entre liquidités et investissements.</p>
  </div>

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--accent-secondary)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--accent-secondary);font-weight:700;margin-bottom:.25rem">Dépenses : Réel vs Budget</div>
    <p style="font-size:.79rem;margin:0"><strong>Ce qu'on voit :</strong> graphe à barres comparant ce que tu as dépensé vs le budget fixé pour chaque catégorie.<br>
    <strong>Exclusions :</strong> catégories sans budget (0€) et catégories épargne n'apparaissent pas ici.<br>
    <strong>À analyser :</strong> une barre "Dépensé" qui dépasse "Budget" signale un dépassement à surveiller.</p>
  </div>

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--text-tertiary)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--text-tertiary);font-weight:700;margin-bottom:.25rem">🌡 Heatmap annuelle</div>
    <p style="font-size:.79rem;margin:0"><strong>Ce qu'on voit :</strong> une case par mois, colorée selon le montant dépensé. Plus c'est foncé, plus tu as dépensé.<br>
    <strong>À analyser :</strong> repère les mois sombres (fêtes, vacances, rentrée) pour mieux les anticiper l'année suivante.<br>
    <strong>Note :</strong> la couleur est relative à ton maximum annuel, pas à un seuil fixe.</p>
  </div>

</div>`
        },
        depenses: {
            title: '💸 Dépenses',
            body: `
<p style="margin-bottom:.85rem;color:var(--text-secondary);font-size:.8rem">Onglet central de ta gestion quotidienne. Chaque carte dans l'ordre d'apparition.</p>
<div style="display:flex;flex-direction:column;gap:.65rem">

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--accent-primary)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--accent-primary);font-weight:700;margin-bottom:.25rem">💳 Soldes bancaires</div>
    <p style="font-size:.79rem;margin:0"><strong>Ce qu'on voit :</strong> le solde total de tous tes comptes bancaires en un coup d'œil.<br>
    <strong>Voir le détail :</strong> clique sur la flèche ▾ à droite du montant pour afficher / masquer le détail compte par compte.<br>
    <strong>Ajouter un compte :</strong> bouton "+ Compte" en haut à droite — saisis le nom, le type (Courant, Épargne…) et le solde initial à une date donnée. Vault recalcule ensuite le solde automatiquement en ajoutant tes revenus et en retranchant tes dépenses liées à ce compte.</p>
  </div>

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--success)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--success);font-weight:700;margin-bottom:.25rem">💰 Revenu</div>
    <p style="font-size:.79rem;margin:0"><strong>Ce qu'on voit :</strong> total des revenus saisis pour le mois, avec le détail des saisies (Salaire, Prime, Locatif…).<br>
    <strong>Comment saisir :</strong> clique <em>＋ Ajouter</em>, entre le montant et le type. Tu peux en ajouter plusieurs dans le même mois.<br>
    <strong>Important :</strong> si aucun revenu saisi ce mois, le salaire paramétré dans ⚙ est utilisé automatiquement comme valeur de référence.</p>
  </div>

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--accent-primary)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--accent-primary);font-weight:700;margin-bottom:.25rem">➕ Dépense</div>
    <p style="font-size:.79rem;margin:0"><strong>Ce qu'on fait :</strong> saisit une nouvelle dépense avec sa catégorie, son montant, sa date et une note optionnelle.<br>
    <strong>⚙ Catégories :</strong> crée ou supprime des catégories, fixe leur budget mensuel. Budget = 0 → catégorie "sans budget" (ex : Vacances), exclue du graphe Réel vs Budget.<br>
    <strong>🏦 Import relevé bancaire :</strong> glisse le CSV de ta banque (Boursorama, BNP, CA…). L'app détecte les montants et propose une catégorie automatique. Tu valides avant d'importer.</p>
  </div>

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--accent-secondary)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--accent-secondary);font-weight:700;margin-bottom:.25rem">État des catégories</div>
    <p style="font-size:.79rem;margin:0"><strong>Ce qu'on voit :</strong> progression de chaque catégorie par rapport à son budget mensuel — barre de progression + montant restant.<br>
    <strong>À analyser :</strong> les catégories en rouge ont dépassé leur budget. Clique sur la carte pour la déplier.</p>
  </div>

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--warning)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--warning);font-weight:700;margin-bottom:.25rem">⚖️ Règle 50 / 30 / 20</div>
    <p style="font-size:.79rem;margin:0"><strong>Ce qu'on voit :</strong> tes dépenses du mois ventilées en 3 compartiments : Besoins (≤50%), Envies (≤30%), Épargne (≥20%).<br>
    <strong>Classification auto :</strong> Besoins = Loyer, Transport, Santé… Envies = Loisirs, Restaurant, Shopping…<br>
    <strong>🏷 Bouton Classifier :</strong> force manuellement la classification d'une catégorie si l'auto ne convient pas. Un badge "forcé" s'affiche sur les catégories modifiées.</p>
  </div>

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--accent-primary)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--accent-primary);font-weight:700;margin-bottom:.25rem">🔄 Dépenses Récurrentes</div>
    <p style="font-size:.79rem;margin:0"><strong>Ce qu'on voit :</strong> tes charges fixes paramétrées (abonnements, loyer, assurances…) avec leur montant mensuel total.<br>
    <strong>Ajouter :</strong> clique "＋ Récurrence" pour enregistrer une charge fixe — elle apparaît ici chaque mois sans avoir à la resaisir.</p>
  </div>

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--success)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--success);font-weight:700;margin-bottom:.25rem">🔍 Analyse</div>
    <p style="font-size:.79rem;margin:0">Le bouton <strong>🔍 Analyse</strong> ouvre une fenêtre avec 4 outils :<br>
    <strong>📊 Comparer :</strong> un mois face à ta moyenne des 12 mois, au mois d'avant ou à un autre mois.<br>
    <strong>📈 Tendances :</strong> ce qui augmente ou baisse sur tes 3 derniers mois.<br>
    <strong>💶 Revenus &amp; cashflow :</strong> ce que tu mets de côté chaque mois, sur 12 ou 24 mois.<br>
    <strong>🔎 Explorer :</strong> tes dépenses sur une période, par catégorie ou par mot-clé.<br>
    Chaque outil a son bouton <strong>❓ Aide</strong>.</p>
  </div>

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--accent-secondary)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--accent-secondary);font-weight:700;margin-bottom:.25rem">📋 Historique</div>
    <p style="font-size:.79rem;margin:0"><strong>Ce qu'on voit :</strong> liste de toutes tes dépenses, des plus récentes aux plus anciennes.<br>
    <strong>Filtres :</strong> par mois, par catégorie, ou par mot-clé dans la note (ex : "Netflix", "Carrefour").<br>
    <strong>🕐 Ordre :</strong> bascule entre "Récent → Ancien" (défaut) et "Ancien → Récent" d'un clic.<br>
    <strong>Astuce :</strong> clique ✕ pour effacer tous les filtres d'un coup.</p>
  </div>

</div>`
        },
        pea: {
            title: '📈 PEA',
            body: `
<p style="margin-bottom:.85rem;color:var(--text-secondary);font-size:.8rem">Le suivi de ton Plan d'Épargne en Actions, de haut en bas.</p>
<div style="display:flex;flex-direction:column;gap:.65rem">

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--accent-primary)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--accent-primary);font-weight:700;margin-bottom:.25rem">📈 Carte du haut</div>
    <p style="font-size:.79rem;margin:0"><strong>Valeur :</strong> la dernière valeur de ton PEA que tu as saisie, et le total que tu as versé dessus.<br>
    <strong>Plus-value :</strong> valeur − versements. <strong>Performance :</strong> cette plus-value en % de tes versements, depuis l'ouverture (ce n'est pas un rendement par an).<br>
    <strong>Plafond utilisé :</strong> tes versements par rapport au plafond légal de 150 000 €.</p>
  </div>

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--success)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--success);font-weight:700;margin-bottom:.25rem">✏️ Mise à jour du portefeuille</div>
    <p style="font-size:.79rem;margin:0"><strong>Saisie manuelle :</strong> entre la valeur totale du PEA et le total versé à une date donnée. Idéalement une fois par mois, toujours au même moment, pour que la courbe soit lisible.</p>
  </div>

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--warning)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--warning);font-weight:700;margin-bottom:.25rem">📈 Évolution du PEA</div>
    <p style="font-size:.79rem;margin:0"><strong>La courbe pleine</strong> = la valeur, <strong>les pointillés</strong> = ce que tu as versé. L'écart entre les deux est ta plus-value : zone verte quand tu gagnes, rouge quand tu perds.<br>
    <strong>Tout / 1 an / 6M :</strong> change la période affichée. <strong>🎨</strong> change les couleurs.<br>
    Les chiffres au-dessus reprennent la valeur, les versements et la plus-value en € et en %.</p>
  </div>

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--accent-secondary)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--accent-secondary);font-weight:700;margin-bottom:.25rem">📋 Historique PEA</div>
    <p style="font-size:.79rem;margin:0">Toutes tes saisies classées par date. Clique sur le titre pour le déplier. Tu peux y ajouter une note à une saisie, ou supprimer une saisie erronée puis la ressaisir.</p>
  </div>

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--text-tertiary)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--text-tertiary);font-weight:700;margin-bottom:.25rem">🧮 Outils</div>
    <p style="font-size:.79rem;margin:0">Le bouton <strong>🧮 Outils</strong> en haut ouvre une fenêtre pour choisir : <strong>Projection</strong> (combien vaudra ton PEA, ou combien verser pour un objectif), <strong>Investir ce mois-ci</strong> (les ordres à passer avec ton budget) et <strong>Ma vraie performance</strong> (ton rendement réel par an).<br>
    Chaque outil a son propre bouton <strong>❓ Aide</strong> qui explique comment il marche.</p>
  </div>

</div>`
        },
        patrimoine: {
            title: '🏦 Patrimoine',
            body: `
<p style="margin-bottom:.85rem;color:var(--text-secondary);font-size:.8rem">Toute ta richesse, compte par compte, de haut en bas.</p>
<div style="display:flex;flex-direction:column;gap:.65rem">

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--accent-primary)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--accent-primary);font-weight:700;margin-bottom:.25rem">⚙ Comptes · ＋ Mettre à jour</div>
    <p style="font-size:.79rem;margin:0"><strong>＋ Mettre à jour :</strong> saisis le solde de chacun de tes comptes à une date. Une fois par mois, au même moment (par exemple en début de mois), suffit.<br>
    <strong>⚙ Comptes :</strong> ajoute, renomme ou supprime un compte, et coche 🛡️ ceux que tu peux utiliser tout de suite sans pénalité (Livret A, LEP, compte courant…).</p>
  </div>

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--success)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--success);font-weight:700;margin-bottom:.25rem">💰 Patrimoine total</div>
    <p style="font-size:.79rem;margin:0">La somme de tous tes comptes au dernier relevé, et l'écart avec le relevé précédent.<br>
    <strong>Répartition :</strong> la part en liquidités (comptes 🛡️) et la part investie (les autres : PEA, CTO…). <strong>Épargne</strong> et <strong>Investissements</strong> donnent les deux montants.<br>
    <strong>À savoir :</strong> si aucun compte n'est coché 🛡️, tout compte comme investissement et l'épargne affiche 0 €.</p>
  </div>

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--accent-secondary)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--accent-secondary);font-weight:700;margin-bottom:.25rem">🏦 Comptes</div>
    <p style="font-size:.79rem;margin:0">Le solde de chaque compte au dernier relevé, et sa part dans ton patrimoine total.</p>
  </div>

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--warning)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--warning);font-weight:700;margin-bottom:.25rem">📈 Évolution du patrimoine</div>
    <p style="font-size:.79rem;margin:0">La courbe de ton patrimoine relevé après relevé, avec en plus la part liquidités et la part investie. <strong>🎨</strong> change les couleurs.<br>
    Une baisse ponctuelle vient souvent d'une grosse dépense ou d'une baisse de la bourse sur le PEA.</p>
  </div>

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--text-tertiary)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--text-tertiary);font-weight:700;margin-bottom:.25rem">📋 Historique Patrimoine</div>
    <p style="font-size:.79rem;margin:0">Chaque relevé avec le détail par compte et l'écart avec le précédent. <strong>✕ supprimer</strong> efface un relevé erroné.<br>
    <strong>Lien avec le Bilan :</strong> tes objectifs peuvent suivre un ou plusieurs comptes ; leur progression utilise le dernier relevé saisi ici.</p>
  </div>

</div>`
        },
        bilan: {
            title: '📋 Bilan',
            body: `
<p style="margin-bottom:.85rem;color:var(--text-secondary);font-size:.8rem">L'onglet qui centralise tous tes récapitulatifs. Chaque carte dans l'ordre d'apparition.</p>
<div style="display:flex;flex-direction:column;gap:.65rem">

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--accent-primary)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--accent-primary);font-weight:700;margin-bottom:.25rem">🏅 Ton année</div>
    <p style="font-size:.79rem;margin:0"><strong>Ce qu'on voit :</strong> ce que tu as mis de côté depuis janvier (revenus − dépenses, hors virements épargne), ton patrimoine et le nombre de mois où tu es resté sous ton budget.<br>
    <strong>Astuce :</strong> clique dessus pour ouvrir le bilan annuel complet.</p>
  </div>

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--success)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--success);font-weight:700;margin-bottom:.25rem">📄 Bilan annuel & rapport mensuel</div>
    <p style="font-size:.79rem;margin:0"><strong>Bilan annuel :</strong> ton épargne mois par mois (le meilleur mois en vert), tes faits marquants et où est parti ton argent. Flèches ‹ › pour changer d'année, « ⬇ PDF » pour l'imprimer.<br>
    <strong>Rapport mensuel :</strong> choisis un mois avec les pastilles puis « Ouvrir ». Le rapport compare chaque catégorie à ta moyenne des 6 mois précédents et explique ce qui a fait la différence. « 🖨 Imprimer / PDF » en bas.<br>
    <strong>Revenus :</strong> si un mois n'a aucun revenu saisi, ton salaire des paramètres est utilisé (indiqué « estimés »).</p>
  </div>

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--accent-secondary)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--accent-secondary);font-weight:700;margin-bottom:.25rem">🎯 Objectifs</div>
    <p style="font-size:.79rem;margin:0"><strong>Ce qu'on voit :</strong> progression de chaque objectif et combien mettre de côté par mois pour tenir l'échéance.<br>
    <strong>Suivi automatique :</strong> en créant ou modifiant un objectif (clique dessus), coche les comptes qui servent à l'atteindre (ex. Livret A) : la progression suit alors ton dernier relevé de patrimoine, sans rien saisir.<br>
    <strong>⚖ Répartir :</strong> si un compte sert à plusieurs objectifs, il est partagé à parts égales. Le bouton ⚖ Répartir permet de choisir la part de chacun, en % ou en €.</p>
  </div>

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--text-tertiary)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--text-tertiary);font-weight:700;margin-bottom:.25rem">📝 Notes</div>
    <p style="font-size:.79rem;margin:0"><strong>Usage :</strong> note les événements importants du mois (achat exceptionnel, changement de situation, augmentation de salaire…).<br>
    <strong>Tag :</strong> classe ta note (Général, Dépense exceptionnelle, Revenu exceptionnel, Objectif atteint…) pour mieux filtrer plus tard.<br>
    <strong>Intérêt :</strong> dans 2 ans, ces notes t'expliqueront les anomalies dans tes chiffres.</p>
  </div>

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--accent-primary)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--accent-primary);font-weight:700;margin-bottom:.25rem">Historique des notes</div>
    <p style="font-size:.79rem;margin:0"><strong>Ce qu'on voit :</strong> toutes tes notes mensuelles classées par date.<br>
    <strong>Utilité :</strong> consulte l'historique pour comprendre le contexte d'un mois particulier en relisant tes bilans.</p>
  </div>

</div>`
        },
        parametres: {
            title: '⚙️ Paramètres',
            body: `
<p style="margin-bottom:.85rem;color:var(--text-secondary);font-size:.8rem">Configure l'app ici. La plupart des réglages n'ont besoin d'être faits qu'une seule fois.</p>
<div style="display:flex;flex-direction:column;gap:.65rem">

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--accent-primary)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--accent-primary);font-weight:700;margin-bottom:.25rem">🎨 Préférences</div>
    <p style="font-size:.79rem;margin:0"><strong>Salaire net mensuel :</strong> valeur de référence utilisée comme <em>fallback</em> si aucun revenu n'est saisi pour un mois donné. Utilisé dans le bilan annuel, les alertes et la règle 50/30/20.<br>
    <strong>Important :</strong> si tu saisis tes revenus réels dans l'onglet Dépenses, ce salaire est ignoré pour ce mois-là.</p>
  </div>

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--accent-secondary)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--accent-secondary);font-weight:700;margin-bottom:.25rem">💾 Sauvegarde & Export</div>
    <p style="font-size:.79rem;margin:0"><strong>Exporter en Excel :</strong> sauvegarde locale complète (dépenses, revenus, PEA, patrimoine…). Fais-le régulièrement en plus de la sync cloud.<br>
    <strong>Restaurer depuis Excel :</strong> restaure une sauvegarde précédente.<br>
    <strong>Sync Supabase :</strong> tes données sont synchronisées en temps réel — si tu ouvres l'app sur un autre appareil avec le même compte, tout est là.</p>
  </div>

  <div style="background:var(--bg-card);border-radius:12px;padding:.85rem 1rem;border-left:3px solid var(--warning)">
    <div style="font-family:DM Mono,monospace;font-size:.65rem;text-transform:uppercase;color:var(--warning);font-weight:700;margin-bottom:.25rem">🕘 Historique</div>
    <p style="font-size:.79rem;margin:0"><strong>Ce que ça fait :</strong> une copie complète de tes données est gardée chaque jour, pendant 30 jours.<br>
    <strong>Restaurer :</strong> remet tes données dans l'état de la copie choisie. L'état actuel est sauvegardé juste avant, tu peux donc revenir en arrière.</p>
  </div>

</div>`
        }
    },

        openHelp(tabName) {
        const tab = tabName === 'current' ? (this._currentTab || 'dashboard') : tabName;
        const content = this._helpContent[tab] || this._helpContent['dashboard'];
        const panel = document.getElementById('help-panel');
        const overlay = document.getElementById('help-overlay');
        const title = document.getElementById('help-title');
        const body = document.getElementById('help-content');
        if (!panel) return;
        title.textContent = content.title;
        body.innerHTML = content.body;
        panel.style.left = '0';
        overlay.style.display = 'block';
    },

    closeHelp() {
        const panel = document.getElementById('help-panel');
        const overlay = document.getElementById('help-overlay');
        if (panel) panel.style.left = '-480px';
        if (overlay) overlay.style.display = 'none';
    },

    toggleAlertes() {
        const body = document.getElementById('alertes-body');
        const arrow = document.getElementById('alertes-arrow');
        if (!body) return;
        const isOpen = body.style.display === 'none' || body.style.display === '';
        body.style.display = isOpen ? 'block' : 'none';
        if (arrow) arrow.style.transform = isOpen ? 'rotate(90deg)' : '';
    },

    getTauxEpargne12Mois() {
        const now = new Date();
        const exclus = this.data.categoriesEpargne || ['ÉPARGNE'];
        let totalRev = 0, totalDep = 0, nbMois = 0;
        for (let i = 1; i <= 12; i++) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            const year = d.getFullYear(), month = d.getMonth();
            const { total: rev } = this.getRevenusMois(year, month);
            const dep = this.getDepEffectives(year, month);
            if (rev > 0 || dep > 0) { totalRev += rev; totalDep += dep; nbMois++; }
        }
        if (nbMois === 0 || totalRev === 0) return null;
        return { taux: ((totalRev - totalDep) / totalRev * 100), nbMois };
    },

    toggleSettings() {
        const isOpen = document.getElementById('settings').classList.toggle('open');
        const sov = document.getElementById('settings-overlay');
        sov.style.opacity      = isOpen ? '1'    : '0';
        sov.style.pointerEvents = isOpen ? 'auto' : 'none';
    },

    toggleAcc(headerEl) {
        const body = headerEl.nextElementSibling;
        const isOpen = body.classList.toggle('open');
        headerEl.classList.toggle('open', isOpen);
    },

    toggleSection(bodyId, arrowId, triggerId) {
        const body = document.getElementById(bodyId);
        const arrow = document.getElementById(arrowId);
        const trigger = document.getElementById(triggerId);
        if (!body) return;
        const isOpen = body.style.display === 'none';
        body.style.display = isOpen ? 'block' : 'none';
        if (arrow) arrow.style.transform = isOpen ? 'rotate(90deg)' : '';
        if (trigger) trigger.style.borderBottomColor = isOpen ? 'var(--border-color)' : 'transparent';
    },

    toggleTriPanel(panel) {
        const panels    = ['comp', 'regle', 'recurrences'];
        const bodyIds   = { comp: 'comparaison-body', regle: 'regle-body', recurrences: 'recurrences-body' };
        const arrowIds  = { comp: 'comp-arrow', regle: 'regle-arrow', recurrences: 'recurrences-arrow' };
        const triggerIds = { comp: 'comp-trigger', regle: 'regle-trigger', recurrences: 'recurrences-trigger' };
        const tripanel  = document.getElementById('tripanel-content');

        const currentlyOpen = panels.find(p => document.getElementById(bodyIds[p])?.style.display !== 'none');
        const clickingSame  = currentlyOpen === panel;

        panels.forEach(p => {
            const body    = document.getElementById(bodyIds[p]);
            const arrow   = document.getElementById(arrowIds[p]);
            const trigger = document.getElementById(triggerIds[p]);
            if (body)    body.style.display    = 'none';
            if (arrow)   arrow.style.transform = '';
            if (trigger) trigger.style.boxShadow = '';
        });

        if (clickingSame) {
            tripanel.style.display = 'none';
            return;
        }

        // ── Repositionner tripanel juste après la ligne/carte du bouton cliqué ──
        const trigger = document.getElementById(triggerIds[panel]);
        if (trigger) {
            // Remonter au [data-card-id], puis vérifier si son parent est une vault-layout-row
            const cardWrapper = trigger.closest('[data-card-id]');
            const anchor = cardWrapper
                ? (cardWrapper.parentElement.classList.contains('vault-layout-row')
                    ? cardWrapper.parentElement   // insérer après la row entière
                    : cardWrapper)                // insérer après le wrapper seul
                : null;
            if (anchor && anchor.parentElement) {
                anchor.after(tripanel);
            }
        }

        const body    = document.getElementById(bodyIds[panel]);
        const arrow   = document.getElementById(arrowIds[panel]);
        const trigger2 = document.getElementById(triggerIds[panel]);
        if (body)     body.style.display     = 'block';
        if (arrow)    arrow.style.transform  = 'rotate(90deg)';
        if (trigger2) trigger2.style.boxShadow = '8px 8px 16px var(--shadow-light), -8px -8px 16px var(--shadow-dark), inset 0 -3px 0 var(--accent-primary)';
        tripanel.style.display = 'block';

        if (panel === 'regle') this.refreshRegle503020();
    },

    toggleRegle503020() { this.toggleTriPanel('regle'); },
    toggleRecurrences() { this.toggleTriPanel('recurrences'); },
    toggleComparaison() { this.toggleTriPanel('comp'); },

    toggleImportBancaire() { this.openBsImport(); },

    openBsImport() {
        const preview = document.getElementById('import-preview');
        if (preview) preview.style.display = 'none';
        const dz = document.getElementById('import-drop-zone');
        if (dz) { dz.style.borderColor = 'var(--border-color)'; dz.style.background = 'var(--bg-secondary)'; }
        // Peupler le select compte
        const compteSelect = document.getElementById('import-compte-select');
        if (compteSelect) {
            const comptes = this.data.comptesPointage || [];
            compteSelect.innerHTML = '<option value="">💳 Compte — (optionnel)</option>' +
                comptes.map(c => `<option value="${c.id}">${app._esc(c.nom)}</option>`).join('');
        }
        document.getElementById('bs-import-overlay').classList.add('open');
        document.body.style.overflow = 'hidden';
    },

    closeBsImport() {
        this._vpBsClose('bs-import-overlay');
        document.body.style.overflow = '';
    },

    toggleCatBreakdown() {
        const body = document.getElementById('cat-breakdown-body');
        const arrow = document.getElementById('cat-breakdown-arrow');
        const isOpen = body.style.display === 'none';
        body.style.display = isOpen ? 'block' : 'none';
        arrow.style.transform = isOpen ? 'rotate(90deg)' : '';
    },

    toggleBudgetsPanel() {
        this.updateBudgetsUI();
        document.getElementById('budgetsModal').classList.add('active');
        document.getElementById('overlay').classList.add('active');
    },

    closeBudgetsModal() {
        this._closeModal('budgetsModal');
        if (this._obOverlay && this._obOverlay.style.display === 'none') setTimeout(() => this._obAutoResume(true), 300);
    },

    toggleComptesPanel() {
        this.updateComptesUI();
        document.getElementById('comptesModal').classList.add('active');
        document.getElementById('overlay').classList.add('active');
    },

    closeComptesModal() {
        document.getElementById('comptesModal').classList.remove('active');
        document.getElementById('overlay').classList.remove('active');
    },

    openBsDepenses() {
        this._bsDepRows = [];
        this._bsDepRowId = 0;
        document.getElementById('budget-dep-menu')?.classList.remove('open');
        const overlay = document.getElementById('bs-dep-overlay');
        const body = document.getElementById('bs-dep-rows');
        body.innerHTML = '';
        this._renderDepShortcuts();
        this._bsAddDepRow();
        overlay.classList.add('open');
        document.body.style.overflow = 'hidden';
        // Clavier numérique tout de suite (focus dans le même geste que le clic : nécessaire sur iPhone)
        document.getElementById('bs-dep-montant-1')?.focus({ preventScroll: true });
    },

    /* ── Saisie rapide : catégories les plus utilisées, apprentissage, raccourcis ── */
    _normNote(s) {
        return (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
    },

    _depRecentes(jours = 120) {
        const lim = new Date(); lim.setDate(lim.getDate() - jours);
        const limStr = this._jourLocal(lim);
        return (this.data.depenses || []).filter(d => (d.date || '') >= limStr);
    },

    _catsParUsage() {
        const cats = Object.keys(this.data.budgets || {});
        const count = {};
        this._depRecentes().forEach(d => { count[d.categorie] = (count[d.categorie] || 0) + 1; });
        return cats.sort((a, b) => (count[b] || 0) - (count[a] || 0) || a.localeCompare(b));
    },

    // Mots utiles d'un intitulé : sans accents, sans mots génériques (CB, paiement, de…),
    // sans nombres, pluriel retiré (jeux → jeu)
    _motsUtiles(texte) {
        const STOP = this._motsVides || (this._motsVides = new Set(['cb','carte','paiement','prlv','prelevement','vir','virement',
            'sepa','achat','facture','ref','de','du','des','la','le','les','et','chez','pour','avec','au','aux','en','un','une',
            'sur','par','moi','rbst','remboursement','rembours']));
        return this._normNote(texte).split(' ')
            .filter(w => w.length >= 3 && !/^\d+$/.test(w) && !STOP.has(w))
            .map(w => w.length > 3 ? w.replace(/[sx]$/, '') : w);
    },

    // Deux mots « se ressemblent » : identiques, l'un commence par l'autre (intermarch / intermarche),
    // même squelette de consonnes (steam / stim), ou une seule faute de frappe (leclerc / leclec)
    _motsProches(a, b) {
        if (a === b) return true;
        const court = Math.min(a.length, b.length);
        if (court >= 4 && (a.startsWith(b) || b.startsWith(a))) return true;
        const squelette = w => w.replace(/[aeiouy]/g, '').replace(/(.)\1+/g, '$1');
        const sa = squelette(a);
        // même squelette de consonnes, même première lettre, longueurs proches (steam / stim)
        if (court >= 4 && a[0] === b[0] && Math.abs(a.length - b.length) <= 2 && sa.length >= 3 && sa === squelette(b)) return true;
        if (court >= 6 && Math.abs(a.length - b.length) <= 1) {
            // distance d'édition ≤ 1
            let i = 0, j = 0, diff = 0;
            while (i < a.length && j < b.length) {
                if (a[i] === b[j]) { i++; j++; continue; }
                if (++diff > 1) return false;
                if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
            }
            return diff + (a.length - i) + (b.length - j) <= 1;
        }
        return false;
    },

    // Catégorie devinée d'après tes dépenses passées :
    // 1) correspondance directe (même intitulé, même début, même premier mot) — très fiable ;
    // 2) sinon, correspondance tolérante (pluriels, fautes de frappe, mots dans le désordre).
    _devinerCategorie(note) {
        return this._devinerStrict(note) || this._devinerTolerant(note);
    },

    _devinerStrict(note) {
        const n = this._normNote(note);
        if (n.length < 3) return null;
        const cats = Object.keys(this.data.budgets || {});
        const premierMot = n.split(' ')[0];
        const votes = {};
        let rang = 0;
        const deps = (this.data.depenses || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        for (const d of deps) {
            const dn = this._normNote(d.note);
            if (!dn || !cats.includes(d.categorie)) continue;
            const proche = dn === n || dn.startsWith(n) || n.startsWith(dn);
            const motCommun = premierMot.length >= 3 && dn.split(' ').includes(premierMot);
            if (!proche && !motCommun) continue;
            votes[d.categorie] = (votes[d.categorie] || 0) + (proche ? 2 : 1) * Math.pow(0.7, rang);
            if (++rang >= 15) break;
        }
        const best = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
        return best ? best[0] : null;
    },

    _devinerTolerant(note) {
        const n = this._normNote(note);
        if (n.length < 3) return null;
        const cats = Object.keys(this.data.budgets || {});
        const mots = this._motsUtiles(note);
        const deps = (this.data.depenses || [])
            .filter(d => cats.includes(d.categorie) && this._normNote(d.note))
            .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        const motsDe = deps.map(d => this._motsUtiles(d.note));

        // Poids d'un mot tapé : 1 s'il n'apparaît que dans une catégorie (« steam » → LOISIRS),
        // moins s'il apparaît partout (un prénom, une ville…) : 1 / nombre de catégories où on le trouve
        const poidsMot = mots.map(w => {
            const catsDuMot = new Set();
            motsDe.forEach((md, k) => { if (md.some(v => this._motsProches(w, v))) catsDuMot.add(deps[k].categorie); });
            return catsDuMot.size ? 1 / catsDuMot.size : 0;
        });

        const votes = {};
        let rang = 0;
        // Des plus récentes aux plus anciennes : chaque dépense ressemblante vote pour sa catégorie.
        // Les saisies récentes pèsent plus (×0,7 par rang) : si tu changes de catégorie pour un
        // intitulé, Vault suit. Un intitulé identique pèse double.
        for (let k = 0; k < deps.length; k++) {
            const dn = this._normNote(deps[k].note);
            const motsD = motsDe[k];
            let score;
            if (dn === n) score = 2;
            else if (!mots.length || !motsD.length) {
                if (!(dn.startsWith(n) || n.startsWith(dn))) continue;
                score = 1;
            } else {
                let s = 0;
                mots.forEach((w, x) => { if (motsD.some(v => this._motsProches(w, v))) s += poidsMot[x]; });
                if (!s) continue;
                score = s / Math.max(mots.length, motsD.length);
            }
            votes[deps[k].categorie] = (votes[deps[k].categorie] || 0) + score * Math.pow(0.7, rang);
            if (++rang >= 15) break;
        }
        const tri = Object.entries(votes).sort((a, b) => b[1] - a[1]);
        if (!tri.length) return null;
        // Trop peu d'indices : mieux vaut ne rien proposer que se tromper
        if (tri[0][1] < this._seuilDevine) return null;
        return tri[0][0];
    },
    _seuilDevine: 0.5,

    // 4 dépenses habituelles : même note + même montant, au moins 2 fois ces 4 derniers mois
    _raccourcisDepenses() {
        const groupes = {};
        this._depRecentes().forEach(d => {
            const n = this._normNote(d.note);
            if (!n) return;
            const k = n + '|' + Math.round(d.montant * 100);
            if (!groupes[k]) groupes[k] = { note: d.note, montant: d.montant, categorie: d.categorie, count: 0, last: '' };
            const g = groupes[k];
            g.count++;
            if ((d.date || '') > g.last) { g.last = d.date; g.note = d.note; g.categorie = d.categorie; }
        });
        return Object.values(groupes).filter(g => g.count >= 2)
            .sort((a, b) => b.count - a.count || b.last.localeCompare(a.last)).slice(0, 4);
    },

    _renderDepShortcuts() {
        const box = document.getElementById('bs-dep-shortcuts');
        if (!box) return;
        const rc = this._raccourcisDepenses();
        this._bsRaccourcis = rc;
        box.innerHTML = rc.length ? `<div class="qa-label">Tes dépenses habituelles</div>
            <div class="qa-shortcuts">${rc.map((r, i) => `<button type="button" class="qa-shortcut" onclick="app._appliquerRaccourci(${i})">
                <span class="qa-sc-note">${this._esc(r.note)}</span><span class="qa-sc-amt">${this.formatCurrency(r.montant)}</span>
                <span class="qa-sc-cat">${this._esc(r.categorie)}</span></button>`).join('')}</div>` : '';
    },

    _appliquerRaccourci(i) {
        const r = (this._bsRaccourcis || [])[i];
        if (!r) return;
        // Remplit la dernière ligne vide, sinon en ajoute une
        const rows = [...document.querySelectorAll('#bs-dep-rows .bs-dep-row')].reverse();
        let row = rows.find(el => !document.getElementById('bs-dep-montant-' + el.id.replace('bs-dep-row-', ''))?.value);
        if (!row) { this._bsAddDepRow(); const all = document.querySelectorAll('#bs-dep-rows .bs-dep-row'); row = all[all.length - 1]; }
        const id = row.id.replace('bs-dep-row-', '');
        document.getElementById('bs-dep-montant-' + id).value = r.montant;
        document.getElementById('bs-dep-note-' + id).value = r.note;
        this._choisirCatLigne(id, r.categorie, false);
        document.activeElement?.blur?.();
        const btn = document.getElementById('bs-dep-save-btn');
        if (btn) { btn.classList.remove('qa-pulse'); void btn.offsetWidth; btn.classList.add('qa-pulse'); }
    },

    _choisirCatLigne(id, cat, devinee) {
        const sel = document.getElementById('bs-dep-cat-' + id);
        if (sel) sel.value = cat;
        document.querySelectorAll('#bs-dep-row-' + id + ' .qa-chip').forEach(ch => ch.classList.toggle('active', ch.dataset.cat === cat));
        const hint = document.getElementById('bs-dep-hint-' + id);
        if (hint) hint.textContent = devinee ? '✨ ' + cat + ' — d\'après tes dépenses précédentes' : '';
        const row = document.getElementById('bs-dep-row-' + id);
        if (row) row.dataset.catManuelle = devinee ? '' : '1';
        // Faire défiler la rangée de pastilles seulement si la pastille choisie est hors de vue
        const chip = document.querySelector('#bs-dep-row-' + id + ' .qa-chip.active');
        const bar = chip?.parentElement;
        if (chip && bar) {
            const c = chip.getBoundingClientRect(), b = bar.getBoundingClientRect();
            if (c.left < b.left) bar.scrollLeft += c.left - b.left - 8;
            else if (c.right > b.right) bar.scrollLeft += c.right - b.right + 8;
        }
    },

    _onDepNoteInput(id) {
        const row = document.getElementById('bs-dep-row-' + id);
        if (!row || row.dataset.catManuelle === '1') return;       // choix manuel : on n'y touche plus
        const cat = this._devinerCategorie(document.getElementById('bs-dep-note-' + id)?.value);
        if (cat) this._choisirCatLigne(id, cat, true);
    },

    _onDepKey(e) {
        if (e.key === 'Enter') { e.preventDefault(); this.saveBsDepenses(); }
    },

    closeBsDepenses() {
        this._vpBsClose('bs-dep-overlay');
        document.body.style.overflow = '';
    },

    _bsAddDepRow() {
        const id = ++this._bsDepRowId;
        const cats = Object.keys(this.data.budgets).sort();
        const today = app._jourLocal();
        const row = document.createElement('div');
        row.className = 'bs-dep-row';
        row.id = 'bs-dep-row-' + id;
        const hasComptes = (this.data.comptesPointage || []).length > 0;
        const comptesSingle = (this.data.comptesPointage || []).length === 1;
        const mostUsedCompteId = this._getMostUsedCompteId();
        const comptesOpts = (this.data.comptesPointage || []).map(c => `<option value="${c.id}" ${String(c.id) === mostUsedCompteId ? 'selected' : ''}>${app._esc(c.nom)}</option>`).join('');
        const compteSelectHtml = hasComptes
            ? `<div style="margin-top:.35rem"><select class="bs-input" id="bs-dep-compte-${id}" style="width:100%;font-size:.75rem">${comptesSingle ? '' : '<option value="">— Aucun compte —</option>'}${comptesOpts}</select></div>`
            : '';
        const catsUsage = this._catsParUsage();
        const catDefaut = catsUsage[0] || cats[0] || '';
        row.innerHTML = `
            ${id > 1 ? `<div class="bs-dep-row-label"># ${id}</div><button class="bs-remove-btn" onclick="app._bsRemoveDepRow(${id})">✕</button>` : ''}
            <div class="qa-amount-wrap">
                <input type="number" inputmode="decimal" class="bs-input qa-amount" id="bs-dep-montant-${id}" placeholder="0,00" step="0.01" onkeydown="app._onDepKey(event)">
                <span class="qa-euro">€</span>
            </div>
            <input type="text" class="bs-input qa-note" id="bs-dep-note-${id}" placeholder="Quoi ? (Leclerc, Tabac, Plein…)" autocomplete="off"
                oninput="app._onDepNoteInput(${id})" onkeydown="app._onDepKey(event)">
            <div class="qa-chips">${catsUsage.map(c => `<button type="button" class="qa-chip${c === catDefaut ? ' active' : ''}" data-cat="${this._esc(c)}"
                onclick="app._choisirCatLigne(${id}, this.dataset.cat, false)" onkeydown="app._onDepKey(event)">${this._esc(c)}</button>`).join('')}</div>
            <div class="qa-hint" id="bs-dep-hint-${id}"></div>
            <select class="bs-input" id="bs-dep-cat-${id}" style="display:none">
                ${cats.map(c => `<option value="${this._esc(c)}"${c === catDefaut ? ' selected' : ''}>${this._esc(c)}</option>`).join('')}
            </select>
            <div class="qa-meta">
                <input type="date" class="bs-input" id="bs-dep-date-${id}" value="${today}" onkeydown="app._onDepKey(event)">
                ${compteSelectHtml}
            </div>
        `;
        const body = document.getElementById('bs-dep-rows');

        const addBtn = document.getElementById('bs-dep-add-btn');
        if (addBtn) body.insertBefore(row, addBtn);
        else body.appendChild(row);

        if (!document.getElementById('bs-dep-add-btn')) {
            const btn = document.createElement('button');
            btn.className = 'bs-add-row-btn';
            btn.id = 'bs-dep-add-btn';
            btn.textContent = '+ Ajouter une ligne';
            btn.onclick = () => this._bsAddDepRow();
            body.appendChild(btn);
        }

        this._bsUpdateDepSaveLabel();
        if (id > 1) document.getElementById('bs-dep-montant-' + id)?.focus({ preventScroll: true });
    },

    _bsRemoveDepRow(id) {
        const row = document.getElementById('bs-dep-row-' + id);
        if (row) row.remove();
        this._bsUpdateDepSaveLabel();
    },

    _bsUpdateDepSaveLabel() {
        const rows = document.querySelectorAll('#bs-dep-rows .bs-dep-row');
        const btn = document.getElementById('bs-dep-save-btn');
        if (btn) btn.textContent = rows.length > 1 ? `Enregistrer (${rows.length})` : 'Enregistrer';
    },

    saveBsDepenses() {
        const rows = document.querySelectorAll('#bs-dep-rows .bs-dep-row');
        let added = 0;
        rows.forEach(row => {
            const id = row.id.replace('bs-dep-row-', '');
            const cat = document.getElementById('bs-dep-cat-' + id)?.value || '';
            const montant = parseFloat(document.getElementById('bs-dep-montant-' + id)?.value);
            const date = document.getElementById('bs-dep-date-' + id)?.value;
            const note = document.getElementById('bs-dep-note-' + id)?.value || '';
            const compteId = document.getElementById('bs-dep-compte-' + id)?.value || null;
            if (!montant || montant <= 0) return;
            this.data.depenses.push({ id: crypto.randomUUID(), categorie: cat, montant, date, note, compteId: compteId || null });
            added++;
        });
        if (added === 0) { this.notify('Aucun montant saisi', 'error'); return; }
        this.save();
        this._rafraichirApresTransaction();
        this.closeBsDepenses();
        this.notify(`${added} dépense${added > 1 ? 's' : ''} ajoutée${added > 1 ? 's' : ''}`, 'success');
        if (this._obOverlay && this._obOverlay.style.display === 'none') setTimeout(() => this._obAutoResume(true), 300);
    },

    openBsPatrimoine() {
        const overlay = document.getElementById('bs-pat-overlay');
        const comptesDiv = document.getElementById('bs-pat-comptes');
        const dateInput = document.getElementById('bs-pat-date');
        const today = app._jourLocal();
        dateInput.value = today;

        // Tri par date (les IDs sont des UUIDs, pas des nombres)
        const last = this.data.patrimoine.length > 0
            ? [...this.data.patrimoine].sort((a,b) => new Date(b.date || b.mois) - new Date(a.date || a.mois))[0]
            : null;

        comptesDiv.innerHTML = this.data.comptes.map(compte => {
            const prev = last ? (last[compte] ?? 0) : 0;
            return `
            <div class="bs-compte-row">
                <span class="bs-compte-icon">💼</span>
                <div class="bs-compte-info">
                    <div class="bs-compte-name">${compte}</div>
                    <div class="bs-compte-prev">Dernière valeur : ${prev.toLocaleString('fr-FR')} €</div>
                </div>
                <div class="bs-compte-input-wrap">
                    <input type="number" class="bs-compte-input"
                        id="bs-pat-${compte.replace(/\s/g,'_')}"
                        value="${prev}"
                        placeholder="0.00" step="0.01"
                        oninput="app._bsPatUpdateTotal()">
                    <span class="bs-euro">€</span>
                </div>
            </div>`;
        }).join('');

        this._bsPatUpdateTotal();
        overlay.classList.add('open');
        document.body.style.overflow = 'hidden';
    },

    _bsPatUpdateTotal() {
        let total = 0;
        this.data.comptes.forEach(compte => {
            const el = document.getElementById('bs-pat-' + compte.replace(/\s/g,'_'));
            if (el) total += parseFloat(el.value) || 0;
        });
        const el = document.getElementById('bs-pat-total');
        if (el) el.textContent = total.toLocaleString('fr-FR', {minimumFractionDigits:2}) + ' €';
    },

    closeBsPatrimoine() {
        this._vpBsClose('bs-pat-overlay');
        document.body.style.overflow = '';
    },

    saveBsPatrimoine() {
        const dateVal = document.getElementById('bs-pat-date').value;
        if (!dateVal) { this.notify('Date manquante', 'error'); return; }
        const mois = dateVal.substring(0,7);
        const values = {};
        let total = 0;
        this.data.comptes.forEach(compte => {
            const el = document.getElementById('bs-pat-' + compte.replace(/\s/g,'_'));
            const val = parseFloat(el?.value) || 0;
            values[compte] = val;
            total += val;
        });

        const oldDate = document.getElementById('pat-mois');
        if (oldDate) oldDate.value = dateVal;
        this.data.comptes.forEach(compte => {
            const oldEl = document.getElementById('pat-' + compte.replace(/\s/g,''));
            if (oldEl) oldEl.value = values[compte];
        });
        // Remplacer uniquement une entrée ayant exactement la même date (même jour)
        this.data.patrimoine = this.data.patrimoine.filter(p => (p.date || p.mois) !== dateVal);
        this.data.patrimoine.push({ id: crypto.randomUUID(), date: dateVal, mois, ...values, total });
        this.save();
        this.afficherPatrimoine();
        this.refreshStatsPatrimoine();
        this.refreshCharts();
        this.refreshDashboard();
        this.closeBsPatrimoine();
        this.notify('Patrimoine mis à jour', 'success');
    },

    openBsPEA() {
        const today = app._jourLocal();
        document.getElementById('bs-pea-date').value = today;
        document.getElementById('bs-pea-val').value = '';
        document.getElementById('bs-pea-inv').value = '';
        document.getElementById('bs-pea-note').value = '';

        // Valeur totale : vide (à saisir)
        // Montant investi : dernier investi enregistré
        if (this.data.suiviPEA && this.data.suiviPEA.length > 0) {
            const last = [...this.data.suiviPEA].sort((a,b) => new Date(b.date) - new Date(a.date))[0];
            document.getElementById('bs-pea-inv').value = last.investi || '';
            // bs-pea-val reste vide
        }
        this._bsPEAUpdateGain();
        document.getElementById('bs-pea-overlay').classList.add('open');
        document.body.style.overflow = 'hidden';
    },

    closeBsPEA() {
        this._vpBsClose('bs-pea-overlay');
        document.body.style.overflow = '';
    },

    _bsPEAUpdateGain() {
        const val = parseFloat(document.getElementById('bs-pea-val')?.value) || 0;
        const inv = parseFloat(document.getElementById('bs-pea-inv')?.value) || 0;
        const gain = val - inv;
        const fmt = n => n.toLocaleString('fr-FR', {minimumFractionDigits:2}) + ' €';
        const dispVal  = document.getElementById('bs-pea-disp-val');
        const dispInv  = document.getElementById('bs-pea-disp-inv');
        const dispGain = document.getElementById('bs-pea-disp-gain');
        if (dispVal)  dispVal.textContent  = val  ? fmt(val)  : '— €';
        if (dispInv)  dispInv.textContent  = inv  ? fmt(inv)  : '— €';
        if (dispGain) {
            if (!val && !inv) { dispGain.textContent = '—'; dispGain.style.color = 'var(--text-tertiary)'; }
            else {
                const perf = inv ? ((gain/inv)*100).toFixed(1) : '0';
                dispGain.textContent = (gain >= 0 ? '+' : '') + fmt(gain) + ' (' + (gain >= 0 ? '+' : '') + perf + '%)';
                dispGain.style.color = gain >= 0 ? 'var(--success)' : 'var(--danger)';
            }
        }
    },

    saveBsPEA() {
        const date   = document.getElementById('bs-pea-date').value;
        const valeur = parseFloat(document.getElementById('bs-pea-val').value);
        const investi = parseFloat(document.getElementById('bs-pea-inv').value);
        const note   = document.getElementById('bs-pea-note').value;
        if (!valeur || !investi) { this.notify('Remplir Valeur et Investi', 'error'); return; }
        const gain = valeur - investi;
        const perf = ((gain / investi) * 100).toFixed(2);
        this.data.suiviPEA.push({ id: crypto.randomUUID(), date, valeur, investi, gainPerte: gain, performance: perf, note });

        document.getElementById('pea-date').value = date;
        document.getElementById('pea-val').value  = valeur;
        document.getElementById('pea-inv').value  = investi;
        document.getElementById('pea-note').value = note;
        this.save();
        this.afficherPEA();
        this.refreshStatsPEA();
        this.refreshCharts();
        this.closeBsPEA();
        this.notify('PEA enregistré', 'success');
    },

    _bsPEAImport(event) {

        const orig = document.getElementById('pea-file');
        if (orig && event.target.files[0]) {
            const dt = new DataTransfer();
            dt.items.add(event.target.files[0]);
            orig.files = dt.files;
            orig.dispatchEvent(new Event('change'));
        }
        this.closeBsPEA();
    },

    showModal(title, message, callback) {
        document.getElementById('confirmTitle').textContent = title;
        document.getElementById('confirmBody').textContent = message;
        document.getElementById('confirmModal').classList.add('active');
        const vpO = document.getElementById('vp-global-overlay');
        if (vpO) { vpO.classList.add('vp-active'); requestAnimationFrame(() => vpO.classList.add('vp-visible')); }
        this.confirmCallback = callback;
    },

    closeModal() {
        document.getElementById('confirmModal').classList.remove('active');
        if (!document.querySelector('.modal.active')) {
            const vpO = document.getElementById('vp-global-overlay');
            if (vpO) { vpO.classList.remove('vp-visible'); setTimeout(() => vpO.classList.remove('vp-active'), 260); }
        }
        this.confirmCallback = null;
    },

    confirmAction() {
        if (this.confirmCallback) {
            this.confirmCallback();
            this.confirmCallback = null;
        }
        this.closeModal();
    },

    showInputModal(title, label1, label2, callback) {
        document.getElementById('inputTitle').textContent = title;
        document.getElementById('inputLabel').textContent = label1;
        document.getElementById('inputField').value = '';
        document.getElementById('inputField').placeholder = '';

        if (label2) {
            document.getElementById('inputField2Container').style.display = 'block';
            document.getElementById('inputLabel2').textContent = label2;
            document.getElementById('inputField2').value = '';
        } else {
            document.getElementById('inputField2Container').style.display = 'none';
        }

        document.getElementById('inputModal').classList.add('active');
        const vpO = document.getElementById('vp-global-overlay');
        if (vpO) { vpO.classList.add('vp-active'); requestAnimationFrame(() => vpO.classList.add('vp-visible')); }
        this.inputCallback = callback;

        setTimeout(() => document.getElementById('inputField').focus(), 100);
    },

    closeInputModal() {
        document.getElementById('inputModal').classList.remove('active');
        if (!document.querySelector('.modal.active')) {
            const vpO = document.getElementById('vp-global-overlay');
            if (vpO) { vpO.classList.remove('vp-visible'); setTimeout(() => vpO.classList.remove('vp-active'), 260); }
        }
        this.inputCallback = null;
    },

    submitInput() {
        const val1 = document.getElementById('inputField').value.trim();
        const val2 = document.getElementById('inputField2').value.trim();

        if (this.inputCallback) {
            this.inputCallback(val1, val2);
        }
        this.closeInputModal();
    },

    openAddCategoryModal() {
        this.showInputModal(
            'Nouvelle catégorie',
            'Nom de la catégorie',
            'Budget mensuel (€)',
            (nom, budget) => {
                if (!nom || nom === '') return;
                const nomUpper = nom.toUpperCase();
                if (this.data.budgets[nomUpper]) {
                    this.notify('Cette catégorie existe déjà', 'error');
                    return;
                }
                const budgetNum = parseFloat(budget);
                if (isNaN(budgetNum) || budgetNum < 0) return;

                this.data.budgets[nomUpper] = budgetNum;
                this.save();
                this.updateBudgetsUI();
                this.updateCategoriesSelects();

                this.refreshStatsDepenses();
                this.refreshDashboard();
                this.notify('Catégorie ajoutée', 'success');
            }
        );
    },

    openAddCompteModal() {
        this.showInputModal(
            'Nouveau compte',
            'Nom du compte',
            null,
            (nom) => {
                if (!nom || nom === '') return;
                if (this.data.comptes.includes(nom)) {
                    this.notify('Ce compte existe déjà', 'error');
                    return;
                }
                this.data.comptes.push(nom);
                this.save();
                this.updateComptesUI();
                this.notify('Compte ajouté', 'success');
            }
        );
    },

    setZoom(level) {
        const scales = { 80: 0.80, 90: 0.90, 100: 1.00, 110: 1.10 };
        const scale = scales[level] || 1;
        const wrapper = document.getElementById('zoom-wrapper');
        if (wrapper) {

            wrapper.style.transform = '';
            wrapper.style.transformOrigin = '';
            wrapper.style.width = '';
            document.body.style.overflowX = '';

            if (this._zoomRAF) cancelAnimationFrame(this._zoomRAF);
            if (!this._zoomCurrent) this._zoomCurrent = parseFloat(wrapper.style.zoom) || 1;
            if (!this._zoomVelocity) this._zoomVelocity = 0;
            this._zoomTarget = scale;

            const stiffness = 0.038;
            const damping = 0.72;
            let lastTime = null;
            const animate = (timestamp) => {
                if (!lastTime) lastTime = timestamp;
                const dt = Math.min((timestamp - lastTime) / (1000 / 60), 4);
                lastTime = timestamp;
                for (let i = 0; i < dt * 2; i++) {
                    const force = (this._zoomTarget - this._zoomCurrent) * stiffness;
                    this._zoomVelocity = (this._zoomVelocity + force) * damping + force * 0.3;
                    this._zoomCurrent += this._zoomVelocity;
                }
                wrapper.style.zoom = this._zoomCurrent;
                const settled = Math.abs(this._zoomTarget - this._zoomCurrent) < 0.0003 && Math.abs(this._zoomVelocity) < 0.0001;
                if (settled) {
                    this._zoomCurrent = this._zoomTarget;
                    this._zoomVelocity = 0;
                    wrapper.style.zoom = this._zoomTarget;
                    this._zoomRAF = null;
                    return;
                }
                this._zoomRAF = requestAnimationFrame(animate);
            };
            this._zoomRAF = requestAnimationFrame(animate);
        }
        this.data.parametres.zoom = level;
        this.save();
        document.querySelectorAll('.zoom-btn').forEach(btn => {
            btn.style.background = '';
            btn.style.color = '';
        });
        const activeBtn = document.getElementById('zoom-' + level);
        if (activeBtn) {
            activeBtn.style.background = 'linear-gradient(135deg, var(--accent-gradient-start), var(--accent-gradient-end))';
            activeBtn.style.color = 'white';
        }
    },

    applyTheme() {
        const darkThemes = [];
        const theme = this.data.parametres.theme || 'light';
        if (theme === 'auto') {
            const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
            document.body.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
        } else {
            document.body.setAttribute('data-theme', theme);
        }

        setTimeout(() => { this.refreshCharts(); this._refreshAllChartColorBtns(); this.applyAllTabCards(); }, 150);
    },

    /* ── Emoji helper centralisé ─────────────────────────────────────────── */
    _getCatEmoji(cat) {
        if (!cat) return '📦';
        // 1. Emoji défini manuellement par l'utilisateur
        if (this.data.catEmojis?.[cat]) return this.data.catEmojis[cat];
        // 2. Emoji en préfixe du nom de catégorie
        const match = cat.match(/^\p{Emoji}/u);
        if (match) return match[0];
        // 3. Map par correspondance de mot-clé
        const MAP = {
            'ALIMENTATION':'🛒','COURSES':'🛒','MANGER':'🛒','RESTAURANT':'🍽️','RESTAURANTS':'🍽️',
            'LOGEMENT':'🏠','LOYER':'🏠','LOYERS':'🏠','TRANSPORT':'🚗','CARBU':'⛽','CARBURANT':'⛽',
            'LOISIR':'🎮','LOISIRS':'🎮','SANTÉ':'💊','SANTE':'💊','ÉPARGNE':'💎','EPARGNE':'💎',
            'INVESTISSEMENT':'📈','HABILLEMENT':'👔','VETEMENT':'👗','VÊTEMENT':'👗',
            'VOYAGES':'✈️','VOYAGE':'✈️','SPORT':'🏋️','EDUCATION':'📚','HIGH-TECH':'💻',
            'ABONNEMENT':'📱','ABONNEMENTS':'📱','BAR':'🍺','CIGARETTE':'🚬','TABAC':'🚬',
            'AUTRE':'📦','AUTRES':'📦','DIVERS':'📦','SHOPPING':'🛍️','FACTURE':'📄',
        };
        const up = cat.toUpperCase();
        for (const k of Object.keys(MAP)) if (up.includes(k)) return MAP[k];
        return '📦';
    },

    setCatEmoji(cat, emoji) {
        if (!this.data.catEmojis) this.data.catEmojis = {};
        if (emoji) this.data.catEmojis[cat] = emoji;
        else delete this.data.catEmojis[cat];
        this.save();
        this.updateBudgetsUI();
        this._refreshBudgetHeroAndCats();
    },

    /* ── Détail d'une catégorie : ses dépenses du mois, modifiables ── */
    openCatDetail(cat) {
        this._catDetailCat = cat;
        document.getElementById('modal-all-cats')?.classList.remove('open');
        this._renderCatDetail();
        document.getElementById('modal-cat-detail')?.classList.add('open');
        document.getElementById('budget-modal-overlay')?.classList.add('open');
        document.body.style.overflow = 'hidden';
    },

    closeCatDetail() {
        this._catDetailCat = null;
        document.getElementById('modal-cat-detail')?.classList.remove('open');
        const anyOpen = ['modal-budget-comp','modal-budget-regle','modal-budget-rec','modal-budget-cashflow','modal-budget-analyse','budget-hist-complet-wrap','modal-all-cats']
            .some(mid => document.getElementById(mid)?.classList.contains('open'));
        if (!anyOpen) {
            document.getElementById('budget-modal-overlay')?.classList.remove('open');
            document.body.style.overflow = '';
        }
    },

    _renderCatDetail() {
        const cat = this._catDetailCat;
        const list = document.getElementById('cat-detail-list');
        if (!cat || !list) return;
        const d = this._budgetMonthDate();
        const moisStr = this._jourLocal(d).slice(0, 7);
        const deps = this.data.depenses
            .filter(x => x.categorie === cat && (x.date || '').startsWith(moisStr))
            .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        const total = deps.reduce((sum, x) => sum + x.montant, 0);
        const budget = this.data.budgets[cat] || 0;
        const moisLabel = d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
        document.getElementById('cat-detail-icon').textContent = this._getCatEmoji(cat);
        document.getElementById('cat-detail-title').textContent = cat;
        document.getElementById('cat-detail-sub').textContent = moisLabel + ' · ' + this.formatCurrency(total)
            + (budget > 0 ? ' / ' + this.formatCurrency(budget) + (total > budget ? ' · ' + this.formatCurrency(total - budget) + ' de dépassement' : '') : '')
            + ' · ' + deps.length + ' dépense' + (deps.length > 1 ? 's' : '');
        if (!deps.length) {
            list.innerHTML = '<div class="empty-state" style="padding:1.5rem"><div class="empty-state-icon">📭</div><div>Aucune dépense dans cette catégorie ce mois-ci</div></div>';
            return;
        }
        const MOIS = ['jan','fév','mars','avr','mai','juin','juil','août','sep','oct','nov','déc'];
        list.innerHTML = '<div class="cd-hint">Touche une dépense pour la modifier</div>' + deps.map(x => {
            const dt = new Date(x.date);
            return `<div class="budget-tx-card budget-tx-card--edit" onclick="app.ouvrirEditDepense('${this._esc(String(x.id))}')">
                <div class="budget-tx-info"><div class="budget-tx-name">${this._esc(x.note || cat)}</div></div>
                <div class="budget-tx-date">${dt.getDate()} ${MOIS[dt.getMonth()]}</div>
                <div class="budget-tx-amount">−${this.formatCurrency(x.montant)}</div>
            </div>`;
        }).join('');
    },

    openAllCatsModal() {
        this._renderAllCatsModal();
        document.getElementById('modal-all-cats')?.classList.add('open');
        document.getElementById('budget-modal-overlay')?.classList.add('open');
        document.body.style.overflow = 'hidden';
    },

    closeAllCatsModal() {
        document.getElementById('modal-all-cats')?.classList.remove('open');
        const anyOpen = ['modal-budget-comp','modal-budget-regle','modal-budget-rec','modal-budget-cashflow','modal-budget-analyse','budget-hist-complet-wrap','modal-all-cats']
            .some(mid => document.getElementById(mid)?.classList.contains('open'));
        if (!anyOpen) {
            document.getElementById('budget-modal-overlay')?.classList.remove('open');
            document.body.style.overflow = '';
        }
    },

    _renderAllCatsModal() {
        const container = document.getElementById('all-cats-grid');
        const subtitle  = document.getElementById('all-cats-subtitle');
        if (!container) return;
        const d = this._budgetMonthDate();
        const y = d.getFullYear(), m = d.getMonth();
        const depMois = this.data.depenses.filter(dep => {
            const dt = new Date(dep.date);
            return dt.getFullYear() === y && dt.getMonth() === m;
        });
        const bycat = {};
        depMois.forEach(dep => { bycat[dep.categorie] = (bycat[dep.categorie] || 0) + dep.montant; });
        const allCats = new Set([...Object.keys(this.data.budgets), ...Object.keys(bycat)]);
        const catData = Array.from(allCats)
            .map(cat => ({ cat, spent: bycat[cat] || 0, budget: this.data.budgets[cat] || 0 }))
            .filter(c => c.cat in this.data.budgets || c.spent > 0)
            .sort((a, b) => b.spent - a.spent);
        const totalSpent = catData.reduce((s, c) => s + c.spent, 0);
        if (subtitle) subtitle.textContent = catData.length + ' catégorie' + (catData.length > 1 ? 's' : '') + ' · ' + this.formatCurrency(totalSpent) + ' dépensés';
        if (catData.length === 0) {
            container.innerHTML = '<div class="empty-state"><div class="empty-state-icon">📂</div><div>Aucune catégorie active</div></div>';
            return;
        }
        const getBar = pct => pct >= 100 ? 'linear-gradient(90deg,#f44336,#e57373)' : pct >= 80 ? 'linear-gradient(90deg,#ff9800,#ffb74d)' : 'linear-gradient(90deg,var(--accent-gradient-start),var(--accent-gradient-end))';
        const getBadge = pct => pct >= 100 ? 'danger' : pct >= 80 ? 'warn' : 'ok';
        container.innerHTML = catData.map(({ cat, spent, budget }) => {
            const pct = budget > 0 ? Math.round(spent / budget * 100) : (spent > 0 ? 100 : 0);
            const fillPct = budget > 0 ? Math.min(spent / budget * 100, 100) : (spent > 0 ? 100 : 0);
            const emoji = this._getCatEmoji(cat);
            const catName = cat.replace(/^\p{Emoji}\s*/u, '') || cat;
            return `<div class="budget-cat-card budget-cat-card--click" onclick="app.openCatDetail(decodeURIComponent('${encodeURIComponent(cat)}'))">
                <div class="budget-cat-top">
                    <div class="budget-cat-left">
                        <div class="budget-cat-icon">${emoji}</div>
                        <div class="budget-cat-text"><div class="budget-cat-name">${this._esc(catName)}</div><div class="budget-cat-amounts">${this.formatCurrency(spent)} / ${this.formatCurrency(budget)}</div></div>
                    </div>
                    <span class="cat-pct-badge ${getBadge(pct)}">${pct}%</span>
                </div>
                <div class="budget-cat-progress"><div class="budget-cat-progress-fill" style="width:${fillPct}%;background:${getBar(pct)}"></div></div>
            </div>`;
        }).join('');
    },

    // Argument JS sûr pour un nom de catégorie dans un onclick
    _jsCat(cat) {
        return "decodeURIComponent('" + encodeURIComponent(cat).replace(/'/g, '%27') + "')";
    },

    // Dépense moyenne par catégorie sur les 12 derniers mois complets où tu as saisi des dépenses
    // (moins s'il n'y a pas encore 12 mois d'historique)
    _moyennesCategories(nMois = 12) {
        const now = new Date();
        const mois = [];
        for (let i = 1; i <= nMois; i++) mois.push(this._jourLocal(new Date(now.getFullYear(), now.getMonth() - i, 1)).slice(0, 7));
        const actifs = mois.filter(m => this.data.depenses.some(d => (d.date || '').startsWith(m)));
        const tot = {};
        this.data.depenses.forEach(d => {
            if (actifs.includes((d.date || '').slice(0, 7))) tot[d.categorie] = (tot[d.categorie] || 0) + d.montant;
        });
        const moy = {};
        Object.keys(tot).forEach(c => { moy[c] = tot[c] / actifs.length; });
        const revenus = actifs.length ? actifs.reduce((sum, m) => {
            const [y, mm] = m.split('-').map(Number);
            return sum + this.getRevenusMois(y, mm - 1).total;
        }, 0) / actifs.length : 0;
        return { moy, n: actifs.length, revenus };
    },

    _estCatEpargne(cat) {
        const catEp = this.data.categoriesEpargne || ['ÉPARGNE'];
        return catEp.some(e => cat.toUpperCase().includes(e.toUpperCase()));
    },

    _ligneBudgetInfo(cat, stats) {
        const b = this.data.budgets[cat] || 0;
        const m = stats.moy[cat] || 0;
        const eur = v => Math.round(v).toLocaleString('fr-FR') + ' €';
        if (!stats.n) return { bar: 0, col: 'var(--bg-secondary)', txt: 'Pas encore assez d\'historique', act: '' };
        const r = b ? m / b : (m ? 2 : 0);
        const col = r > 1 ? 'var(--danger)' : r > 0.85 ? 'var(--warning)' : 'var(--success)';
        const bar = b ? Math.min(100, m / b * 100) : (m ? 100 : 0);
        const txt = `dépensé en moyenne : <b style="color:${col}">${eur(m)}</b> / mois`;
        const sugg = Math.ceil(m / 10) * 10;
        let act;
        if (!m && b) act = '<span class="bc-ok">aucune dépense récente</span>';
        else if (Math.abs(sugg - b) >= 15) act = `<button class="bc-sugg" onclick="app._ajusterBudget(${this._jsCat(cat)}, ${sugg})">Ajuster à ${sugg} €</button>`;
        else act = '<span class="bc-ok">✓ réaliste</span>';
        return { bar, col, txt, act };
    },

    updateBudgetsUI() {
        const container = document.getElementById('budgets-container');
        if (!container) return;
        const stats = this._moyennesCategories();
        this._bcStats = stats;
        const eur = v => Math.round(v).toLocaleString('fr-FR') + ' €';
        const cats = Object.keys(this.data.budgets);
        const normales = cats.filter(c => !this._estCatEpargne(c));
        const epargnes = cats.filter(c => this._estCatEpargne(c));

        container.innerHTML = normales.map(cat => {
            const emoji = this.data.catEmojis?.[cat] || this._getCatEmoji(cat);
            const info = this._ligneBudgetInfo(cat, stats);
            const jc = this._jsCat(cat);
            return `
            <div class="bc-row" data-cat="${this._esc(cat)}">
                <div class="bc-top">
                    <button class="cat-emoji-btn bc-ico" data-cat="${this._esc(cat)}" title="Changer l'emoji" onclick="app.openEmojiPickerForCat(${jc}, this)">${emoji}</button>
                    <input type="text" class="bc-name" value="${this._esc(cat)}" title="Renommer"
                        onblur="app.renommerCategorie(${jc}, this.value)" onkeydown="if(event.key==='Enter') this.blur()">
                    <label class="bc-amt"><input type="number" inputmode="decimal" step="10" min="0" value="${this.data.budgets[cat]}"
                        onchange="app.updateBudget(${jc}, this.value)" onkeydown="if(event.key==='Enter') this.blur()"><span>€</span></label>
                    <button class="bc-more" title="Plus d'options" onclick="this.closest('.bc-row').classList.toggle('open')">⋯</button>
                </div>
                <div class="bc-mid">
                    <div class="bc-stat"><div class="bc-bar"><i style="width:${info.bar}%;background:${info.col}"></i></div>
                        <div class="bc-txt">${info.txt}</div></div>
                    <div class="bc-act">${info.act}</div>
                </div>
                <div class="bc-actions">
                    <button onclick="app.toggleCategorieEpargne(${jc}, true)">💰 Marquer comme épargne</button>
                    <button class="danger" onclick="app.supprimerCategorieBudget(${jc})">🗑 Supprimer</button>
                </div>
            </div>`;
        }).join('') + epargnes.map(cat => {
            const emoji = this.data.catEmojis?.[cat] || this._getCatEmoji(cat);
            const jc = this._jsCat(cat);
            const m = stats.moy[cat] || 0;
            return `
            <div class="bc-row" data-cat="${this._esc(cat)}">
                <div class="bc-top">
                    <button class="cat-emoji-btn bc-ico" data-cat="${this._esc(cat)}" title="Changer l'emoji" onclick="app.openEmojiPickerForCat(${jc}, this)">${emoji}</button>
                    <input type="text" class="bc-name" value="${this._esc(cat)}" title="Renommer"
                        onblur="app.renommerCategorie(${jc}, this.value)" onkeydown="if(event.key==='Enter') this.blur()">
                    <span class="bc-ep">💰 Épargne · hors budget${m ? ' · ' + eur(m) + ' / mois' : ''}</span>
                    <button class="bc-more" title="Plus d'options" onclick="this.closest('.bc-row').classList.toggle('open')">⋯</button>
                </div>
                <div class="bc-actions">
                    <button onclick="app.toggleCategorieEpargne(${jc}, false)">↩ Ce n'est plus de l'épargne</button>
                    <button class="danger" onclick="app.supprimerCategorieBudget(${jc})">🗑 Supprimer</button>
                </div>
            </div>`;
        }).join('');
        this._renderBcSummary();
    },

    _renderBcSummary() {
        const el = document.getElementById('bc-summary');
        if (!el) return;
        const stats = this._bcStats || this._moyennesCategories();
        const eur = v => Math.round(v).toLocaleString('fr-FR') + ' €';
        const normales = Object.keys(this.data.budgets).filter(c => !this._estCatEpargne(c));
        const totalBudget = normales.reduce((s, c) => s + (this.data.budgets[c] || 0), 0);
        const totalMoy = Object.keys(stats.moy).filter(c => !this._estCatEpargne(c)).reduce((s, c) => s + stats.moy[c], 0);
        const col = !stats.n ? 'var(--text-tertiary)' : totalMoy > totalBudget * 1.02 ? 'var(--warning)' : 'var(--success)';
        el.innerHTML = `
            <div class="bc-sum-l"><div class="bc-lbl">Total des budgets</div><div class="bc-big">${eur(totalBudget)} <small>/ mois</small></div></div>
            <div class="bc-sum-r"><div class="bc-lbl">Tu dépenses en moyenne</div><div class="bc-big" style="color:${col}">${stats.n ? eur(totalMoy) : '—'}</div></div>
            <div class="bc-sum-note">${stats.n
                ? `Moyenne de tes ${stats.n} dernier${stats.n > 1 ? 's' : ''} mois complet${stats.n > 1 ? 's' : ''}${stats.revenus ? ' · revenus moyens ' + eur(stats.revenus) : ''}`
                : 'Les moyennes apparaîtront après ton premier mois complet'}</div>`;
    },

    _ajusterBudget(cat, valeur) {
        this.data.budgets[cat] = valeur;
        this.save();
        this.updateBudgetsUI();
        this.refreshStatsDepenses();
        this._refreshBudgetHeroAndCats?.();
        this.notify(`${cat} : budget réglé à ${valeur} €`, 'success');
    },

    terminerCategories() { this.closeBudgetsModal(); },

    toggleCategorieEpargne(cat, checked) {
        if (!this.data.categoriesEpargne) this.data.categoriesEpargne = [];
        if (checked) {
            if (!this.data.categoriesEpargne.some(e => cat.toUpperCase().includes(e.toUpperCase())))
                this.data.categoriesEpargne.push(cat);

            this.data.budgets[cat] = 0;
        } else {
            this.data.categoriesEpargne = this.data.categoriesEpargne.filter(e => !cat.toUpperCase().includes(e.toUpperCase()));
        }
        this.save();
        this.updateBudgetsUI();
        this.refreshStatsDepenses();
        this.notify(checked ? `"${cat}" marquée comme épargne ✓` : `"${cat}" retirée de l'épargne`, 'success');
    },

    updateBudget(cat, value) {
        this.data.budgets[cat] = parseFloat(value) || 0;
        this.save();
        this.updateBudgetTotal();
        this.refreshStatsDepenses();
        this._refreshBudgetHeroAndCats?.();
        const row = [...document.querySelectorAll('#budgets-container .bc-row')].find(r => r.dataset.cat === cat);
        if (row && this._bcStats) {
            const info = this._ligneBudgetInfo(cat, this._bcStats);
            const bar = row.querySelector('.bc-bar i'); if (bar) { bar.style.width = info.bar + '%'; bar.style.background = info.col; }
            const txt = row.querySelector('.bc-txt'); if (txt) txt.innerHTML = info.txt;
            const act = row.querySelector('.bc-act'); if (act) act.innerHTML = info.act;
        }
        this._renderBcSummary();
    },

    renommerCategorie(ancien, nouveau) {
        nouveau = nouveau.trim();
        if (!nouveau || nouveau === ancien) return;
        if (this.data.budgets[nouveau] !== undefined) {
            this.notify('Cette catégorie existe déjà !', 'error');
            this.updateBudgetsUI();
            return;
        }

        // Reconstruire l'objet en remplaçant la clé à sa position d'origine
        const nouvelObjet = {};
        Object.keys(this.data.budgets).forEach(k => {
            nouvelObjet[k === ancien ? nouveau : k] = this.data.budgets[k];
        });
        this.data.budgets = nouvelObjet;

        this.data.depenses.forEach(d => {
            if (d.categorie === ancien) d.categorie = nouveau;
        });
        this.save();
        this.updateBudgetsUI();
        this.updateCategoriesSelects();
        this.afficherDepenses();
        this.notify('Catégorie renommée en "' + nouveau + '"', 'success');
    },

    updateBudgetTotal() {
        const total = Object.values(this.data.budgets).reduce((sum, v) => sum + v, 0);
        const el = document.getElementById('budget-total-alloue');
        if (el) el.textContent = this.formatCurrency(total);
    },

    supprimerCategorieBudget(cat) {
        this.showModal(
            'Supprimer la catégorie',
            'Voulez-vous vraiment supprimer la catégorie "' + cat + '" ? Les dépenses existantes de cette catégorie seront conservées.',
            () => {
                delete this.data.budgets[cat];
                this.save();
                this.updateBudgetsUI();
                this.updateCategoriesSelects();
                this.notify('Catégorie supprimée', 'success');
            }
        );
    },

    updateCategoriesSelects() {
        const cats = Object.keys(this.data.budgets).sort();
        const exclus = this.data.categoriesEpargne || ['ÉPARGNE'];
        const catsHorsEpargne = cats.filter(c => !exclus.some(e => c.toUpperCase().includes(e.toUpperCase())));
        const depCat = document.getElementById('dep-cat');
        const analyseCat = document.getElementById('analyse-categorie');

        if (depCat) depCat.innerHTML = cats.map(c => `<option value="${c}">${c}</option>`).join('');
        if (analyseCat) analyseCat.innerHTML = '<option value="toutes">Toutes</option>' +
            catsHorsEpargne.map(c => `<option value="${c}">${c}</option>`).join('');

        const pillsContainer = document.getElementById('dep-pills');
        if (pillsContainer && cats.length > 0) {
            const currentVal = depCat ? depCat.value : cats[0];
            pillsContainer.innerHTML = cats.map(c => `
                <button type="button" class="dep-pill${c === currentVal ? ' active' : ''}" onclick="app._selectDepCat('${c.replace(/'/g,"\\'")}', this)">
                    ${c}
                </button>`).join('');
        }

        const histCat = document.getElementById('hist-filter-cat');
        if (histCat) {
            const current = histCat.value;
            histCat.innerHTML = '<option value="">Toutes</option>' + cats.map(c => `<option value="${c}">${c}</option>`).join('');
            if (cats.includes(current)) histCat.value = current;
        }

        const importPreview = document.getElementById('import-preview');
        if (importPreview && importPreview.style.display !== 'none') {
            const opts = cats.map(c => `<option value="${c}">${c}</option>`).join('');
            importPreview.querySelectorAll('select[data-import-cat]').forEach(sel => {
                const current = sel.value;
                sel.innerHTML = opts;

                if (cats.includes(current)) sel.value = current;
            });
        }
    },

    updateComptesUI() {
        const container = document.getElementById('comptes-patrimoine-container');
        const liquides = this.data.comptesLiquides || [];
        container.innerHTML = this.data.comptes.map(compte => {
            const isLiquide = liquides.includes(compte);
            return `
            <div class="budget-item" style="align-items:center;gap:.75rem">
                <input type="text" class="form-input" value="${compte}"
                       onchange="app.renommerCompte('${compte}', this.value)"
                       style="flex:1;min-width:0">
                <label title="Compter comme épargne liquide (fonds d'urgence)" style="display:flex;align-items:center;gap:.35rem;cursor:pointer;flex-shrink:0;font-size:.72rem;color:var(--text-secondary);white-space:nowrap;user-select:none">
                    <input type="checkbox" ${isLiquide ? 'checked' : ''} onchange="app.toggleCompteLiquide('${compte}', this.checked)" style="accent-color:var(--accent-primary);width:15px;height:15px;cursor:pointer">
                    🛡️
                </label>
                <button class="btn btn-small btn-secondary" onclick="app.supprimerCompte('${compte}')">✕</button>
            </div>`;
        }).join('') +
        `<div style="margin-top:.75rem;padding:.6rem .75rem;background:var(--bg-secondary);border-radius:10px;font-size:.7rem;color:var(--text-tertiary);line-height:1.5">
            🛡️ = comptes inclus dans le calcul du <strong>fonds d'urgence</strong><br>
            <span style="color:var(--accent-primary);font-weight:600">${liquides.length > 0 ? liquides.join(', ') : 'Aucun sélectionné'}</span>
         </div>`;
        this.updatePatInputs();
        this.updatePatTableHeaders();
    },

    toggleCompteLiquide(compte, checked) {
        if (!this.data.comptesLiquides) this.data.comptesLiquides = [];
        if (checked) {
            if (!this.data.comptesLiquides.includes(compte))
                this.data.comptesLiquides.push(compte);
        } else {
            this.data.comptesLiquides = this.data.comptesLiquides.filter(c => c !== compte);
        }
        this.save();
        this.updateComptesUI();
        this.refreshStatsPatrimoine();
        this.refreshAlertes();
    },

    renommerCompte(ancien, nouveau) {
        if (!nouveau || nouveau.trim() === '') return;
        const index = this.data.comptes.indexOf(ancien);
        if (index === -1) return;
        this.data.comptes[index] = nouveau;
        this.data.patrimoine.forEach(p => {
            if (p[ancien] !== undefined) {
                p[nouveau] = p[ancien];
                delete p[ancien];
            }
        });
        this.save();
        this.updateComptesUI();
        this.afficherPatrimoine();
    },

    supprimerCompte(compte) {
        this.showModal(
            'Supprimer le compte',
            'Voulez-vous vraiment supprimer le compte "' + compte + '" ?',
            () => {
                this.data.comptes = this.data.comptes.filter(c => c !== compte);
                this.data.patrimoine.forEach(p => delete p[compte]);
                this.save();
                this.updateComptesUI();
                this.afficherPatrimoine();
                this.notify('Compte supprimé', 'success');
            }
        );
    },

    // ─── POINTAGE BANCAIRE ──────────────────────────────────────────────────

    openAddComptePointage(id) {
        const overlay = document.getElementById('bs-pointage-overlay');
        const title   = document.getElementById('bs-pointage-title');
        const editId  = document.getElementById('bs-pointage-edit-id');
        const nom     = document.getElementById('bs-pointage-nom');
        const type    = document.getElementById('bs-pointage-type');
        const solde   = document.getElementById('bs-pointage-solde');
        const date    = document.getElementById('bs-pointage-date');
        if (id) {
            const c = (this.data.comptesPointage || []).find(c => c.id === id);
            if (!c) return;
            title.textContent = 'Modifier le compte';
            editId.value  = c.id;
            nom.value     = c.nom;
            type.value    = c.type || 'courant';
            solde.value   = c.soldeInitial;
            date.value    = c.dateSoldeInitial;
        } else {
            title.textContent = 'Ajouter un compte';
            editId.value  = '';
            nom.value     = '';
            type.value    = 'courant';
            solde.value   = '';
            date.value    = app._jourLocal();
        }
        overlay.classList.add('open');
    },

    closeAddComptePointage() {
        this._vpBsClose('bs-pointage-overlay');
    },

    saveComptePointage() {
        const nom   = document.getElementById('bs-pointage-nom').value.trim();
        const type  = document.getElementById('bs-pointage-type').value;
        const solde = parseFloat(document.getElementById('bs-pointage-solde').value);
        const date  = document.getElementById('bs-pointage-date').value;
        const editId = document.getElementById('bs-pointage-edit-id').value;
        if (!nom)           { this.notify('Nom requis', 'error'); return; }
        if (isNaN(solde))   { this.notify('Solde initial requis', 'error'); return; }
        if (!date)          { this.notify('Date requise', 'error'); return; }
        if (!this.data.comptesPointage) this.data.comptesPointage = [];
        if (editId) {
            const c = this.data.comptesPointage.find(c => c.id === editId);
            if (c) { c.nom = nom; c.type = type; c.soldeInitial = solde; c.dateSoldeInitial = date; }
        } else {
            this.data.comptesPointage.push({
                id: 'cp_' + crypto.randomUUID(),
                nom, type,
                soldeInitial: solde,
                dateSoldeInitial: date
            });
        }
        this.save();
        this.refreshPointage();
        this.closeAddComptePointage();
        this.notify(editId ? 'Compte modifié' : 'Compte ajouté', 'success');
        if (this._obOverlay && this._obOverlay.style.display === 'none') setTimeout(() => this._obAutoResume(true), 300);
    },

    supprimerComptePointage(id) {
        this.showModal('Supprimer ce compte', 'Toutes les liaisons de transactions seront perdues.', () => {
            this.data.comptesPointage = (this.data.comptesPointage || []).filter(c => String(c.id) !== String(id));
            this.data.depenses.forEach(d => { if (d.compteId && String(d.compteId) === String(id)) d.compteId = null; });
            this.data.revenus.forEach(r => { if (r.compteId && String(r.compteId) === String(id)) r.compteId = null; });
            this.save();
            this.refreshPointage();
            this.notify('Compte supprimé', 'success');
        });
    },

    _getMostUsedCompteId() {
        const comptes = this.data.comptesPointage || [];
        if (comptes.length === 0) return null;
        if (comptes.length === 1) return String(comptes[0].id);
        const counts = {};
        (this.data.depenses || []).forEach(d => { if (d.compteId) counts[String(d.compteId)] = (counts[String(d.compteId)] || 0) + 1; });
        (this.data.revenus  || []).forEach(r => { if (r.compteId) counts[String(r.compteId)] = (counts[String(r.compteId)] || 0) + 1; });
        let best = String(comptes[0].id), max = 0;
        comptes.forEach(c => { const n = counts[String(c.id)] || 0; if (n > max) { max = n; best = String(c.id); } });
        return best;
    },

    _calcSoldeCompte(compte) {
        const ref = new Date(compte.dateSoldeInitial + 'T00:00:00');
        const cid = String(compte.id);
        const deps = (this.data.depenses || [])
            .filter(d => d.compteId && String(d.compteId) === cid && new Date(d.date + 'T00:00:00') >= ref)
            .reduce((s, d) => s + d.montant, 0);
        const revs = (this.data.revenus || [])
            .filter(r => r.compteId && String(r.compteId) === cid && new Date(r.date + 'T00:00:00') >= ref)
            .reduce((s, r) => s + r.montant, 0);
        return compte.soldeInitial - deps + revs;
    },

    saisirSoldeReel(id) {
        const c = (this.data.comptesPointage || []).find(c => c.id === id);
        if (!c) return;
        const input = document.getElementById('pointage-solde-reel-' + id);
        const val = parseFloat(input?.value);
        if (isNaN(val)) { this.notify('Montant invalide', 'error'); return; }
        c.soldeReel = val;
        c.dateSoldeReel = app._jourLocal();
        this.save();
        this.refreshPointage();
        this.notify('Solde réel mis à jour', 'success');
    },

    refreshPointage() {
        const container = document.getElementById('pointage-container');
        const emptyEl   = document.getElementById('pointage-empty');
        const detail    = document.getElementById('vault-solde-detail');
        if (!container) return;
        const comptes = this.data.comptesPointage || [];

        // Afficher/masquer le total
        const totalWrap = document.getElementById('vault-solde-total-wrap');
        const totalEl   = document.getElementById('vault-solde-total');

        if (comptes.length === 0) {
            container.innerHTML = '';
            if (emptyEl) emptyEl.innerHTML = '<div style="text-align:center;padding:.65rem 0;color:var(--text-tertiary);font-size:.78rem;font-family:DM Mono,monospace">Aucun compte — cliquez sur "+ Compte"</div>';
            if (totalWrap) totalWrap.style.display = 'none';
            if (detail) detail.style.display = 'none';
            return;
        }
        if (emptyEl) emptyEl.innerHTML = '';

        // Calcul total
        const total = comptes.reduce((s, c) => s + this._calcSoldeCompte(c), 0);
        if (totalWrap) totalWrap.style.display = '';
        if (totalEl)   totalEl.textContent = total.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

        const typeIcon = { courant: '💳', épargne: '🏦', autre: '📁' };
        const chips = comptes.map(c => {
            const solde = this._calcSoldeCompte(c);
            const cid   = String(c.id);
            const nbTx  = (this.data.depenses || []).filter(d => d.compteId && String(d.compteId) === cid).length
                        + (this.data.revenus  || []).filter(r => r.compteId && String(r.compteId) === cid).length;
            const isNeg = solde < 0;
            return '<div class="vault-account-chip' + (isNeg ? ' vault-account-chip--neg' : '') + '">'
                 +   '<div class="vault-account-chip-name">'
                 +     '<span style="font-size:.85rem">' + (typeIcon[c.type] || '💳') + '</span>'
                 +     '<span>' + this._esc(c.nom) + '</span>'
                 +   '</div>'
                 +   '<div class="vault-account-chip-actions">'
                 +     '<button onclick="app.openAddComptePointage(\'' + c.id + '\')" class="vault-account-chip-btn" title="Modifier">✏️</button>'
                 +     '<button onclick="app.supprimerComptePointage(\'' + c.id + '\')" class="vault-account-chip-btn" title="Supprimer">✕</button>'
                 +   '</div>'
                 +   '<div class="vault-account-chip-amount">' + this.formatCurrency(solde) + '</div>'
                 +   '<div class="vault-account-chip-tx">' + nbTx + ' transaction' + (nbTx > 1 ? 's' : '') + '</div>'
                 + '</div>';
        }).join('');
        container.innerHTML = '<div class="vault-accounts-row">' + chips + '</div>';
    },


    toggleSoldeDetail() {
        const detail = document.getElementById('vault-solde-detail');
        const btn    = document.getElementById('vault-solde-toggle');
        if (!detail) return;
        const isOpen = detail.style.display !== 'none';
        detail.style.display = isOpen ? 'none' : '';
        if (btn) btn.classList.toggle('open', !isOpen);
    },

    updatePatInputs() {
        const container = document.getElementById('pat-inputs');
        container.innerHTML = this.data.comptes.map(compte => `
            <div class="form-group">
                <label class="form-label">${compte} (€)</label>
                <input type="number" class="form-input" id="pat-${compte.replace(/\s/g,'')}"
                       placeholder="0.00" step="0.01">
            </div>
        `).join('');
    },

    updatePatTableHeaders() {
        const th = document.getElementById('pat-table-headers');
        if (!th) return; // timeline remplace le tableau, cet élément n'existe plus
        th.outerHTML = this.data.comptes.map(c => `<th>${c}</th>`).join('') + '<th id="pat-table-headers" style="display:none"></th>';
    },

    _selectDepCat(cat, btn) {
        const depCat = document.getElementById('dep-cat');
        if (depCat) depCat.value = cat;
        document.querySelectorAll('#dep-pills .dep-pill').forEach(p => p.classList.remove('active'));
        if (btn) btn.classList.add('active');
    },
    _depMontantInput(input) {
        const underline = document.getElementById('dep-amount-underline');
        if (underline) underline.classList.toggle('active', input.value.length > 0);
    },
    ajouterDepense() {
        const cat = document.getElementById('dep-cat').value;
        const montant = parseFloat(document.getElementById('dep-montant').value);
        const date = document.getElementById('dep-date').value;
        const note = document.getElementById('dep-note').value;

        if (!montant || montant <= 0) {
            this.notify('Montant invalide', 'error');
            return;
        }

        this.data.depenses.push({
            id: crypto.randomUUID(),
            categorie: cat,
            montant: montant,
            date: date,
            note: note
        });

        this.save();
        this.afficherDepenses();
        this.refreshStatsDepenses();
        this.analyseDepenses();
        this.refreshCharts();
        this.refreshPointage();

        document.getElementById('dep-montant').value = '';
        const ul = document.getElementById('dep-amount-underline');
        if (ul) ul.classList.remove('active');
        document.getElementById('dep-note').value = '';
        this.notify('Dépense ajoutée', 'success');
    },

    setHistType(type) {
        this._histType = type;
        ['all','dep','rev'].forEach(t => {
            document.getElementById('hist-type-' + t)?.classList.toggle('active', t === type);
        });
        // Cacher filtre catégorie sur vue revenus
        const catWrap = document.getElementById('hist-filter-cat-wrap');
        if (catWrap) catWrap.style.display = type === 'rev' ? 'none' : '';
        this.afficherDepenses();
    },

    afficherDepenses() {
        const mobileContainer = document.getElementById('mobile-depenses-cards');
        const tableWrapper    = document.getElementById('depenses-table-wrapper');
        const btnShowMore     = document.getElementById('show-more-depenses');
        const filterCount     = document.getElementById('hist-filter-count');
        const subtitle        = document.getElementById('hist-subtitle');
        const type            = this._histType || 'all';

        // Peupler select catégories (dépenses seulement)
        const selCat = document.getElementById('hist-filter-cat');
        if (selCat && selCat.options.length <= 1) {
            const cats = [...new Set(this.data.depenses.map(d => d.categorie))].sort();
            cats.forEach(c => { const o = document.createElement('option'); o.value = c; o.textContent = c; selCat.appendChild(o); });
        }

        const filterMois = (document.getElementById('hist-filter-mois')?.value || '').trim();
        const filterCat  = (selCat?.value || '').trim();
        const filterNote = (document.getElementById('hist-filter-note')?.value || '').trim().toLowerCase();
        const sortAsc    = this._histSortAsc || false;

        // Construire liste unifiée
        const MONTHS_ABBR = ['jan','fév','mars','avr','mai','juin','juil','août','sep','oct','nov','déc'];
        let items = [];

        if (type !== 'rev') {
            this.data.depenses.forEach(d => items.push({
                id: d.id, date: d.date, label: d.note || '—',
                meta: d.categorie, montant: -d.montant, kind: 'dep',
                emoji: this._getCatEmoji(d.categorie),
                metaClean: d.categorie.replace(/^\p{Emoji}\s*/u, '') || d.categorie
            }));
        }
        if (type !== 'dep') {
            this.data.revenus.forEach(r => {
                const date = r.date || (r.mois ? r.mois + '-01' : null);
                if (!date) return;
                items.push({
                    id: r.id, date, label: r.note || r.type || 'Revenu',
                    meta: r.type || 'Revenu', montant: r.montant, kind: 'rev',
                    emoji: '💰', metaClean: r.type || 'Revenu'
                });
            });
        }

        // Trier
        items.sort((a, b) => sortAsc
            ? (a.date > b.date ? 1 : a.date < b.date ? -1 : 0)
            : (b.date > a.date ? 1 : b.date < a.date ? -1 : 0)
        );

        const totalAvant = items.length;

        // Filtres
        if (filterMois) items = items.filter(i => i.date?.startsWith(filterMois));
        if (filterCat && type !== 'rev')  items = items.filter(i => i.kind === 'rev' || i.meta === filterCat);
        if (filterNote) items = items.filter(i => i.label.toLowerCase().includes(filterNote) || i.meta.toLowerCase().includes(filterNote));

        const totalApres = items.length;
        const filtersActive = filterMois || filterCat || filterNote;

        if (filterCount) filterCount.textContent = filtersActive
            ? totalApres + ' résultat' + (totalApres > 1 ? 's' : '') + ' sur ' + totalAvant : '';

        // Subtitle
        const totalDep = items.filter(i => i.kind === 'dep').reduce((s, i) => s + Math.abs(i.montant), 0);
        const totalRev = items.filter(i => i.kind === 'rev').reduce((s, i) => s + i.montant, 0);
        if (subtitle) {
            if (type === 'dep') subtitle.textContent = totalApres + ' dépense' + (totalApres > 1 ? 's' : '') + ' · ' + this.formatCurrency(totalDep);
            else if (type === 'rev') subtitle.textContent = totalApres + ' revenu' + (totalApres > 1 ? 's' : '') + ' · ' + this.formatCurrency(totalRev);
            else subtitle.textContent = totalApres + ' transaction' + (totalApres > 1 ? 's' : '') + ' · solde ' + this.formatCurrency(totalRev - totalDep);
        }

        if (tableWrapper) tableWrapper.style.display = 'none';
        if (mobileContainer) mobileContainer.style.display = 'block';

        const limit   = this.showMoreState.depenses ? items.length : 20;
        const toShow  = items.slice(0, limit);

        if (items.length === 0) {
            const msg = filtersActive ? 'Aucun résultat' : type === 'rev' ? 'Aucun revenu enregistré' : 'Aucune dépense enregistrée';
            if (mobileContainer) mobileContainer.innerHTML = `<div class="v-empty"><div class="v-empty-title">${msg}</div></div>`;
            if (btnShowMore) btnShowMore.style.display = 'none';
            return;
        }

        // Grouper par date
        const groups = {};
        toShow.forEach(i => { if (!groups[i.date]) groups[i.date] = []; groups[i.date].push(i); });

        const fmt = dateStr => {
            if (!dateStr) return '—';
            const dt = new Date(dateStr + 'T00:00:00');
            const today = new Date(); today.setHours(0,0,0,0);
            const yesterday = new Date(today); yesterday.setDate(today.getDate()-1);
            if (dt.getTime() === today.getTime()) return "Aujourd'hui";
            if (dt.getTime() === yesterday.getTime()) return 'Hier';
            return dt.toLocaleDateString('fr-FR', {weekday:'short', day:'numeric', month:'short'});
        };

        if (mobileContainer) {
            mobileContainer.innerHTML = Object.entries(groups).map(([dateKey, grpItems]) => {
                const dt = new Date(dateKey + 'T00:00:00');
                const dateShort = dt.getDate() + ' ' + MONTHS_ABBR[dt.getMonth()];
                return `<div class="hist-date-group">
                    <div class="hist-date-label">
                        <span class="hist-date-text">${fmt(dateKey)}</span>
                        <div class="hist-date-line"></div>
                    </div>
                    ${grpItems.map(i => {
                        const isRev  = i.kind === 'rev';
                        const amtStr = (isRev ? '+' : '−') + this.formatCurrency(Math.abs(i.montant));
                        const amtCls = 'budget-tx-amount' + (isRev ? ' pos' : '');
                        const iconBg = isRev ? 'rgba(0,200,83,.12)' : 'var(--bg-secondary)';
                        const actions = `<button class="budget-tx-action-btn" onclick="event.stopPropagation();app.ouvrirEditTransaction('${isRev ? 'rev' : 'dep'}','${i.id}')" title="Modifier">✏️</button>
                               <button class="budget-tx-action-btn" onclick="event.stopPropagation();app.${isRev ? 'supprimerRevenu' : 'supprimerDepense'}('${i.id}')" title="Supprimer">✕</button>`;
                        return `<div class="budget-tx-card budget-tx-card--actions budget-tx-card--edit" onclick="app.ouvrirEditTransaction('${isRev ? 'rev' : 'dep'}','${i.id}')">
                            <div class="budget-tx-icon" style="background:${iconBg}">${app._esc(i.emoji)}</div>
                            <div class="budget-tx-info">
                                <div class="budget-tx-name">${app._esc(i.label)}</div>
                                <div class="budget-tx-meta">${i.metaClean}</div>
                            </div>
                            <div class="budget-tx-date">${dateShort}</div>
                            <div class="${amtCls}">${amtStr}</div>
                            <div class="budget-tx-actions">${actions}</div>
                        </div>`;
                    }).join('')}
                </div>`;
            }).join('');
        }

        if (btnShowMore) {
            if (items.length > 20) {
                btnShowMore.style.display = 'block';
                btnShowMore.textContent = this.showMoreState.depenses ? 'Afficher moins' : 'Afficher plus (' + (items.length - 20) + ' autres)';
            } else {
                btnShowMore.style.display = 'none';
            }
        }
    },

    toggleHistSort() {
        this._histSortAsc = !this._histSortAsc;
        const btn = document.getElementById('hist-sort-btn');
        if (btn) btn.textContent = this._histSortAsc ? '🕐 Ancien' : '🕐 Récent';
        this.afficherDepenses();
    },

    resetHistFilters() {
        const m = document.getElementById('hist-filter-mois');
        const c = document.getElementById('hist-filter-cat');
        const n = document.getElementById('hist-filter-note');
        if (m) m.value = '';
        if (c) c.value = '';
        if (n) n.value = '';
        this._histSortAsc = false;
        this._histType = 'all';
        ['all','dep','rev'].forEach(t => document.getElementById('hist-type-' + t)?.classList.toggle('active', t === 'all'));
        const catWrap = document.getElementById('hist-filter-cat-wrap');
        if (catWrap) catWrap.style.display = '';
        const btn = document.getElementById('hist-sort-btn');
        if (btn) btn.textContent = '🕐 Récent';
        this.afficherDepenses();
    },

    ouvrirEditTransaction(type, id) {
        if (type === 'rev') this.ouvrirEditRevenu(id);
        else this.ouvrirEditDepense(id);
    },

    ouvrirEditDepense(id) {
        const dep = this.data.depenses.find(d => String(d.id) === String(id));
        if (!dep) return;
        this._editRevId = null;

        // Nettoyer une éventuelle modale précédente
        document.getElementById('edit-dep-modal')?.remove();

        const cats = Object.keys(this.data.budgets).sort();
        // Catégorie supprimée depuis : la garder dans la liste pour ne pas la changer en silence
        if (dep.categorie && !cats.includes(dep.categorie)) cats.unshift(dep.categorie);
        const catsOpts = cats.map(c => `<option value="${app._esc(c)}" ${c === dep.categorie ? 'selected' : ''}>${app._esc(c)}</option>`).join('');
        const hasComptes = (this.data.comptesPointage || []).length > 0;
        const comptesOpts = (this.data.comptesPointage || []).map(c =>
            `<option value="${c.id}" ${String(c.id) === String(dep.compteId) ? 'selected' : ''}>${app._esc(c.nom)}</option>`
        ).join('');
        const compteHtml = hasComptes
            ? `<div class="form-group">
                <label class="form-label">Compte</label>
                <select class="form-select" id="edit-dep-compte">
                  <option value="">— Aucun —</option>${comptesOpts}
                </select>
               </div>`
            : '';

        const modal = document.createElement('div');
        modal.id = 'edit-dep-modal';
        modal.className = 'modal';
        modal.innerHTML = `
            <div class="modal-header">
              <h2 class="modal-title">✏️ Modifier la dépense</h2>
            </div>
            <div class="modal-body">
              <div class="form-group">
                <label class="form-label">Catégorie</label>
                <select class="form-select" id="edit-dep-cat">${catsOpts}</select>
              </div>
              <div class="form-group">
                <label class="form-label">Montant (€)</label>
                <input type="number" class="form-input" id="edit-dep-montant" value="${dep.montant}" step="0.01" min="0">
              </div>
              <div class="form-group">
                <label class="form-label">Date</label>
                <input type="date" class="form-input" id="edit-dep-date" value="${dep.date}">
              </div>
              <div class="form-group">
                <label class="form-label">Note</label>
                <input type="text" class="form-input" id="edit-dep-note" value="${this._esc(dep.note || '')}">
              </div>
              ${compteHtml}
            </div>
            <div class="modal-footer">
              <button class="vp-btn-save vp-btn-danger" onclick="app._fermerEditDepense();app.supprimerDepense('${dep.id}')">Supprimer</button>
              <button class="vp-btn-cancel" onclick="app._fermerEditDepense()">Annuler</button>
              <button class="vp-btn-save" onclick="app._sauvegarderEditDepense('${dep.id}')">Enregistrer</button>
            </div>`;
        document.body.appendChild(modal);
        modal.classList.add('active');

        // Utiliser vp-global-overlay (overlay réel du système VP)
        const vpOverlay = document.getElementById('vp-global-overlay');
        if (vpOverlay) {
            vpOverlay.classList.add('vp-active');
            requestAnimationFrame(() => vpOverlay.classList.add('vp-visible'));
            vpOverlay._editDepHandler = () => {
                if (this._vpMouseDownInside) return;
                this._fermerEditDepense();
            };
            vpOverlay.addEventListener('click', vpOverlay._editDepHandler);
        }
    },

    _fermerEditDepense() {
        const modal = document.getElementById('edit-dep-modal');
        if (modal) {
            // Retirer « active » tout de suite, sinon la fenêtre en cours de fermeture
            // compte encore comme ouverte et le voile reste affiché (clics bloqués)
            modal.classList.remove('active');
            modal.classList.add('closing');
            setTimeout(() => modal.remove(), 210);
        }
        const vpOverlay = document.getElementById('vp-global-overlay');
        if (vpOverlay && vpOverlay._editDepHandler) {
            vpOverlay.removeEventListener('click', vpOverlay._editDepHandler);
            delete vpOverlay._editDepHandler;
        }
        if (!document.querySelector('.modal.active')) {
            const o = document.getElementById('vp-global-overlay');
            if (o) { o.classList.remove('vp-visible'); setTimeout(() => o.classList.remove('vp-active'), 260); }
        }
    },

    _sauvegarderEditDepense(id) {
        const dep = this.data.depenses.find(d => String(d.id) === String(id));
        if (!dep) return;
        const cat     = document.getElementById('edit-dep-cat')?.value;
        const montant = parseFloat(document.getElementById('edit-dep-montant')?.value);
        const date    = document.getElementById('edit-dep-date')?.value;
        const note    = document.getElementById('edit-dep-note')?.value || '';
        const compteEl = document.getElementById('edit-dep-compte');
        if (!cat || isNaN(montant) || !date) { this.notify('Champs invalides', 'error'); return; }
        dep.categorie = cat;
        dep.montant   = montant;
        dep.date      = date;
        dep.note      = note;
        if (compteEl) dep.compteId = compteEl.value || null;
        this._fermerEditDepense();
        this.save();
        this._rafraichirApresTransaction();
        this.notify('Dépense modifiée', 'success');
    },

    _rafraichirApresTransaction() {
        this.refresh();
        this.updateBudgetsUI();
        this.refreshCharts();
        this._refreshBudgetHeroAndCats?.();
        if (this._catDetailCat && document.getElementById('modal-cat-detail')?.classList.contains('open')) this._renderCatDetail();
        this._anRafraichir?.();
    },

    ouvrirEditRevenu(id) {
        const rev = this.data.revenus.find(r => String(r.id) === String(id));
        if (!rev) return;
        document.getElementById('edit-dep-modal')?.remove();
        const types = ['Salaire', 'Prime', 'Locatif', 'Dividende', 'Remboursement', 'Autre'];
        if (rev.type && !types.includes(rev.type)) types.unshift(rev.type);
        const typeLabels = { Prime: 'Prime / Bonus', Locatif: 'Revenu locatif' };
        const typesOpts = types.map(t => `<option value="${app._esc(t)}" ${t === rev.type ? 'selected' : ''}>${app._esc(typeLabels[t] || t)}</option>`).join('');
        const comptes = this.data.comptesPointage || [];
        const compteHtml = comptes.length ? `<div class="form-group">
                <label class="form-label">Compte</label>
                <select class="form-select" id="edit-dep-compte"><option value="">— Aucun —</option>${
                    comptes.map(c => `<option value="${c.id}" ${String(c.id) === String(rev.compteId) ? 'selected' : ''}>${app._esc(c.nom)}</option>`).join('')
                }</select></div>` : '';
        const modal = document.createElement('div');
        modal.id = 'edit-dep-modal';
        modal.className = 'modal';
        modal.innerHTML = `
            <div class="modal-header"><h2 class="modal-title">✏️ Modifier le revenu</h2></div>
            <div class="modal-body">
              <div class="form-group"><label class="form-label">Type</label><select class="form-select" id="edit-rev-type">${typesOpts}</select></div>
              <div class="form-group"><label class="form-label">Montant (€)</label><input type="number" class="form-input" id="edit-dep-montant" value="${rev.montant}" step="0.01" min="0"></div>
              <div class="form-group"><label class="form-label">Date</label><input type="date" class="form-input" id="edit-dep-date" value="${app._esc(rev.date || '')}"></div>
              <div class="form-group"><label class="form-label">Note</label><input type="text" class="form-input" id="edit-dep-note" value="${app._esc(rev.note || '')}"></div>
              ${compteHtml}
            </div>
            <div class="modal-footer">
              <button class="vp-btn-save vp-btn-danger" onclick="app._fermerEditDepense();app.supprimerRevenu('${rev.id}')">Supprimer</button>
              <button class="vp-btn-cancel" onclick="app._fermerEditDepense()">Annuler</button>
              <button class="vp-btn-save" onclick="app._sauvegarderEditRevenu('${rev.id}')">Enregistrer</button>
            </div>`;
        document.body.appendChild(modal);
        modal.classList.add('active');
        const vpOverlay = document.getElementById('vp-global-overlay');
        if (vpOverlay) {
            vpOverlay.classList.add('vp-active');
            requestAnimationFrame(() => vpOverlay.classList.add('vp-visible'));
            vpOverlay._editDepHandler = () => {
                if (this._vpMouseDownInside) return;
                this._fermerEditDepense();
            };
            vpOverlay.addEventListener('click', vpOverlay._editDepHandler);
        }
    },

    _sauvegarderEditRevenu(id) {
        const rev = this.data.revenus.find(r => String(r.id) === String(id));
        if (!rev) return;
        const montant = parseFloat(document.getElementById('edit-dep-montant')?.value);
        const date    = document.getElementById('edit-dep-date')?.value;
        if (isNaN(montant) || montant <= 0 || !date) { this.notify('Champs invalides', 'error'); return; }
        rev.montant = montant;
        rev.date    = date;
        rev.mois    = date.slice(0, 7);
        rev.type    = document.getElementById('edit-rev-type')?.value || rev.type;
        rev.note    = document.getElementById('edit-dep-note')?.value || '';
        const compteEl = document.getElementById('edit-dep-compte');
        if (compteEl) rev.compteId = compteEl.value || null;
        this._fermerEditDepense();
        this.save();
        this._rafraichirApresTransaction();
        this.notify('Revenu modifié', 'success');
    },

    supprimerDepense(id) {
        this.showModal(
            'Supprimer la dépense',
            'Voulez-vous vraiment supprimer cette dépense ?',
            () => {
                this.data.depenses = this.data.depenses.filter(d => String(d.id) !== String(id));
                this.save();
                this._rafraichirApresTransaction();
                this.afficherDepenses();
                this.refreshStatsDepenses();
                this.analyseDepenses();
                this.refreshCharts();
                this.refreshPointage();
                this.notify('Dépense supprimée', 'success');
            }
        );
    },

    getRevenusMois(year, month) {
        const mois = year + '-' + String(month + 1).padStart(2, '0');
        const fromRevenus = this.data.revenus
            .filter(r => r.mois === mois)
            .reduce((s, r) => s + r.montant, 0);

        if (fromRevenus > 0) return { total: fromRevenus, source: 'reel' };
        const salaire = this.data.parametres.salaire || 0;
        return { total: salaire, source: salaire > 0 ? 'salaire' : 'inconnu' };
    },

    getDepEffectives(year, month) {
        const exclus = this.data.categoriesEpargne || ['ÉPARGNE'];
        return this.data.depenses.filter(d => {
            const date = new Date(d.date);
            if (date.getMonth() !== month || date.getFullYear() !== year) return false;
            return !exclus.some(e => d.categorie.toUpperCase().includes(e.toUpperCase()));
        }).reduce((s, d) => s + d.montant, 0);
    },

    toggleRevenusPanel() { this.openBsRevenus(); },

    openBsRevenus() {
        // Réinitialiser les champs
        const montant = document.getElementById('rev-montant');
        const note = document.getElementById('rev-note');
        const date = document.getElementById('rev-date');
        if (montant) montant.value = '';
        if (note) note.value = '';
        if (date) {
            const now = new Date();
            date.value = app._jourLocal(now);
        }
        // Peupler le select compte
        const compteGroup = document.getElementById('rev-compte-group');
        const compteSelect = document.getElementById('rev-compte');
        const comptes = this.data.comptesPointage || [];
        if (compteGroup && compteSelect) {
            if (comptes.length > 0) {
                const mostUsed = this._getMostUsedCompteId();
                const emptyOpt = comptes.length === 1 ? '' : '<option value="">— Aucun compte —</option>';
                compteSelect.innerHTML = emptyOpt +
                    comptes.map(c => `<option value="${c.id}" ${String(c.id) === mostUsed ? 'selected' : ''}>${app._esc(c.nom)}</option>`).join('');
                compteGroup.style.display = '';
            } else {
                compteGroup.style.display = 'none';
            }
        }
        const typeSel = document.getElementById('rev-type');
        if (typeSel) typeSel.value = 'Salaire';
        if (montant) montant.dataset.prefill = '';
        this._syncRevChips();
        this._prefillRevenu();
        this._renderRevRecents();
        // (l'historique complet des revenus est déjà mis à jour à l'enregistrement : inutile de le recalculer ici)
        // Ouvrir le bottom sheet
        const overlay = document.getElementById('bs-rev-overlay');
        if (overlay) overlay.classList.add('open');
        // Montant sélectionné : on tape directement le bon chiffre par-dessus
        if (montant) { montant.focus({ preventScroll: true }); montant.select?.(); }
    },

    _choisirTypeRevenu(type) {
        const sel = document.getElementById('rev-type');
        if (sel) sel.value = type;
        this._syncRevChips();
        this._prefillRevenu();
    },

    _syncRevChips() {
        const t = document.getElementById('rev-type')?.value;
        document.querySelectorAll('#rev-type-chips .qa-chip').forEach(c => c.classList.toggle('active', c.dataset.type === t));
    },

    _onRevKey(e) {
        if (e.key === 'Enter') { e.preventDefault(); this.ajouterRevenu(); }
    },

    _renderRevRecents() {
        const box = document.getElementById('rev-recents');
        if (!box) return;
        const recents = (this.data.revenus || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 4);
        this._revRecents = recents;
        const moisCourant = this._jourLocal().slice(0, 7);
        const recuMois = (this.data.revenus || []).filter(r => (r.mois || (r.date || '').slice(0, 7)) === moisCourant).reduce((s, r) => s + r.montant, 0);
        const nomMois = new Date().toLocaleDateString('fr-FR', { month: 'long' });
        if (!recents.length) { box.innerHTML = ''; return; }
        const court = d => d ? new Date(d + 'T00:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : '';
        box.innerHTML = `
            <div class="rr-head"><span class="qa-label" style="margin:0">Derniers revenus</span><span class="rr-mois">${nomMois} : ${this.formatCurrency(recuMois)} reçu${recuMois > 0 ? 's' : ''}</span></div>
            <div class="rr-list">${recents.map((r, i) => `
                <div class="rr-row">
                    <div class="rr-info"><b>${this._esc(r.type || 'Revenu')}</b> <span>${this._esc(r.note || '')}${r.note ? ' · ' : ''}${court(r.date)}</span></div>
                    <b class="rr-amt">+${this.formatCurrency(r.montant)}</b>
                    <button type="button" class="rr-re" title="Réutiliser" onclick="app._reutiliserRevenu(${i})">↺<span> Réutiliser</span></button>
                </div>`).join('')}</div>`;
    },

    _reutiliserRevenu(i) {
        const r = (this._revRecents || [])[i];
        if (!r) return;
        const sel = document.getElementById('rev-type');
        if (sel && [...sel.options].some(o => o.value === r.type)) sel.value = r.type;
        this._syncRevChips();
        const montant = document.getElementById('rev-montant');
        const note = document.getElementById('rev-note');
        if (montant) { montant.value = r.montant; montant.dataset.prefill = ''; }
        if (note) { note.value = r.note || ''; note.dataset.prefill = ''; }
        const hint = document.getElementById('rev-prefill-hint');
        if (hint) hint.textContent = '↺ repris de ton revenu du ' + new Date(r.date + 'T00:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
        montant?.focus({ preventScroll: true }); montant?.select?.();
    },

    // Pré-remplit avec le dernier revenu du même type (ex. dernier salaire), à corriger si besoin
    _prefillRevenu() {
        const montant = document.getElementById('rev-montant');
        const note = document.getElementById('rev-note');
        const hint = document.getElementById('rev-prefill-hint');
        const type = document.getElementById('rev-type')?.value;
        if (!montant) return;
        // Ne jamais écraser un montant tapé à la main
        if (montant.value && montant.dataset.prefill !== '1') return;
        const dernier = (this.data.revenus || [])
            .filter(r => r.type === type && r.montant > 0)
            .sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
        if (dernier) {
            montant.value = dernier.montant;
            montant.dataset.prefill = '1';
            if (note && (!note.value || note.dataset.prefill === '1')) { note.value = dernier.note || ''; note.dataset.prefill = '1'; }
            const quand = dernier.date ? new Date(dernier.date).toLocaleDateString('fr-FR', { month: 'long' }) : '';
            if (hint) hint.textContent = '↺ montant de ton dernier ' + (type === 'Salaire' ? 'salaire' : 'revenu « ' + type + ' »') + (quand ? ' (' + quand + ')' : '') + ' — corrige-le si besoin';
        } else {
            if (montant.dataset.prefill === '1') montant.value = '';
            montant.dataset.prefill = '';
            if (note && note.dataset.prefill === '1') { note.value = ''; note.dataset.prefill = ''; }
            if (hint) hint.textContent = '';
        }
        if (montant.dataset.prefill === '1') montant.select?.();
    },

    closeBsRevenus() {
        this._vpBsClose('bs-rev-overlay');
    },

    ajouterRevenu() {
        const montant = parseFloat(document.getElementById('rev-montant').value);
        const type    = document.getElementById('rev-type').value;
        const date    = document.getElementById('rev-date').value;
        const note    = document.getElementById('rev-note').value;
        const compteId = document.getElementById('rev-compte')?.value || null;
        if (!montant || montant <= 0) { this.notify('Montant invalide', 'error'); return; }
        if (!date) { this.notify('Date requise', 'error'); return; }
        const mois = date.substring(0, 7);
        this.data.revenus.push({ id: crypto.randomUUID(), date, mois, type, montant, note, compteId: compteId || null });
        this.save();
        this._refreshBudgetHeroAndCats?.();
        this.refreshRevenus();
        this.refreshDashboard();
        this.refreshPointage();
        document.getElementById('rev-montant').value = '';
        document.getElementById('rev-note').value = '';
        this.notify('Revenu enregistré', 'success');
        this.closeBsRevenus();
        if (this._obOverlay && this._obOverlay.style.display === 'none') setTimeout(() => this._obAutoResume(true), 300);
    },

    supprimerRevenu(id) {
        this.showModal('Supprimer ce revenu', 'Voulez-vous supprimer cette entrée ?', () => {
            this.data.revenus = this.data.revenus.filter(r => String(r.id) !== String(id));
            this.save();
            this._refreshBudgetHeroAndCats?.();
            this.refreshRevenus();
            this.refreshDashboard();
            this.refreshPointage();
            this.notify('Revenu supprimé', 'success');
        });
    },

    refreshRevenus() {
        const now   = new Date();
        const year  = now.getFullYear();
        const month = now.getMonth();
        const mois  = year + '-' + String(month + 1).padStart(2, '0');

        const { total: revenus, source } = this.getRevenusMois(year, month);
        const depEffectives = this.getDepEffectives(year, month);
        const cashflow  = revenus > 0 ? revenus - depEffectives : null;
        const tauxEp    = revenus > 0 ? ((revenus - depEffectives) / revenus) * 100 : null;

        const elTotal    = document.getElementById('rev-total');
        const elDep      = document.getElementById('rev-depenses');
        const elCash     = document.getElementById('rev-cashflow');
        const elTaux     = document.getElementById('rev-taux');
        if (elTotal) {
            elTotal.textContent = revenus > 0 ? this.formatCurrency(revenus) : '—';
            elTotal.style.color = source === 'reel' ? 'var(--success)' : 'var(--text-tertiary)';
        }
        if (elDep)  elDep.textContent  = this.formatCurrency(depEffectives);
        if (elCash) {
            elCash.textContent  = cashflow !== null ? (cashflow >= 0 ? '+' : '') + this.formatCurrency(cashflow) : '—';
            elCash.style.color  = cashflow === null ? 'var(--text-tertiary)' : cashflow >= 0 ? 'var(--success)' : 'var(--danger)';
        }
        if (elTaux) {
            elTaux.textContent  = tauxEp !== null ? tauxEp.toFixed(0) + ' %' : '—';
            elTaux.style.color  = tauxEp === null ? 'var(--text-tertiary)' : tauxEp >= 20 ? 'var(--success)' : tauxEp >= 10 ? 'var(--warning)' : 'var(--danger)';
        }

        const elDTaux = document.getElementById('d-taux-epargne');
        const elDTauxSub = document.getElementById('d-taux-epargne-sub');
        const taux12 = this.getTauxEpargne12Mois();
        if (elDTaux) {
            if (taux12) {
                elDTaux.textContent = taux12.taux.toFixed(0) + ' %';
                elDTaux.style.color = taux12.taux >= 20 ? '#b9f6ca' : taux12.taux >= 10 ? '#ffe082' : '#ffcdd2';
                if (elDTauxSub) elDTauxSub.textContent = 'moy. ' + taux12.nbMois + ' mois complets';
            } else {
                elDTaux.textContent = '—';
                elDTaux.style.color = '';
                if (elDTauxSub) elDTauxSub.textContent = 'saisir des revenus ou le salaire';
            }
        }

        const hist = document.getElementById('revenus-history');
        if (!hist) return;
        const revenus_mois = this.data.revenus
            .filter(r => r.mois === mois)
            .sort((a, b) => b.id - a.id);
        if (revenus_mois.length === 0) {
            hist.innerHTML = '';
            return;
        }
        hist.innerHTML = `<div style="margin-top:.5rem;font-family:DM Mono,monospace;font-size:.62rem;text-transform:uppercase;letter-spacing:.08em;color:var(--text-tertiary);margin-bottom:.5rem">Ce mois</div>` +
            revenus_mois.map(r => `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:.5rem .75rem;background:var(--bg-secondary);border-radius:10px;margin-bottom:.35rem">
                <div>
                    <span style="font-size:.7rem;background:rgba(0,200,83,.12);color:var(--success);padding:.15rem .5rem;border-radius:20px;font-weight:600;margin-right:.5rem">${r.type}</span>
                    <span style="font-size:.78rem;color:var(--text-secondary)">${app._esc(r.note || '')}</span>
                </div>
                <div style="display:flex;align-items:center;gap:.75rem">
                    <span style="font-family:'Outfit',sans-serif;font-size:.95rem;font-weight:700;color:var(--success)">+${this.formatCurrency(r.montant)}</span>
                    <button onclick="app.supprimerRevenu('${app._esc(String(r.id))}')" style="border:none;background:transparent;color:var(--text-tertiary);cursor:pointer;font-size:.75rem;padding:.1rem .3rem">✕</button>
                </div>
            </div>`).join('');
    },

    refreshStatsDepenses() {
        const now = new Date();
        const currentMonth = now.getMonth();
        const currentYear = now.getFullYear();
        const exclus = this.data.categoriesEpargne || ['ÉPARGNE'];

        const depensesMois = this.data.depenses.filter(d => {
            const date = new Date(d.date);
            return date.getMonth() === currentMonth && date.getFullYear() === currentYear;
        });

        const totalDepenses = depensesMois
            .filter(d => !exclus.some(e => d.categorie.toUpperCase().includes(e.toUpperCase())))
            .reduce((sum, d) => sum + d.montant, 0);

        const budgetTotal = Object.entries(this.data.budgets)
            .filter(([cat]) => !exclus.some(e => cat.toUpperCase().includes(e.toUpperCase())))
            .reduce((sum, [, v]) => sum + v, 0);
        const restant = budgetTotal - totalDepenses;
        const percent = budgetTotal > 0 ? (totalDepenses / budgetTotal) * 100 : 0;

        document.getElementById('s-depenses-mois').textContent = this.formatCurrency(totalDepenses);
        document.getElementById('s-budget-restant').textContent = this.formatCurrency(restant);
        document.getElementById('s-budget-total').textContent = this.formatCurrency(budgetTotal);

        const elDepDelta = document.getElementById('s-depenses-delta');
        const elBudDelta = document.getElementById('s-budget-delta');
        if (elDepDelta && budgetTotal > 0) {
            const pct = Math.round((totalDepenses / budgetTotal) * 100);
            const isOver = pct > 100;
            elDepDelta.className = 'stat-delta-pill ' + (isOver ? 'negative' : pct >= 80 ? 'negative' : 'positive');
            elDepDelta.textContent = (isOver ? '⚠ ' : '✓ ') + pct + '% du budget';
        }
        const catActives = Object.keys(this.data.budgets).filter(c => (this.data.budgets[c] || 0) > 0).length;
        if (elBudDelta) {
            elBudDelta.className = 'stat-delta-pill neutral';
            elBudDelta.textContent = catActives + ' catégorie' + (catActives > 1 ? 's' : '') + ' active' + (catActives > 1 ? 's' : '');
        }

        const progressBar = document.getElementById('s-progress-global');
        progressBar.style.width = Math.min(percent, 100) + '%';
        progressBar.className = 'progress-fill';
        if (percent >= 100) progressBar.classList.add('danger');
        else if (percent >= 80) progressBar.classList.add('warning');

        const depensesParCat = {};
        Object.keys(this.data.budgets).forEach(cat => {
            depensesParCat[cat] = depensesMois.filter(d => d.categorie === cat)
                .reduce((sum, d) => sum + d.montant, 0);
        });

        const container = document.getElementById('stats-categories');
        container.innerHTML = Object.keys(this.data.budgets).map(cat => {
            const depense = depensesParCat[cat] || 0;
            const budget = this.data.budgets[cat];
            const percent = budget > 0 ? (depense / budget) * 100 : 0;
            const classe = percent >= 100 ? 'danger' : '';
            const progressClasse = percent >= 100 ? 'danger' : percent >= 80 ? 'warning' : '';

            return `
                <div class="stat-card ${classe}">
                    <div class="stat-label">${cat}</div>
                    <div class="stat-value">${this.formatCurrency(depense)}</div>
                    <div style="font-size:0.875rem;color:var(--text-tertiary);margin-top:0.25rem">
                        Budget: ${this.formatCurrency(budget)}
                    </div>
                    <div class="progress-bar">
                        <div class="progress-fill ${progressClasse}" style="width:${Math.min(percent,100)}%"></div>
                    </div>
                    <div style="font-size:0.75rem;color:var(--text-tertiary);margin-top:0.25rem">
                        ${percent.toFixed(0)}% utilisé
                    </div>
                </div>
            `;
        }).join('');
        // Mise à jour du nouveau hero + cats budget
        this._refreshBudgetHeroAndCats();
    },

    toggleAnalyseFilters() {
        const periode = document.getElementById('analyse-periode').value;
        document.getElementById('filter-mois-choisi').style.display = periode === 'mois-choisi' ? 'block' : 'none';
        document.getElementById('filter-annee-choisie').style.display = periode === 'annee-choisie' ? 'block' : 'none';
        document.getElementById('filter-plage-debut').style.display = periode === 'plage' ? 'block' : 'none';
        document.getElementById('filter-plage-fin').style.display = periode === 'plage' ? 'block' : 'none';
        this.analyseDepenses();
    },

    analyseDepenses() {
        const periode = document.getElementById('analyse-periode').value;
        const categorie = document.getElementById('analyse-categorie').value;

        const exclus = this.data.categoriesEpargne || ['ÉPARGNE'];
        let depensesFiltrees = this.data.depenses.filter(
            d => !exclus.some(e => d.categorie.toUpperCase().includes(e.toUpperCase()))
        );
        const now = new Date();

        if (periode === 'mois') {
            depensesFiltrees = depensesFiltrees.filter(d => {
                const date = new Date(d.date);
                return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
            });
        } else if (periode === 'mois-choisi') {
            const mois = document.getElementById('analyse-mois').value;
            if (mois) {
                const [year, month] = mois.split('-');
                depensesFiltrees = depensesFiltrees.filter(d => {
                    const date = new Date(d.date);
                    return date.getMonth() === parseInt(month) - 1 && date.getFullYear() === parseInt(year);
                });
            }
        } else if (periode === 'annee') {
            depensesFiltrees = depensesFiltrees.filter(d => {
                const date = new Date(d.date);
                return date.getFullYear() === now.getFullYear();
            });
        } else if (periode === 'annee-choisie') {
            const annee = parseInt(document.getElementById('analyse-annee').value);
            if (annee) {
                depensesFiltrees = depensesFiltrees.filter(d => {
                    const date = new Date(d.date);
                    return date.getFullYear() === annee;
                });
            }
        } else if (periode === 'plage') {
            const debut = document.getElementById('analyse-debut').value;
            const fin = document.getElementById('analyse-fin').value;
            if (debut && fin) {
                depensesFiltrees = depensesFiltrees.filter(d => d.date >= debut && d.date <= fin);
            }
        }

        if (categorie !== 'toutes') {
            // Double sécurité : si la catégorie choisie est épargne, on vide
            const estEpargne = exclus.some(e => categorie.toUpperCase().includes(e.toUpperCase()));
            if (estEpargne) {
                depensesFiltrees = [];
            } else {
                depensesFiltrees = depensesFiltrees.filter(d => d.categorie === categorie);
            }
        }

        const total = depensesFiltrees.reduce((sum, d) => sum + d.montant, 0);
        const parCat = {};
        depensesFiltrees.forEach(d => {
            parCat[d.categorie] = (parCat[d.categorie] || 0) + d.montant;
        });

        let html = `<div style="margin-top:1.5rem">`;
        html += `<h3 style="margin-bottom:1rem">Résultats de l'analyse</h3>`;

        if (periode === 'annee' || periode === 'annee-choisie' || periode === 'plage') {

            let nbMois = 12;
            if (periode === 'plage') {
                const debut = document.getElementById('analyse-debut').value;
                const fin = document.getElementById('analyse-fin').value;
                if (debut && fin) {
                    const d1 = new Date(debut), d2 = new Date(fin);
                    nbMois = Math.max(1, (d2.getFullYear() - d1.getFullYear()) * 12 + (d2.getMonth() - d1.getMonth()) + 1);
                }
            }

            html += `<div class="grid grid-2">`;
            html += `<div class="stat-card"><div class="stat-label">Total dépensé</div><div class="stat-value">${this.formatCurrency(total)}</div></div>`;
            html += `<div class="stat-card"><div class="stat-label">Moyenne / mois</div><div class="stat-value accent">${this.formatCurrency(total / nbMois)}</div></div>`;
            html += `</div>`;

            html += `<h4 style="margin-top:1.5rem;margin-bottom:1rem">Détail par catégorie</h4>`;
            html += `<div class="table-container"><table class="table"><thead><tr><th>Catégorie</th><th>Total</th><th>Moy./mois</th><th>% du total</th></tr></thead><tbody>`;
            Object.keys(parCat).sort((a,b) => parCat[b]-parCat[a]).forEach(cat => {
                const pct = total > 0 ? (parCat[cat]/total*100).toFixed(1) : 0;
                html += `<tr>
                    <td>${cat}</td>
                    <td>${this.formatCurrency(parCat[cat])}</td>
                    <td style="font-weight:700;color:var(--accent-primary)">${this.formatCurrency(parCat[cat] / nbMois)}</td>
                    <td><div style="display:flex;align-items:center;gap:0.5rem">
                        <div style="flex:1;height:6px;background:var(--bg-secondary);border-radius:3px;min-width:60px">
                            <div style="width:${pct}%;height:100%;background:linear-gradient(90deg,var(--accent-gradient-start),var(--accent-gradient-end));border-radius:3px"></div>
                        </div>
                        <span style="font-family:DM Mono,monospace;font-size:0.75rem;min-width:38px">${pct}%</span>
                    </div></td>
                </tr>`;
            });
            html += `</tbody></table></div>`;
        } else {
            html += `<div class="grid grid-2">`;
            html += `<div class="stat-card"><div class="stat-label">Total dépensé</div><div class="stat-value">${this.formatCurrency(total)}</div></div>`;
            html += `<div class="stat-card"><div class="stat-label">Nombre de dépenses</div><div class="stat-value">${depensesFiltrees.length}</div></div>`;
            html += `</div>`;

            if (categorie !== 'toutes') {

                const sorted = [...depensesFiltrees].sort((a, b) => new Date(b.date) - new Date(a.date));
                html += `
                <div style="margin-top:1.5rem">
                    <h4 style="margin-bottom:1rem;display:flex;align-items:center;gap:0.5rem">
                        📋 Transactions <span class="category-tag">${categorie}</span>
                        <span style="font-size:0.85rem;font-weight:400;color:var(--text-tertiary);margin-left:auto">${sorted.length} transaction${sorted.length > 1 ? 's' : ''}</span>
                    </h4>
                    <div class="table-container">
                        <table class="table">
                            <thead><tr><th>Date</th><th>Montant</th><th>Note</th><th></th></tr></thead>
                            <tbody>
                                ${sorted.map(d => `
                                <tr>
                                    <td>${new Date(d.date).toLocaleDateString('fr-FR', {day:'2-digit', month:'short', year:'numeric'})}</td>
                                    <td style="font-weight:700;background:linear-gradient(135deg,var(--accent-gradient-start),var(--accent-gradient-end));-webkit-background-clip:text;-webkit-text-fill-color:transparent">
                                        ${this.formatCurrency(d.montant)}
                                    </td>
                                    <td style="color:var(--text-secondary)">${app._esc(d.note || '—')}</td>
                                    <td><button class="btn btn-small btn-secondary" onclick="app.supprimerDepense('${d.id}')">✕</button></td>
                                </tr>`).join('')}
                            </tbody>
                        </table>
                    </div>
                    <div style="margin-top:1rem;padding:1rem;background:var(--bg-secondary);border-radius:12px;display:flex;justify-content:space-between;align-items:center;border:1px solid var(--border-color)">
                        <span style="font-weight:600;color:var(--text-secondary)">TOTAL ${categorie.toUpperCase()}</span>
                        <span style="font-size:1.5rem;font-weight:700;background:linear-gradient(135deg,var(--accent-gradient-start),var(--accent-gradient-end));-webkit-background-clip:text;-webkit-text-fill-color:transparent">
                            ${this.formatCurrency(total)}
                        </span>
                    </div>
                </div>`;
            } else {
                html += `<h4 style="margin-top:1.5rem;margin-bottom:0.75rem;font-size:0.9rem;color:var(--text-secondary)">Détail par catégorie <span style="font-size:0.7rem;font-family:DM Mono,monospace;opacity:0.6">— clique sur une ligne pour voir les transactions</span></h4>`;
                const catsSorted = Object.keys(parCat).sort((a,b) => parCat[b] - parCat[a]);
                html += `<div id="cat-accordion" style="display:flex;flex-direction:column;gap:0.5rem">`;
                catsSorted.forEach(cat => {
                    const montant = parCat[cat];
                    const pct = total > 0 ? (montant / total * 100).toFixed(1) : 0;
                    const txCat = depensesFiltrees.filter(d => d.categorie === cat).sort((a,b) => new Date(b.date) - new Date(a.date));
                    const txRows = txCat.map(d => `
                        <div style="display:flex;align-items:center;gap:1rem;padding:0.5rem 0.75rem;border-radius:8px;background:var(--bg-secondary);margin-bottom:4px">
                            <span style="font-family:DM Mono,monospace;font-size:0.7rem;color:var(--text-tertiary);min-width:80px">${new Date(d.date).toLocaleDateString('fr-FR',{day:'2-digit',month:'short'})}</span>
                            <span style="font-size:0.82rem;flex:1;color:var(--text-secondary)">${app._esc(d.note || '—')}</span>
                            <span style="font-family:DM Mono,monospace;font-size:0.82rem;font-weight:600;color:var(--text-primary)">${this.formatCurrency(d.montant)}</span>
                            <button onclick="app.ouvrirEditDepense('${d.id}')" style="background:none;border:none;cursor:pointer;color:var(--text-tertiary);font-size:0.82rem;padding:0 0.25rem" title="Modifier">✏️</button>
                            <button onclick="app.supprimerDepense('${d.id}')" style="background:none;border:none;cursor:pointer;color:var(--text-tertiary);font-size:0.75rem;padding:0 0.25rem" title="Supprimer">✕</button>
                        </div>`).join('');
                    html += `
                    <div class="cat-row" style="border-radius:14px;background:var(--bg-card);border:1px solid var(--border-color);overflow:hidden;box-shadow:4px 4px 8px var(--shadow-light),-4px -4px 8px var(--shadow-dark)">
                        <div onclick="app._toggleCatDetail(this)" style="display:flex;align-items:center;gap:1rem;padding:0.85rem 1rem;cursor:pointer;user-select:none">
                            <span class="category-tag" style="min-width:fit-content">${cat}</span>
                            <div style="flex:1;height:6px;background:var(--bg-secondary);border-radius:100px;overflow:hidden;box-shadow:inset 2px 2px 4px var(--shadow-light)">
                                <div style="width:${pct}%;height:100%;background:linear-gradient(90deg,var(--accent-gradient-start),var(--accent-gradient-end));border-radius:100px;transition:width 0.4s ease"></div>
                            </div>
                            <span style="font-family:DM Mono,monospace;font-size:0.82rem;font-weight:600;color:var(--text-primary);min-width:70px;text-align:right">${this.formatCurrency(montant)}</span>
                            <span style="font-family:DM Mono,monospace;font-size:0.72rem;color:var(--text-tertiary);min-width:36px;text-align:right">${pct}%</span>
                            <span class="cat-chevron" style="font-size:0.75rem;color:var(--text-tertiary);transition:transform 0.25s;margin-left:0.25rem">▶</span>
                        </div>
                        <div class="cat-detail" style="display:none;padding:0 1rem 0.75rem">
                            ${txRows}
                            <div style="display:flex;justify-content:space-between;align-items:center;padding:0.6rem 0.75rem;margin-top:4px;border-top:1px solid var(--border-color)">
                                <span style="font-family:DM Mono,monospace;font-size:0.68rem;text-transform:uppercase;letter-spacing:0.06em;color:var(--text-tertiary)">${txCat.length} transaction${txCat.length > 1 ? 's' : ''}</span>
                                <span style="font-family:'Outfit',sans-serif;font-size:1rem;font-weight:700;background:linear-gradient(135deg,var(--accent-gradient-start),var(--accent-gradient-end));-webkit-background-clip:text;-webkit-text-fill-color:transparent">${this.formatCurrency(montant)}</span>
                            </div>
                        </div>
                    </div>`;
                });
                html += `</div>`;
            }
        }

        html += `</div>`;
        document.getElementById('analyse-results').innerHTML = html;
    },

    _toggleCatDetail(headerEl) {
        const row = headerEl.closest('.cat-row');
        const detail = row.querySelector('.cat-detail');
        const chevron = row.querySelector('.cat-chevron');
        const isOpen = detail.style.display !== 'none';

        document.querySelectorAll('.cat-detail').forEach(d => { d.style.display = 'none'; });
        document.querySelectorAll('.cat-chevron').forEach(c => { c.style.transform = ''; });
        if (!isOpen) {
            detail.style.display = 'block';
            chevron.style.transform = 'rotate(90deg)';
        }
    },

    switchPEAMode(mode) {
        document.querySelectorAll('.card-tab').forEach(t => t.classList.remove('active'));
        event.target.classList.add('active');
        document.getElementById('pea-manuel').style.display = mode === 'manuel' ? 'block' : 'none';
        document.getElementById('pea-import').style.display = mode === 'import' ? 'block' : 'none';
    },

    ajouterPEA() {
        const date = document.getElementById('pea-date').value;
        const valeur = parseFloat(document.getElementById('pea-val').value);
        const investi = parseFloat(document.getElementById('pea-inv').value);
        const note = document.getElementById('pea-note').value;

        if (!valeur || !investi) {
            this.notify('Remplir tous les champs', 'error');
            return;
        }

        const gain = valeur - investi;
        const perf = ((gain / investi) * 100).toFixed(2);

        this.data.suiviPEA.push({
            id: crypto.randomUUID(),
            date: date,
            valeur: valeur,
            investi: investi,
            gainPerte: gain,
            performance: perf,
            note: note
        });

        this.save();
        this.afficherPEA();
        this.refreshStatsPEA();
        this.refreshCharts();

        document.getElementById('pea-val').value = '';
        document.getElementById('pea-inv').value = '';
        document.getElementById('pea-note').value = '';
        this.notify('PEA enregistré', 'success');
    },

    afficherPEA() {
        const isMobile = window.innerWidth <= 768;
        const tbody = document.getElementById('table-pea');
        const mobileContainer = document.getElementById('mobile-pea-cards');
        const tableWrapper = document.getElementById('pea-table-wrapper');
        const btnShowMore = document.getElementById('show-more-pea');
        const historique = [...this.data.suiviPEA].sort((a, b) => new Date(b.date) - new Date(a.date));

        if (isMobile) {
            if (tableWrapper) tableWrapper.style.display = 'none';
            if (mobileContainer) mobileContainer.style.display = 'flex';
        } else {
            if (tableWrapper) tableWrapper.style.display = '';
            if (mobileContainer) mobileContainer.style.display = 'none';
        }

        if (historique.length === 0) {
            const _illuPea = (this._emptyIllus||{}).pea||'';
        const emptyHtml = `<div class="v-empty">${_illuPea}<div class="v-empty-title">Aucune entrée PEA</div><p class="v-empty-desc">Commence par renseigner la valeur et le montant investi dans ton PEA.</p></div>`;
            if (isMobile && mobileContainer) mobileContainer.innerHTML = emptyHtml;
            else if (tbody) tbody.innerHTML = `<tr><td colspan="6" style="padding:0"><div class="v-empty" style="padding:2rem 1rem">${(this._emptyIllus||{}).pea||''}<div class="v-empty-title">Aucune entrée PEA</div><p class="v-empty-desc">Commence par renseigner la valeur et le montant investi.</p></div></td></tr>`;
            if (btnShowMore) btnShowMore.style.display = 'none';
            return;
        }

        const limit = this.showMoreState.pea ? historique.length : 15;
        const toShow = historique.slice(0, limit);

        if (isMobile && mobileContainer) {
            mobileContainer.innerHTML = toShow.map(s => `
                <div class="mobile-dep-card" style="border-color:${s.gainPerte >= 0 ? 'var(--success)' : 'var(--danger)'}">
                    <div class="mdc-top">
                        <span class="mdc-cat">📈 PEA</span>
                        <span class="mdc-amount">${this.formatCurrency(s.valeur)}</span>
                    </div>
                    <div class="mdc-note" style="color:${s.gainPerte >= 0 ? 'var(--success)' : 'var(--danger)'};font-weight:600">
                        ${s.gainPerte >= 0 ? '+' : ''}${this.formatCurrency(s.gainPerte)} (${s.performance}%) · Investi : ${this.formatCurrency(s.investi)}
                    </div>
                    ${s.note ? `<div class="mdc-note">${app._esc(s.note)}</div>` : ''}
                    <div class="mdc-bottom">
                        <span class="mdc-date">${new Date(s.date).toLocaleDateString('fr-FR')}</span>
                        <div class="mdc-actions">
                            <button class="mdc-btn mdc-btn-edit" onclick="app.modifierNote('pea', '${s.id}')">✏️ Note</button>
                            <button class="mdc-btn mdc-btn-del" onclick="app.supprimerPEA('${s.id}')">🗑 Suppr.</button>
                        </div>
                    </div>
                </div>
            `).join('');
        } else if (tbody) {
            tbody.innerHTML = toShow.map(s => `
                <tr>
                    <td>${new Date(s.date).toLocaleDateString('fr-FR')}</td>
                    <td>${this.formatCurrency(s.valeur)}</td>
                    <td>${this.formatCurrency(s.investi)}</td>
                    <td class="${s.gainPerte >= 0 ? 'stat-change positive' : 'stat-change negative'}">
                        ${s.gainPerte >= 0 ? '+' : ''}${this.formatCurrency(s.gainPerte)} (${s.performance}%)
                    </td>
                    <td>
                        ${app._esc(s.note || '—')}
                        <button class="btn btn-small btn-secondary" onclick="app.modifierNote('pea', '${s.id}')" style="margin-left:0.5rem" title="Modifier la note">✏️</button>
                    </td>
                    <td><button class="btn btn-small btn-secondary" onclick="app.supprimerPEA('${s.id}')">✕</button></td>
                </tr>
            `).join('');
        }

        if (btnShowMore) {
            if (historique.length > 15) {
                btnShowMore.style.display = 'block';
                btnShowMore.textContent = this.showMoreState.pea ? 'Afficher moins' : 'Afficher plus (' + (historique.length - 15) + ' autres)';
            } else {
                btnShowMore.style.display = 'none';
            }
        }
    },

    supprimerPEA(id) {
        this.showModal(
            'Supprimer l\'entrée PEA',
            'Voulez-vous vraiment supprimer cette entrée PEA ?',
            () => {
                this.data.suiviPEA = this.data.suiviPEA.filter(s => String(s.id) !== String(id));
                this.save();
                this.afficherPEA();
                this.refreshStatsPEA();
                this.refreshCharts();
                this.notify('Entrée supprimée', 'success');
            }
        );
    },

    refreshStatsPEA() {
        const setEl = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };

        if (this.data.suiviPEA.length === 0) {
            setEl('pea-valeur', this.formatCurrency(0));
            setEl('pea-investi', this.formatCurrency(0));
            const gainEl0 = document.getElementById('pea-gain');
            if (gainEl0) { gainEl0.textContent = this.formatCurrency(0); gainEl0.className = 'pea-hs-val'; }
            const perfEl0 = document.getElementById('pea-perf');
            if (perfEl0) { perfEl0.textContent = '0 %'; perfEl0.className = 'pea-hs-val'; }
            const badge0 = document.getElementById('pea-perf-badge');
            if (badge0) { badge0.textContent = '0 %'; badge0.className = 'pea-hero-badge'; }
            setEl('pea-plafond', '—');
            setEl('pea-hero-sync-label', '—');
            return;
        }

        const sorted = [...this.data.suiviPEA].sort((a, b) => new Date(b.date) - new Date(a.date));
        const dernier = sorted[0];
        const perf = parseFloat(dernier.performance) || 0;
        const gain = dernier.gainPerte || 0;

        setEl('pea-valeur', this.formatCurrency(dernier.valeur));
        setEl('pea-investi', this.formatCurrency(dernier.investi));

        const gainEl = document.getElementById('pea-gain');
        if (gainEl) {
            gainEl.textContent = (gain >= 0 ? '+' : '') + this.formatCurrency(gain);
            gainEl.className = 'pea-hs-val ' + (gain >= 0 ? 'pos' : 'neg');
        }

        const perfEl = document.getElementById('pea-perf');
        if (perfEl) {
            perfEl.textContent = (perf >= 0 ? '+' : '') + perf.toFixed(2) + ' %';
            perfEl.className = 'pea-hs-val ' + (perf >= 0 ? 'pos' : 'neg');
        }

        const badge = document.getElementById('pea-perf-badge');
        if (badge) {
            badge.textContent = (perf >= 0 ? '▲ +' : '▼ ') + Math.abs(perf).toFixed(2) + ' %';
            badge.className = 'pea-hero-badge ' + (perf >= 0 ? 'pos' : 'neg');
        }

        const plafondPct = dernier.investi ? ((dernier.investi / 150000) * 100).toFixed(1) + ' %' : '—';
        setEl('pea-plafond', plafondPct);
        setEl('pea-hero-sync-label', 'Mise à jour · ' + new Date(dernier.date).toLocaleDateString('fr-FR'));
    },

    /* ── Outils PEA : Projection · Investir ce mois-ci · Ma vraie performance ── */
    openPeaOutils() {
        this._blOuvrirModal('modal-pea-outils');
    },

    choisirOutilPea(outil) {
        this.closeBilanModal('modal-pea-outils');
        if (outil === 'investir') this._renderInvestir();
        else if (outil === 'perf') this._renderPerf();
        else { outil = 'projection'; this._renderProjection(); }
        this._blOuvrirModal('modal-outil-' + outil);
    },

    _po() {
        if (!this.data.peaOutils) this.data.peaOutils = {};
        return this.data.peaOutils;
    },
    _peaHisto() {
        return [...(this.data.suiviPEA || [])].filter(p => p.date).sort((a, b) => a.date.localeCompare(b.date));
    },
    _eur2(v) {
        return (Number(v) || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
    },
    _arrondiLisible(v) {
        const pas = Math.abs(v) >= 100000 ? 1000 : Math.abs(v) >= 10000 ? 100 : 10;
        return Math.round(v / pas) * pas;
    },

    _outilAide: {
        comparer: `
<p><b>À quoi ça sert :</b> savoir si tu as dépensé plus ou moins que d'habitude un mois donné, et dans quelles catégories.</p>
<ol>
  <li>Choisis le mois avec <b>‹ ›</b> (par défaut : le dernier mois complet).</li>
  <li>Choisis à quoi le comparer : <b>ta moyenne</b> des 12 mois d'avant (le plus parlant), le <b>mois d'avant</b>, ou <b>un autre mois</b>.</li>
</ol>
<p><b>Résultat :</b> l'écart total et une phrase qui dit d'où il vient. Les catégories sont triées par plus gros écart : vert = moins que d'habitude, rouge = plus.</p>
<p class="outil-aide-limite">Pour le mois en cours, la comparaison n'est pas finie : il reste des jours à dépenser. Les catégories marquées épargne ne sont pas comptées.</p>`,
        tendances: `
<p><b>À quoi ça sert :</b> repérer ce qui augmente ou baisse doucement, sans regarder mois par mois.</p>
<p><b>Comment :</b> pour chaque catégorie, la moyenne de tes <b>3 derniers mois complets</b> est comparée à celle des <b>mois d'avant</b> (jusqu'à 9). Un écart d'au moins 15 € et 20 % compte comme une hausse ou une baisse ; en dessous, c'est stable.</p>
<p><b>ⓘ Les notes :</b> Vault signale quand un écart vient surtout d'<b>une seule grosse dépense</b>, ou quand la même période de l'an dernier était aussi haute (<b>saisonnier</b> : il faut alors 2 ans d'historique).</p>
<p class="outil-aide-limite">Mini-graphiques : les 12 derniers mois complets, les 3 plus récents en violet. Il faut au moins 6 mois d'historique.</p>`,
        cashflow: `
<p><b>À quoi ça sert :</b> voir combien tu mets de côté chaque mois (revenus − dépenses) et si c'est régulier.</p>
<p><b>Le graphique :</b> une barre par mois. Vert = bon mois, orange = moins de 10 % de tes revenus gardés, rouge = tu as dépensé plus que tes revenus. La ligne pointillée est ta moyenne.</p>
<p><b>Les chiffres du haut</b> ne comptent que les mois complets : le mois en cours (en clair) n'est pas fini.</p>
<p><b>Le tableau</b> (à déplier) donne le détail. Clique un mois pour le comparer à ta moyenne.</p>
<p class="outil-aide-limite">Si aucun revenu n'est saisi pour un mois, ton salaire des paramètres est utilisé (marqué « est. »). Les virements vers l'épargne ne comptent pas comme des dépenses.</p>`,
        explorer: `
<p><b>À quoi ça sert :</b> fouiller tes dépenses sur la période de ton choix.</p>
<ol>
  <li>Choisis la <b>période</b> : ce mois, le mois dernier, 3 ou 12 mois complets, l'année, ou des dates précises.</li>
  <li>Tu vois le total, la moyenne et la répartition par catégorie.</li>
  <li><b>Clique une catégorie</b> : son évolution sur 12 mois face à ton budget, puis la liste de ses dépenses.</li>
  <li>La <b>recherche</b> trouve une dépense par son libellé ou sa catégorie (« kart », « airbnb »…), sans tenir compte des accents.</li>
</ol>
<p class="outil-aide-limite">Clique une dépense pour la modifier ou la supprimer : l'outil se met à jour tout seul.</p>`,
        projection: `
<p><b>À quoi ça sert :</b> voir ce que pourrait valoir ton PEA plus tard, ou combien verser chaque mois pour atteindre un montant.</p>
<p><b>« Combien j'aurai ? »</b></p>
<ol>
  <li>Choisis le point de départ : la valeur actuelle de ton PEA, ou zéro.</li>
  <li>Règle le <b>versement par mois</b>, le <b>rendement par an</b> et la <b>durée</b>. Le résultat se met à jour en direct.</li>
</ol>
<p>Tu obtiens une <b>fourchette</b> (rendement −2 et +2 points), ce que tu auras <b>versé</b> et ce que ça aura <b>rapporté</b>, et la valeur en <b>euros d'aujourd'hui</b> (corrigée de l'inflation).</p>
<p><b>« J'ai un objectif »</b> : choisis un de tes objectifs du Bilan ou un montant et une date. L'outil calcule le versement mensuel nécessaire.</p>
<p><b>Plafond :</b> on ne peut pas verser plus de 150 000 € sur un PEA. Si tu l'atteins pendant la durée choisie, les versements s'arrêtent dans le calcul.</p>
<p class="outil-aide-limite">Repère : 5 à 7 %/an pour un ETF monde sur le long terme, sans aucune garantie. Le calcul suppose un rendement identique chaque mois : la bourse monte et descend. Ni frais ni impôts ne sont comptés.</p>`,
        investir: `
<p><b>À quoi ça sert :</b> savoir quels ordres passer ce mois-ci avec ton budget, en respectant la répartition que tu as choisie.</p>
<ol>
  <li>Une seule fois : ajoute tes lignes (ETF ou actions) et la <b>part visée</b> de chacune en %. Le total doit faire 100 %.</li>
  <li>Chaque mois : indique ton <b>budget</b> et le <b>cours</b> du jour de chaque ligne.</li>
</ol>
<p><b>Répartir le budget :</b> le budget est partagé selon tes % et arrondi au nombre de parts entières (pas de fraction de part sur un PEA).</p>
<p><b>Rééquilibrer :</b> indique aussi ce que tu <b>détiens</b> déjà sur chaque ligne (en €). L'outil achète d'abord ce qui est en dessous de sa cible pour te rapprocher de ta répartition.</p>
<p><b>Réinvestir le reste :</b> s'il reste assez, l'outil ajoute des parts là où ça déséquilibre le moins.</p>
<p class="outil-aide-limite">Tout est enregistré automatiquement. Mets les cours juste avant de passer tes ordres : ils bougent dans la journée.</p>`,
        perf: `
<p><b>À quoi ça sert :</b> connaître le vrai rendement de ton PEA <b>par an</b>, calculé à partir de ton historique (onglet PEA → saisies).</p>
<p><b>Rendement par an :</b> il tient compte de la date de chaque versement. Un euro versé il y a un an a eu le temps de rapporter ; un euro versé le mois dernier, presque pas. C'est le chiffre à comparer avec un livret ou un autre placement (méthode du taux de rendement interne).</p>
<p><b>Plus-value totale :</b> ta valeur moins tout ce que tu as versé, en % de ces versements. Elle ne tient pas compte du temps, c'est pourquoi elle diffère du rendement par an.</p>
<p><b>Chaque mois :</b> ce que ton PEA a gagné ou perdu, versements retirés.</p>
<p><b>5 ans :</b> indique la date d'ouverture de ton PEA. Après 5 ans, tu peux retirer sans le fermer et tes gains ne paient plus d'impôt sur le revenu (les prélèvements sociaux restent dus).</p>
<p class="outil-aide-limite">Le calcul suppose que chaque hausse du « total investi » dans tes saisies est un versement. Sur moins de 3 ans, le rendement par an varie beaucoup d'une année à l'autre.</p>`
    },

    toggleOutilAide(outil) {
        const box = document.getElementById('outil-aide-' + outil);
        if (!box) return;
        if (!box.innerHTML.trim()) box.innerHTML = `<div class="outil-aide-titre">❓ Comment ça marche</div>${this._outilAide[outil] || ''}`;
        const open = box.classList.toggle('open');
        document.querySelectorAll(`[data-aide-for="${outil}"]`).forEach(b => b.classList.toggle('on', open));
        if (open) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    },

    _segHtml(options, actif, fn) {
        return `<div class="po-seg">${options.map(([v, l]) => `<button type="button" class="${v === actif ? 'on' : ''}" onclick="${fn}('${v}')">${l}</button>`).join('')}</div>`;
    },
    _sliderHtml(cle, label, val, min, max, pas, unite) {
        return `<div class="po-sl"><div class="po-sl-head"><label for="po-${cle}">${label}</label>
            <span class="po-sl-val"><input type="number" id="po-${cle}-n" value="${val}" min="${min}" step="${pas}" oninput="app._pjSet('${cle}',this.value,true)" onchange="app._pjSave()">${unite}</span></div>
            <input type="range" id="po-${cle}" min="${min}" max="${max}" step="${pas}" value="${Math.min(val, max)}" oninput="app._pjSet('${cle}',this.value)" onchange="app._pjSave()"></div>`;
    },

    /* ── 📈 Projection ── */
    _pjEtat() {
        const po = this._po();
        if (!po.projection) po.projection = { mode: 'combien', depart: 'pea', mensuel: 200, taux: 6, annees: 15, inflation: 2, objectif: '', cible: 10000, date: '' };
        return po.projection;
    },
    _pjSet(cle, val, depuisChamp) {
        const e = this._pjEtat();
        e[cle] = Math.max(0, parseFloat(val) || 0);
        const r = document.getElementById('po-' + cle), n = document.getElementById('po-' + cle + '-n');
        if (depuisChamp && r) r.value = Math.min(e[cle], +r.max);
        if (!depuisChamp && n) n.value = e[cle];
        this._pjResultats();
    },
    _pjSave() { this.save(); },
    _pjChoix(cle, val) {
        const e = this._pjEtat();
        e[cle] = val;
        if (cle === 'objectif' && val) {
            const o = (this.data.objectifs || []).find(x => String(x.id) === val);
            if (o) { e.cible = o.cible; e.date = o.dateTarget || e.date; }
        }
        this.save();
        this._renderProjection();
    },
    _pjDepart() {
        const e = this._pjEtat();
        const dernier = this._peaHisto().pop();
        if (e.depart === 'pea' && dernier) return { valeur: dernier.valeur, verse: dernier.investi || 0 };
        return { valeur: 0, verse: 0 };
    },
    // Valeur après n mois : versement en début de mois, rendement mensuel constant, versements arrêtés au plafond de 150 000 €
    _pjSimuler(valeur, verse, mensuel, tauxAn, mois, parAn) {
        const r = tauxAn / 100 / 12;
        const points = [{ verse, valeur }];
        let plafondMois = null;
        for (let i = 1; i <= mois; i++) {
            const v = Math.min(mensuel, Math.max(0, 150000 - verse));
            if (v < mensuel && plafondMois === null) plafondMois = i;
            verse += v;
            valeur = (valeur + v) * (1 + r);
            if (parAn && i % 12 === 0) points.push({ verse, valeur });
        }
        return { valeur, verse, points, plafondMois };
    },
    _renderProjection() {
        const body = document.getElementById('outil-projection-body');
        if (!body) return;
        const e = this._pjEtat();
        const dernier = this._peaHisto().pop();
        const departs = [['pea', dernier ? `Mon PEA · ${this._blEur(dernier.valeur)}` : 'Mon PEA'], ['zero', 'Partir de 0']];
        let controles;
        if (e.mode === 'objectif') {
            const objs = (this.data.objectifs || []).filter(o => o.cible > 0 && o.dateTarget);
            const chips = objs.map(o => `<button type="button" class="po-chip${e.objectif === String(o.id) ? ' on' : ''}" onclick="app._pjChoix('objectif','${app._esc(String(o.id))}')">${app._esc((o.emoji || '🎯') + ' ' + o.nom)}</button>`).join('')
                + `<button type="button" class="po-chip${!e.objectif ? ' on' : ''}" onclick="app._pjChoix('objectif','')">＋ Autre montant</button>`;
            controles = `<div class="bl-card po-ctrl">
                <div class="bl-lbl" style="margin-bottom:.5rem">Ton objectif</div><div class="po-chips">${chips}</div>
                <div class="po-row2"><label>Montant visé<input type="number" class="po-in" value="${e.cible}" min="0" step="500" oninput="app._pjEtat().cible=Math.max(0,parseFloat(this.value)||0);app._pjEtat().objectif='';app._pjResultats()" onchange="app.save();app._renderProjection()"></label>
                <label>Pour quand<input type="month" class="po-in" value="${app._esc(e.date || '')}" onchange="app._pjEtat().date=this.value;app._pjEtat().objectif='';app.save();app._renderProjection()"></label></div>
                ${this._sliderHtml('taux', 'Rendement par an', e.taux, 0, 12, 0.5, ' %')}</div>`;
        } else {
            controles = `<div class="bl-card po-ctrl">
                ${this._sliderHtml('mensuel', 'Versement par mois', e.mensuel, 0, 2000, 10, ' €')}
                ${this._sliderHtml('taux', 'Rendement par an', e.taux, 0, 12, 0.5, ' %')}
                ${this._sliderHtml('annees', 'Durée', e.annees, 1, 40, 1, ' ans')}
                <div class="bl-sub" style="margin-top:.6rem">Repère : 5 à 7 %/an pour un ETF monde sur le long terme, sans garantie.</div></div>`;
        }
        body.innerHTML = `<div class="po-top">${this._segHtml([['combien', 'Combien j\'aurai ?'], ['objectif', 'J\'ai un objectif']], e.mode, 'app._pjMode')}
            <div class="po-chips">${departs.map(([v, l]) => `<button type="button" class="po-chip${e.depart === v ? ' on' : ''}" onclick="app._pjChoix('depart','${v}')">${l}</button>`).join('')}</div></div>
            <div class="po-grid">${controles}<div id="po-pj-res"></div></div>
            <div id="po-pj-bas"></div>`;
        this._pjResultats();
    },
    _pjMode(m) { this._pjChoix('mode', m); },
    _pjResultats() {
        const res = document.getElementById('po-pj-res'), bas = document.getElementById('po-pj-bas');
        if (!res || !bas) return;
        const e = this._pjEtat();
        const d = this._pjDepart();
        const eur = v => this._blEur(v);
        if (e.mode === 'objectif') {
            const now = new Date();
            const [ty, tm] = (e.date || '').split('-').map(Number);
            const mois = ty ? (ty - now.getFullYear()) * 12 + (tm - 1 - now.getMonth()) : 0;
            if (!e.cible || mois <= 0) {
                res.innerHTML = `<div class="bl-hero"><div class="bl-lbl">Ton objectif</div><div class="bl-big bl-big-sm">${!e.cible ? 'Indique un montant' : 'Choisis une date future'}</div><div class="bl-sub">pour calculer le versement mensuel nécessaire</div></div>`;
                bas.innerHTML = '';
                return;
            }
            const besoin = t => {
                const r = t / 100 / 12;
                const fv0 = d.valeur * Math.pow(1 + r, mois);
                if (r === 0) return (e.cible - d.valeur) / mois;
                return (e.cible - fv0) * r / ((Math.pow(1 + r, mois) - 1) * (1 + r));
            };
            const b = besoin(e.taux);
            const dateLabel = new Date(ty, tm - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
            const tile = (l, v) => `<div class="bl-tile"><div class="bl-lbl">${l}</div><b>${v <= 0 ? '0 €' : eur(Math.ceil(v)) + '/mois'}</b></div>`;
            res.innerHTML = b <= 0
                ? `<div class="bl-hero"><div class="bl-lbl">Pour ${eur(e.cible)} en ${dateLabel}</div><div class="bl-big bl-big-sm">Rien à verser</div>
                    <div class="bl-sub">à ${e.taux} %/an, ton PEA actuel devrait atteindre ≈ ${eur(this._arrondiLisible(this._pjSimuler(d.valeur, d.verse, 0, e.taux, mois).valeur))} à cette date</div></div>`
                : `<div class="bl-hero"><div class="bl-lbl">Pour ${eur(e.cible)} en ${dateLabel}</div><div class="bl-big">≈ ${eur(Math.ceil(b))} / mois</div>
                    <div class="bl-sub">${d.valeur > 0 ? `en partant de ton PEA actuel (${eur(d.valeur)}), ` : 'en partant de 0, '}pendant ${mois} mois</div>
                    <div class="bl-row bl-tiles" style="margin-top:.9rem">${tile(`À ${Math.max(0, e.taux - 2)} %/an`, besoin(Math.max(0, e.taux - 2)))}${tile(`À ${e.taux + 2} %/an`, besoin(e.taux + 2))}</div></div>`;
            bas.innerHTML = mois < 96 ? `<div class="po-info">⚠ À moins de 8 ans, la bourse peut être en baisse au moment où tu as besoin de l'argent. Pour une somme à date fixe, garde une marge ou sécurise progressivement en approchant de l'échéance.</div>` : '';
            return;
        }
        const mois = Math.round(e.annees * 12);
        const c = this._pjSimuler(d.valeur, d.verse, e.mensuel, e.taux, mois, true);
        const bas4 = this._pjSimuler(d.valeur, d.verse, e.mensuel, Math.max(0, e.taux - 2), mois).valeur;
        const haut = this._pjSimuler(d.valeur, d.verse, e.mensuel, e.taux + 2, mois).valeur;
        const gains = c.valeur - c.verse;
        const reel = c.valeur / Math.pow(1 + (e.inflation || 0) / 100, e.annees);
        const annee = new Date().getFullYear();
        res.innerHTML = `<div class="bl-hero"><div class="bl-lbl">Dans ${e.annees} an${e.annees > 1 ? 's' : ''} · ${annee + Math.round(e.annees)}</div>
            <div class="bl-big">≈ ${eur(this._arrondiLisible(c.valeur))}</div>
            <div class="bl-sub">fourchette ${eur(this._arrondiLisible(bas4))} (${Math.max(0, e.taux - 2)} %) → ${eur(this._arrondiLisible(haut))} (${e.taux + 2} %)</div>
            <div class="bl-row bl-tiles" style="margin-top:.9rem"><div class="bl-tile"><div class="bl-lbl">Tu auras versé</div><b>${eur(c.verse)}</b></div><div class="bl-tile"><div class="bl-lbl">${gains >= 0 ? 'Gains' : 'Pertes'}</div><b>${eur(Math.abs(gains))}</b></div></div>
            <div class="bl-sub" style="margin-top:.7rem">≈ <b style="color:#fff">${eur(this._arrondiLisible(reel))}</b> en euros d'aujourd'hui (inflation ${e.inflation || 0} %/an)</div></div>`;
        // Barres : versé / gagné, une par année (une sur deux au-delà de 20 ans)
        const pas = c.points.length > 21 ? 2 : 1;
        const pts = c.points.filter((_, i) => i % pas === 0 || i === c.points.length - 1);
        const max = Math.max(1, ...pts.map(p => Math.max(p.valeur, p.verse)));
        const barres = pts.map((p, i) => {
            const g = Math.max(0, p.valeur - p.verse);
            const an = annee + (i === pts.length - 1 ? Math.round(e.annees) : i * pas);
            return `<div class="po-stack-col" title="${an} : versé ${eur(p.verse)} · valeur ${eur(p.valeur)}"><div class="po-stack"><i class="po-g" style="height:${g / max * 100}%"></i><i class="po-v" style="height:${Math.min(p.verse, p.valeur) / max * 100}%"></i></div><span>${i === 0 || i === pts.length - 1 || pts.length <= 12 || i % 2 === 0 ? String(an).slice(2) : ''}</span></div>`;
        }).join('');
        const reste = Math.max(0, 150000 - d.verse);
        let plafond;
        if (c.plafondMois) plafond = `<div class="po-info">Plafond de 150 000 € de versements atteint en ${annee + Math.floor(c.plafondMois / 12)} : après, tu ne peux plus verser sur ce PEA (les versements s'arrêtent dans le calcul).</div>`;
        else if (e.mensuel > 0) {
            const ans = Math.floor(reste / e.mensuel / 12);
            plafond = `<div class="po-ok">✓ Plafond de versements : il te reste ${eur(reste)}${ans < 100 ? `, soit ${ans} an${ans > 1 ? 's' : ''} à ${eur(e.mensuel)}/mois` : ''}.</div>`;
        } else plafond = '';
        bas.innerHTML = `<div class="bl-card"><div class="bl-card-head"><h3>Versé et gagné, année après année</h3><span class="bl-sub">${annee} → ${annee + Math.round(e.annees)}</span></div>
            <div class="po-stacks">${barres}</div>
            <div class="po-leg"><span><i style="background:#c5cae9"></i>Ce que tu verses</span><span><i style="background:#6a4ff0"></i>Ce que ça rapporte</span></div>${plafond}</div>`;
    },

    /* ── 🛒 Investir ce mois-ci ── */
    _invEtat() {
        const po = this._po();
        if (!po.investir) {
            // Reprend le dernier modèle de l'ancien calculateur s'il existe
            const m = (this.data.modeles || []).slice(-1)[0];
            const lignes = m?.lignes?.length
                ? m.lignes.map(l => ({ id: crypto.randomUUID(), nom: l.nom || '', cible: l.alloc || 0, cours: l.cours || 0, detenu: 0 }))
                : [{ id: crypto.randomUUID(), nom: '', cible: 100, cours: 0, detenu: 0 }];
            po.investir = { budget: 0, mode: 'repartir', reinvestir: true, lignes };
        }
        return po.investir;
    },
    _renderInvestir() {
        const body = document.getElementById('outil-investir-body');
        if (!body) return;
        const e = this._invEtat();
        const reeq = e.mode === 'reequilibrer';
        const rows = e.lignes.map((l, i) => `<tr>
            <td class="po-td-nom"><input class="po-in po-nom" value="${app._esc(l.nom)}" placeholder="Ex. ETF Monde" oninput="app._invSet(${i},'nom',this.value)" onchange="app.save()"></td>
            <td data-l="Part visée"><span class="po-unit"><input class="po-in" type="number" min="0" max="100" step="1" value="${l.cible || ''}" placeholder="0" oninput="app._invSet(${i},'cible',this.value)" onchange="app.save()"><em>%</em></span></td>
            <td data-l="Cours"><span class="po-unit"><input class="po-in" type="number" min="0" step="0.01" value="${l.cours || ''}" placeholder="0,00" oninput="app._invSet(${i},'cours',this.value)" onchange="app.save()"><em>€</em></span></td>
            ${reeq ? `<td data-l="Détenu"><span class="po-unit"><input class="po-in" type="number" min="0" step="1" value="${l.detenu || ''}" placeholder="0" oninput="app._invSet(${i},'detenu',this.value)" onchange="app.save()"><em>€</em></span></td><td class="po-actuel" data-l="Actuel" id="po-act-${i}"></td>` : ''}
            <td class="po-td-del"><button type="button" class="po-del" onclick="app._invSuppr(${i})" title="Retirer la ligne">✕</button></td></tr>`).join('');
        body.innerHTML = `<div class="po-top">${this._segHtml([['repartir', 'Répartir le budget'], ['reequilibrer', 'Rééquilibrer']], e.mode, 'app._invMode')}
            <label class="po-budget">Budget ce mois-ci <span class="po-unit"><input class="po-in" type="number" min="0" step="10" value="${e.budget || ''}" placeholder="0" oninput="app._invSet(-1,'budget',this.value)" onchange="app.save()"><em>€</em></span></label></div>
            <div class="bl-card po-table-card"><div class="po-table-wrap"><table class="po-table"><thead><tr><th>Ligne</th><th>Part visée</th><th>Cours</th>${reeq ? '<th>Détenu</th><th>Actuel</th>' : ''}<th></th></tr></thead><tbody>${rows}</tbody></table></div>
            <div class="po-table-foot"><button type="button" class="bl-link" onclick="app._invAjout()">＋ Ajouter une ligne</button><span id="po-inv-total"></span></div></div>
            <div class="bl-card"><div class="bl-card-head"><h3>Ordres à passer</h3><label class="po-check"><input type="checkbox" ${e.reinvestir ? 'checked' : ''} onchange="app._invEtat().reinvestir=this.checked;app.save();app._invResultats()"> Réinvestir le reste</label></div><div id="po-inv-res"></div></div>`;
        this._invResultats();
    },
    _invMode(m) { this._invEtat().mode = m; this.save(); this._renderInvestir(); },
    _invSet(i, cle, val) {
        const e = this._invEtat();
        if (i < 0) e[cle] = Math.max(0, parseFloat(val) || 0);
        else e.lignes[i][cle] = cle === 'nom' ? val : Math.max(0, parseFloat(val) || 0);
        this._invResultats();
    },
    _invAjout() {
        this._invEtat().lignes.push({ id: crypto.randomUUID(), nom: '', cible: 0, cours: 0, detenu: 0 });
        this.save();
        this._renderInvestir();
    },
    _invSuppr(i) {
        const e = this._invEtat();
        e.lignes.splice(i, 1);
        if (!e.lignes.length) e.lignes.push({ id: crypto.randomUUID(), nom: '', cible: 100, cours: 0, detenu: 0 });
        this.save();
        this._renderInvestir();
    },
    // Calcule les parts à acheter : répartition simple ou rééquilibrage, puis réinvestissement du reste
    _invCalcul(e) {
        const L = e.lignes;
        const budget = e.budget || 0;
        const totalCible = L.reduce((s, l) => s + (l.cible || 0), 0);
        const reeq = e.mode === 'reequilibrer';
        const detenuTot = reeq ? L.reduce((s, l) => s + (l.detenu || 0), 0) : 0;
        const cibles = L.map(l => (detenuTot + budget) * (l.cible || 0) / 100);
        let allocs = L.map(l => budget * (l.cible || 0) / 100);
        if (reeq) {
            const deficits = L.map((l, i) => Math.max(0, cibles[i] - (l.detenu || 0)));
            const somme = deficits.reduce((s, v) => s + v, 0);
            if (somme > 0) {
                allocs = somme >= budget
                    ? deficits.map(d => budget * d / somme)
                    : deficits.map((d, i) => d + (budget - somme) * (L[i].cible || 0) / (totalCible || 1));
            }
        }
        const q = L.map((l, i) => l.cours > 0 ? Math.floor(allocs[i] / l.cours + 1e-9) : 0);
        const extra = L.map(() => 0);
        let reste = budget - q.reduce((s, n, i) => s + n * (L[i].cours || 0), 0);
        if (e.reinvestir) {
            // Ajoute une part à la ligne la plus en dessous de sa cible, parmi celles qu'on peut encore payer
            for (let k = 0; k < 10000; k++) {
                let best = -1, bestScore = Infinity;
                L.forEach((l, i) => {
                    if (!(l.cours > 0) || l.cours > reste + 1e-9 || !(l.cible > 0)) return;
                    const actuel = (reeq ? (l.detenu || 0) : 0) + (q[i] + extra[i]) * l.cours;
                    const ref = reeq ? cibles[i] : budget * l.cible / 100;
                    const score = actuel / (ref || 1);
                    if (score < bestScore - 1e-9 || (Math.abs(score - bestScore) < 1e-9 && l.cours < L[best].cours)) { bestScore = score; best = i; }
                });
                if (best < 0) break;
                extra[best]++;
                reste -= L[best].cours;
            }
        }
        return { q, extra, reste: Math.max(0, reste), totalCible, detenuTot, cibles, allocs };
    },
    _invResultats() {
        const out = document.getElementById('po-inv-res');
        if (!out) return;
        const e = this._invEtat();
        const L = e.lignes;
        const r = this._invCalcul(e);
        const tot = document.getElementById('po-inv-total');
        if (tot) {
            const ok = Math.abs(r.totalCible - 100) < 0.01;
            tot.className = ok ? 'po-total ok' : 'po-total warn';
            tot.textContent = ok ? 'Total : 100 % ✓' : `Total : ${Math.round(r.totalCible * 10) / 10} % — il faut 100 %`;
        }
        if (e.mode === 'reequilibrer') L.forEach((l, i) => {
            const el = document.getElementById('po-act-' + i);
            if (!el) return;
            const pct = r.detenuTot > 0 ? (l.detenu || 0) / r.detenuTot * 100 : 0;
            el.textContent = r.detenuTot > 0 ? Math.round(pct) + ' %' : '—';
            el.className = 'po-actuel' + (r.detenuTot > 0 && Math.abs(pct - (l.cible || 0)) >= 3 ? ' ecart' : '');
        });
        if (!e.budget) { out.innerHTML = '<div class="bl-sub">Indique ton budget du mois pour voir les ordres.</div>'; return; }
        let investi = 0;
        const lignes = L.map((l, i) => {
            const n = r.q[i] + r.extra[i];
            const montant = n * (l.cours || 0);
            investi += montant;
            const nom = app._esc(l.nom || `Ligne ${i + 1}`);
            let note = '';
            if (!(l.cours > 0)) note = 'indique le cours';
            else if (!n && e.mode === 'reequilibrer' && r.allocs[i] < 0.01) note = 'déjà au-dessus de sa cible';
            else if (!n && !(l.cible > 0)) note = 'part visée à 0 %';
            else if (!n) note = 'cours trop élevé pour ce budget';
            else if (r.extra[i]) note = `+${r.extra[i]} avec le reste`;
            return `<div class="po-order"><span class="po-q">${n ? '×' + n : '—'}</span><span class="po-n">${nom}${note ? ` <span class="bl-sub">${note}</span>` : ''}</span><span class="po-v">${this._eur2(montant)}</span></div>`;
        }).join('');
        let apres = '';
        if (e.mode === 'reequilibrer') {
            const totApres = r.detenuTot + investi;
            if (totApres > 0) apres = ' · après achat : ' + L.map((l, i) => Math.round(((l.detenu || 0) + (r.q[i] + r.extra[i]) * (l.cours || 0)) / totApres * 100) + ' %').join(' / ');
        }
        out.innerHTML = lignes + `<div class="bl-sub" style="margin-top:.6rem">Investi ${this._eur2(investi)} · il reste <b>${this._eur2(e.budget - investi)}</b>${apres}</div>`;
    },

    /* ── 🎯 Ma vraie performance ── */
    // Taux de rendement interne annuel : versements = hausses du total investi entre deux saisies
    _perfCalcul() {
        const h = this._peaHisto();
        if (h.length < 2) return null;
        const t0 = new Date(h[0].date);
        const jours = d => (new Date(d) - t0) / 86400000;
        const flux = [[0, -h[0].valeur]];
        let plusGrosVersement = null;
        for (let i = 1; i < h.length; i++) {
            const v = (h[i].investi || 0) - (h[i - 1].investi || 0);
            if (v !== 0) flux.push([jours(h[i].date), -v]);
            if (v > 0 && (!plusGrosVersement || v > plusGrosVersement.montant)) plusGrosVersement = { montant: v, date: h[i].date };
        }
        const fin = h[h.length - 1];
        const duree = jours(fin.date);
        flux.push([duree, fin.valeur]);
        let tri = null;
        if (duree >= 60) {
            const van = r => flux.reduce((s, [t, f]) => s + f / Math.pow(1 + r, t / 365), 0);
            let lo = -0.99, hi = 10;
            if (van(lo) * van(hi) < 0) {
                for (let k = 0; k < 200; k++) { const m = (lo + hi) / 2; if (van(m) > 0) lo = m; else hi = m; }
                tri = (lo + hi) / 2 * 100;
            }
        }
        const gainHorsVersements = fin.valeur - h[0].valeur - ((fin.investi || 0) - (h[0].investi || 0));
        const parMois = {};
        for (let i = 1; i < h.length; i++) {
            const g = h[i].valeur - h[i - 1].valeur - ((h[i].investi || 0) - (h[i - 1].investi || 0));
            const k = h[i].date.slice(0, 7);
            parMois[k] = (parMois[k] || 0) + g;
        }
        return { h, debut: h[0], fin, duree, tri, gainHorsVersements, parMois, plusGrosVersement };
    },
    _renderPerf() {
        const body = document.getElementById('outil-perf-body');
        if (!body) return;
        const p = this._perfCalcul();
        if (!p) {
            body.innerHTML = `<div class="bl-hero"><div class="bl-lbl">Ma vraie performance</div><div class="bl-big bl-big-sm">Il faut au moins 2 saisies</div><div class="bl-sub">Ajoute la valeur de ton PEA chaque mois (onglet PEA → Saisie manuelle) : le rendement se calculera tout seul.</div></div>${this._perfCinqAns(null)}`;
            return;
        }
        const eur = v => this._blEur(v);
        const signe = v => (v >= 0 ? '+' : '−') + Math.abs(v).toLocaleString('fr-FR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
        const mois = Math.max(1, Math.round(p.duree / 30.44));
        const pv = p.fin.valeur - (p.fin.investi || 0);
        const pvPct = p.fin.investi > 0 ? pv / p.fin.investi * 100 : 0;
        const debutLabel = new Date(p.debut.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
        const hero = `<div class="bl-hero"><div class="bl-lbl">Rendement réel de ton PEA · depuis le ${debutLabel}</div>
            <div class="bl-big">${p.tri == null ? '—' : signe(p.tri) + ' % par an'}</div>
            <div class="bl-sub">${p.tri == null ? 'Il faut au moins 2 mois d\'historique pour calculer un rendement par an.' : `sur ${mois} mois · ton argent a ${p.gainHorsVersements >= 0 ? 'rapporté' : 'perdu'} <b style="color:#fff">${eur(Math.abs(p.gainHorsVersements))}</b> ${p.gainHorsVersements >= 0 ? 'en plus de' : 'par rapport à'} tes versements`}</div>
            <div class="bl-row bl-tiles" style="margin-top:.9rem"><div class="bl-tile"><div class="bl-lbl">Versé au total</div><b>${eur(p.fin.investi || 0)}</b></div><div class="bl-tile"><div class="bl-lbl">Plus-value totale</div><b>${pv >= 0 ? '+' : '−'}${eur(Math.abs(pv))} · ${signe(pvPct)} %</b></div></div></div>`;
        let explication = '';
        if (p.tri != null) {
            const gros = p.plusGrosVersement;
            const grosTxt = gros && gros.montant > (p.fin.investi || 0) * 0.15
                ? `, même les ${eur(gros.montant)} versés en ${new Date(gros.date).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}` : '';
            explication = `<div class="bl-card"><h3>Pourquoi ${signe(p.tri)} % et pas ${signe(pvPct)} % ?</h3>
                <div class="bl-sub po-txt">Les ${signe(pvPct)} % comparent ta plus-value à <b>tout</b> ce que tu as versé${grosTxt}. Le rendement par an tient compte du temps pendant lequel chaque euro est resté investi : c'est le chiffre à comparer avec un livret ou un autre placement.</div>
                ${mois < 36 ? `<div class="po-info">Sur ${mois} mois, ce chiffre bouge beaucoup : une bonne ou une mauvaise année le fait varier fortement. Il devient plus fiable après 3 à 5 ans.</div>` : ''}</div>`;
        }
        const cles = Object.keys(p.parMois).sort().slice(-24);
        let barres = '';
        if (cles.length) {
            const vals = cles.map(k => p.parMois[k]);
            const max = Math.max(1, ...vals.map(Math.abs));
            const iBest = vals.indexOf(Math.max(...vals)), iWorst = vals.indexOf(Math.min(...vals));
            const nomMois = k => new Date(k + '-01T12:00').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
            barres = `<div class="bl-card"><div class="bl-card-head"><h3>Gagné ou perdu chaque mois</h3><span class="bl-sub">versements retirés</span></div>
                <div class="po-bars">${cles.map((k, i) => {
                    const v = vals[i];
                    return `<div class="po-bar-col" title="${nomMois(k)} : ${v >= 0 ? '+' : '−'}${eur(Math.abs(v))}"><div class="po-bar-haut">${v > 0 ? `<i class="pos" style="height:${v / max * 100}%"></i>` : ''}</div><div class="po-bar-bas">${v < 0 ? `<i class="neg" style="height:${-v / max * 100}%"></i>` : ''}</div><span>${this._blMoisCourt[+k.slice(5, 7) - 1].charAt(0)}</span></div>`;
                }).join('')}</div>
                <div class="bl-sub" style="margin-top:.5rem">Meilleur mois : ${nomMois(cles[iBest])} (${vals[iBest] >= 0 ? '+' : '−'}${eur(Math.abs(vals[iBest]))})${vals[iWorst] < 0 ? ` · pire : ${nomMois(cles[iWorst])} (−${eur(Math.abs(vals[iWorst]))})` : ''}</div></div>`;
        }
        body.innerHTML = hero + explication + barres + this._perfCinqAns(p);
    },
    _perfCinqAns(p) {
        const po = this._po();
        const ouverture = po.dateOuverture || '';
        let titre, texte;
        if (ouverture) {
            const d = new Date(ouverture + 'T12:00');
            const cinq = new Date(d); cinq.setFullYear(d.getFullYear() + 5);
            const now = new Date();
            if (cinq <= now) { titre = '✓ Ton PEA a plus de 5 ans'; texte = 'Tu peux retirer sans le fermer, et tes gains ne paient plus d\'impôt sur le revenu (les prélèvements sociaux restent dus).'; }
            else {
                const m = (cinq.getFullYear() - now.getFullYear()) * 12 + cinq.getMonth() - now.getMonth();
                titre = `5 ans de ton PEA : ${cinq.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}`;
                texte = `Dans ${m >= 12 ? Math.floor(m / 12) + ' an' + (m >= 24 ? 's' : '') + (m % 12 ? ' et ' + (m % 12) + ' mois' : '') : m + ' mois'}. Après cette date, tu peux retirer sans fermer le PEA et tes gains ne paient plus d'impôt sur le revenu (les prélèvements sociaux restent dus).`;
            }
        } else {
            titre = '5 ans de ton PEA';
            texte = 'Indique la date d\'ouverture de ton PEA (elle figure sur ton espace en ligne ou ton contrat) pour savoir quand il aura 5 ans.';
        }
        return `<div class="bl-card po-cinq"><span class="po-cinq-ico">🗓️</span><div style="flex:1;min-width:0"><b>${titre}</b><div class="bl-sub" style="margin-top:.2rem">${texte}</div>
            <label class="po-date">Date d'ouverture <input type="date" class="po-in" value="${app._esc(ouverture)}" max="${this._jourLocal()}" onchange="app._po().dateOuverture=this.value;app.save();app._renderPerf()"></label></div></div>`;
    },

    /* ── Toggle affichage carte portefeuille ── */
    togglePeaPfCard() {
        const card = document.getElementById('pea-col-lignes');
        const btn  = document.getElementById('pea-toggle-pf-btn');
        const icon = document.getElementById('pea-toggle-pf-icon');
        if (!card) return;
        const hidden = card.style.display === 'none';
        if (hidden) {
            card.style.display = '';
            if (btn)  btn.classList.remove('pf-masque');
            if (icon) icon.textContent = '👁';
        } else {
            card.style.display = 'none';
            if (btn)  btn.classList.add('pf-masque');
            if (icon) icon.textContent = '🙈';
        }
    },

    /* ── Filtre de période sur le graphique PEA ── */
    switchPeaChartPeriod(el, period) {
        document.querySelectorAll('#tab-pea .period-btn').forEach(b => {
            b.className = b === el ? 'btn btn-small period-btn active' : 'btn btn-small btn-secondary period-btn';
        });
        this._peaChartPeriod = period;
        this.chartPEA();
    },

    importPEA(event) {
        const file = event.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const text = e.target.result;
                const lines = text.split('\n').filter(l => l.trim());
                const startIndex = lines[0].toLowerCase().includes('date') ? 1 : 0;

                let count = 0;
                for (let i = startIndex; i < lines.length; i++) {
                    const [date, valeur, investi] = lines[i].split(/[,;]/);
                    if (date && valeur && investi) {
                        const val = parseFloat(valeur.trim());
                        const inv = parseFloat(investi.trim());
                        const gain = val - inv;

                        this.data.suiviPEA.push({
                            id: crypto.randomUUID(),
                            date: date.trim(),
                            valeur: val,
                            investi: inv,
                            gainPerte: gain,
                            performance: ((gain / inv) * 100).toFixed(2),
                            note: 'Import CSV'
                        });
                        count++;
                    }
                }

                this.save();
                this.afficherPEA();
                this.refreshStatsPEA();
                this.refreshCharts();
                this.notify(count + ' entrée(s) importée(s)', 'success');
            } catch (err) {
                this.notify('Erreur import CSV', 'error');
            }
        };
        reader.readAsText(file);
    },

    ajouterPatrimoine() {
        const dateVal = document.getElementById('pat-mois').value;
        const mois = dateVal.substring(0, 7);
        const values = {};
        let total = 0;

        this.data.comptes.forEach(compte => {
            const id = 'pat-' + compte.replace(/\s/g,'');
            const val = parseFloat(document.getElementById(id).value) || 0;
            values[compte] = val;
            total += val;
        });

        // Remplacer uniquement une entrée ayant exactement la même date (même jour)
        this.data.patrimoine = this.data.patrimoine.filter(p => (p.date || p.mois) !== dateVal);
        this.data.patrimoine.push({
            id: crypto.randomUUID(),
            date: dateVal,
            mois: mois,
            ...values,
            total: total
        });

        this.save();
        this.afficherPatrimoine();
        this.refreshStatsPatrimoine();
        this.refreshCharts();
        this.notify('Patrimoine enregistré', 'success');
    },

    afficherPatrimoine() {
        /* Auto-expand la section historique */
        const histBody    = document.getElementById('hist-pat-body');
        const histArrow   = document.getElementById('hist-pat-arrow');
        const histTrigger = document.getElementById('hist-pat-trigger');
        if (histBody && histBody.style.display === 'none') {
            histBody.style.display = 'block';
            if (histArrow)   histArrow.style.transform = 'rotate(90deg)';
            if (histTrigger) histTrigger.style.borderBottomColor = 'var(--border-color)';
        }

        const container = document.getElementById('pat-timeline');
        const btnShowMore = document.getElementById('show-more-patrimoine');
        const historique = [...this.data.patrimoine].sort((a, b) => {
            const da = (a.date || a.mois || '');
            const db = (b.date || b.mois || '');
            return db.localeCompare(da);
        });

        if (!container) return;

        if (historique.length === 0) {
            const _illuPat = (this._emptyIllus||{}).patrimoine||'';
            container.innerHTML = `<div class="v-empty">${_illuPat}<div class="v-empty-title">Aucune entrée patrimoine</div><p class="v-empty-desc">Saisis ton premier point de patrimoine pour démarrer le suivi.</p></div>`;
            if (btnShowMore) btnShowMore.style.display = 'none';
            return;
        }

        const limit = this.showMoreState.patrimoine ? historique.length : 15;
        const toShow = historique.slice(0, limit);

        container.innerHTML = toShow.map((p, i) => {
            const prev = historique[i + 1];
            const delta = prev ? (p.total - prev.total) : null;
            const deltaHtml = delta !== null
                ? `<span class="pat-tl-delta ${delta >= 0 ? 'pos' : 'neg'}">${delta >= 0 ? '▲' : '▼'} ${this.formatCurrency(Math.abs(delta))}</span>`
                : `<span class="pat-tl-delta neu">—</span>`;
            const dotClass = i === 0 ? 'pat-tl-dot pat-tl-dot--first' : 'pat-tl-dot';
            const dateLabel = new Date(p.date || p.mois).toLocaleDateString('fr-FR', {day:'numeric', month:'long', year:'numeric'});
            const chips = this.data.comptes
                .filter(c => p[c] > 0)
                .map(c => `<span class="pat-tl-chip">${c} · ${this.formatCurrency(p[c])}</span>`)
                .join('');
            return `
            <div class="pat-tl-item">
                <div class="${dotClass}"></div>
                <div class="pat-tl-card">
                    <div class="pat-tl-left">
                        <div class="pat-tl-date">${dateLabel}</div>
                        <div class="pat-tl-chips">${chips}</div>
                    </div>
                    <div class="pat-tl-right">
                        <div class="pat-tl-total">${this.formatCurrency(p.total)}</div>
                        ${deltaHtml}
                        <button class="pat-tl-del" onclick="app.supprimerPatrimoine('${p.id}')">✕ supprimer</button>
                    </div>
                </div>
            </div>`;
        }).join('');

        if (btnShowMore) {
            if (historique.length > 15) {
                btnShowMore.style.display = 'block';
                btnShowMore.textContent = this.showMoreState.patrimoine ? 'Afficher moins' : 'Afficher plus (' + (historique.length - 15) + ' autres)';
            } else {
                btnShowMore.style.display = 'none';
            }
        }
    },

    supprimerPatrimoine(id) {
        this.showModal(
            'Supprimer l\'entrée',
            'Voulez-vous vraiment supprimer cette entrée de patrimoine ?',
            () => {
                this.data.patrimoine = this.data.patrimoine.filter(p => String(p.id) !== String(id));
                this.save();
                this.afficherPatrimoine();
                this.refreshStatsPatrimoine();
                this.refreshCharts();
                this.notify('Entrée supprimée', 'success');
            }
        );
    },

    refreshStatsPatrimoine() {
        const bar = document.getElementById('pat-repartition-bar');
        if (this.data.patrimoine.length === 0) {
            document.getElementById('pat-total').textContent = this.formatCurrency(0);
            document.getElementById('pat-securise').textContent = this.formatCurrency(0);
            document.getElementById('pat-invest').textContent = this.formatCurrency(0);
            if (bar) bar.style.display = 'none';
            return;
        }

        const sorted = [...this.data.patrimoine].sort((a, b) => { const mc = b.mois.localeCompare(a.mois); return mc !== 0 ? mc : (b.date||b.mois).localeCompare(a.date||a.mois); });
        const dernier = sorted[0];

        let securise = 0;
        let invest = 0;
        const liquides = this.data.comptesLiquides || [];
        this.data.comptes.forEach(compte => {
            const val = dernier[compte] || 0;
            if (liquides.includes(compte)) {
                securise += val;
            } else {
                invest += val;
            }
        });

        const total = dernier.total || (securise + invest) || 1;
        const pctSecurise = total > 0 ? (securise / total * 100) : 0;
        const pctInvest   = total > 0 ? (invest   / total * 100) : 0;

        document.getElementById('pat-total').textContent = this.formatCurrency(dernier.total);
        document.getElementById('pat-securise').textContent = this.formatCurrency(securise);
        document.getElementById('pat-invest').textContent = this.formatCurrency(invest);

        const elSecPct = document.getElementById('pat-securise-pct');
        const elInvPct = document.getElementById('pat-invest-pct');
        if (elSecPct) elSecPct.textContent = total > 0 ? pctSecurise.toFixed(1) + '% du total' : '';
        if (elInvPct) elInvPct.textContent = total > 0 ? pctInvest.toFixed(1)   + '% du total' : '';

        const bSec = document.getElementById('pat-bar-securise');
        const bInv = document.getElementById('pat-bar-invest');
        const lSec = document.getElementById('pat-lbl-securise');
        const lInv = document.getElementById('pat-lbl-invest');
        if (bSec) bSec.style.width = pctSecurise.toFixed(1) + '%';
        if (bInv) bInv.style.width = pctInvest.toFixed(1)   + '%';
        if (lSec) lSec.textContent = this.formatCurrency(securise) + ' · ' + pctSecurise.toFixed(1) + '%';
        if (lInv) lInv.textContent = this.formatCurrency(invest)   + ' · ' + pctInvest.toFixed(1)   + '%';
        if (bar) bar.style.display = total > 0 ? 'block' : 'none';

        /* ── Éléments glass ── */
        const glDate  = document.getElementById('pat-gl-date');
        const glDelta = document.getElementById('pat-gl-delta');
        const elSecPct2 = document.getElementById('pat-securise-pct');
        const elInvPct2 = document.getElementById('pat-invest-pct');
        if (elSecPct2) elSecPct2.textContent = total > 0 ? pctSecurise.toFixed(1) + '%' : '';
        if (elInvPct2) elInvPct2.textContent = total > 0 ? pctInvest.toFixed(1)   + '%' : '';
        if (glDate) {
            try {
                const d = new Date(dernier.date || dernier.mois);
                glDate.textContent = d.toLocaleDateString('fr-FR', {day:'numeric', month:'long', year:'numeric'});
            } catch(e) {}
        }
        if (glDelta) {
            const sortedAll = [...this.data.patrimoine].sort((a,b) => { const mc=b.mois.localeCompare(a.mois); return mc!==0?mc:(b.date||b.mois).localeCompare(a.date||a.mois); });
            if (sortedAll.length > 1) {
                const prev = sortedAll[1];
                const diff = dernier.total - prev.total;
                const pct  = prev.total > 0 ? ((diff / prev.total) * 100).toFixed(2) : '0.00';
                glDelta.textContent = (diff >= 0 ? '▲ +' : '▼ ') + this.formatCurrency(Math.abs(diff)) + ' · ' + (diff >= 0 ? '+' : '') + pct + '% vs. saisie précédente';
                glDelta.style.color = diff >= 0 ? 'var(--success)' : 'var(--danger)';
            } else {
                glDelta.textContent = '— première saisie';
                glDelta.style.color = 'var(--text-tertiary)';
            }
        }
        /* Liste des comptes dynamique */
        const glList = document.getElementById('pat-gl-comptes-list');
        if (glList) {
            const liquides2 = this.data.comptesLiquides || [];
            const ICONS = {'livret':'🏦','ldds':'💰','cel':'🏦','pea':'📈','cto':'🌍','assurance':'🔐','vie':'🔐','immo':'🏠','crypto':'₿'};
            const getIcon = name => { const n = name.toLowerCase(); for (const [k,v] of Object.entries(ICONS)) if (n.includes(k)) return v; return '💼'; };
            glList.innerHTML = this.data.comptes.filter(c => (dernier[c]||0) > 0).map(c => {
                const val  = dernier[c] || 0;
                const pctC = total > 0 ? (val/total*100).toFixed(0) : 0;
                const type = liquides2.includes(c) ? 'Liquidités' : 'Investissement';
                return '<div class="pat-gl-acc-item"><div class="pat-gl-acc-icon">' + getIcon(c) + '</div><div class="pat-gl-acc-body"><div class="pat-gl-acc-name">' + c + '</div><div class="pat-gl-acc-type">' + type + ' · ' + pctC + '%</div></div><div class="pat-gl-acc-val">' + this.formatCurrency(val) + '</div></div>';
            }).join('');
        }
    },

    animateValue(el, target, isCurrency = true, duration = 700) {
        if (!el) return;
        el.classList.add('animating');
        const start = 0;
        const startTime = performance.now();
        const update = (now) => {
            const progress = Math.min((now - startTime) / duration, 1);
            const eased = 1 - Math.pow(1 - progress, 3);
            const current = Math.round(start + (target - start) * eased);
            el.textContent = isCurrency ? this.formatCurrency(current) : current + (el.dataset.suffix || '');
            if (progress < 1) requestAnimationFrame(update);
            else { el.textContent = isCurrency ? this.formatCurrency(target) : target + (el.dataset.suffix || ''); el.classList.remove('animating'); }
        };
        requestAnimationFrame(update);
    },

    // Carte « Patrimoine net » du Dashboard : date du relevé, écart avec le précédent, tuiles du mois et du PEA
    _refreshDashHero(total, pea) {
        const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
        const pats = this._blPatrimoineTrie();
        const dernier = pats[pats.length - 1], precedent = pats[pats.length - 2];
        set('d-hero-mois', dernier ? ' · au ' + new Date((dernier.date || dernier.mois + '-01') + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
        const delta = document.getElementById('d-hero-delta');
        const sub = document.getElementById('d-hero-sub');
        if (dernier && precedent && precedent.total) {
            const diff = dernier.total - precedent.total;
            const pct = diff / precedent.total * 100;
            if (delta) { delta.style.display = ''; delta.textContent = `${diff >= 0 ? '▲' : '▼'} ${this._blSigne(diff)} · ${diff >= 0 ? '+' : '−'}${Math.abs(pct).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`; }
            if (sub) sub.textContent = 'depuis le relevé du ' + new Date((precedent.date || precedent.mois + '-01') + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
        } else {
            if (delta) delta.style.display = 'none';
            if (sub) sub.textContent = dernier ? 'premier relevé' : 'Ajoute un relevé dans l\'onglet Patrimoine';
        }
        const now = new Date();
        const r = this.getRevenusMois(now.getFullYear(), now.getMonth());
        const dep = this.getDepEffectives(now.getFullYear(), now.getMonth());
        const solde = document.getElementById('d-hero-solde');
        if (solde) {
            solde.textContent = r.total > 0 ? this._blSigne(r.total - dep) : '−' + this._blEur(dep);
            solde.style.color = r.total > 0 && r.total - dep < 0 ? '#ffcdd2' : '';
        }
        set('d-hero-solde-sub', `${this._blEur(dep)} dépensés${r.total > 0 && r.source !== 'reel' ? ' · revenu estimé' : ''}`);
        if (pea) {
            const pv = pea.valeur - (pea.investi || 0);
            const pct = pea.investi > 0 ? pv / pea.investi * 100 : 0;
            set('d-hero-pea', this._blEur(pea.valeur));
            set('d-hero-pea-sub', `${pv >= 0 ? '+' : '−'}${this._blEur(Math.abs(pv))} · ${pct >= 0 ? '+' : '−'}${Math.abs(pct).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`);
        } else {
            set('d-hero-pea', '—');
            set('d-hero-pea-sub', 'aucune saisie');
        }
    },

    refreshDashboard() {
        const patrimoineTotal = this.data.patrimoine.length > 0 ?
            [...this.data.patrimoine].sort((a, b) => { const mc = b.mois.localeCompare(a.mois); return mc !== 0 ? mc : (b.date||b.mois).localeCompare(a.date||a.mois); })[0].total : 0;

        const now = new Date();
        const year = now.getFullYear();
        const month = now.getMonth();

        const depensesMois = this.data.depenses.filter(d => {
            const date = new Date(d.date);
            return date.getMonth() === month && date.getFullYear() === year;
        }).reduce((sum, d) => sum + d.montant, 0);

        const prevMonth = new Date(year, month - 1, 1);
        const depensesPrev = this.data.depenses.filter(d => {
            const date = new Date(d.date);
            return date.getMonth() === prevMonth.getMonth() && date.getFullYear() === prevMonth.getFullYear();
        }).reduce((sum, d) => sum + d.montant, 0);

        const peaActuel = this.data.suiviPEA.length > 0 ?
            [...this.data.suiviPEA].sort((a, b) => new Date(b.date) - new Date(a.date))[0] : null;

        this.animateValue(document.getElementById('d-patrimoine'), patrimoineTotal);
        document.getElementById('d-depenses').textContent = this.formatCurrency(depensesMois);
        document.getElementById('d-pea').textContent = peaActuel ? peaActuel.performance + '%' : '0%';

        if (peaActuel) {
            const elem = document.getElementById('d-pea-gain');
            elem.textContent = (peaActuel.gainPerte >= 0 ? '+' : '') + this.formatCurrency(peaActuel.gainPerte);
            elem.className = 'stat-change ' + (peaActuel.gainPerte >= 0 ? 'positive' : 'negative');
        }

        if (this.data.patrimoine.length > 1) {
            const sorted = [...this.data.patrimoine].sort((a, b) => { const mc = b.mois.localeCompare(a.mois); return mc !== 0 ? mc : (b.date||b.mois).localeCompare(a.date||a.mois); });
            const precedent = sorted[1];
            const diff = patrimoineTotal - precedent.total;
            const pct = ((diff / precedent.total) * 100).toFixed(2);
            const elem = document.getElementById('d-patrimoine-ch');
            elem.textContent = (diff >= 0 ? '+' : '') + this.formatCurrency(diff) + ' (' + pct + '%)';
            elem.className = 'stat-change ' + (diff >= 0 ? 'positive' : 'negative');
        }

        this._refreshDashHero(patrimoineTotal, peaActuel);
        this.refreshRevenus();

        const wDep = document.getElementById('widget-dep-mois');
        const wPrev = document.getElementById('widget-dep-prev');
        const wDelta = document.getElementById('widget-dep-delta');
        const wArrow = document.getElementById('widget-dep-arrow');
        if (wDep) wDep.textContent = this.formatCurrency(depensesMois);
        if (wPrev) wPrev.textContent = this.formatCurrency(depensesPrev);
        if (wDelta && depensesPrev > 0) {
            const delta = depensesMois - depensesPrev;
            const pct = ((delta / depensesPrev) * 100).toFixed(1);
            const sign = delta >= 0 ? '+' : '';
            wDelta.textContent = `${sign}${pct}%`;
            wDelta.style.background = delta > 0 ? 'rgba(244,67,54,.1)' : 'rgba(0,200,83,.1)';
            wDelta.style.color = delta > 0 ? 'var(--danger)' : 'var(--success)';
            if (wArrow) { wArrow.textContent = delta > 0 ? '↑' : '↓'; wArrow.style.color = delta > 0 ? 'var(--danger)' : 'var(--success)'; }
        }
        const wPea = document.getElementById('widget-pea');
        const wPeaGain = document.getElementById('widget-pea-gain');
        if (wPea && peaActuel) { wPea.textContent = peaActuel.performance + '%'; wPea.style.color = peaActuel.performance >= 0 ? 'var(--success)' : 'var(--danger)'; }
        if (wPeaGain && peaActuel) { wPeaGain.textContent = (peaActuel.gainPerte >= 0 ? '+' : '') + this.formatCurrency(peaActuel.gainPerte); wPeaGain.style.color = peaActuel.gainPerte >= 0 ? 'var(--success)' : 'var(--danger)'; }

        this.refreshCharts();
        this.refreshVueRapide();
        this.refreshAlertes();
    },

    isDarkMode() {
        const t = document.body.getAttribute('data-theme');
        return ['dark','abyss','obsidian','arctic'].includes(t);
    },

    _tabCardsConfig: {
        'dashboard': [
            { id: 'dash-hero',          label: 'Patrimoine Net',          sub: 'Hero — Total & taux épargne' },
            { id: 'dash-alertes',       label: '🔔 Alertes Intelligentes',sub: 'Anomalies & dépassements' },
            { id: 'dash-evol',          label: 'Évolution Patrimoine',    sub: 'Graphique patrimoine' },
            { id: 'dash-repart',        label: 'Répartition',             sub: 'Donut des actifs' },
            { id: 'dash-dep-budget',    label: 'Dépenses vs Budget',      sub: 'Graphique barres' },
            { id: 'dash-heatmap',       label: '🌡 Heatmap annuelle',     sub: 'Intensité des dépenses' },
        ],
        'depenses': [
            { id: 'dep-pointage',    label: '💳 Soldes bancaires',        sub: 'Pointage de vos comptes' },
            { id: 'dep-revenus',     label: '💰 Revenu',                   sub: 'Saisie & stats du mois' },
            { id: 'dep-saisie',      label: '➕ Ajouter une dépense',     sub: 'Formulaire de saisie' },
            { id: 'dep-etat-cat',    label: 'État des catégories',        sub: 'Budget par catégorie' },
            { id: 'dep-comparaison', label: '📊 Comparaison mois à mois', sub: 'Comparaison entre deux mois' },
            { id: 'dep-regle5030',   label: '⚖️ Règle 50 / 30 / 20',     sub: 'Analyse budgétaire' },
            { id: 'dep-recurrentes', label: '🔄 Dépenses Récurrentes',    sub: 'Charges fixes & abonnements' },
            { id: 'dep-analyse',     label: '🔍 Analyse des dépenses',    sub: 'Graphique par période' },
            { id: 'dep-historique',  label: '📋 Historique',              sub: 'Toutes les transactions' },
            { id: 'dep-hist-revenus',label: '📊 Historique Revenus',      sub: 'Cashflow mensuel' },
        ],
        'pea': [
            { id: 'pea-stats',      label: 'Stats PEA',                    sub: 'Valeur, investi, gain' },
            { id: 'pea-saisie',     label: 'Mise à jour PEA',              sub: 'Saisie valeur & investi' },
            { id: 'pea-lignes',     label: '📋 Lignes du Portefeuille',    sub: 'Actions & plus-values' },
            { id: 'pea-graphique',  label: 'Évolution PEA',                sub: 'Graphique valeur vs investi' },
            { id: 'pea-historique', label: '📋 Historique PEA',            sub: 'Entrées historiques' },
        ],
        'patrimoine': [
            { id: 'pat-stats',      label: 'Vue Patrimoine',           sub: 'Total, comptes, graphique' },
            { id: 'pat-barre',      label: 'Répartition du patrimoine',sub: 'Liquidités vs investissements' },
            { id: 'pat-saisie',     label: 'Mise à jour',              sub: 'Saisie mensuelle' },
            { id: 'pat-evol',       label: 'Évolution du Patrimoine',  sub: 'Graphique par compte' },
            { id: 'pat-historique', label: 'Historique Patrimoine',    sub: 'Tableau historique' },
        ],
        'bilan': [
            { id: 'bilan-annuel',     label: '🏅 Ton année',          sub: 'L\'année en un coup d\'œil' },
            { id: 'bilan-rapport',    label: '📄 Bilan & rapport',    sub: 'Bilan annuel et rapport mensuel' },
            { id: 'bilan-objectifs',  label: '🎯 Objectifs',          sub: 'Suivi des objectifs' },
            { id: 'bilan-notes',      label: '📝 Notes',              sub: 'Journal financier' },
        ],
    },

    /* ── Layout par défaut (référence pour reset) ───────────────────────── */
    _defaultLayout: {
        'dashboard':  [['dash-hero'],['dash-stats'],['dash-alertes'],['dash-evol','dash-repart'],['dash-dep-budget'],['dash-heatmap']],
        'depenses':   [['dep-pointage'],['dep-revenus','dep-saisie'],['dep-etat-cat'],['dep-comparaison','dep-regle5030','dep-recurrentes'],['dep-analyse'],['dep-historique'],['dep-hist-revenus']],
        'pea':        [['pea-stats'],['pea-saisie'],['pea-graphique'],['pea-historique']],
        'patrimoine': [['pat-stats'],['pat-historique']],
        'bilan':      [['bilan-annuel'],['bilan-rapport'],['bilan-objectifs'],['bilan-notes']],
    },

    /* ══════════════════════════════════════════════════════════════════════
       VAULT LAYOUT EDITOR — éditeur de mise en page visuel
       Remplace l'ancien système toggle + ordre linéaire
       ══════════════════════════════════════════════════════════════════════ */

    openTabCustomizer(tabId) {
        const config  = this._tabCardsConfig[tabId];
        if (!config) return;
        const cardMap = {};
        config.forEach(c => cardMap[c.id] = c);

        const currentLayout = JSON.parse(JSON.stringify(
            this.data.cardLayout?.[tabId] || this._defaultLayout[tabId] || config.map(c => [c.id])
        ));
        const hiddenSet = new Set(Object.keys(this.data.hiddenCards?.[tabId] || {}));
        const tabNames  = { dashboard:'Dashboard', depenses:'Budget', pea:'PEA', patrimoine:'Patrimoine', bilan:'Bilan' };

        let modal = document.getElementById('vleModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'vleModal';
            modal.className = 'modal';
            modal.style.cssText = 'z-index:2000;max-width:580px;width:95%;max-height:92vh;';
            document.body.appendChild(modal);
        }

        const rowsHTML = currentLayout.map(row => {
            const chips = row.filter(id => !hiddenSet.has(id) && cardMap[id]).map(id =>
                `<div class="vle-chip" draggable="true" data-card-id="${id}">
                    <span class="vle-handle">⠿</span>
                    <span class="vle-chip-label">${cardMap[id].label}</span>
                    <span class="vle-chip-rm">✕</span>
                </div>`
            ).join('');
            return chips
                ? `<div class="vle-row">${chips}</div>`
                : `<div class="vle-row vle-row-empty"><span class="vle-empty-hint">Glisse une carte ici</span></div>`;
        }).join('');

        const poolHTML = [...hiddenSet].filter(id => cardMap[id]).map(id =>
            `<div class="vle-pool-chip" data-card-id="${id}">${cardMap[id].label}</div>`
        ).join('');

        modal.innerHTML = `
          <div class="modal-header" style="padding:1.5rem 1.75rem 1rem;display:flex;justify-content:space-between;align-items:flex-start;gap:1rem">
            <div>
              <div style="font-size:.58rem;font-family:DM Mono,monospace;color:var(--text-tertiary);text-transform:uppercase;letter-spacing:.12em;margin-bottom:.3rem">Mise en page · ${tabNames[tabId]||tabId}</div>
              <h2 class="modal-title" style="font-size:1rem;font-family:'Outfit',sans-serif;font-weight:700">Éditeur de disposition</h2>
            </div>
            <div style="font-size:.72rem;color:var(--text-secondary);line-height:1.55;text-align:right;max-width:210px">
              <strong>⠿</strong> glisser · même ligne = côté à côté · <strong>✕</strong> masquer
            </div>
          </div>
          <div class="modal-body" style="padding:.75rem 1.25rem 1rem;overflow-y:auto">
            <div id="vle-canvas" style="display:flex;flex-direction:column;gap:.4rem">
              ${rowsHTML}
              <div class="vle-new-row-zone" id="vle-new-row-zone">＋ Nouvelle ligne — dépose ici</div>
            </div>
            <div id="vle-pool-wrap" style="${hiddenSet.size > 0 ? '' : 'display:none'}">
              <div style="font-size:.58rem;font-family:DM Mono,monospace;color:var(--text-tertiary);text-transform:uppercase;letter-spacing:.12em;margin:.85rem 0 .5rem">Masquées — clique pour remettre</div>
              <div id="vle-pool" style="display:flex;flex-wrap:wrap;gap:.4rem">${poolHTML}</div>
            </div>
          </div>
          <div class="modal-footer" style="padding:.85rem 1.25rem 1.25rem;display:flex;gap:.6rem;align-items:center">
            <button class="vp-btn-cancel" onclick="app._vleReset('${tabId}')" style="margin-right:auto;font-size:.72rem">🔄 Réinitialiser</button>
            <button class="vp-btn-cancel" onclick="app._vleClose()">Annuler</button>
            <button class="vp-btn-save"   onclick="app._vleSave('${tabId}')">✅ Appliquer</button>
          </div>`;

        modal.classList.add('active');
        document.getElementById('overlay').classList.add('active');
        document.getElementById('overlay').onclick = () => app._vleClose();
        this._vleInitDnd(modal, cardMap);
    },

    /* ── Drag & Drop interne du layout editor ──────────────────────────── */
    _vleInitDnd(modal, cardMap) {
        let src = null;
        const canvas = modal.querySelector('#vle-canvas');

        const attachChip = (chip) => {
            chip.addEventListener('dragstart', e => {
                src = chip; chip.classList.add('vle-dragging');
                e.dataTransfer.effectAllowed = 'move';
            });
            chip.addEventListener('dragend', () => {
                src = null; chip.classList.remove('vle-dragging');
                canvas.querySelectorAll('.vle-drop-on').forEach(r => r.classList.remove('vle-drop-on'));
                this._vleClean(canvas);
            });
            chip.querySelector('.vle-chip-rm').addEventListener('click', () => {
                const id    = chip.dataset.cardId;
                const label = chip.querySelector('.vle-chip-label').textContent;
                chip.remove();
                this._vleClean(canvas);
                this._vleToPool(modal, id, label, cardMap, canvas, attachChip, attachRow);
            });
        };

        const attachRow = (row) => {
            row.addEventListener('dragover', e => {
                if (!src) return;
                e.preventDefault();
                canvas.querySelectorAll('.vle-drop-on').forEach(r => r.classList.remove('vle-drop-on'));
                row.classList.add('vle-drop-on');
                // Insertion positionnelle dans la ligne
                const chips = [...row.querySelectorAll('.vle-chip')].filter(c => c !== src);
                const after = chips.find(c => e.clientX < c.getBoundingClientRect().left + c.getBoundingClientRect().width / 2);
                row.querySelector('.vle-empty-hint')?.remove();
                row.classList.remove('vle-row-empty');
                if (after) row.insertBefore(src, after);
                else        row.appendChild(src);
            });
            row.addEventListener('dragleave', e => {
                if (!row.contains(e.relatedTarget)) row.classList.remove('vle-drop-on');
            });
            row.addEventListener('drop', e => { e.preventDefault(); row.classList.remove('vle-drop-on'); });
        };

        // Zone "nouvelle ligne"
        const newZone = modal.querySelector('#vle-new-row-zone');
        newZone.addEventListener('dragover', e => { if (src) { e.preventDefault(); newZone.classList.add('vle-drop-on'); } });
        newZone.addEventListener('dragleave', () => newZone.classList.remove('vle-drop-on'));
        newZone.addEventListener('drop', e => {
            e.preventDefault(); newZone.classList.remove('vle-drop-on');
            if (!src) return;
            const row = document.createElement('div'); row.className = 'vle-row';
            row.appendChild(src); canvas.insertBefore(row, newZone); attachRow(row);
            this._vleClean(canvas);
        });

        canvas.querySelectorAll('.vle-row').forEach(attachRow);
        canvas.querySelectorAll('.vle-chip').forEach(attachChip);
        modal._attachChip = attachChip; modal._attachRow = attachRow;

        // Pool — clique pour remettre
        modal.querySelectorAll('.vle-pool-chip').forEach(pc => this._vlePoolClick(pc, modal, cardMap, canvas, attachChip, attachRow));
    },

    _vleToPool(modal, id, label, cardMap, canvas, attachChip, attachRow) {
        const wrap = modal.querySelector('#vle-pool-wrap');
        const pool = modal.querySelector('#vle-pool');
        if (wrap) wrap.style.display = '';
        const pc = document.createElement('div');
        pc.className = 'vle-pool-chip'; pc.dataset.cardId = id; pc.textContent = label;
        this._vlePoolClick(pc, modal, cardMap, canvas, attachChip, attachRow);
        if (pool) pool.appendChild(pc);
    },

    _vlePoolClick(pc, modal, cardMap, canvas, attachChip, attachRow) {
        pc.addEventListener('click', () => {
            const id    = pc.dataset.cardId;
            const label = cardMap[id]?.label || id;
            const chip  = document.createElement('div');
            chip.className = 'vle-chip'; chip.draggable = true; chip.dataset.cardId = id;
            chip.innerHTML = `<span class="vle-handle">⠿</span><span class="vle-chip-label">${label}</span><span class="vle-chip-rm">✕</span>`;
            const row = document.createElement('div'); row.className = 'vle-row';
            row.appendChild(chip);
            const zone = canvas.querySelector('#vle-new-row-zone');
            canvas.insertBefore(row, zone);
            attachRow(row); attachChip(chip);
            pc.remove();
            const pool = modal.querySelector('#vle-pool');
            if (pool && !pool.children.length) { const w = modal.querySelector('#vle-pool-wrap'); if (w) w.style.display = 'none'; }
        });
    },

    _vleClean(canvas) {
        canvas.querySelectorAll('.vle-row').forEach(row => {
            if (!row.querySelector('.vle-chip')) {
                row.classList.add('vle-row-empty');
                if (!row.querySelector('.vle-empty-hint')) {
                    row.innerHTML = '<span class="vle-empty-hint">Ligne vide — sera supprimée</span>';
                }
            } else {
                row.classList.remove('vle-row-empty');
            }
        });
    },

    _vleClose() {
        const m = document.getElementById('vleModal');
        if (m) m.classList.remove('active');
        document.getElementById('overlay').classList.remove('active');
        document.getElementById('overlay').onclick = null;
    },

    _vleSave(tabId) {
        const canvas = document.getElementById('vle-canvas');
        if (!canvas) return;
        const newLayout = [];
        canvas.querySelectorAll('.vle-row').forEach(row => {
            const ids = [...row.querySelectorAll('.vle-chip')].map(c => c.dataset.cardId);
            if (ids.length) newLayout.push(ids);
        });
        if (!newLayout.length) { this.notify('⚠️ La mise en page ne peut pas être vide !', 'warning'); return; }
        const newHidden = {};
        const pool = document.getElementById('vle-pool');
        pool?.querySelectorAll('.vle-pool-chip').forEach(c => { newHidden[c.dataset.cardId] = true; });
        if (!this.data.cardLayout)  this.data.cardLayout  = {};
        if (!this.data.hiddenCards) this.data.hiddenCards = {};
        this.data.cardLayout[tabId]  = newLayout;
        this.data.hiddenCards[tabId] = newHidden;
        this.save();
        this.applyLayout(tabId);
        this._vleClose();
        const total = this._tabCardsConfig[tabId]?.length || 0;
        this.notify(`✅ Mise en page appliquée — ${newLayout.length} ligne${newLayout.length > 1 ? 's' : ''}, ${total - Object.keys(newHidden).length}/${total} visibles`, 'success');
    },

    _vleReset(tabId) {
        if (!this.data.cardLayout)  this.data.cardLayout  = {};
        if (!this.data.hiddenCards) this.data.hiddenCards = {};
        this.data.cardLayout[tabId]  = JSON.parse(JSON.stringify(this._defaultLayout[tabId] || []));
        this.data.hiddenCards[tabId] = {};
        this.save();
        this.applyLayout(tabId);
        this._vleClose();
        this.notify('Mise en page réinitialisée', 'success');
    },

    /* ── applyLayout — applique cardLayout au DOM ───────────────────────── */
    applyLayout(tabId) {
        const tab = document.getElementById('tab-' + tabId);
        if (!tab) return;
        const layout = this.data.cardLayout?.[tabId] || this._defaultLayout[tabId] || [];
        // Patrimoine et Bilan n'ont plus de bouton « Personnaliser » : aucune carte ne doit y rester masquée
        const hidden = ['patrimoine', 'bilan'].includes(tabId) ? {} : (this.data.hiddenCards?.[tabId] || {});

        // 1. Collecter les cartes DIRECTES de cet onglet (top-level ou dans un vault-layout-row)
        //    On cherche uniquement les enfants directs du tab, ou enfants directs d'un vault-layout-row enfant du tab
        const cardEls = {};
        const collectCards = (parent) => {
            [...parent.children].forEach(el => {
                if (el.dataset && el.dataset.cardId) {
                    cardEls[el.dataset.cardId] = el;
                } else if (el.classList && el.classList.contains('vault-layout-row')) {
                    collectCards(el); // descend dans les rows existantes
                }
            });
        };
        collectCards(tab);

        // 2. Sortir toutes les cartes de leurs vault-layout-row et les stocker hors DOM
        const fragment = document.createDocumentFragment();
        Object.values(cardEls).forEach(el => fragment.appendChild(el));
        tab.querySelectorAll('.vault-layout-row').forEach(row => row.remove());

        // 3. Appliquer les classes hidden/visible
        const config = this._tabCardsConfig[tabId] || [];
        config.forEach(card => {
            const el = cardEls[card.id];
            if (!el) return;
            if (hidden[card.id]) el.classList.add('tab-card-hidden');
            else                  el.classList.remove('tab-card-hidden');
        });

        // 4. Réinsérer dans l'ordre du layout
        //    On place APRÈS le tab-customize-bar s'il existe, sinon à la fin
        const anchor = tab.querySelector('.tab-customize-bar');
        layout.forEach(rowIds => {
            const vis = rowIds.filter(id => !hidden[id] && cardEls[id]);
            if (!vis.length) {
                // Ligne entièrement cachée : on insère quand même les cartes (cachées)
                rowIds.filter(id => cardEls[id]).forEach(id => {
                    anchor ? anchor.after(cardEls[id]) : tab.appendChild(cardEls[id]);
                });
                return;
            }
            if (vis.length === 1 && rowIds.length === 1) {
                // Carte seule sur sa ligne
                anchor ? tab.insertBefore(cardEls[vis[0]], null) : tab.appendChild(cardEls[vis[0]]);
                tab.appendChild(cardEls[vis[0]]);
            } else {
                // Plusieurs cartes côte à côte
                const row = document.createElement('div');
                row.className = 'vault-layout-row';
                // Ajouter TOUTES les cartes de la ligne (visibles + cachées) dans la row
                rowIds.filter(id => cardEls[id]).forEach(id => row.appendChild(cardEls[id]));
                tab.appendChild(row);
            }
        });

        // 5. Cartes absentes du layout (nouvelles cartes ajoutées plus tard) → fin du tab
        config.forEach(card => {
            if (cardEls[card.id] && !cardEls[card.id].parentElement) {
                tab.appendChild(cardEls[card.id]);
            }
        });

        // 6. Masquer les vault-layout-row entièrement cachés
        tab.querySelectorAll('.vault-layout-row').forEach(row => {
            const allHidden = [...row.querySelectorAll('[data-card-id]')].every(el => el.classList.contains('tab-card-hidden'));
            row.style.display = allHidden ? 'none' : '';
        });
    },

    applyAllLayouts() {
        Object.keys(this._tabCardsConfig).forEach(tabId => this.applyLayout(tabId));
    },

    /* ── Shims de compatibilité ─────────────────────────────────────────── */
    applyTabCards(tabId)  { this.applyLayout(tabId); },
    applyAllTabCards()    { this.applyAllLayouts(); },
    applyCardOrder(tabId) { /* géré par applyLayout */ },
    applyAllCardOrder()   { this.applyAllLayouts(); },
    closeTabCustomizer()  { this._vleClose(); },

    _chartSeriesConfig: {
        'chart-patrimoine':    [{label:'Patrimoine'}],
        'chart-depenses-budget':[{label:'Barres — couleur début'},{label:'Barres — couleur fin'}],
        'chart-pea':           [{label:'Valeur PEA'},{label:'Investi'}],
        'chart-benchmark':     [{label:'Mon PEA'},{label:'MSCI World'},{label:'S&P 500'}],
        'chart-heatmap':       [{label:'Couleur de la heatmap'}],
    },

    _chartNames: {
        'chart-patrimoine':    'Évolution Patrimoine',
        'chart-depenses-budget':'Dépenses vs Budget',
        'chart-pea':           'Évolution PEA',
        'chart-benchmark':     'Benchmark vs Indices',
        'chart-pat-evol':      'Évolution par compte',
        'chart-heatmap':       '🌡 Heatmap annuelle',
    },

    getChartCustomColors(chartId) {
        const theme = this.data.parametres.theme || 'light';
        return this.data.chartColors?.[theme]?.[chartId] || null;
    },

    setChartCustomColors(chartId, colors) {
        const theme = this.data.parametres.theme || 'light';
        if (!this.data.chartColors) this.data.chartColors = {};
        if (!this.data.chartColors[theme]) this.data.chartColors[theme] = {};
        this.data.chartColors[theme][chartId] = colors;
        this.save();
    },

    _refreshSingleChart(chartId) {
        const map = {
            'chart-patrimoine':      () => this.chartPatrimoine(),
            'chart-repartition':     () => this.chartRepartition(),
            'chart-depenses-budget': () => this.chartDepensesBudget(),
            'chart-pea':             () => this.chartPEA(),
            'chart-pat-evol':        () => this.chartPatEv(),
            'chart-benchmark':       () => this.refreshBenchmark(),
            'chart-heatmap':         () => this.applyHeatmapColor(),
        };
        const fn = map[chartId];
        if (fn) fn(); else this.refreshCharts();
    },

    _updateChartColorBtn(chartId) {
        const btn = document.getElementById('ccbtn-' + chartId);
        if (!btn) return;
        const custom = this.getChartCustomColors(chartId);
        btn.classList.toggle('has-custom', !!(custom && custom.length));
    },

    _currentPickerChartId: null,

    // Convertit n'importe quel format couleur (hex, rgb, rgba, css var) en hex 6 chiffres valide pour input[type=color]
    _toHexColor(color) {
        if (!color) return '#3f51b5';
        const c = color.trim();
        // Déjà un hex court ou long
        if (/^#[0-9a-fA-F]{6}$/.test(c)) return c;
        if (/^#[0-9a-fA-F]{3}$/.test(c)) {
            return '#' + c[1]+c[1]+c[2]+c[2]+c[3]+c[3];
        }
        // rgb() ou rgba() — on ignore le canal alpha
        const m = c.match(/rgba?\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
        if (m) {
            return '#' + [m[1],m[2],m[3]].map(n => parseInt(n).toString(16).padStart(2,'0')).join('');
        }
        // CSS variable ou autre format non supporté → on lit la valeur calculée via un élément temporaire
        try {
            const tmp = document.createElement('div');
            tmp.style.display = 'none';
            tmp.style.color = c;
            document.body.appendChild(tmp);
            const computed = getComputedStyle(tmp).color;
            document.body.removeChild(tmp);
            const m2 = computed.match(/rgba?\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
            if (m2) return '#' + [m2[1],m2[2],m2[3]].map(n => parseInt(n).toString(16).padStart(2,'0')).join('');
        } catch(e) {}
        return '#3f51b5'; // fallback indigo
    },

    openChartColorPicker(chartId) {
        this._currentPickerChartId = chartId;
        const seriesConfig = chartId === 'chart-pat-evol'
            ? (this.data.comptes || []).map(c => ({label: c}))
            : (this._chartSeriesConfig[chartId] || [{label:'Couleur'}]);
        const custom   = this.getChartCustomColors(chartId);
        const fallback = this._getChartFallbackColors(chartId, seriesConfig.length);
        // Toutes les couleurs de la palette converties en hex valide pour input[type=color]
        const rawPalette = this.getThemePalette().concat([
            '#f472b6','#fb923c','#34d399','#818cf8','#f87171',
            '#00ffff','#ffff00','#00ff88','#ff6600','#c084fc','#e879f9',
            '#38bdf8','#4ade80','#fbbf24','#f43f5e','#a78bfa','#2dd4bf'
        ]);
        const palette = rawPalette.map(c => this._toHexColor(c));

        let modal = document.getElementById('chartColorModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'chartColorModal';
            modal.className = 'modal';
            modal.style.cssText = 'z-index:2000;border-radius:20px;max-width:520px;';
            document.body.appendChild(modal);
        }

        const titleName = this._chartNames[chartId] || chartId;

        modal.innerHTML = `
            <div class="modal-header" style="display:flex;align-items:center;justify-content:space-between">
                <h2 class="modal-title" style="font-family:'Outfit',sans-serif">🎨 ${titleName}</h2>
                <button onclick="app.resetChartColors()" style="font-size:.72rem;font-family:'DM Mono',monospace;text-transform:uppercase;letter-spacing:.06em;color:var(--text-tertiary);background:none;border:none;cursor:pointer;padding:.3rem .6rem;border-radius:8px" onmouseover="this.style.color='var(--danger)'" onmouseout="this.style.color='var(--text-tertiary)'">↩ Réinitialiser</button>
            </div>
            <div class="modal-body">
                <p style="margin-bottom:1.25rem;color:var(--text-secondary);font-size:.9rem">
                    Clique sur une pastille pour choisir parmi la palette ou utilise le sélecteur personnalisé.
                </p>
                ${seriesConfig.map((s, i) => {
                    const currentColor = this._toHexColor(custom?.[i] || fallback[i] || palette[i % palette.length]);
                    return `
                    <div style="margin-bottom:1.25rem;padding:1rem;background:var(--bg-primary);border-radius:14px;border:1px solid var(--border-color)">
                        <div style="display:flex;align-items:center;gap:.75rem;margin-bottom:.75rem">
                            <div id="cc-preview-${i}" style="width:28px;height:28px;border-radius:50%;background:${currentColor};border:2px solid var(--border-color);flex-shrink:0"></div>
                            <span style="font-weight:700;font-size:1rem">${s.label}</span>
                            <input type="color" id="cc-input-${i}" value="${currentColor}"
                                style="margin-left:auto;width:40px;height:32px;border:none;border-radius:8px;cursor:pointer;background:none;padding:2px"
                                oninput="document.getElementById('cc-preview-${i}').style.background=this.value;document.getElementById('cc-hex-${i}').textContent=this.value">
                        </div>
                        <div style="display:flex;flex-wrap:wrap;gap:.4rem;margin-bottom:.5rem">
                            ${palette.map(color => `
                                <div onclick="
                                    document.getElementById('cc-input-${i}').value='${color}';
                                    document.getElementById('cc-preview-${i}').style.background='${color}';
                                    document.getElementById('cc-hex-${i}').textContent='${color}'
                                " style="width:24px;height:24px;border-radius:6px;background:${color};cursor:pointer;border:2px solid transparent;transition:transform .15s;flex-shrink:0"
                                   onmouseover="this.style.transform='scale(1.2)';this.style.border='2px solid white'"
                                   onmouseout="this.style.transform='scale(1)';this.style.border='2px solid transparent'"
                                   title="${color}"></div>
                            `).join('')}
                        </div>
                        <div style="font-size:.75rem;color:var(--text-tertiary)" id="cc-hex-${i}">${currentColor}</div>
                    </div>`;
                }).join('')}
            </div>
            <div class="modal-footer">
                <button class="vp-btn-cancel" onclick="app.closeChartColorPicker()">Annuler</button>
                <button class="vp-btn-save" onclick="app.saveChartColorPicker()">✅ Appliquer</button>
            </div>
        `;

        modal.classList.add('active');
        document.getElementById('overlay').classList.add('active');
        document.getElementById('overlay').onclick = () => app.closeChartColorPicker();
    },

    closeChartColorPicker() {
        const modal = document.getElementById('chartColorModal');
        if (modal) modal.classList.remove('active');
        document.getElementById('overlay').classList.remove('active');
        document.getElementById('overlay').onclick = null;
    },

    saveChartColorPicker() {
        const chartId = this._currentPickerChartId;
        if (!chartId) return;
        const seriesConfig = chartId === 'chart-pat-evol'
            ? (this.data.comptes || [])
            : (this._chartSeriesConfig[chartId] || [{}]);
        const colors = seriesConfig.map((_, i) => {
            const el = document.getElementById('cc-input-' + i);
            return el ? el.value : '#3f51b5';
        });
        this.setChartCustomColors(chartId, colors);
        this._updateChartColorBtn(chartId);
        this.closeChartColorPicker();
        this._refreshSingleChart(chartId);
        this.notify('Couleurs enregistrées ✓', 'success');
    },

    resetChartColors() {
        const chartId = this._currentPickerChartId;
        if (!chartId) return;
        const theme = this.data.parametres.theme || 'light';
        if (this.data.chartColors?.[theme]?.[chartId]) {
            delete this.data.chartColors[theme][chartId];
            this.save();
        }
        this._updateChartColorBtn(chartId);
        this.closeChartColorPicker();
        this._refreshSingleChart(chartId);
        this.notify('Couleurs réinitialisées', 'info');
    },

    _getChartFallbackColors(chartId, n) {
        const c = this.getChartColors();
        const map = {
            'chart-patrimoine':    [c.primary],
            'chart-depenses-budget':[c.primary, c.secondary],
            'chart-pea':           [c.primary, c.secondary],
            'chart-benchmark':     [c.primary, c.secondary, c.tertiary],
            'chart-heatmap':       ['#3f51b5'],
        };
        if (map[chartId]) return map[chartId];

        return this.getThemePalette().slice(0, n);
    },

    _refreshAllChartColorBtns() {
        const ids = ['chart-patrimoine','chart-depenses-budget','chart-pea','chart-benchmark',
                     'chart-pat-evol','chart-heatmap'];
        ids.forEach(id => this._updateChartColorBtn(id));
    },

    _toRgba(color, alpha) {
        const c = color.trim();
        if (c.startsWith('rgb')) {
            const nums = c.match(/[\d.]+/g);
            return `rgba(${nums[0]},${nums[1]},${nums[2]},${alpha})`;
        }
        const hex = c.replace('#','');
        if (hex.length === 3) {
            const r = parseInt(hex[0]+hex[0],16), g = parseInt(hex[1]+hex[1],16), b = parseInt(hex[2]+hex[2],16);
            return `rgba(${r},${g},${b},${alpha})`;
        }
        if (hex.length === 6) {
            const r = parseInt(hex.substr(0,2),16), g = parseInt(hex.substr(2,2),16), b = parseInt(hex.substr(4,2),16);
            return `rgba(${r},${g},${b},${alpha})`;
        }
        return c;
    },

    getChartColors() {
        const style   = getComputedStyle(document.body);
        const get     = (v) => style.getPropertyValue(v).trim();
        const p1      = get('--accent-gradient-start') || get('--accent-primary') || '#3f51b5';
        const p2      = get('--accent-gradient-end')   || get('--accent-secondary') || '#7c4dff';
        const p3      = get('--accent-secondary')      || p1;
        const success = get('--success') || '#00c853';
        const warning = get('--warning') || '#ff9800';
        const dark    = this.isDarkMode();
        const self    = this;
        return {
            primary:     p1,
            secondary:   p2,
            tertiary:    p3,
            quaternary:  success,
            success,
            warning,
            info:        p2,
            gridColor:   dark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)',
            tickColor:   get('--text-tertiary')  || '#7891ab',
            legendColor: get('--text-primary')   || '#1e3a5f',
            bg1: (ctx) => {
                const g = ctx.chart.ctx.createLinearGradient(0,0,0,300);
                g.addColorStop(0, self._toRgba(p1, dark ? 0.35 : 0.28));
                g.addColorStop(1, self._toRgba(p1, 0));
                return g;
            },
            bg2: self._toRgba(p2, dark ? 0.18 : 0.12),
            bg3: (ctx) => {
                const g = ctx.chart.ctx.createLinearGradient(0,0,0,300);
                g.addColorStop(0, self._toRgba(p3, dark ? 0.30 : 0.22));
                g.addColorStop(1, self._toRgba(p3, 0));
                return g;
            },
            bgSuccess: (ctx) => {
                const g = ctx.chart.ctx.createLinearGradient(0,0,0,300);
                g.addColorStop(0, self._toRgba(success, 0.30));
                g.addColorStop(1, self._toRgba(success, 0));
                return g;
            },
            bgWarning: (ctx) => {
                const g = ctx.chart.ctx.createLinearGradient(0,0,0,300);
                g.addColorStop(0, self._toRgba(warning, 0.30));
                g.addColorStop(1, self._toRgba(warning, 0));
                return g;
            }
        };
    },

    getThemePalette() {
        const style = getComputedStyle(document.body);
        const get   = (v) => style.getPropertyValue(v).trim();
        const p1 = get('--accent-gradient-start') || '#3f51b5';
        const p2 = get('--accent-gradient-end')   || '#7c4dff';
        const p3 = get('--accent-secondary')      || '#5c6bc0';
        const suc  = get('--success')  || '#00c853';
        const warn = get('--warning')  || '#ff9800';
        const dang = get('--danger')   || '#f44336';
        return [p1, suc, warn, p2, dang, p3,
                this._toRgba(p1,0.85), this._toRgba(suc,0.85),
                this._toRgba(warn,0.85), this._toRgba(p2,0.85)];
    },

    getChartScaleOptions() {
        const c = this.getChartColors();
        return {
            x: { ticks: { color: c.tickColor }, grid: { color: c.gridColor } },
            y: { ticks: { color: c.tickColor }, grid: { color: c.gridColor } }
        };
    },

    getChartLegendOptions() {
        const c = this.getChartColors();
        return { position: 'top', labels: { color: c.legendColor, font: { family: 'Inter' } } };
    },
    refreshCharts() {
        this.chartPatrimoine();
        this.chartRepartition();
        this.chartDepensesBudget();
        this.chartPEA();
        this.chartPatEv();
    },

    chartPatrimoine() {
        const data = [...this.data.patrimoine].sort((a, b) => (a.date||a.mois).localeCompare(b.date||b.mois));
        const labels = data.map(p => new Date(p.date||p.mois).toLocaleDateString('fr-FR', {day:'numeric', month:'short', year:'2-digit'}));
        const values = data.map(p => p.total);
        const c = this.getChartColors();
        const _cc0 = this.getChartCustomColors('chart-patrimoine');
        const _p0 = _cc0?.[0] || c.primary;
        const _self0 = this;
        if (this.charts.pat) this.charts.pat.destroy();
        const ctx = document.getElementById('chart-patrimoine').getContext('2d');
        this.charts.pat = new Chart(ctx, {
            type: 'line',
            data: {
                labels,
                datasets: [{
                    label: 'Patrimoine',
                    data: values,
                    borderColor: _p0,
                    backgroundColor: (ctx2) => { const g=ctx2.chart.ctx.createLinearGradient(0,0,0,300); g.addColorStop(0,_self0._toRgba(_p0,0.30)); g.addColorStop(1,_self0._toRgba(_p0,0)); return g; },
                    fill: true, tension: 0.4, borderWidth: 3
                }]
            },
            options: {
                responsive: true, maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: this.getChartScaleOptions()
            }
        });
    },

    chartRepartition() {
        if (this.data.patrimoine.length === 0) return;
        const dernier = [...this.data.patrimoine].sort((a, b) => { const mc = b.mois.localeCompare(a.mois); return mc !== 0 ? mc : (b.date||b.mois).localeCompare(a.date||a.mois); })[0];
        const labels = [];
        const values = [];
        this.data.comptes.forEach(compte => {
            const val = dernier[compte] || 0;
            if (val > 0) { labels.push(compte); values.push(val); }
        });

        const defaultDarkColors = this.getThemePalette().concat(['#f472b6','#fb923c','#818cf8','#f87171']);
        const defaultLightColors = this.getThemePalette();
        const bgColors = labels.map((label, i) => {
            if (this.data.categorieColors && this.data.categorieColors[label]) {
                return this.data.categorieColors[label];
            }
            return this.isDarkMode() ? defaultDarkColors[i % defaultDarkColors.length] : defaultLightColors[i % defaultLightColors.length];
        });
        if (this.charts.rep) this.charts.rep.destroy();
        const ctx = document.getElementById('chart-repartition').getContext('2d');
        this.charts.rep = new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels,
                datasets: [{ data: values, backgroundColor: bgColors, borderWidth: 0 }]
            },
            options: {
                responsive: true, maintainAspectRatio: false, cutout: '70%',
                plugins: {
                    legend: this.getChartLegendOptions(),
                    tooltip: { callbacks: { label: function(ctx) {
                        const total = ctx.dataset.data.reduce((a,b) => a+b, 0);
                        return ctx.label + ': ' + ((ctx.parsed/total)*100).toFixed(1) + '%';
                    }}}
                }
            }
        });
    },

    ouvrirCouleursCategoriesDonut() {
        if (!this.data.categorieColors) this.data.categorieColors = {};
        const dark = this.isDarkMode();

        const palette = this.getThemePalette().concat([
            '#f472b6','#fb923c','#34d399','#818cf8','#f87171',
            '#00ffff','#ffff00','#00ff88','#ff6600','#c084fc'
        ]);

        let colorModal = document.getElementById('colorModal');
        if (!colorModal) {
            colorModal = document.createElement('div');
            colorModal.id = 'colorModal';
            colorModal.className = 'modal';
            colorModal.style.cssText = 'z-index:2000;border-radius:20px;max-width:520px;';
            document.body.appendChild(colorModal);
        }

        colorModal.innerHTML = `
            <div class="modal-header">
                <h2 class="modal-title" style="font-family:'Outfit',sans-serif">🎨 Couleurs des catégories</h2>
            </div>
            <div class="modal-body">
                <p style="margin-bottom:1.25rem;color:var(--text-secondary);font-size:0.9rem">
                    Clique sur une pastille pour choisir parmi la palette ou utilise le sélecteur personnalisé.
                </p>
                ${this.data.comptes.map((compte, i) => {
                    const currentColor = (this.data.categorieColors[compte]) || palette[i % palette.length];
                    return `
                    <div style="margin-bottom:1.25rem;padding:1rem;background:var(--bg-primary);border-radius:14px;border:1px solid var(--border-color)">
                        <div style="display:flex;align-items:center;gap:0.75rem;margin-bottom:0.75rem">
                            <div id="preview-${i}" style="width:28px;height:28px;border-radius:50%;background:${currentColor};border:2px solid var(--border-color);flex-shrink:0"></div>
                            <span style="font-weight:700;font-size:1rem">${compte}</span>
                            <input type="color" id="color-compte-${i}" value="${currentColor}"
                                style="margin-left:auto;width:40px;height:32px;border:none;border-radius:8px;cursor:pointer;background:none;padding:2px"
                                oninput="document.getElementById('preview-${i}').style.background=this.value;document.getElementById('hex-${i}').textContent=this.value">
                        </div>
                        <div style="display:flex;flex-wrap:wrap;gap:0.4rem;margin-bottom:0.5rem">
                            ${palette.map(color => `
                                <div onclick="
                                    document.getElementById('color-compte-${i}').value='${color}';
                                    document.getElementById('preview-${i}').style.background='${color}';
                                    document.getElementById('hex-${i}').textContent='${color}'
                                " style="width:24px;height:24px;border-radius:6px;background:${color};cursor:pointer;border:2px solid transparent;transition:transform 0.15s;flex-shrink:0"
                                   onmouseover="this.style.transform='scale(1.2)';this.style.border='2px solid white'"
                                   onmouseout="this.style.transform='scale(1)';this.style.border='2px solid transparent'"
                                   title="${color}"></div>
                            `).join('')}
                        </div>
                        <div style="font-size:0.75rem;color:var(--text-tertiary)" id="hex-${i}">${currentColor}</div>
                    </div>`;
                }).join('')}
            </div>
            <div class="modal-footer">
                <button class="btn btn-secondary" onclick="
                    document.getElementById('colorModal').classList.remove('active');
                    document.getElementById('overlay').classList.remove('active');
                ">Annuler</button>
                <button class="vp-btn-save" onclick="app.sauvegarderCouleursCategoriesDonut()">✅ Appliquer</button>
            </div>
        `;

        colorModal.classList.add('active');
        document.getElementById('overlay').classList.add('active');

        document.getElementById('overlay').onclick = () => {
            colorModal.classList.remove('active');
            document.getElementById('overlay').classList.remove('active');
            document.getElementById('overlay').onclick = null;
        };
    },

    sauvegarderCouleursCategoriesDonut() {
        if (!this.data.categorieColors) this.data.categorieColors = {};
        this.data.comptes.forEach((compte, i) => {
            const input = document.getElementById('color-compte-' + i);
            if (input) this.data.categorieColors[compte] = input.value;
        });
        this.save();

        const colorModal = document.getElementById('colorModal');
        if (colorModal) colorModal.classList.remove('active');
        document.getElementById('overlay').classList.remove('active');
        document.getElementById('overlay').onclick = null;
        this.chartRepartition();
        this.notify('Couleurs mises à jour !', 'success');
    },

    chartDepensesBudget() {
        const now = new Date();
        const depenses = this.data.depenses.filter(d => {
            const date = new Date(d.date);
            return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
        });
        const exclus = this.data.categoriesEpargne || ['ÉPARGNE'];

        const categories = Object.keys(this.data.budgets).filter(cat =>
            this.data.budgets[cat] > 0 &&
            !exclus.some(e => cat.toUpperCase().includes(e.toUpperCase()))
        );
        const reel = categories.map(cat => depenses.filter(d => d.categorie === cat).reduce((sum, d) => sum + d.montant, 0));
        const budget = categories.map(cat => this.data.budgets[cat]);
        if (this.charts.depBudget) this.charts.depBudget.destroy();
        const c = this.getChartColors();
        const _ccD = this.getChartCustomColors('chart-depenses-budget');
        const _dGS = _ccD?.[0] || c.primary;
        const _dGE = _ccD?.[1] || c.secondary;
        const ctx = document.getElementById('chart-depenses-budget').getContext('2d');
        this.charts.depBudget = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: categories,
                datasets: [
                    {
                        label: 'Dépensé',
                        data: reel,
                        backgroundColor: (context) => {
                            const g = context.chart.ctx.createLinearGradient(0,0,0,400);
                            g.addColorStop(0, _dGS);
                            g.addColorStop(1, _dGE);
                            return g;
                        },
                        borderRadius: 20, borderSkipped: false
                    },
                    {
                        label: 'Budget',
                        data: budget,
                        backgroundColor: c.gridColor,
                        borderRadius: 20, borderSkipped: false
                    }
                ]
            },
            options: {
                responsive: true, maintainAspectRatio: false,
                plugins: { legend: this.getChartLegendOptions() },
                scales: this.getChartScaleOptions()
            }
        });
    },

    chartPEA() {
        let data = [...this.data.suiviPEA].sort((a, b) => new Date(a.date) - new Date(b.date));

        // Filtre période
        const period = this._peaChartPeriod || 'all';
        if (period !== 'all' && data.length > 0) {
            const now = new Date();
            const cutoff = new Date(now);
            if (period === '6m') cutoff.setMonth(now.getMonth() - 6);
            else if (period === '1a') cutoff.setFullYear(now.getFullYear() - 1);
            data = data.filter(s => new Date(s.date) >= cutoff);
        }

        const labels  = data.map(s => new Date(s.date).toLocaleDateString('fr-FR', {month:'short', year:'2-digit'}));
        const valeurs = data.map(s => s.valeur);
        const investis = data.map(s => s.investi);

        // ── Mise à jour bande stats A2 ──
        const setEl = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
        const setClass = (id, cls) => { const el = document.getElementById(id); if (el) el.className = 'pea-a2-value ' + cls; };
        const setPillClass = (id, cls) => { const el = document.getElementById(id); if (el) el.className = 'pea-a2-pill ' + cls; };

        if (data.length > 0) {
            const dernier = data[data.length - 1];
            const gain = dernier.valeur - dernier.investi;
            const pct  = dernier.investi > 0 ? ((gain / dernier.investi) * 100).toFixed(1) : 0;
            const isPos = gain >= 0;
            const dateLabel = new Date(dernier.date).toLocaleDateString('fr-FR', {month:'long', year:'numeric'});


            setEl('pea-strip-valeur', this.formatCurrency(dernier.valeur));
            setEl('pea-strip-date',   dateLabel);
            setEl('pea-strip-investi', this.formatCurrency(dernier.investi));
            setEl('pea-strip-gain',   (isPos ? '+' : '') + this.formatCurrency(gain));
            setEl('pea-strip-pct',    (isPos ? '▲ +' : '▼ ') + Math.abs(pct) + ' %');

            setClass('pea-strip-gain', isPos ? 'pos' : 'neg');
            setPillClass('pea-strip-pct', isPos ? 'pos' : 'neg');
        } else {
            ['pea-strip-valeur','pea-strip-date','pea-strip-investi','pea-strip-gain','pea-strip-pct']
                .forEach(id => setEl(id, '—'));
        }

        // ── Couleurs personnalisables ──
        const c    = this.getChartColors();
        const _cc  = this.getChartCustomColors('chart-pea');
        const col  = _cc?.[0] || c.primary;   // couleur courbe valeur
        const _self = this;

        if (this.charts.pea) this.charts.pea.destroy();
        const ctx = document.getElementById('chart-pea').getContext('2d');
        const minY = valeurs.length && investis.length
            ? Math.min(...investis) * 0.965
            : 0;

        this.charts.pea = new Chart(ctx, {
            type: 'line',
            data: {
                labels,
                datasets: [
                    // Zone verte : fill entre courbe valeur et ligne investi quand valeur > investi
                    {
                        label: '_zone_gain',
                        data: valeurs.map((v, i) => Math.max(v, investis[i] ?? v)),
                        borderColor: 'transparent',
                        backgroundColor: 'rgba(0,200,83,.13)',
                        fill: '+1',
                        tension: 0.42, pointRadius: 0, borderWidth: 0,
                    },
                    // Ligne investi haute (référence fill vert)
                    {
                        label: '_inv_ref_high',
                        data: investis,
                        borderColor: 'transparent',
                        backgroundColor: 'transparent',
                        fill: false, tension: 0.42, pointRadius: 0, borderWidth: 0,
                    },
                    // Zone rouge : fill entre investi et courbe valeur quand valeur < investi
                    {
                        label: '_zone_perte',
                        data: valeurs.map((v, i) => Math.min(v, investis[i] ?? v)),
                        borderColor: 'transparent',
                        backgroundColor: 'rgba(244,67,54,.1)',
                        fill: '+1',
                        tension: 0.42, pointRadius: 0, borderWidth: 0,
                    },
                    // Ligne investi basse (référence fill rouge)
                    {
                        label: '_inv_ref_low',
                        data: investis,
                        borderColor: 'transparent',
                        backgroundColor: 'transparent',
                        fill: false, tension: 0.42, pointRadius: 0, borderWidth: 0,
                    },
                    // Courbe valeur principale
                    {
                        label: 'Valeur PEA',
                        data: valeurs,
                        borderColor: col,
                        backgroundColor: (ctx2) => {
                            const { chart } = ctx2;
                            const { ctx: cx, chartArea: ca } = chart;
                            if (!ca) return _self._toRgba(col, 0.1);
                            const g = cx.createLinearGradient(0, ca.top, 0, ca.bottom);
                            g.addColorStop(0, _self._toRgba(col, 0.22));
                            g.addColorStop(1, _self._toRgba(col, 0));
                            return g;
                        },
                        borderWidth: 2.8,
                        fill: 'origin',
                        tension: 0.42,
                        pointRadius: valeurs.map((_, i) => i === valeurs.length - 1 ? 5 : 0),
                        pointBackgroundColor: col,
                        pointBorderColor: '#fff',
                        pointBorderWidth: 1.5,
                        pointHoverRadius: 7,
                    },
                    // Courbe investi (pointillé)
                    {
                        label: 'Investi',
                        data: investis,
                        borderColor: 'rgba(120,145,171,.7)',
                        backgroundColor: 'transparent',
                        borderWidth: 1.5,
                        borderDash: [5, 4],
                        fill: false,
                        tension: 0.42,
                        pointRadius: 0,
                        pointHoverRadius: 5,
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        backgroundColor: 'rgba(30,58,95,.95)',
                        titleFont: { family: 'DM Mono', size: 11 },
                        bodyFont: { family: 'Outfit', size: 13, weight: 'bold' },
                        footerFont: { family: 'DM Mono', size: 10 },
                        padding: 14,
                        borderColor: 'rgba(255,255,255,.15)',
                        borderWidth: 1,
                        filter: item => !item.dataset.label?.startsWith('_'),
                        callbacks: {
                            label: ctx2 => {
                                const lbl = ctx2.dataset.label;
                                if (!lbl || lbl.startsWith('_')) return null;
                                return '  ' + lbl + ' : ' + ctx2.parsed.y.toLocaleString('fr-FR') + ' €';
                            },
                            footer: items => {
                                const vItem = items.find(i => i.dataset.label === 'Valeur PEA');
                                const iItem = items.find(i => i.dataset.label === 'Investi');
                                if (!vItem || !iItem) return;
                                const pv  = vItem.parsed.y - iItem.parsed.y;
                                const pct = iItem.parsed.y > 0 ? ((pv / iItem.parsed.y) * 100).toFixed(1) : 0;
                                const s   = pv >= 0 ? '+' : '';
                                return '  Plus-value : ' + s + pv.toLocaleString('fr-FR') + ' € (' + s + pct + ' %)';
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        grid: { display: false },
                        ticks: { color: '#7891ab', font: { family: 'DM Mono', size: 10 } }
                    },
                    y: {
                        min: minY,
                        grid: { color: 'rgba(212,226,237,.45)' },
                        ticks: {
                            color: '#7891ab',
                            font: { family: 'DM Mono', size: 10 },
                            callback: v => (v / 1000).toFixed(0) + 'k €'
                        }
                    }
                }
            }
        });
    },

    chartPatEv() {
        const ctxEl = document.getElementById('chart-pat-evol');
        if (!ctxEl) return;
        const sorted = [...this.data.patrimoine].sort((a, b) => (a.date||a.mois).localeCompare(b.date||b.mois));
        if (!sorted.length) return;
        const labels  = sorted.map(p => new Date(p.date||p.mois).toLocaleDateString('fr-FR', {day:'numeric', month:'short', year:'2-digit'}));
        const liquides = this.data.comptesLiquides || [];
        const totals   = sorted.map(p => p.total || 0);
        const liquid   = sorted.map(p => this.data.comptes.filter(c => liquides.includes(c)).reduce((s,c) => s+(p[c]||0), 0));
        const invest   = sorted.map(p => this.data.comptes.filter(c => !liquides.includes(c)).reduce((s,c) => s+(p[c]||0), 0));
        const _ccEv = this.getChartCustomColors('chart-pat-evol');
        const colTotal = (_ccEv?.[0]) || '#3f51b5';
        const colLiq   = (_ccEv?.[1]) || '#43a047';
        const colInv   = (_ccEv?.[2]) || '#7c4dff';
        if (this.charts.patEv) this.charts.patEv.destroy();
        const ctx = ctxEl.getContext('2d');
        const gradTotal = ctx.createLinearGradient(0,0,0,200);
        gradTotal.addColorStop(0, colTotal+'38'); gradTotal.addColorStop(1, colTotal+'00');
        const gradInv = ctx.createLinearGradient(0,0,0,200);
        gradInv.addColorStop(0, colInv+'28'); gradInv.addColorStop(1, colInv+'00');
        this.charts.patEv = new Chart(ctx, {
            type: 'line',
            data: {
                labels,
                datasets: [
                    { label: 'Total',           data: totals, borderColor: colTotal, backgroundColor: gradTotal, fill: true,  tension: 0.45, borderWidth: 2.5, pointRadius: 3,   pointBackgroundColor: colTotal, pointBorderColor: '#fff', pointBorderWidth: 1.5 },
                    { label: 'Liquidités',       data: liquid, borderColor: colLiq,   backgroundColor: 'transparent',         fill: false, tension: 0.45, borderWidth: 1.8, borderDash: [4,3], pointRadius: 2.5, pointBackgroundColor: colLiq, pointBorderColor: '#fff', pointBorderWidth: 1 },
                    { label: 'Investissements',  data: invest, borderColor: colInv,   backgroundColor: gradInv,   fill: true,  tension: 0.45, borderWidth: 1.8, borderDash: [4,3], pointRadius: 2.5, pointBackgroundColor: colInv, pointBorderColor: '#fff', pointBorderWidth: 1 }
                ]
            },
            options: {
                responsive: true, maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        backgroundColor: 'rgba(255,255,255,0.92)', borderColor: 'rgba(63,81,181,0.18)', borderWidth: 1,
                        titleColor: '#1a1f3a', bodyColor: '#5c6285',
                        titleFont: { family: 'DM Mono', size: 11 }, bodyFont: { family: 'DM Mono', size: 11 }, padding: 10,
                        callbacks: { label: c => ' ' + c.dataset.label + ' : ' + this.formatCurrency(c.parsed.y) }
                    }
                },
                scales: {
                    x: { grid: { color: 'rgba(63,81,181,0.06)' }, ticks: { color: '#9fa8da', font: { family: 'DM Mono', size: 10 } }, border: { display: false } },
                    y: { grid: { color: 'rgba(63,81,181,0.06)' }, ticks: { color: '#9fa8da', font: { family: 'DM Mono', size: 10 }, callback: v => (v/1000).toFixed(0)+'k€' }, border: { display: false } }
                }
            }
        });
    },

    chartPrevPEA(historique, annees) {
        const labels = [];
        const valeurs = [];
        const investis = [];

        for (let i = 0; i <= annees * 12; i += 6) {
            const h = historique[i];
            labels.push('Mois ' + i);
            valeurs.push(h.valeur);
            investis.push(h.investi);
        }

        if (this.charts.prevPea) this.charts.prevPea.destroy();
        const c = this.getChartColors();
        const ctx = document.getElementById('chart-prev-pea').getContext('2d');
        this.charts.prevPea = new Chart(ctx, {
            type: 'line',
            data: {
                labels: labels,
                datasets: [
                    {
                        label: 'Valeur projetée',
                        data: valeurs,
                        borderColor: c.success,
                        backgroundColor: c.bgSuccess,
                        tension: 0.4,
                        fill: true
                    },
                    {
                        label: 'Total investi',
                        data: investis,
                        borderColor: c.warning,
                        tension: 0.4
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { position: 'top' } }
            }
        });
    },

    chartPrevPat(historique, annees) {
        const labels = [];
        const valeurs = [];

        for (let i = 0; i <= annees * 12; i += 6) {
            const h = historique[i];
            labels.push('Mois ' + i);
            valeurs.push(h.valeur);
        }

        if (this.charts.prevPat) this.charts.prevPat.destroy();
        const c = this.getChartColors();
        const ctx = document.getElementById('chart-prev-pat').getContext('2d');
        this.charts.prevPat = new Chart(ctx, {
            type: 'line',
            data: {
                labels: labels,
                datasets: [{
                    label: 'Patrimoine projeté',
                    data: valeurs,
                    borderColor: c.primary,
                    backgroundColor: c.bg1,
                    tension: 0.4,
                    fill: true
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } }
            }
        });
    },

    chartCompare() {
        const patReel = [...this.data.patrimoine].sort((a, b) => (a.date||a.mois).localeCompare(b.date||b.mois));

        if (this.charts.compare) this.charts.compare.destroy();
        const c = this.getChartColors();
        const ctx = document.getElementById('chart-compare').getContext('2d');
        this.charts.compare = new Chart(ctx, {
            type: 'line',
            data: {
                labels: patReel.map(p => new Date(p.mois).toLocaleDateString('fr-FR', {month: 'short', year: '2-digit'})),
                datasets: [{
                    label: 'Patrimoine réel',
                    data: patReel.map(p => p.total),
                    borderColor: c.primary,
                    tension: 0.4
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { position: 'top' },
                    title: {
                        display: true,
                        text: 'Comparaison avec les données réelles'
                    }
                }
            }
        });
    },

    refresh() {
        this.afficherDepenses();
        this.refreshStatsDepenses();
        this.refreshRevenus();
        this.afficherPEA();
        this.refreshStatsPEA();
        this.afficherPatrimoine();
        this.refreshStatsPatrimoine();
        this.analyseDepenses();
        this.refreshDashboard();
        this.refreshBilanAnnuel();
        this.refreshHeatmap();
        this.checkResumeHebdo();
        this.refreshPointage();
    },

    saveSettings() {
        const salaire = parseFloat(document.getElementById('set-salaire').value) || 0;
        this.data.parametres.salaire = salaire;
        this.save();
        this._updateSalaireDisplay(salaire);
        this.refreshVueRapide();
        this.refreshAlertes();
        this.refreshRegle503020();
        this.toggleSettings();
        this.notify('Paramètres sauvegardés ✓', 'success');
    },

    _updateSalaireDisplay(salaire) {
        const el = document.getElementById('salaire-display');
        if (!el) return;
        if (salaire > 0) {
            el.style.display = 'block';
            el.style.background = 'rgba(0,200,83,.1)';
            el.style.color = 'var(--success)';
            el.textContent = '✓ Salaire enregistré : ' + this.formatCurrency(salaire) + ' / mois';
        } else {
            el.style.display = 'none';
        }
    },

    toggleShowMore(type) {
        this.showMoreState[type] = !this.showMoreState[type];
        if (type === 'depenses') this.afficherDepenses();
        if (type === 'pea') this.afficherPEA();
        if (type === 'patrimoine') this.afficherPatrimoine();
    },

    toggleBudgetsPanel() {
        this.updateBudgetsUI();
        document.getElementById('budgetsModal').classList.add('active');
        document.getElementById('overlay').classList.add('active');
    },

    toggleComptesPanel() {
        this.updateComptesUI();
        document.getElementById('comptesModal').classList.add('active');
        document.getElementById('overlay').classList.add('active');
    },

    modifierNote(type, id) {
        let item;
        if (type === 'depense') {
            item = this.data.depenses.find(d => String(d.id) === String(id));
        } else if (type === 'pea') {
            item = this.data.suiviPEA.find(p => String(p.id) === String(id));
        }

        if (!item) return;

        this.showInputModal(
            'Modifier la note',
            'Nouvelle note',
            null,
            (nouvelleNote) => {
                item.note = nouvelleNote;
                this.save();
                if (type === 'depense') {
                    this.afficherDepenses();
                    this._refreshBudgetRecentTxs();
                }
                if (type === 'pea') this.afficherPEA();
                this.notify('Note modifiée', 'success');
            }
        );

        setTimeout(() => {
            document.getElementById('inputField').value = item.note || '';
        }, 100);
    },

    vuePrevision: 'annee',

    refreshScore() {
        const now = new Date();
        const depensesMois = this.data.depenses.filter(d => {
            const date = new Date(d.date);
            return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
        }).reduce((sum, d) => sum + d.montant, 0);
        const budgetTotal = Object.values(this.data.budgets).reduce((s, v) => s + v, 0);
        const salaire = this.data.parametres.salaire || 0;
        const revenu = salaire > 0 ? salaire : (budgetTotal > 0 ? budgetTotal * 1.25 : 2000);
        const revenuLabel = salaire > 0 ? 'salaire réel' : 'estimation';
        const peaActuel = this.data.suiviPEA.length > 0 ?
            [...this.data.suiviPEA].sort((a, b) => new Date(b.date) - new Date(a.date))[0] : null;

        let score = 0;
        const items = [];

        const tauxEpargne = revenu > 0 ? ((revenu - depensesMois) / revenu) * 100 : 0;
        const scoreEpargne = Math.min(25, Math.max(0, tauxEpargne * 1.25));
        score += scoreEpargne;
        items.push({ label: `Taux d'épargne (${revenuLabel})`, val: tauxEpargne.toFixed(0) + '%', cls: tauxEpargne >= 20 ? 'positive' : tauxEpargne >= 10 ? 'warning' : 'negative' });

        const budgetPct = budgetTotal > 0 ? (depensesMois / budgetTotal) * 100 : 100;
        const scoreBudget = Math.min(25, Math.max(0, (100 - budgetPct) * 0.5));
        score += scoreBudget;
        items.push({ label: 'Budget respecté', val: budgetPct.toFixed(0) + '%', cls: budgetPct <= 80 ? 'positive' : budgetPct <= 100 ? 'warning' : 'negative' });

        if (peaActuel) {
            const scorePEA = Math.min(25, Math.max(0, peaActuel.valeur / 1000));
            score += scorePEA;
            items.push({ label: 'Investissement PEA', val: peaActuel.performance + '%', cls: parseFloat(peaActuel.performance) >= 0 ? 'positive' : 'negative' });
        } else {
            items.push({ label: 'Investissement PEA', val: 'Inactif', cls: 'negative' });
        }

        if (this.data.objectifs.length > 0) {
            const avgProg = this.data.objectifs.reduce((s, o) => s + Math.min(100, (o.actuel / o.cible) * 100), 0) / this.data.objectifs.length;
            score += Math.min(25, avgProg * 0.25);
            items.push({ label: 'Objectifs', val: avgProg.toFixed(0) + '%', cls: avgProg >= 50 ? 'positive' : 'warning' });
        } else {
            items.push({ label: 'Objectifs définis', val: 'Aucun', cls: 'negative' });
        }

        const finalScore = Math.round(Math.min(100, score));
        document.getElementById('score-num').textContent = finalScore;
        const arc = document.getElementById('score-arc');
        const circumference = 289;
        arc.style.strokeDashoffset = circumference - (circumference * finalScore / 100);
        arc.style.transition = 'stroke-dashoffset 1s cubic-bezier(0.4,0,0.2,1)';

        document.getElementById('score-details').innerHTML = items.map(item => `
            <div style="display:flex;justify-content:space-between;padding:0.3rem 0;border-bottom:1px solid var(--border-color);font-size:0.8rem;">
                <span style="color:var(--text-secondary)">${item.label}</span>
                <span class="stat-change ${item.cls}" style="font-size:0.78rem">${item.val}</span>
            </div>
        `).join('');
    },

    refreshVueRapide() {
        const now = new Date();
        const patrimoineActuel = this.data.patrimoine.length > 0 ?
            [...this.data.patrimoine].sort((a, b) => { const mc = b.mois.localeCompare(a.mois); return mc !== 0 ? mc : (b.date||b.mois).localeCompare(a.date||a.mois); })[0] : null;
        const depensesMois = this.data.depenses.filter(d => {
            const date = new Date(d.date);
            return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
        }).reduce((sum, d) => sum + d.montant, 0);
        const budgetTotal = Object.values(this.data.budgets).reduce((s, v) => s + v, 0);
        const budgetRestant = budgetTotal - depensesMois;
        const peaActuel = this.data.suiviPEA.length > 0 ?
            [...this.data.suiviPEA].sort((a, b) => new Date(b.date) - new Date(a.date))[0] : null;
        const objEnRetard = this.data.objectifs.filter(o => {
            if (!o.dateTarget) return false;
            const moisRestants = (new Date(o.dateTarget) - now) / (1000 * 60 * 60 * 24 * 30);
            const mensuelNecessaire = moisRestants > 0 ? (o.cible - o.actuel) / moisRestants : Infinity;
            return mensuelNecessaire > 1000;
        }).length;

        const grid = document.getElementById('vue-rapide-grid');
        if (!grid) return;
        grid.innerHTML = [
            { icon: '💰', label: 'Patrimoine', val: patrimoineActuel ? this.formatCurrency(patrimoineActuel.total) : '—', sub: '', cls: 'positive' },
            { icon: '📉', label: 'Dépenses mois', val: this.formatCurrency(depensesMois), sub: budgetTotal > 0 ? (depensesMois/budgetTotal*100).toFixed(0)+'% du budget' : '', cls: depensesMois > budgetTotal ? 'negative' : 'positive' },
            { icon: '📈', label: 'PEA', val: peaActuel ? this.formatCurrency(peaActuel.valeur) : '—', sub: peaActuel ? (parseFloat(peaActuel.performance) >= 0 ? '+' : '') + peaActuel.performance + '%' : '', cls: peaActuel && peaActuel.gainPerte >= 0 ? 'positive' : 'negative' },
            { icon: '🎯', label: 'Objectifs', val: this.data.objectifs.length + ' actif(s)', sub: objEnRetard > 0 ? objEnRetard + ' en retard' : 'Tout est OK', cls: objEnRetard > 0 ? 'negative' : 'positive' },
            { icon: '💳', label: 'Budget restant', val: this.formatCurrency(budgetRestant), sub: '', cls: budgetRestant >= 0 ? 'positive' : 'negative' },
            { icon: '🔄', label: 'Récurrences', val: this.formatCurrency(this.data.recurrences.filter(r => r.actif).reduce((s, r) => s + r.montant, 0)) + '/mois', sub: this.data.recurrences.filter(r => r.actif).length + ' actif(s)', cls: '' }
        ].map(item => `
            <div class="stat-card" style="text-align:left;padding:0.85rem;display:flex;align-items:center;gap:0.75rem">
                <div style="font-size:1.3rem">${item.icon}</div>
                <div>
                    <div style="font-size:0.65rem;text-transform:uppercase;letter-spacing:0.08em;color:var(--text-tertiary);margin-bottom:0.15rem">${item.label}</div>
                    <div style="font-weight:700;font-size:0.95rem;color:var(--text-primary)">${item.val}</div>
                    ${item.sub ? `<div class="stat-change ${item.cls}" style="font-size:0.72rem">${item.sub}</div>` : ''}
                </div>
            </div>
        `).join('');
    },

    refreshAlertes() {
        const now = new Date();
        const currentMonth = now.getMonth();
        const currentYear  = now.getFullYear();
        const prevMonth = currentMonth === 0 ? 11 : currentMonth - 1;
        const prevYear  = currentMonth === 0 ? currentYear - 1 : currentYear;
        const exclus    = this.data.categoriesEpargne || ['ÉPARGNE'];

        const depMois = this.data.depenses.filter(d => {
            const date = new Date(d.date);
            return date.getMonth() === currentMonth && date.getFullYear() === currentYear;
        });
        const depMoisPrev = this.data.depenses.filter(d => {
            const date = new Date(d.date);
            return date.getMonth() === prevMonth && date.getFullYear() === prevYear;
        });

        const depEffectives = depMois.filter(d =>
            !exclus.some(e => d.categorie.toUpperCase().includes(e.toUpperCase())));
        const totalEffMois  = depEffectives.reduce((s, d) => s + d.montant, 0);

        const parCatMois = {};
        const parCatPrev = {};
        depMois.forEach(d => { parCatMois[d.categorie] = (parCatMois[d.categorie] || 0) + d.montant; });
        depMoisPrev.forEach(d => { parCatPrev[d.categorie] = (parCatPrev[d.categorie] || 0) + d.montant; });

        const alertes = [];
        const { total: revenuTotal } = this.getRevenusMois(currentYear, currentMonth);

        if (revenuTotal === 0) {
            alertes.push({ type: 'warning', icon: '💡', msg: `Saisissez vos <strong>revenus du mois</strong> dans l'onglet Dépenses pour des analyses précises.` });
        }

        if (revenuTotal > 0) {
            const cashflow = revenuTotal - totalEffMois;
            const tauxEp   = (cashflow / revenuTotal) * 100;
            if (tauxEp < 5) {
                alertes.push({ type: 'danger', icon: '🚨', msg: `Taux d'épargne critique : <strong>${tauxEp.toFixed(0)}%</strong> — Cashflow : ${this.formatCurrency(cashflow)}` });
            } else if (tauxEp < 20) {
                alertes.push({ type: 'warning', icon: '⚠️', msg: `Taux d'épargne à <strong>${tauxEp.toFixed(0)}%</strong> — objectif 20%. Cashflow : <strong>${this.formatCurrency(cashflow)}</strong>` });
            } else {
                alertes.push({ type: 'success', icon: '✅', msg: `Taux d'épargne : <strong>${tauxEp.toFixed(0)}%</strong> — Cashflow positif : <strong>+${this.formatCurrency(cashflow)}</strong>` });
            }
        }

        const dernierPat = this.data.patrimoine.length > 0
            ? [...this.data.patrimoine].sort((a, b) => { const mc = b.mois.localeCompare(a.mois); return mc !== 0 ? mc : (b.date||b.mois).localeCompare(a.date||a.mois); })[0] : null;
        if (dernierPat) {
            const liquides = this.data.comptesLiquides || [];
            if (liquides.length === 0) {
                alertes.push({ type: 'warning', icon: '🛡️', msg: `Fonds d'urgence : aucun compte tagué comme liquide. Ouvrez <strong>Gérer les comptes</strong> (onglet Patrimoine) et cochez 🛡️ vos livrets.` });
            } else {
                let securise = 0;
                liquides.forEach(c => { securise += dernierPat[c] || 0; });
                let totalDep3M = 0, nbMois = 0;

                for (let i = 1; i <= 6; i++) {
                    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
                    const t = this.data.depenses.filter(dep => {
                        const dd = new Date(dep.date);
                        return dd.getMonth() === d.getMonth() && dd.getFullYear() === d.getFullYear()
                            && !exclus.some(e => dep.categorie.toUpperCase().includes(e.toUpperCase()));
                    }).reduce((s, dep) => s + dep.montant, 0);
                    if (t > 0) { totalDep3M += t; nbMois++; }
                }
                if (nbMois > 0) {
                    const moyDep = totalDep3M / nbMois;
                    const couverture = securise / moyDep;
                    const detail = `${this.formatCurrency(securise)} épargnés · moy. dépenses ${this.formatCurrency(moyDep)}/mois (${nbMois} mois complets)`;
                    if (couverture < 3) {
                        alertes.push({ type: 'danger', icon: '🛡️', msg: `Fonds d'urgence insuffisant : <strong>${couverture.toFixed(1)} mois couverts</strong> — ${detail} — min recommandé : <strong>${this.formatCurrency(moyDep * 3)}</strong>` });
                    } else if (couverture < 6) {
                        alertes.push({ type: 'warning', icon: '🛡️', msg: `Fonds d'urgence : <strong>${couverture.toFixed(1)} mois couverts</strong> — ${detail} — cible idéale : <strong>${this.formatCurrency(moyDep * 6)}</strong> (6 mois)` });
                    } else {
                        alertes.push({ type: 'success', icon: '🛡️', msg: `Fonds d'urgence solide : <strong>${couverture.toFixed(1)} mois couverts</strong> — ${detail}` });
                    }
                }
            }
        }

        Object.keys(this.data.budgets).forEach(cat => {
            if (exclus.some(e => cat.toUpperCase().includes(e.toUpperCase()))) return;
            const dep    = parCatMois[cat] || 0;
            const budget = this.data.budgets[cat];
            if (budget <= 0) return;
            if (dep > budget) {
                alertes.push({ type: 'danger', icon: '🚨', msg: `Budget <strong>${cat}</strong> dépassé : ${this.formatCurrency(dep)} / ${this.formatCurrency(budget)}` });
            } else if (dep > budget * 0.85) {
                alertes.push({ type: 'warning', icon: '⚠️', msg: `Budget <strong>${cat}</strong> bientôt atteint : ${this.formatCurrency(dep)} / ${this.formatCurrency(budget)} (${(dep/budget*100).toFixed(0)}%)` });
            }
        });

        Object.keys(parCatMois).forEach(cat => {
            if (exclus.some(e => cat.toUpperCase().includes(e.toUpperCase()))) return;
            const prev = parCatPrev[cat];
            const mois = parCatMois[cat];
            if (prev && prev > 0) {
                const variation = ((mois - prev) / prev) * 100;
                if (variation > 50 && mois > 50)
                    alertes.push({ type: 'warning', icon: '📦', msg: `<strong>${cat}</strong> en hausse de ${variation.toFixed(0)}% vs mois dernier (${this.formatCurrency(mois)} vs ${this.formatCurrency(prev)})` });
            }
        });

        let bonnes = 0;
        Object.keys(this.data.budgets).forEach(cat => {
            if (exclus.some(e => cat.toUpperCase().includes(e.toUpperCase()))) return;
            const dep = parCatMois[cat] || 0;
            if (dep > 0 && this.data.budgets[cat] > 0 && dep < this.data.budgets[cat] * 0.7) bonnes++;
        });
        if (bonnes > 0) {
            alertes.push({ type: 'success', icon: '✅', msg: `<strong>${bonnes} catégorie(s)</strong> bien en dessous du budget — bravo !` });
        }

        const container = document.getElementById('alertes-container');
        if (!container) return;
        if (alertes.length === 0) {
            container.innerHTML = '<div class="empty-state"><div class="empty-state-icon">✅</div><div>Aucune anomalie détectée</div></div>';
            return;
        }

        alertes.sort((a,b) => {
            const order = { danger:0, warning:1, success:2 };
            return (order[a.type]||2) - (order[b.type]||2);
        });

        const badge = document.getElementById('alertes-badge');
        const urgentes = alertes.filter(a => a.type === 'danger' || a.type === 'warning').length;
        if (badge) {
            if (urgentes > 0) { badge.style.display = 'inline-block'; badge.textContent = urgentes + ' alerte' + (urgentes > 1 ? 's' : ''); }
            else { badge.style.display = 'none'; }
        }

        const alertesBody = document.getElementById('alertes-body');
        const alertesArrow = document.getElementById('alertes-arrow');
        if (alertesBody && urgentes > 0 && alertesBody.style.display === 'none') {
            alertesBody.style.display = 'block';
            if (alertesArrow) alertesArrow.style.transform = 'rotate(90deg)';
        }

        const renderAlerte = (a) => `
            <div style="display:flex;gap:0.75rem;align-items:flex-start;padding:0.65rem 0.9rem;border-radius:10px;margin-bottom:0.4rem;
                background:var(--bg-secondary);border-left:3px solid var(--${a.type === 'danger' ? 'danger' : a.type === 'warning' ? 'warning' : 'success'})">
                <span style="font-size:1rem;flex-shrink:0">${a.icon}</span>
                <span style="font-size:0.8rem;color:var(--text-primary);line-height:1.4">${a.msg}</span>
            </div>`;

        const visible = alertes.slice(0, 3);
        const reste = alertes.slice(3);

        let html = visible.map(renderAlerte).join('');
        if (reste.length > 0) {
            html += `
            <div id="alertes-extra" style="display:none">${reste.map(renderAlerte).join('')}</div>
            <button onclick="const el=document.getElementById('alertes-extra');const open=el.style.display!=='none';el.style.display=open?'none':'block';this.textContent=open?'▸ Voir ${reste.length} alerte(s) de plus':'▴ Réduire';"
                style="width:100%;padding:.5rem;background:transparent;border:1px solid var(--border-color);border-radius:8px;color:var(--text-tertiary);font-family:DM Mono,monospace;font-size:.68rem;cursor:pointer;margin-top:.25rem">
                ▸ Voir ${reste.length} alerte(s) de plus
            </button>`;
        }
        container.innerHTML = html;
    },

    // « Auto » = moitié besoin / moitié envie. Avant, Auto devinait d'après le nom de la catégorie :
    // une seule fois, on enregistre ces devinettes comme de vrais choix pour que les chiffres ne bougent pas.
    _migrerClassif503020() {
        if (!this.data.classif503020) this.data.classif503020 = {};
        if (this.data.parametres?.classif503020Auto5050) return false;
        const ov = this.data.classif503020;
        const exclus = this.data.categoriesEpargne || ['ÉPARGNE'];
        const besoinsKeys = ['MANGER', 'CARBU', 'TRANSPORT', 'LOYER', 'SANTE', 'FACTURE', 'ABONNEMENT'];
        const enviesKeys  = ['LOISIR', 'BAR', 'VETEMENT', 'SHOPPING', 'RESTAURANT', 'SORTIE'];
        Object.keys(this.data.budgets || {}).forEach(cat => {
            if (ov[cat]) return;
            const up = cat.toUpperCase();
            if (exclus.some(e => up.includes(e.toUpperCase()))) return;
            if (besoinsKeys.some(k => up.includes(k))) ov[cat] = 'besoin';
            else if (enviesKeys.some(k => up.includes(k))) ov[cat] = 'envie';
        });
        if (this.data.parametres) this.data.parametres.classif503020Auto5050 = true;
        return true;
    },

    _part503020(cat) {
        const o = (this.data.classif503020 || {})[cat];
        return o === 'besoin' ? { b: 1, e: 0 } : o === 'envie' ? { b: 0, e: 1 } : { b: 0.5, e: 0.5 };
    },

    ouvrirClassif503020() {
        if (this._migrerClassif503020()) this.save();
        const overrides  = this.data.classif503020;
        const exclus     = this.data.categoriesEpargne || ['ÉPARGNE'];
        const besoinsKeys = ['MANGER', 'CARBU', 'TRANSPORT', 'LOYER', 'SANTE', 'FACTURE', 'ABONNEMENT'];
        const enviesKeys  = ['LOISIR', 'BAR', 'VETEMENT', 'SHOPPING', 'RESTAURANT', 'SORTIE'];
        const cats = Object.keys(this.data.budgets).sort();

        const getClassif = cat => {
            if (exclus.some(e => cat.toUpperCase().includes(e.toUpperCase()))) return 'epargne';
            return overrides[cat] || 'auto';
        };

        const mkBadge = (cat, type, current) => {
            const configs = {
                besoin:  { label: '🏠 Besoin',  color: 'var(--success)',   bg: 'rgba(0,200,83,.12)'   },
                envie:   { label: '🎉 Envie',   color: 'var(--warning)',   bg: 'rgba(255,152,0,.12)'  },
                epargne: { label: '💰 Épargne', color: 'var(--accent-primary)', bg: 'rgba(168,85,247,.12)' },
                auto:    { label: '🔀 Auto',    color: 'var(--text-tertiary)', bg: 'var(--bg-secondary)' },
            };
            const cfg = configs[type];
            const isActive = current === type;
            return `<button onclick="app._setClassif503020('${cat.replace(/'/g,"\\'")}','${type}')"
                style="font-size:.68rem;font-family:DM Mono,monospace;padding:.3rem .65rem;border-radius:100px;border:2px solid ${isActive ? cfg.color : 'var(--border-color)'};background:${isActive ? cfg.bg : 'transparent'};color:${isActive ? cfg.color : 'var(--text-tertiary)'};cursor:pointer;font-weight:${isActive ? '700' : '500'};transition:all .15s"
            >${cfg.label}</button>`;
        };

        let modal = document.getElementById('classif503020Modal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'classif503020Modal';
            modal.className = 'modal';
            modal.style.cssText = 'z-index:2000;border-radius:20px;max-width:560px;max-height:80vh;overflow-y:auto';
            document.body.appendChild(modal);
        }

        const renderModal = () => {
            modal.innerHTML = `
            <div class="modal-header" style="position:sticky;top:0;background:var(--bg-card);z-index:1;padding-bottom:.75rem;margin-bottom:.25rem">
                <h2 class="modal-title" style="font-family:'Outfit',sans-serif">🏷 Règle 50 / 30 / 20 : classer les catégories</h2>
            </div>
            <div class="modal-body" style="padding-top:.25rem">
                <p style="font-size:.75rem;color:var(--text-secondary);margin:0 0 .75rem;line-height:1.5">
                    Choisis pour chaque catégorie si c'est un <strong>besoin</strong> (cible ≤ 50 % du revenu) ou une <strong>envie</strong> (≤ 30 %) ;
                    le reste du revenu compte comme <strong>épargne</strong> (≥ 20 %).<br>
                    <strong>🔀 Auto</strong> = la catégorie compte moitié en besoin, moitié en envie.
                </p>
                <div style="display:flex;flex-direction:column;gap:.55rem">
                ${cats.map(cat => {
                    const current = getClassif(cat);
                    const isEpargne = exclus.some(e => cat.toUpperCase().includes(e.toUpperCase()));
                    return `<div style="display:flex;align-items:center;justify-content:space-between;gap:.5rem;padding:.6rem .85rem;background:var(--bg-secondary);border-radius:12px;flex-wrap:wrap">
                        <div style="display:flex;align-items:center;gap:.5rem;min-width:0">
                            <span style="font-size:.82rem;font-weight:600;color:var(--text-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:150px">${cat}</span>
                            
                        </div>
                        <div style="display:flex;gap:.3rem;flex-wrap:wrap">
                            ${isEpargne ? mkBadge(cat,'epargne',current) : `${mkBadge(cat,'besoin',current)}${mkBadge(cat,'envie',current)}${mkBadge(cat,'auto',current)}`}
                        </div>
                    </div>`;
                }).join('')}
                </div>
                ${Object.keys(overrides).length > 0 ? `
                <button onclick="app._resetAllClassif503020()" class="btn btn-secondary btn-small" style="margin-top:1rem;width:100%">
                    🔄 Tout remettre en Auto
                </button>` : ''}
            </div>
            <div class="modal-footer">
                <button class="vp-btn-cancel" onclick="app._closeClassif503020Modal()">Fermer</button>
            </div>`;
        };

        renderModal();
        this._classif503020RenderFn = renderModal;
        modal.style.display = '';
        modal.classList.remove('closing');
        modal.classList.add('active');
        // Voile gris ; le clic à côté est géré par le système de fenêtres (bouton « Fermer »)
        const vp = document.getElementById('vp-global-overlay');
        if (vp) {
            vp.classList.add('vp-active');
            requestAnimationFrame(() => vp.classList.add('vp-visible'));
        }
    },

    _setClassif503020(cat, type) {
        setTimeout(() => this._refreshBudgetHeroAndCats?.(), 0);
        if (!this.data.classif503020) this.data.classif503020 = {};
        if (type === 'auto') {
            delete this.data.classif503020[cat];
        } else {
            this.data.classif503020[cat] = type;
        }
        this.save();
        this.refreshRegle503020();
        if (this._classif503020RenderFn) this._classif503020RenderFn();
    },

    _resetAllClassif503020() {
        setTimeout(() => this._refreshBudgetHeroAndCats?.(), 0);
        this.data.classif503020 = {};
        this.save();
        this.refreshRegle503020();
        if (this._classif503020RenderFn) this._classif503020RenderFn();
    },

    _closeClassif503020Modal() {
        const modal = document.getElementById('classif503020Modal');
        if (modal) modal.classList.remove('active');
        const vp = document.getElementById('vp-global-overlay');
        if (vp && !document.querySelector('.modal.active')) {
            vp.classList.remove('vp-visible');
            setTimeout(() => vp.classList.remove('vp-active'), 260);
        }
        this._classif503020RenderFn = null;
    },

    // Règle 50/30/20 pour un mois donné : besoins / envies (selon la classification) et épargne = revenus − dépenses
    _calc503020(y, m) {
        const exclus = this.data.categoriesEpargne || ['ÉPARGNE'];
        const estEpargne = cat => exclus.some(e => (cat || '').toUpperCase().includes(e.toUpperCase()));
        const deps = this.data.depenses.filter(d => {
            const date = new Date(d.date);
            return date.getMonth() === m && date.getFullYear() === y && !estEpargne(d.categorie);
        });
        const { total: revenus } = this.getRevenusMois(y, m);
        if (!(revenus > 0)) return null;
        this._migrerClassif503020();
        let besoins = 0, envies = 0;
        deps.forEach(d => {
            const p = this._part503020(d.categorie);
            besoins += d.montant * p.b;
            envies  += d.montant * p.e;
        });
        const epargne = Math.max(0, revenus - besoins - envies);
        const pct = v => Math.round(v / revenus * 100);
        return { revenus, besoins, envies, epargne, pB: pct(besoins), pE: pct(envies), pS: pct(epargne) };
    },

    _renderRegleBilan(y, m) {
        const el = document.getElementById('bh-regle');
        if (!el) return;
        const r = this._calc503020(y, m);
        if (!r) { el.style.display = 'none'; return; }
        el.style.display = '';
        const w = v => Math.max(0, Math.min(100, v)) + '%';
        const tot = Math.max(100, r.pB + r.pE + r.pS);
        document.getElementById('bh-regle-b').style.width = w(r.pB / tot * 100);
        document.getElementById('bh-regle-e').style.width = w(r.pE / tot * 100);
        document.getElementById('bh-regle-s').style.width = w(r.pS / tot * 100);
        const ok = r.pB <= 50 && r.pE <= 30 && r.pS >= 20;
        const ecart = r.pB > 50 ? 'besoins > 50 %' : r.pE > 30 ? 'envies > 30 %' : r.pS < 20 ? 'épargne < 20 %' : '';
        document.getElementById('bh-regle-vals').innerHTML =
            `<span><i class="dot seg-b"></i>Besoins <b>${r.pB} %</b></span>` +
            `<span><i class="dot seg-e"></i>Envies <b>${r.pE} %</b></span>` +
            `<span><i class="dot seg-s"></i>Épargne <b>${r.pS} %</b></span>` +
            `<span class="bh-regle-etat${ok ? ' ok' : ''}">${ok ? '✓' : '⚠ ' + ecart}</span>`;
        // Détail au survol : montants réels face aux cibles de la règle
        const tip = document.getElementById('bh-regle-tip');
        if (tip) {
            const f = v => this.formatCurrency(v);
            const ligne = (cls, nom, montant, p, cible, sens) => {
                const okL = sens === 'max' ? p <= cible : p >= cible;
                return `<div class="tip-l"><span><i class="dot ${cls}"></i>${nom}</span><b>${f(montant)}</b><span class="tip-p">${p} %</span>
                    <span class="tip-c ${okL ? 'ok' : 'ko'}">${sens === 'max' ? 'max' : 'min'} ${f(r.revenus * cible / 100)} (${cible} %)</span></div>`;
            };
            tip.innerHTML = `<div class="tip-t">Revenus du mois : <b>${f(r.revenus)}</b></div>`
                + ligne('seg-b', 'Besoins', r.besoins, r.pB, 50, 'max')
                + ligne('seg-e', 'Envies', r.envies, r.pE, 30, 'max')
                + ligne('seg-s', 'Épargne', r.epargne, r.pS, 20, 'min')
                + `<div class="tip-f">Clique pour classer tes catégories en besoins / envies</div>`;
        }
    },

    refreshRegle503020() {
        const now = new Date();
        const exclus = this.data.categoriesEpargne || ['ÉPARGNE'];
        const depMois = this.data.depenses.filter(d => {
            const date = new Date(d.date);
            return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
        });

        const depEffectives = depMois.filter(d =>
            !exclus.some(e => d.categorie.toUpperCase().includes(e.toUpperCase()))
        );
        const totalDepenses = depEffectives.reduce((s, d) => s + d.montant, 0);

        const virements = depMois.filter(d =>
            exclus.some(e => d.categorie.toUpperCase().includes(e.toUpperCase()))
        ).reduce((s, d) => s + d.montant, 0);

        const { total: revenuTotal, source } = this.getRevenusMois(now.getFullYear(), now.getMonth());
        const base = revenuTotal > 0 ? revenuTotal : totalDepenses;
        if (base === 0) return;

        this._migrerClassif503020();
        let besoins = 0, envies = 0;
        depEffectives.forEach(d => {
            const p = this._part503020(d.categorie);
            besoins += d.montant * p.b;
            envies  += d.montant * p.e;
        });

        const epargne = revenuTotal > 0
            ? Math.max(0, revenuTotal - totalDepenses)
            : 0;
        const pBesoins = Math.round((besoins / base) * 100);
        const pEnvies  = Math.round((envies  / base) * 100);
        const pEpargne = revenuTotal > 0 ? Math.round((epargne / revenuTotal) * 100) : Math.max(0, 100 - pBesoins - pEnvies);

        const elDep = document.getElementById('regle-total-dep');
        const elSal = document.getElementById('regle-total-sal');
        if (elDep) elDep.textContent = this.formatCurrency(totalDepenses);
        if (elSal) elSal.textContent = revenuTotal > 0 ? this.formatCurrency(revenuTotal) + '/mois' + (source === 'salaire' ? ' (param.)' : '') : 'Non renseigné';

        const comp = document.getElementById('comparaison-503020');
        if (comp) {
            const mkCard = (emoji, label, cibleLabel, cible, reel, montant, okFn) => {
                const ok = okFn(reel);
                const couleurs = ok
                    ? { bg: 'rgba(0,200,83,.1)', text: 'var(--success)', border: 'var(--success)' }
                    : reel > 0 && Math.abs(reel - cible) <= 5
                        ? { bg: 'rgba(255,152,0,.1)', text: 'var(--warning)', border: 'var(--warning)' }
                        : { bg: 'rgba(244,67,54,.1)', text: 'var(--danger)', border: 'var(--danger)' };
                return `
                <div style="background:${couleurs.bg};border-radius:16px;padding:1rem .85rem;text-align:center;position:relative;overflow:hidden;border-bottom:3px solid ${couleurs.border}">
                    <div style="font-size:1.5rem;margin-bottom:.25rem">${emoji}</div>
                    <div style="font-size:.6rem;font-family:'DM Mono',monospace;text-transform:uppercase;letter-spacing:.08em;color:${couleurs.text};font-weight:600;margin-bottom:.3rem">${label}</div>
                    <div style="font-family:'Outfit',sans-serif;font-size:1.9rem;font-weight:800;color:${couleurs.text};line-height:1.1">${reel}%</div>
                    <div style="font-size:.62rem;color:var(--text-tertiary);margin:.25rem 0">cible ${cibleLabel}</div>
                    <div style="font-family:'DM Mono',monospace;font-size:.72rem;font-weight:600;color:${couleurs.text}">${this.formatCurrency(montant)}</div>
                </div>`;
            };
            comp.innerHTML =
                mkCard('🏠', 'Besoins', '≤ 50%', 50, pBesoins, besoins, p => p <= 55) +
                mkCard('🎉', 'Envies',  '≤ 30%', 30, pEnvies,  envies,  p => p <= 33) +
                (() => {
                    const ok = pEpargne >= 15;
                    const near = pEpargne > 0 && Math.abs(pEpargne - 20) <= 5;
                    const couleurs = ok
                        ? { bg: 'rgba(0,200,83,.1)', text: 'var(--success)', border: 'var(--success)' }
                        : near
                            ? { bg: 'rgba(255,152,0,.1)', text: 'var(--warning)', border: 'var(--warning)' }
                            : { bg: 'rgba(244,67,54,.1)', text: 'var(--danger)', border: 'var(--danger)' };
                    const cashflowResiduel = Math.max(0, epargne - virements);
                    const detail = virements > 0
                        ? `<div style="font-size:.6rem;color:var(--text-tertiary);margin-top:.3rem;line-height:1.5">
                              <span style="color:${couleurs.text};font-weight:600">${this.formatCurrency(virements)}</span> virements
                              ${cashflowResiduel > 0 ? `<br>+ <span style="color:${couleurs.text};font-weight:600">${this.formatCurrency(cashflowResiduel)}</span> cashflow` : ''}
                           </div>`
                        : '';
                    return `
                    <div style="background:${couleurs.bg};border-radius:16px;padding:1rem .85rem;text-align:center;position:relative;overflow:hidden;border-bottom:3px solid ${couleurs.border}">
                        <div style="font-size:1.5rem;margin-bottom:.25rem">💰</div>
                        <div style="font-size:.6rem;font-family:'DM Mono',monospace;text-transform:uppercase;letter-spacing:.08em;color:${couleurs.text};font-weight:600;margin-bottom:.3rem">Épargne</div>
                        <div style="font-family:'Outfit',sans-serif;font-size:1.9rem;font-weight:800;color:${couleurs.text};line-height:1.1">${pEpargne}%</div>
                        <div style="font-size:.62rem;color:var(--text-tertiary);margin:.25rem 0">cible ≥ 20%</div>
                        <div style="font-family:'DM Mono',monospace;font-size:.72rem;font-weight:600;color:${couleurs.text}">${this.formatCurrency(epargne)}</div>
                        ${detail}
                    </div>`;
                })();
        }

        const conseil = document.getElementById('regle-conseil');
        if (conseil) {
            const msgs = [];
            if (pEpargne < 15 && salaire > 0) {
                const manque = Math.round((revenuTotal * 0.20) - epargne);
                msgs.push(`💡 Épargne trop faible (${pEpargne}% vs 20% cible) — il te manque <strong>${this.formatCurrency(manque)}/mois</strong>.`);
            }
            if (pBesoins > 55) msgs.push(`⚠️ Tes besoins dépassent 50% de tes revenus — surveille les postes fixes.`);
            if (pEnvies > 33) msgs.push(`⚠️ Tes envies dépassent 30% — essaie de réduire loisirs ou shopping.`);
            if (msgs.length === 0) msgs.push(`✅ Tu respectes la règle 50/30/20 — continue comme ça !`);
            conseil.style.display = 'block';
            conseil.style.borderLeftColor = pEpargne >= 15 && pBesoins <= 55 && pEnvies <= 33 ? 'var(--success)' : 'var(--warning)';
            conseil.innerHTML = msgs.join('<br>');
        }

        const barWrap = document.getElementById('regle-global-bar');
        if (barWrap) {
            barWrap.style.display = 'block';
            const total3 = pBesoins + pEnvies + Math.max(0, pEpargne);
            const scale = total3 > 0 ? 100 / Math.max(total3, 100) : 1;
            const bB = document.getElementById('rbar-besoins');
            const bE = document.getElementById('rbar-envies');
            const bS = document.getElementById('rbar-epargne');
            if (bB) { bB.style.width = '0%'; setTimeout(() => bB.style.width = (pBesoins * scale).toFixed(1) + '%', 50); }
            if (bE) { bE.style.width = '0%'; setTimeout(() => bE.style.width = (pEnvies  * scale).toFixed(1) + '%', 200); }
            if (bS) { bS.style.width = '0%'; setTimeout(() => bS.style.width = (Math.max(0,pEpargne) * scale).toFixed(1) + '%', 350); }
            const lB = document.getElementById('rbar-lbl-besoins');
            const lE = document.getElementById('rbar-lbl-envies');
            const lS = document.getElementById('rbar-lbl-epargne');
            if (lB) lB.textContent = `Besoins ${pBesoins}% · ${this.formatCurrency(besoins)}`;
            if (lE) lE.textContent = `Envies ${pEnvies}% · ${this.formatCurrency(envies)}`;
            if (lS) lS.textContent = `Épargne ${pEpargne}% · ${this.formatCurrency(epargne)}`;
        }
    },

    ouvrirAjoutRecurrence() {

        let modal = document.getElementById('recurrenceModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'recurrenceModal';
            modal.className = 'modal';
            document.body.appendChild(modal);
        }
        modal.innerHTML = `
            <div class="modal-header"><h2 class="modal-title">🔄 Nouvelle récurrence</h2></div>
            <div class="modal-body">
                <div class="form-group"><label class="form-label">Nom</label><input type="text" class="form-input" id="rec-nom" placeholder="Ex: Loyer, Netflix..."></div>
                <div class="form-group"><label class="form-label">Emoji</label>
                    <div class="emoji-picker-wrap">
                        <button type="button" class="emoji-preview-btn" onclick="app.openEmojiPicker('rec-emoji', this)">🏠</button>
                        <input type="text" class="form-input" id="rec-emoji" placeholder="🏠" style="display:none">
                    </div>
                </div>
                <div class="grid grid-2">
                    <div class="form-group"><label class="form-label">Montant (€)</label><input type="number" class="form-input" id="rec-montant" placeholder="0" step="0.01"></div>
                    <div class="form-group"><label class="form-label">Jour du mois</label><input type="number" class="form-input" id="rec-jour" placeholder="1" min="1" max="31"></div>
                </div>
                <div class="form-group"><label class="form-label">Fréquence</label>
                    <select class="form-select" id="rec-freq" onchange="document.getElementById('rec-mois-wrap').style.display = this.value === 'mensuel' ? 'none' : ''"><option value="mensuel">Mensuel</option><option value="trimestriel">Trimestriel</option><option value="annuel">Annuel</option></select>
                </div>
                <div class="form-group" id="rec-mois-wrap" style="display:none"><label class="form-label">Premier mois de prélèvement</label>
                    <input type="month" class="form-input" id="rec-mois" value="${app._jourLocal().slice(0, 7)}">
                </div>
                ${(this.data.comptesPointage || []).length ? `<div class="form-group"><label class="form-label">Compte prélevé</label>
                    <select class="form-select" id="rec-compte">${(this.data.comptesPointage || []).map(c =>
                        `<option value="${this._esc(String(c.id))}"${String(c.id) === this._getMostUsedCompteId() ? ' selected' : ''}>${this._esc(c.nom)}</option>`).join('')}</select>
                </div>` : ''}
                <div class="form-group"><label class="form-label">Catégorie (quand elle passe)</label>
                    <select class="form-select" id="rec-cat"><option value="">Deviner automatiquement</option>${
                        Object.keys(this.data.budgets || {}).map(c => `<option value="${this._esc(c)}">${this._esc(c)}</option>`).join('')}</select>
                </div>
            </div>
            <div class="modal-footer">
                <button class="vp-btn-cancel" onclick="document.getElementById('recurrenceModal').classList.remove('active');document.getElementById('overlay').classList.remove('active')">Annuler</button>
                <button class="vp-btn-save" onclick="app.ajouterRecurrence()">+ Ajouter</button>
            </div>
        `;
        modal.classList.add('active');
        document.getElementById('overlay').classList.add('active');
    },

    ajouterRecurrence() {
        const nom = document.getElementById('rec-nom').value.trim();
        const emojiInput = document.getElementById('rec-emoji');
        const emojiBtn = emojiInput.closest('.emoji-picker-wrap')?.querySelector('.emoji-preview-btn');
        const emoji = emojiInput.value.trim() || (emojiBtn ? emojiBtn.textContent.trim() : '') || '💳';
        const montant = parseFloat(document.getElementById('rec-montant').value);
        const jour = parseInt(document.getElementById('rec-jour').value) || 1;
        const freq = document.getElementById('rec-freq').value;
        if (!nom || !montant) { this.notify('Remplir nom et montant', 'error'); return; }
        const rec = { id: crypto.randomUUID(), nom, emoji, montant, jour, freq, actif: true };
        if (freq !== 'mensuel') rec.moisRef = document.getElementById('rec-mois')?.value || app._jourLocal().slice(0, 7);
        const recCat = document.getElementById('rec-cat')?.value;
        if (recCat) rec.categorie = recCat;
        const recCompte = document.getElementById('rec-compte')?.value;
        if (recCompte) rec.compteId = recCompte;
        this.data.recurrences.push(rec);
        this.save();
        this.refreshRecurrences();
        this._refreshBudgetHeroAndCats?.();
        document.getElementById('recurrenceModal').classList.remove('active');
        document.getElementById('overlay').classList.remove('active');
        this.notify('Récurrence ajoutée', 'success');
    },

    supprimerRecurrence(id) {
        this.data.recurrences = this.data.recurrences.filter(r => String(r.id) !== String(id));
        this.save();
        this.refreshRecurrences();
        this._refreshBudgetHeroAndCats?.();
        this.notify('Récurrence supprimée', 'success');
    },

    refreshRecurrences() {
        const container = document.getElementById('recurrences-list');
        if (!container) return;
        const recs = this.data.recurrences;
        if (recs.length === 0) {
            container.innerHTML = `<div class="v-empty" style="padding:1.5rem 1rem"><div class="v-empty-title">Aucune récurrence</div><p class="v-empty-desc">Ajoute tes dépenses fixes (loyer, abonnements…) pour les suivre automatiquement.</p></div>`;
            const tot = document.getElementById('recurrences-total-wrap');
            if (tot) tot.style.display = 'none';
            return;
        }
        const now = new Date();
        const today = now.getDate();
        container.innerHTML = recs.map(r => {
            const jours = r.jour > today ? r.jour - today : 30 - today + r.jour;
            return `
            <div style="display:flex;align-items:center;justify-content:space-between;padding:0.65rem 0.85rem;background:var(--bg-secondary);border-radius:10px;margin-bottom:0.5rem;border:1px solid var(--border-color)">
                <div style="display:flex;align-items:center;gap:0.75rem">
                    <div style="width:8px;height:8px;border-radius:50%;background:${r.actif ? 'var(--success)' : 'var(--text-tertiary)'};box-shadow:${r.actif ? '0 0 6px var(--success)' : 'none'}"></div>
                    <span style="font-size:1.1rem">${app._esc(r.emoji)}</span>
                    <div>
                        <div style="font-size:0.85rem;font-weight:600">${app._esc(r.nom)}</div>
                        <div style="font-size:0.7rem;color:var(--text-tertiary)">${r.freq} · le ${r.jour}</div>
                    </div>
                </div>
                <div style="display:flex;align-items:center;gap:1rem">
                    <div style="text-align:right">
                        <div style="font-family:DM Mono,monospace;font-size:0.9rem;font-weight:600;color:var(--danger)">−${this.formatCurrency(r.montant)}</div>
                        <div style="font-size:0.65rem;color:var(--text-tertiary)">Dans ${jours} jours</div>
                    </div>
                    <button class="btn btn-small btn-secondary" onclick="app.supprimerRecurrence('${app._esc(String(r.id))}')">✕</button>
                </div>
            </div>`;
        }).join('');
        const total = recs.filter(r => r.actif).reduce((s, r) => s + r.montant, 0);
        const totWrap = document.getElementById('recurrences-total-wrap');
        if (totWrap) { totWrap.style.display = 'flex'; }
        const totEl = document.getElementById('recurrences-total');
        if (totEl) totEl.textContent = this.formatCurrency(total);
    },

    ouvrirAjoutObjectif(id) {
        let modal = document.getElementById('objectifModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'objectifModal';
            modal.className = 'modal';
            document.body.appendChild(modal);
        }
        const o = id != null ? (this.data.objectifs || []).find(x => String(x.id) === String(id)) : null;
        this._objEditId = o ? String(o.id) : null;
        const lies = o?.comptesLies || [];
        const comptes = this.data.comptes || [];
        const esc = v => app._esc(String(v ?? ''));
        const comptesHtml = comptes.length ? `
                    <div class="form-group" style="margin:0"><label class="form-label">Suivre automatiquement avec mes comptes <span style="font-weight:400;color:var(--text-tertiary)">(optionnel)</span></label>
                        <div class="obj-comptes">${comptes.map(c => `<label class="obj-compte"><input type="checkbox" value="${esc(c)}" ${lies.includes(c) ? 'checked' : ''} onchange="app._objMajActuelLie()"> ${esc(c)}</label>`).join('')}</div>
                        <div class="obj-hint" id="obj-lie-hint"></div>
                    </div>` : '';
        modal.innerHTML = `
            <div class="modal-header"><h2 class="modal-title">🎯 ${o ? 'Modifier l\'objectif' : 'Nouvel objectif'}</h2></div>
            <div class="modal-body">
                <div style="display:flex;flex-direction:column;gap:.65rem">
                    <div style="display:grid;grid-template-columns:1fr auto;gap:.65rem;align-items:end">
                        <div class="form-group" style="margin:0"><label class="form-label">Nom</label><input type="text" class="form-input" id="obj-nom" placeholder="Voyage Japon..." value="${esc(o?.nom)}"></div>
                        <div class="form-group" style="margin:0"><label class="form-label">Emoji</label>
                            <div class="emoji-picker-wrap">
                                <button type="button" class="emoji-preview-btn" onclick="app.openEmojiPicker('obj-emoji', this)">${esc(o?.emoji || '🎯')}</button>
                                <input type="text" class="form-input" id="obj-emoji" placeholder="🎯" style="display:none" value="${esc(o?.emoji)}">
                            </div>
                        </div>
                    </div>
                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:.65rem">
                        <div class="form-group" style="margin:0"><label class="form-label">Montant cible (€)</label><input type="number" class="form-input" id="obj-cible" placeholder="3500" step="100" value="${esc(o?.cible)}"></div>
                        <div class="form-group" style="margin:0"><label class="form-label">Déjà épargné (€)</label><input type="number" class="form-input" id="obj-actuel" placeholder="0" step="100" value="${esc(o ? o.actuel : '')}"></div>
                    </div>
                    <div class="form-group" style="margin:0"><label class="form-label">Date cible</label><input type="month" class="form-input" id="obj-date" value="${esc(o?.dateTarget)}"></div>
                    ${comptesHtml}
                </div>
            </div>
            <div class="modal-footer">
                <button class="vp-btn-cancel" onclick="app._fermerObjectifModal()">Annuler</button>
                ${o ? `<button class="vp-btn-save vp-btn-danger" onclick="app._fermerObjectifModal();app.supprimerObjectif('${esc(o.id)}')">Supprimer</button>` : ''}
                <button class="vp-btn-save" onclick="app.ajouterObjectif()">${o ? 'Enregistrer' : '+ Ajouter'}</button>
            </div>
        `;
        modal.classList.add('active');
        document.getElementById('overlay').classList.add('active');
        this._objMajActuelLie();
    },

    _fermerObjectifModal() {
        document.getElementById('objectifModal')?.classList.remove('active');
        document.getElementById('overlay')?.classList.remove('active');
    },

    // Comptes cochés dans le formulaire → « Déjà épargné » calculé automatiquement
    _objMajActuelLie() {
        const lies = [...document.querySelectorAll('#objectifModal .obj-compte input:checked')].map(i => i.value);
        const input = document.getElementById('obj-actuel');
        const hint = document.getElementById('obj-lie-hint');
        if (!input) return;
        if (!lies.length) {
            input.readOnly = false;
            input.style.opacity = '';
            if (hint) hint.innerHTML = '';
            return;
        }
        const id = this._objEditId;
        const o = id ? this.data.objectifs.find(x => String(x.id) === id) : null;
        const avant = o?.comptesLies || [];
        let total = 0;
        const partages = [];
        lies.forEach(c => {
            const autres = this._objLies(c).filter(x => String(x.id) !== id);
            // Compte déjà lié : répartition actuelle. Nouveau lien : parts égales (règle appliquée à l'enregistrement)
            const part = o && avant.includes(c) ? this._objPart(c, o.id) : this._objSoldeCompte(c) / (autres.length + 1);
            total += part;
            if (autres.length) partages.push(`${app._esc(c)} partagé avec ${autres.map(x => app._esc((x.emoji || '🎯') + ' ' + x.nom)).join(', ')} : ta part ${this._blEur(part)}`);
        });
        input.value = Math.round(total);
        input.readOnly = true;
        input.style.opacity = '.6';
        if (hint) hint.innerHTML = 'Calculé depuis ton dernier relevé de patrimoine, mis à jour automatiquement.'
            + (partages.length ? '<br>' + partages.join('<br>') + '<br>Tu peux changer la répartition avec « ⚖ Répartir ».' : '');
    },

    /* ── Répartition des comptes entre objectifs ─────────── */
    _objDernierReleve() {
        const pats = (this.data.patrimoine || []).filter(p => p.mois)
            .sort((a, b) => (a.date || a.mois).localeCompare(b.date || b.mois));
        return pats[pats.length - 1] || null;
    },
    _objSoldeCompte(compte) {
        const d = this._objDernierReleve();
        return d ? Math.max(0, parseFloat(d[compte]) || 0) : 0;
    },
    // Objectifs qui utilisent ce compte, dans l'ordre de la liste
    _objLies(compte) {
        return (this.data.objectifs || []).filter(o => (o.comptesLies || []).includes(compte));
    },
    // Part d'un compte attribuée à un objectif : parts égales par défaut, sinon % ou € choisis.
    // En €, si le compte vaut moins que le total réparti, les objectifs sont servis dans l'ordre de la liste.
    _objPart(compte, objId, cfg = (this.data.repartitionComptes || {})[compte], lies = this._objLies(compte).map(o => String(o.id))) {
        const id = String(objId);
        if (!lies.includes(id)) return 0;
        const solde = this._objSoldeCompte(compte);
        if (!cfg) return solde / lies.length;
        const v = k => Math.max(0, parseFloat(cfg.parts?.[k]) || 0);
        if (cfg.mode === 'eur') {
            let reste = solde;
            for (const k of lies) {
                const g = Math.min(v(k), reste);
                reste -= g;
                if (k === id) return g;
            }
            return 0;
        }
        return solde * v(id) / 100;
    },
    _objActuelLie(o) {
        return (o.comptesLies || []).reduce((s, c) => s + this._objPart(c, o.id), 0);
    },
    _objLibelleCompte(c, o) {
        const cfg = (this.data.repartitionComptes || {})[c];
        const n = this._objLies(c).length;
        if (!cfg) return n > 1 ? `${app._esc(c)} (${Math.round(100 / n)} %)` : app._esc(c);
        const v = parseFloat(cfg.parts?.[String(o.id)]) || 0;
        if (cfg.mode === 'eur') return `${app._esc(c)} (${this._blEur(v)})`;
        return v >= 100 ? app._esc(c) : `${app._esc(c)} (${v} %)`;
    },

    _repCouleurs: ['#5c4ee6', '#00b0ff', '#00c853', '#ff9100', '#e040fb', '#ff5252'],

    _repPartsEgales(n) {
        const base = Math.floor(100 / n);
        return Array.from({ length: n }, (_, i) => base + (i < 100 - base * n ? 1 : 0));
    },

    ouvrirRepartition() {
        const rep = this.data.repartitionComptes || {};
        const comptes = (this.data.comptes || []).filter(c => this._objLies(c).length);
        if (!comptes.length) { this.notify('Coche d\'abord un compte dans un objectif', 'warning'); return; }
        // Brouillon : une entrée par compte utilisé, valeurs dans l'ordre des objectifs liés
        this._repDraft = comptes.map(c => {
            const lies = this._objLies(c);
            const cfg = rep[c];
            const valeurs = cfg ? lies.map(o => Math.max(0, parseFloat(cfg.parts?.[String(o.id)]) || 0)) : this._repPartsEgales(lies.length);
            return { compte: c, mode: cfg?.mode === 'eur' ? 'eur' : 'pct', ids: lies.map(o => String(o.id)), valeurs };
        });
        let modal = document.getElementById('repartitionModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'repartitionModal';
            modal.className = 'modal rep-modal';
            document.body.appendChild(modal);
        }
        this._repRender();
        modal.classList.add('active');
        document.getElementById('overlay').classList.add('active');
    },

    _repCfg(d) {
        return { mode: d.mode, parts: Object.fromEntries(d.ids.map((id, k) => [id, d.valeurs[k]])) };
    },

    _repRender() {
        const modal = document.getElementById('repartitionModal');
        if (!modal || !this._repDraft) return;
        const objs = this.data.objectifs || [];
        const couleur = id => this._repCouleurs[objs.findIndex(o => String(o.id) === id) % this._repCouleurs.length];
        const blocs = this._repDraft.map((d, i) => {
            const solde = this._objSoldeCompte(d.compte);
            const rows = d.ids.map((id, k) => {
                const o = objs.find(x => String(x.id) === id);
                const unite = d.mode === 'pct' ? '%' : '€';
                return `<div class="rep-row">
                    <span class="rep-nom"><i class="rep-dot" style="background:${couleur(id)}"></i>${app._esc((o?.emoji || '🎯') + ' ' + (o?.nom || ''))}</span>
                    <span class="rep-ctrl"><button type="button" onclick="app._repStep(${i},${k},-1)" aria-label="Moins">−</button><input type="number" min="0" step="${d.mode === 'pct' ? 5 : 50}" value="${d.valeurs[k]}" oninput="app._repSet(${i},${k},this.value)"><em>${unite}</em><button type="button" onclick="app._repStep(${i},${k},1)" aria-label="Plus">+</button></span>
                    <b class="rep-eq" id="rep-eq-${i}-${k}"></b></div>`;
            }).join('');
            return `<div class="rep-acc">
                <div class="rep-head"><div><b>${app._esc(d.compte)}</b> <span class="bl-sub">${this._blEur(solde)}</span></div>
                  <div class="rep-seg"><button type="button" class="${d.mode === 'pct' ? 'on' : ''}" onclick="app._repMode(${i},'pct')">%</button><button type="button" class="${d.mode === 'eur' ? 'on' : ''}" onclick="app._repMode(${i},'eur')">€</button></div></div>
                <div class="rep-bar" id="rep-bar-${i}"></div>
                ${rows}
                <div class="rep-row rep-libre"><span class="rep-nom"><i class="rep-dot" style="background:#e3e8f2"></i>Non affecté</span><span id="rep-free-${i}"></span></div>
                <div class="rep-warn" id="rep-warn-${i}"></div></div>`;
        }).join('');
        const inutilises = (this.data.comptes || []).filter(c => !this._objLies(c).length);
        modal.innerHTML = `
            <div class="modal-header"><h2 class="modal-title">⚖ Répartir mes comptes</h2></div>
            <div class="modal-body">
                <p class="rep-intro">Choisis quelle part de chaque compte sert à chaque objectif, en <b>%</b> ou en <b>€</b>. Mettre 0 retire le compte de l'objectif.</p>
                ${blocs}
                ${inutilises.length ? `<div class="rep-inutil">${inutilises.map(c => app._esc(c)).join(' · ')} : utilisé${inutilises.length > 1 ? 's' : ''} par aucun objectif</div>` : ''}
            </div>
            <div class="modal-footer">
                <button class="btn-secondary rep-egal" onclick="app._repEgal()">Parts égales partout</button>
                <button class="vp-btn-cancel" onclick="app._fermerRepartition()">Annuler</button>
                <button class="vp-btn-save" id="rep-save" onclick="app.enregistrerRepartition()">Enregistrer</button>
            </div>`;
        delete modal.dataset.vpDone;
        if (modal.classList.contains('active')) this._vpPatchModal?.(modal);
        this._repDraft.forEach((_, i) => this._repMaj(i));
    },

    // Met à jour la barre, les montants et les alertes d'un compte sans toucher aux champs (garde le focus)
    _repMaj(i) {
        const d = this._repDraft?.[i];
        if (!d) return;
        const objs = this.data.objectifs || [];
        const solde = this._objSoldeCompte(d.compte);
        const cfg = this._repCfg(d);
        const total = d.valeurs.reduce((s, v) => s + v, 0);
        const parts = d.ids.map(id => this._objPart(d.compte, id, cfg, d.ids));
        const bar = document.getElementById('rep-bar-' + i);
        if (bar) bar.innerHTML = d.ids.map((id, k) => {
            const w = solde > 0 ? parts[k] / solde * 100 : (d.mode === 'pct' ? Math.min(100, d.valeurs[k]) : 0);
            return `<i style="width:${w}%;background:${this._repCouleurs[objs.findIndex(o => String(o.id) === id) % this._repCouleurs.length]}"></i>`;
        }).join('');
        d.ids.forEach((id, k) => {
            const el = document.getElementById(`rep-eq-${i}-${k}`);
            if (!el) return;
            el.textContent = d.mode === 'pct' ? this._blEur(parts[k]) : (solde > 0 ? Math.round(parts[k] / solde * 100) + ' %' : '—');
        });
        const libre = d.mode === 'pct' ? Math.max(0, 100 - total) : Math.max(0, solde - total);
        const freeEl = document.getElementById('rep-free-' + i);
        if (freeEl) freeEl.textContent = d.mode === 'pct' ? `${libre} % · ${this._blEur(solde * libre / 100)}` : this._blEur(libre);
        const warn = document.getElementById('rep-warn-' + i);
        let msg = '', bloque = false;
        if (d.mode === 'pct' && total > 100) { msg = `Total ${total} % : il faut 100 % maximum.`; bloque = true; }
        else if (d.mode === 'eur' && total > solde) {
            const dernier = objs.find(o => String(o.id) === d.ids[d.ids.length - 1]);
            msg = `Tu répartis ${this._blEur(total)} mais le compte vaut ${this._blEur(solde)} : les objectifs sont servis dans l'ordre, ${app._esc(dernier?.nom || '')} reçoit moins.`;
        }
        if (warn) { warn.innerHTML = msg; warn.className = 'rep-warn' + (msg ? (bloque ? ' err' : ' on') : ''); }
        d.bloque = bloque;
        const save = document.getElementById('rep-save');
        if (save) save.disabled = this._repDraft.some(x => x.bloque);
    },

    _repSet(i, k, val) {
        const d = this._repDraft?.[i];
        if (!d) return;
        d.valeurs[k] = Math.max(0, Math.round(parseFloat(val) || 0));
        this._repMaj(i);
    },
    _repStep(i, k, sens) {
        const d = this._repDraft?.[i];
        if (!d) return;
        const pas = d.mode === 'pct' ? 5 : 50;
        d.valeurs[k] = Math.max(0, (Math.round(d.valeurs[k] / pas) + sens) * pas);
        if (d.mode === 'pct') d.valeurs[k] = Math.min(100, d.valeurs[k]);
        this._repRender();
    },
    _repMode(i, mode) {
        const d = this._repDraft?.[i];
        if (!d || d.mode === mode) return;
        const solde = this._objSoldeCompte(d.compte);
        d.valeurs = mode === 'eur'
            ? d.valeurs.map(p => Math.round(solde * p / 100))
            : d.valeurs.map(e => solde > 0 ? Math.min(100, Math.round(e / solde * 100)) : 0);
        d.mode = mode;
        this._repRender();
    },
    _repEgal() {
        (this._repDraft || []).forEach(d => { d.mode = 'pct'; d.valeurs = this._repPartsEgales(d.ids.length); });
        this._repRender();
    },

    _fermerRepartition() {
        document.getElementById('repartitionModal')?.classList.remove('active');
        document.getElementById('overlay')?.classList.remove('active');
        this._repDraft = null;
    },

    enregistrerRepartition() {
        if (!this._repDraft || this._repDraft.some(d => d.bloque)) return;
        if (!this.data.repartitionComptes) this.data.repartitionComptes = {};
        this._repDraft.forEach(d => {
            const garde = d.ids.filter((id, k) => d.valeurs[k] > 0);
            // 0 = le compte est retiré de l'objectif
            d.ids.forEach((id, k) => {
                if (d.valeurs[k] > 0) return;
                const o = this.data.objectifs.find(x => String(x.id) === id);
                if (o) o.comptesLies = (o.comptesLies || []).filter(c => c !== d.compte);
            });
            if (!garde.length) delete this.data.repartitionComptes[d.compte];
            else this.data.repartitionComptes[d.compte] = {
                mode: d.mode,
                parts: Object.fromEntries(d.ids.map((id, k) => [id, d.valeurs[k]]).filter(([, v]) => v > 0))
            };
        });
        this.refreshObjectifs();
        this.save();
        this._fermerRepartition();
        this.notify('Répartition enregistrée', 'success');
    },

    // Un compte ajouté ou retiré d'un objectif → sa répartition repart à parts égales
    _repLienChange(comptes) {
        const rep = this.data.repartitionComptes || {};
        const remis = comptes.filter(c => rep[c]);
        remis.forEach(c => delete rep[c]);
        return remis;
    },

    ajouterObjectif() {
        const nom = document.getElementById('obj-nom').value.trim();
        const emojiInput = document.getElementById('obj-emoji');
        const emojiBtn = emojiInput.closest('.emoji-picker-wrap')?.querySelector('.emoji-preview-btn');
        const emoji = emojiInput.value.trim() || (emojiBtn ? emojiBtn.textContent.trim() : '') || '🎯';
        const cible = parseFloat(document.getElementById('obj-cible').value);
        const comptesLies = [...document.querySelectorAll('#objectifModal .obj-compte input:checked')].map(i => i.value);
        const actuelSaisi = parseFloat(document.getElementById('obj-actuel').value) || 0;
        const dateTarget = document.getElementById('obj-date').value;
        if (!nom || !cible) { this.notify('Remplir nom et cible', 'error'); return; }
        const existant = this._objEditId ? this.data.objectifs.find(o => String(o.id) === this._objEditId) : null;
        const avant = existant?.comptesLies || [];
        const changes = [...comptesLies.filter(c => !avant.includes(c)), ...avant.filter(c => !comptesLies.includes(c))];
        const remis = this._repLienChange(changes);
        const o = existant || { id: crypto.randomUUID() };
        Object.assign(o, { nom, emoji, cible, actuel: actuelSaisi, dateTarget, comptesLies });
        if (!existant) this.data.objectifs.push(o);
        if (comptesLies.length) o.actuel = this._objActuelLie(o);
        this.refreshObjectifs();
        this.save();
        this._fermerObjectifModal();
        this.notify((existant ? 'Objectif mis à jour' : 'Objectif ajouté')
            + (remis.length ? ` · ${remis.join(', ')} repartagé${remis.length > 1 ? 's' : ''} à parts égales` : ''), 'success');
    },

    mettreAJourObjectif(id, nouvelActuel) {
        const obj = this.data.objectifs.find(o => String(o.id) === String(id));
        if (obj) { obj.actuel = parseFloat(nouvelActuel) || 0; this.save(); this.refreshObjectifs(); }
    },

    supprimerObjectif(id) {
        this.showModal('Supprimer l\'objectif', 'Voulez-vous vraiment supprimer cet objectif ?', () => {
            const o = this.data.objectifs.find(x => String(x.id) === String(id));
            this._repLienChange(o?.comptesLies || []);
            this.data.objectifs = this.data.objectifs.filter(o => String(o.id) !== String(id));
            this.refreshObjectifs();
            this.save();
            this.refreshObjectifs();
            this.notify('Objectif supprimé', 'success');
        });
    },

    refreshObjectifs() {
        const objs = this.data.objectifs || [];
        // Objectifs liés à des comptes : la progression suit le dernier relevé de patrimoine
        objs.forEach(o => { if (o.comptesLies?.length) o.actuel = this._objActuelLie(o); });
        const repBtn = document.getElementById('obj-rep-btn');
        if (repBtn) repBtn.style.display = objs.some(o => o.comptesLies?.length) ? '' : 'none';
        const encours = objs.filter(o => o.actuel < o.cible);
        const dc = document.getElementById('d-obj-count');
        if (dc) dc.textContent = `${encours.length} en cours`;
        const list = document.getElementById('objectifs-list');
        if (!list) return;

        if (objs.length === 0) {
            list.innerHTML = `<div class="v-empty" style="padding:1.25rem 1rem">${(this._emptyIllus||{}).bilan||''}<div class="v-empty-title">Aucun objectif</div><p class="v-empty-desc">Définis tes premiers objectifs d'épargne pour te motiver au quotidien.</p></div>`;
            return;
        }

        const now = new Date();
        let totalMensuel = 0, nbMensuel = 0;
        const rows = [...encours, ...objs.filter(o => o.actuel >= o.cible)].map(o => {
            const pct = o.cible > 0 ? Math.min(100, Math.max(0, o.actuel / o.cible * 100)) : 0;
            const done = o.actuel >= o.cible;
            const dateLabel = o.dateTarget ? new Date(o.dateTarget + '-01T12:00').toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' }) : '';
            const parts = [];
            if (done) parts.push('<b class="bl-pos">Atteint ✓</b>');
            else parts.push(Math.round(pct) + ' %');
            if (o.comptesLies?.length) parts.push('suivi automatique : ' + o.comptesLies.map(c => this._objLibelleCompte(c, o)).join(' + '));
            if (!done && o.dateTarget) {
                const [ty, tm] = o.dateTarget.split('-').map(Number);
                const moisRestants = (ty - now.getFullYear()) * 12 + (tm - 1 - now.getMonth());
                if (moisRestants <= 0) parts.push('<span class="bl-neg">échéance dépassée</span>');
                else {
                    const mensuel = Math.ceil((o.cible - o.actuel) / moisRestants);
                    totalMensuel += mensuel; nbMensuel++;
                    parts.push(`à mettre de côté : <b class="obj-mensuel">${this._blEur(mensuel)} / mois</b>`);
                }
            }
            const couleur = done || pct >= 75 ? 'linear-gradient(90deg,#00c853,#69f0ae)' : '';
            return `<div class="bl-goal" role="button" tabindex="0" onclick="app.ouvrirAjoutObjectif('${app._esc(String(o.id))}')" title="Modifier l'objectif">
                <div class="bl-goal-head"><b>${app._esc(o.emoji || '🎯')} ${app._esc(o.nom)}</b><span class="bl-sub">${this._blEur(o.actuel)} / ${this._blEur(o.cible)}${dateLabel ? ' · ' + dateLabel : ''}</span></div>
                <div class="bl-bar"><i style="width:${pct}%${couleur ? ';background:' + couleur : ''}"></i></div>
                <div class="bl-sub">${parts.join(' · ')}</div></div>`;
        }).join('');
        const total = nbMensuel > 1 ? `<div class="bl-goal-total"><span>Pour tenir tous tes objectifs</span><b>${this._blEur(totalMensuel)} / mois</b></div>` : '';
        list.innerHTML = rows + total;
    },

    ajouterNote() {
        const mois = document.getElementById('note-mois').value;
        const texte = document.getElementById('note-texte').value.trim();
        const tag = document.getElementById('note-tag').value;
        if (!mois || !texte) { this.notify('Remplir mois et note', 'error'); return; }
        this.data.notes.push({ id: crypto.randomUUID(), mois, texte, tag });
        this.save();
        this.refreshNotes();
        document.getElementById('note-texte').value = '';
        this.notify('Note enregistrée', 'success');
    },

    openBsNote() {

        const today = new Date();
        const month = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0');
        document.getElementById('bs-note-mois').value = month;
        document.getElementById('bs-note-texte').value = '';
        document.getElementById('bs-note-tag').value = 'Général';
        document.getElementById('bs-note-overlay').classList.add('open');
        document.body.style.overflow = 'hidden';
        setTimeout(() => document.getElementById('bs-note-texte').focus(), 300);
    },

    closeBsNote() {
        this._vpBsClose('bs-note-overlay');
        document.body.style.overflow = '';
    },

    saveBsNote() {
        const mois  = document.getElementById('bs-note-mois').value;
        const texte = document.getElementById('bs-note-texte').value.trim();
        const tag   = document.getElementById('bs-note-tag').value;
        if (!mois || !texte) { this.notify('Remplir le mois et la note', 'error'); return; }
        this.data.notes.push({ id: crypto.randomUUID(), mois, texte, tag });
        this.save();
        this.refreshNotes();
        this.closeBsNote();
        this.notify('Note enregistrée ✓', 'success');
    },

    supprimerNote(id) {
        this.showModal(
            'Supprimer la note',
            'Voulez-vous vraiment supprimer cette note ?',
            () => {
                this.data.notes = this.data.notes.filter(n => String(n.id) !== String(id));
                this.save();
                this.refreshNotes();
                this.notify('Note supprimée', 'success');
            }
        );
    },

    refreshNotes() {
        const container = document.getElementById('notes-list');
        if (!container) return;
        const notes = [...this.data.notes].sort((a, b) => b.mois.localeCompare(a.mois));
        if (notes.length === 0) {
            container.innerHTML = `<div class="v-empty" style="padding:1.25rem 1rem"><div class="v-empty-title">Aucune note</div><p class="v-empty-desc">Note un événement du mois (prime, grosse dépense, changement de situation) : dans un an, ça t'expliquera tes chiffres.</p></div>`;
            return;
        }
        const tagCourt = {
            'Général': 'général',
            'Dépense exceptionnelle': 'dépense',
            'Revenu exceptionnel': 'revenu',
            'Événement important': 'événement',
            'Objectif atteint': 'objectif',
            'Objectif atteint 🎉': 'objectif'
        };
        const visibles = this._notesToutes ? notes : notes.slice(0, 3);
        const rows = visibles.map(n => {
            const [y, m] = n.mois.split('-').map(Number);
            const dateLabel = new Date(y, m - 1, 1).toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' });
            const tag = tagCourt[n.tag] || (n.tag || '').toLowerCase();
            return `<div class="bl-note"><span class="bl-note-date">${dateLabel}</span>
                <div>${app._esc(n.texte)} ${tag ? `<span class="bl-tag">${app._esc(tag)}</span>` : ''}</div>
                <button class="bl-note-del" onclick="app.supprimerNote('${app._esc(String(n.id))}')" title="Supprimer la note">✕</button></div>`;
        }).join('');
        const plus = notes.length > 3
            ? `<button class="bl-link" onclick="app._notesToutes=!app._notesToutes;app.refreshNotes()">${this._notesToutes ? 'Afficher moins ‹' : `+ ${notes.length - 3} note${notes.length - 3 > 1 ? 's' : ''} plus ancienne${notes.length - 3 > 1 ? 's' : ''} ›`}</button>`
            : '';
        container.innerHTML = rows + plus;
    },

    ouvrirAjoutLignePEA() {
        let modal = document.getElementById('lignePEAModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'lignePEAModal';
            modal.className = 'modal';
            document.body.appendChild(modal);
        }
        modal.innerHTML = `
            <div class="modal-header"><h2 class="modal-title">📈 Nouvelle ligne PEA</h2></div>
            <div class="modal-body">
                <div class="grid grid-2">
                    <div class="form-group"><label class="form-label">Nom du titre</label><input type="text" class="form-input" id="lpea-nom" placeholder="MSCI World"></div>
                    <div class="form-group"><label class="form-label">ISIN</label><input type="text" class="form-input" id="lpea-isin" placeholder="IE00B4L5Y983" style="font-family:DM Mono,monospace;letter-spacing:0.04em"></div>
                    <div class="form-group"><label class="form-label">Nombre de parts</label><input type="number" class="form-input" id="lpea-parts" placeholder="10" step="1"></div>
                    <div class="form-group"><label class="form-label">PRU (€ / part)</label><input type="number" class="form-input" id="lpea-pru" placeholder="0.00" step="0.01"></div>
                </div>
                <p style="font-size:0.72rem;color:var(--text-tertiary);font-family:DM Mono,monospace;margin-top:0.5rem">💡 Saisis l'ISIN (ex: <strong>IE00B4L5Y983</strong>) ou directement le ticker Yahoo Finance (ex: <strong>MWRD.PA</strong>). Le cours sera récupéré automatiquement via 🔄 Actualiser.</p>
            </div>
            <div class="modal-footer">
                <button class="vp-btn-cancel" onclick="document.getElementById('lignePEAModal').classList.remove('active');document.getElementById('overlay').classList.remove('active')">Annuler</button>
                <button class="vp-btn-save" onclick="app.ajouterLignePEA()">+ Ajouter</button>
            </div>
        `;
        modal.classList.add('active');
        document.getElementById('overlay').classList.add('active');
    },

    ajouterLignePEA() {
        const nom = document.getElementById('lpea-nom').value.trim();
        const isin = document.getElementById('lpea-isin').value.trim().toUpperCase();
        const parts = parseFloat(document.getElementById('lpea-parts').value) || 0;
        const pru = parseFloat(document.getElementById('lpea-pru').value) || 0;
        if (!nom || !parts) { this.notify('Remplir nom et parts', 'error'); return; }
        this.data.lignesPEA.push({ id: crypto.randomUUID(), nom, isin, ticker: '', parts, pru, valeurActuelle: pru });
        this.save();
        this.refreshLignesPEA();
        this.chartPEA();
        document.getElementById('lignePEAModal').classList.remove('active');
        document.getElementById('overlay').classList.remove('active');
        this.notify('Ligne PEA ajoutée — clique sur 🔄 Actualiser pour récupérer le cours', 'success');
    },

    supprimerLignePEA(id) {
        this.data.lignesPEA = this.data.lignesPEA.filter(l => String(l.id) !== String(id));
        this.save();
        this.refreshLignesPEA();
        this.chartPEA();
        this.notify('Ligne supprimée', 'success');
    },

    refreshLignesPEA() {
        const tbody = document.getElementById('tbody-lignes-pea');
        if (!tbody) return;
        const lignes = this.data.lignesPEA;
        if (lignes.length === 0) {
            tbody.innerHTML = `<tr><td colspan="8" style="padding:0"><div class="v-empty" style="padding:2rem 1rem">${(this._emptyIllus||{}).pea||''}<div class="v-empty-title">Aucune ligne PEA</div><p class="v-empty-desc">Ajoute tes ETF et actions pour suivre ta performance.</p></div></td></tr>`;
            document.getElementById('pv-latente-total').textContent = this.formatCurrency(0);
            return;
        }
        let pvTotal = 0;
        tbody.innerHTML = lignes.map(l => {
            const valeurTotale = l.parts * (l.valeurActuelle || l.pru);
            const investi = l.parts * l.pru;
            const pv = valeurTotale - investi;
            const pvPct = investi > 0 ? ((pv / investi) * 100).toFixed(1) : 0;
            pvTotal += pv;
            const isinDisplay = l.isin || l.ticker || '—';
            return `
            <tr>
                <td><strong>${app._esc(l.nom)}</strong></td>
                <td style="font-family:DM Mono,monospace;font-size:0.72rem;color:var(--text-tertiary)">${isinDisplay}</td>
                <td style="font-family:DM Mono,monospace">${l.parts}</td>
                <td style="font-family:DM Mono,monospace">${this.formatCurrency(l.pru)}</td>
                <td style="font-family:DM Mono,monospace">${this.formatCurrency(l.valeurActuelle || l.pru)}</td>
                <td style="font-family:DM Mono,monospace">${this.formatCurrency(investi)}</td>
                <td class="stat-change ${pv >= 0 ? 'positive' : 'negative'}" style="font-family:DM Mono,monospace">${pv >= 0 ? '+' : ''}${pvPct}%</td>
                <td><button class="btn btn-small btn-secondary" onclick="app.supprimerLignePEA('${l.id}')">✕</button></td>
            </tr>`;
        }).join('');
        document.getElementById('pv-latente-total').textContent = (pvTotal >= 0 ? '+' : '') + this.formatCurrency(pvTotal);
    },

    async _finnhubQuote(ticker) {
        const key = (this.data.parametres.finnhubKey || '').trim();
        if (!key) throw new Error('Clé Finnhub manquante — ouvre les ⚙ Paramètres');
        const url = `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(ticker)}&token=${key}`;
        const r = await Promise.race([
            fetch(url),
            new Promise((_,rej) => setTimeout(() => rej(new Error('Timeout Finnhub')), 8000))
        ]);
        if (!r.ok) throw new Error(`Finnhub HTTP ${r.status}`);
        const d = await r.json();
        if (!d || d.c === undefined || d.c === 0) throw new Error(`Ticker "${ticker}" introuvable sur Finnhub`);
        return d.c;
    },

    async actualiserCoursPEA() {
        const lignes = this.data.lignesPEA;
        if (lignes.length === 0) { this.notify('Ajoute des lignes PEA en premier', 'error'); return; }
        const key = (this.data.parametres.finnhubKey || '').trim();
        if (!key) {
            this.notify('Clé Finnhub manquante — ouvre les ⚙ Paramètres', 'error');
            this.toggleSettings();
            return;
        }

        const btn  = document.getElementById('btn-actualiser-pea');
        const icon = document.getElementById('actualiser-icon');
        if (btn)  btn.disabled = true;
        if (icon) icon.textContent = '⏳';
        this.notify('Récupération des cours Finnhub…', 'info');

        try {
            let mises = 0, nonTrouves = [];

            for (const l of lignes) {
                const ticker = (l.ticker || '').trim();
                if (!ticker) { nonTrouves.push(l.nom + ' (pas de ticker)'); continue; }
                try {
                    const prix = await this._finnhubQuote(ticker);
                    l.valeurActuelle = prix;
                    mises++;
                } catch(e) {
                    nonTrouves.push(l.nom);
                }

                await new Promise(r => setTimeout(r, 200));
            }

            if (mises === 0) throw new Error(`Aucun cours récupéré. Vérifie les tickers de tes lignes PEA (ex: CW8.PA pour Euronext Paris).`);

            const totalValeur  = lignes.reduce((s, l) => s + (l.parts * (l.valeurActuelle || l.pru)), 0);
            const totalInvesti = lignes.reduce((s, l) => s + (l.parts * l.pru), 0);
            const gain = totalValeur - totalInvesti;
            const perf = totalInvesti > 0 ? ((gain / totalInvesti) * 100).toFixed(2) : '0';
            const today = app._jourLocal();
            const entry = { id: crypto.randomUUID(), date: today, valeur: totalValeur, investi: totalInvesti,
                            gainPerte: gain, performance: perf, note: '📡 Finnhub' };
            const idx = this.data.suiviPEA.findIndex(p => p.date === today);
            if (idx >= 0) this.data.suiviPEA[idx] = entry; else this.data.suiviPEA.push(entry);

            this.save();
            this.refreshLignesPEA();
            this.refreshStatsPEA();
            this.afficherPEA();
            this.chartPEA();

            const warn = nonTrouves.length > 0 ? ` · ⚠️ Non trouvés : ${nonTrouves.join(', ')}` : '';
            this.notify(`✅ ${mises} cours mis à jour — PEA : ${this.formatCurrency(totalValeur)}${warn}`, 'success');

        } catch(err) {
            this.notify(`❌ ${err.message}`, 'error');
        } finally {
            if (btn)  btn.disabled = false;
            if (icon) icon.textContent = '🔄';
        }
    },

    _benchmarkPeriod: '1m',
    _benchmarkCache: {},

    toggleBenchmark() {
        const card = document.getElementById('benchmark-card');
        const btn  = document.getElementById('btn-benchmark-toggle');
        if (!card) return;
        const open = card.style.display !== 'none';
        card.style.display = open ? 'none' : 'block';
        btn.textContent = open ? '📊 Benchmark' : '✕ Fermer';
        if (!open) this.refreshBenchmark();
    },

    switchBenchmarkPeriod(el, period) {
        this._benchmarkPeriod = period;
        document.querySelectorAll('.period-btn').forEach(b => {
            b.className = b === el ? 'btn btn-small period-btn active' : 'btn btn-small btn-secondary period-btn';
        });
        this.refreshBenchmark();
    },

    async refreshBenchmark() {
        const key = (this.data.parametres.finnhubKey || '').trim();
        const statsEl = document.getElementById('benchmark-stats');
        const lastEl  = document.getElementById('benchmark-last-update');

        if (!key) {
            if (statsEl) statsEl.innerHTML = '<div class="empty-state"><div class="empty-state-icon">🔑</div><div>Configure ta clé Finnhub dans les ⚙️ Paramètres pour voir le benchmark</div></div>';
            return;
        }

        const peaData = [...this.data.suiviPEA].sort((a, b) => new Date(a.date) - new Date(b.date));
        if (peaData.length < 2) {
            if (statsEl) statsEl.innerHTML = '<div class="empty-state"><div class="empty-state-icon">📊</div><div>Il faut au moins 2 entrées dans ton historique PEA pour comparer</div></div>';
            return;
        }

        const period = this._benchmarkPeriod;
        const now = new Date();
        const cutoff = new Date(now);
        if      (period === '1m') cutoff.setMonth(cutoff.getMonth() - 1);
        else if (period === '3m') cutoff.setMonth(cutoff.getMonth() - 3);
        else if (period === '6m') cutoff.setMonth(cutoff.getMonth() - 6);
        else                      cutoff.setFullYear(cutoff.getFullYear() - 1);

        const peaFiltered = peaData.filter(p => new Date(p.date) >= cutoff);
        if (peaFiltered.length < 1) {
            if (statsEl) statsEl.innerHTML = '<div class="empty-state"><div>Pas assez de données PEA sur cette période</div></div>';
            return;
        }

        if (statsEl) statsEl.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:1.5rem;color:var(--text-tertiary)">⏳ Récupération des indices…</div>';

        try {

            const peaStart = peaFiltered[0].valeur;
            const peaEnd   = peaFiltered[peaFiltered.length - 1].valeur;
            const peaPerf  = peaStart > 0 ? ((peaEnd - peaStart) / peaStart * 100) : 0;

            const [msciPrice, sp500Price] = await Promise.all([
                this._finnhubQuote('IWDA'),
                this._finnhubQuote('SPY'),
            ]);

            const cacheKey = `bench_${period}`;
            let msciPerf = 0, sp500Perf = 0;

            if (this._benchmarkCache[cacheKey]) {
                msciPerf  = this._benchmarkCache[cacheKey].msci;
                sp500Perf = this._benchmarkCache[cacheKey].sp500;
            } else {

                const fromTs = Math.floor(cutoff.getTime() / 1000);
                const toTs   = Math.floor(now.getTime() / 1000);

                const fetchCandles = async (symbol) => {
                    const url = `https://finnhub.io/api/v1/stock/candle?symbol=${symbol}&resolution=D&from=${fromTs}&to=${toTs}&token=${key}`;
                    const r = await fetch(url);
                    const d = await r.json();
                    if (!d || !d.c || d.c.length < 2) return null;
                    return { start: d.c[0], end: d.c[d.c.length - 1], dates: d.t, closes: d.c };
                };

                const [msciCandles, sp500Candles] = await Promise.all([
                    fetchCandles('IWDA'),
                    fetchCandles('SPY'),
                ]);

                if (msciCandles)  msciPerf  = (msciCandles.end - msciCandles.start) / msciCandles.start * 100;
                if (sp500Candles) sp500Perf = (sp500Candles.end - sp500Candles.start) / sp500Candles.start * 100;

                this._benchmarkCache[cacheKey] = { msci: msciPerf, sp500: sp500Perf, ts: Date.now() };

                if (msciCandles && sp500Candles) {
                    const basePeaVal = peaFiltered[0]?.valeur || 1000;
                    this._renderBenchmarkChart(peaFiltered, msciCandles, sp500Candles, basePeaVal);
                }
            }

            const alpha = peaPerf - msciPerf;

            if (statsEl) {
                const fmt = (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`;
                const col = (v) => v >= 0 ? 'var(--success)' : 'var(--danger)';
                statsEl.innerHTML = `
                <div class="stat-card" style="text-align:center">
                    <div class="stat-label">Ton PEA</div>
                    <div class="stat-value" style="color:${col(peaPerf)};font-size:1.8rem">${fmt(peaPerf)}</div>
                    <div class="stat-change" style="color:var(--text-tertiary);font-size:.72rem">${period === '1m' ? '1 mois' : period === '3m' ? '3 mois' : period === '6m' ? '6 mois' : '1 an'}</div>
                </div>
                <div class="stat-card" style="text-align:center">
                    <div class="stat-label">MSCI World (IWDA)</div>
                    <div class="stat-value" style="color:${col(msciPerf)};font-size:1.8rem">${fmt(msciPerf)}</div>
                    <div class="stat-change" style="color:var(--text-tertiary);font-size:.72rem">Référence mondiale</div>
                </div>
                <div class="stat-card" style="text-align:center;${Math.abs(alpha) > 0.1 ? 'border-left:3px solid ' + col(alpha) : ''}">
                    <div class="stat-label">Alpha généré</div>
                    <div class="stat-value" style="color:${col(alpha)};font-size:1.8rem">${fmt(alpha)}</div>
                    <div class="stat-change" style="color:var(--text-tertiary);font-size:.72rem">${alpha > 0 ? '🏆 Tu bats le marché' : alpha < -0.5 ? '📉 En dessous du marché' : '≈ Dans la moyenne'}</div>
                </div>`;
            }

            if (lastEl) lastEl.textContent = ` · Mis à jour : ${new Date().toLocaleTimeString('fr-FR', {hour:'2-digit',minute:'2-digit'})}`;

        } catch(e) {
            if (statsEl) statsEl.innerHTML = `<div style="grid-column:1/-1;color:var(--danger);padding:1rem;font-size:.85rem">❌ Erreur : ${e.message}</div>`;
        }
    },

    _renderBenchmarkChart(peaData, msciCandles, sp500Candles, basePeaVal) {
        const c = this.getChartColors();

        const labels = msciCandles.dates.map(t => {
            const d = new Date(t * 1000);
            return d.toLocaleDateString('fr-FR', {day:'numeric', month:'short'});
        });
        const msciBase  = msciCandles.closes[0];
        const sp500Base = sp500Candles.closes[0];
        const msciNorm  = msciCandles.closes.map(v => ((v - msciBase) / msciBase * 100));
        const sp500Norm = sp500Candles.closes.map(v => ((v - sp500Base) / sp500Base * 100));

        const peaByDate = {};
        peaData.forEach(p => { peaByDate[p.date] = p.valeur; });
        const peaNorm = msciCandles.dates.map(t => {
            const d = new Date(t * 1000).toISOString().split('T')[0];

            const keys = Object.keys(peaByDate).sort();
            const closest = keys.reduce((a, b) => Math.abs(new Date(b) - new Date(d)) < Math.abs(new Date(a) - new Date(d)) ? b : a);
            return closest ? ((peaByDate[closest] - basePeaVal) / basePeaVal * 100) : null;
        });

        if (this.charts.benchmark) this.charts.benchmark.destroy();
        const ctx = document.getElementById('chart-benchmark');
        if (!ctx) return;

        this.charts.benchmark = new Chart(ctx.getContext('2d'), {
            type: 'line',
            data: {
                labels,
                datasets: [
                    {
                        label: 'Ton PEA',
                        data: peaNorm,
                        borderColor: c.primary,
                        backgroundColor: c.bg1,
                        tension: 0.3, fill: true, borderWidth: 3,
                        spanGaps: true
                    },
                    {
                        label: 'MSCI World (IWDA)',
                        data: msciNorm,
                        borderColor: _b1,
                        backgroundColor: 'transparent',
                        tension: 0.3, fill: false, borderWidth: 2,
                        borderDash: [5,3]
                    },
                    {
                        label: 'S&P 500 (SPY)',
                        data: sp500Norm,
                        borderColor: _b2,
                        backgroundColor: 'transparent',
                        tension: 0.3, fill: false, borderWidth: 2,
                        borderDash: [2,3]
                    }
                ]
            },
            options: {
                responsive: true, maintainAspectRatio: false,
                plugins: {
                    legend: this.getChartLegendOptions(),
                    tooltip: {
                        callbacks: {
                            label: (ctx) => `${ctx.dataset.label}: ${ctx.parsed.y !== null ? (ctx.parsed.y >= 0 ? '+' : '') + ctx.parsed.y.toFixed(2) + '%' : 'N/A'}`
                        }
                    }
                },
                scales: {
                    ...this.getChartScaleOptions(),
                    y: {
                        ...this.getChartScaleOptions().y,
                        ticks: {
                            ...this.getChartScaleOptions().y.ticks,
                            callback: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`
                        }
                    }
                }
            }
        });
    },

    _emojiData: {
        '😀 Smileys': ['😀','😃','😄','😁','😆','😅','🤣','😂','🙂','🙃','🫠','😉','😊','😇','🥰','😍','🤩','😘','😗','☺️','😚','😙','🥲','😋','😛','😜','🤪','😝','🤑','🤗','🤭','🫢','🫣','🤫','🤔','🫡','🤐','🤨','😐','😑','😶','🫥','😶‍🌫️','😏','😒','🙄','😬','😮‍💨','🤥','🫨','😌','😔','😪','🤤','😴','😷','🤒','🤕','🤢','🤮','🤧','🥵','🥶','🥴','😵','😵‍💫','🤯','🤠','🥳','🥸','😎','🤓','🧐','😕','🫤','😟','🙁','☹️','😮','😯','😲','😳','🥺','🥹','😦','😧','😨','😰','😥','😢','😭','😱','😖','😣','😞','😓','😩','😫','🥱','😤','😡','😠','🤬','😈','👿','💀','☠️','💩','🤡','👹','👺','👻','👽','👾','🤖'],
        '👋 Gestes': ['👋','🤚','🖐️','✋','🖖','🫱','🫲','🫳','🫴','🫷','🫸','👌','🤌','🤏','✌️','🤞','🫰','🤟','🤘','🤙','👈','👉','👆','🖕','👇','☝️','🫵','👍','👎','✊','👊','🤛','🤜','👏','🙌','🫶','👐','🤲','🤝','🙏','✍️','💅','🤳','💪','🦾','🦿','🦵','🦶','👂','🦻','👃','🫀','🫁','🧠','🦷','🦴','👀','👁️','👅','👄','🫦','👶','🧒','👦','👧','🧑','👱','👨','🧔','👩','🧓','👴','👵'],
        '👨‍💼 Personnes': ['🧑‍⚕️','👨‍⚕️','👩‍⚕️','🧑‍🎓','👨‍🎓','👩‍🎓','🧑‍🏫','👨‍🏫','👩‍🏫','🧑‍⚖️','👨‍⚖️','👩‍⚖️','🧑‍🌾','👨‍🌾','👩‍🌾','🧑‍🍳','👨‍🍳','👩‍🍳','🧑‍🔧','👨‍🔧','👩‍🔧','🧑‍🏭','👨‍🏭','👩‍🏭','🧑‍💼','👨‍💼','👩‍💼','🧑‍🔬','👨‍🔬','👩‍🔬','🧑‍🎨','👨‍🎨','👩‍🎨','🧑‍🚒','👨‍🚒','👩‍🚒','🧑‍✈️','👨‍✈️','👩‍✈️','🧑‍🚀','👨‍🚀','👩‍🚀','🧑‍💻','👨‍💻','👩‍💻','👮','💂','🕵️','👷','🥷','🫅','🤴','👸','👰','🤵','🎅','🤶','🧙','🧚','🧛','🧜','🧝','🧞','🧟','🧌','🦸','🦹','💆','💇','🚶','🧍','🧎','🏃','💃','🕺','🧗','🏋️','🤼','🤸','⛹️','🏊','🤽','🚣','🧘','🛀'],
        '🐶 Animaux': ['🐶','🐱','🐭','🐹','🐰','🦊','🐻','🐼','🐨','🐯','🦁','🐮','🐷','🐽','🐸','🐵','🙈','🙉','🙊','🐒','🐔','🐧','🐦','🐤','🐣','🐥','🦆','🦅','🦉','🦇','🐺','🐗','🐴','🦄','🫎','🫏','🐝','🪱','🐛','🦋','🐌','🐞','🐜','🪲','🦟','🦗','🪳','🕷️','🦂','🐢','🐍','🦎','🦖','🦕','🐙','🦑','🦐','🦞','🦀','🪸','🐡','🐠','🐟','🐬','🐳','🐋','🦈','🐊','🐅','🐆','🦓','🦍','🦧','🦣','🐘','🦛','🦏','🐪','🐫','🦒','🦘','🦬','🐃','🐂','🐄','🐎','🐖','🐏','🐑','🦙','🐐','🦌','🫚','🐕','🐩','🦮','🐕‍🦺','🐈','🐈‍⬛','🪶','🐓','🦃','🦤','🦚','🦜','🦢','🦩','🕊️','🐇','🦝','🦨','🦡','🦫','🦦','🦥','🐁','🐀','🐿️','🦔','🐾'],
        '🌸 Plantes': ['🌸','🌺','🌻','🌹','🥀','🪷','🌷','💐','🌼','🌾','🍀','🍁','🍂','🍃','🪻','🌱','🪴','🌲','🌳','🌴','🌵','🎋','🎍','🍄','🪸','🪨','🌊','🌿'],
        '🍎 Nourriture': ['🍎','🍐','🍊','🍋','🍌','🍉','🍇','🍓','🫐','🍈','🍒','🍑','🥭','🍍','🥥','🥝','🍅','🍆','🥑','🫛','🥦','🥬','🥒','🌶️','🫑','🧄','🧅','🥔','🍠','🫚','🥐','🥖','🍞','🥨','🥯','🧀','🥚','🍳','🧈','🥞','🧇','🥓','🥩','🍗','🍖','🦴','🌭','🍔','🍟','🍕','🫓','🥪','🥙','🧆','🌮','🌯','🫔','🥗','🥘','🫕','🥫','🍝','🍜','🍲','🍛','🍣','🍱','🥟','🦪','🍤','🍙','🍚','🍘','🍥','🥮','🍢','🧁','🍰','🎂','🍮','🍭','🍬','🍫','🍿','🍩','🍪','🌰','🥜','🍯','🫙','🧂','🥫','🍼','🥛','☕','🫖','🍵','🧃','🥤','🧋','🍶','🍾','🍷','🍸','🍹','🍺','🍻','🥂','🥃','🫗','🥤','🧊'],
        '⚽ Sport': ['⚽','🏀','🏈','⚾','🥎','🎾','🏐','🏉','🥏','🎱','🏓','🏸','🏒','🏑','🥍','🏏','🪃','🥅','⛳','🪁','🏹','🎣','🤿','🥊','🥋','🎽','🛹','🛼','🛷','⛸️','🥌','🎿','⛷️','🏂','🪂','🏋️','🤼','🤸','⛹️','🤺','🤾','🏌️','🏇','🏄','🏊','🤽','🚣','🧗','🚵','🚴','🎯','🏆','🥇','🥈','🥉','🏅','🎖️','🎗️','🎫','🎟️','🎪','🎭','🎨','🎬','🎤','🎧','🎼','🎵','🎶','🎷','🪗','🎸','🎹','🎺','🎻','🪕','🥁','🪘','🎮','🕹️','🎲','🧩','🪅','🪆','🎴','🀄','♟️'],
        '🚗 Transport': ['🚗','🚕','🚙','🚌','🚎','🏎️','🚓','🚑','🚒','🚐','🛻','🚚','🚛','🚜','🏍️','🛵','🛺','🚲','🛴','🛹','🛼','🚏','🛣️','🛤️','⛽','🛞','🚨','🚥','🚦','🛑','🚧','⚓','🛟','⛵','🚤','🛥️','🛳️','⛴️','🚢','✈️','🛩️','🛫','🛬','🪂','💺','🚁','🚟','🚠','🚡','🛰️','🚀','🛸','🪐','🚂','🚃','🚄','🚅','🚆','🚇','🚈','🚉','🚊','🚝','🚞','🚋','🚍','🛕','🚒'],
        '🏠 Lieux': ['🏠','🏡','🏢','🏣','🏤','🏥','🏦','🏧','🏨','🏩','🏪','🏫','🏬','🏭','🏯','🏰','💒','🗼','🗽','⛪','🕌','🛕','🕍','⛩️','🕋','⛲','⛺','🛖','🏕️','🌁','🌃','🏙️','🌄','🌅','🌆','🌇','🌉','🗾','🎑','🏞️','🌌','🌠','🎇','🎆','🌇','🗺️'],
        '💡 Objets': ['💡','🔦','🕯️','🪔','🧱','🪞','🪟','🛋️','🪑','🚽','🪠','🚿','🛁','🪤','🧴','🧷','🧹','🧺','🧻','🪣','🧼','🫧','🪥','🧽','🪒','🛒','🚪','🪜','🧲','🪝','🧰','🔧','🔨','🪚','⚒️','🛠️','⛏️','🔩','🪛','🔗','⛓️','🧲','💊','💉','🩸','🩹','🩺','🩻','🩼','🩻','🔬','🔭','🧬','🦠','🧫','🧪','🌡️','🪜','💰','💴','💵','💶','💷','💸','💳','🪙','💹','✉️','📧','📨','📩','📪','📫','📬','📭','📮','🗳️','✏️','✒️','🖋️','🖊️','📝','📁','📂','🗂️','📅','📆','🗒️','🗓️','📇','📈','📉','📊','📋','📌','📍','🗺️','📏','📐','✂️','🗃️','🗄️','🗑️','🔒','🔓','🔏','🔐','🔑','🗝️','🪓','⚔️','🛡️','🪃','🏹','🔫','🪤','⚙️','🗜️','⚖️','🦯','🔗','🧲','💈','🔮','🪄','🧿','🪬','🪩','🪭','🧸','🪆','🎭','🖼️','🎨','🧵','🪡','🧶','🪢','🔔','🔕','📣','📢'],
        '💻 Tech': ['💻','🖥️','🖨️','⌨️','🖱️','🖲️','💾','💿','📀','🧮','📱','☎️','📞','📟','📠','📺','📷','📸','📹','🎥','📽️','🎞️','📡','🔋','🪫','🔌','💡','🔦','🕯️','📲','⌚','📡','🛰️','🤖','🎙️','🎚️','🎛️'],
        '🌟 Symboles': ['❤️','🧡','💛','💚','💙','💜','🖤','🤍','🤎','💔','❣️','💕','💞','💓','💗','💖','💘','💝','💟','☮️','✝️','☪️','🕉️','☸️','🔯','🛐','⭐','🌟','✨','💫','⚡','🔥','🌈','☀️','🌤️','⛅','🌥️','☁️','🌦️','🌧️','⛈️','🌩️','🌨️','❄️','☃️','⛄','🌬️','💨','💧','💦','🌊','🌍','🌎','🌏','🪐','🌕','🌖','🌗','🌘','🌑','🌒','🌓','🌔','🌙','🌛','🌜','🌝','🌞','🪩','✅','❌','⭕','🛑','⛔','📛','🚫','💯','❗','❕','❓','❔','‼️','⁉️','♻️','⚠️','🔱','⚜️','🔰','✔️','🔴','🟠','🟡','🟢','🔵','🟣','⚫','⚪','🟤','🔺','🔻','🔷','🔶','🔹','🔸','💠','🔘','🔲','🔳','▪️','▫️','◾','◽','◼️','◻️','🟥','🟧','🟨','🟩','🟦','🟪','⬛','⬜','🟫'],
        '🌈 Nature': ['🌸','🌺','🌻','🌹','🥀','🌷','🌱','🌲','🌳','🌴','🌵','🎋','🎍','🍀','🍁','🍂','🍃','🪴','🪷','💐','🌾','🍄','🪸','🪨','🌊','💧','💦','⛰️','🏔️','🗻','🌋','🏝️','🏜️','🏕️','🌾','🐾','🦋','🌈','☀️','🌤️','⛅','☁️','🌧️','⛈️','🌩️','🌨️','❄️','☃️','⛄','🌬️','💨','🌪️','🌫️','🌊','🌍','🌎','🌏','🪐','💫','⭐','🌟','✨','☄️','💥','🔥','🌈'],
        '🎉 Fêtes': ['🎉','🎊','🎈','🎁','🎀','🎗️','🎟️','🎫','🎖️','🏆','🥇','🥈','🥉','🏅','🎃','🎄','🎆','🎇','🧨','✨','🎋','🎍','🎎','🎐','🎑','🧧','🎠','🎡','🎢','🎪','🤹','🎭','🩰','🎬','🎤','🎧','🎼','🎵','🎶','🎷','🪗','🎸','🎹','🎺','🎻','🪕','🥁','🪘','🎮','🕹️','🎲','🧩','🪅','🪆','🧸','♠️','♥️','♦️','♣️','♟️','🃏','🀄','🎴'],
        '💼 Travail': ['💼','📁','📂','🗂️','📊','📈','📉','📋','📌','📍','📎','🖇️','📏','📐','✂️','🗃️','🗄️','🗑️','💡','🖊️','🖋️','✒️','📝','💻','🖥️','🖨️','⌨️','🖱️','🖲️','💾','💿','📀','🧮','📱','☎️','📞','📟','📠','📺','📷','📸','📹','🎥','📡','🔋','🔌','🏦','🏧','💰','💳','💸','📦','🏷️','🛍️','📬','📮','📝','🗒️','🗓️','📅','📆','🔐','🔒','🔓','🔑','🗝️','⚙️','🔧','🔨','🛠️','🔬','🔭'],
        '🇫🇷 Drapeaux': ['🏳️','🏴','🏁','🚩','🏳️‍🌈','🏳️‍⚧️','🏴‍☠️','🇫🇷','🇧🇪','🇨🇭','🇱🇺','🇲🇨','🇦🇩','🇮🇹','🇪🇸','🇵🇹','🇩🇪','🇦🇹','🇬🇧','🇺🇸','🇨🇦','🇦🇺','🇯🇵','🇨🇳','🇧🇷','🇲🇽','🇮🇳','🇷🇺','🇰🇷','🇸🇦','🇮🇱','🇹🇷','🇬🇷','🇳🇱','🇸🇪','🇳🇴','🇩🇰','🇫🇮','🇵🇱','🇵🇱','🇨🇿','🇭🇺','🇷🇴','🇺🇦','🌍','🌎','🌏'],
    },
    _emojiTarget: null,
    _emojiAllFlat: null,

    initEmojiPicker() {
        const picker = document.getElementById('emojiPicker');
        const catTabs = document.getElementById('emoji-cat-tabs');
        const grid = document.getElementById('emoji-grid');

        this._emojiAllFlat = Object.values(this._emojiData).flat();

        const cats = Object.keys(this._emojiData);
        catTabs.innerHTML = cats.map((cat, i) => {
            const icon = cat.split(' ')[0];
            return `<button class="emoji-cat-btn ${i === 0 ? 'active' : ''}" onclick="app.emojiShowCat('${cat}', this)" title="${cat}">${icon}</button>`;
        }).join('');

        this.emojiShowCat(cats[0], catTabs.firstElementChild);

        document.addEventListener('click', (e) => {
            if (!picker.contains(e.target) &&
                !e.target.classList.contains('emoji-preview-btn')) {
                picker.classList.remove('open');
            }
        });
    },

    emojiShowCat(cat, btn) {
        document.querySelectorAll('.emoji-cat-btn').forEach(b => b.classList.remove('active'));
        if (btn) btn.classList.add('active');
        const emojis = this._emojiData[cat] || [];
        this.emojiRenderGrid(emojis);
    },

    _emojiKeywords: {

        '😀':'sourire content heureux','😂':'rire larmes','😍':'amour coeur yeux','😎':'cool lunettes','😭':'pleurer triste','😡':'colère fâché','🤔':'réfléchir question','😴':'dormir sommeil','🤢':'malade nausée','🤧':'rhume éternuer','😷':'masque malade',

        '🏠':'maison home logement','🏡':'maison jardin','🏢':'bureau immeuble travail','🏥':'hôpital médecin santé','🏦':'banque argent','🏪':'magasin boutique','🏫':'école université','🚗':'voiture auto véhicule','🚕':'taxi voiture','🚙':'SUV voiture','🚲':'vélo cyclisme','🛵':'scooter moto','🏍':'moto','✈️':'avion voyage vol','🚂':'train','🚌':'bus transport','⚓':'ancre bateau','🚀':'fusée espace','🛸':'ovni vaisseau',

        '🍎':'pomme fruit','🍊':'orange fruit','🍋':'citron','🍇':'raisin fruit','🍓':'fraise fruit','🍕':'pizza','🍔':'burger hamburger','🍟':'frites','🌮':'taco','🍜':'ramen nouilles','🍣':'sushi japonais','🍺':'bière alcool','🍷':'vin alcool rouge','☕':'café thé boisson','🧃':'jus boisson',

        '🌸':'fleur cerisier','🌺':'fleur hibiscus','🌻':'tournesol fleur','🌹':'rose fleur','🌱':'plante pousse','🌲':'arbre forêt','🌴':'palmier tropical','🌵':'cactus désert','🍀':'trèfle chance','❄️':'neige froid hiver','🔥':'feu flamme chaud','💧':'eau goutte','🌊':'vague mer ocean','🌈':'arc-en-ciel','⭐':'étoile','🌙':'lune nuit','☀️':'soleil journée',

        '🐶':'chien animal','🐱':'chat animal','🐭':'souris animal','🐰':'lapin animal','🐻':'ours animal','🐼':'panda animal','🦊':'renard animal','🐯':'tigre animal','🦁':'lion animal','🐮':'vache animal','🐷':'cochon animal','🐸':'grenouille animal','🐠':'poisson mer','🐬':'dauphin mer','🦋':'papillon insecte','🐝':'abeille insecte',

        '⚽':'foot football sport','🏀':'basket basketball sport','🎾':'tennis sport','🏊':'natation nager sport','🚴':'cyclisme vélo sport','🏆':'trophée victoire gagnant','🥇':'médaille or premier','🎯':'cible objectif but',

        '💼':'travail bureau mallette','💻':'ordinateur pc travail','📱':'téléphone mobile','💰':'argent monnaie sac','💵':'billet argent dollar','💳':'carte crédit paiement','💸':'argent dépense payer','📊':'graphique stats données','📈':'hausse croissance','📉':'baisse perte','🏧':'distributeur ATM','💹':'bourse finance','📝':'note écrire liste','📅':'calendrier date','✉️':'email lettre message','📞':'téléphone appel',

        '💊':'médicament pilule santé','💉':'vaccin injection santé','🩺':'médecin docteur santé','🏋':'musculation gym sport','🧘':'yoga méditation',

        '🎉':'fête anniversaire célébration','🎊':'fête confetti','🎁':'cadeau présent','🎂':'gâteau anniversaire','🎄':'noël sapin','❤️':'amour coeur','💔':'coeur brisé','💯':'cent parfait','✅':'validé ok oui','❌':'non croix annuler','⚠️':'attention danger alerte','🔔':'notification cloche alerte','🔕':'silencieux muet',

        '🛒':'courses shopping chariot','🧹':'ménage nettoyer','🧺':'linge lavage','🛁':'bain douche','🚿':'douche','🪴':'plante intérieur','🛋':'canapé salon','🪑':'chaise','🚪':'porte','💡':'lampe idée lumière','🔑':'clé porte','🔒':'serrure sécurité',

        '📺':'télé streaming Netflix','🎵':'musique Spotify abonnement','🌐':'internet box wifi','🏠':'loyer logement maison','💈':'coiffeur salon','🚿':'eau facture','⚡':'électricité facture','🔥':'gaz facture chauffage','📦':'abonnement livraison colis','🚌':'transport abonnement',
    },

    emojiSearch(query) {
        const picker = document.getElementById('emojiPicker');
        if (!query.trim()) {
            const firstCat = Object.keys(this._emojiData)[0];
            this.emojiShowCat(firstCat, document.querySelector('.emoji-cat-btn'));
            document.querySelectorAll('.emoji-cat-btn').forEach(b => b.style.opacity = '');
            return;
        }

        document.querySelectorAll('.emoji-cat-btn').forEach(b => {
            b.classList.remove('active');
            b.style.opacity = '0.3';
        });
        const q = query.toLowerCase().trim();
        const all = this._emojiAllFlat;

        const byKeyword = all.filter(e => {
            const kw = this._emojiKeywords[e] || '';
            return kw.toLowerCase().includes(q);
        });

        const byCat = [];
        Object.entries(this._emojiData).forEach(([cat, emojis]) => {
            if (cat.toLowerCase().includes(q)) byCat.push(...emojis);
        });

        const results = [...new Set([...byKeyword, ...byCat])];
        this.emojiRenderGrid(results.length > 0 ? results : []);
        if (results.length === 0) {
            document.getElementById('emoji-grid').innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:1rem;color:var(--text-tertiary);font-size:0.8rem">Aucun résultat pour "${query}"</div>`;
        }
    },

    emojiRenderGrid(emojis) {
        const grid = document.getElementById('emoji-grid');
        grid.innerHTML = emojis.map(e =>
            `<button class="emoji-btn" onclick="app.emojiSelect('${e}')" title="${e}">${e}</button>`
        ).join('');
    },

    openEmojiPickerForCat(cat, btn) {
        this._emojiCatTarget = cat;
        this._emojiCatSelected = this.data.catEmojis?.[cat] || this._getCatEmoji(cat);

        // Remplir le subtitle
        const subtitle = document.getElementById('emoji-cat-modal-subtitle');
        if (subtitle) subtitle.textContent = cat;

        // Aperçu initial
        this._updateEmojiCatPreview(this._emojiCatSelected, cat);

        // Remplir les onglets
        this._initEmojiCatTabs();

        // Reset recherche
        const search = document.getElementById('emoji-cat-search');
        if (search) search.value = '';

        // Ouvrir la modal avec son propre overlay (z-index > budgetsModal)
        document.getElementById('emoji-cat-overlay')?.classList.add('open');
        document.getElementById('modal-emoji-cat')?.classList.add('open');
        document.body.style.overflow = 'hidden';
    },

    _updateEmojiCatPreview(emoji, cat) {
        const preview = document.getElementById('emoji-cat-preview');
        const name    = document.getElementById('emoji-cat-preview-name');
        if (preview) preview.textContent = emoji;
        if (name)    name.textContent    = cat || this._emojiCatTarget || '—';
        this._emojiCatSelected = emoji;
    },

    _initEmojiCatTabs() {
        const tabs = document.getElementById('emoji-cat-tabs-modal');
        if (!tabs) return;
        const cats = Object.keys(this._emojiData);
        tabs.innerHTML = cats.map((cat, i) => {
            const icon = cat.split(' ')[0];
            return `<button class="emoji-cat-btn ${i === 0 ? 'active' : ''}"
                style="border-radius:10px;padding:.3rem .5rem;font-size:1.1rem;border:1px solid var(--border-color);background:var(--bg-secondary);cursor:pointer;flex-shrink:0;transition:background .15s"
                onclick="app._emojiCatShowCat('${cat}', this)" title="${cat}">${icon}</button>`;
        }).join('');
        this._emojiCatShowCat(cats[0], tabs.firstElementChild);
    },

    _emojiCatShowCat(cat, btn) {
        document.querySelectorAll('#emoji-cat-tabs-modal .emoji-cat-btn').forEach(b => {
            b.classList.remove('active');
            b.style.background = 'var(--bg-secondary)';
        });
        if (btn) { btn.classList.add('active'); btn.style.background = 'var(--bg-card)'; }
        this._emojiCatRenderGrid(this._emojiData[cat] || []);
    },

    _emojiCatRenderGrid(emojis) {
        const grid = document.getElementById('emoji-cat-grid');
        if (!grid) return;
        grid.innerHTML = emojis.map(e =>
            `<button onclick="app._emojiCatSelect('${e}')"
             style="font-size:1.3rem;border:none;background:none;cursor:pointer;border-radius:8px;padding:.2rem;transition:background .12s;line-height:1.4"
             onmouseover="this.style.background='var(--bg-secondary)'"
             onmouseout="this.style.background='none'"
             title="${e}">${e}</button>`
        ).join('');
    },

    _emojiCatSelect(emoji) {
        this._updateEmojiCatPreview(emoji, this._emojiCatTarget);
    },

    _emojiCatSearch(query) {
        if (!query.trim()) {
            const firstCat = Object.keys(this._emojiData)[0];
            this._emojiCatShowCat(firstCat, document.querySelector('#emoji-cat-tabs-modal .emoji-cat-btn'));
            document.querySelectorAll('#emoji-cat-tabs-modal .emoji-cat-btn').forEach(b => b.style.opacity = '');
            return;
        }
        document.querySelectorAll('#emoji-cat-tabs-modal .emoji-cat-btn').forEach(b => {
            b.classList.remove('active');
            b.style.background = 'var(--bg-secondary)';
            b.style.opacity = '.4';
        });
        const q = query.toLowerCase().trim();
        const all = this._emojiAllFlat || Object.values(this._emojiData).flat();
        const byKeyword = all.filter(e => (this._emojiKeywords[e] || '').toLowerCase().includes(q));
        const byCat = [];
        Object.entries(this._emojiData).forEach(([cat, emojis]) => {
            if (cat.toLowerCase().includes(q)) byCat.push(...emojis);
        });
        const results = [...new Set([...byKeyword, ...byCat])];
        if (results.length === 0) {
            const grid = document.getElementById('emoji-cat-grid');
            if (grid) grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:1rem;color:var(--text-tertiary);font-size:.8rem">Aucun résultat</div>`;
        } else {
            this._emojiCatRenderGrid(results);
        }
    },

    resetEmojiCat() {
        const cat = this._emojiCatTarget;
        if (!cat) return;
        const defaultEmoji = this._getCatEmojiDefault(cat);
        this._updateEmojiCatPreview(defaultEmoji, cat);
    },

    _getCatEmojiDefault(cat) {
        // Retourne l'emoji par défaut (sans tenir compte de catEmojis)
        const match = cat.match(/^\p{Emoji}/u);
        if (match) return match[0];
        const MAP = {
            'ALIMENTATION':'🛒','COURSES':'🛒','MANGER':'🛒','RESTAURANT':'🍽️','RESTAURANTS':'🍽️',
            'LOGEMENT':'🏠','LOYER':'🏠','LOYERS':'🏠','TRANSPORT':'🚗','CARBU':'⛽','CARBURANT':'⛽',
            'LOISIR':'🎮','LOISIRS':'🎮','SANTÉ':'💊','SANTE':'💊','ÉPARGNE':'💎','EPARGNE':'💎',
            'INVESTISSEMENT':'📈','HABILLEMENT':'👔','VETEMENT':'👗','VÊTEMENT':'👗',
            'VOYAGES':'✈️','VOYAGE':'✈️','SPORT':'🏋️','EDUCATION':'📚','HIGH-TECH':'💻',
            'ABONNEMENT':'📱','ABONNEMENTS':'📱','BAR':'🍺','CIGARETTE':'🚬','TABAC':'🚬',
            'AUTRE':'📦','AUTRES':'📦','DIVERS':'📦','SHOPPING':'🛍️','FACTURE':'📄',
        };
        const up = cat.toUpperCase();
        for (const k of Object.keys(MAP)) if (up.includes(k)) return MAP[k];
        return '📦';
    },

    confirmEmojiCat() {
        const cat   = this._emojiCatTarget;
        const emoji = this._emojiCatSelected;
        if (!cat) return;

        if (!this.data.catEmojis) this.data.catEmojis = {};
        // Si l'emoji sélectionné == défaut, supprimer l'entrée custom (économie de stockage)
        if (emoji === this._getCatEmojiDefault(cat)) {
            delete this.data.catEmojis[cat];
        } else {
            this.data.catEmojis[cat] = emoji;
        }
        this.save();

        // Mettre à jour le bouton dans la liste sans re-render
        const btn = document.querySelector(`.cat-emoji-btn[data-cat="${CSS.escape(cat)}"]`);
        if (btn) btn.textContent = emoji;

        // Rafraîchir les zones budget
        this._refreshBudgetHeroAndCats();
        if (document.getElementById('modal-all-cats')?.classList.contains('open')) this._renderAllCatsModal();

        this.closeEmojiCatModal();
        this.notify(`Emoji de "${cat}" mis à jour`, 'success');
    },

    closeEmojiCatModal() {
        document.getElementById('modal-emoji-cat')?.classList.remove('open');
        document.getElementById('emoji-cat-overlay')?.classList.remove('open');
        this._emojiCatTarget   = null;
        this._emojiCatSelected = null;
        document.body.style.overflow = '';
    },

    openEmojiPicker(targetInputId, btn) {
        this._emojiTarget = targetInputId;
        const picker = document.getElementById('emojiPicker');
        const rect = btn.getBoundingClientRect();

        const spaceBelow = window.innerHeight - rect.bottom;
        picker.style.left = Math.min(rect.left, window.innerWidth - 330) + 'px';
        if (spaceBelow > 400) {
            picker.style.top = (rect.bottom + 6) + 'px';
            picker.style.bottom = 'auto';
        } else {
            picker.style.bottom = (window.innerHeight - rect.top + 6) + 'px';
            picker.style.top = 'auto';
        }
        document.getElementById('emoji-search').value = '';
        const firstCat = Object.keys(this._emojiData)[0];
        this.emojiShowCat(firstCat, document.querySelector('.emoji-cat-btn'));
        picker.classList.toggle('open');
    },

    emojiSelect(emoji) {
        // Mode normal (objectifs, récurrences)
        if (this._emojiTarget) {
            const input = document.getElementById(this._emojiTarget);
            if (input) {
                input.value = emoji;
                const btn = input.closest('.emoji-picker-wrap')?.querySelector('.emoji-preview-btn');
                if (btn) btn.textContent = emoji;
            }
        }
        document.getElementById('emojiPicker').classList.remove('open');
    },

    switchPeaOutil(nom, el) {
        ['previsions','calculateur'].forEach(n => {
            const panel = document.getElementById('pea-outil-' + n);
            if (panel) panel.style.display = n === nom ? 'block' : 'none';
        });
        document.querySelectorAll('#pea-outils-card .period-btn').forEach(b => {
            b.classList.toggle('active', b === el);
            b.classList.toggle('btn-secondary', b !== el);
        });
    },

    fermerResumeHebdo() {
        const card = document.getElementById('resume-hebdo-card');
        if (card) card.style.display = 'none';
        localStorage.setItem('resumeHebdoFerme', app._jourLocal());
    },

    checkResumeHebdo() {
        const today     = new Date();
        const dayOfWeek = today.getDay();
        const fermeKey  = localStorage.getItem('resumeHebdoFerme');
        const fermeToday = fermeKey === app._jourLocal(today);
        if (fermeToday) return;

        this.genererResumeHebdo();
    },

    genererResumeHebdo() {
        const card = document.getElementById('resume-hebdo-card');
        if (!card) return;

        const today  = new Date();
        const lundi  = new Date(today); lundi.setDate(today.getDate() - ((today.getDay() + 6) % 7));
        const dimanche = new Date(lundi); dimanche.setDate(lundi.getDate() - 1);
        const lundiPrev = new Date(lundi); lundiPrev.setDate(lundi.getDate() - 7);

        const fmtDate = (d) => d.toLocaleDateString('fr-FR', {day:'numeric', month:'short'});
        const periode = `${fmtDate(lundiPrev)} — ${fmtDate(dimanche)}`;

        const lundiPrevStr  = app._jourLocal(lundiPrev);
        const dimancheStr   = app._jourLocal(dimanche);
        const depsSemaine   = this.data.depenses.filter(d => d.date >= lundiPrevStr && d.date <= dimancheStr);
        const totalSemaine  = depsSemaine.reduce((s,d) => s + d.montant, 0);

        const lundi2Prev = new Date(lundiPrev); lundi2Prev.setDate(lundiPrev.getDate() - 7);
        const lundi2Str  = app._jourLocal(lundi2Prev);
        const deps2Sem   = this.data.depenses.filter(d => d.date >= lundi2Str && d.date < lundiPrevStr);
        const total2Sem  = deps2Sem.reduce((s,d) => s + d.montant, 0);
        const deltaPerc  = total2Sem > 0 ? ((totalSemaine - total2Sem) / total2Sem * 100).toFixed(0) : null;

        const peaSorted = [...this.data.suiviPEA].sort((a,b) => b.date.localeCompare(a.date));
        const peaLast   = peaSorted[0];
        const peaPrev   = peaSorted[1];
        const gainPEA   = (peaLast && peaPrev) ? (peaLast.valeur - peaPrev.valeur) : null;

        const objsEnCours = this.data.objectifs.filter(o => (o.actuel / o.cible) < 1 && (o.actuel / o.cible) >= 0.5);

        const items = [];

        if (depsSemaine.length > 0) {
            const delta = deltaPerc !== null ? (parseInt(deltaPerc) > 0 ? `<span style="color:var(--danger)">+${deltaPerc}%</span>` : `<span style="color:var(--success)">${deltaPerc}%</span>`) : '';
            const topCat = {};
            depsSemaine.forEach(d => { topCat[d.categorie] = (topCat[d.categorie]||0) + d.montant; });
            const cats = Object.entries(topCat).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([c,v])=>`${c} ${this.formatCurrency(v)}`).join(' · ');
            items.push({ icon: '💸', color: 'var(--text-secondary)', title: `Dépenses semaine : ${this.formatCurrency(totalSemaine)} ${delta}`, sub: cats || 'Aucune catégorie' });
        } else {
            items.push({ icon: '✅', color: 'var(--success)', title: 'Aucune dépense la semaine dernière', sub: 'Semaine parfaite !' });
        }

        if (gainPEA !== null) {
            const col = gainPEA >= 0 ? 'var(--success)' : 'var(--danger)';
            items.push({ icon: '📈', color: col, title: `PEA : ${gainPEA >= 0 ? '+' : ''}${this.formatCurrency(gainPEA)} vs entrée précédente`, sub: `Valeur actuelle : ${this.formatCurrency(peaLast.valeur)} · Perf : ${peaLast.performance}%` });
        }

        const budget = Object.values(this.data.budgets).reduce((s,v)=>s+v,0);
        if (budget > 0) {
            const mois = app._jourLocal(today).slice(0, 7);
            const depsMois = this.data.depenses.filter(d=>d.date.startsWith(mois)).reduce((s,d)=>s+d.montant,0);
            const ratio = depsMois / budget * 100;
            const col   = ratio > 90 ? 'var(--danger)' : ratio > 70 ? 'var(--warning)' : 'var(--success)';
            items.push({ icon: ratio > 90 ? '⚠️' : '💰', color: col, title: `Budget mensuel : ${depsMois.toFixed(0)}€ / ${budget}€ (${ratio.toFixed(0)}%)`, sub: ratio > 90 ? 'Attention, budget presque épuisé' : 'Dans les clous' });
        }

        objsEnCours.forEach(o => {
            const pct = (o.actuel/o.cible*100).toFixed(0);
            items.push({ icon: o.emoji||'🎯', color: 'var(--accent-primary)', title: `${o.nom} — ${pct}% atteint`, sub: `${this.formatCurrency(o.actuel)} / ${this.formatCurrency(o.cible)}` });
        });

        if (items.length === 0) return;

        const score = totalSemaine < budget/4 ? '🟢' : totalSemaine < budget/2 ? '🟡' : '🔴';
        const titre = totalSemaine === 0 ? 'Aucune dépense cette semaine !' : totalSemaine < budget/4 ? 'Bonne semaine !' : 'Semaine chargée';

        document.getElementById('resume-hebdo-emoji').textContent  = score;
        document.getElementById('resume-hebdo-titre').textContent  = titre;
        document.getElementById('resume-hebdo-periode').textContent = periode;

        const body = document.getElementById('resume-hebdo-body');
        body.innerHTML = items.map(item => `
            <div style="display:flex;align-items:flex-start;gap:.75rem;padding:.65rem .85rem;background:var(--bg-secondary);border-radius:12px;border-left:3px solid ${item.color}">
                <span style="font-size:1.1rem;flex-shrink:0">${app._esc(item.icon)}</span>
                <div><div style="font-size:.85rem;font-weight:600">${app._esc(item.title)}</div><div style="font-size:.72rem;color:var(--text-tertiary);margin-top:.15rem">${item.sub}</div></div>
            </div>`).join('');

        card.style.display = 'block';
    },

    _importRows: [],

    importCSVDrop(e) {
        e.preventDefault();
        document.getElementById('import-drop-zone').style.borderColor = 'var(--border-color)';
        const file = e.dataTransfer?.files[0];
        if (file) this._parseImportCSV(file);
    },

    importCSVFile(e) {
        const file = e.target.files[0];
        if (file) this._parseImportCSV(file);
    },

    _parseImportCSV(file) {

        const self = this;
        const binReader = new FileReader();
        binReader.onload = (ev) => {
            const bytes = new Uint8Array(ev.target.result);
            let text;
            try {

                text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
            } catch (e) {

                text = new TextDecoder('iso-8859-1').decode(bytes);
            }
            const ok = self._doParse(text);
            if (!ok) self.notify('Format non reconnu. Vérifie que le fichier est bien un CSV de ta banque.', 'error');
        };
        binReader.readAsArrayBuffer(file);
    },

    _doParse(text) {

        const allLines = text.replace(/\r/g, '').split('\n').filter(l => l.trim().length > 2);
        if (allLines.length < 2) return false;

        const sample = allLines.slice(0, 10).join('\n');
        const cnt = (c) => (sample.split(c).length - 1);
        const sepScores = [[';', cnt(';')], [',', cnt(',')], ['\t', cnt('\t')]];
        const sep = sepScores.sort((a,b) => b[1]-a[1])[0][0];

        const splitLine = (l) => l.split(sep).map(c => c.trim().replace(/^["']|["']$/g, '').trim());

        // ── 3. Trouver l'en-tête ─────────────────────────────────────────────
        let headerIdx = -1, headers = [];
        for (let i = 0; i < Math.min(10, allLines.length); i++) {
            const cols = splitLine(allLines[i]);
            if (cols.length >= 3 && cols.filter(c => c.length > 0).length >= 3) {
                headerIdx = i;
                headers = cols.map(c => c.toLowerCase()
                    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
                    .replace(/[^a-z0-9\s]/g, ' ').trim());
                break;
            }
        }
        if (headerIdx === -1) return false;

        const findCol = (...kws) => {
            for (const kw of kws) {
                const idx = headers.findIndex(h => h.includes(kw));
                if (idx !== -1) return idx;
            }
            return -1;
        };

        const colDate    = headers.findIndex(h => h === 'date' || h === 'dat' || h.startsWith('date ') && !h.includes('valeur') && !h.includes('analyse'));
        const colLibelle = findCol('libelle', 'label', 'description', 'intitule', 'operation', 'wording', 'motif', 'detail', 'tiers');
        const colNote    = findCol('note personnelle', 'note');
        const colDebit   = findCol('debit', 'sortie', 'debit ', 'retrait', 'withdrawal', 'montant debit');
        const colCredit  = findCol('credit', 'entree', 'depot', 'deposit', 'montant credit');
        const colMontant = findCol('montant', 'amount', 'valeur');
        const colSolde   = findCol('solde', 'balance', 'cumul');
        const colCateg   = findCol('categorie', 'category');

        const hasDebitCredit  = colDebit !== -1 && colCredit !== -1;
        const hasMontantUnique = !hasDebitCredit && colMontant !== -1;

        this._importRows = [];

        allLines.slice(headerIdx + 1).forEach(line => {
            if (!line.trim()) return;
            const cols = splitLine(line);
            if (cols.length < 2) return;

            let date = null;
            const dateCandidates = colDate >= 0
                ? [cols[colDate] || '']
                : cols.slice(0, Math.min(4, cols.length));

            for (const s of dateCandidates) {
                const m1 = s.match(/^(\d{2})[./](\d{2})[./](\d{4})/);
                const m2 = s.match(/^(\d{4})[-/](\d{2})[-/](\d{2})/);
                const m3 = s.match(/^(\d{4})(\d{2})(\d{2})$/);
                if (m1) { date = m1[3]+'-'+m1[2]+'-'+m1[1]; break; }
                if (m2) { date = m2[1]+'-'+m2[2]+'-'+m2[3]; break; }
                if (m3 && parseInt(m3[2]) <= 12) { date = m3[1]+'-'+m3[2]+'-'+m3[3]; break; }
            }
            if (!date) return;

            let libelle = colLibelle >= 0 ? (cols[colLibelle] || '') : '';
            if (!libelle) {

                libelle = cols.reduce((best, c, i) => {
                    if (i === colSolde || i === colDate) return best;
                    const isText = c.length > 3 && !/^-?[\d\s.,]+$/.test(c);
                    return (isText && c.length > best.length) ? c : best;
                }, '');
            }
            if (!libelle) libelle = 'Transaction';

            const libelleNettoye = this._nettoyerLibelle(libelle);

            let montant = 0, type = 'debit';
            const parseNum = (s) => {
                if (!s || !s.trim() || s.trim() === '-' || s.trim() === '') return NaN;
                let c = s.trim().replace(/\s/g, '');

                if (/^\-?[\d]+\.[\d]{3},[\d]/.test(c)) c = c.replace(/\./g, '').replace(',', '.');

                else if (/^\-?[\d]+,[\d]{3}\.[\d]/.test(c)) c = c.replace(/,/g, '');

                else c = c.replace(',', '.');
                return parseFloat(c);
            };

            if (hasDebitCredit) {
                const d = parseNum(cols[colDebit]  || '');
                const cr = parseNum(cols[colCredit] || '');
                const dVal  = isNaN(d)  ? 0 : Math.abs(d);
                const crVal = isNaN(cr) ? 0 : Math.abs(cr);
                if (dVal > 0)       { montant = dVal;  type = 'debit';  }
                else if (crVal > 0) { montant = crVal; type = 'credit'; }
                else return;
            } else if (hasMontantUnique) {
                const val = parseNum(cols[colMontant] || '');
                if (isNaN(val) || val === 0) return;
                montant = Math.abs(val);
                type    = val < 0 ? 'debit' : 'credit';
            } else {

                const isDateLike = (s) => /^\d{2}[./]\d{2}[./]\d{4}/.test(s) || /^\d{4}[-/]\d{2}[-/]\d{2}/.test(s);
                const candidates = cols.map((c, i) => {
                    if (i === colSolde || isDateLike(c)) return NaN;
                    return parseNum(c);
                }).filter(n => !isNaN(n) && Math.abs(n) >= 0.01 && Math.abs(n) < 99999);
                if (candidates.length === 0) return;
                const sorted = candidates.slice().sort((a,b) => Math.abs(a)-Math.abs(b));
                const val = sorted[0];
                montant = Math.abs(val);
                type    = val < 0 ? 'debit' : 'credit';
            }

            if (montant < 0.01) return;

            const bankCat = colCateg >= 0 ? (cols[colCateg] || '') : '';
            const cat = this._devinerCategorie(libelleNettoye) || this._devinerCategorie(libelle) || this._guessCategory(libelle, bankCat);

            this._importRows.push({
                date, montant, libelle, libelleNettoye,
                note: libelleNettoye,
                categorie: cat, type,
                selected: type === 'debit'
            });
        });

        if (this._importRows.length === 0) return false;

        this._importRows.sort((a,b) => b.date.localeCompare(a.date));
        const ndup = this._markImportDuplicates();

        const nd = this._importRows.filter(r=>r.type==='debit').length;
        const nc = this._importRows.filter(r=>r.type==='credit').length;
        this.notify(this._importRows.length + ' transactions trouvées (' + nd + ' débits, ' + nc + ' crédits)'
            + (ndup ? ' · ' + ndup + ' déjà présente' + (ndup > 1 ? 's' : '') + ', décochée' + (ndup > 1 ? 's' : '') : ''), 'info');
        this._renderImportPreview();
        return true;
    },

    // Doublon = dépense existante avec la même date et le même montant.
    // Chaque dépense existante ne « couvre » qu'une ligne importée : deux achats
    // identiques le même jour restent importables si un seul existe déjà.
    _markImportDuplicates() {
        const key = (date, montant) => date + '|' + Math.round(Math.abs(montant) * 100);
        const existing = new Map();
        (this.data.depenses || []).forEach(d => {
            if (!d.date) return;
            const k = key(d.date.slice(0, 10), d.montant || 0);
            if (!existing.has(k)) existing.set(k, []);
            existing.get(k).push(d);
        });
        let n = 0;
        this._importRows.forEach(row => {
            row.duplicate = null;
            if (row.type !== 'debit') return;
            const list = existing.get(key(row.date, row.montant));
            if (list && list.length) {
                row.duplicate = list.shift();
                row.selected = false;
                n++;
            }
        });
        return n;
    },

    _nettoyerLibelle(raw) {
        if (!raw) return '';
        let s = raw;

        s = s.replace(/^(PAIEMENT PSC|PAIEMENT CB|VIR SEPA|VIR INST|VIR C\/C|VIR LIVRET|VIR ALFA|VIR DE |VIR |RETRAIT DAB|VRST REF\w+|F COTIS|F RETRO|AVOIR |PRELEVEMENT |REM CHQ)\s*/i, '');

        s = s.replace(/^\d{4}\s+/, '');

        s = s.replace(/^([A-Z][A-Z\s\-]{2,20})\s+(?=[A-Z])/g, (m, ville) => {

            return ville.length > 12 ? '' : m;
        });

        s = s.replace(/\s+(CARTE\s+[\d\s*]+.*|GI[PR]\d+.*|CG3\w+.*|VG\w+.*|REF\w+.*|TR\s+\w+.*)/i, '');

        s = s.replace(/\s+\d{8,}.*/g, '');
        s = s.replace(/[*]\w+/g, '');

        s = s.replace(/\s{2,}/g, ' ').trim();

        s = s.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());

        if (s.length < 3) s = raw.substring(0, 45).trim();
        return s;
    },

    _guessCategory(lib, bankCat) {
        const bc = (bankCat || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const l  = lib.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const cats = this.data.budgets ? Object.keys(this.data.budgets) : [];
        const find = (...kws) => cats.find(c => kws.some(k => c.toLowerCase().includes(k))) || null;

        if (/alimentation|grande surface|petit commer|snack|repas au travail/.test(bc)) return find('mang','course','aliment') || 'MANGER';
        if (/loisirs|sport|sortie|restaurant/.test(bc))  return find('loisir') || 'LOISIR';
        if (/culture|passion/.test(bc))                   return find('loisir','culture') || 'LOISIR';
        if (/carburant|vehicule/.test(bc))                return find('carbu','transport') || 'CARBU';
        if (/sante|pharmacie|medecin|optique/.test(bc))   return find('sante') || 'SANTE';
        if (/habillement|shopping|soin/.test(bc))         return find('vetement','habit','shopping') || 'VETEMENT';
        if (/cafe|tabac|jeux/.test(bc))                   return find('bar','cafe','loisir') || 'BAR';
        if (/frais bancaires/.test(bc))                   return find('banque','autre','frais') || (cats[0] || 'AUTRE');

        if (/carrefour|leclerc|lidl|aldi|intermarche|colruyt|casino|monop|thiriet|biocoop|grand frais|intermarch/.test(l)) return find('mang','course') || 'MANGER';
        if (/mcdonald|mcdo|kfc|burger|pizza|subway|kebab|sushi|brasserie|bistro|resto|chez gaston|au p.tit|trane|restaurant|cyrano|san remo|zak food|adas/.test(l)) return find('bar','loisir') || 'BAR';
        if (/netflix|spotify|prime video|disney|apple|google play|xbox|psn|steam|gaming|instant gaming|microsoft|megaport/.test(l)) return find('loisir') || 'LOISIR';
        if (/sncf|ratp|navigo|ter |blabla|total |esso|bp |shell|station|petro|avia |carbu/.test(l)) return find('carbu','transport') || 'CARBU';
        if (/pharmacie|medecin|docteur|hopital|clinique|optic|dentiste/.test(l)) return find('sante') || 'SANTE';
        if (/amazon|fnac|darty|decathlon|zara|h.m|intersport|nike|adidas|klarna|hollister/.test(l)) return find('vetement','habit') || 'VETEMENT';
        if (/loyer|edf|engie|eau |fibre|orange|sfr|bouygues|assurance/.test(l)) return find('loyer','logement') || (cats[0] || 'AUTRE');
        return cats[0] || 'AUTRE';
    },

    _renderImportPreview() {
        const preview = document.getElementById('import-preview');
        const body    = document.getElementById('import-preview-body');
        const title   = document.getElementById('import-preview-title');
        if (!preview || !body) return;

        // Peupler le select compte
        const importCompteSelect = document.getElementById('import-compte-select');
        if (importCompteSelect) {
            const comptes = this.data.comptesPointage || [];
            importCompteSelect.innerHTML = '<option value="">💳 Compte — (optionnel)</option>' +
                comptes.map(c => `<option value="${c.id}">${app._esc(c.nom)}</option>`).join('');
        }

        const cats  = this.data.budgets ? Object.keys(this.data.budgets) : ['AUTRE'];
        const total = this._importRows.length;
        const nd    = this._importRows.filter(r=>r.type==='debit' && !r.duplicate).length;
        const ndup  = this._importRows.filter(r=>r.duplicate).length;
        title.textContent = total + ' transactions trouvées · ' + nd + ' débits pré-cochés'
            + (ndup ? ' · ' + ndup + ' déjà dans Vault (décochées)' : '')
            + ' · Modifie la note si besoin avant d\'importer';

        body.innerHTML = this._importRows.map((row, i) => {
            const color = row.type === 'debit' ? 'var(--danger)' : 'var(--success)';
            const sign  = row.type === 'debit' ? '-' : '+';
            const dupBadge = row.duplicate
                ? '<span title="Déjà dans Vault : '+this._esc((row.duplicate.note || row.duplicate.categorie || '') + ' — ' + row.duplicate.date)+'" style="display:inline-block;margin-top:.2rem;background:rgba(255,152,0,.15);color:var(--warning);border-radius:6px;padding:.15rem .4rem;font-size:.62rem;font-family:DM Mono,monospace;font-weight:600">DÉJÀ LÀ</span>'
                : '';
            const badge = row.type === 'debit'
                ? '<span style="background:rgba(244,67,54,.1);color:var(--danger);border-radius:6px;padding:.15rem .4rem;font-size:.62rem;font-family:DM Mono,monospace;font-weight:600">DÉBIT</span>'
                : '<span style="background:rgba(0,200,83,.1);color:var(--success);border-radius:6px;padding:.15rem .4rem;font-size:.62rem;font-family:DM Mono,monospace;font-weight:600">CRÉDIT</span>';
            const rawEsc   = this._esc(row.libelle);
            const noteEsc  = this._esc(row.note);
            const netEsc   = this._esc(row.libelleNettoye);
            const catOpts  = cats.map(c => '<option value="'+c+'" '+(c===row.categorie?'selected':'')+'>'+c+'</option>').join('');
            return '<tr style="'+(row.type==='credit' || row.duplicate ?'opacity:.6':'')+'">'+
                '<td><input type="checkbox" '+(row.selected?'checked':'')+' onchange="app._importRows['+i+'].selected=this.checked;app._updateImportCount()" style="accent-color:var(--accent-primary)"></td>'+
                '<td style="font-family:DM Mono,monospace;font-size:.75rem;white-space:nowrap">'+row.date+'</td>'+
                '<td style="max-width:200px">'+
                  '<div style="font-size:.82rem;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="'+rawEsc+'">'+netEsc+'</div>'+
                  '<div style="font-size:.62rem;color:var(--text-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:.1rem" title="'+rawEsc+'">'+rawEsc+'</div>'+
                '</td>'+
                '<td><input type="text" value="'+noteEsc+'" oninput="app._importRows['+i+'].note=this.value" style="width:140px;padding:.3rem .5rem;font-size:.75rem;background:var(--bg-secondary);border:1px solid var(--border-color);border-radius:8px;color:var(--text-primary);font-family:inherit"></td>'+
                '<td style="font-weight:700;color:'+color+';font-family:DM Mono,monospace;white-space:nowrap">'+sign+this.formatCurrency(row.montant)+'</td>'+
                '<td>'+badge+(dupBadge ? '<br>'+dupBadge : '')+'</td>'+
                '<td><select data-import-cat style="padding:.25rem .4rem;font-size:.72rem;background:var(--bg-secondary);border:1px solid var(--border-color);border-radius:6px;color:var(--text-primary)" onchange="app._importRows['+i+'].categorie=this.value">'+catOpts+'</select></td>'+
                '</tr>';
        }).join('');

        this._updateImportCount();
        preview.style.display = 'block';
    },

    _updateImportCount() {
        const n   = (this._importRows||[]).filter(r=>r.selected).length;
        const btn = document.getElementById('btn-import-valider');
        const lbl = document.getElementById('import-count-label');
        if (btn) btn.textContent = '✅ Importer la sélection (' + n + ')';
        if (lbl) lbl.textContent = n + ' / ' + (this._importRows||[]).length + ' sélectionnées';
    },

    importToggleAll(checked) {
        (this._importRows||[]).forEach(r => r.selected = checked);
        this._renderImportPreview();
    },

    validerImportCSV() {
        const selected = (this._importRows||[]).filter(r => r.selected);
        if (selected.length === 0) { this.notify('Aucune transaction sélectionnée', 'error'); return; }
        const compteId = document.getElementById('import-compte-select')?.value || null;
        let added = 0;
        selected.forEach(row => {
            this.data.depenses.push({
                id: crypto.randomUUID(),
                categorie: row.categorie,
                montant: row.montant,
                date: row.date,
                note: row.note || row.libelleNettoye || row.libelle,
                compteId: compteId || null
            });
            added++;
        });
        this.save();
        this.annulerImportCSV();
        this.refresh();
        this.refreshBilanAnnuel();
        this.notify('✅ ' + added + ' dépenses importées', 'success');
    },

    annulerImportCSV() {
        this._importRows = [];
        const preview = document.getElementById('import-preview');
        if (preview) preview.style.display = 'none';
        const fileInput = document.getElementById('import-csv-file');
        if (fileInput) fileInput.value = '';
        this.closeBsImport();
    },

    notify(msg, type = 'success') {
        // Toast amélioré — remplace l'ancien système .notification
        let toast = document.getElementById('v-toast-singleton');
        if (!toast) {
            toast = document.createElement('div');
            toast.id = 'v-toast-singleton';
            toast.className = 'v-toast';
            document.body.appendChild(toast);
        }
        clearTimeout(this._toastTimer);
        toast.className = `v-toast ${type}`;
        toast.textContent = msg;
        requestAnimationFrame(() => toast.classList.add('show'));
        this._toastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
    },

    /* ══════════════════════════════════════════════════════
       VAULT BUDGET v4 — Nouvelles fonctions
    ══════════════════════════════════════════════════════ */

    _budgetMonth: null, // "YYYY-MM" ou null = mois courant

    _budgetMonthDate() {
        if (this._budgetMonth) {
            const [y, m] = this._budgetMonth.split('-').map(Number);
            return new Date(y, m - 1, 1);
        }
        return new Date();
    },

    _initBudgetMonthLabel() {
        const MONTHS_FR = ['Jan.','Fév.','Mars','Avr.','Mai','Juin','Juil.','Août','Sep.','Oct.','Nov.','Déc.'];
        const now = new Date();
        this._budgetMonth = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
        const label = MONTHS_FR[now.getMonth()] + ' ' + now.getFullYear();
        const el = document.getElementById('budget-month-label');
        if (el) el.textContent = label;
        const periodEl = document.getElementById('budget-hero-period');
        if (periodEl) periodEl.textContent = label;
    },

    budgetPrevMonth() {
        const d = this._budgetMonthDate();
        d.setMonth(d.getMonth() - 1);
        this._setBudgetMonth(d);
    },

    budgetNextMonth() {
        const d = this._budgetMonthDate();
        d.setMonth(d.getMonth() + 1);
        const now = new Date();
        if (d.getFullYear() > now.getFullYear() || (d.getFullYear() === now.getFullYear() && d.getMonth() > now.getMonth())) return;
        this._setBudgetMonth(d);
    },

    _setBudgetMonth(d) {
        const MONTHS_FR = ['Jan.','Fév.','Mars','Avr.','Mai','Juin','Juil.','Août','Sep.','Oct.','Nov.','Déc.'];
        this._budgetMonth = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
        const label = MONTHS_FR[d.getMonth()] + ' ' + d.getFullYear();
        const labelEl = document.getElementById('budget-month-label');
        if (labelEl) labelEl.textContent = label;
        const periodEl = document.getElementById('budget-hero-period');
        if (periodEl) periodEl.textContent = label;
        const histMois = document.getElementById('hist-filter-mois');
        if (histMois) histMois.value = this._budgetMonth;
        this._refreshBudgetHeroAndCats();
        this.afficherDepenses();
    },

    toggleBudgetDepDropdown() {
        document.getElementById('budget-dep-menu')?.classList.toggle('open');
    },

    openBudgetAnalyseModal(type) {
        // Ferme les menus déroulants (Analyse et « ⋯ »)
        document.getElementById('budget-dep-menu')?.classList.remove('open');
        // Rafraîchit le contenu selon le type
        if (type === 'regle') this.refreshRegle503020();
        if (type === 'rec') this.refreshRecurrences();
        // Ouvre overlay + modal
        document.getElementById('budget-modal-overlay')?.classList.add('open');
        document.getElementById('modal-budget-' + type)?.classList.add('open');
        document.body.style.overflow = 'hidden';
    },

    openBudgetHistoriqueComplet() {
        const wrap = document.getElementById('budget-hist-complet-wrap');
        if (!wrap) return;
        wrap.classList.add('open');
        document.getElementById('budget-modal-overlay')?.classList.add('open');
        document.body.style.overflow = 'hidden';
        // Initialise le filtre mois sur le mois budget courant
        const histMois = document.getElementById('hist-filter-mois');
        if (histMois && this._budgetMonth) histMois.value = this._budgetMonth;
        // Reset type sur "Tout"
        if (!this._histType) this._histType = 'all';
        ['all','dep','rev'].forEach(t => document.getElementById('hist-type-' + t)?.classList.toggle('active', t === (this._histType || 'all')));
        this.afficherDepenses();
    },

    closeBudgetHistoriqueComplet() {
        document.getElementById('budget-hist-complet-wrap')?.classList.remove('open');
        // Ferme overlay seulement si aucune autre modal ouverte
        const anyOpen = ['modal-budget-comp','modal-budget-regle','modal-budget-rec','modal-budget-cashflow','modal-budget-analyse']
            .some(mid => document.getElementById(mid)?.classList.contains('open'));
        if (!anyOpen) {
            document.getElementById('budget-modal-overlay')?.classList.remove('open');
            document.body.style.overflow = '';
        }
    },

    _refreshBudgetRecentTxs() {
        const container = document.getElementById('budget-recent-txs');
        if (!container) return;
        const d = this._budgetMonthDate();
        const y = d.getFullYear(), m = d.getMonth();
        const deps = (this.data.depenses || [])
            .filter(dep => { const dt = new Date(dep.date); return dt.getFullYear() === y && dt.getMonth() === m; })
            .map(dep => ({ id: dep.id, date: dep.date, label: dep.note || dep.categorie, cat: dep.categorie, montant: -dep.montant, type: 'dep' }));
        const revs = (this.data.revenus || [])
            .filter(rev => { const dt = new Date(rev.date); return dt.getFullYear() === y && dt.getMonth() === m; })
            .map(rev => ({ id: rev.id, date: rev.date, label: rev.source || rev.note || 'Revenu', cat: 'Revenu', montant: rev.montant, type: 'rev' }));
        const all = [...deps, ...revs].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 8);
        if (all.length === 0) {
            container.innerHTML = '<div class="empty-state" style="padding:1.5rem"><div class="empty-state-icon">💸</div><div>Aucune transaction pour ce mois</div></div>';
            return;
        }
        const MONTHS_ABBR = ['jan','fév','mars','avr','mai','juin','juil','août','sep','oct','nov','déc'];
        container.innerHTML = all.map(tx => {
            const dt = new Date(tx.date);
            const dateStr = dt.getDate() + ' ' + MONTHS_ABBR[dt.getMonth()];
            const emoji = tx.type === 'rev' ? '💰' : this._getCatEmoji(tx.cat);
            const catName = tx.cat.replace(/^\p{Emoji}\s*/u, '') || tx.cat;
            const amountStr = (tx.montant >= 0 ? '+' : '−') + this.formatCurrency(Math.abs(tx.montant));
            const amountClass = tx.montant >= 0 ? 'budget-tx-amount pos' : 'budget-tx-amount';
            const iconBg = tx.type === 'rev' ? 'rgba(0,200,83,.12)' : 'var(--bg-secondary)';
            const actions = `<button class="budget-tx-action-btn" onclick="event.stopPropagation();app.ouvrirEditTransaction('${tx.type}','${tx.id}')" title="Modifier">✏️</button>
                   <button class="budget-tx-action-btn" onclick="event.stopPropagation();app.${tx.type === 'rev' ? 'supprimerRevenu' : 'supprimerDepense'}('${tx.id}')" title="Supprimer">✕</button>`;
            return `<div class="budget-tx-card budget-tx-card--actions budget-tx-card--edit" onclick="app.ouvrirEditTransaction('${tx.type}','${tx.id}')">
                <div class="budget-tx-icon" style="background:${iconBg}">${emoji}</div>
                <div class="budget-tx-info">
                    <div class="budget-tx-name">${app._esc(tx.label)}</div>
                    <div class="budget-tx-meta">${app._esc(catName)}</div>
                </div>
                <div class="budget-tx-date">${dateStr}</div>
                <div class="${amountClass}">${amountStr}</div>
                <div class="budget-tx-actions">${actions}</div>
            </div>`;
        }).join('');
    },

    closeBudgetAnalyseModal(id) {
        document.getElementById(id)?.classList.remove('open');
        // Ferme overlay si aucune modal ouverte
        const anyOpen = ['modal-budget-comp','modal-budget-regle','modal-budget-rec','modal-budget-cashflow','modal-budget-analyse','budget-hist-complet-wrap']
            .some(mid => document.getElementById(mid)?.classList.contains('open'));
        if (!anyOpen) {
            document.getElementById('budget-modal-overlay')?.classList.remove('open');
            document.body.style.overflow = '';
        }
    },

    _closeBudgetModalOnOutside(e) {
        if (e.target.id !== 'budget-modal-overlay') return;
        // Fix : ignore si le mousedown a commencé à l'intérieur d'une modal ouverte
        if (this._budgetMouseDownInside) return;
        ['modal-budget-comp','modal-budget-regle','modal-budget-rec','modal-budget-cashflow','modal-budget-analyse','budget-hist-complet-wrap','modal-all-cats','modal-emoji-cat','modal-cat-detail','modal-bilan-annuel','modal-bilan-rapport','modal-pea-outils','modal-outil-projection','modal-outil-investir','modal-outil-perf','modal-analyse','modal-an-comparer','modal-an-tendances','modal-an-cashflow','modal-an-explorer'].forEach(id => {
            document.getElementById(id)?.classList.remove('open');
        });
        document.getElementById('budget-modal-overlay')?.classList.remove('open');
        document.body.style.overflow = '';
    },

    _refreshBudgetHeroAndCats() {
        const d = this._budgetMonthDate();
        const y = d.getFullYear(), m = d.getMonth();
        const exclus = this.data.categoriesEpargne || ['ÉPARGNE'];
        const depMois = this.data.depenses.filter(dep => {
            const dt = new Date(dep.date);
            return dt.getFullYear() === y && dt.getMonth() === m;
        });
        const totalDep = depMois
            .filter(dep => !exclus.some(e => dep.categorie.toUpperCase().includes(e.toUpperCase())))
            .reduce((s, dep) => s + dep.montant, 0);
        const budgetTotal = Object.entries(this.data.budgets)
            .filter(([cat]) => !exclus.some(e => cat.toUpperCase().includes(e.toUpperCase())))
            .reduce((s, [, v]) => s + v, 0);
        const restant = budgetTotal - totalDep;
        const pct = budgetTotal > 0 ? Math.min((totalDep / budgetTotal) * 100, 100) : 0;
        const daysInMonth = new Date(y, m + 1, 0).getDate();
        const today = new Date();
        const isCurrentMonth = today.getFullYear() === y && today.getMonth() === m;
        const daysLeft = isCurrentMonth ? daysInMonth - today.getDate() + 1 : 0;

        const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
        const eur0 = v => (v < 0 ? '−' : '') + Math.round(Math.abs(v)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' €';

        // Revenus / solde du mois
        const { total: revenus, source: revSource } = this.getRevenusMois(y, m);
        const solde = revenus - totalDep;
        const aVenir = this._recurrencesAVenir(y, m);
        const totalAVenir = aVenir.reduce((sum, r) => sum + r.montant, 0);
        set('bh-revenus', revenus > 0 ? '+' + eur0(revenus) : '—');
        set('bh-revenus-sub', revSource === 'salaire' ? 'salaire paramétré' : revSource === 'inconnu' ? 'aucun revenu saisi' : '');
        const soldeEl = document.getElementById('bh-solde');
        if (soldeEl) {
            soldeEl.textContent = revenus > 0 ? (solde >= 0 ? '+' : '') + eur0(solde) : '—';
            soldeEl.classList.toggle('neg', revenus > 0 && solde < 0);
        }
        set('bh-dep-sub', totalAVenir > 0 ? '+ ' + eur0(totalAVenir) + ' à venir' : '');
        set('bh-solde-prevu', revenus > 0 && totalAVenir > 0 ? 'prévu fin de mois : ' + (solde - totalAVenir >= 0 ? '+' : '') + eur0(solde - totalAVenir) : '');
        this._renderAVenir(aVenir, y, m);

        set('budget-hero-amount', '−' + eur0(totalDep));
        set('budget-hero-badge', Math.round(pct) + '% utilisé');
        set('budget-hero-restant', this.formatCurrency(restant) + ' restants');
        set('budget-hero-total-label', this.formatCurrency(budgetTotal));
        set('budget-hero-total-label2', this.formatCurrency(budgetTotal));
        if (daysLeft > 0) set('budget-hero-days', daysLeft + ' jour' + (daysLeft > 1 ? 's restants' : ' restant'));
        else set('budget-hero-days', '');
        const sub = document.getElementById('budget-hero-sub');
        if (sub) sub.innerHTML = 'Budget ' + eur0(totalDep) + ' / ' + eur0(budgetTotal) + ' · <b style="color:rgba(255,255,255,.9)">' + (restant >= 0 ? eur0(restant) + ' restants' : eur0(-restant) + ' de dépassement') + '</b>';
        const progEl = document.getElementById('budget-hero-prog');
        if (progEl) {
            progEl.style.width = pct + '%';
        }
        // Repère « aujourd'hui » : où tu devrais en être si tu dépensais régulièrement
        const paceFrac = isCurrentMonth ? today.getDate() / daysInMonth : null;
        this._budgetPaceFrac = paceFrac;
        const paceEl = document.getElementById('budget-hero-pace');
        const paceLeg = document.getElementById('budget-hero-pace-legend');
        if (paceEl) {
            paceEl.style.display = paceFrac !== null ? '' : 'none';
            if (paceFrac !== null) paceEl.style.left = (paceFrac * 100) + '%';
        }
        if (paceLeg) {
            if (paceFrac !== null && budgetTotal > 0) {
                const attendu = budgetTotal * paceFrac;
                const ecart = totalDep - attendu;
                paceLeg.innerHTML = '<span class="bh-pace-tick"></span> aujourd\'hui · ' + (Math.abs(ecart) < budgetTotal * 0.03
                    ? 'dans le rythme'
                    : ecart > 0 ? '<b>' + eur0(ecart) + ' en avance</b> sur le rythme' : eur0(-ecart) + ' de marge sur le rythme');
            } else paceLeg.innerHTML = '';
        }
        this._renderRegleBilan(y, m);
        this._refreshBudgetTopCats(depMois);
        this._refreshBudgetRecentTxs();
    },

    _refreshBudgetTopCats(depMois) {
        const container = document.getElementById('budget-top-cats');
        if (!container) return;
        if (!depMois) {
            const d = this._budgetMonthDate();
            depMois = this.data.depenses.filter(dep => {
                const dt = new Date(dep.date);
                return dt.getFullYear() === d.getFullYear() && dt.getMonth() === d.getMonth();
            });
        }
        const bycat = {};
        depMois.forEach(dep => {
            if (!bycat[dep.categorie]) bycat[dep.categorie] = 0;
            bycat[dep.categorie] += dep.montant;
        });
        const allCats = new Set([...Object.keys(this.data.budgets), ...Object.keys(bycat)]);
        const exclusEp = this.data.categoriesEpargne || ['ÉPARGNE'];
        const estEp = cat => exclusEp.some(e => cat.toUpperCase().includes(e.toUpperCase()));
        const catData = Array.from(allCats)
            .map(cat => ({ cat, spent: bycat[cat] || 0, budget: this.data.budgets[cat] || 0, ep: estEp(cat) }))
            .filter(c => c.spent > 0 || c.budget > 0)          // ex. ÉPARGNE 0 € / 0 € : masquée
            .sort((a, b) => {
                if (a.ep !== b.ep) return a.ep ? 1 : -1;       // l'épargne n'est pas un dépassement : en dernier
                const pa = a.budget > 0 ? a.spent / a.budget : (a.spent > 0 ? Infinity : 0);
                const pb = b.budget > 0 ? b.spent / b.budget : (b.spent > 0 ? Infinity : 0);
                const overA = pa >= 1, overB = pb >= 1;
                if (overA !== overB) return overA ? -1 : 1;    // dépassements en premier
                if (overA) return pb - pa;                     // …du plus gros dépassement au plus petit
                return b.spent - a.spent;                      // puis par montant dépensé
            })
            .slice(0, 8);
        if (catData.length === 0) {
            container.innerHTML = '<div class="empty-state" style="padding:1.5rem"><div class="empty-state-icon">📂</div><div>Aucune catégorie active pour ce mois</div></div>';
            return;
        }
        const getBar = pct => pct >= 100 ? 'linear-gradient(90deg,#f44336,#e57373)' : pct >= 80 ? 'linear-gradient(90deg,#ff9800,#ffb74d)' : 'linear-gradient(90deg,var(--accent-gradient-start),var(--accent-gradient-end))';
        const getBadge = pct => pct >= 100 ? 'danger' : pct >= 80 ? 'warn' : 'ok';
        container.innerHTML = catData.map(({ cat, spent, budget, ep }) => {
            if (ep) {
                // Catégorie d'épargne : un virement mis de côté, pas une dépense en trop
                return `<div class="budget-cat-card budget-cat-card--click" onclick="app.openCatDetail(decodeURIComponent('${encodeURIComponent(cat)}'))">
                <div class="budget-cat-top">
                    <div class="budget-cat-left">
                        <div class="budget-cat-icon">${this._getCatEmoji(cat)}</div>
                        <div class="budget-cat-text"><div class="budget-cat-name">${this._esc(cat)}</div><div class="budget-cat-amounts">${this.formatCurrency(spent)} mis de côté</div></div>
                    </div>
                    <span class="cat-pct-badge" style="color:var(--success)">💰</span>
                </div>
                <div class="budget-cat-progress-wrap"><div class="budget-cat-progress"><div class="budget-cat-progress-fill" style="width:${spent > 0 ? 100 : 0}%;background:linear-gradient(90deg,#00c853,#69f0ae)"></div></div></div>
            </div>`;
            }
            const pct = budget > 0 ? Math.round(spent / budget * 100) : (spent > 0 ? 100 : 0);
            const fillPct = budget > 0 ? Math.min(spent / budget * 100, 100) : (spent > 0 ? 100 : 0);
            const emoji = this._getCatEmoji(cat);
            const catName = cat.replace(/^\p{Emoji}\s*/u, '') || cat;
            return `<div class="budget-cat-card budget-cat-card--click" onclick="app.openCatDetail(decodeURIComponent('${encodeURIComponent(cat)}'))">
                <div class="budget-cat-top">
                    <div class="budget-cat-left">
                        <div class="budget-cat-icon">${emoji}</div>
                        <div class="budget-cat-text"><div class="budget-cat-name">${this._esc(catName)}</div><div class="budget-cat-amounts">${this.formatCurrency(spent)} / ${this.formatCurrency(budget)}</div></div>
                    </div>
                    <span class="cat-pct-badge ${getBadge(pct)}">${pct}%</span>
                </div>
                <div class="budget-cat-progress-wrap"><div class="budget-cat-progress"><div class="budget-cat-progress-fill" style="width:${fillPct}%;background:${getBar(pct)}"></div></div>${
                    this._budgetPaceFrac != null && budget > 0 ? `<div class="pace-marker pace-marker--cat" style="left:${this._budgetPaceFrac * 100}%"></div>` : ''}</div>
            </div>`;
        }).join('');
    },

    /* ── Récurrences « à venir ce mois » ── */
    _recurrenceDue(r, y, m) {
        if (!r.actif) return false;
        if (!r.freq || r.freq === 'mensuel') return true;
        if (!r.moisRef) return false;                        // trimestriel/annuel sans mois de départ
        const [ry, rm] = r.moisRef.split('-').map(Number);
        const diff = (y - ry) * 12 + (m - (rm - 1));
        if (diff < 0) return false;
        return r.freq === 'trimestriel' ? diff % 3 === 0 : diff % 12 === 0;
    },

    _recurrencePayee(r, y, m) {
        const moisStr = y + '-' + String(m + 1).padStart(2, '0');
        const mot = (r.nom || '').toLowerCase().split(/\s+/)[0] || '';
        return (this.data.depenses || []).some(d => {
            if (!d.date || !d.date.startsWith(moisStr)) return false;
            if (d.recurrenceId === r.id) return true;
            if (Math.abs(d.montant - r.montant) > 0.01) return false;
            // Même montant + (nom dans la note, ou date à ±3 jours du jour prévu) : sans doute déjà passée (ex. import CSV)
            const jour = parseInt(d.date.slice(8, 10), 10);
            return (mot.length >= 3 && (d.note || '').toLowerCase().includes(mot)) || Math.abs(jour - (r.jour || 1)) <= 3;
        });
    },

    _recurrencesAVenir(y, m) {
        const today = new Date();
        const moisCourant = today.getFullYear() * 12 + today.getMonth();
        if (y * 12 + m < moisCourant) return [];              // mois passés : rien « à venir »
        return (this.data.recurrences || [])
            .filter(r => this._recurrenceDue(r, y, m) && !this._recurrencePayee(r, y, m))
            .sort((a, b) => (a.jour || 1) - (b.jour || 1));
    },

    _renderAVenir(liste, y, m) {
        const box = document.getElementById('budget-a-venir');
        if (!box) return;
        if (!liste.length) { box.innerHTML = ''; return; }
        const total = liste.reduce((sum, r) => sum + r.montant, 0);
        const today = new Date();
        const isCurrent = today.getFullYear() === y && today.getMonth() === m;
        box.innerHTML = `
            <div class="budget-section-header">
                <span class="budget-section-title">À venir ce mois · ${this.formatCurrency(total)}</span>
                <button class="budget-section-link" onclick="app.openBudgetAnalyseModal('rec')">Gérer ›</button>
            </div>
            <div class="av-list">${liste.map(r => {
                const enRetard = isCurrent && (r.jour || 1) < today.getDate();
                return `<div class="av-row">
                    <div class="av-ico">${this._esc(r.emoji || '🔄')}</div>
                    <div class="av-info"><div class="av-nom">${this._esc(r.nom)}</div>
                        <div class="av-date${enRetard ? ' late' : ''}">${enRetard ? 'prévu le ' + (r.jour || 1) + ' · pas encore vu' : 'le ' + (r.jour || 1)}</div></div>
                    <div class="av-montant">−${this.formatCurrency(r.montant)}</div>
                    <button class="av-btn" onclick="app.marquerRecurrencePayee('${this._esc(String(r.id))}')" title="Ajouter cette dépense">✓ Payé</button>
                </div>`;
            }).join('')}</div>`;
    },

    marquerRecurrencePayee(id) {
        const r = (this.data.recurrences || []).find(x => String(x.id) === String(id));
        if (!r) return;
        const d = this._budgetMonthDate();
        const y = d.getFullYear(), m = d.getMonth();
        const dernierJour = new Date(y, m + 1, 0).getDate();
        const jour = Math.min(r.jour || 1, dernierJour);
        const cats = Object.keys(this.data.budgets || {});
        const catChoisie = r.categorie && cats.includes(r.categorie);
        let categorie = catChoisie ? r.categorie : this._guessCategory(r.nom || '', '');
        // Rien de reconnu (_guessCategory renvoie alors la 1re catégorie) : AUTRE plutôt qu'une catégorie au hasard
        if (!catChoisie && categorie === cats[0] && cats.includes('AUTRE')) categorie = 'AUTRE';
        const newId = crypto.randomUUID();
        this.data.depenses.push({
            id: newId,
            categorie,
            montant: r.montant,
            date: y + '-' + String(m + 1).padStart(2, '0') + '-' + String(jour).padStart(2, '0'),
            note: r.nom,
            recurrenceId: r.id,
            compteId: (r.compteId && (this.data.comptesPointage || []).some(c => String(c.id) === String(r.compteId)))
                ? r.compteId : this._getMostUsedCompteId()
        });
        this.save();
        this._rafraichirApresTransaction();
        if (catChoisie) {
            this.notify(`✅ ${r.nom} ajouté aux dépenses (${categorie})`, 'success');
        } else {
            // Pas de catégorie définie sur la récurrence : la faire valider tout de suite
            this.notify(`${r.nom} ajouté — vérifie la catégorie`, 'info');
            setTimeout(() => this.ouvrirEditDepense(newId), 250);
        }
    },


    /* ── Analyse (onglet Budget) : Comparer · Tendances · Revenus & cashflow · Explorer ── */
    openAnalyse() {
        document.getElementById('budget-dep-menu')?.classList.remove('open');
        this._blOuvrirModal('modal-analyse');
    },
    choisirAnalyse(outil) {
        this.closeBilanModal('modal-analyse');
        this._anRendre(outil);
        this._blOuvrirModal('modal-an-' + outil);
    },
    _anRendre(outil) {
        ({ comparer: () => this._renderComparer(), tendances: () => this._renderTendances(),
           cashflow: () => this._renderCashflow(), explorer: () => this._renderExplorer() })[outil]?.();
    },
    // Après une modification de dépense, les outils ouverts se mettent à jour
    _anRafraichir() {
        ['comparer', 'tendances', 'cashflow', 'explorer'].forEach(o => {
            if (document.getElementById('modal-an-' + o)?.classList.contains('open')) this._anRendre(o);
        });
    },

    _anDeps() {
        return (this.data.depenses || []).filter(d => d.date && !this._estCatEpargne(d.categorie));
    },
    _anParMois() {
        const m = {};
        this._anDeps().forEach(d => {
            const k = d.date.slice(0, 7);
            if (!m[k]) m[k] = {};
            m[k][d.categorie] = (m[k][d.categorie] || 0) + d.montant;
        });
        return m;
    },
    _anCurYm() { return this._jourLocal().slice(0, 7); },
    // Les n mois qui précèdent ym (le plus récent d'abord)
    _anMoisAvant(ym, n) {
        const [y, m] = ym.split('-').map(Number);
        return Array.from({ length: n }, (_, i) => this._jourLocal(new Date(y, m - 2 - i, 1)).slice(0, 7));
    },
    _anNomMois(ym, court) {
        const d = new Date(ym + '-01T12:00');
        return d.toLocaleDateString('fr-FR', court ? { month: 'short', year: 'numeric' } : { month: 'long', year: 'numeric' });
    },
    _anMaj(txt) { return txt.charAt(0).toUpperCase() + txt.slice(1); },
    _anSomme(o) { return Object.values(o || {}).reduce((s, v) => s + v, 0); },
    _anNorm(t) { return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); },
    _anLigneDep(d, avecCat) {
        const date = new Date(d.date + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
        return `<button type="button" class="an-dep" onclick="app.ouvrirEditTransaction('dep','${app._esc(String(d.id))}')" title="Modifier">
            <span class="an-dep-date">${date}</span><span class="an-dep-txt">${app._esc(d.note || 'Sans libellé')}${avecCat ? ` <span class="bl-tag">${app._esc(d.categorie)}</span>` : ''}</span><span class="an-dep-v">${this._eur2(d.montant)}</span></button>`;
    },

    /* ── 📊 Comparer ── */
    _renderComparer() {
        const body = document.getElementById('an-comparer-body');
        if (!body) return;
        const pm = this._anParMois();
        const cur = this._anCurYm();
        const dispo = [...new Set([...Object.keys(pm), cur])].sort();
        if (!this._anCmp) this._anCmp = { mois: Object.keys(pm).filter(k => k < cur).sort().pop() || cur, mode: 'moy', autre: '' };
        const st = this._anCmp;
        if (!dispo.includes(st.mois)) st.mois = cur;
        const eur = v => this._blEur(v);
        const actuel = pm[st.mois] || {};
        let ref = {}, refNom = '', refCourt = '', vide = '';
        if (st.mode === 'moy') {
            const mois = this._anMoisAvant(st.mois, 12).filter(k => pm[k]);
            mois.forEach(k => Object.entries(pm[k]).forEach(([c, v]) => { ref[c] = (ref[c] || 0) + v / mois.length; }));
            refNom = `ta moyenne (${mois.length} mois)`; refCourt = 'moy.';
            if (!mois.length) vide = 'Pas encore de mois avant celui-ci pour calculer une moyenne.';
        } else {
            const autres = dispo.filter(k => k !== st.mois);
            const r = st.mode === 'prec' ? this._anMoisAvant(st.mois, 1)[0] : (autres.includes(st.autre) ? st.autre : autres.filter(k => k < st.mois).pop() || autres[0]);
            if (st.mode === 'autre') st.autre = r;
            ref = pm[r] || {};
            refNom = this._anNomMois(r); refCourt = this._anNomMois(r, true).replace(/ \d{4}$/, '');
            if (!pm[r]) vide = `Aucune dépense en ${refNom}.`;
        }
        const cats = [...new Set([...Object.keys(actuel), ...Object.keys(ref)])]
            .map(c => ({ c, a: actuel[c] || 0, b: ref[c] || 0 }))
            .filter(x => Math.max(x.a, x.b) >= 0.5)
            .map(x => ({ ...x, d: x.a - x.b }))
            .sort((x, y) => Math.abs(y.d) - Math.abs(x.d));
        const ta = this._anSomme(actuel), tb = this._anSomme(ref), diff = ta - tb;
        const i = dispo.indexOf(st.mois);
        const nom = this._anNomMois(st.mois);
        document.getElementById('an-comparer-sub').textContent = this._anMaj(nom);
        const autresOpts = dispo.filter(k => k !== st.mois).reverse().map(k => `<option value="${k}" ${k === st.autre ? 'selected' : ''}>${this._anMaj(this._anNomMois(k))}</option>`).join('');
        const top = `<div class="po-top">
            <div class="an-nav"><button type="button" class="bl-btn" onclick="app._anCmpNav(-1)" ${i > 0 ? '' : 'disabled'} aria-label="Mois précédent">‹</button><b>${this._anMaj(nom)}</b><button type="button" class="bl-btn" onclick="app._anCmpNav(1)" ${i < dispo.length - 1 ? '' : 'disabled'} aria-label="Mois suivant">›</button></div>
            ${this._segHtml([['moy', 'Ma moyenne'], ['prec', 'Mois d\'avant'], ['autre', 'Autre mois']], st.mode, 'app._anCmpMode')}</div>
            ${st.mode === 'autre' ? `<label class="an-autre">Comparer à <select class="po-in" onchange="app._anCmp.autre=this.value;app._renderComparer()">${autresOpts}</select></label>` : ''}`;
        if (vide) { body.innerHTML = top + `<div class="bl-card"><div class="bl-sub">${vide}</div></div>`; return; }
        const baisses = cats.filter(x => x.d < -0.5).sort((x, y) => x.d - y.d).slice(0, 2);
        const hausses = cats.filter(x => x.d > 0.5).sort((x, y) => y.d - x.d).slice(0, 2);
        const liste = arr => arr.map(x => `${app._esc(x.c)} (${this._blSigne(x.d)})`).join(' et ');
        let phrase;
        if (Math.abs(diff) < Math.max(10, tb * 0.05)) phrase = 'quasiment comme ' + (st.mode === 'moy' ? 'd\'habitude' : 'en ' + refNom);
        else if (diff < 0) phrase = baisses.length ? 'surtout grâce à ' + liste(baisses) : '';
        else phrase = hausses.length ? 'surtout à cause de ' + liste(hausses) : '';
        const enCours = st.mois === cur;
        const jour = new Date().getDate(), nbJours = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();
        const hero = `<div class="bl-hero"><div class="bl-lbl">${this._anMaj(nom.split(' ')[0])} face à ${refNom}</div>
            <div class="bl-big">${this._blSigne(diff)}</div>
            <div class="bl-sub">${eur(ta)} dépensés pour ${eur(tb)}${st.mode === 'moy' ? ' en moyenne' : ''}${phrase ? ` · <b style="color:#fff">${phrase}</b>` : ''}</div>
            ${enCours ? `<div class="bl-sub" style="margin-top:.4rem">⏳ Mois en cours (jour ${jour} sur ${nbJours}) : la comparaison n'est pas encore complète.</div>` : ''}</div>`;
        const maxAbs = Math.max(1, ...cats.map(x => Math.abs(x.d)));
        const moisCourt = this._anNomMois(st.mois, true).replace(/ \d{4}$/, '');
        const rows = cats.map(x => {
            const w = Math.abs(x.d) / maxAbs * 50;
            const barre = x.d < 0 ? `right:50%;width:${w}%;background:linear-gradient(270deg,#00e676,#00a152)` : `left:50%;width:${w}%;background:linear-gradient(90deg,#ff8a80,#e53935)`;
            return `<div class="an-cmp"><b>${this._blCatLabel(x.c)}</b><div class="an-div"><i style="${barre}"></i></div><span class="an-n">${eur(x.a)}</span><span class="an-n">${eur(x.b)}</span>
                <span class="an-badge ${Math.abs(x.d) < 0.5 ? '' : x.d > 0 ? 'up' : 'down'}">${Math.abs(x.d) < 0.5 ? '=' : this._blSigne(x.d)}</span></div>`;
        }).join('');
        body.innerHTML = top + hero + `<div class="bl-card"><div class="an-cmp an-cmp-head"><span class="bl-lbl">Catégorie</span><span class="bl-lbl an-div-lbl">écart</span><span class="bl-lbl an-n">${moisCourt}</span><span class="bl-lbl an-n">${refCourt}</span><span class="bl-lbl an-n">écart</span></div>${rows || '<div class="bl-sub">Aucune dépense à comparer.</div>'}</div>`;
    },
    _anCmpNav(sens) {
        const pm = this._anParMois();
        const dispo = [...new Set([...Object.keys(pm), this._anCurYm()])].sort();
        const i = dispo.indexOf(this._anCmp.mois) + sens;
        if (i >= 0 && i < dispo.length) { this._anCmp.mois = dispo[i]; this._renderComparer(); }
    },
    _anCmpMode(m) { this._anCmp.mode = m; this._renderComparer(); },

    /* ── 📈 Tendances ── */
    _renderTendances() {
        const body = document.getElementById('an-tendances-body');
        if (!body) return;
        const pm = this._anParMois();
        const cur = this._anCurYm();
        const L3 = this._anMoisAvant(cur, 3);
        const P = this._anMoisAvant(L3[2], 9).filter(k => pm[k]);
        const sub = document.getElementById('an-tendances-sub');
        if (P.length < 3 || !L3.some(k => pm[k])) {
            if (sub) sub.textContent = '';
            body.innerHTML = `<div class="bl-hero"><div class="bl-lbl">Tendances</div><div class="bl-big bl-big-sm">Pas encore assez d'historique</div><div class="bl-sub">Il faut au moins 6 mois complets de dépenses : les 3 derniers sont comparés aux mois d'avant.</div></div>`;
            return;
        }
        const eur = v => this._blEur(v);
        const court = k => this._anNomMois(k, true).replace(/ \d{4}$/, '');
        if (sub) sub.textContent = `${this._anMaj(court(L3[2]))} → ${court(L3[0])} ${L3[0].slice(0, 4)} face aux ${P.length} mois d'avant`;
        const deps = this._anDeps();
        const douze = this._anMoisAvant(cur, 12).reverse();
        const cats = [...new Set([...L3, ...P].flatMap(k => Object.keys(pm[k] || {})))];
        const lignes = cats.map(c => {
            const a = L3.reduce((s, k) => s + (pm[k]?.[c] || 0), 0) / 3;
            const b = P.reduce((s, k) => s + (pm[k]?.[c] || 0), 0) / P.length;
            return { c, a, b, d: a - b };
        }).filter(x => Math.max(x.a, x.b) >= 5);
        lignes.forEach(x => {
            const seuil = Math.max(15, x.b * 0.2);
            x.sens = x.d >= seuil ? 'up' : x.d <= -seuil ? 'down' : 'flat';
            x.note = '';
            if (x.sens !== 'flat') {
                // Une seule grosse dépense explique-t-elle l'écart ?
                const periode = x.sens === 'up' ? L3 : P;
                const liste = deps.filter(d => d.categorie === x.c && periode.includes(d.date.slice(0, 7)));
                const total = liste.reduce((s, d) => s + d.montant, 0);
                const max = liste.reduce((m, d) => (!m || d.montant > m.montant ? d : m), null);
                if (max && max.montant >= 80 && max.montant >= total * 0.5) x.note = `surtout une grosse dépense : ${app._esc(max.note || 'sans libellé')} · ${eur(max.montant)} (${court(max.date.slice(0, 7))})`;
                // Même période l'an dernier (si l'historique le permet)
                if (x.sens === 'up' && !x.note) {
                    const anDernier = L3.map(k => `${+k.slice(0, 4) - 1}${k.slice(4)}`).filter(k => pm[k]);
                    if (anDernier.length >= 2) {
                        const v = anDernier.reduce((s, k) => s + (pm[k]?.[x.c] || 0), 0) / anDernier.length;
                        if (v >= x.b + x.d * 0.5) x.note = `même période l'an dernier : ${eur(v)}/mois, sans doute saisonnier`;
                    }
                }
            }
        });
        const spark = c => {
            const vals = douze.map(k => pm[k]?.[c] || 0);
            const max = Math.max(1, ...vals);
            return `<div class="an-spark">${vals.map((v, i) => `<i class="${i >= 9 ? 'r' : ''}" style="height:${Math.max(2, v / max * 100)}%" title="${court(douze[i])} : ${eur(v)}"></i>`).join('')}</div>`;
        };
        const row = x => `<div class="an-tr"><b>${this._blCatLabel(x.c)}</b><div>${spark(x.c)}${x.note ? `<div class="bl-sub an-tr-note">ⓘ ${x.note}</div>` : ''}</div>
            <span class="an-tr-v"><span class="an-badge ${x.sens}">${this._blSigne(x.d)}/mois</span><span class="bl-sub">${eur(x.a)} vs ${eur(x.b)}</span></span></div>`;
        const up = lignes.filter(x => x.sens === 'up').sort((p, q) => q.d - p.d);
        const down = lignes.filter(x => x.sens === 'down').sort((p, q) => p.d - q.d);
        const flat = lignes.filter(x => x.sens === 'flat').sort((p, q) => q.a - p.a);
        const ta = lignes.reduce((s, x) => s + x.a, 0), tb = lignes.reduce((s, x) => s + x.b, 0);
        const pct = tb > 0 ? (ta - tb) / tb * 100 : 0;
        const titre = !up.length && !down.length ? 'Tout est stable'
            : [up.length ? `${up.length} hausse${up.length > 1 ? 's' : ''}` : '', down.length ? `${down.length} baisse${down.length > 1 ? 's' : ''}` : ''].filter(Boolean).join(', ') + (flat.length ? ', le reste stable' : '');
        const bloc = (t, arr) => arr.length ? `<div class="bl-card"><h3>${t}</h3>${arr.map(row).join('')}</div>` : '';
        body.innerHTML = `<div class="bl-hero"><div class="bl-lbl">En résumé</div><div class="bl-big an-titre">${titre}</div>
            <div class="bl-sub">tes dépenses : ${eur(ta)}/mois ces 3 mois, contre ${eur(tb)} avant (${pct >= 0 ? '+' : '−'}${Math.abs(Math.round(pct))} %)</div></div>
            ${bloc('⬆ En hausse', up)}${bloc('⬇ En baisse', down)}${bloc('≈ Stable', flat)}
            <div class="bl-sub an-legende">Mini-graphiques : 12 derniers mois complets, les 3 plus récents en violet. Seuil : un écart d'au moins 15 € et 20 % compte comme une hausse ou une baisse.</div>`;
    },

    /* ── 💶 Revenus & cashflow ── */
    _renderCashflow() {
        const body = document.getElementById('an-cashflow-body');
        if (!body) return;
        if (!this._anCf) this._anCf = { n: 12 };
        const n = this._anCf.n;
        const cur = this._anCurYm();
        const premier = [...this._anDeps().map(d => d.date.slice(0, 7)), ...(this.data.revenus || []).map(r => r.mois).filter(Boolean)].sort()[0];
        const mois = [cur, ...this._anMoisAvant(cur, n - 1)].reverse().filter(k => !premier || k >= premier);
        const lignes = mois.map(k => {
            const [y, m] = k.split('-').map(Number);
            const r = this.getRevenusMois(y, m - 1);
            const dep = this.getDepEffectives(y, m - 1);
            return { k, rev: r.total, est: r.source !== 'reel', dep, cash: r.total - dep, enCours: k === cur };
        });
        const comp = lignes.filter(l => !l.enCours);
        const eur = v => this._blEur(v);
        const court = k => this._anNomMois(k, true).replace(/ \d{4}$/, '');
        const seg = this._segHtml([['12', '12 mois'], ['24', '24 mois']], String(n), 'app._anCfN');
        if (!comp.length) { body.innerHTML = `<div class="po-top"><span></span>${seg}</div><div class="bl-card"><div class="bl-sub">Pas encore de mois complet à afficher.</div></div>`; return; }
        const somme = f => comp.reduce((s, l) => s + f(l), 0);
        const avgCash = somme(l => l.cash) / comp.length, avgRev = somme(l => l.rev) / comp.length, avgDep = somme(l => l.dep) / comp.length;
        const taux = somme(l => l.rev) > 0 ? somme(l => l.cash) / somme(l => l.rev) * 100 : null;
        const positifs = comp.filter(l => l.cash >= 0).length;
        const best = comp.reduce((b, l) => (l.cash > b.cash ? l : b), comp[0]);
        const nbEst = comp.filter(l => l.est).length;
        const hero = `<div class="bl-hero"><div class="bl-lbl">Sur ${comp.length} mois complets</div><div class="bl-big">${this._blSigne(avgCash)} / mois</div>
            <div class="bl-sub">gardés en moyenne${taux != null ? ` · ${Math.round(taux)} % de tes revenus` : ''} · ${positifs} mois sur ${comp.length} positifs${positifs === comp.length ? ' ✓' : ''}</div>
            <div class="bl-row bl-tiles" style="margin-top:.9rem"><div class="bl-tile"><div class="bl-lbl">Revenus moyens</div><b>${eur(avgRev)}</b></div><div class="bl-tile"><div class="bl-lbl">Dépenses moyennes</div><b>${eur(avgDep)}</b></div><div class="bl-tile"><div class="bl-lbl">Meilleur mois</div><b>${court(best.k)} · ${this._blSigne(best.cash)}</b></div></div></div>`;
        const maxPos = Math.max(1, ...lignes.map(l => l.cash));
        const maxNeg = Math.max(0, ...lignes.map(l => -l.cash));
        const hautPct = maxNeg > 0 ? maxPos / (maxPos + maxNeg) * 100 : 100;
        const H = 150;
        const barres = lignes.map(l => {
            const t = l.rev > 0 ? l.cash / l.rev : 0;
            const cls = (l.cash < 0 ? 'neg' : t < 0.1 ? 'lo' : 'pos') + (l.enCours ? ' part' : '');
            const label = l === best || l.enCours ? `<em>${this._blSigne(l.cash)}</em>` : '';
            const hPos = l.cash > 0 ? l.cash / maxPos * hautPct : 0;
            const hNeg = l.cash < 0 ? -l.cash / maxNeg * (100 - hautPct) : 0;
            return `<div class="an-cf-col" title="${this._anMaj(this._anNomMois(l.k))} : ${this._blSigne(l.cash)} (revenus ${eur(l.rev)}${l.est ? ' estimés' : ''} − dépenses ${eur(l.dep)})">
                <i class="${cls}" style="bottom:${l.cash >= 0 ? 100 - hautPct : 100 - hautPct - hNeg}%;height:${Math.max(l.cash ? 1.5 : 0, l.cash >= 0 ? hPos : hNeg)}%"></i>
                ${label ? `<span class="an-cf-lbl" style="bottom:calc(${l.cash >= 0 ? 100 - hautPct + hPos : 100 - hautPct - hNeg}% ${l.cash >= 0 ? '+ 3px' : '- 14px'})">${label}</span>` : ''}
                <span class="an-cf-m">${court(l.k).charAt(0).toUpperCase()}</span></div>`;
        }).join('');
        const ligneMoy = avgCash > 0 ? `<div class="an-cf-moy" style="bottom:calc(18px + ${(100 - hautPct + avgCash / maxPos * hautPct) / 100 * H}px)"></div>` : '';
        const ligneZero = maxNeg > 0 ? `<div class="an-cf-zero" style="bottom:calc(18px + ${(100 - hautPct) / 100 * H}px)"></div>` : '';
        const legende = ['En orange : moins de 10 % des revenus gardés', maxNeg > 0 ? 'en rouge : dépenses > revenus' : '', lignes.some(l => l.enCours) ? `${this._anNomMois(cur).split(' ')[0]} (clair) est en cours` : '', nbEst ? 'revenus estimés avec ton salaire quand rien n\'est saisi' : ''].filter(Boolean).join(' · ');
        const table = [...lignes].reverse().map(l => `<tr onclick="app._anCmp={mois:'${l.k}',mode:'moy',autre:''};app.closeBilanModal('modal-an-cashflow');app.choisirAnalyse('comparer')" title="Comparer ce mois à ta moyenne">
            <td>${this._anMaj(this._anNomMois(l.k, true))}${l.enCours ? ' <span class="bl-sub">(en cours)</span>' : ''}</td><td>${eur(l.rev)}${l.est ? ' <span class="bl-tag">est.</span>' : ''}</td><td>${eur(l.dep)}</td>
            <td class="${l.cash >= 0 ? 'bl-pos' : 'bl-neg'}">${this._blSigne(l.cash)}</td><td>${l.rev > 0 ? Math.round(l.cash / l.rev * 100) + ' %' : '—'}</td></tr>`).join('');
        body.innerHTML = `<div class="po-top"><span></span>${seg}</div>${hero}
            <div class="bl-card"><div class="bl-card-head"><h3>Gardé chaque mois</h3><span class="bl-sub">- - moyenne</span></div>
            <div class="an-cf">${barres}${ligneZero}${ligneMoy}</div><div class="bl-sub" style="margin-top:.5rem">${legende}.</div></div>
            <div class="bl-card"><details class="bl-details" style="margin:0"><summary>Voir le tableau mois par mois ›</summary>
            <table class="bl-table an-cf-table"><thead><tr><th>Mois</th><th>Revenus</th><th>Dépenses</th><th>Gardé</th><th>Taux</th></tr></thead><tbody>${table}</tbody></table>
            <div class="bl-sub" style="margin-top:.4rem">Clique un mois pour le comparer à ta moyenne.</div></details></div>`;
    },
    _anCfN(n) { this._anCf.n = +n; this._renderCashflow(); },

    /* ── 🔎 Explorer mes dépenses ── */
    _anExpPeriode() {
        const st = this._anExp;
        const auj = this._jourLocal();
        const cur = this._anCurYm();
        const fin = ym => { const [y, m] = ym.split('-').map(Number); return this._jourLocal(new Date(y, m, 0)); };
        if (st.per.startsWith('m:')) { const k = st.per.slice(2); return { du: k + '-01', au: fin(k), nbMois: 1, label: this._anNomMois(k) }; }
        switch (st.per) {
            case 'mois': return { du: cur + '-01', au: auj, nbMois: null, label: 'ce mois-ci' };
            case 'prec': { const k = this._anMoisAvant(cur, 1)[0]; return { du: k + '-01', au: fin(k), nbMois: 1, label: this._anNomMois(k) }; }
            case '3m': { const l = this._anMoisAvant(cur, 3); return { du: l[2] + '-01', au: fin(l[0]), nbMois: 3, label: '3 derniers mois complets' }; }
            case 'annee': return { du: auj.slice(0, 4) + '-01-01', au: auj, nbMois: null, label: 'depuis janvier' };
            case 'dates': return { du: st.du || cur + '-01', au: st.au || auj, nbMois: null, label: 'période choisie' };
            default: { const l = this._anMoisAvant(cur, 12); return { du: l[11] + '-01', au: fin(l[0]), nbMois: 12, label: '12 derniers mois complets' }; }
        }
    },
    _renderExplorer() {
        const body = document.getElementById('an-explorer-body');
        if (!body) return;
        if (!this._anExp) this._anExp = { per: '12m', du: '', au: '', q: '', cat: null };
        const st = this._anExp;
        const p = this._anExpPeriode();
        document.getElementById('an-explorer-sub').textContent = this._anMaj(p.label);
        if (st.cat) { this._renderExplorerCat(body, p); return; }
        const chips = [['mois', 'Ce mois'], ['prec', 'Mois dernier'], ['3m', '3 mois'], ['12m', '12 mois'], ['annee', 'Cette année'], ['dates', 'Dates…']];
        if (st.per.startsWith('m:')) chips.unshift([st.per, this._anMaj(this._anNomMois(st.per.slice(2), true))]);
        body.innerHTML = `<div class="po-chips an-chips">${chips.map(([v, l]) => `<button type="button" class="po-chip${st.per === v ? ' on' : ''}" onclick="app._anExpPer('${v}')">${l}</button>`).join('')}</div>
            ${st.per === 'dates' ? `<div class="po-row2"><label>Du<input type="date" class="po-in" value="${p.du}" onchange="app._anExp.du=this.value;app._renderExplorer()"></label><label>Au<input type="date" class="po-in" value="${p.au}" onchange="app._anExp.au=this.value;app._renderExplorer()"></label></div>` : ''}
            <label class="an-search"><span>🔍</span><input type="search" class="po-in" placeholder="Rechercher un libellé ou une catégorie" value="${app._esc(st.q)}" oninput="app._anExp.q=this.value;app._anExpResultats()"></label>
            <div id="an-exp-res"></div>`;
        this._anExpResultats();
    },
    _anExpPer(v) { Object.assign(this._anExp, { per: v, cat: null }); this._renderExplorer(); },
    _anExpResultats() {
        const out = document.getElementById('an-exp-res');
        if (!out) return;
        const st = this._anExp;
        const p = this._anExpPeriode();
        const eur = v => this._blEur(v);
        let deps = this._anDeps().filter(d => d.date >= p.du && d.date <= p.au);
        const q = this._anNorm(st.q.trim());
        if (q) deps = deps.filter(d => this._anNorm(d.note).includes(q) || this._anNorm(d.categorie).includes(q));
        const total = deps.reduce((s, d) => s + d.montant, 0);
        const jours = Math.max(1, Math.round((new Date(p.au) - new Date(p.du)) / 86400000) + 1);
        const moyen = p.nbMois ? [`Par mois`, eur(total / p.nbMois)] : [`Par jour`, this._eur2(total / jours)];
        const stats = `<div class="an-stats"><div><span class="bl-lbl">Total</span><b>${eur(total)}</b></div><div><span class="bl-lbl">${moyen[0]}</span><b>${moyen[1]}</b></div><div><span class="bl-lbl">Dépenses</span><b>${deps.length}</b></div></div>`;
        if (!deps.length) { out.innerHTML = stats + `<div class="bl-card"><div class="bl-sub">${q ? 'Aucune dépense ne correspond à ta recherche sur cette période.' : 'Aucune dépense sur cette période.'}</div></div>`; return; }
        if (q) {
            const liste = [...deps].sort((a, b) => b.date.localeCompare(a.date));
            out.innerHTML = stats + `<div class="bl-card"><h3>${liste.length} dépense${liste.length > 1 ? 's' : ''} trouvée${liste.length > 1 ? 's' : ''}</h3>${liste.slice(0, 200).map(d => this._anLigneDep(d, true)).join('')}</div>`;
            return;
        }
        const parCat = {};
        deps.forEach(d => { if (!parCat[d.categorie]) parCat[d.categorie] = { t: 0, n: 0 }; parCat[d.categorie].t += d.montant; parCat[d.categorie].n++; });
        const cats = Object.entries(parCat).sort((a, b) => b[1].t - a[1].t);
        const max = cats[0][1].t || 1;
        out.innerHTML = stats + `<div class="bl-card an-cats">${cats.map(([c, v]) => `<button type="button" class="an-cat" onclick="app._anExp.cat=${app._jsCat(c)};app._renderExplorer()">
            <span class="an-cat-e">${this._getCatEmoji(c)}</span><span class="an-cat-n"><b>${app._esc(c.replace(/^\p{Emoji}\s*/u, '') || c)}</b><span class="bl-bar"><i style="width:${v.t / max * 100}%"></i></span></span>
            <span class="an-cat-v">${eur(v.t)}<span class="bl-sub">${Math.round(v.t / total * 100)} % · ${v.n}</span></span><span class="an-cat-go">›</span></button>`).join('')}</div>
            <div class="bl-sub an-legende">Clique une catégorie pour voir son évolution sur 12 mois et ses dépenses.</div>`;
    },
    _renderExplorerCat(body, p) {
        const st = this._anExp;
        const cat = st.cat;
        const eur = v => this._blEur(v);
        const pm = this._anParMois();
        const cur = this._anCurYm();
        const douze = this._anMoisAvant(cur, 12).reverse();
        const avecDonnees = douze.filter(k => pm[k]);
        const vals = douze.map(k => pm[k]?.[cat] || 0);
        const moy = avecDonnees.length ? avecDonnees.reduce((s, k) => s + (pm[k]?.[cat] || 0), 0) / avecDonnees.length : 0;
        const budget = this.data.budgets?.[cat] || 0;
        const depasse = budget > 0 ? avecDonnees.filter(k => (pm[k]?.[cat] || 0) > budget).length : 0;
        const max = Math.max(1, budget, ...vals);
        const court = k => this._anNomMois(k, true).replace(/ \d{4}$/, '');
        const barres = douze.map((k, i) => `<div class="an-mt-col" title="${this._anMaj(this._anNomMois(k))} : ${eur(vals[i])}"><i class="${budget > 0 && vals[i] > budget ? 'over' : ''}" style="height:${vals[i] / max * 100}%"></i><span>${court(k).charAt(0).toUpperCase()}</span></div>`).join('');
        const deps = this._anDeps().filter(d => d.categorie === cat && d.date >= p.du && d.date <= p.au).sort((a, b) => b.date.localeCompare(a.date));
        const total = deps.reduce((s, d) => s + d.montant, 0);
        body.innerHTML = `<button type="button" class="bl-link an-back" onclick="app._anExp.cat=null;app._renderExplorer()">‹ Toutes les catégories</button>
            <div class="bl-hero"><div class="bl-lbl">${this._getCatEmoji(cat)} ${app._esc(cat)} · moyenne ${avecDonnees.length} mois</div><div class="bl-big bl-big-sm">${eur(moy)} / mois</div>
            <div class="bl-sub">${budget > 0 ? `ton budget : ${eur(budget)} · dépassé ${depasse} mois sur ${avecDonnees.length}` : 'pas de budget défini pour cette catégorie'}</div></div>
            <div class="bl-card"><h3>Mois par mois</h3><div class="an-mt">${barres}${budget > 0 ? `<div class="an-mt-budget" style="bottom:${16 + budget / max * 120}px"><b>${eur(budget)}</b></div>` : ''}</div></div>
            <div class="bl-card"><div class="bl-card-head"><h3>Dépenses · ${p.label}</h3><span class="bl-sub">${eur(total)}</span></div>
            ${deps.length ? deps.slice(0, 200).map(d => this._anLigneDep(d, false)).join('') : '<div class="bl-sub">Aucune dépense dans cette catégorie sur la période.</div>'}</div>`;
    },
};

document.addEventListener('DOMContentLoaded', () => {
    app.init().then(() => {
        try {
            const last = localStorage.getItem('lastTab');
            if (last && last !== 'dashboard') app.switchTab(last);
        } catch(e) {}
    });

    // Retour du réseau → renvoyer les modifications restées en local
    window.addEventListener('online', () => {
        try { app._dernierRafraichi = 0; app._rafraichirDepuisCloud(); } catch(e) {}
    });

    // Alerte si hors ligne avec modifications non syncées, OU si le dernier sync a échoué
    window.addEventListener('beforeunload', (e) => {
        const hasUnsyncedChanges = app._lastChange && !app._lastSyncOk;
        if (hasUnsyncedChanges) {
            e.preventDefault();
            const msg = navigator.onLine
                ? 'La synchronisation a échoué — vos modifications ne sont pas enregistrées sur le cloud.'
                : 'Vous êtes hors ligne — vos modifications ne sont pas encore enregistrées sur le cloud.';
            e.returnValue = msg;
            return msg;
        }
    });
});
