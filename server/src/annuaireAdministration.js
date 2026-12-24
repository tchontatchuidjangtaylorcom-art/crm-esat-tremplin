// Étape 0 (gratuite, sans IA) avant rechercherContactAlternatif (voir
// rechercheContact.js) : pour une administration (mairie, CCAS, communauté
// de communes...), l'API ouverte "Annuaire de l'administration" (DILA/
// service-public.gouv.fr) donne directement le téléphone et l'e-mail à
// partir du SIRET, sans appel IA ni frais. Suggestion de VMarket (24/12),
// vérifiée sur 14 SIRET réels (13 correspondances) avant mise en place.
//
// Le domaine a changé le 1/10/2025 (service-public.fr → service-public.gouv.fr,
// l'ancien répond encore mais meurt le 30/04/2026) : on utilise déjà le nouveau.
// Gratuite, sans clé — fonctionne pour toute entreprise ayant un SIRET : une
// entreprise privée renvoie simplement total_count: 0 (HTTP 200, jamais une
// erreur), donc appelable systématiquement sans présupposer le secteur.
const URL_BASE = "https://api-lannuaire.service-public.gouv.fr/api/explore/v2.1/catalog/datasets/api-lannuaire-administration/records";
const TIMEOUT_MS = Number(process.env.ANNUAIRE_ADMINISTRATION_TIMEOUT_MS) || 8000;

// telephone/site_internet/adresse/plage_ouverture sont des CHAÎNES contenant
// elles-mêmes du JSON (piège signalé par VMarket, vérifié sur les exemples
// réels fournis) — jamais directement un tableau/objet.
function parseChampJson(valeur) {
  if (!valeur || typeof valeur !== "string") return null;
  try {
    return JSON.parse(valeur);
  } catch {
    return null;
  }
}

// Le téléphone arrive soit en "02 33 25 74 55", soit en "+33147295050" (sans
// espaces) — uniformisé au format français à 10 chiffres pour rester lisible
// et cohérent avec le reste du CRM (numéros saisis par les agents).
function formatTelephoneFr(valeur) {
  const brut = String(valeur || "").trim();
  const m = /^\+33(\d{9})$/.exec(brut.replace(/\s+/g, ""));
  const local = m ? `0${m[1]}` : brut.replace(/\s+/g, "");
  if (!/^0\d{9}$/.test(local)) return brut || null; // format inattendu : renvoyé tel quel plutôt que perdu
  return local.replace(/(\d{2})(?=\d)/g, "$1 ").trim();
}

// Un seul résultat exploité (results[0]) : le filtre where=siret="..." ne
// renvoie en pratique qu'une fiche par SIRET exact (vérifié sur les exemples
// réels) — un même SIREN avec plusieurs SIRET (ex. mairie + CCAS) est déjà
// désambiguïsé par le filtre sur le SIRET précis, pas le SIREN.
export async function rechercherAnnuaireAdministration(siret) {
  const siretPropre = String(siret || "").replace(/\s+/g, "");
  if (!/^\d{14}$/.test(siretPropre)) return null;

  const url = `${URL_BASE}?where=${encodeURIComponent(`siret="${siretPropre}"`)}&limit=5`;
  const controleur = new AbortController();
  const idAbort = setTimeout(() => controleur.abort(), TIMEOUT_MS);
  let reponse;
  try {
    reponse = await fetch(url, { signal: controleur.signal });
  } catch (e) {
    if (e.name === "AbortError") return null; // étape 0 best-effort : on passe à l'IA plutôt que de bloquer
    throw e;
  } finally {
    clearTimeout(idAbort);
  }
  if (!reponse.ok) return null; // jamais vu en pratique (même un SIRET inconnu renvoie 200) : best-effort

  const corps = await reponse.json().catch(() => null);
  const fiche = corps?.results?.[0];
  if (!fiche) return null;

  const telephones = parseChampJson(fiche.telephone) || [];
  const telephone = telephones[0]?.valeur ? formatTelephoneFr(telephones[0].valeur) : null;
  const email = fiche.adresse_courriel || null; // champ direct, PAS encodé en JSON (contrairement à telephone/adresse)
  if (!telephone && !email) return null;

  return {
    telephone,
    email,
    nom: fiche.nom || null,
    source: fiche.url_service_public || "https://lannuaire.service-public.gouv.fr",
  };
}
