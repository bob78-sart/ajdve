import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { AuthService } from '../../core/auth.service';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { DonneesService } from '../../core/donnees.service';
import { arrondir, norm } from '../../core/outils';
import { Cotisation, Membre } from '../../models/models';
import { engagementDe, engagementPour, moisImpayes, situation } from '../../core/regles';

const MOIS_LONGS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
const MOIS_COURTS = ['Janv', 'Févr', 'Mars', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sept', 'Oct', 'Nov', 'Déc'];

interface Case { mois: number; montant: number | null; du: boolean; }
interface Ligne { m: Membre; cases: Case[]; total: number; arrieres: number; }

@Component({
  selector: 'app-cotisations',
  imports: [FormsModule, CurrencyPipe, ButtonModule, DialogModule, InputTextModule, SelectModule],
  templateUrl: './cotisations.html',
  styleUrl: './cotisations.scss',
})
export class Cotisations {
  d = inject(DonneesService);
  auth = inject(AuthService);
  numeros = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  optionsMois = MOIS_LONGS.map((label, i) => ({ label, value: i + 1 }));

  vue = signal<'grille' | 'mois'>('grille');
  annee = signal(new Date().getFullYear());
  moisSel = signal(new Date().getMonth() + 1);
  recherche = signal('');
  voirInactifs = signal(false);
  reactiver = true; // un membre inactif qui règle redevient actif
  remettreInactif = false; // à la suppression : repasser le membre en inactif

  // formulaire
  dialogOuvert = false;
  membre: Membre | null = null;
  moisForm = 1;
  montantForm: number | null = 5;
  existant: Cotisation | undefined;
  // règlement sur une période (date de début / date de fin)
  debut = 0; // aaaamm
  fin = 0;
  engagement = 5;
  enCours = signal(false);
  erreur = signal('');

  // les années vont de 2020 à l'année prochaine ; une année plus lointaine apparaît toute seule dès qu'on y saisit une cotisation
  anneeMax = signal(new Date().getFullYear() + 1);
  annees = computed(() => {
    const max = Math.max(this.anneeMax(), ...this.d.cotisations().map((c) => c.annee));
    const l: number[] = [];
    for (let a = max; a >= 2020; a--) l.push(a);
    return l;
  });

  anneeChoisie = computed(() => (this.annees().includes(this.annee()) ? this.annee() : this.annees()[0]));

  /** cotisations de l'année choisie, indexées par membre et par mois */
  index = computed(() => {
    const a = this.anneeChoisie();
    const map = new Map<string, Cotisation>();
    for (const c of this.d.cotisations()) if (c.annee === a) map.set(`${c.membreId}|${c.mois}`, c);
    return map;
  });

  /** mois "ouverts" : il y a eu des paiements, ou le mois est passé dans l'année en cours */
  moisOuverts = computed(() => {
    const a = this.anneeChoisie();
    const s = new Set<number>();
    for (const c of this.d.cotisations()) if (c.annee === a) s.add(c.mois);
    const now = new Date();
    if (a === now.getFullYear()) for (let m = 1; m <= now.getMonth() + 1; m++) s.add(m);
    return s;
  });

  lignes = computed<Ligne[]>(() => {
    const q = norm(this.recherche());
    const idx = this.index();
    const ouverts = this.moisOuverts();
    const ontPaye = new Set(this.d.cotisations().filter((c) => c.annee === this.anneeChoisie()).map((c) => c.membreId));
    return this.d
      .membres()
      .filter((m) => (this.voirInactifs() || m.statut === 'Actif' || ontPaye.has(m.id!)) && (!q || norm(`${m.prenom} ${m.ville} ${m.tel4}`).includes(q)))
      .sort((a, b) => a.prenom.localeCompare(b.prenom, 'fr'))
      .map((m) => {
        let total = 0;
        let arrieres = 0;
        const cases = this.numeros.map((n) => {
          const c = idx.get(`${m.id}|${n}`);
          const du = ouverts.has(n);
          if (c) total += c.montant;
          else if (du && m.statut === 'Actif') arrieres++;
          return { mois: n, montant: c ? c.montant : null, du } as Case;
        });
        return { m, cases, total: arrondir(total), arrieres };
      });
  });

  totauxMois = computed(() => {
    const t = Array(12).fill(0);
    for (const c of this.d.cotisations()) if (c.annee === this.anneeChoisie()) t[c.mois - 1] += c.montant;
    return t.map(arrondir);
  });
  /** Totaux des seules lignes affichées (utile quand on filtre sur une personne) */
  totauxAffiches = computed(() => {
    const t = Array(12).fill(0);
    for (const l of this.lignes()) l.cases.forEach((c, i) => { if (c.montant !== null) t[i] += c.montant; });
    return t.map(arrondir);
  });
  totalAffiche = computed(() => arrondir(this.totauxAffiches().reduce((s, x) => s + x, 0)));
  filtreActif = computed(() => this.recherche().trim() !== '');

  totalAnnee = computed(() => arrondir(this.totauxMois().reduce((s, x) => s + x, 0)));

  payeursMois = computed(() => {
    const idx = this.index();
    const mois = this.moisSel();
    return this.d
      .membres()
      .map((m) => ({ m, c: idx.get(`${m.id}|${mois}`) }))
      .filter((x): x is { m: Membre; c: Cotisation } => !!x.c)
      .sort((a, b) => a.m.prenom.localeCompare(b.m.prenom, 'fr'));
  });
  totalMois = computed(() => arrondir(this.payeursMois().reduce((s, x) => s + x.c.montant, 0)));

  retardMois = computed(() => {
    if (!this.moisOuverts().has(this.moisSel())) return [];
    const idx = this.index();
    const mois = this.moisSel();
    return this.d
      .membres()
      .filter((m) => m.statut === 'Actif' && !idx.has(`${m.id}|${mois}`))
      .sort((a, b) => a.prenom.localeCompare(b.prenom, 'fr'));
  });

  /** tous les mois possibles, d'octobre 2020 à décembre de la dernière année affichée */
  periodes = computed(() => {
    const l: { label: string; value: number }[] = [];
    for (let a = 2020; a <= Math.max(this.annees()[0], new Date().getFullYear() + 3); a++)
      for (let m = a === 2020 ? 10 : 1; m <= 12; m++) l.push({ label: `${MOIS_LONGS[m - 1]} ${a}`, value: a * 100 + m });
    return l;
  });

  /** « Au mois » : seulement les mois à partir de « Du mois » (liste mise en cache pour rester stable) */
  private cacheFin: { debut: number; liste: { label: string; value: number }[] } = { debut: -1, liste: [] };
  periodesFin(): { label: string; value: number }[] {
    if (this.cacheFin.debut !== this.debut) this.cacheFin = { debut: this.debut, liste: this.periodes().filter((p) => p.value >= this.debut) };
    return this.cacheFin.liste;
  }

  /** si « Du mois » dépasse « Au mois », la fin suit le début */
  debutChange() {
    if (this.fin < this.debut) this.fin = this.debut;
    if (!this.existant) this.montantForm = this.tarif(Math.floor(this.debut / 100));
  }

  /** cotisation mensuelle du membre en cours de saisie pour une année donnée */
  tarif(annee: number): number {
    if (!this.membre) return 5;
    return engagementPour(this.membre, this.d.cotisations().filter((c) => c.membreId === this.membre!.id), annee);
  }

  /** montant total des mois impayés, chaque mois au tarif de son année */
  montantImpayes(): number {
    return this.impayes().reduce((s, x) => s + this.tarif(x.annee), 0);
  }

  libellePeriode(v: number): string {
    return v ? `${MOIS_LONGS[(v % 100) - 1].toLowerCase()} ${Math.floor(v / 100)}` : '';
  }

  /** situation du membre en cours de saisie : mois dus, plus ancien impayé */
  impayes = computed(() => {
    this.tick();
    const m = this.membre;
    if (!m?.id) return [];
    const p = this.d.cotisations().filter((c) => c.membreId === m.id);
    return moisImpayes(m, p, new Date());
  });
  tick = signal(0);

  /** dernier mois payé (aaaamm, 0 si aucun) et statut du membre en cours de saisie */
  resume = computed(() => {
    this.tick();
    const m = this.membre;
    if (!m?.id) return { dernier: 0, statut: '' };
    const p = this.d.cotisations().filter((c) => c.membreId === m.id);
    const dernier = p.reduce((x, c) => Math.max(x, c.annee * 100 + c.mois), 0);
    return { dernier, statut: situation(m, p, new Date()).statut };
  });

  /** mois proposé par défaut : celui qui suit le dernier mois payé (sinon le plus ancien impayé, sinon ce mois-ci) */
  debutParDefaut(): number {
    const d = this.resume().dernier;
    if (d) {
      let a = Math.floor(d / 100);
      let m = (d % 100) + 1;
      if (m > 12) { m = 1; a++; }
      return a * 100 + m;
    }
    const p = this.impayes()[0];
    if (p) return p.annee * 100 + p.mois;
    const n = new Date();
    return n.getFullYear() * 100 + n.getMonth() + 1;
  }

  /** paiements existants du membre dans la période choisie */
  paiementsPlage(): Cotisation[] {
    if (!this.membre?.id) return [];
    const [d, f] = [this.debut, this.fin];
    return this.d.cotisations().filter((c) => c.membreId === this.membre!.id && c.annee * 100 + c.mois >= d && c.annee * 100 + c.mois <= f);
  }

  nbMoisPeriode(): number {
    if (!this.debut || !this.fin || this.fin < this.debut) return 0;
    return (Math.floor(this.fin / 100) - Math.floor(this.debut / 100)) * 12 + (this.fin % 100) - (this.debut % 100) + 1;
  }
  totalPeriode(): number {
    return arrondir(this.nbMoisPeriode() * (Number(this.montantForm) || 0));
  }

  depuisLePlusAncien() {
    const p = this.impayes()[0];
    if (!p) return;
    this.debut = p.annee * 100 + p.mois;
    if (this.fin < this.debut) this.fin = this.debut;
  }
  jusquaCeMois() {
    const n = new Date();
    this.fin = n.getFullYear() * 100 + n.getMonth() + 1;
    if (this.fin < this.debut) this.debut = this.fin;
  }
  solderArrieres() {
    const l = this.impayes();
    if (!l.length) return;
    this.debut = l[0].annee * 100 + l[0].mois;
    this.fin = l[l.length - 1].annee * 100 + l[l.length - 1].mois;
  }

  /** tous les actifs sans paiement ce mois-là : on peut saisir même en avance (ex. janvier 2027) */
  aSaisir = computed(() => {
    const idx = this.index();
    const mois = this.moisSel();
    return this.d
      .membres()
      .filter((m) => m.statut === 'Actif' && !idx.has(`${m.id}|${mois}`))
      .sort((a, b) => a.prenom.localeCompare(b.prenom, 'fr'));
  });

  // saisie libre : on choisit le membre dans la fenêtre
  choixMembre = false;
  membreId: string | null = null;
  optionsMembres = computed(() =>
    this.d
      .membres()
      .slice()
      .sort((a, b) => (a.statut === b.statut ? 0 : a.statut === 'Actif' ? -1 : 1) || a.prenom.localeCompare(b.prenom, 'fr'))
      .map((m) => ({ label: `${m.prenom} (${m.ville})` + (m.statut === 'Inactif' ? ' — inactif' : ''), value: m.id! })),
  );

  nouvelleSaisie() {
    if (!this.auth.isAdmin()) return;
    this.modeSuppression = false;
    this.choixMembre = true;
    this.reactiver = true;
    this.remettreInactif = false;
    this.membreId = null;
    this.membre = null;
    this.existant = undefined;
    this.moisForm = this.moisSel();
    this.montantForm = 5;
    this.debut = this.anneeChoisie() * 100 + this.moisSel();
    this.fin = this.debut;
    this.erreur.set('');
    this.tick.update((n) => n + 1);
    this.dialogOuvert = true;
  }

  choisirMembre(id: string) {
    this.membre = this.d.membres().find((m) => m.id === id) ?? null;
    this.rechargerForm();
    this.tick.update((n) => n + 1);
    this.debut = this.debutParDefaut();
    this.fin = this.debut;
    this.montantForm = this.tarif(Math.floor(this.debut / 100));
  }

  court(n: number): string { return MOIS_COURTS[n - 1]; }
  moisLong(n: number): string { return MOIS_LONGS[n - 1].toLowerCase(); }

  ouvrir(m: Membre, mois: number) {
    if (!this.auth.isAdmin()) return;
    this.modeSuppression = false;
    this.remettreInactif = false;
    this.reactiver = true;
    this.choixMembre = false;
    this.membre = m;
    this.moisForm = mois;
    this.erreur.set('');
    this.rechargerForm();
    this.debut = this.anneeChoisie() * 100 + mois;
    this.fin = this.debut;
    this.tick.update((n) => n + 1);
    this.dialogOuvert = true;
  }

  /** remplit le formulaire selon le mois choisi : paiement existant, ou montant habituel du membre */
  rechargerForm() {
    if (!this.membre) return;
    this.existant = this.index().get(`${this.membre.id}|${this.moisForm}`);
    if (this.existant) {
      this.montantForm = this.existant.montant;
    } else {
      const mesPaiements = this.d.cotisations().filter((c) => c.membreId === this.membre!.id);
      this.montantForm = engagementDe(this.membre, mesPaiements);
    }
    this.engagement = engagementPour(this.membre, this.d.cotisations().filter((c) => c.membreId === this.membre!.id), new Date().getFullYear());
  }

  async enregistrer() {
    if (!this.membre?.id) return this.erreur.set('Choisissez un membre.');
    const montant = arrondir(Number(this.montantForm));
    if (!(montant > 0)) return this.erreur.set('Saisissez un montant supérieur à 0.');
    this.enCours.set(true);
    try {
      if (this.existant?.id) {
        const ids = this.paiementsPlage().map((c) => c.id!);
        if (!ids.length) { this.erreur.set('Aucun paiement enregistré sur cette période.'); return; }
        await this.d.modifierCotisations(ids, montant);
      } else {
        const n = this.nbMoisPeriode();
        if (!n) { this.erreur.set('La date de fin doit être après la date de début.'); return; }
        const deja = new Set(this.d.cotisations().filter((c) => c.membreId === this.membre!.id).map((c) => c.annee * 100 + c.mois));
        const aCreer: Cotisation[] = [];
        let a = Math.floor(this.debut / 100);
        let m = this.debut % 100;
        for (let i = 0; i < n; i++) {
          if (!deja.has(a * 100 + m)) aCreer.push({ membreId: this.membre.id, membreNom: this.membre.prenom, annee: a, mois: m, montant });
          m++;
          if (m > 12) { m = 1; a++; }
        }
        if (!aCreer.length) { this.erreur.set('Tous les mois de cette période sont déjà payés.'); return; }
        await this.d.ajouterCotisations(aCreer);
        if (this.membre.statut === 'Inactif' && this.reactiver) await this.d.modifierMembre({ ...this.membre, statut: 'Actif' });
      }
      this.dialogOuvert = false;
    } catch (e: any) {
      this.erreur.set('Enregistrement impossible : ' + (e?.message ?? e));
    } finally {
      this.enCours.set(false);
    }
  }

  async supprimerPlage() {
    const ids = this.paiementsPlage().map((c) => c.id!);
    if (!ids.length) return this.erreur.set('Aucun paiement enregistré sur cette période.');
    const de = this.libellePeriode(this.debut);
    const a = this.libellePeriode(this.fin);
    if (!confirm(`Supprimer ${ids.length} paiement(s) de ${this.membre?.prenom}, de ${de} à ${a} ?`)) return;
    this.enCours.set(true);
    try {
      await this.d.supprimerCotisations(ids);
      if (this.membre && this.membre.statut === 'Actif' && this.remettreInactif) await this.d.modifierMembre({ ...this.membre, statut: 'Inactif' });
      this.dialogOuvert = false;
    } catch (e: any) {
      this.erreur.set('Suppression impossible : ' + (e?.message ?? e));
    } finally {
      this.enCours.set(false);
    }
  }

  // --- Actions de la grille : une ligne = un membre ---
  modeSuppression = false;

  /** « Saisir » : ajoute des mois, à partir du mois qui suit le dernier payé */
  saisirPour(m: Membre) {
    if (!this.auth.isAdmin()) return;
    this.modeSuppression = false;
    this.remettreInactif = false;
    this.reactiver = true;
    this.choixMembre = false;
    this.membre = m;
    this.erreur.set('');
    this.tick.update((n) => n + 1);
    this.debut = this.debutParDefaut();
    this.fin = this.debut;
    this.moisForm = this.debut % 100;
    this.rechargerForm();
    this.existant = undefined; // on ajoute : le mois proposé n'est pas encore payé
    this.montantForm = this.tarif(Math.floor(this.debut / 100));
    this.dialogOuvert = true;
  }

  /** « Modifier » / « Supprimer » : part du dernier mois payé ; on ajuste ensuite la période (Du mois / Au mois) */
  gererPour(m: Membre, suppression: boolean) {
    if (!this.auth.isAdmin()) return;
    const mes = this.d.cotisations().filter((c) => c.membreId === m.id);
    if (!mes.length) { this.erreur.set(`${m.prenom} n'a aucun paiement enregistré.`); alert(`${m.prenom} n'a aucun paiement enregistré.`); return; }
    const dernier = mes.reduce((x, c) => (c.annee * 100 + c.mois > x.annee * 100 + x.mois ? c : x));
    this.modeSuppression = suppression;
    this.remettreInactif = false;
    this.reactiver = true;
    this.choixMembre = false;
    this.membre = m;
    this.erreur.set('');
    this.existant = dernier;
    this.montantForm = dernier.montant;
    this.engagement = engagementDe(m, mes);
    this.debut = dernier.annee * 100 + dernier.mois;
    this.fin = this.debut;
    this.moisForm = dernier.mois;
    this.tick.update((n) => n + 1);
    this.dialogOuvert = true;
  }

  async supprimerPaiement(c: Cotisation) {
    if (!this.auth.isAdmin()) return;
    if (!confirm(`Supprimer le paiement de ${c.membreNom} : ${this.moisLong(c.mois)} ${c.annee}, ${c.montant} € ?`)) return;
    try {
      await this.d.supprimerCotisation(c.id!);
    } catch (e: any) {
      this.erreur.set('Suppression impossible : ' + (e?.message ?? e));
    }
  }
}
