import { useEffect, useState } from "react";
import { api } from "../api.js";

// Self-service, symétrique de DemandeLeads.jsx : au lieu d'un tirage
// aléatoire filtré (secteur/taille/territoire), l'agent choisit directement
// une vague précise déjà importée dans le CRM (ex. une liste achetée
// ciblée) et se l'attribue en entier en un clic (voir /api/lots/disponibles
// et /api/lots/:lot/sassigner côté serveur). Premier arrivé, premier servi :
// une fois prise, la vague disparaît de cette liste pour les autres.
// N'affiche rien s'il n'y a aucune vague encore disponible.
export default function VaguesDisponibles({ onMaj }) {
  const [vagues, setVagues] = useState(null);
  const [enCours, setEnCours] = useState(null);
  const [resultat, setResultat] = useState(null);
  const [erreur, setErreur] = useState(null);

  function charger() {
    api
      .listLotsDisponibles()
      .then(setVagues)
      .catch(() => {});
  }

  useEffect(charger, []);

  async function sAssigner(lot, total) {
    if (!window.confirm(`Vous attribuer les ${total} fiche${total > 1 ? "s" : ""} encore libres de la vague « ${lot} » ?`)) return;
    setEnCours(lot);
    setErreur(null);
    setResultat(null);
    try {
      const r = await api.sAssignerLot(lot);
      setResultat(r);
      charger();
      onMaj?.();
    } catch (e) {
      setErreur(e.message);
    } finally {
      setEnCours(null);
    }
  }

  if (!vagues || vagues.length === 0) return null;

  return (
    <div className="mb-4 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm px-4 py-3">
      <p className="text-sm font-medium text-slate-700 dark:text-slate-200">Vagues disponibles — attribuez-vous-en une</p>
      <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">
        Contrairement à « Demander des fiches » (tirage aléatoire), ici vous choisissez une vague déjà constituée et la prenez en entier.
      </p>
      <ul className="space-y-1.5">
        {vagues.map(({ lot, total }) => (
          <li key={lot} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-slate-700 dark:text-slate-200">
              {lot} <span className="text-slate-400 dark:text-slate-500">({total} fiche{total > 1 ? "s" : ""})</span>
            </span>
            <button
              type="button"
              onClick={() => sAssigner(lot, total)}
              disabled={enCours === lot}
              className="rounded-lg border border-marine-600 text-marine-700 dark:text-marine-300 hover:bg-marine-50 dark:hover:bg-marine-950/40 text-xs font-medium px-3 py-1 disabled:opacity-40"
            >
              {enCours === lot ? "Attribution…" : "Me l'attribuer"}
            </button>
          </li>
        ))}
      </ul>
      {resultat && (
        <p className="text-sm text-emerald-700 dark:text-emerald-400 mt-2">
          ✓ {resultat.nbAssignees} fiche{resultat.nbAssignees > 1 ? "s" : ""} de « {resultat.lot} » vous {resultat.nbAssignees > 1 ? "sont" : "est"} attribuée
          {resultat.nbAssignees > 1 ? "s" : ""}.
        </p>
      )}
      {erreur && <p className="text-sm text-red-600 dark:text-red-400 mt-1">{erreur}</p>}
    </div>
  );
}
