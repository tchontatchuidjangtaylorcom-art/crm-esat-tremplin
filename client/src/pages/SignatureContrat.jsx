import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api.js";
import { BoutonThemeVitrine } from "../components/vitrine/ThemeVitrine.jsx";
import PadSignature from "../components/PadSignature.jsx";

// Page publique de signature électronique (/signer-contrat?j=<jeton>, voir
// server/src/contratsSignature.js) — ouverte depuis le lien reçu par e-mail,
// sans connexion. Parcours : lecture du contrat -> réception d'un code par
// e-mail -> signature manuscrite + consentement -> confirmation.
export default function SignatureContrat() {
  const [params] = useSearchParams();
  const jeton = params.get("j") || "";

  const [contrat, setContrat] = useState(null);
  const [erreurChargement, setErreurChargement] = useState(null);
  const [etape, setEtape] = useState("lecture"); // lecture | code | termine
  const [envoiCode, setEnvoiCode] = useState(false);
  const [codeEnvoyeA, setCodeEnvoyeA] = useState(null);

  const [code, setCode] = useState("");
  const [nomSaisi, setNomSaisi] = useState("");
  const [accepte, setAccepte] = useState(false);
  const [signaturePng, setSignaturePng] = useState(null);
  const [envoiSignature, setEnvoiSignature] = useState(false);
  const [erreur, setErreur] = useState(null);

  useEffect(() => {
    document.title = "Signer le contrat — Pôle OETH / AGEFIPH";
    if (!jeton) {
      setErreurChargement("Lien de signature invalide : il manque le jeton dans l'adresse.");
      return;
    }
    api
      .ouvrirSignaturePublique(jeton)
      .then(setContrat)
      .catch((e) => setErreurChargement(e.message));
  }, [jeton]);

  async function demanderCode() {
    setEnvoiCode(true);
    setErreur(null);
    try {
      const r = await api.envoyerCodeSignaturePublique(jeton);
      setCodeEnvoyeA(r.emailMasque);
      setEtape("code");
    } catch (e) {
      setErreur(e.message);
    } finally {
      setEnvoiCode(false);
    }
  }

  async function valider(ev) {
    ev.preventDefault();
    if (!accepte) return setErreur("Cochez la case « J'ai lu et j'accepte ».");
    if (nomSaisi.trim().length < 3) return setErreur("Saisissez votre nom complet.");
    if (!signaturePng) return setErreur("Tracez votre signature dans le cadre prévu.");
    if (!/^\d{6}$/.test(code.trim())) return setErreur("Saisissez le code à 6 chiffres reçu par e-mail.");
    setEnvoiSignature(true);
    setErreur(null);
    try {
      await api.signerSignaturePublique(jeton, { code: code.trim(), nomSaisi: nomSaisi.trim(), signaturePng, accepte: true });
      setEtape("termine");
    } catch (e) {
      setErreur(e.message);
    } finally {
      setEnvoiSignature(false);
    }
  }

  const dejaTraite = contrat && ["signe", "contresigne", "annule"].includes(contrat.statut) && etape !== "termine";

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-black text-slate-900 dark:text-white">
      <header className="max-w-3xl mx-auto px-4 sm:px-6 py-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <img src="/logo-oeth.png" alt="Logo Pôle OETH" width="40" height="40" className="w-10 h-10 rounded-full" />
          <div>
            <p className="font-bold leading-tight">Pôle OETH / AGEFIPH</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">Signature électronique de contrat</p>
          </div>
        </div>
        <BoutonThemeVitrine />
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 pb-16">
        <div className="bg-white dark:bg-marine-950 border border-slate-900/10 dark:border-white/10 rounded-2xl shadow-xl overflow-hidden">
          <div className="flex h-1">
            <span className="flex-1 bg-marine-500" />
            <span className="flex-1 bg-white" />
            <span className="flex-1 bg-red-500" />
          </div>

          <div className="px-5 sm:px-8 pt-7 pb-8">
            {erreurChargement && (
              <p className="rounded-xl border border-red-300/50 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-sm px-4 py-3">
                {erreurChargement}
              </p>
            )}
            {!contrat && !erreurChargement && <p className="text-sm text-slate-500 dark:text-slate-400">Chargement…</p>}

            {contrat && etape === "termine" ? (
              <div className="text-center py-6">
                <div className="w-14 h-14 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto text-2xl">
                  ✓
                </div>
                <p className="text-xl font-semibold mt-4">Merci, votre signature est enregistrée</p>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
                  Vous recevrez votre exemplaire définitif en PDF par e-mail dès que le contrat aura été contresigné.
                </p>
              </div>
            ) : dejaTraite ? (
              <div className="text-center py-6">
                <p className="text-xl font-semibold">
                  {contrat.statut === "annule" ? "Ce contrat a été annulé" : "Ce contrat a déjà été signé"}
                </p>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
                  {contrat.statut === "annule"
                    ? "Contactez votre interlocuteur si vous pensez qu'il s'agit d'une erreur."
                    : "Aucune action supplémentaire n'est nécessaire de votre côté."}
                </p>
              </div>
            ) : (
              contrat && (
                <>
                  <p className="text-xs font-semibold uppercase tracking-wide text-marine-600 dark:text-marine-300">{contrat.numero}</p>
                  <h1 className="text-2xl sm:text-3xl font-bold mt-1">{contrat.titre}</h1>
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
                    Bonjour {contrat.signataireNom}, merci de lire attentivement ce document avant de le signer.
                  </p>

                  <div className="mt-6 max-h-80 overflow-y-auto rounded-xl border border-slate-900/10 dark:border-white/10 bg-slate-900/5 dark:bg-white/5 px-4 py-4 text-sm whitespace-pre-wrap leading-relaxed">
                    {contrat.corps}
                  </div>

                  {etape === "lecture" ? (
                    <div className="mt-6">
                      {erreur && <p className="text-sm text-red-600 dark:text-red-400 mb-3">{erreur}</p>}
                      <button
                        type="button"
                        onClick={demanderCode}
                        disabled={envoiCode}
                        className="w-full rounded-xl bg-marine-700 hover:bg-marine-800 text-white text-sm font-bold py-3.5 transition disabled:opacity-40"
                      >
                        {envoiCode ? "Envoi du code…" : "J'ai lu le contrat, recevoir mon code de signature"}
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={valider} className="mt-6 space-y-4">
                      <p className="text-sm text-slate-600 dark:text-slate-300">
                        Un code à 6 chiffres vient d'être envoyé à {codeEnvoyeA || "votre adresse e-mail"}.
                      </p>

                      <div>
                        <label className="block text-sm font-semibold mb-1" htmlFor="code">Code reçu par e-mail</label>
                        <input
                          id="code"
                          inputMode="numeric"
                          maxLength={6}
                          value={code}
                          onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                          placeholder="123456"
                          className="w-full rounded-xl border border-slate-900/10 dark:border-white/10 bg-slate-900/5 dark:bg-white/5 px-4 py-3 text-sm tracking-widest focus:outline-none focus:ring-2 focus:ring-marine-400"
                        />
                        <button type="button" onClick={demanderCode} disabled={envoiCode} className="text-xs font-semibold text-marine-600 dark:text-marine-300 hover:underline mt-1 disabled:opacity-40">
                          Je n'ai pas reçu de code, renvoyer
                        </button>
                      </div>

                      <div>
                        <label className="block text-sm font-semibold mb-1" htmlFor="nomSaisi">Votre nom complet</label>
                        <input
                          id="nomSaisi"
                          value={nomSaisi}
                          onChange={(e) => setNomSaisi(e.target.value)}
                          placeholder="Prénom NOM"
                          className="w-full rounded-xl border border-slate-900/10 dark:border-white/10 bg-slate-900/5 dark:bg-white/5 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-marine-400"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-semibold mb-1">Votre signature</label>
                        <PadSignature onChange={setSignaturePng} />
                      </div>

                      <label className="flex items-start gap-2 text-sm">
                        <input type="checkbox" checked={accepte} onChange={(e) => setAccepte(e.target.checked)} className="mt-0.5" />
                        <span>J'ai lu et j'accepte les termes de ce contrat, et je le signe électroniquement en toute connaissance de cause.</span>
                      </label>

                      {erreur && <p className="text-sm text-red-600 dark:text-red-400">{erreur}</p>}
                      <button
                        type="submit"
                        disabled={envoiSignature}
                        className="w-full rounded-xl bg-marine-700 hover:bg-marine-800 text-white text-sm font-bold py-3.5 transition disabled:opacity-40"
                      >
                        {envoiSignature ? "Enregistrement…" : "Valider ma signature"}
                      </button>
                    </form>
                  )}
                </>
              )
            )}
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-slate-500 dark:text-slate-400">
          {contrat?.emetteurPied || "Le Pôle OETH / AGEFIPH"} ne vous demandera jamais de mot de passe ni de coordonnées bancaires.
        </p>
      </main>
    </div>
  );
}
