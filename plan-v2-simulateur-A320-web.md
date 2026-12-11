# Simulateur A320 web : plan v2

**Objectif :** partir d'un avion froid et éteint au parking, le démarrer, voler, atterrir en automatique, puis tout couper, avec le tableau de bord complet d'un seul pilote.

**Ajouts par rapport à la v1 :** autoland, carte, carburant, moteurs détaillés et démarrage, électricité, climatisation/chauffage, pressurisation, hydraulique, ECAM.

**Toujours hors périmètre :** cockpit 3D, vue extérieure, SID/STAR officielles, multijoueur, pannes déclenchées à la demande. Les pannes *logiques* existent en revanche : réservoir vide = moteur qui s'éteint, génératrices coupées = écrans noirs.

---

## 1. Point de départ

La v1 est saine : 29 tests passent, TypeScript ne signale aucune erreur. La simulation tourne aussi sans navigateur, à environ 1 200 fois le temps réel (257 s de vol en 0,2 s). On pourra donc **tester des vols entiers automatiquement**, et c'est ce qui rend ce plan réaliste.

Ces points de la v1 doivent être corrigés avant d'ajouter quoi que ce soit :

| # | Constat | Où | Conséquence |
|---|---|---|---|
| 1 | L'arrondi ne se déclenche jamais : il exige un glide valide, or celui-ci est perdu vers 130 ft | `verticalModes.ts`, `radionav.ts` | Mesuré : toucher à **-760 ft/min** et 148 kt |
| 2 | Le LOC est perdu juste avant le seuil | `radionav.ts` | Pas de guidage sur la piste |
| 3 | Au toucher, AP, A/THR et modes sont tous coupés | `sim.worker.ts` | ROLL OUT impossible |
| 4 | Le sol vaut 0 ft loin des aéroports, puis saute | `terrain.ts` | Mesuré : la hauteur saute d'environ 390 ft en finale à LFPG |
| 5 | Le vent est ignoré au sol | `flightModel.ts` | Pas d'autoland par vent de travers |
| 6 | Le Mach sélecté est divisé par 100 | `performance.ts` | Mesuré : M 0.78 devient une cible de **3 kt** |
| 7 | La vitesse F est supérieure à S | `performance.ts` | Ordre inversé, faux dès que la masse varie |
| 8 | Régler le QNH change aussi la météo, et l'AP suit l'altitude vraie | `sim.worker.ts` | Une erreur de QNH n'a aucun effet |
| 9 | « CAT 3 » s'affiche dès qu'un AP est engagé | `fma.ts` | Capacité d'atterrissage trompeuse |
| 10 | Un seul moteur fictif, masse fixe à 64 t | `engines.ts`, `bus.ts` | Bloque moteurs et carburant |
| 11 | Tout l'écran est redessiné 30 fois par seconde | `App.tsx` | Trop lourd avec 150 boutons de plus |

---

## 2. Décisions de conception

1. **On garde le modèle de vol actuel.** Il suffit pour l'autoland. On lui ajoute la masse variable, la poussée asymétrique et le vent au sol.
2. **Un seul pilote = poste commandant de bord.** Un PFD, un ND, un MCDU, plus les éléments communs. Les écrans du copilote ne sont pas dupliqués.
3. **Pas de bouton mensonger.** Chaque commande agit vraiment, ou est grisée et marquée « non simulée ».
4. **Panneaux décrits par des données.** Une table liste chaque bouton (nom, panneau, type, positions) et un seul composant les dessine. C'est ce qui rend 150 boutons faisables.
5. **Systèmes séparés de l'interface**, dans un nouveau dossier `src/systems/`, calculés dans le Worker à 10 Hz (moteurs à 60 Hz).
6. **Valeurs réalistes mais non certifiées.** Les chiffres de ce plan sont des cibles de réglage, à recouper avec la documentation FlyByWire. Aucun code GPL copié.

### Dépendances entre systèmes

```
Batteries / prise de parc ─► Électricité ─► écrans, pompes, calculateurs
                                 ▲   │
                          APU ───┤   └─► pompes carburant ─► moteurs
                           │     │                              ▲  │
                           └─► air comprimé ──── démarrage ─────┘  │
                                 ▲   │                             │
                                 │   └─► packs ─► température et pression cabine
                                 └── air moteur, génératrices, hydraulique ◄┘
```

