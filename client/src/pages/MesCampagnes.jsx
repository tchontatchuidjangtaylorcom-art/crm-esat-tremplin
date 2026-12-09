import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { formatDateHeure } from "../constants.js";

const LIBELLE_STATUT_CAMPAGNE = {
  en_cours: { label: "En cours", classe: "bg-emerald-100 text-emerald-800 border-emerald-300" },
  en_pause: { label: "En pause", classe: "bg-amber-100 text-amber-800 border-amber-300" },
  terminee: { label: "Terminée", classe: "bg-slate-100 text-slate-700 border-slate-300" },
  annulee: { label: "Annulée", classe: "bg-rose-100 text-rose-700 border-rose-300" },
};

const champInput =
  "mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 px-3 py-2 text-sm";

function BoutonAction({ onClick, children }) {
  return (
    <button type="button" onClick={onClick} className="rounded-lg border border-slate-300 dark:border-slate-600 text-xs px-2.5 py-1 hover:bg-slate-50 dark:hover:bg-slate-700">
      {children}
    </button>
  );
}

// « Mes campagnes » : self-service, accessible à TOUT compte (pas seulement
// aux managers, voir MonEquipe.jsx pour la version d'équipe) — envoyer un
// même modèle de mail à ses propres fiches assignées, sans attendre d'être
// promu manager. Le serveur cantonne automatiquement la cible aux fiches de
// ce compte (assigneA) — voir server/src/campagnes.js,
// filtreScopePourUtilisateur / GET /api/mes-campagnes. Demande du fondateur
// (2026-12-09).
export default function MesCampagnes() {
  const [campagnes, setCampagnes] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [etat, setEtat] = useState(null);
  const [statutsCiblables, setStatutsCiblables] = useState(null);
  const [statutsChoisis, setStatutsChoisis] = useState(null);
  const [nomCampagne, setNomCampagne] = useState("");
  const [objet, setObjet] = useState("");
  const [corps, setCorps] = useState("");
  const [formatOfficiel, setFormatOfficiel] = useState(true);
  const [apercu, setApercu] = useState(null);
  const [enCours, setEnCours] = useState(null);
  const [erreurComposeur, setErreurComposeur] = useState(null);
  const [infoCampagne, setInfoCampagne] = useState(null);

  function charger() {
    api
      .getMesCampagnes()
      .then((d) => {
        setCampagnes(d.campagnes);
        setEtat(d.etat);
        setStatutsCiblables(d.statutsCiblables);
        setStatutsChoisis((s) => s || d.statutsParDefaut);
      })
      .catch((e) => setErreur(e.message));
  }

  useEffect(charger, []);

  const cleStatuts = JSON.stringify(statutsChoisis);
  useEffect(() => {
    if (!statutsChoisis) return;
    const t = setTimeout(() => {
      api
        .apercuCampagne({ filtres: { statuts: statutsChoisis } })
        .then(setApercu)
        .catch(() => setApercu(null));
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleStatuts]);

  async function agir(cle, fn) {
    setEnCours(cle);
    setErreurComposeur(null);
    setInfoCampagne(null);
    try {
      await fn();
    } catch (e) {
      setErreurComposeur(e.message);
    } finally {
      setEnCours(null);
    }
  }

  const basculerStatut = (s) =>
    setStatutsChoisis((liste) => (liste.includes(s) ? liste.filter((x) => x !== s) : [...liste, s]));

  const pretACampagner = nomCampagne.trim() && objet.trim() && corps.trim() && apercu?.nombre > 0;

  return (
    <div className="min-h-screen p-4 sm:p-6 max-w-4xl mx-auto">
      <Link to="/" className="text-sm text-blue-600 hover:underline">
        &larr; Retour au tableau de bord
      </Link>
      <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100 mt-3">📨 Mes campagnes</h1>
      <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">
        Envoyez un même modèle de mail à vos propres fiches assignées — jamais celles d'un autre agent.
      </p>

      {erreur && (
        <p className="mb-4 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-sm px-3 py-2">{erreur}</p>
      )}

      {!erreur && (
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-4 mb-4 space-y-3">
          {etat && !etat.envoiConfigure && (
            <p className="rounded-lg bg-amber-50 text-amber-800 text-sm px-3 py-2">
              L'envoi d'e-mails n'est pas configuré : aucune campagne ne partira.
            </p>
          )}
          <div>
            <p className="text-xs text-slate-500 mb-1">Vos fiches à cibler (statut)</p>
            <div className="flex flex-wrap gap-1.5">
              {statutsCiblables &&
                statutsChoisis &&
                Object.entries(statutsCiblables).map(([cle, label]) => {
                  const actif = statutsChoisis.includes(cle);
                  return (
                    <button
                      key={cle}
                      type="button"
                      onClick={() => basculerStatut(cle)}
                      className={`rounded-full border px-2.5 py-0.5 text-xs ${
                        actif ? "bg-marine-700 text-white border-marine-700" : "border-slate-300 text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
            </div>
          </div>
          {apercu && (
            <div className="rounded-lg bg-marine-50 dark:bg-marine-950/30 border border-marine-200 dark:border-marine-900/50 px-3 py-2 text-sm">
              <strong className="text-marine-800 dark:text-marine-200">{apercu.nombre} fiche{apercu.nombre > 1 ? "s" : ""}</strong>{" "}
              parmi les vôtres recevront le mail
              {apercu.nombre > 0 && etat ? ` — environ ${apercu.joursEstimes} jour${apercu.joursEstimes > 1 ? "s" : ""} ouvré${apercu.joursEstimes > 1 ? "s" : ""} au rythme actuel` : ""}.
            </div>
          )}
          <input value={nomCampagne} onChange={(e) => setNomCampagne(e.target.value)} placeholder="Nom de la campagne" className={champInput} />
          <input value={objet} onChange={(e) => setObjet(e.target.value)} placeholder="Objet du mail" className={champInput} />
          <textarea value={corps} onChange={(e) => setCorps(e.target.value)} rows={8} placeholder="Texte du mail" className={`${champInput} resize-y`} />
          <p className="text-[11px] text-slate-400">
            Remplacés pour chaque entreprise : {"{{ENTREPRISE}}"} (nom), {"{{ANNEE}}"}, {"{{ANNEE_SUIVANTE}}"}, {"{{SIGNATURE}}"}.
          </p>
          <label className="flex items-start gap-2 text-sm text-slate-600 dark:text-slate-300">
            <input type="checkbox" checked={formatOfficiel} onChange={(e) => setFormatOfficiel(e.target.checked)} className="mt-1" />
            Mise en page officielle (bandeau du pôle + lien de désinscription)
          </label>
          {erreurComposeur && <p className="text-sm text-red-600 dark:text-red-400">{erreurComposeur}</p>}
          {infoCampagne && <p className="text-sm text-emerald-600 dark:text-emerald-400">{infoCampagne}</p>}
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              disabled={!objet.trim() || !corps.trim() || enCours}
              onClick={() =>
                agir("test", async () => {
                  const r = await api.testCampagne({ objet, corps, formatOfficiel, entrepriseId: apercu?.exemples?.[0]?.id });
                  setInfoCampagne(`Test envoyé à ${r.destinataire}.`);
                })
              }
              className="rounded-lg border border-marine-300 text-marine-800 dark:text-marine-200 text-sm px-3 py-2 disabled:opacity-40"
            >
              {enCours === "test" ? "Envoi…" : "M'envoyer un test"}
            </button>
            <button
              type="button"
              disabled={!pretACampagner || enCours}
              onClick={() => {
                if (
                  !window.confirm(
                    `Lancer « ${nomCampagne} » vers ${apercu.nombre} de vos fiches ?\n\nLes mails partiront progressivement, vous pourrez mettre en pause à tout moment.`
                  )
                )
                  return;
                agir("lancer", async () => {
                  await api.creerCampagne({ nom: nomCampagne, objet, corps, formatOfficiel, filtres: { statuts: statutsChoisis } });
                  setInfoCampagne(`Campagne « ${nomCampagne} » lancée.`);
                  setNomCampagne("");
                  charger();
                });
              }}
              className="rounded-lg bg-marine-700 hover:bg-marine-800 text-white text-sm font-semibold px-4 py-2 disabled:opacity-40"
            >
              {enCours === "lancer" ? "Lancement…" : `🚀 Lancer la campagne${apercu?.nombre ? ` (${apercu.nombre})` : ""}`}
            </button>
          </div>
        </div>
      )}

      {campagnes === null && !erreur && <p className="text-sm text-slate-400 dark:text-slate-500">Chargement…</p>}
      {campagnes && campagnes.length === 0 && (
        <p className="text-sm text-slate-400 dark:text-slate-500">Aucune campagne pour l'instant.</p>
      )}
      {campagnes && campagnes.length > 0 && (
        <div className="space-y-3">
          {campagnes.map((c) => {
            const s = LIBELLE_STATUT_CAMPAGNE[c.statut] || { label: c.statut, classe: "" };
            return (
              <div key={c.id} className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-4">
                <div className="flex flex-wrap items-center gap-2 justify-between">
                  <div className="min-w-0">
                    <span className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold mr-2 ${s.classe}`}>
                      {s.label}
                    </span>
                    <strong className="text-slate-800 dark:text-slate-100">{c.nom}</strong>
                    <span className="block text-xs text-slate-500 truncate">lancée le {formatDateHeure(c.dateCreation)}</span>
                  </div>
                  <div className="flex gap-2">
                    {c.statut === "en_cours" && (
                      <BoutonAction onClick={() => agir(c.id, async () => { await api.actionCampagne(c.id, "pause"); charger(); })}>
                        ⏸ Pause
                      </BoutonAction>
                    )}
                    {c.statut === "en_pause" && (
                      <BoutonAction onClick={() => agir(c.id, async () => { await api.actionCampagne(c.id, "reprendre"); charger(); })}>
                        ▶ Reprendre
                      </BoutonAction>
                    )}
                    {(c.statut === "en_cours" || c.statut === "en_pause") && (
                      <BoutonAction
                        onClick={() =>
                          window.confirm(`Annuler « ${c.nom} » ? Les ${c.restants} mails restants ne partiront pas.`) &&
                          agir(c.id, async () => {
                            await api.actionCampagne(c.id, "annuler");
                            charger();
                          })
                        }
                      >
                        ✕ Annuler
                      </BoutonAction>
                    )}
                  </div>
                </div>
                <p className="text-xs text-slate-500 mt-1.5">
                  <strong className="text-emerald-700">{c.envoyes} envoyés</strong> · {c.restants} restants · {c.erreurs} erreurs · {c.ignores} écartés · {c.total} au total
                </p>
                {c.motifPause && <p className="text-xs text-amber-700 mt-1">{c.motifPause}</p>}
                {c.derniersEnvois?.length > 0 && (
                  <details className="mt-2 text-xs text-slate-500">
                    <summary className="cursor-pointer">Derniers envois</summary>
                    <ul className="mt-1 space-y-0.5">
                      {c.derniersEnvois.map((e, i) => (
                        <li key={i}>
                          {formatDateHeure(e.date)} — {e.nom} ({e.email}) :{" "}
                          <span className={e.statut === "envoye" ? "text-emerald-700" : e.statut === "erreur" ? "text-red-600" : "text-slate-500"}>
                            {e.statut === "envoye" ? "envoyé" : e.statut === "erreur" ? `erreur — ${e.erreur}` : `écarté — ${e.erreur}`}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
