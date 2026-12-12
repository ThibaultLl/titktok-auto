# L'Audience du Roi

Jeu de jugement médiéval pour une diffusion verticale via TikTok LIVE Studio ou OBS. FastAPI reçoit les événements TikTok ou de simulation, une file asynchrone organise les audiences et Docker Model Runner produit des verdicts JSON en français. Si le modèle ne répond pas en quatre secondes, une sentence de secours est affichée.

## Démarrer

1. Dans Docker Desktop, ouvrez **Settings → AI**, activez **Docker Model Runner** et **GPU-backed inference** si votre GPU est pris en charge. Activez aussi **host-side TCP support** sur le port `12434` si vous voulez appeler le moteur depuis un processus hôte.
2. Copiez `.env.example` vers `.env`, puis remplacez `your_tiktok_username` par le pseudo TikTok du compte qui diffuse (sans `@`). Gardez `SIMULATION_MODE=true` pendant la mise au point.
3. Lancez `docker-compose up -d --build` à la racine du projet. Compose demande à Docker Model Runner de télécharger et lancer `ai/qwen2.5:0.5B-F16` automatiquement. Le modèle Qwen2.5 prend en charge le français; cette variante de 0,5 milliard de paramètres privilégie une empreinte et une latence réduites.
4. Ouvrez [http://localhost:8000](http://localhost:8000) pour l'écran de diffusion et [http://localhost:8000/admin](http://localhost:8000/admin) pour la régie de simulation.

Le conteneur app redémarre automatiquement. `docker-compose logs -f app` affiche ses journaux. Le modèle est géré et conservé par Docker Model Runner, en dehors du cycle de vie du conteneur app. Aucun jeton TikTok n'est demandé; TikTokLive se connecte au compte public par pseudo lorsque son LIVE est actif. Le client réessaie après une déconnexion, mais les événements ne peuvent pas être vérifiés tant qu'aucun LIVE public n'est diffusé.

## Interface 3D et musique

L'écran `/` est une scène **Three.js** générée dans le navigateur : place pavée, maisons à colombages, remparts, sapins, lanternes, estrade royale, Roi et villageois cubiques. Les panneaux de jeu sont superposés à la scène et s'actualisent avec les événements TikTok. Les assets 3D sont construits en géométrie légère, sans modèles ou images à télécharger au démarrage.

La piste `app/static/sounds/king-welcome.mp3` est jouée en boucle à l'ouverture, sans bouton. Si le navigateur bloque l'autoplay, la lecture démarre à la première interaction avec la page. Les bruitages optionnels `grace.mp3`, `cachot.mp3` et `revolt.mp3` dans le même dossier remplacent les effets synthétisés. Le navigateur doit autoriser WebGL et l'accélération graphique pour le meilleur rendu.

## Tester dans `/admin`

Le banquet royal s’ouvre tous les cinq cadeaux, quelle que soit leur valeur. La scène remercie le dernier donateur et lance une animation collective au palier. Le seuil peut être réglé avec `BANQUET_GIFT_GOAL` dans `.env`.

Pendant le LIVE, le premier défi du chat arrive au bout de 15 secondes, puis le suivant démarre 48 secondes après la fin du précédent. Lors de leur défi, `!poules` ouvre l’enclos ou `!tonneaux` lance les tonneaux dans la place. Un seul message suffit et ces deux événements démarrent aussi si le compte à rebours expire. Trois comptes distincts peuvent lancer une parade avec `!parade` ou libérer le prisonnier avec `!liberte`. Le vote `!or` ou `!nuit` change l’éclairage de la place pendant 25 secondes. Chaque défi dure au plus 22 secondes et les commandes de défi n’ajoutent aucune requête à la file. La régie permet de démarrer un défi pour le tester hors LIVE.

Ajoutez un sujet pour déclencher un jugement, ajoutez des likes pour faire avancer la jauge, ou envoyez une Rose, un Donut ou une Galaxie. Une Galaxie déclenche la chute du roi et donne la couronne au donateur pendant trois minutes. Pour les autres cadeaux, moins de 30 pièces donne une audience prioritaire. À partir de 30 pièces, le donateur est anobli.

Écrivez `!garde` ou demandez à devenir garde dans votre requête. Si le roi accepte, votre personnage prend l’un des deux postes derrière lui. Une fois les deux postes occupés, le nouveau garde remplace celui nommé le plus anciennement.

Réclamer la couronne ou annoncer qu’on va détrôner le roi dans le chat mène directement au cachot. Le roi rappelle à voix haute qu’il fallait envoyer une Galaxie.

Une audience ordinaire reçoit la grâce avec une probabilité de 35 %. Après quatre refus consécutifs, la prochaine audience ordinaire est graciée. Les cadeaux qui anoblissent gardent leur effet garanti. Les points des cadeaux s'additionnent par compte pour modifier les lois. Après 30 points par défaut, écrivez `loi 1 : ton texte` ou `loi 2 : ton texte` dans le chat. Adopter une loi (5 à 72 caractères) dépense les points requis. Les lois et les crédits sont conservés jusqu'au redémarrage du jeu.

Pour désactiver le panneau, définissez `SIMULATION_MODE=false` dans `.env`, puis redémarrez `docker-compose up -d`. La route `/api/simulate` renverra alors une erreur 403.

## Configuration

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `TIKTOK_USERNAME` | vide | Pseudo du compte TikTok LIVE |
| `SIMULATION_MODE` | `true` | Autorise les actions depuis `/admin` |
| `LIKE_GOAL` | `500` | Nombre de likes par cycle de révolte |
| `QUEUE_MAX_SIZE` | `300` | Nombre maximal de sujets en attente |
| `MODEL_ARTIFACT` | `ai/qwen2.5:0.5B-F16` | Modèle Docker Model Runner défini et provisionné par Compose |

La file des audiences est enregistrée dans le volume Docker `audience-data`. Un redémarrage conserve les requêtes en attente et remet en file celle qui n’a pas terminé son audience. Six sujets au maximum sont représentés à l’écran, tandis que le compteur affiche toute la file.

Après modification de `.env`, relancez `docker-compose up -d`. Le premier téléchargement du modèle demande un accès Internet. Les événements WebSocket sont servis sur `/ws`.

## OBS Studio

- Créez une scène verticale en **1080 × 1920**, 30 FPS.
- Ajoutez une source **Navigateur** avec `http://localhost:8000`, largeur `1080`, hauteur `1920`.
- Activez le son navigateur dans les propriétés OBS. La piste démarre automatiquement si OBS autorise la lecture automatique; sinon un premier clic dans l'aperçu de la source la lancera.
- Pour laisser la scène s'ouvrir en direct, cochez « Actualiser le navigateur quand la scène devient active » ou chargez la page avant le live.

## TikTok LIVE Studio

Utilisez une **source navigateur / URL** au lieu de capturer la fenêtre Opera. Réglez-la sur `http://localhost:8000`, largeur **1080**, hauteur **1920**, puis ajustez-la pour couvrir la zone verticale entière. Cette page a un format natif 9:16 : la source navigateur la rend directement à la résolution de diffusion et évite le rééchantillonnage de la petite page centrée dans la fenêtre Opera. Activez l'audio de la source navigateur si LIVE Studio propose ce réglage.

La pastille en haut de la scène affiche l'état réel du connecteur TikTok. « TikTok non configuré » signifie que `TIKTOK_USERNAME` n'est pas renseigné; les messages, likes et cadeaux ne sont alors pas transmis au jeu. Le connecteur surveille maintenant sa tâche réseau et tente de se reconnecter après une déconnexion.

Les polices DM Sans et Roboto Slab viennent de Google Fonts; sans accès réseau, les polices système prennent le relais. Les décors et personnages sont construits dans Three.js. Des assets personnalisés se placent dans `app/static/assets/`; la musique de fond et les bruitages MP3 se placent dans `app/static/sounds/`.
