import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { SelectModule } from 'primeng/select';
import { AuthService } from '../../core/auth.service';
import { DonneesService } from '../../core/donnees.service';
import { DocumentAsso } from '../../models/models';

const CATEGORIES = ['Statuts', 'Règlement', 'PV', 'Organigramme', 'Autre'];

/** Documents de l'association : images, PDF ou liens, avec visionneuse en diaporama (adapté de BAMBIKO) */
@Component({
  selector: 'app-documents',
  imports: [DatePipe, FormsModule, ButtonModule, DialogModule, SelectModule],
  host: {
    '(window:keydown.escape)': 'fermer()',
    '(window:keydown.arrowleft)': 'naviguer(-1)',
    '(window:keydown.arrowright)': 'naviguer(1)',
  },
  templateUrl: './documents.html',
  styleUrl: './documents.scss',
})
export class Documents {
  d = inject(DonneesService);
  auth = inject(AuthService);

  categories = CATEGORIES;
  chips = ['Toutes', ...CATEGORIES];
  categorie = signal('Toutes');
  message = signal('');
  chargement = signal(false);

  visibles = computed(() => {
    const c = this.categorie();
    return this.d
      .documents()
      .filter((x) => c === 'Toutes' || x.categorie === c)
      .slice()
      .sort((a, b) => {
        const i = CATEGORIES.indexOf(a.categorie) - CATEGORIES.indexOf(b.categorie);
        return i || a.ordre - b.ordre;
      });
  });
  images = computed(() => this.visibles().filter((x) => x.type === 'image'));

  // Visionneuse
  ouvert = signal<DocumentAsso | null>(null);
  contenu = signal('');
  pdfUrl = signal('');
  zoom = signal(false);

  // Ajout
  visibleAjout = signal(false);
  enCours = signal(false);
  form = { titre: '', categorie: 'Statuts', lien: '' };
  private fichier: File | null = null;

  async ouvrir(x: DocumentAsso) {
    this.message.set('');
    if (x.type === 'lien') {
      window.open(x.lien!, '_blank', 'noopener');
      return;
    }
    this.chargement.set(true);
    try {
      const donnees = await this.d.lireContenuDocument(x.id!);
      if (!donnees) throw new Error('Contenu introuvable.');
      this.libererPdf();
      if (x.type === 'pdf') {
        const blob = await (await fetch(donnees)).blob();
        this.pdfUrl.set(URL.createObjectURL(blob));
      } else {
        this.contenu.set(donnees);
      }
      this.zoom.set(false);
      this.ouvert.set(x);
    } catch (e: any) {
      this.message.set(e?.message ?? "Impossible d'ouvrir ce document.");
    }
    this.chargement.set(false);
  }

  async naviguer(delta: number) {
    const o = this.ouvert();
    if (!o || o.type !== 'image') return;
    const liste = this.images();
    const i = liste.findIndex((x) => x.id === o.id) + delta;
    if (i >= 0 && i < liste.length) await this.ouvrir(liste[i]);
  }

  private libererPdf() {
    if (this.pdfUrl()) URL.revokeObjectURL(this.pdfUrl());
    this.pdfUrl.set('');
  }

  fermer() {
    if (!this.ouvert()) return;
    this.libererPdf();
    this.contenu.set('');
    this.ouvert.set(null);
  }

  async supprimer(x: DocumentAsso) {
    if (confirm('Supprimer « ' + x.titre + ' » ?')) {
      try {
        await this.d.supprimerDocument(x.id!);
      } catch (e: any) {
        this.message.set('Suppression impossible : ' + (e?.message ?? e));
      }
    }
  }

  ouvrirAjout() {
    this.form = { titre: '', categorie: 'Statuts', lien: '' };
    this.fichier = null;
    this.message.set('');
    this.visibleAjout.set(true);
  }

  choisir(ev: Event) {
    this.fichier = (ev.target as HTMLInputElement).files?.[0] ?? null;
  }

