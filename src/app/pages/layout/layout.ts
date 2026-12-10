import { Component, OnInit, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/auth.service';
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
  ouvert = signal(false);

  ngOnInit() {
    this.d.charger();
  }

  async sortir() {
    await this.auth.logout();
    await this.router.navigateByUrl('/login');
  }
}
