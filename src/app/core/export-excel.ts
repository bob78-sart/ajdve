import type { Worksheet } from 'exceljs';
import type { DonneesService } from './donnees.service';
import { arrondir, norm } from './outils';
import { anciennete, calculerSuivi } from './suivi';

const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
const FOND = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FF0F766E' } };
const FOND_CLAIR = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFF0FDFA' } };
const EURO = '#,##0.00 "€"';

function enTete(ws: Worksheet, ligne: number, colonne: number, titres: string[]) {
  titres.forEach((t, i) => {
    const c = ws.getCell(ligne, colonne + i);
    c.value = t;
    c.fill = FOND;
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });
}

function tel(t: string): string | number {
  return t && !t.startsWith('0') ? Number(t) : t;
}

/**
 * Génère le classeur AJDVE à partir des données de l'application :
 * une feuille par année (le mois en cours est rempli avec les cotisations saisies),
 * Bilans, DASHBOARD et PROJETS. Le fichier est téléchargé dans le navigateur.
 */
export async function exporterClasseur(d: DonneesService, ref: Date): Promise<void> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'AJDVE';
  wb.created = new Date();

  const membres = d.membres();
  const cotis = d.cotisations();
  const anneeCourante = ref.getFullYear();
  const maxAnnee = Math.max(anneeCourante, ...cotis.map((c) => c.annee));
  const parAnnee = new Map<number, Map<string, Map<number, number>>>();
  for (const c of cotis) {
    const a = parAnnee.get(c.annee) ?? new Map();
    const m = a.get(c.membreId) ?? new Map<number, number>();
    m.set(c.mois, arrondir((m.get(c.mois) ?? 0) + c.montant));
    a.set(c.membreId, m);
    parAnnee.set(c.annee, a);
  }

  // ---------- une feuille de cotisations par année ----------
  for (let annee = 2020; annee <= maxAnnee; annee++) {
    const ws = wb.addWorksheet(annee === 2020 ? 'Cotisations _AJDVE_2020' : `Cotisations_AJDVE_${annee}`);
    const mois = annee === 2020 ? [10, 11, 12] : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    const cE = 5; // première colonne de mois (E)
    const cArr = cE + mois.length;
    const cStat = cArr + 1;
    const lettre = (n: number) => ws.getColumn(n).letter;

    enTete(ws, 2, 2, ['Prénoms', 'Ville', 'TPhone', ...mois.map((m) => MOIS[m - 1]), 'Arriérés', 'Statut']);
    ws.getColumn(2).width = 24;
    ws.getColumn(3).width = 16;
    ws.getColumn(4).width = 9;
    for (let i = 0; i < mois.length; i++) ws.getColumn(cE + i).width = 10;
    ws.getColumn(cArr).width = 11;
    ws.getColumn(cStat).width = 10;
    ws.views = [{ state: 'frozen', xSplit: 2, ySplit: 2 }];

    const payesAnnee = parAnnee.get(annee) ?? new Map<string, Map<number, number>>();
    const liste = membres
      .filter((m) => (m.annees ?? []).includes(annee) || payesAnnee.has(m.id!) || (annee === anneeCourante && m.statut === 'Actif'))
      .sort((a, b) => a.prenom.localeCompare(b.prenom, 'fr'));

    let r = 3;
    const premiere = r;
    for (const m of liste) {
      ws.getCell(r, 2).value = m.prenom;
      ws.getCell(r, 3).value = m.ville;
      if (m.tel4) ws.getCell(r, 4).value = tel(m.tel4);
      const nc = (m.anneesNC ?? []).includes(annee);
      const payes = payesAnnee.get(m.id!) ?? new Map<number, number>();
      let vides = 0;
      mois.forEach((mo, i) => {
        const cell = ws.getCell(r, cE + i);
        if (nc) cell.value = 'NC';
        else if (payes.has(mo)) { cell.value = payes.get(mo)!; cell.numFmt = EURO; }
        else vides++;
        cell.alignment = { horizontal: 'center' };
      });
      const plage = `$${lettre(cE)}${r}:$${lettre(cE + mois.length - 1)}${r}`;
      ws.getCell(r, cArr).value = {
        formula: `IF(COUNTIF(${plage},"*")>0,"NC",IF(COUNTBLANK(${plage})>0,CONCATENATE(COUNTBLANK(${plage})," Mois"),"RAS"))`,
        result: nc ? 'NC' : vides > 0 ? `${vides} Mois` : 'RAS',
      };
      ws.getCell(r, cStat).value = {
        formula: `IF(COUNTBLANK(${plage})>=${mois.length},"InActif","Actif")`,
        result: !nc && vides >= mois.length ? 'InActif' : 'Actif',
      };
      r++;
    }
    // ligne de total par mois
    ws.getCell(r + 1, 2).value = 'Total du mois';
    ws.getCell(r + 1, 2).font = { bold: true };
    mois.forEach((_, i) => {
      const l = lettre(cE + i);
      const c = ws.getCell(r + 1, cE + i);
      let somme = 0;
      for (const [, mm] of payesAnnee) somme += mm.get(mois[i]) ?? 0;
      c.value = { formula: `SUM(${l}${premiere}:${l}${r - 1})`, result: arrondir(somme) };
      c.numFmt = EURO;
      c.font = { bold: true };
      c.fill = FOND_CLAIR;
    });

    // petits bilans trimestriels (comme à droite des feuilles d'origine)
    const colT = cStat + 2;
    ws.getColumn(colT).width = 18;
    for (let q = 1; q <= 4; q++) {
      const base = 4 + (q - 1) * 5;
      const ms = [3 * q - 2, 3 * q - 1, 3 * q];
      let montant = 0;
      const payeurs = new Set<string>();
      for (const [id, mm] of payesAnnee)
        for (const mo of ms) if (mm.get(mo)) { montant += mm.get(mo)!; payeurs.add(id); }
      ws.getCell(base, colT).value = `T${q} ${annee}`;
      ws.getCell(base, colT).font = { bold: true };
      ws.getCell(base + 1, colT).value = "Nbre d'Inscrits";
      ws.getCell(base + 1, colT + 1).value = payeurs.size;
      ws.getCell(base + 2, colT).value = 'Montant';
      ws.getCell(base + 2, colT + 1).value = arrondir(montant);
      ws.getCell(base + 2, colT + 1).numFmt = EURO;
    }
  }

  // ---------- Bilans ----------
  const wsB = wb.addWorksheet('Bilans_2020_2026');
  wsB.getColumn(1).width = 26;
  for (let c = 2; c <= 7; c++) wsB.getColumn(c).width = 16;
  wsB.getCell('A1').value = 'BILANS AJDVE';
  wsB.getCell('A1').font = { bold: true, size: 14, color: { argb: 'FF0F766E' } };
  const p = d.parametres();
  const lignesRecap: [string, number | string | Date, string?][] = [
    ['Solde calculé (application)', d.solde(), EURO],
    ['Fonds non affectés', p.ajustement, EURO],
    ['Solde compte LCL', p.soldeBanque, EURO],
    ['Date de mise à jour', p.dateBanque ? new Date(p.dateBanque + 'T12:00:00') : '', 'dd/mm/yyyy'],
    ['ÉCART (doit être 0)', d.ecart(), EURO],
  ];
  lignesRecap.forEach(([t, v, f], i) => {
    wsB.getCell(3 + i, 1).value = t;
    wsB.getCell(3 + i, 1).font = { bold: true };
    const c = wsB.getCell(3 + i, 2);
    c.value = v as any;
    if (f) c.numFmt = f;
  });

  let rb = 10;
  enTete(wsB, rb, 1, ['Année', 'Cotisations', 'Dons', 'Frais bancaires', 'Dépenses', 'Résultat']);
  for (let a = 2020; a <= maxAnnee; a++) {
    rb++;
    const cot = arrondir(cotis.filter((x) => x.annee === a).reduce((s, x) => s + x.montant, 0));
    const don = arrondir(d.dons().filter((x) => x.annee === a).reduce((s, x) => s + x.montant, 0));
    const fr = arrondir(d.frais().filter((x) => x.annee === a).reduce((s, x) => s + x.montant, 0));
    const de = arrondir(d.depenses().filter((x) => x.annee === a).reduce((s, x) => s + x.montant, 0));
    [a, cot, don, fr, de, arrondir(cot + don - fr - de)].forEach((v, i) => {
      const c = wsB.getCell(rb, 1 + i);
      c.value = v;
      if (i > 0) c.numFmt = EURO;
    });
  }

  rb += 3;
  enTete(wsB, rb, 1, ['Année', 'Trimestre', 'Dépense', 'Montant']);
  wsB.getColumn(3).width = 46;
  for (const x of d.depenses().slice().sort((a, b) => a.annee * 10 + a.trimestre - (b.annee * 10 + b.trimestre))) {
    rb++;
    wsB.getCell(rb, 1).value = x.annee;
    wsB.getCell(rb, 2).value = `T${x.trimestre}`;
    wsB.getCell(rb, 3).value = x.libelle;
    wsB.getCell(rb, 4).value = x.montant;
    wsB.getCell(rb, 4).numFmt = EURO;
  }

  rb += 3;
  enTete(wsB, rb, 1, ['Année', 'Trimestre', "Nbre d'inscrits", 'Montant (fichier)']);
  for (const x of d.bilans().slice().sort((a, b) => a.annee * 10 + a.trimestre - (b.annee * 10 + b.trimestre))) {
    rb++;
    wsB.getCell(rb, 1).value = x.annee;
    wsB.getCell(rb, 2).value = `T${x.trimestre}`;
    wsB.getCell(rb, 3).value = x.inscrits;
    if (x.montantFichier !== undefined) { wsB.getCell(rb, 4).value = x.montantFichier; wsB.getCell(rb, 4).numFmt = EURO; }
  }

  // ---------- DASHBOARD ----------
  const wsD = wb.addWorksheet('DASHBOARD');
  const suivi = calculerSuivi(membres, cotis, ref);
  const tri = (a: { membre: { prenom: string } }, b: { membre: { prenom: string } }) => a.membre.prenom.localeCompare(b.membre.prenom, 'fr');
  const aJour = suivi.filter((x) => x.s.statut === 'A jour').sort(tri);
  const retard = suivi.filter((x) => x.s.statut === 'En retard').sort(tri);
  const jamais = suivi.filter((x) => x.s.statut === 'Jamais cotisé').sort(tri);
  for (const [col, w] of [[2, 22], [3, 14], [4, 12], [6, 24], [7, 14], [8, 12], [9, 12], [10, 10], [12, 24], [13, 14]] as [number, number][]) wsD.getColumn(col).width = w;
  wsD.mergeCells('A1:M1');
  wsD.getCell('A1').value = 'TABLEAU DE BORD - SUIVI DES COTISATIONS MEMBRES AJDVE';
  wsD.getCell('A1').font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } };
  wsD.getCell('A1').fill = FOND;
  wsD.getCell('A1').alignment = { horizontal: 'center' };
  wsD.getCell('C2').value = 'DATE DE DIFFUSION';
  wsD.getCell('F2').value = 'SOLDE COMPTE AJDVE';
  wsD.getCell('I2').value = 'ANCIENNETÉ';
  wsD.getCell('C3').value = ref;
  wsD.getCell('C3').numFmt = 'dd/mm/yyyy';
  wsD.getCell('F3').value = d.solde();
  wsD.getCell('F3').numFmt = EURO;
  const an = anciennete(ref);
  wsD.getCell('I3').value = `${an} ${an > 1 ? 'Ans' : 'An'}`;
  for (const a of ['C2', 'F2', 'I2']) wsD.getCell(a).font = { bold: true, color: { argb: 'FF64748B' } };
  for (const a of ['C3', 'F3', 'I3']) wsD.getCell(a).font = { bold: true, size: 14 };
  wsD.getCell('C5').value = '✅';
  wsD.getCell('C6').value = aJour.length;
  wsD.getCell('C7').value = 'A jour';
  wsD.getCell('G5').value = '⏰';
  wsD.getCell('G6').value = retard.length;
  wsD.getCell('G7').value = 'En Retard';
  wsD.getCell('M5').value = '🛑';
  wsD.getCell('M6').value = jamais.length;
  wsD.getCell('M7').value = 'Jamais cotisé';
  for (const a of ['C6', 'G6', 'M6']) wsD.getCell(a).font = { bold: true, size: 16 };

  wsD.getCell('B9').value = '01 - MEMBRES A JOUR';
  wsD.getCell('F9').value = '02 - MEMBRES EN RETARD';
  wsD.getCell('L9').value = "03 - MEMBRES N'AYANT JAMAIS COTISÉ";
  for (const a of ['B9', 'F9', 'L9']) wsD.getCell(a).font = { bold: true, color: { argb: 'FF0F766E' } };
  enTete(wsD, 10, 2, ['PRENOMS', 'VILLE', 'ENGAGEMENT MENSUEL']);
  enTete(wsD, 10, 6, ['PRENOMS', 'VILLE', 'ENGAGEMENT MENSUEL', 'MONTANT DÛ', 'Total Mois']);
  enTete(wsD, 10, 12, ['PRENOMS', 'VILLE']);
  aJour.forEach((x, i) => {
    wsD.getCell(11 + i, 2).value = x.membre.prenom;
    wsD.getCell(11 + i, 3).value = x.membre.ville;
    wsD.getCell(11 + i, 4).value = x.s.engagement;
  });
  retard.forEach((x, i) => {
    wsD.getCell(11 + i, 6).value = x.membre.prenom;
    wsD.getCell(11 + i, 7).value = x.membre.ville;
    wsD.getCell(11 + i, 8).value = x.s.engagement;
    wsD.getCell(11 + i, 9).value = x.s.montantDu;
    wsD.getCell(11 + i, 9).numFmt = EURO;
    wsD.getCell(11 + i, 10).value = x.s.moisDus;
  });
  jamais.forEach((x, i) => {
    wsD.getCell(11 + i, 12).value = x.membre.prenom;
    wsD.getCell(11 + i, 13).value = x.membre.ville;
  });

  // ---------- PROJETS ----------
  const wsP = wb.addWorksheet('PROJETS');
  d.projets().forEach((pr, i) => {
    const c0 = 2 + i * 5;
    wsP.getColumn(c0).width = 24;
    wsP.getColumn(c0 + 1).width = 14;
    wsP.getColumn(c0 + 2).width = 9;
    wsP.getColumn(c0 + 3).width = 10;
    wsP.getCell(1, c0).value = pr.nom;
    wsP.getCell(1, c0).font = { bold: true, color: { argb: 'FF0F766E' } };
    wsP.getCell(1, c0 + 1).value = `TOTAL :  ${pr.total}€`;
    wsP.getCell(1, c0 + 1).font = { bold: true };
    enTete(wsP, 2, c0, ['Prénoms', 'Ville', 'TPhone', 'Montant']);
    pr.contributions
      .slice()
      .sort((a, b) => b.montant - a.montant)
      .forEach((c, j) => {
        wsP.getCell(3 + j, c0).value = c.nom;
        wsP.getCell(3 + j, c0 + 1).value = c.ville;
        if (c.tel4) wsP.getCell(3 + j, c0 + 2).value = tel(c.tel4);
        wsP.getCell(3 + j, c0 + 3).value = c.montant;
        wsP.getCell(3 + j, c0 + 3).numFmt = EURO;
      });
  });

  // ---------- téléchargement ----------
  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const jour = `${ref.getFullYear()}${String(ref.getMonth() + 1).padStart(2, '0')}${String(ref.getDate()).padStart(2, '0')}`;
  a.href = url;
  a.download = `AJDVE_Suivi_Cotisations_${jour}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** utilitaire : nom de fichier sûr */
export function nomFichierSur(s: string): string {
  return norm(s).replace(/[^a-z0-9_-]+/g, '_');
}
