import { APP_COURT, ASSO_NOM } from './message';
import type { RapportDonnees } from './message';

const euro = (n: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(n);
const POLICE = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const L = 900;
const MARGE = 36;

export interface Rendu {
  png: Blob;
  jpeg: Uint8Array;
  largeur: number; // pixels
  hauteur: number;
}

function mesureur() {
  const g = document.createElement('canvas').getContext('2d')!;
  g.font = `16px ${POLICE}`;
  return g;
}

/** Retour à la ligne d'une liste de noms séparés par « · » */
function paragraphe(items: string[], largeur: number): string[] {
  const m = mesureur();
  const lignes: string[] = [];
  let cur = '';
  for (const it of items) {
    const essai = cur ? `${cur}  ·  ${it}` : it;
    if (m.measureText(essai).width > largeur && cur) { lignes.push(cur); cur = it; } else cur = essai;
  }
  if (cur) lignes.push(cur);
  return lignes;
}

function creerToile(hauteur: number) {
  const cv = document.createElement('canvas');
  cv.width = L * 2;
  cv.height = hauteur * 2;
  const g = cv.getContext('2d')!;
  g.scale(2, 2);
  g.fillStyle = '#f4f7f7';
  g.fillRect(0, 0, L, hauteur);
  return { cv, g };
}

function entete(g: CanvasRenderingContext2D, r: RapportDonnees, sousTitre: string) {
  const degrade = g.createLinearGradient(0, 0, L, 160);
  degrade.addColorStop(0, '#0b3b38');
  degrade.addColorStop(1, '#14b8a6');
  g.fillStyle = degrade;
  g.fillRect(0, 0, L, 170);
  const logo = g.createLinearGradient(MARGE, 28, MARGE + 64, 92);
  logo.addColorStop(0, '#f59e0b');
  logo.addColorStop(1, '#fbbf24');
  g.fillStyle = logo;
  g.beginPath();
  g.roundRect(MARGE, 28, 64, 64, 16);
  g.fill();
  g.fillStyle = '#fff';
  g.font = `bold 40px ${POLICE}`;
  g.textAlign = 'center';
  g.fillText('A', MARGE + 32, 73);
  g.textAlign = 'left';
  g.font = `bold 30px ${POLICE}`;
  g.fillText(APP_COURT, MARGE + 84, 58);
  g.font = `15px ${POLICE}`;
  g.fillStyle = '#ccfbf1';
  g.fillText(ASSO_NOM, MARGE + 84, 82);
  g.fillText(`${sousTitre} · ${new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' }).format(r.date)}`, MARGE + 84, 106);
  if (r.montants) {
    g.fillStyle = '#fff';
    g.font = `bold 34px ${POLICE}`;
    g.textAlign = 'right';
    g.fillText(euro(r.solde), L - MARGE, 66);
    g.font = `13px ${POLICE}`;
    g.fillStyle = '#99f6e4';
    g.fillText('SOLDE DU COMPTE', L - MARGE, 88);
    g.textAlign = 'left';
  }
}

function cartes(g: CanvasRenderingContext2D, items: [string, string, string][]) {
  const n = items.length;
  const lc = (L - 2 * MARGE - (n - 1) * 16) / n;
  items.forEach(([t, v, c], i) => {
    const x = MARGE + i * (lc + 16);
    g.fillStyle = '#fff';
    g.beginPath();
    g.roundRect(x, 140, lc, 90, 14);
    g.fill();
    g.fillStyle = c;
    g.fillRect(x, 140, lc, 5);
    g.font = `bold 30px ${POLICE}`;
    g.fillText(v, x + 18, 190);
    g.fillStyle = '#64748b';
    g.font = `15px ${POLICE}`;
    g.fillText(t, x + 18, 214);
  });
}

function curseur(g: CanvasRenderingContext2D, debut: number) {
  let y = debut;
  return {
    get y() { return y; },
    titre(t: string, c: string) {
      g.fillStyle = c;
      g.font = `bold 19px ${POLICE}`;
      g.fillText(t, MARGE, y);
      y += 14;
    },
    texte(t: string, c = '#0f172a') {
      y += 26;
      g.fillStyle = c;
      g.font = `16px ${POLICE}`;
      g.fillText(t, MARGE, y);
    },
    ligne(gauche: string, milieu: string, droite: string, cd = '#b45309') {
      y += 28;
      g.fillStyle = '#0f172a';
      g.font = `16px ${POLICE}`;
      g.fillText(gauche, MARGE, y);
      g.fillStyle = '#64748b';
      g.fillText(milieu, L - MARGE - 170, y);
      g.fillStyle = cd;
      g.font = `bold 16px ${POLICE}`;
      g.textAlign = 'right';
      g.fillText(droite, L - MARGE, y);
      g.textAlign = 'left';
    },
    saut(n = 36) { y += n; },
  };
}

function pied(g: CanvasRenderingContext2D, hauteur: number) {
  g.fillStyle = '#94a3b8';
  g.font = `13px ${POLICE}`;
  g.fillText(`${APP_COURT} · suivi des cotisations`, MARGE, hauteur - 24);
}

async function terminer(cv: HTMLCanvasElement): Promise<Rendu> {
  const blob = (type: string, q?: number) =>
    new Promise<Blob>((ok, ko) => cv.toBlob((b) => (b ? ok(b) : ko(new Error('Image impossible à créer'))), type, q));
  const png = await blob('image/png');
  const jpeg = new Uint8Array(await (await blob('image/jpeg', 0.92)).arrayBuffer());
  return { png, jpeg, largeur: cv.width, hauteur: cv.height };
}

/** Image « Cotisations : à jour / en retard / jamais cotisé » */
export async function rendreCotisations(r: RapportDonnees): Promise<Rendu> {
  const utile = L - 2 * MARGE;
  const lAJour = paragraphe(r.aJour, utile);
  const lJamais = paragraphe(r.jamais, utile);
  const enCours = r.projets.filter((p) => p.enCours);
  const hauteur =
    250 + 60 + Math.max(1, lAJour.length) * 26 + 60 + Math.max(1, r.retard.length) * 28 +
    (r.jamais.length ? 60 + lJamais.length * 26 : 0) +
    (enCours.length ? 70 + (enCours.length + 1) * 26 : 0) + 70;
  const { cv, g } = creerToile(hauteur);
  entete(g, r, 'Point des cotisations');
  cartes(g, [
    ['À jour', String(r.aJour.length), '#16a34a'],
    ['En retard', String(r.retard.length), '#f59e0b'],
    ['Jamais cotisé', String(r.jamais.length), '#e11d48'],
  ]);
  const c = curseur(g, 270);
  c.titre(`À jour (${r.aJour.length})`, '#166534');
  if (lAJour.length) lAJour.forEach((l) => c.texte(l)); else c.texte('Personne pour le moment', '#64748b');
  c.saut();
  c.titre(`En retard (${r.retard.length})`, '#b45309');
  if (r.retard.length) for (const x of r.retard) c.ligne(x.nom, `${x.mois} mois`, r.montants ? euro(x.montant) : '');
  else c.texte('Personne, bravo !', '#64748b');
  c.saut();
  if (r.jamais.length) {
    c.titre(`N'ayant jamais cotisé (${r.jamais.length})`, '#be123c');
    lJamais.forEach((l) => c.texte(l));
    c.saut();
  }
  if (enCours.length) {
    c.titre('Projet en cours', '#0f766e');
    for (const p of enCours) c.texte(`En cours : ${p.nom}` + (r.montants ? ` (${euro(p.total)} réunis)` : ''), '#0f766e');
  }
  pied(g, hauteur);
  return terminer(cv);
}

/** Image « Point financier » : solde, bilan de l'année, dépenses et projets */
export async function rendrePoint(r: RapportDonnees): Promise<Rendu> {
  const b = r.bilan;
  const enCours = r.projets.filter((p) => p.enCours);
  const hauteur = 250 + 60 + 4 * 28 + 60 + Math.max(1, r.depensesAnnee.length) * 28 + (enCours.length ? 60 + enCours.length * 28 : 0) + 70;
  const { cv, g } = creerToile(hauteur);
  entete(g, { ...r, montants: true }, 'Point financier');
  cartes(g, [
    [`Cotisations ${b.annee}`, euro(b.cotisations), '#16a34a'],
    [`Dépenses ${b.annee}`, euro(b.depenses), '#e11d48'],
    [`Résultat ${b.annee}`, euro(b.resultat), b.resultat >= 0 ? '#0f766e' : '#b45309'],
  ]);
  const c = curseur(g, 270);
  c.titre(`Bilan ${b.annee}`, '#134e4a');
  c.ligne('Cotisations', '', euro(b.cotisations), '#166534');
  c.ligne('Frais bancaires', '', '− ' + euro(b.frais));
  c.ligne('Dépenses', '', '− ' + euro(b.depenses));
  c.ligne('Résultat de l\'année', '', euro(b.resultat), '#0f766e');
  c.saut();
  c.titre(`Dépenses ${b.annee}`, '#be123c');
  if (r.depensesAnnee.length) for (const d of r.depensesAnnee) c.ligne(d.libelle, '', euro(d.montant), '#be123c');
  else c.texte('Aucune dépense', '#64748b');
  if (enCours.length) {
    c.saut();
    c.titre('Projet en cours', '#0f766e');
    for (const p of enCours) c.ligne(p.nom, 'En cours', euro(p.total), '#0f766e');
  }
  pied(g, hauteur);
  return terminer(cv);
}

function enLignes(texte: string, largeur: number, police: string): string[] {
  const m = mesureur();
  m.font = police;
  const mots = texte.split(/\s+/).filter(Boolean);
  const lignes: string[] = [];
  let cur = '';
  for (const mot of mots) {
    const essai = cur ? cur + ' ' + mot : mot;
    if (m.measureText(essai).width > largeur && cur) { lignes.push(cur); cur = mot; } else cur = essai;
  }
  if (cur) lignes.push(cur);
  return lignes;
}

const COULEUR_TYPE: Record<string, string> = { Lucratif: '#16a34a', Infrastructure: '#0891b2', Social: '#f59e0b', Information: '#64748b' };
const TITRE_POLE: Record<string, string> = {
  Lucratif: 'Pôle lucratif',
  Infrastructure: 'Infrastructures',
  Social: 'Pôle social et environnement',
};

/**
 * Document « Projets AJDVE » (inspiré du fichier projets_AJDVE.html) : vue d'ensemble, une fiche par projet
 * regroupée par pôle, projets en cours, encadrés d'information. Tout vient de la liste saisie dans l'application.
 */
export async function rendreProjetsPrevus(r: RapportDonnees): Promise<Rendu> {
  const projets = r.prevus.filter((p) => p.type !== 'Information');
  const infos = r.prevus.filter((p) => p.type === 'Information');
  const enCours = r.projets.filter((p) => p.enCours);
  const utile = L - 2 * MARGE;
  const POL = (t: string) => `${t}`;

  // Une seule fonction sert à mesurer (g = null) puis à dessiner (g = contexte)
  const mise = (g: CanvasRenderingContext2D | null): number => {
    let y = 200;
    const titreSection = (t: string) => {
      y += 6;
      if (g) {
        g.fillStyle = '#0f766e';
        g.font = `bold 22px ${POLICE}`;
        g.fillText(t, MARGE, y + 22);
        g.fillStyle = '#14b8a6';
        g.fillRect(MARGE, y + 32, utile, 3);
      }
      y += 58;
    };

    // --- Vue d'ensemble
    if (projets.length) {
      titreSection(`Vue d'ensemble des ${projets.length} projets`);
      const cols = [MARGE + 10, MARGE + 60, MARGE + 330, MARGE + 450]; // N°, projet, type, objectif
      const lObjectif = L - MARGE - 10 - cols[3];
      if (g) {
        g.fillStyle = '#0f766e';
        g.beginPath(); g.roundRect(MARGE, y, utile, 34, 8); g.fill();
        g.fillStyle = '#fff';
        g.font = `bold 14px ${POLICE}`;
        ['N°', 'Projet', 'Type', 'Objectif'].forEach((t, i) => g.fillText(t, cols[i], y + 22));
      }
      y += 38;
      projets.forEach((p, i) => {
        const lNom = enLignes(p.nom, 255, `bold 15px ${POLICE}`);
        const lObj = enLignes(p.objectif, lObjectif, `14px ${POLICE}`);
        const h = Math.max(lNom.length, lObj.length) * 19 + 14;
        if (g) {
          if (i % 2 === 0) { g.fillStyle = '#e6f4f2'; g.fillRect(MARGE, y, utile, h); }
          g.fillStyle = '#0f766e';
          g.font = `bold 15px ${POLICE}`;
          g.fillText(String(p.ordre), cols[0] + 4, y + 21);
          g.fillStyle = '#0f172a';
          lNom.forEach((l, k) => g.fillText(l, cols[1], y + 21 + k * 19));
          g.fillStyle = COULEUR_TYPE[p.type] ?? '#0f766e';
          g.font = `bold 13px ${POLICE}`;
          g.fillText(p.type, cols[2], y + 21);
          g.fillStyle = '#334155';
          g.font = `14px ${POLICE}`;
          lObj.forEach((l, k) => g.fillText(l, cols[3], y + 21 + k * 19));
        }
        y += h;
      });
      y += 34;
    }

    // --- Fiches par pôle
    for (const type of ['Lucratif', 'Infrastructure', 'Social']) {
      const liste = projets.filter((p) => p.type === type);
      if (!liste.length) continue;
      const nums = liste.map((p) => p.ordre);
      const plage = nums.length > 1 ? ` (projets ${Math.min(...nums)} à ${Math.max(...nums)})` : ` (projet ${nums[0]})`;
      titreSection(POL(TITRE_POLE[type]) + plage);
      for (const p of liste) {
        const c = COULEUR_TYPE[type];
        const larg = utile - 100;
        const lObj = enLignes(p.objectif, larg, `bold 15px ${POLICE}`);
        const lDet = p.details.map((d) => enLignes(d, larg - 18, `14px ${POLICE}`));
        const nbDet = lDet.reduce((n, l) => n + l.length, 0);
        const h = 54 + lObj.length * 20 + nbDet * 19 + lDet.length * 3 + 14;
        if (g) {
          g.fillStyle = '#fff';
          g.beginPath(); g.roundRect(MARGE, y, utile, h, 12); g.fill();
          g.fillStyle = c;
          g.fillRect(MARGE, y + 8, 5, h - 16);
          g.beginPath(); g.arc(MARGE + 38, y + 30, 16, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#fff';
          g.font = `bold 16px ${POLICE}`;
          g.textAlign = 'center';
          g.fillText(String(p.ordre), MARGE + 38, y + 36);
          g.textAlign = 'left';
          g.fillStyle = '#134e4a';
          g.font = `bold 19px ${POLICE}`;
          g.fillText(p.nom, MARGE + 70, y + 31, larg - 130);
          g.fillStyle = c;
          g.font = `bold 12px ${POLICE}`;
          g.textAlign = 'right';
          g.fillText((p.categorie ? p.categorie + ' · ' : '') + p.type.toUpperCase(), L - MARGE - 16, y + 31);
          g.textAlign = 'left';
          let ty = y + 58;
          g.fillStyle = '#0f172a';
          g.font = `bold 15px ${POLICE}`;
          for (const l of lObj) { g.fillText(l, MARGE + 70, ty); ty += 20; }
          g.fillStyle = '#334155';
          g.font = `14px ${POLICE}`;
          for (const bloc of lDet) {
            bloc.forEach((l, k) => g.fillText((k === 0 ? '✓  ' : '    ') + l, MARGE + 70, ty + k * 19));
            ty += bloc.length * 19 + 3;
          }
        }
        y += h + 12;
      }
      y += 18;
    }

    // --- Projets en cours (financés par les contributions, onglet « Réalisés et en cours »)
    if (enCours.length) {
      titreSection('Projets en cours');
      for (const p of enCours) {
        if (g) {
          g.fillStyle = '#fff';
          g.beginPath(); g.roundRect(MARGE, y, utile, 44, 10); g.fill();
          g.fillStyle = '#14b8a6';
          g.fillRect(MARGE, y + 6, 5, 32);
          g.fillStyle = '#134e4a';
          g.font = `bold 16px ${POLICE}`;
          g.fillText(p.nom, MARGE + 20, y + 27, utile - 260);
          g.fillStyle = '#0f766e';
          g.font = `bold 15px ${POLICE}`;
          g.textAlign = 'right';
          g.fillText(r.montants ? `${euro(p.total)} réunis` : 'En cours', L - MARGE - 16, y + 27);
          g.textAlign = 'left';
        }
        y += 54;
      }
      y += 18;
    }

    // --- Encadrés d'information (marchés, budget…)
    for (const x of infos) {
      titreSection(x.nom);
      const larg = utile - 56;
      const lDet = x.details.map((d) => enLignes(d, larg, `14px ${POLICE}`));
      const h = 24 + lDet.reduce((n, l) => n + l.length * 19 + 4, 0);
      if (g) {
        g.fillStyle = '#e7f3f1';
        g.beginPath(); g.roundRect(MARGE, y, utile, h, 10); g.fill();
        g.fillStyle = '#0f766e';
        g.fillRect(MARGE, y + 6, 5, h - 12);
        g.fillStyle = '#0f172a';
        g.font = `14px ${POLICE}`;
        let ty = y + 26;
        for (const bloc of lDet) { bloc.forEach((l, k) => g.fillText((k === 0 ? '•  ' : '    ') + l, MARGE + 22, ty + k * 19)); ty += bloc.length * 19 + 4; }
      }
      y += h + 24;
    }

    if (!projets.length && !enCours.length && !infos.length) {
      if (g) { g.fillStyle = '#64748b'; g.font = `16px ${POLICE}`; g.fillText('Aucun projet pour le moment', MARGE, y + 30); }
      y += 60;
    }

    // --- Pied « Association »
    if (g) {
      g.fillStyle = '#0b3b38';
      g.beginPath(); g.roundRect(MARGE, y, utile, 84, 14); g.fill();
      g.fillStyle = '#fff';
      g.font = `bold 20px ${POLICE}`;
      g.textAlign = 'center';
      g.fillText(`Association ${APP_COURT}`, L / 2, y + 36);
      g.fillStyle = '#99f6e4';
      g.font = `15px ${POLICE}`;
      g.fillText('Ensemble pour un avenir durable et prospère', L / 2, y + 62);
      g.textAlign = 'left';
    }
    y += 84;
    return y + 60;
  };

  const hauteur = mise(null);
  const { cv, g } = creerToile(hauteur);
  entete(g, { ...r, montants: false }, 'Projets · initiatives lucratives et sociales');
  mise(g);
  pied(g, hauteur);
  return terminer(cv);
}

/** PDF d'une seule page contenant l'image (sans bibliothèque) */
export function pdfDepuisImage(jpeg: Uint8Array, largeurPx: number, hauteurPx: number): Blob {
  const enc = new TextEncoder();
  const W = 595;
  const H = Math.round((W * hauteurPx) / largeurPx);
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let taille = 0;
  const ajouter = (x: Uint8Array | string) => {
    const u = typeof x === 'string' ? enc.encode(x) : x;
    parts.push(u);
    taille += u.length;
  };
  const objet = (n: number, corps: Uint8Array | string, apres = '') => {
    offsets[n] = taille;
    ajouter(`${n} 0 obj\n`);
    ajouter(corps);
    ajouter(`${apres}\nendobj\n`);
  };
  ajouter('%PDF-1.4\n');
  objet(1, '<< /Type /Catalog /Pages 2 0 R >>');
  objet(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  objet(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  offsets[4] = taille;
  ajouter('4 0 obj\n');
  ajouter(`<< /Type /XObject /Subtype /Image /Width ${largeurPx} /Height ${hauteurPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
  ajouter(jpeg);
  ajouter('\nendstream\nendobj\n');
  const flux = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
  objet(5, `<< /Length ${flux.length} >>\nstream\n${flux}\nendstream`);
  const debutXref = taille;
  let xref = 'xref\n0 6\n0000000000 65535 f \n';
  for (let i = 1; i <= 5; i++) xref += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  ajouter(xref);
  ajouter(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${debutXref}\n%%EOF`);
  return new Blob(parts as BlobPart[], { type: 'application/pdf' });
}
