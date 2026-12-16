import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { AuthService } from '../../core/auth.service';
import { DonneesService } from '../../core/donnees.service';
import { exporterClasseur } from '../../core/export-excel';
import { APP_URL, RapportDonnees, avecPied, messageCotisations, messagePoint, messageProjetsPrevus, messageTableau } from '../../core/message';
import { arrondir } from '../../core/outils';
import { Rendu, pdfDepuisImage, rendreCotisations, rendrePoint, rendreProjetsPrevus } from '../../core/rapport';
import { anciennete, calculerSuivi } from '../../core/suivi';
import { Compteur } from '../../shared/compteur';

/** Tableau de bord : même contenu que l'onglet DASHBOARD du fichier Excel */
@Component({
  selector: 'app-tableau',
  imports: [CurrencyPipe, DatePipe, FormsModule, RouterLink, ButtonModule, DialogModule, InputTextModule, Compteur],
  templateUrl: './tableau.html',
  styleUrl: './tableau.scss',
})
export class Tableau {
  d = inject(DonneesService);
  auth = inject(AuthService);
  aujourdhui = new Date();
  enExport = signal(false);
  erreur = signal('');
  lienConsultation = APP_URL + '/consultation';
  lienCopie = signal(false);

  async copierLien() {
    try {
      await navigator.clipboard.writeText(this.lienConsultation);
      this.lienCopie.set(true);
      setTimeout(() => this.lienCopie.set(false), 2500);
    } catch {
      this.erreur.set('Copie impossible : sélectionnez le lien et copiez-le à la main.');
    }
  }

  suivi = computed(() => calculerSuivi(this.d.membres(), this.d.cotisations(), this.aujourdhui));
  private _init = effect(() => { this.d.frais(); untracked(() => this.construireFrais()); });
  tri = (a: { membre: { prenom: string } }, b: { membre: { prenom: string } }) =>
    a.membre.prenom.localeCompare(b.membre.prenom, 'fr');

  aJour = computed(() => this.suivi().filter((x) => x.s.statut === 'A jour').sort(this.tri));
  enRetard = computed(() => this.suivi().filter((x) => x.s.statut === 'En retard').sort(this.tri));
  jamais = computed(() => this.suivi().filter((x) => x.s.statut === 'Jamais cotisé').sort(this.tri));
  nc = computed(() => this.suivi().filter((x) => x.s.statut === 'NC').length);
  totalDu = computed(() => arrondir(this.enRetard().reduce((s, x) => s + x.s.montantDu, 0)));

  // --- recherche par prénom / ville / 4 chiffres, et sections repliables (sur téléphone : seule « En retard » est ouverte) ---
  recherche = signal('');
  cherche = computed(() => this.recherche().trim().length > 0);
  private telephone = typeof window !== 'undefined' && window.innerWidth <= 700;
  ouvertA = signal(!this.telephone);
  ouvertR = signal(true);
  ouvertJ = signal(!this.telephone);
  private norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  private filtrer<T extends { membre: { prenom: string; ville: string; tel4?: string } }>(l: T[]): T[] {
    const q = this.norm(this.recherche().trim());
    if (!q) return l;
    return l.filter((x) => this.norm(`${x.membre.prenom} ${x.membre.ville} ${x.membre.tel4 ?? ''}`).includes(q));
  }
  aJourF = computed(() => this.filtrer(this.aJour()));
  enRetardF = computed(() => this.filtrer(this.enRetard()));
  jamaisF = computed(() => this.filtrer(this.jamais()));

  /** Date et solde affichés = ceux de la dernière « saisie du solde du compte » (pas les cotisations) */
  dateAffichee = computed(() => {
    const t = this.d.parametres().dateBanque;
    return t ? new Date(t + 'T12:00:00') : this.aujourdhui;
  });
  soldeCompte = computed(() => (this.d.parametres().dateBanque ? this.d.parametres().soldeBanque : this.d.solde()));

  anciennete = anciennete(this.aujourdhui);

  actifs = computed(() => this.d.membres().filter((m) => m.statut === 'Actif').length);
  inactifs = computed(() => this.d.membres().filter((m) => m.statut === 'Inactif').length);
  /** Bilan de l'année en cours */
  bilanAnnee = computed(() => {
    const a = this.aujourdhui.getFullYear();
    const somme = (l: { annee: number; montant: number }[]) => arrondir(l.filter((x) => x.annee === a).reduce((s, x) => s + x.montant, 0));
    const cotisations = somme(this.d.cotisations());
    const dons = somme(this.d.dons());
    const frais = somme(this.d.frais());
    const depenses = somme(this.d.depenses());
    return { annee: a, cotisations, dons, frais, depenses, resultat: arrondir(cotisations + dons - frais - depenses) };
  });