---

## 3. Autoland

| Étape | Déclenchement | Ce que fait l'avion | FMA |
|---|---|---|---|
| Approche | Bouton APPR | Suit LOC et G/S ; AP1+AP2 possibles ensemble | `G/S` `LOC` |
| LAND | 400 ft radio-sonde | Modes verrouillés, seule la remise des gaz en sort | `LAND` |
| ALIGN | vers 150 ft | Aligne le nez sur la piste (annule la dérive due au vent) | `LAND` |
| FLARE | vers 50 ft | Réduit la descente progressivement, puis moteurs au ralenti | `FLARE` |
| RETARD | 10 ft | Annonce « RETARD », manettes à ramener | `FLARE` |
| ROLL OUT | Toucher | Reste dans l'axe, spoilers et freinage automatiques | `ROLL OUT` |
| Fin | AP coupé par le pilote | Reprise en manuel pour dégager la piste | — |

À développer :

- **Guidage** : antenne LOC replacée en bout de piste opposé, radio-sonde basée sur l'altitude réelle de la piste, vent actif au sol.
- **Capacités** : `CAT 1`, `CAT 3 SINGLE` (un AP + A/THR) et `CAT 3 DUAL` (deux AP + A/THR).
- **Sécurité** : voyant rouge AUTOLAND sous 200 ft en cas d'écart ou de perte d'AP ; remise des gaz possible jusqu'au toucher.
- **Freinage** : autobrake LO / MED / MAX, spoilers armés.
- **Annonces vocales** : 1000, 500, 100, 50, 40, 30, 20, 10, RETARD, MINIMUM. Synthèse vocale du navigateur, avec des bips en secours si elle est absente.

**Terminé quand**, en test automatique sur les 20 ILS de la base, par vent nul, 30 kt de face, 20 kt de travers et 10 kt arrière :

- toucher entre -60 et -240 ft/min ;
- à moins de 5 m de l'axe et entre 300 et 900 m après le seuil ;
- arrêt complet sur la piste, sans intervention.

---

## 4. Carte

Une vue plein écran, plus une mini-carte épinglable dans le cockpit. Bibliothèque **Leaflet** : légère, gratuite, sans clé.

| Fonction | Détail |
|---|---|
| Fonds | Plan OpenStreetMap, satellite ; sans Internet, fond sombre avec nos aéroports et pistes |
| Avion | Silhouette orientée, à l'échelle réelle une fois zoomé sur la piste |
| Position | Latitude/longitude, altitude, cap, vitesse sol, vent, aéroport le plus proche |
| Trajets | Trace du vol colorée par altitude, route prévue, T/D, axe ILS |
| Zoom | Du pays entier à la piste (position au mètre près) |
| Actions | Centrer/suivre l'avion, mesurer une distance, clic sur un point → DIRECT TO |

**Terminé quand** un vol LFBO → LFPG se suit de bout en bout, qu'on voit l'avion rouler sur l'axe de piste, et que la vue reste utilisable sans Internet.

---

## 5. Tableau de bord complet

Une seule page verticale, disposée comme le vrai cockpit : plafond en haut, instruments au milieu, piédestal en bas. Des touches sautent d'une zone à l'autre : `O` plafond, `C` instruments, `N` piédestal, `V` carte. L'écran ECAM peut rester épinglé, indispensable pendant un démarrage.

```
┌──────────────── PLAFOND (overhead) ────────────────┐
│ ADIRS │ FIRE │ HYD │ FUEL │ ELEC │ APU             │
│ AIR COND │ ANTI ICE │ CABIN PRESS │ EXT LT │ SIGNS │
├──────────────── AUVENT ────────────────────────────┤
│ MASTER WARN/CAUT │ AUTOLAND │ EFIS │ FCU           │
├──────────────── INSTRUMENTS ───────────────────────┤
│  PFD + FMA │  ND  │ E/WD (moteurs)  │ Train        │
│            │      │ SD (systèmes)   │ Autobrake    │
│            │      │ Secours (ISIS)  │ Freins       │
├──────────────── PIÉDESTAL ─────────────────────────┤
│ MCDU │ ECAM │ 2 manettes + inverseurs │ ENG MASTER │
│ Volets │ Aérofreins │ Frein de parc │ Transpondeur │
└────────────────────────────────────────────────────┘
```

