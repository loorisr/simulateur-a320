# Simulateur de cockpit A320 web : plan détaillé

**Périmètre :** vol IFR et pilote automatique (AP + A/THR) dans un navigateur.
**Hors périmètre (pour l'instant) :** pannes, systèmes détaillés (hydraulique, électrique, carburant), cockpit 3D complet, multijoueur.

---

## 1. Objectifs

- Pouvoir réaliser un vol complet en IFR : départ, montée, croisière, descente, approche ILS et atterrissage.
- Piloter l'avion via le FCU (pilote automatique) et le MCDU (plan de vol), en lisant le PFD, le ND et le FMA.
- Avoir un comportement crédible de l'A320, sans viser une certification de type simulateur pro.
- Tout faire tourner dans un navigateur récent (Chrome, Edge, Firefox), sans installation.

---

## 2. Architecture générale

```
┌──────────────────────────────────────────────────────────────┐
│                         NAVIGATEUR                           │
│                                                              │
│  ┌──────────────── Web Worker (boucle 60 Hz) ─────────────┐  │
│  │  Modèle de vol  →  Capteurs (ADIRS)  →  Radionav        │  │
│  │        ↑                                    ↓           │  │
│  │  Commandes ←  AP / FD  ←  FMGC (guidage)  ← Plan de vol │  │
│  │        ↑          ↑                                     │  │
│  │      A/THR ───────┘                                     │  │
│  └───────────────────────┬────────────────────────────────┘  │
│                          │  Bus de variables (état partagé)   │
│  ┌───────────────────────┴────────────────────────────────┐  │
│  │  Thread principal : rendu UI                            │  │
│  │  PFD + FMA │ ND │ FCU │ MCDU │ Vue extérieure │ Entrées  │  │
│  └────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────┘
```

### Principes

- **Simulation séparée du rendu** : la physique et la logique tournent à fréquence fixe dans un Web Worker ; l'interface lit l'état et l'affiche à la fréquence de l'écran.
- **Bus de variables** : un objet d'état unique et typé (ex. `ias_kt`, `alt_ft`, `ap1_engaged`, `fma_lateral_active`). Chaque module lit et écrit des variables précises. C'est le même principe que les « SimVars » des simulateurs du commerce, et cela facilite le débogage et un futur matériel physique.
- **Modules indépendants et testables** : chaque système a des entrées et des sorties claires, et peut être testé hors navigateur.

---

## 3. Choix techniques

| Domaine | Choix proposé | Alternative |
|---|---|---|
| Langage | TypeScript | JavaScript |
| Outil de build | Vite | Webpack |
| Interface | React (ou Preact) | Solid, Svelte |
| Écrans (PFD, ND, FMA) | SVG | Canvas 2D si perfs insuffisantes |
| Modèle de vol | Modèle simplifié maison (phase 1) | JSBSim en WebAssembly (phase avancée) |
| Vue extérieure | CesiumJS (globe, relief) | Three.js, ou pas de vue au début |
| Données nav | OurAirports (CSV gratuits) | Navigraph (payant, SID/STAR/approches) |
| Entrées | Clavier + API Gamepad | WebSerial / WebSocket pour un FCU physique |
| Tests | Vitest | Jest |
| Stockage local | IndexedDB (données nav, plans de vol) | localStorage pour les réglages |

---

## 4. Modules à développer

### 4.1 Boucle de simulation

- Pas de temps fixe (ex. 1/60 s) avec accumulateur pour rester stable même si l'onglet ralentit.
- Fonctions pause, accélération du temps (x2, x4) et repositionnement (piste, en approche finale).
- Ordre d'exécution à chaque pas : entrées → AP/A/THR → modèle de vol → capteurs → radionav → FMGC.

### 4.2 Modèle de vol

**Version simplifiée (phase 1)**
- Avion « point matériel » avec : portance, traînée, poussée, poids.
- Dynamique en tangage et en roulis du premier ordre (réponse amortie aux commandes).
- Atmosphère standard ISA : température, pression et densité selon l'altitude.
- Conversions de vitesse : IAS, TAS, Mach et vitesse sol (avec vent).
- Configurations : volets (0, 1, 2, 3, FULL), train sorti/rentré, aérofreins.
- Moteurs : N1 qui suit la commande de poussée avec un temps de réponse réaliste.
- Sol : roulage, freinage, décollage et toucher simplifiés.

**Version avancée (plus tard)**
- JSBSim compilé en WebAssembly avec un modèle de type A320.
- Loi de pilotage « Normal Law » simplifiée : le manche commande un facteur de charge et un taux de roulis, avec protections (assiette, inclinaison, vitesse).

### 4.3 Capteurs (ADIRS simplifié)

- Fournit aux écrans : IAS, Mach, altitude, vitesse verticale, assiette, inclinaison, cap magnétique, position.
- Déclinaison magnétique (modèle WMM ou table simplifiée) pour passer du cap vrai au cap magnétique.
- Calage altimétrique : STD / QNH.

### 4.4 Radionavigation

- **VOR** : radial courant, déviation par rapport à une route sélectée, indication TO/FROM, portée selon l'altitude.
- **DME** : distance oblique vers la balise.
- **ILS** : déviation localizer et glide en « points », avec la géométrie réelle de l'antenne (axe de piste, pente, distance du seuil).
- **Marker** (optionnel) : OM, MM.
- Accord des fréquences : automatique par le FMGC, ou manuel via la page RAD NAV du MCDU.

### 4.5 Base de données de navigation

- Import des CSV OurAirports : aéroports, pistes, navaids (VOR, DME, NDB, ILS).
- Points tournants (waypoints) : source à choisir (Navigraph, ou saisie manuelle de coordonnées au début).
- Recherche rapide par identifiant (ex. LFPG, PGS, ILS 27R).
- Mise en cache dans IndexedDB.
- **Limite connue** : sans Navigraph, pas de SID/STAR/approches officielles. Contournement : saisie manuelle de points, ou approche « directe » sur l'ILS.

### 4.6 FMGC (gestion du vol et guidage)

**Plan de vol**
- Liste de legs : origine, waypoints, destination, piste d'arrivée.
- Discontinuités, « DIRECT TO », suppression et insertion de points.
- Prédictions simples : distance restante, heure estimée, altitude prévue à chaque point.

**Guidage latéral**
- Calcul de la route à suivre (grand cercle) entre deux points.
- Écart latéral (cross-track) et erreur de route → consigne d'inclinaison.
- Anticipation des virages (séquencement des points avant de les survoler).

**Guidage vertical (simplifié)**
- Altitude de croisière, contraintes d'altitude éventuelles.
- Point de début de descente (T/D) calculé avec une pente fixe (ex. 3°) pour commencer.
- Vitesses managées : vitesse de montée, croisière (Mach), descente, approche (VAPP).

**Gestion des phases de vol**
- Phases : PREFLIGHT → TAKEOFF → CLIMB → CRUISE → DESCENT → APPROACH → GO AROUND → DONE.
- Transitions automatiques (ex. passage en DESCENT au T/D, en APPROACH à l'activation de l'approche).

### 4.7 Pilote automatique et directeur de vol (AP / FD)

**Modes latéraux**

| Mode | Fonction | Armement / engagement |
|---|---|---|
| HDG | Suit le cap sélecté au FCU | Bouton HDG tiré |
| TRK | Suit la route sélectée | Bouton HDG-TRK / V/S-FPA |
| NAV | Suit le plan de vol | Bouton HDG poussé (armé si loin de la route) |
| LOC* / LOC | Capture puis tient l'axe ILS | Bouton LOC ou APPR |
| RWY / RWY TRK | Tenue d'axe au décollage | Automatique |
| GA TRK | Remise des gaz | Manettes en TOGA |

**Modes verticaux**

| Mode | Fonction |
|---|---|
| SRS | Tenue de vitesse au décollage et en remise des gaz |
| CLB / DES | Montée / descente managée (profil du FMGC) |
| OP CLB / OP DES | Montée / descente ouverte vers l'altitude du FCU |
| V/S / FPA | Vitesse verticale ou pente sélectée |
| ALT* / ALT | Capture puis tenue de l'altitude |
| ALT CST* / ALT CST | Capture d'une contrainte d'altitude du plan de vol |
| G/S* / G/S | Capture puis tenue du glide |
| LAND / FLARE / ROLL OUT | Phases finales d'atterrissage automatique (optionnel) |

**Logique à coder**
- **Machine à états** pour chaque axe (latéral, vertical), avec modes « armés » et « actifs ».
- **Conditions de transition** (ex. ALT* s'engage quand l'écart d'altitude devient inférieur à un seuil dépendant de la vitesse verticale).
- **Lois de commande** : pour chaque mode, un calcul de consigne (inclinaison cible, assiette ou facteur de charge cible) via des régulateurs PID réglés.
- **Engagement / désengagement** de AP1, AP2, FD, avec alarmes sonores et visuelles (« AP OFF »).
- **Barres de directeur de vol** sur le PFD, calculées même quand l'AP est désengagé.

### 4.8 Auto-poussée (A/THR)

| Mode | Fonction |
|---|---|
| SPEED / MACH | Ajuste la poussée pour tenir la vitesse cible |
| THR CLB | Poussée de montée fixe (la vitesse est tenue par le tangage) |
| THR IDLE | Ralenti en descente |
| THR LVR | Poussée suit la manette (mode manuel) |
| MAN TOGA / MAN FLX | Poussée de décollage, hors A/THR |
| ALPHA FLOOR | Protection : poussée TOGA automatique à forte incidence (optionnel) |

- Logique des crans de manette : IDLE, CL, FLX/MCT, TOGA. L'A/THR est actif entre IDLE et CL.
- Couplage avec les modes verticaux (ex. en OP CLB, l'A/THR passe en THR CLB et l'assiette tient la vitesse).
- Vitesse cible : sélectée (bouton tiré) ou managée (bouton poussé, vient du FMGC).

### 4.9 Écrans

**PFD (Primary Flight Display)**
- Horizon artificiel : assiette, inclinaison, échelle de roulis, maquette avion.
- Bande de vitesse : vitesse actuelle, tendance, vitesse cible (triangle bleu ou magenta), VLS, VMAX, F, S.
- Bande d'altitude : altitude actuelle, altitude cible, calage altimétrique.
- Variomètre.
- Bande de cap en bas.
- Déviations LOC et G/S en approche.
- Barres de directeur de vol.

**FMA (en haut du PFD)**
- 5 colonnes : A/THR, vertical, latéral, capacité d'approche, état AP/FD/A/THR.
- Modes actifs en vert, armés en bleu (ou magenta pour les contraintes).
- Encadrement temporaire du mode qui vient de changer (10 s).

**ND (Navigation Display)**
- Modes ROSE (VOR, ILS, NAV), ARC et PLAN.
- Échelles : 10, 20, 40, 80, 160, 320 NM.
- Affichage : route du plan de vol, waypoints, aéroports, navaids, avion, vent, vitesse sol et TAS.
- Pseudo-points : T/D, T/C, niveau de décélération.

**MCDU (pages minimales)**
- INIT A : départ, arrivée, numéro de vol, niveau de croisière.
- F-PLN : affichage et édition du plan de vol.
- DIR TO.
- PERF : pages de décollage (V1, VR, V2, FLX) et d'approche (QNH, VAPP).
- RAD NAV : fréquences VOR et ILS.
- PROG : position et prédictions.
- Clavier cliquable + saisie au clavier de l'ordinateur.

**FCU (Flight Control Unit)**
- Fenêtres SPD/MACH, HDG/TRK, ALT, V/S/FPA.
- Boutons rotatifs : rotation (molette ou glisser), pousser (managé), tirer (sélecté).
- Boutons AP1, AP2, A/THR, LOC, APPR, EXPED (optionnel).
- Panneau EFIS : calage altimétrique, mode et échelle du ND, FD, LS.

### 4.10 Entrées utilisateur

- Souris/tactile pour le FCU, le MCDU et les panneaux (pousser/tirer = clic gauche / clic droit, ou appui court / long).
- Raccourcis clavier configurables (manettes, AP disconnect, volets, train).
- Joystick et manette des gaz via l'API Gamepad, avec écran de calibration et d'affectation des axes.
- Plus tard : FCU physique (Arduino) via WebSerial.

### 4.11 Vue extérieure (optionnelle)

- CesiumJS : relief et imagerie satellite, caméra synchronisée sur la position et l'attitude de l'avion.
- Mode « instruments seuls » pour le vol IFR pur (plus léger).
- Météo visuelle simple : couche nuageuse, visibilité réduite.

### 4.12 Météo et environnement

- Vent par couches d'altitude (direction, force).
- QNH et température au sol.
- Turbulences légères (optionnel).

### 4.13 Son et alarmes

- Alarme AP OFF (« cavalry charge »), A/THR OFF.
- Annonces de hauteur radio en approche (optionnel).
- Bruit moteur selon N1 (optionnel).
- **À faire soi-même** : enregistrer ou synthétiser ses propres sons, ne pas reprendre des sons extraits de simulateurs commerciaux.

---

## 5. Organisation du code

```
/src
  /core
    simLoop.ts           Boucle à pas fixe
    bus.ts               Bus de variables typé
    units.ts             Conversions (kt, ft, NM, deg/rad)
    geo.ts               Calculs géodésiques (distance, relèvement, grand cercle)
  /sim
    atmosphere.ts        Modèle ISA
    flightModel.ts       Dynamique de vol
    engines.ts           Moteurs (N1, poussée)
    adirs.ts             Capteurs
    radionav.ts          VOR, DME, ILS
    weather.ts           Vent, QNH
  /fmgc
    flightPlan.ts        Structure et édition du plan de vol
    lateralGuidance.ts   Suivi de route
    verticalGuidance.ts  Profil, T/D
    flightPhase.ts       Phases de vol
    performance.ts       Vitesses (VLS, F, S, VAPP)
  /autoflight
    lateralModes.ts      Machine à états latérale
    verticalModes.ts     Machine à états verticale
    autothrust.ts        A/THR
    controlLaws.ts       PID et lois de commande
    fma.ts               Calcul de l'affichage FMA
  /navdata
    importer.ts          Import CSV OurAirports
    database.ts          Recherche et cache IndexedDB
  /ui
    /pfd  /nd  /fcu  /mcdu  /efis  /outside
  /input
    keyboard.ts  gamepad.ts  bindings.ts
  /worker
    sim.worker.ts        Point d'entrée du Web Worker
/tests
/public/navdata
```

---

## 6. Feuille de route

### Phase 0 : fondations (1 à 2 semaines)
- Projet Vite + TypeScript + React.
- Boucle de simulation dans un Web Worker et bus de variables.
- Outils géodésiques et conversions d'unités, avec tests unitaires.
- Panneau de débogage affichant toutes les variables du bus.

**Critère de fin :** une variable modifiée dans le worker s'affiche en temps réel dans l'UI.

### Phase 1 : voler à la main (2 à 3 semaines)
- Atmosphère ISA et modèle de vol simplifié.
- PFD sans FMA (horizon, vitesse, altitude, cap, variomètre).
- Commandes clavier et manette.
- Position de départ en vol, puis au sol en bout de piste.

**Critère de fin :** décoller, monter, virer et tenir un palier à la main en regardant le PFD.

### Phase 2 : pilote automatique de base (3 à 4 semaines)
- FCU interactif.
- Modes HDG, ALT*, ALT, V/S, OP CLB, OP DES.
- A/THR : SPEED, THR CLB, THR IDLE.
- FMA complet pour ces modes.
- Barres de directeur de vol, désengagement de l'AP avec alarme.

**Critère de fin :** monter au FL100, virer au cap 270 et redescendre, uniquement via le FCU.

### Phase 3 : navigation (3 à 4 semaines)
- Import des données OurAirports.
- ND en modes ROSE et ARC.
- Radionav VOR/DME.
- MCDU : INIT A, F-PLN, DIR TO.
- Mode NAV (suivi du plan de vol) et séquencement des points.

**Critère de fin :** suivre automatiquement un plan de vol saisi au MCDU entre deux aéroports.

### Phase 4 : approche ILS (2 à 3 semaines)
- Radionav ILS (localizer et glide).
- Modes LOC*, LOC, G/S*, G/S, bouton APPR.
- Déviations sur le PFD, mode ROSE ILS sur le ND.
- MCDU : RAD NAV, PERF APPR.
- Volets, train, vitesses de configuration (F, S, VAPP).

**Critère de fin :** approche ILS couplée jusqu'à 200 ft, puis atterrissage manuel.

### Phase 5 : vol complet managé (3 à 5 semaines)
- Modes CLB et DES managés, calcul du T/D.
- Phases de vol automatiques.
- Vitesses managées.
- Décollage : SRS, RWY, crans FLX/TOGA.
- Remise des gaz (GA).
- MCDU : PERF TAKEOFF, PROG.

**Critère de fin :** vol complet de la piste à la piste, AP engagé après le décollage.

### Phase 6 : finitions (en continu)
- Vue extérieure CesiumJS.
- Vent, météo simple.
- Sons et alarmes.
- Sauvegarde et chargement de plans de vol.
- Écran de réglages (affectation des commandes, unités).
- Optionnel : atterrissage automatique (LAND, FLARE, ROLL OUT), JSBSim, matériel physique.

**Durée totale indicative :** 4 à 6 mois en solo, à temps partiel.

---

## 7. Tests et validation

- **Tests unitaires** : géodésie, ISA, conversions, transitions de modes (ex. « en V/S, quand l'écart d'altitude est faible, ALT* s'engage »).
- **Scénarios automatisés** : lancer la simulation sans UI, avec un script (« engager HDG 090, attendre 60 s, vérifier que le cap est entre 088 et 092 »).
- **Enregistreur de vol** : sauvegarde des variables du bus à chaque seconde, export CSV pour tracer les courbes et régler les PID.
- **Comparaison visuelle** : comparer le comportement à des vidéos de cockpit réelles ou à un simulateur de référence.

---

## 8. Ressources

- **Documentation FlyByWire** (docs.flybywiresim.com) : description des systèmes A320, du FMA, du FCU et du MCDU. Référence principale pour le comportement des modes.
- **Code source FlyByWire A32NX** (GitHub) : logique de l'autopilote et des écrans. Sous licence GPL-3.0 : si tu reprends du code, ton projet doit être sous GPL aussi. Le plus simple est de s'en inspirer pour la logique, sans copier.
- **OurAirports** (ourairports.com/data) : aéroports, pistes et navaids gratuits.
- **JSBSim** : modèle de vol open source, compilable en WebAssembly.
- **CesiumJS** : globe 3D pour la vue extérieure.
- **Livres de mécanique du vol** : pour le modèle de vol et les lois de commande (ex. ouvrages sur la dynamique du vol et le contrôle des aéronefs).

---

## 9. Risques et points d'attention

| Risque | Mitigation |
|---|---|
| Le modèle de vol est trop simple, l'AP se comporte mal | Commencer simple, enregistrer les vols, régler les PID progressivement |
| Logique des modes AP très complexe | Machines à états explicites, une table des transitions, tests unitaires par transition |
| Pas de SID/STAR gratuits | Saisie manuelle de points, ou abonnement Navigraph plus tard |
| Performances du navigateur (SVG + Cesium) | Worker pour la simulation, SVG optimisé, Cesium désactivable |
| Licences (GPL, données, marques) | Ne pas copier de code GPL dans un projet non GPL, ne pas utiliser de documents Airbus propriétaires, créer ses propres sons et graphismes |
| Projet trop gros | Respecter les phases : chaque phase donne un simulateur utilisable |

---

## 10. Prochaine étape

Démarrer la **phase 0** : créer le projet, le Web Worker et le bus de variables, puis valider l'architecture avec un PFD minimal avant d'ajouter la physique.