  // --- Frais bancaires : par année = frais mensuels × nombre de mois (comme le fichier Excel) ---
  fraisLignes = signal<{ annee: number; mensuel: number; nb: number; enCours: boolean }[]>([]);
  fraisEnCours = signal(false);
  nbDoublons = computed(() => {
    const vus = new Set<string>();
    let n = 0;
    for (const f of this.d.frais()) {
      const k = `${f.annee}-${f.mois}-${f.montant}`;
      if (vus.has(k)) n++; else vus.add(k);
    }
    return n;
  });

  private construireFrais() {
    const fin = this.aujourdhui.getFullYear() + 1; // l'année suivante est saisissable dès maintenant (ex. 2027)
    const l: { annee: number; mensuel: number; nb: number; enCours: boolean }[] = [];
    for (let a = fin; a >= 2020; a--) {
      const du = this.d.frais().filter((f) => f.annee === a);
      const mensuel = du.length ? Math.max(...du.map((f) => f.montant)) : 0;
      l.push({ annee: a, mensuel, nb: du.length, enCours: false });
    }
    this.fraisLignes.set(l);
  }

  totalLigne(l: { mensuel: number; nb: number }): number {
    return arrondir((Number(l.mensuel) || 0) * (Number(l.nb) || 0));
  }

  async enregistrerFrais(l: { annee: number; mensuel: number; nb: number }) {
    this.erreur.set('');
    this.fraisEnCours.set(true);
    try {
      await this.d.definirFraisAnnee(l.annee, arrondir(Number(l.mensuel) || 0), Math.min(12, Math.max(0, Math.round(Number(l.nb) || 0))));
      this.construireFrais();
    } catch (e: any) {
      this.erreur.set('Enregistrement des frais impossible : ' + (e?.message ?? e));
    } finally {
      this.fraisEnCours.set(false);
    }
  }

  async retirerDoublons() {
    this.erreur.set('');
    try {
      await this.d.supprimerDoublonsFrais();
      this.construireFrais();
    } catch (e: any) {
      this.erreur.set('Suppression des doublons impossible : ' + (e?.message ?? e));
    }
  }

  // --- mise à jour du solde bancaire (comme les cellules B20 / C20 du fichier Excel)
  reglagesOuverts = signal(false);
  banque = 0;
  dateBanque = '';
  ajustement = 0;
  fraisMensuel = 0;
  fraisNb = 0;
  fraisAnnee = this.aujourdhui.getFullYear();
  anneesFrais = computed(() => this.fraisLignes().map((l) => l.annee).filter((a) => a <= this.aujourdhui.getFullYear()));
  enEnregistrement = signal(false);

  ouvrirReglages() {
    const p = this.d.parametres();
    this.banque = p.soldeBanque;
    this.dateBanque = p.dateBanque || new Date().toISOString().slice(0, 10);
    this.ajustement = p.ajustement;
    this.fraisAnnee = this.aujourdhui.getFullYear();
    this.changerAnneeFrais(this.fraisAnnee);
    this.reglagesOuverts.set(!this.reglagesOuverts());
  }

  changerAnneeFrais(a: number | string) {
    this.fraisAnnee = Number(a);
    const f = this.fraisLignes().find((x) => x.annee === this.fraisAnnee);
    this.fraisMensuel = f?.mensuel ?? 0;
    this.fraisNb = f?.nb ?? 0;
  }

  async enregistrerReglages() {
    this.erreur.set('');
    this.enEnregistrement.set(true);
    try {
      await this.d.sauverParametres({
        soldeBanque: arrondir(Number(this.banque) || 0),
        dateBanque: this.dateBanque,
        ajustement: arrondir(Number(this.ajustement) || 0),
      });
      await this.d.definirFraisAnnee(
        this.fraisAnnee,
        arrondir(Number(this.fraisMensuel) || 0),
        Math.min(12, Math.max(0, Math.round(Number(this.fraisNb) || 0))),
      );
      this.reglagesOuverts.set(false);
    } catch (e: any) {
      this.erreur.set('Enregistrement impossible : ' + (e?.message ?? e));
    } finally {
      this.enEnregistrement.set(false);
    }
  }

