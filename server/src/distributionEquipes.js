// Répartition en tournante des fiches SANS équipe ENTRE PLUSIEURS ÉQUIPES
// (voir equipes.js) — distinct de distributionEquipe.js, qui distribue des
// fiches à des PERSONNES. Sert à répartir un gros lot importé d'un coup (ex.
// plusieurs milliers de fiches) entre les bureaux, pour que chaque équipe
// lance sa propre campagne sur sa part et que les réponses de ses clients
// reviennent directement sur sa propre boîte mail (voir mailDeFiche).
//
// Chaque répartition est journalisée (db.data.lotsRepartitionEquipes), avec
// l'équipe d'avant pour chaque fiche, afin de pouvoir l'annuler tant
// qu'aucune fiche n'a été retouchée depuis (par cette répartition ou une
// plus récente).
import { nanoid } from "nanoid";
import db from "./db.js";
import { espaceDe, espaceCourant } from "./espaces.js";
import { listeEquipes, equipeParId } from "./equipes.js";

function fichesSansEquipe() {
  const espace = espaceCourant();
  return db.data.entreprises.filter((e) => espaceDe(e) === espace && !e.equipeId);
}

function lots() {
  if (!Array.isArray(db.data.lotsRepartitionEquipes)) db.data.lotsRepartitionEquipes = [];
  return db.data.lotsRepartitionEquipes;
}

// Pour chaque fiche jamais touchée par une répartition, le dernier lot (le
// plus récent) qui l'a assignée — une fiche n'est annulable que par CE lot.
function dernierLotParFiche() {
  const parFiche = new Map();
  for (const lot of lots()) {
    for (const entry of lot.entries) {
      const existant = parFiche.get(entry.ficheId);
      if (!existant || new Date(lot.date) > new Date(existant.date)) {
        parFiche.set(entry.ficheId, { lotId: lot.id, date: lot.date });
      }
    }
  }
  return parFiche;
}

export function enregistrerRoutesDistributionEquipes(app, { exigerAdmin, ordreFiches }) {
  // Nombre de fiches sans équipe (de l'espace affiché) + équipes actives
  // disponibles, pour le panneau de répartition.
  app.get("/api/equipes/distribuer/apercu", exigerAdmin, (req, res) => {
    const espace = espaceCourant();
    res.json({
      total: fichesSansEquipe().length,
      equipes: listeEquipes()
        .filter((e) => e.actif && e.espace === espace)
        .map((e) => ({ id: e.id, nom: e.nom })),
    });
  });

  app.post("/api/equipes/distribuer", exigerAdmin, async (req, res) => {
    const equipeIds = Array.isArray(req.body.equipeIds) ? [...new Set(req.body.equipeIds)].filter((id) => equipeParId(id)) : [];
    if (equipeIds.length < 2) return res.status(400).json({ error: "Choisissez au moins deux équipes." });

    const disponibles = fichesSansEquipe().sort(ordreFiches);
    if (disponibles.length === 0) return res.status(400).json({ error: "Aucune fiche sans équipe à répartir." });

    const maintenant = new Date().toISOString();
    const auteur = req.utilisateur.prenom || req.utilisateur.email;
    const entries = [];
    const parEquipe = new Map(equipeIds.map((id) => [id, 0]));

    disponibles.forEach((fiche, index) => {
      const equipeId = equipeIds[index % equipeIds.length];
      const equipe = equipeParId(equipeId);
      entries.push({ ficheId: fiche.id, ancienEquipeId: fiche.equipeId || null, nouvelEquipeId: equipeId });
      fiche.equipeId = equipeId;
      fiche.commentaires = Array.isArray(fiche.commentaires) ? fiche.commentaires : [];
      fiche.commentaires.unshift({
        id: nanoid(),
        date: maintenant,
        auteur: "Système",
        texte: `Équipe « ${equipe?.nom || equipeId} » attribuée (répartition entre équipes par ${auteur}).`,
      });
      parEquipe.set(equipeId, (parEquipe.get(equipeId) || 0) + 1);
    });

    const lot = { id: nanoid(), date: maintenant, par: auteur, equipeIds, entries };
    lots().unshift(lot);
    await db.write();

    res.json({
      lot: lot.id,
      total: entries.length,
      repartition: equipeIds.map((id) => ({ id, nom: equipeParId(id)?.nom || id, total: parEquipe.get(id) || 0 })),
    });
  });

  // Les 10 dernières répartitions, avec ce qui peut encore être annulé.
  app.get("/api/equipes/distributions", exigerAdmin, (req, res) => {
    const dernier = dernierLotParFiche();
    res.json(
      lots()
        .slice(0, 10)
        .map((lot) => {
          let annulables = 0;
          const parEquipe = new Map();
          for (const entry of lot.entries) {
            const fiche = db.data.entreprises.find((e) => e.id === entry.ficheId);
            const nom = equipeParId(entry.nouvelEquipeId)?.nom || entry.nouvelEquipeId;
            parEquipe.set(nom, (parEquipe.get(nom) || 0) + 1);
            const estAnnulable = Boolean(
              fiche && fiche.equipeId === entry.nouvelEquipeId && dernier.get(entry.ficheId)?.lotId === lot.id
            );
            if (estAnnulable) annulables += 1;
          }
          return {
            id: lot.id,
            date: lot.date,
            par: lot.par,
            total: lot.entries.length,
            annulables,
            equipes: [...parEquipe.entries()].map(([nom, nb]) => ({ nom, nb })),
          };
        })
    );
  });

  // Rend chaque fiche encore intacte d'une répartition à son équipe d'avant
  // (ou à aucune équipe) — seulement celles que personne n'a retouchées
  // depuis (ni réassignées à la main, ni reprises par une répartition plus
  // récente).
  app.post("/api/equipes/distributions/annuler", exigerAdmin, async (req, res) => {
    const lot = lots().find((l) => l.id === req.body.id);
    if (!lot) return res.status(404).json({ error: "Répartition introuvable." });

    const dernier = dernierLotParFiche();
    const maintenant = new Date().toISOString();
    const auteur = req.utilisateur.prenom || req.utilisateur.email;
    const dateLot = new Date(lot.date).toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" });
    let rendues = 0;
    let ignorees = 0;
    for (const entry of lot.entries) {
      const fiche = db.data.entreprises.find((e) => e.id === entry.ficheId);
      if (!fiche || fiche.equipeId !== entry.nouvelEquipeId || dernier.get(entry.ficheId)?.lotId !== lot.id) {
        ignorees += 1;
        continue;
      }
      const ancienneEquipe = entry.ancienEquipeId ? equipeParId(entry.ancienEquipeId) : null;
      fiche.equipeId = entry.ancienEquipeId || null;
      fiche.commentaires = Array.isArray(fiche.commentaires) ? fiche.commentaires : [];
      fiche.commentaires.unshift({
        id: nanoid(),
        date: maintenant,
        auteur: "Système",
        texte: `Répartition du ${dateLot} annulée par ${auteur} : fiche rendue à ${
          ancienneEquipe ? `« ${ancienneEquipe.nom} »` : "aucune équipe"
        }.`,
      });
      rendues += 1;
    }
    await db.write();
    res.json({ rendues, ignorees });
  });
}
