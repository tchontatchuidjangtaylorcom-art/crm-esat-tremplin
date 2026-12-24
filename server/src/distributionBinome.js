// Rotation réglable (admin) du binôme donné automatiquement aux fiches des
// agents camerounais du fondateur dès qu'elles reçoivent une réponse —
// demande du fondateur (24/12), relayée par VMarket : les campagnes partent
// au nom des agents du Cameroun, les réponses arrivent dans la boîte
// contact@ de l'OETH, et chaque réponse doit donner automatiquement le
// client en binôme, en tourniquet, à un manager France. Pour l'instant
// Massi seul (Eline en voyage) ; la liste se modifie via les routes
// ci-dessous SANS toucher au code, pour ajouter Eline dès son retour, ou
// Zaki/Harry plus tard — c'est tout l'objet de ce module.
//
// NE DÉCLENCHE RIEN AUTOMATIQUEMENT POUR L'INSTANT : le crochet qui doit
// appeler prochainManagerBinome() à la réception d'un mail (voir
// rangerMailRecu, boiteMail.js) attend encore la réponse du fondateur sur le
// champ qui identifie "ses fiches" (agents du Cameroun). Tant que ce champ
// n'est pas connu, ce module reste un outil prêt à l'emploi, non branché.
import db from "./db.js";

function etat() {
  db.data.distributionBinome = db.data.distributionBinome || { managerIds: [], indexSuivant: 0 };
  return db.data.distributionBinome;
}

// Renvoie l'id du prochain manager en alternance (round-robin), ou null si
// la liste est vide (fonctionnalité pas encore configurée, ou volontairement
// désactivée). N'appeler QU'AU MOMENT d'attribuer réellement un binôme à une
// fiche (jamais pour "prévisualiser" le prochain tour sans l'appliquer),
// sous peine de désynchroniser l'alternance (ex. Massi deux fois de suite).
export async function prochainManagerBinome() {
  const e = etat();
  if (e.managerIds.length === 0) return null;
  const id = e.managerIds[e.indexSuivant % e.managerIds.length];
  e.indexSuivant = (e.indexSuivant + 1) % e.managerIds.length;
  await db.write();
  return id;
}

export function enregistrerRoutesDistributionBinome(app, { exigerAdmin, estManager, estAdmin }) {
  app.get("/api/distribution-binome", exigerAdmin, (req, res) => {
    const e = etat();
    res.json({
      managerIds: e.managerIds,
      managers: e.managerIds
        .map((id) => db.data.utilisateurs.find((u) => u.id === id))
        .filter(Boolean)
        .map((u) => ({ id: u.id, nom: [u.prenom, u.nom].filter(Boolean).join(" ") || u.email })),
      prochain: e.managerIds[e.indexSuivant % (e.managerIds.length || 1)] || null,
    });
  });

  // Remplace la liste entière, dans l'ordre d'alternance donné — pas d'ajout
  // incrémental ici : plus simple à raisonner pour le fondateur ("la liste
  // est maintenant Eline, Massi") que des routes d'ajout/retrait séparées.
  // Remet le pointeur à 0 à chaque changement, pour un ordre prévisible.
  app.put("/api/distribution-binome", exigerAdmin, async (req, res) => {
    const managerIds = Array.isArray(req.body.managerIds) ? [...new Set(req.body.managerIds.filter(Boolean))] : null;
    if (!managerIds) return res.status(400).json({ error: "managerIds doit être un tableau d'identifiants." });
    for (const id of managerIds) {
      const u = db.data.utilisateurs.find((x) => x.id === id && x.statut === "valide");
      if (!u || !(estManager(u) || estAdmin(u))) {
        return res.status(400).json({ error: `Identifiant invalide ou personne non manager/admin : ${id}.` });
      }
    }
    const e = etat();
    e.managerIds = managerIds;
    e.indexSuivant = 0;
    await db.write();
    res.json({ managerIds: e.managerIds });
  });
}
