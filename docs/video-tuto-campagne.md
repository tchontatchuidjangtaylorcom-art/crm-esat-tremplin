# Vidéo tuto — Lancer une campagne de mails

Préparé par la session « 1 mail » pour la session qui fera l'enregistrement
(voix + curseur qui pointe), une fois le créneau « travail lourd » libéré par
Capi. Ne pas enregistrer avec un vrai compte : utiliser le compte de
démonstration ci-dessous, qui n'a accès qu'à des fiches fictives.

## Compte de démonstration (local, `server/data/db.json`)

- Email : `demo.agent@exemple.test`
- Mot de passe : `DemoVideo2026!`
- Rôle : agent (sans équipe) — voit exactement 8 fiches fictives, toutes
  préfixées « Démo » / « Exemple » / « Test », avec des emails en `.test`
  (jamais de vraie entreprise, jamais de vraie adresse).
- Statuts déjà répartis sur ces 8 fiches : 3× Nouveau, 1× NRP 1, 1× NRP 2,
  1× À relancer, 1× PDN, 1× Numéro invalide — de quoi montrer le filtre par
  statut sans avoir à créer de données à la volée pendant l'enregistrement.

Lancer le serveur en local (`npm run dev` ou équivalent), se connecter avec ce
compte, espace « OETH / AGEFIPH ».

## Séquence de clics (avec le curseur qui pointe à chaque étape)

1. Pointer le bouton « 📨 Campagne » en haut de l'écran (à côté de
   « 📬 Boîte mail ») → cliquer.
2. Pointer les étiquettes de statut (« Nouveau », « NRP 1», « NRP 2»,
   « À relancer », « PDN », « Numéro invalide » — déjà cochées par défaut) →
   montrer l'encart bleu qui affiche le nombre de fiches concernées et le
   délai estimé.
3. Pointer le champ « Nom de la campagne » → taper un nom d'exemple.
4. Pointer le champ « Objet du mail » → taper un objet d'exemple.
5. Pointer la grande zone de texte → écrire un court message d'exemple,
   montrer les mots magiques `{{ENTREPRISE}}`, `{{ANNEE}}`,
   `{{ANNEE_SUIVANTE}}`, `{{SIGNATURE}}`.
6. Pointer la case « Mise en page officielle » (laissée cochée).
7. Pointer « M'envoyer un test » → cliquer, montrer le message de
   confirmation.
8. Pointer le bouton bleu « 🚀 Lancer la campagne (N) » → cliquer → pointer le
   bouton OK de la fenêtre de confirmation.
9. Pointer la carte de campagne qui apparaît en dessous (envoyés / restants /
   erreurs) et les boutons Pause / Reprendre / Annuler.

## Texte de narration (à lire tel quel, ou à faire dire par la voix)

« Pour lancer une campagne de mails à vos propres fiches, cliquez en haut sur
le bouton "📨 Campagne", à côté de "📬 Boîte mail".

Première étape : choisissez quelles fiches cibler. Cliquez sur les
étiquettes comme "Nouveau", "NRP 1", "NRP 2" pour les activer ou les
désactiver — le nombre de fiches concernées s'affiche juste en dessous, en
bleu, avec une estimation du temps d'envoi.

Ensuite, donnez un nom à votre campagne — c'est juste pour vous, le client ne
le voit jamais.

Remplissez "Objet du mail" : c'est ce que le client verra comme titre dans sa
boîte de réception.

Puis écrivez le texte du mail dans la grande zone en dessous. Vous pouvez
utiliser des mots magiques qui se remplacent automatiquement pour chaque
entreprise : accolades ENTREPRISE pour son nom, accolades ANNEE et ANNEE
SUIVANTE pour les dates, et accolades SIGNATURE pour votre signature.

Laissez cochée la case "Mise en page officielle" : ça ajoute le bandeau du
pôle et le lien de désinscription obligatoire.

Avant de tout envoyer, cliquez sur "M'envoyer un test" — vous recevrez le
mail sur votre propre adresse pour vérifier que tout est bon.

Une fois satisfait, cliquez sur le gros bouton bleu "Lancer la campagne". Une
fenêtre vous demande de confirmer : cliquez sur OK.

Les mails partent progressivement, pas tous d'un coup. En dessous, votre
campagne apparaît avec son statut : envoyés, restants, erreurs. Vous pouvez
la mettre en pause, la reprendre, ou l'annuler à tout moment avec les
boutons à droite. »