- **E/WD** : N1, EGT, N2, débit carburant, carburant restant, volets, mémos, alertes.
- **SD, 13 pages** : ENG, BLEED, PRESS, ELEC, HYD, FUEL, APU, COND, DOOR, WHEEL, F/CTL, CRUISE, STATUS. Changement automatique selon la phase de vol.
- **Non simulés, donc grisés** : essuie-glaces, enregistreurs, évacuation, radios vocales, trim de direction.

**Terminé quand** tout est lisible en 1920×1080, que l'affichage reste fluide, et que chaque bouton agit ou est grisé.

---

## 6. Systèmes

### 6.1 Carburant

| Réservoir | Capacité |
|---|---|
| Central | 6 480 kg |
| Intérieurs (gauche + droit) | 2 × 5 435 kg |
| Extérieurs (gauche + droit) | 2 × 690 kg |
| **Total** | **≈ 18 730 kg** |

- Six pompes, intercommunication (X FEED), mode AUTO/MAN du central. Ordre : central, intérieurs, puis transfert des extérieurs.
- **La masse baisse en vol** : VLS, VAPP et performances se recalculent seules.
- MCDU : pages INIT B (masse à vide, carburant) et FUEL PRED (carburant à l'arrivée, réserves).
- Alertes : pompes coupées, déséquilibre, niveau bas. Réservoir vide → extinction du moteur.
- Par défaut : 6 500 kg à bord et 57,5 t sans carburant, soit les 64 t actuelles.

### 6.2 Moteurs (2 × CFM56)

Chaque moteur a ses propres N1, N2, EGT, débit, huile (pression, température, quantité), vibrations et poussée.

| Régime | N1 | N2 | EGT | Débit par moteur |
|---|---|---|---|---|
| Ralenti sol | 20 % | 59 % | 450 °C | 300 kg/h |
| Décollage | 90-100 % | 95-100 % | 850 °C | ≈ 4 800 kg/h |
| Croisière FL350 | 80-85 % | 90 % | 620 °C | ≈ 1 200 kg/h |

Aujourd'hui le N1 de croisière se stabilise vers 73 % : la courbe de poussée sera recalée. Manettes à vrais crans (REV, IDLE, CL, FLX/MCT, TOGA) : l'A/THR ne se coupe plus au moindre mouvement.

### 6.3 Démarrage moteur

Conditions : pression d'air, carburant, électricité. Ordre usuel : moteur 2, puis moteur 1.

| Étape | Ce qui se passe |
|---|---|
| ENG MODE sur IGN/START | Page ECAM ENG affichée, packs coupés pendant le démarrage |
| ENG MASTER sur ON | Vanne de démarrage ouverte, N2 monte |
| N2 ≈ 16 % | Allumage |
| N2 ≈ 22 % | Carburant injecté, EGT monte (limite 725 °C) |
| N2 ≈ 50 % | Vanne fermée, allumage coupé |
| ≈ 50 s | Ralenti stable, mémo AVAIL, génératrice en ligne |

Échecs simulés : pas d'air, pas de carburant, MASTER coupé trop tôt, rallumage en vol.

### 6.4 Électricité et APU

- Batteries, prise de parc, deux génératrices moteur, génératrice APU, barres AC/DC et transferts automatiques.
- APU : MASTER SW → START → disponible en 50 s environ. Fournit courant et air, consomme ≈ 130 kg/h.
- Centrales inertielles (ADIRS) : alignement réel de 7 min, ou 30 s en mode rapide (par défaut).

### 6.5 Air, climatisation et chauffage

- **Sources d'air** : moteurs 1 et 2, APU, vanne X BLEED.
- **Packs 1 et 2** : débit LO / NORM / HI, HOT AIR, RAM AIR.
- **Trois zones** réglables de 18 à 30 °C : cockpit, cabine avant, cabine arrière. La température évolue selon l'air extérieur, le soleil et les packs.
- **Pressurisation** : altitude cabine automatique (≤ 8 000 ft en croisière), écart de pression, vanne de sortie, alerte au-dessus de 9 550 ft.
- **Antigivre** : moteurs, ailes, sondes et vitres, avec un léger coût en poussée et en carburant.

### 6.6 Hydraulique, freins et feux

- Circuits vert, bleu, jaune et PTU à 3 000 psi. Sans pression : train, volets ou freins indisponibles.
- Température des freins, autobrake, frein de parc, inverseurs.
- Feux extérieurs, signaux passagers, test incendie.

---

## 7. Feuille de route

Chaque phase laisse un simulateur utilisable.

| Phase | Contenu | Taille |
|---|---|---|
| **0. Socle** | Corrections 1 à 9, découpage de `sim.worker.ts`, banc de vols automatiques | Moyenne |
| **1. Autoland** | Section 3 | Moyenne |
| **2. Carte** | Section 4 | Petite |
| **3. Cockpit** | Section 5, électricité et APU (6.4), rendu optimisé (constat 11) | **Grande** |
| **4. Carburant et moteurs** | Sections 6.1 à 6.3 (constat 10) | **Grande** |
| **5. Air et cabine** | Section 6.5 | Moyenne |
| **6. Hydraulique et alertes** | Section 6.6, alertes ECAM complètes, MASTER WARN/CAUT | Moyenne |
| **7. Vol complet** | Scénario « avion froid », check-lists interactives, sauvegarde, README | Moyenne |

L'autoland et la carte passent en premier : ils ne dépendent d'aucun système et se voient tout de suite. Le cockpit précède le carburant et les moteurs, car il leur fournit boutons et écrans.

### Critères de fin des phases 4 à 7

| Phase | Critère |
|---|---|
| 4 | Les deux moteurs démarrent depuis l'APU ; carburant initial = restant + brûlé à 1 kg près sur un vol entier |
| 5 | Cabine à la température choisie ±1 °C à FL350 ; altitude cabine ≤ 8 000 ft, dépressurisée à l'arrivée |
| 6 | Chaque alerte apparaît sur sa cause et disparaît à sa résolution |
| 7 | Vol LFBO → LFPG complet, du parking froid à l'arrêt des moteurs, avec autoland |

### Le vol visé en phase 7

1. Batteries, prise de parc, ADIRS sur NAV.
2. MCDU : route, masse, carburant, performances.
3. APU, pompes carburant, balise anticollision.
4. Démarrage moteur 2 puis 1, APU coupé.
5. Volets, roulage, check-list avant décollage.
6. Décollage, montée, croisière, descente.
7. ILS, autoland, inverseurs, dégagement de piste.
8. Parking, moteurs coupés, avion éteint.

---

## 8. Fichiers concernés

```
src/
  systems/     NOUVEAU  electrical, apu, fuel, engine, bleed, airCond,
                        pressurization, antiIce, hydraulic, brakes, warnings
  autoflight/  + autoland.ts           modifiés : verticalModes, lateralModes, autothrust, fma
  sim/         engines.ts remplacé     modifiés : flightModel, radionav, terrain, weather
  worker/      sim.worker.ts découpé en commandes + boucle
  ui/
    map/       NOUVEAU  MapView, MiniMap
    overhead/  NOUVEAU  panels.ts (table des boutons), Overhead
    ecam/      NOUVEAU  EWD, SD + une page par système
    pedestal/  NOUVEAU  manettes, ENG MASTER, volets
tests/
  flights/     NOUVEAU  vols automatiques (autoland, carburant, démarrage…)
```

Seule dépendance ajoutée : `leaflet` (et ses types).

---

## 9. Risques

| Risque | Parade |
|---|---|
| Projet trop gros | Ordre des phases : on peut s'arrêter après chacune |
| Affichage saccadé avec le plafond | Chaque panneau ne se redessine que si ses données changent |
| Autoland instable | Banc de vols automatiques dès la phase 0, avant d'écrire les lois |
| Fréquences ILS fictives | Sans effet sur la simulation ; à remplacer pour plus de réalisme |
| Démarrage complet fastidieux | Les trois scénarios actuels restent, moteurs déjà en marche |
| Fonds de carte en ligne | Seule la position simulée part vers le serveur de cartes ; fond local en secours ; conditions du fond satellite à vérifier avant toute publication |