  // --- Envoyer au groupe (adapté de BAMBIKO) ---
  visiblePartage = signal(false);
  preparation = signal(false);
  pret = signal(false);
  partagePossible = signal(false);
  infoPartage = signal('');
  apercu = signal('');
  typeDocument = signal<'cotisations' | 'point' | 'tableau' | 'prevus'>('tableau');
  format = signal<'pdf' | 'image'>('pdf');
  montants = true;
  message = '';
  lienGroupe = '';
  copieImagePossible = typeof ClipboardItem !== 'undefined' && !!(navigator.clipboard && navigator.clipboard.write);
  private fichiers: { pdf: File; image: File } | null = null;
  private derniereDemande = 0;

  moisCourant = new Date().getFullYear() + '-' + String(new Date().getMonth() + 1).padStart(2, '0');
  dernierEnvoi = signal(this.lireStockage('ajdve_dernier_envoi'));
  envoiFait = computed(() => this.dernierEnvoi() === this.moisCourant);

  private lireStockage(cle: string): string {
    try { return localStorage.getItem(cle) ?? ''; } catch { return ''; }
  }
  private ecrireStockage(cle: string, valeur: string) {
    try { localStorage.setItem(cle, valeur); } catch { /* ignoré */ }
  }

  /** « Prénom|Ville · …1234 » : le rendu met le prénom en gras et le reste en petit (distingue les homonymes) */
  private etiquette(m: { prenom: string; ville: string; tel4: string }): string {
    const detail = [m.ville, m.tel4 ? '…' + m.tel4 : ''].filter(Boolean).join(' · ');
    return detail ? `${m.prenom}|${detail}` : m.prenom;
  }

  private donneesRapport(): RapportDonnees {
    const type = this.typeDocument();
    const annee = this.aujourdhui.getFullYear();
    const somme = (l: { montant: number }[]) => arrondir(l.reduce((s, x) => s + x.montant, 0));
    const cotisations = somme(this.d.cotisations().filter((c) => c.annee === annee));
    const dons = somme(this.d.dons().filter((x) => x.annee === annee));
    const frais = somme(this.d.frais().filter((x) => x.annee === annee));
    const depenses = this.d.depenses().filter((x) => x.annee === annee);
    // Date du document : jour de la saisie du solde (tableau / point) ou jour même (cotisations)
    const date = type === 'cotisations' || type === 'prevus' ? new Date() : this.dateAffichee();
    const a = date.getFullYear();
    const m = date.getMonth() + 1;
    const recuMois = arrondir(
      this.d.cotisations().filter((c) => c.annee === a && c.mois === m).reduce((s, x) => s + x.montant, 0) +
        this.d.dons().filter((x) => x.date.startsWith(a + '-' + String(m).padStart(2, '0'))).reduce((s, x) => s + x.montant, 0),
    );
    return {
      date,
      solde: this.soldeCompte(),
      recuMois,
      prevus: this.d.projetsPrevus().map((p) => ({ ordre: p.ordre, nom: p.nom, type: p.type, objectif: p.objectif, details: p.details, categorie: p.categorie })),
      aJour: this.aJour().map((x) => this.etiquette(x.membre)),
      retard: this.enRetard().map((x) => ({ nom: this.etiquette(x.membre), mois: x.s.moisDus, montant: x.s.montantDu })),
      jamais: this.jamais().map((x) => this.etiquette(x.membre)),
      projets: this.d.projets().map((p) => ({ nom: p.nom, total: p.total, enCours: p.statut === 'En cours' })),
      bilan: { annee, cotisations, dons, frais, depenses: somme(depenses), resultat: arrondir(cotisations + dons - frais - somme(depenses)) },
      depensesAnnee: depenses.map((x) => ({ libelle: x.libelle, montant: x.montant })),
      montants: this.montants,
    };
  }

  // Le fichier est préparé à l'ouverture : le partage doit se faire dans un clic « frais »
  ouvrirPartage() {
    this.lienGroupe = this.lireStockage('ajdve_lien_whatsapp');
    this.visiblePartage.set(true);
    this.preparer();
  }

  choisirDocument(t: 'cotisations' | 'point' | 'tableau' | 'prevus') {
    this.typeDocument.set(t);
    this.preparer();
  }

  choisirFormat(f: 'pdf' | 'image') {
    this.format.set(f);
    this.preparer();
  }

