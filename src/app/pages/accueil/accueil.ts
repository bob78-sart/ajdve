import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ChartModule } from 'primeng/chart';
import { SelectModule } from 'primeng/select';
import { Compteur } from '../../shared/compteur';
import { DonneesService } from '../../core/donnees.service';
import { arrondir } from '../../core/outils';

const MOIS = ['Janv.', 'Févr.', 'Mars', 'Avr.', 'Mai', 'Juin', 'Juil.', 'Août', 'Sept.', 'Oct.', 'Nov.', 'Déc.'];

@Component({
  selector: 'app-accueil',
  imports: [CurrencyPipe, DatePipe, FormsModule, RouterLink, ChartModule, SelectModule, Compteur],
  templateUrl: './accueil.html',
  styleUrl: './accueil.scss',
})
export class Accueil {
  d = inject(DonneesService);
  aujourdhui = new Date();
  annee = signal(new Date().getFullYear());

  actifs = computed(() => this.d.membres().filter((m) => m.statut === 'Actif').length);
  inactifs = computed(() => this.d.membres().filter((m) => m.statut === 'Inactif').length);

  annees = computed(() => {
    const s = new Set<number>();
    for (const x of [...this.d.cotisations(), ...this.d.dons(), ...this.d.frais(), ...this.d.depenses()]) s.add(x.annee);
    if (!s.size) s.add(new Date().getFullYear());
    return [...s].sort((a, b) => b - a);
  });
  anneeChoisie = computed(() => (this.annees().includes(this.annee()) ? this.annee() : this.annees()[0]));

  donneesMois = computed(() => {
    const a = this.anneeChoisie();
    const v = Array(12).fill(0);
    for (const c of this.d.cotisations()) if (c.annee === a) v[c.mois - 1] += c.montant;
    return {
      labels: MOIS,
      datasets: [{ label: 'Cotisations (€)', data: v.map(arrondir), backgroundColor: '#14b8a6', hoverBackgroundColor: '#0f766e', borderRadius: 8 }],
    };
  });

  donneesMembres = computed(() => ({
    labels: ['Actifs', 'Inactifs'],
    datasets: [{ data: [this.actifs(), this.inactifs()], backgroundColor: ['#14b8a6', '#cbd5e1'], hoverBackgroundColor: ['#0f766e', '#94a3b8'] }],
  }));

  optionsBarres = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { display: false } },
    scales: { y: { beginAtZero: true, grid: { color: '#eef2f2' } }, x: { grid: { display: false } } },
  };
  optionsRond = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: '62%',
    plugins: { legend: { position: 'bottom' as const } },
  };

  trimestres = computed(() => {
    const a = this.anneeChoisie();
    return [1, 2, 3, 4].map((q) => {
      const cot = this.d.cotisations().filter((c) => c.annee === a && Math.ceil(c.mois / 3) === q);
      const dep = this.d.depenses().filter((x) => x.annee === a && x.trimestre === q);
      return {
        q,
        inscrits: this.d.bilans().find((b) => b.annee === a && b.trimestre === q)?.inscrits ?? new Set(cot.map((c) => c.membreId)).size,
        montant: arrondir(cot.reduce((s, c) => s + c.montant, 0)),
        depenses: arrondir(dep.reduce((s, x) => s + x.montant, 0)),
        libelles: dep.map((x) => x.libelle).join(', '),
      };
    });
  });

  resultatAnnee = computed(() => {
    const a = this.anneeChoisie();
    const somme = (l: { annee: number; montant: number }[]) => l.filter((x) => x.annee === a).reduce((s, x) => s + x.montant, 0);
    return arrondir(somme(this.d.cotisations()) + somme(this.d.dons()) - somme(this.d.frais()) - somme(this.d.depenses()));
  });
}
