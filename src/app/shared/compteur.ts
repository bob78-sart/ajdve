import { Component, computed, effect, input, signal, untracked } from '@angular/core';

/** Affiche un nombre qui "monte" jusqu'à sa valeur (effet compteur) */
@Component({
  selector: 'app-compteur',
  templateUrl: './compteur.html',
})
export class Compteur {
  valeur = input.required<number>();
  euros = input(false);
  private courant = signal(0);

  affiche = computed(() => {
    const v = this.courant();
    return this.euros()
      ? new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(v)
      : String(Math.round(v));
  });

  constructor() {
    effect((onCleanup) => {
      const cible = this.valeur();
      const debut = untracked(this.courant);
      const t0 = performance.now();
      const duree = 800;
      let id = 0;
      const pas = (t: number) => {
        const p = Math.min(1, (t - t0) / duree);
        const e = 1 - Math.pow(1 - p, 3);
        this.courant.set(debut + (cible - debut) * e);
        if (p < 1) id = requestAnimationFrame(pas);
      };
      id = requestAnimationFrame(pas);
      onCleanup(() => cancelAnimationFrame(id));
    });
  }
}