  async preparer() {
    const demande = ++this.derniereDemande;
    this.infoPartage.set('');
    this.pret.set(false);
    this.fichiers = null;
    if (this.apercu()) URL.revokeObjectURL(this.apercu());
    this.apercu.set('');
    this.preparation.set(true);
    try {
      const r = this.donneesRapport();
      const type = this.typeDocument();
      const rendu: Rendu = type === 'cotisations' ? await rendreCotisations(r) : type === 'prevus' ? await rendreProjetsPrevus(r) : await rendrePoint(r);
      if (demande !== this.derniereDemande) return;
      const jour = r.date.toISOString().slice(0, 10);
      const base = type === 'cotisations' ? 'AJDVE_cotisations_' : type === 'tableau' ? 'AJDVE_tableau_de_bord_' : type === 'prevus' ? 'AJDVE_projets_a_realiser_' : 'AJDVE_point_financier_';
      const pdf = pdfDepuisImage(rendu.jpeg, rendu.largeur, rendu.hauteur);
      this.fichiers = {
        pdf: new File([pdf], base + jour + '.pdf', { type: 'application/pdf' }),
        image: new File([rendu.png], base + jour + '.png', { type: 'image/png' }),
      };
      this.apercu.set(URL.createObjectURL(rendu.png));
      this.message = avecPied(type === 'cotisations' ? messageCotisations(r) : type === 'tableau' ? messageTableau(r) : type === 'prevus' ? messageProjetsPrevus(r) : messagePoint(r));
      this.majPartage();
      this.pret.set(true);
    } catch (e: any) {
      if (demande === this.derniereDemande) this.infoPartage.set('Erreur pendant la création du document : ' + (e?.message ?? e));
    }
    if (demande === this.derniereDemande) this.preparation.set(false);
  }

  private fichier(): File | null {
    return this.fichiers ? (this.format() === 'pdf' ? this.fichiers.pdf : this.fichiers.image) : null;
  }

  private majPartage() {
    const f = this.fichier();
    const nav: any = navigator;
    this.partagePossible.set(!!f && !!nav.canShare && nav.canShare({ files: [f] }));
  }

  private async copierTexte(texte: string): Promise<boolean> {
    try { await navigator.clipboard.writeText(texte); return true; } catch { return false; }
  }

  private marquerEnvoye() {
    this.ecrireStockage('ajdve_dernier_envoi', this.moisCourant);
    this.dernierEnvoi.set(this.moisCourant);
  }

  telechargerSeul() {
    const f = this.fichier();
    if (!f) return;
    const url = URL.createObjectURL(f);
    const a = document.createElement('a');
    a.href = url;
    a.download = f.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  // Téléphone : menu de partage avec le fichier et le message
  async partager() {
    const f = this.fichier();
    if (!f) return;
    this.ecrireStockage('ajdve_lien_whatsapp', this.lienGroupe.trim());
    const copie = this.copierTexte(this.message);
    try {
      await (navigator as any).share({ files: [f], text: this.message, title: 'AJDVE' });
      this.marquerEnvoye();
      this.infoPartage.set("Partage lancé. Le message est aussi copié : collez-le dans WhatsApp s'il n'apparaît pas.");
    } catch (e: any) {
      if (e?.name !== 'AbortError') this.infoPartage.set('Le partage a échoué (' + (e?.message ?? e) + "). Utilisez « Télécharger et ouvrir WhatsApp ».");
    }
    await copie;
  }

  // Ordinateur : télécharge le fichier, copie le message, ouvre le groupe (ou WhatsApp avec le message)
  async telechargerEtOuvrir() {
    if (!this.fichier()) return;
    const lien = this.lienGroupe.trim();
    this.ecrireStockage('ajdve_lien_whatsapp', lien);
    const copie = this.copierTexte(this.message);
    this.telechargerSeul();
    const url = lien.startsWith('https://chat.whatsapp.com/') ? lien : 'https://wa.me/?text=' + encodeURIComponent(this.message);
    window.open(url, '_blank');
    this.marquerEnvoye();
    const ok = await copie;
    this.infoPartage.set(
      'Le fichier est téléchargé' + (ok ? ' et le message copié' : '') + '. Dans WhatsApp, ' +
        (lien ? 'collez le message, puis' : 'choisissez le groupe, puis') + ' joignez le fichier avec le trombone.',
    );
  }

  async copierImage() {
    if (!this.fichiers) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': this.fichiers.image })]);
      this.infoPartage.set('Image copiée : dans WhatsApp, collez-la (Ctrl+V) dans la conversation du groupe.');
    } catch (e: any) {
      this.infoPartage.set("Impossible de copier l'image : " + (e?.message ?? e));
    }
  }

  async exporter() {
    this.erreur.set('');
    this.enExport.set(true);
    try {
      await exporterClasseur(this.d, this.aujourdhui);
    } catch (e: any) {
      this.erreur.set("Export impossible : " + (e?.message ?? e));
    } finally {
      this.enExport.set(false);
    }
  }
}
