import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import ExcelJS from 'exceljs';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { DonneesService, DonneesImport } from '../../core/donnees.service';
import { Analyse, Classeur, analyser, lireClasseur } from '../../core/import-excel';
import { arrondir, norm } from '../../core/outils';

const MOIS_COURTS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

@Component({
  selector: 'app-import-excel',
  imports: [FormsModule, RouterLink, CurrencyPipe, ButtonModule, InputTextModule, SelectModule],
  templateUrl: './import.html',
  styleUrl: './import.scss',
})
export class ImportExcel {
  d = inject(DonneesService);
  private wb: ExcelJS.Workbook | null = null;

  fichier = signal('');
  feuilles = signal<string[]>([]);
  feuille = '';
  annee = 2020;
  analyse = signal<Analyse | null>(null);

  // --- import du fichier complet
  classeur = signal<Classeur | null>(null);
  ajustement = 0;
  soldeBanque = 0;
  dateBanque = '';
  toutEnCours = signal(false);
  toutMessage = signal('');
  tick = signal(0); // force le recalcul quand on modifie les champs ci-dessus

  controle = computed(() => {
    const c = this.classeur();
    this.tick();
    if (!c) return null;
    const somme = (l: { montant: number }[]) => arrondir(l.reduce((s, x) => s + x.montant, 0));
    const cotisations = somme(c.cotisations);
    const dons = somme(c.dons);
    const frais = somme(c.frais);
    const depenses = somme(c.depenses);
    const solde = arrondir(cotisations + dons - frais - depenses + (Number(this.ajustement) || 0));
    return { cotisations, dons, frais, depenses, solde, ecart: arrondir((Number(this.soldeBanque) || 0) - solde) };
  });

  don = 0;
  soldeAnnonce: number | null = null;
  fraisMontant = 0;
  fraisNb = 0;
  fraisDebut = 1;
  remplacer = false;
  majStatut = false;

  enCours = signal(false);
  message = signal('');
  erreur = signal('');

  nbActifs = computed(() => this.analyse()?.lignes.filter((l) => l.statut === 'Actif').length ?? 0);
  nbNouveaux = computed(() => this.analyse()?.lignes.filter((l) => this.estNouveau(l)).length ?? 0);
  nbCotisations = computed(() => this.analyse()?.lignes.reduce((s, l) => s + Object.keys(l.paiements).length, 0) ?? 0);
  totalCotisations = computed(() =>
    arrondir(this.analyse()?.lignes.reduce((s, l) => s + Object.values(l.paiements).reduce((x, y) => x + y, 0), 0) ?? 0),
  );

  verif = computed(() => {
    const a = this.analyse();
    if (!a) return [];
    return [1, 2, 3, 4]
      .map((q) => {
        const info = a.trimestres[q] ?? {};
        let payeurs = 0;
        let calc = 0;
        for (const l of a.lignes) {
          let paye = false;
          for (const [m, v] of Object.entries(l.paiements)) {
            if (Math.ceil(Number(m) / 3) === q) { calc += v; paye = true; }
          }
          if (paye) payeurs++;
        }
        return {
          q,
          inscrits: info.inscrits,
          payeurs,
          montantFichier: info.montant,
          montantCalcule: arrondir(calc),
          ecart: info.montant === undefined ? 0 : arrondir(calc - info.montant),
          depenses: info.depenses ?? 0,
          libelle: info.libelle ?? '',
        };
      })
      .filter((t) => t.payeurs > 0 || t.montantFichier !== undefined || t.inscrits !== undefined);
  });

  resultat(): number {
    const a = this.analyse();
    if (!a) return 0;
    const dep = Object.values(a.trimestres).reduce((x, t) => x + (t.depenses ?? 0), 0);
    return arrondir(this.totalCotisations() + (Number(this.don) || 0) - this.fraisTotal() - dep);
  }

  ecartSolde(): number {
    return this.soldeAnnonce ? arrondir(this.resultat() - Number(this.soldeAnnonce)) : 0;
  }

  private fraisTotal(): number {
    return arrondir((Number(this.fraisMontant) || 0) * (Number(this.fraisNb) || 0));
  }

  dejaImportee(): boolean {
    return this.d.anneeDejaImportee(Number(this.annee));
  }

  estNouveau(l: { prenom: string; ville: string; tel4: string }): boolean {
    return !this.d.trouverMembre(l.prenom, l.ville, l.tel4);
  }

  resumePaiements(l: { paiements: Record<number, number>; nc: boolean }): string {
    const e = Object.entries(l.paiements);
    if (!e.length) return l.nc ? 'NC' : '—';
    return e.map(([m, v]) => `${MOIS_COURTS[Number(m) - 1]} ${v} €`).join(' · ');
  }