  async enregistrer() {
    const f = this.form;
    const lien = f.lien.trim();
    if (!f.titre.trim()) return this.message.set('Saisissez un titre.');
    if (!this.fichier && !lien) return this.message.set('Choisissez un fichier ou collez un lien.');
    if (!this.fichier && !/^https?:\/\//i.test(lien)) return this.message.set('Le lien doit commencer par https://');

    this.enCours.set(true);
    this.message.set('');
    try {
      const auj = new Date();
      const date = new Date(auj.getTime() - auj.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      const docs = this.d.documents();
      const ordre = docs.length ? Math.max(...docs.map((x) => x.ordre)) + 1 : 1;
      const meta: DocumentAsso = {
        titre: f.titre.trim(),
        categorie: f.categorie,
        type: 'lien',
        ordre,
        date,
        lien: null,
        miniature: null,
        nomFichier: null,
      };
      let donnees: string | null = null;

      if (this.fichier) {
        const fichier = this.fichier;
        if (fichier.type === 'application/pdf') {
          if (fichier.size > 700_000) {
            throw new Error('PDF trop lourd (700 Ko maximum). Mettez-le dans Google Drive et collez le lien.');
          }
          donnees = await this.enDataUrl(fichier);
          meta.type = 'pdf';
          meta.nomFichier = fichier.name;
        } else if (fichier.type.startsWith('image/')) {
          donnees = await this.preparerImage(fichier);
          meta.miniature = await this.miniature(fichier);
          meta.type = 'image';
        } else {
          throw new Error('Format non pris en charge : choisissez une image ou un PDF.');
        }
      } else {
        meta.lien = lien;
      }

      await this.d.ajouterDocument(meta, donnees);
      this.visibleAjout.set(false);
    } catch (e: any) {
      this.message.set(e?.message ?? "Erreur pendant l'ajout.");
    }
    this.enCours.set(false);
  }

  // ---------- Préparation des fichiers ----------
  private enDataUrl(fichier: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const lecteur = new FileReader();
      lecteur.onload = () => resolve(lecteur.result as string);
      lecteur.onerror = () => reject(new Error('Impossible de lire ce fichier.'));
      lecteur.readAsDataURL(fichier);
    });
  }

  private lireImage(fichier: File): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = document.createElement('img');
      const url = URL.createObjectURL(fichier);
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => reject(new Error('Impossible de lire cette image.'));
      img.src = url;
    });
  }

  private dessiner(img: HTMLImageElement, largeur: number, qualites: number[], max: number): string | null {
    const canvas = document.createElement('canvas');
    canvas.width = largeur;
    canvas.height = Math.round((img.height * largeur) / img.width);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const q of qualites) {
      const data = canvas.toDataURL('image/jpeg', q);
      if (data.length < max) return data;
    }
    return null;
  }

  // Petite image : gardée telle quelle. Grande image : réduite sous 900 000 caractères (limite d'un document Firestore : 1 Mo)
  private async preparerImage(fichier: File): Promise<string> {
    if (fichier.size <= 650_000 && /^image\/(jpeg|png|webp)$/.test(fichier.type)) return this.enDataUrl(fichier);
    const img = await this.lireImage(fichier);
    let largeur = Math.min(1800, img.width);
    for (let essai = 0; essai < 8; essai++) {
      const data = this.dessiner(img, largeur, [0.85, 0.7, 0.55], 900_000);
      if (data) return data;
      largeur = Math.round(largeur * 0.8);
    }
    throw new Error('Image trop lourde : utilisez une image plus petite.');
  }

  private async miniature(fichier: File): Promise<string | null> {
    const img = await this.lireImage(fichier);
    return (
      this.dessiner(img, Math.min(360, img.width), [0.7, 0.5], 60_000) ??
      this.dessiner(img, Math.min(200, img.width), [0.5], 60_000)
    );
  }
}
