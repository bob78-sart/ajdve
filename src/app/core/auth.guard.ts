import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

/** Accès à l'application : administrateurs ET membres en consultation (connexion anonyme) */
export const authGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.attendre();
  return auth.user() ? true : router.createUrlTree(['/login']);
};

/** Pages réservées au compte admin (ex. import Excel) */
export const adminGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.attendre();
  return auth.isSuperAdmin() ? true : router.createUrlTree(['/tableau']);
};

/** Historique : comptes de gestion (admin, trésoriers, président) */
export const gestionGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.attendre();
  return auth.isAdmin() ? true : router.createUrlTree(['/tableau']);
};
