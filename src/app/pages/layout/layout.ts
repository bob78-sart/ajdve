import { Component, OnInit, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService, LIBELLE_ROLE } from '../../core/auth.service';
import { DonneesService } from '../../core/donnees.service';

@Component({
  selector: 'app-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './layout.html',
  styleUrl: './layout.scss',
})
export class Layout implements OnInit {
  auth = inject(AuthService);
  private router = inject(Router);
  d = inject(DonneesService);
  libelle = LIBELLE_ROLE;
  ouvert = signal(false);

  ngOnInit() {
    this.d.charger();
    // le menu se referme après chaque changement de page
    this.router.events.subscribe((e) => { if (e instanceof NavigationEnd) this.ouvert.set(false); });
  }

  actualiser() {
    this.d.charger(true);
  }

  async sortir() {
    this.d.viderCache();
    await this.auth.logout();
    await this.router.navigateByUrl('/login');
  }
}
