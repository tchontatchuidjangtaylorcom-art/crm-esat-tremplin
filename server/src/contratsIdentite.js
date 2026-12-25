// Identité légale de l'émetteur des contrats de signature électronique
// (convention d'accompagnement) — voir contratsSignature.js, identiteContrat().
//
// Volontairement VIDE tant que le fondateur n'a pas transmis l'identité
// exacte (raison sociale, forme juridique, SIRET, siège social, représentant
// légal) : on n'invente jamais une identité légale sur un document qui aura
// valeur contractuelle. Tant que c'est null, la création et la signature de
// contrats sont bloquées côté serveur (erreur IDENTITE_NON_CONFIGUREE).
//
// Forme attendue une fois l'identité connue :
// export const IDENTITE_CONTRAT = {
//   raisonSociale: "...",
//   piedPdf: "... — SIRET ... — ... (adresse du siège)",
//   piedEmail: "... — contact@...",
//   baseLegale: "Signature électronique au sens du règlement (UE) n° 910/2014 dit eIDAS et des articles 1366 et 1367 du Code civil français.",
//   fuseau: "Europe/Paris",
//   ville: "...",
// };
export const IDENTITE_CONTRAT = null;
