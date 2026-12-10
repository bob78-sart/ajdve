import { Routes } from '@angular/router';
import { authGuard } from './core/auth.guard';

export const routes: Routes = [
  { path: 'login', loadComponent: () => import('./pages/login/login').then((m) => m.Login) },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/layout/layout').then((m) => m.Layout),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'tableau' },
      { path: 'tableau', loadComponent: () => import('./pages/tableau/tableau').then((m) => m.Tableau) },
      { path: 'documents', loadComponent: () => import('./pages/documents/documents').then((m) => m.Documents) },
      { path: 'bilans', loadComponent: () => import('./pages/bilans/bilans').then((m) => m.Bilans) },
      { path: 'projets', loadComponent: () => import('./pages/projets/projets').then((m) => m.Projets) },
      { path: 'accueil', loadComponent: () => import('./pages/accueil/accueil').then((m) => m.Accueil) },
      { path: 'cotisations', loadComponent: () => import('./pages/cotisations/cotisations').then((m) => m.Cotisations) },
      { path: 'import', loadComponent: () => import('./pages/import/import').then((m) => m.ImportExcel) },
      { path: 'membres', loadComponent: () => import('./pages/membres/membres').then((m) => m.Membres) },
    ],
  },
  { path: '**', redirectTo: '' },
];