  async choisirFichier(ev: Event) {
    const f = (ev.target as HTMLInputElement).files?.[0];
    if (!f) return;
    this.erreur.set('');
    this.message.set('');
    try {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load((await f.arrayBuffer()) as any);
      this.wb = wb;
      this.fichier.set(f.name);
      this.toutMessage.set('');
      const c = lireClasseur(wb);
      this.classeur.set(c.annees.length ? c : null);
      this.ajustement = c.ajustement;
      this.soldeBanque = c.soldeBanque ?? 0;
      this.dateBanque = c.dateBanque;
      this.tick.update((n) => n + 1);
      const noms = wb.worksheets.map((w) => w.name);
      this.feuilles.set(noms);
      this.choisirFeuille(noms[0]);
    } catch (e: any) {
      this.erreur.set('Fichier illisible : ' + (e?.message ?? e));
    }
  }

  async importerTout() {
    const c = this.classeur();
    if (!c) return;
    const ctl = this.controle()!;
    if (ctl.ecart !== 0 && !confirm(`Le solde calculé (${ctl.solde} €) diffère du compte LCL de ${ctl.ecart} €. Importer quand même ?`)) return;
    if (!confirm('Remplacer cotisations, dons, frais, dépenses, bilans et projets par le contenu du fichier ? (les membres ne sont jamais supprimés)')) return;
    this.erreur.set('');
    this.toutMessage.set('');
    this.toutEnCours.set(true);
    try {
      const r = await this.d.importerClasseur({
        ...c,
        ajustement: Number(this.ajustement) || 0,
        soldeBanque: Number(this.soldeBanque) || 0,
        dateBanque: this.dateBanque,
      });
      this.toutMessage.set(
        `Import terminé : ${r.membres} membres (${r.nouveaux} nouveaux), ${r.cotisations} cotisations, ${c.depenses.length} dépenses, ${c.projets.length} projets.`,
      );
    } catch (e: any) {
      this.erreur.set("L'import a échoué : " + (e?.message ?? e));
    } finally {
      this.toutEnCours.set(false);
    }
  }

  choisirFeuille(nom: string) {
    this.feuille = nom;
    this.message.set('');
    const m = /(?:19|20)\d{2}/.exec(nom) ?? /(?:19|20)\d{2}/.exec(this.fichier());
    if (m) this.annee = Number(m[0]);
    const ws = this.wb?.getWorksheet(nom);
    if (!ws) return;
    const a = analyser(ws);
    this.analyse.set(a);
    this.don = a.don ?? 0;
    this.soldeAnnonce = a.solde ?? null;
    this.fraisMontant = a.fraisMontant ?? 0;
    this.fraisNb = a.fraisNb ?? 0;
    this.fraisDebut = Math.max(1, 13 - (a.fraisNb ?? 0));
  }

  async importer() {
    const a = this.analyse();
    if (!a) return;
    const annee = Number(this.annee);
    if (!annee) return this.erreur.set("Indiquez l'année.");
    if (this.dejaImportee() && !this.remplacer) {
      return this.erreur.set(`Des données existent déjà pour ${annee} : cochez « Remplacer ».`);
    }
    if (this.remplacer && this.dejaImportee() && !confirm(`Remplacer toutes les données de ${annee} ?`)) return;

    const cleDe = (l: { prenom: string; ville: string; tel4: string }) => `${norm(l.prenom)}|${norm(l.ville)}|${l.tel4}`;
    const data: DonneesImport = {
      annee,
      membres: a.lignes.map((l) => ({ prenom: l.prenom, ville: l.ville, tel4: l.tel4, statut: l.statut })),
      cotisations: a.lignes.flatMap((l) =>
        Object.entries(l.paiements).map(([m, v]) => ({ cle: cleDe(l), prenom: l.prenom, mois: Number(m), montant: v })),
      ),
      dons: Number(this.don) > 0 ? [{ annee, date: `${annee}-12-31`, montant: Number(this.don), note: 'Don (bilan annuel)' }] : [],
      frais: [],
      depenses: [],
      bilans: [],
      remplacer: this.remplacer,
      majStatut: this.majStatut,
    };
    const montantFrais = Number(this.fraisMontant) || 0;
    const nb = Number(this.fraisNb) || 0;
    const debut = Math.min(12, Math.max(1, Number(this.fraisDebut) || 1));
    for (let i = 0; i < nb && debut + i <= 12; i++) {
      if (montantFrais > 0) data.frais.push({ annee, mois: debut + i, montant: montantFrais });
    }
    for (const q of [1, 2, 3, 4]) {
      const t = a.trimestres[q];
      if (!t) continue;
      if (t.depenses && t.depenses > 0) {
        data.depenses.push({ annee, trimestre: q, libelle: t.libelle || `Dépenses T${q}`, montant: t.depenses });
      }
      if (t.inscrits !== undefined) {
        data.bilans.push({ annee, trimestre: q, inscrits: t.inscrits, montantFichier: t.montant });
      }
    }

    this.erreur.set('');
    this.message.set('');
    this.enCours.set(true);
    try {
      const r = await this.d.importerAnnee(data);
      this.message.set(
        `Import ${annee} terminé : ${r.nouveaux} nouveaux membres, ${r.cotisations} cotisations, ${r.dons} don(s), ` +
          `${r.frais} mois de frais, ${r.depenses} dépense(s).`,
      );
      this.remplacer = false;
    } catch (e: any) {
      this.erreur.set("L'import a échoué : " + (e?.message ?? e));
    } finally {
      this.enCours.set(false);
    }
  }
}
