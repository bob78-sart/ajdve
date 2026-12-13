import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { AuthService } from '../../core/auth.service';
import { DonneesService } from '../../core/donnees.service';
import { arrondir } from '../../core/outils';

/** Bilan annuel : par trimestre, inscrits, montant des cotisations, dépenses ; puis frais bancaires et solde */
@Component({
  selector: 'app-bilans',
  imports: [CurrencyPipe, FormsModule, ButtonModule, InputTextModule],
  templateUrl: './bilans.html',
  styleUrl: './bilans.scss',
})
export class Bilans {
  d = inject(DonneesService);
  auth = inject(AuthService);
  annee = signal(new Date().getFullYear());
  erreur = signal('');

  annees = computed(() => {
    const l: number[] = [];
    for (let a = new Date().getFullYear() + 1; a >= 2020; a--) l.push(a);
    return l;
  });

  trimestres = computed(() => {
    const a = this.annee();
    return [1, 2, 3, 4].map((q) => {
      const mois = [q * 3 - 2, q * 3 - 1, q * 3];
      const cot = this.d.cotisations().filter((c) => c.annee === a && mois.includes(c.mois));
      const montant = arrondir(cot.reduce((s, c) => s + c.montant, 0));
      const stocke = this.d.bilans().find((b) => b.annee === a && b.trimestre === q);
      const inscrits = stocke ? stocke.inscrits : new Set(cot.map((c) => c.membreId)).size;
      const depenses = this.d.depenses().filter((x) => x.annee === a && x.trimestre === q);
      const totalDep = arrondir(depenses.reduce((s, x) => s + x.montant, 0));
      return { q, inscrits, montant, depenses, totalDep };
    });
  });

  frais = computed(() => {
    const du = this.d.frais().filter((f) => f.annee === this.annee());
    const mensuel = du.length ? Math.max(...du.map((f) => f.montant)) : 0;
    return { mensuel, nb: du.length, total: arrondir(du.reduce((s, f) => s + f.montant, 0)) };
  });

  /** historique des frais bancaires, une ligne par année depuis 2020 (lecture seule) */
  historiqueFrais = computed(() => {
    const l: { annee: number; mensuel: number; nb: number; total: number }[] = [];
    for (let a = new Date().getFullYear(); a >= 2020; a--) {
      const du = this.d.frais().filter((f) => f.annee === a);
      l.push({ annee: a, mensuel: du.length ? Math.max(...du.map((f) => f.montant)) : 0, nb: du.length, total: arrondir(du.reduce((s, f) => s + f.montant, 0)) });
    }
    return l;
  });
  totalFraisHisto = computed(() => arrondir(this.d.frais().reduce((s, f) => s + f.montant, 0)));
  nbDoublons = computed(() => {
    const vus = new Set<string>();
    let n = 0;
    for (const f of this.d.frais()) {
      const k = `${f.annee}-${f.mois}-${f.montant}`;
      if (vus.has(k)) n++; else vus.add(k);
    }
    return n;
  });

  async retirerDoublons() {
    try { await this.d.supprimerDoublonsFrais(); } catch (e: any) { this.erreur.set('Suppression impossible : ' + (e?.message ?? e)); }
  }

  totaux = computed(() => {
    const t = this.trimestres();
    const cotisations = arrondir(t.reduce((s, x) => s + x.montant, 0));
    const depenses = arrondir(t.reduce((s, x) => s + x.totalDep, 0));
    return { cotisations, depenses, solde: arrondir(cotisations - depenses), apresFrais: arrondir(cotisations - depenses - this.frais().total) };
  });

  // ajout d'une dépense
  trimestre = Math.floor(new Date().getMonth() / 3) + 1;
  libelle = '';
  montant: number | null = null;
  enCours = signal(false);

  async ajouter() {
    const m = arrondir(Number(this.montant) || 0);
    if (!this.libelle.trim() || m <= 0) { this.erreur.set('Saisissez un libellé et un montant supérieur à 0.'); return; }
    this.erreur.set('');
    this.enCours.set(true);
    try {
      await this.d.ajouterDepense({ annee: this.annee(), trimestre: Number(this.trimestre), libelle: this.libelle.trim(), montant: m });
      this.libelle = '';
      this.montant = null;
    } catch (e: any) {
      this.erreur.set('Enregistrement impossible : ' + (e?.message ?? e));
    } finally {
      this.enCours.set(false);
    }
  }

  async supprimer(id: string | undefined) {
    if (!id || !confirm('Supprimer cette dépense ?')) return;
    try { await this.d.supprimerDepense(id); } catch (e: any) { this.erreur.set('Suppression impossible : ' + (e?.message ?? e)); }
  }
}
