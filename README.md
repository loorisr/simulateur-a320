# A320 — Simulateur de cockpit IFR web

Simulateur de vol procédural inspiré de l’A320, entièrement dans le navigateur. Cette version reprend la v1 et implémente la **v2** : cockpit, ECAM, systèmes, pannes, SID/STAR de démonstration, autoland et carte Leaflet.

> Projet d’entraînement et de démonstration. **Ne pas utiliser pour la navigation réelle ou la préparation d’un vol.**

## Démo en ligne

**https://loorisr.github.io/simulateur-a320/**

Le site est automatiquement testé et déployé sur GitHub Pages par GitHub Actions à chaque push sur `main`.

Le plan de montée en réalisme est détaillé dans [`plan-v3-realisme-A320.md`](plan-v3-realisme-A320.md).

---

## Démarrage

```bash
npm install
npm run dev          # http://localhost:5173
```

Autres commandes :

```bash
npm test             # tests unitaires + vols automatiques (Vitest)
npm run build        # vérification TypeScript + build de production
npm run navdata      # régénère la base depuis les CSV OurAirports
```

Navigateurs conseillés : Chrome, Firefox ou Edge récents (Web Worker, Web Audio, SVG, Leaflet).

---

## État du plan v2

| Phase | Contenu | État |
|---|---|---|
| **0. Socle** | Corrections 1 à 9 et 11, moteurs ×2 et masse variable (10), worker découpé, banc de vols headless | ✅ |
| **1. Autoland** | LAND, ALIGN, FLARE, RETARD, ROLL OUT, CAT 3 SINGLE/DUAL, autobrake, callouts, sécurité AUTOLAND | ✅ |
| **2. Carte** | Leaflet plein écran + mini-carte, OSM/satellite/local, route, T/D, ILS, trace, mesure, DIRECT TO | ✅ |
| **3. Cockpit** | Overhead A320, E/WD enrichi + 13 pages SD avec synoptiques, avion froid | ✅ |
| **4. Carburant et moteurs** | Réservoirs, pompes, X FEED, démarrage APU, N2/EGT, huile, MCDU INIT B/FUEL PRED | ✅ |
| **5. Air et cabine** | Packs, vannes/sorties pack, 3 zones, pressurisation, ECAM COND/PRESS | ✅ |
| **6. Hydraulique et alertes** | Circuits green/blue/yellow, PTU, freins, feux, feu/fumée, MASTER WARN/CAUT, inventaire d’alertes des systèmes simulés | ✅ |
| **7. Vol complet** | Scénario LFBO→LFPG, check-list 43 items, vol automatisé froid → arrêt moteurs | ✅ |

Les trois scénarios v1 restent disponibles, et un quatrième scénario **Avion froid — parking LFBO** est ajouté : batteries coupées, APU arrêtée, écrans noirs. Ouvrir **OVHD (O)**, mettre BAT 1/2 et EXT PWR sous tension, démarrer l’APU, puis APU GEN ; les ADIRS s’alignent en 7 min (30 s avec **FAST ALIGN**, poste IOS, onglet GROUND).

---

## Corrections v1 → v2 vérifiées

1. **Arrondi** : FLARE déclenché à 50 ft, profil adaptatif, toucher mesuré à **−180 ft/min**.
2. **LOC jusqu’au seuil** : validité étendue au-delà du seuil et jusqu’au ROLL OUT.
3. **Toucher** : AP, A/THR et modes ne sont plus coupés en autoland ; ROLL OUT, spoilers et freinage auto restent actifs.
4. **Relief lissé** : altitude d’aéroport/piste interpolée, plus de saut de 390 ft en finale.
5. **Vent au sol** : la vitesse sol tient compte du vent dans l’axe ; les pneus retiennent la composante de travers (v6).
6. **Mach sélecté** : M 0.78 n’est plus interprété comme 3 kt.
7. **F / S** : ordre corrigé.
8. **QNH** : la météo n’est plus modifiée par le QNH ; l’AP suit l’altitude barométrique.
9. **CAT 3** : affiché uniquement quand l’approche est réellement active et valide.
10. **Deux moteurs** : N1/N2/EGT/débit/poussée indépendants, consommation carburant, masse = ZFW + carburant, panne sèche.
11. **UI** : MCDU, FCU et barre de commandes mémorisés ; la carte Leaflet est chargée en différé.

**Tests : 212 tests passent**, dont :
- **20 ILS sans vent** : toucher entre −60 et −240 ft/min, écart < 5 m, 300–900 m après le seuil, arrêt sur piste.
- **20 ILS × vent de face 30 kt, travers 20 kt, arrière 10 kt** : mêmes critères.
- décollage, AP/NAV/ALT, moteurs/carburant, QNH, Mach, CAT 3, relief, vent au sol.
- **vol complet LFBO → LFPG** : avion froid, APU, deux moteurs, décollage, croisière, descente, LOC/G/S, autoland, inverseurs, roulage et arrêt moteurs ;
- **SID/STAR** : construction, insertion sans doublon, séquencement des branches, caps et sélection MCDU ;
- **électrique secours** : RAT manuelle/automatique, AC ESS, DC ESS, générateur d’urgence, onduleur statique, délestage, capacité batteries ;
- **hydraulique/air** : RAT→blue, fuites et quantités réservoirs, accumulateur freins, fuites bleed, surchauffe duct, antigivre avec pénalité carburant ;
- **moteurs** : HOT/HUNG start, limite N1, huile (quantité/temp/pression), EGT HIGH ;
- **ECAM procédural** : CLR/RCL/STS/EMER CANC/T.O CONFIG, mémos T.O/LDG INHIBIT, limites N1/EGT, ILS CAT/GS ;
- **FMGC** : HOLD (hippodrome à droite, 1 min en éloignement), SEC F-PLN, missed approach, EFOB, METAR/ATIS, TAWS/TCAS ;
- **sauvegarde** : snapshot fichier JSON, validation, restauration via `loadState` ;
- **sol et freinage** : tiller Q/E, frein différentiel, anti-skid, pistes DRY/WET/CONTAMINATED, CLB/DES managés contraints ;
- **EFB** : atterrissage requis/disponible, masse & centrage, QRH avec état live ;
- **sonorisation** : cloche feu continue, cavalry répétée, chimes cabine, C-chord 1000 ft, TA/RA TCAS ;
- **inventaire des alertes** : déclenchement/résolution GEN, moteurs, hydraulique, pressurisation, packs et carburant ;
- banc headless mesuré à **> 1 400× le temps réel**.

---

## Phase 7 — cockpit vertical, check-list et vol complet

- **Scénario « Vol complet LFBO → LFPG »** : démarrage avion froid, checklist ouverte.
- **Check-list interactive 43 items** (K) : mise sous tension, APU, pompes, démarrage des deux moteurs, décollage, montée, croisière, approche, autoland, inverseurs, arrêt moteurs. Les lignes **AUTO** suivent l’état réel ; les lignes **MANUEL** sont cochables et persistées localement.
- **Cockpit A320 retravaillé** : glareshield avec FCU/EFIS horizontal et MASTER WARN/CAUT, baies PFD 1 / ND 1 / ECAM / MCDU, piédestal bas, panneaux sérigraphiés et vis.
- **13 onglets SD** : ENG, BLEED, PRESS, ELEC, HYD, FUEL, APU, COND, DOOR, WHEEL, F/CTL, CRUISE, STATUS. BLEED, WHEEL, F/CTL, CRUISE et DOOR affichent les données simulées.
- **Inverseurs de poussée** : bouton REV (ou R) au sol, freinage supplémentaire, information sur la page WHEEL.
- **Portes et cargo** : 4 portes passagers + 2 soutes, commandes au poste instructeur (IOS, onglet GROUND), verrouillage en vol, alerte DOOR OPEN, page SD DOOR, **glissières armables/déployables** et commande **EVAC**.
- **Overhead A320** : panneau bleu-gris en trois colonnes, boutons à voyants, sélecteurs rotatifs, boutons feu et EVAC sous cache (voir v7).
- **Synoptiques ECAM** : les 13 pages SD (ENG, BLEED, PRESS, ELEC, HYD, FUEL, APU, COND, DOOR, WHEEL, F/CTL, CRUISE, STATUS) ont un schéma SVG original avec valeurs simulées.
- **E/WD enrichi** : cadrans ronds N1 (ligne rouge 104 %, repère N1 max ambre, position manette, N1 commandée) et EGT (915/950 °C), N2, débit, limite de poussée en haut à droite (TOGA/FLX/MCT/CLB), état AVAIL/IDLE, REV, flaps/slats, aérofreins, FOB et mémos/alertes. Bas de page SD : TAT, SAT, UTC, GW. Page ENG du SD au format CFM56 (F.USED, huile, vibrations).
- **Style cockpit** : CSS/SVG uniquement, sans photo ni graphisme Airbus/FlyByWire copié. Les docs FlyByWire servent de référence de disposition et de comportement.
- **SID/STAR de démonstration** : `TOU2N`, `TOU2S` au départ LFBO 32L et `PTV26L` à l’arrivée LFPG 26L, sélectionnables dans la page MCDU `DEP/ARR`.
- **Test automatisé bout-en-bout** : `tests/flights/fullFlight.test.ts` enchaîne les 43 items du scénario : mise sous tension, APU, moteurs, décollage, croisière, descente, interception LOC/G/S, autoland, inverseurs puis arrêt moteurs. Toucher mesuré à **−180 ft/min** à 673 m du seuil, axe à moins de 15 m, arrêt à **1 419 m** — avant la fin de piste.

## SID/STAR

- **MCDU `DEP/ARR`** : sélection/effacement des SID et STAR, affichage de la piste et de l’approche.
- **SID LFBO 32L** : `TOU2N` et `TOU2S` (points de départ 3/5 NM puis TOU).
- **STAR LFPG 26L** : `PTV26L` (IF26L puis F26L), insertion avant la destination sans doublon avec les points existants.
- **Guidage** : les branches SID/STAR sont de vraies `FlightPlanLeg`, séquencées par le FMGC et utilisées par le mode NAV.
- Tests : `tests/procedures.test.ts` couvre construction, absence de doublons, caps, séquencement et commandes MCDU.

## Redémarrage moteur en vol

- **Un moteur encore en marche** : `ENG MODE START`, pompes carburant ON, puis `ENG MASTER` du moteur arrêté sur ON. Au-dessus de **220 kt**, le moteur est relancé en **ventmillage** (environ 30 s).
- **Les deux moteurs arrêtés** : démarrer l'APU (batteries/DC), `APU GEN` ON, pompes carburant ON, `APU BLEED` ON, `ENG MODE START`, puis les deux `ENG MASTER`. L'APU GEN rétablit l'AC nécessaire aux pompes et au bleed.
- **Sous 220 kt sans APU** : le démarrage est refusé ; le MCDU affiche la cause (`APU BLEED REQUIS`, `ALIM CARBURANT INSUFFISANTE`, `METTRE ENG MODE START`).
- Tests : `tests/engineRelight.test.ts` couvre la disponibilité ventmillage/APU, le relight du moteur 1 et les messages d'erreur.

## Feu moteur et fumée cargo

- **Injection** : poste instructeur (I), onglet FAILURES (`APU FIRE`, `ENG 1/2 FIRE`, `ENG 1/2 FIRE (2 AGENTS)`, `CARGO FWD/AFT SMOKE`).
- **Feu moteur** : alerte rouge `ENG 1 FIRE` / `ENG 2 FIRE`, MASTER WARN, badge `FIRE` sur l’E/WD, ligne FEU sur STATUS. Le bouton `ENG 1/2 FIRE` isole le moteur, puis `AGENT 1` et, si le feu persiste 30 s, `AGENT 2`.
- **Feu APU** : `APU FIRE`, MASTER WARN, bouton `APU FIRE` qui coupe et isole l’APU, puis `AGENT` qui éteint le feu ; page SD APU et STATUS mises à jour.
- **Fumée cargo détaillée** : détection `CARGO FWD/AFT SMOKE`, décharge halon, **temporisation de 12 s** pendant laquelle l’alerte reste active, puis extinction automatique et message `FEU ÉTEINT`.
- Tests : `tests/fireSmoke.test.ts` et `tests/emergency.test.ts` couvrent injection, MASTER WARN, décharge, temporisation, extinction moteur/APU et indépendance des côtés.

## Glissières et évacuation

- **Vue d’évacuation animée** : panneau EVAC automatique, toboggans qui se déploient, passagers animés, compteurs portes/glissières/toboggans.
- **Reliée à la simulation** : armement, ouverture des portes et commande EVAC mettent la vue à jour. Le bouton EVAC de la barre supérieure est toujours actif : il ouvre la vue, puis `COMMANDER EVAC` / `ARRÊTER L’ÉVACUATION` y déclenche la commande.
- Tests : `tests/evacuationVisuals.test.ts` couvre les quatre portes, l’armement, le déploiement et EVAC.

- **Glissières 1L/1R/2L/2R** (IOS, onglet GROUND) : armement/désarmement au sol, refus si la porte est ouverte ou en vol.
- **Déploiement** : ouvrir une porte dont la glissière est armée déploie la glissière et l’affiche sur SD DOOR/STATUS.
- **EVAC** : commande sous cache sur l’overhead, sirène/lumières simulées et ouverture automatique des portes dont la glissière est armée.
- Tests : `tests/emergency.test.ts` couvre armement, déploiement, refus en vol/porte ouverte et commande EVAC.


## Inventaire des alertes (systèmes simulés)

- **ELEC** : AC BUS OFF, DC BUS OFF, GEN 1 OFF, GEN 2 OFF.
- **ENG** : ENG 1/2 FIRE, EGT HIGH, OIL LO PR, OIL HOT, VIB HIGH.
- **APU** : APU FIRE, APU FAULT.
- **HYD** : GREEN/BLUE/YELLOW LO, PUMP, RSVR LO, BRAKE HOT.
- **PRESS** : CABIN ALT HIGH, DELTA P HIGH.
- **AIR** : PACK 1/2 FAULT.
- **FUEL** : FUEL LOW, FUEL LO PR, FUEL IMBALANCE.
- **F/CTL** : STALL, SPEED LOW, AUTOLAND.
- **DOOR/CARGO** : DOOR OPEN, CARGO FWD/AFT SMOKE, glissières/EVAC.
- **NAV** : IRS IN ALIGN ; **FIRE** : FIRE TEST.
- Tests : `tests/alerts.test.ts` couvre chaque famille, le MASTER CAUT/WARN et la résolution des alertes.

## Électrique secours et RAT

- **RAT** : déploiement manuel depuis l’overhead ou automatique en vol si l’AC principal est perdu au-dessus de 100 kt. La RAT entraîne aussi le circuit hydraulique **BLUE**.
- **Générateur d’urgence** : alimente AC ESS et DC ESS ; les écrans essentiels et l’ECAM restent disponibles.
- **Batteries 23 Ah** : décharge sous charge DC sans chargeur, recharge sur AC ; batteries à plat = DC bus perdu.
- **Onduleur statique** : les batteries alimentent brièvement AC ESS ; **délestage** des buses non essentielles sur alimentation secours.
- **Affichage** : page SD ELEC (RAT, EMER GEN, AC ESS, DC ESS, Ah batteries, LOAD SHED, STAT INV), synoptique et STATUS.
- Tests : `tests/electricalEmergency.test.ts` couvre déploiement manuel/auto, perte de puissance sous 100 kt et commande de rentrée.

## Hydraulique, air et moteurs (v3)

- **Fuites hydrauliques** : HYD GREEN/BLUE/YELLOW LEAK depuis le poste instructeur, quantités réservoirs qui baissent, pressions et alertes associées ; **accumulateur freins** (quelques applications sans pression).
- **Bleed/air** : fuites A/B (une fuite = pression dégradée + surchauffe duct, deux = supply perdu), **antigivre voilure + moteurs** avec pénalité carburant (+3 % voilure).
- **FADEC** : HOT START (EGT), HUNG START (N2 stagnée), limite N1 redline, huile (quantité qui baisse, LO PR, HOT), EGT HIGH, vibration.
- **Carburant** : température carburant (cold soak en croisière, alerte FUEL TEMP LOW), EFOB calculée.
- Tests : couverts dans `tests/systems.test.ts` et `tests/alerts.test.ts`.

## Systèmes v4 — distribution, lois de vol, pressurisation

- **Électrique** : AC BUS 1/2 séparés avec **BUS TIE** automatique (GEN opposé, EXT PWR ou APU via contacteurs), TR 1/2 → DC BUS 1/2 + DC BAT, **ESS TR**, transfert AC ESS sur AC 2, **IDG** (température d’huile, panne injectable, déconnexion irréversible en vol), délestage GALY & CAB sur un seul générateur, ELEC EMER CONFIG (RAT) avec loi ALTN.
- **Hydraulique** : GREEN = pompe moteur 1 seule, YELLOW = pompe moteur 2 + pompe électrique (AC 2), BLUE = pompe électrique (AC 1, moteur tournant ou BLUE PUMP OVRD au sol) + RAT ; **PTU automatique** (Δ > 500 PSI, inhibé au premier démarrage frein de parc serré) ; freins **NORM (G) / ALTN (Y) / accumulateur** ; ventilateurs de freins ; volets G/Y, rentrée du train sur G (sortie par gravité sinon), direction au sol sur Y.
- **Commandes de vol** : ELAC 1/2, SEC 1/2/3, FAC 1/2 (alimentations FCOM) ; lois **NORMAL / ALTN / DIRECT (train sorti) / MECH** selon calculateurs, ADR alimentés et doubles pannes hydrauliques ; protections en loi normale (inclinaison 33° manche relâché / 67°, assiette +30/−15°, haute vitesse, alpha prot/max, **A.FLOOR**) ; AP perdu hors loi normale ; X ambrés et USE MAN PITCH TRIM sur le PFD.
- **Pressurisation** : 2 CPC alternés à chaque atterrissage, programme GND / TO (pré-pressurisation) / CLB / CRZ / DES vers **LDG ELEV** (auto = terrain de destination, ou manuel), ΔP max 8,06 PSI, **soupapes de sécurité** 8,6 / −0,5 PSI, vanne outflow manuelle physique, RAM AIR, fuites sans packs, **masques passagers** à 14 000 ft.
- **Air** : vannes ENG BLEED 1/2 (fermées avec APU BLEED, fuite ou ENG BLEED OFF), X BLEED AUTO/OPEN/SHUT, vannes de pack fermées pendant le démarrage ; ventilation avionique BLOWER/EXTRACT et panne AVIONICS SMOKE.
- **Carburant** : vannes de transfert des réservoirs extérieurs (ouvertes sous 750 kg), alimentation par gravité sans pompes (carburant central inutilisable), alertes WING TK LO LVL.
- **ECAM** : lignes d’action cyan sous l’alerte prioritaire (warnings avant cautions), page SD appelée selon l’alerte, page **STATUS** avec LIMITATIONS et INOP SYS, synoptiques ELEC/HYD/PRESS/F/CTL/BLEED/WHEEL refaits et cliquables.
- Les anciennes sauvegardes se rechargent (champs manquants complétés par les valeurs par défaut).
- Tests : `tests/systemsRealism.test.ts`.

## Réalisme v5 — vol, données air, instructeur

- **Tangage** : THS (13,5° UP / 4° DN) avec **autotrim** en loi NORMAL/ALTN, trim manuel `[` / `]` en DIRECT/MECH, **stabilité en vitesse** sans autotrim, trim de décollage selon le CG (lu au pédestal, contrôlé par T.O CONFIG, rotation plus dure si mal trimé), **loi d'arrondi** (FLARE sous 50 ft, léger piqué à 30 ft), **effet de sol** sous 56 ft (traînée induite réduite, coussin en pilotage manuel).
- **FWC** : phases 1-10, inhibition des cautions en phases 4-5 et 7-8, **T.O MEMO** / **LDG MEMO** (cyan à faire, vert fait), alertes CONFIG rouges à la poussée de décollage (volets, aérofreins, trim, frein de parc), consignes SEAT BELTS / NO SMOKING sur l'overhead.
- **Aural** : CRC en continu tant que le MASTER WARN n'est pas acquitté, triple click à la dégradation de loi, cricket de décrochage, aboiement PTU au sol, « WINDSHEAR » et « WINDSHEAR AHEAD » en synthèse vocale.
- **Données air** : 3 ADR + 3 IR (boutons, pannes, alimentations), **vote** des ADR (médiane, une ADR fausse rejetée, deux fausses l'emportent), commutation AIR DATA / ATT HDG, PROBE/WINDOW HEAT (AUTO/ON), **pitot givré** = pression totale piégée (l'IAS augmente en montée), NAV ADR DISAGREE → loi ALTN avec procédure vitesse non fiable, **ISIS** sur la sonde secours, côté **F/O** (touche Y) avec PFD 2 sur ADR 2 / IR 2 et drapeaux SPD/ALT/ATT.
- **Moteurs** : pannes FLAMEOUT (rallumable) / SEIZURE (arrêt rapide, pas de rallumage) / DAMAGE (N1 limité, EGT et vibrations), ENG FAIL ; domaine de rallumage (moulinet FL270 > 220 kt, démarreur FL200) ; **FLEX** réel (N1 réduit selon FLEX − OAT) ; **ralenti d'approche** volets sortis ; vibrations de givrage moteur.
- **Carburant** : réservoir central consommé en premier (CTR TK MODE AUTO, pompes arrêtées becs sortis), le transfert automatique central → ailes de type A321 est supprimé ; panne fuite + détection **FOB + FU** vs FOB initial (FUEL LEAK).
- **Freins** : 4 roues, échauffement par **énergie** (≈ 58 kJ/°C par frein, réparti par le freinage différentiel), refroidissement lent, pression des pneus selon la température, **fusibles** au-delà de 800 °C (WHEEL TYRE LO PR).
- **Météo** : turbulence selon le preset, **givrage** dans les nuages entre −20 et +5 °C (accrétion sans antigivre voilure : traînée, VLS +10 %), **microrafale** (vent de face, descendant, puis arrière) avec W/S AHEAD et WINDSHEAR sur le PFD.
- **Poste instructeur** (touche I / bouton IOS) : pannes déclenchées maintenant, à V1, à une altitude, à une IAS ou après un délai ; conditions givrantes forcées ; journal des événements ; débriefing (V/S et g au toucher, g min/max, inclinaison max, dépassement VMO/VFE/VLE) et **export CSV** de la trajectoire (échantillon toutes les 5 s).
- **Mode instructeur** (poste IOS) : onglet **WEATHER** pour changer la météo en vol (presets, vent sol et FL350, QNH, température, turbulence AUTO/légère/modérée/sévère, microburst) ; le nouveau QNH apparaît dans le METAR/ATIS, à l’équipage de recaler l’altimètre. Bouton **MONITOR** : un moniteur pédagogique remplace la plaque du glareshield et affiche l’étape suivante de la checklist ainsi que les écarts (survitesse, VLS, 250 kt sous FL100, inclinaison, assiette, approche non stabilisée sous 1 000 ft : train, volets, vitesse, taux de descente, LOC/G/S, vitesse de roulage).
- Tests : `tests/realismV5.test.ts`.

## Réalisme v6 — remise de gaz, accidents, roulage

- **Remise de gaz** : TOGA arme l’A/THR, qui prend la main à la réduction de poussée (manettes ramenées sur CL). La vitesse cible est limitée à **VFE − 5** volets sortis. Réarmer `APPR` relance la phase d’approche.
- **OVERSPEED** : l’alerte surveille VMO/MMO, **VFE** (volets) et **VLE** (train, 280 kt).
- **Loi de montée** : en CLB/OP CLB, le taux de montée absorbe l’excès de poussée pour tenir la vitesse cible.
- **Accidents** : au-delà de **2 000 ft/min** à l’impact, le vol s’arrête (bandeau CRASH) jusqu’au choix d’un scénario ou au chargement d’une sauvegarde. Un atterrissage **train rentré** détruit les moteurs et l’avion glisse sur le ventre, sans freins ni direction. Le levier de train est verrouillé au sol.
- **Autobrake** : LO/MED/MAX freinent aussi après un toucher manuel. En **RTO**, manettes ramenées au ralenti au-dessus de 72 kt avec MAX = freinage immédiat. Les freins (B) ou une remise de poussée le déconnectent.
- **Roulage** : plus de glissade par vent de travers, l’avion se réaligne sur sa trajectoire au toucher. Une **panne moteur** fait dévier l’avion vers le moteur en panne, à contrer au palonnier (A/D).
- **Facteur de charge** : il inclut les ressources, les mises en descente et la turbulence, donc les g min/max du débriefing sont réels.
- **Sauvegardes** : un fichier abîmé est refusé avec un message, et le vol en cours continue.
- Tests : `tests/flightRealism.test.ts`.

## Réalisme v7 — systèmes par bus, flux ECAM, cockpit sombre

- **Chaque équipement sur son bus** : pack 1, pompe BLUE et pompes carburant 1 sur AC 1 ; pack 2, pompe Y ELEC et pompes 2 sur AC 2. Les six pompes carburant ont chacune leur bouton. Nouvelles pannes AC BUS 1/2.
- **Flux ECAM** : une panne primaire regroupe ses conséquences, affichées en **systèmes affectés** (`*HYD`, `*AIR`…). `CLR` efface la panne, puis chaque système, puis la page **STATUS** ; `RCL` rappelle les pannes. Les lignes d’action disparaissent une fois faites. La page SD suit la panne, puis la phase de vol.
- **Deux manettes de poussée** : liées par défaut, séparées avec **SPLIT**. L’A/THR limite chaque moteur à la position de sa manette.
- **Feu** : `FIRE P/B` (isole carburant, hydraulique, air et générateur), `AGENT 1` après 10 s, `AGENT 2` si le feu persiste 30 s. La panne `FIRE (2 AGENTS)` exige les deux bouteilles.
- **APU** : volet d’air, montée en régime avec pic d’EGT (50 s), refroidissement de 60 s après usage du bleed.
- **ADIRS** : alignement en 7 min, recommencé si l’avion bouge. **FAST ALIGN** (IOS, onglet GROUND) le ramène à 30 s.
- **Cockpit sombre** : un bouton éteint est normal ; seuls OFF, FAULT, ON, AVAIL… s’allument. Overhead en trois colonnes comme l’avion. Pannes, portes et glissières passent au poste instructeur.
- **Écrans épurés** : PFD sans les textes absents du vrai (phase, VLS, GS/TAS, vent), échelles LOC/G/S avec **LS** seulement ; pages ELEC, HYD et APU sans tableau redondant.
- **MCDU** : touches de page réelles (DIR, PROG, PERF, INIT, F-PLN, RAD NAV, FUEL PRED, SEC F-PLN, ATC COMM, AIRPORT) ; `← →` tournent les pages, `↑ ↓` font défiler le plan de vol.
- Tests : `tests/systemsV7.test.ts`, `tests/overheadLights.test.ts`.

## ECAM procédural et surveillance

- **Touches ECAM** : CLR (une panne à la fois, puis systèmes affectés, puis STATUS), RCL (rappelle les pannes effacées), STS, EMER CANC (coupe l’audio d’urgence), T.O CONFIG (vérifie volets/spoilers/parking brake, résultat affiché).
- **Limites** : N1 LIM 100.5 %, EGT LIM 950 °C, ILS avec identifiant, **CAT (I/III)** et pente ; mémos T.O INHIBIT / LDG INHIBIT selon la phase.
- **TAWS** : PULL UP, TERRAIN AHEAD, TOO LOW GEAR, GLIDESLOPE (entraînement, sans base terrain réelle).
- **TCAS** : 3 intrus déterministes, TA/RA avec ordre CLIMB/DESCEND, alerte ECAM.
- **Météo** : presets CAVOK/RAIN/CROSSWIND/STORM/WINTER, METAR et ATIS générés (affichés via PROG/MCDU).

## EFB et sol

- **EFB** (touche C) : onglet LAND PERF (distance requise vs disponible selon GW, vent, volets et état de piste, avec marge et verdict), WEIGHT & BAL (PAX/cargo, CG et enveloppe), QRH (ENG FIRE, CARGO SMOKE, FUEL IMBALANCE, HYD LO, EMER ELEC, WINDSHEAR avec état live).
- **Freinage réaliste** : anti-skid débrayable (barre inférieure, alerte ECAM), grip DRY 1 / WET 0,62 / CONTAMINATED 0,38 appliqué aux freins et à l’autobrake ; accumulateur conservé.
- **Direction au sol** : palonnier (A/D, petit braquage) + **tiller Q/E** (grand braquage, pleine autorité à l’arrêt, évanoui à 60 kt) + frein différentiel (palonnier + freins).
- **Montée/descente managées contraintes** : palier automatique aux contraintes ALT du point actif (< 25 NM) en CLB comme en DES.
- **Aural** : cloche feu continue (coupée par EMER CANC), cavalry répétée sur AUTOLAND warning, chime cabine EVAC/caution, C-chord à 1000 ft de l’altitude, TA/RA TCAS.
- Tests : `tests/groundEfb.test.ts` (grip, autobrake, anti-skid, tiller, différentiel, palier CLB, LDG, cloche feu).

- Boutons **SAVE / LOAD** dans la barre supérieure : SAVE télécharge `a320-progress-<scénario>-<date>-<heure>.json` (état complet + météo), LOAD le relit après validation et restaure la simulation (`PROGRESS LOADED`).
- Fichier invalide ou corrompu = message d’erreur propre, sans planter.
- Tests : `tests/saveLoad.test.ts` (snapshot, aller-retour JSON, rejet des fichiers invalides, restauration via `loadState`).

## Phase 6 — hydraulique, freins, feux et MASTER WARN/CAUT

- **Circuits hydrauliques** green/blue/yellow : pompes, pression 3 000 PSI, réservoirs, PTU.
- **Conséquences réelles** : sans pression, train/volets indisponibles et freinage très dégradé.
- **Freins** : pression, température, alerte BRAKE HOT ; autobrake et frein de parc dépendent de la pression.
- **Feux** : NAV, BEACON, STROBE, LAND, TAXI, WING (logique et état, sans vue extérieure).
- **FIRE TEST** : déclenche réellement un warning temporaire.
- **MASTER WARN / MASTER CAUT** : bandeau cliquable, alarmes sonores, acquittement ; réarmement sur nouvelle alerte.
- **ECAM HYD** : pressions, pompes, PTU, freins, température.
- **Alertes ECAM centralisées** : AC/DC, GEN 1/2 OFF, HYD LO/PUMP/RSVR, BRAKE HOT, CABIN ALT HIGH, DELTA P HIGH, PACK 1/2 FAULT, FUEL LOW/LO PR/IMBALANCE, ENG FIRE/EGT HIGH/OIL LO PR/OIL HOT/VIB HIGH, APU FIRE/FAULT, CARGO SMOKE, DOOR OPEN, ADIRS ALIGN, AUTOLAND, STALL, SPEED LOW.

## Phase 5 — air conditionné et pressurisation

- **PACK 1/2**, **PACK FLOW** LO/NORM/HI, **HOT AIR**, **X BLEED** dans l’overhead.
- **Trois zones** cockpit / cabine avant / cabine arrière : cibles réglables 18–30 °C par boutons, température lissée selon packs, débit, hot air et température extérieure.
- **Sources d’air** : APU BLEED + X BLEED ou moteurs en marche ; sans AC ou sans air, les packs ne régulent plus.
- **Pressurisation** : mode AUTO/MAN, altitude cabine, delta PSI, vanne de sortie ; cible automatique ≤ 8 000 ft en croisière, alerte au-dessus de 9 550 ft.
- **ECAM COND** : packs, débit, supply, duct, vannes et sorties pack 1/2, trois zones (réelle → cible), hot air.
- **ECAM PRESS** : mode, altitude cabine, cible, delta PSI, outflow, alerte.
- **Overhead PRESS/TEMP** : PRESS MODE, OUTFLOW ±, CKPT/FWD/AFT ±.
- Tests : zones à ±1 °C, cabine ≤ 8 000 ft à FL350, réchauffement APU/X BLEED, alerte manuelle, retour 0 ft au sol.

## Phase 4 — carburant et démarrage moteur

- **Réservoirs** : central, intérieurs G/D, extérieurs G/D (capacités A320), transfert central automatique, total recalculé et masse variable.
- **Pompes** : L TK, R TK, CTR TK, X FEED, pression d'alimentation G/D. Sans pression, les moteurs s'éteignent.
- **ENG MASTER 1/2** et **ENG MODE NORM/START** sur la barre inférieure.
- **Démarrage moteur** : N2 monte à 16 %, allumage, carburant à 22 %, accélération jusqu'au ralenti ; conditions APU AVAIL + APU BLEED + pompes + AC. EGT/N2 visibles.
- **ECAM FUEL** : centre/intérieurs/extérieurs, FOB, consommation, pompes, X FEED, pressions.
- **ECAM ENG** : master, mode, N1/N2, EGT, débit, pression/température d’huile, vibration, start valve, timer.
- **MCDU INIT B / FUEL PRED** : taxi, trip, réserves, alternat, final, min fuel, extra, FOB, GW/ZFW, distance et ETA destination, END estimé.
- Test de critère : deux moteurs démarrés depuis l'APU, carburant restant + consommé = 6500 kg à moins de 1 kg près.

## Phase 3 — électricité, APU, ECAM

- **Scénario avion froid** : batteries off, EXT PWR disponible, moteurs et APU arrêtés, ADIRS off ; PFD/ND/FCU/MCDU et ECAM noirs.
- **Overhead** (`O`) : panneau data-driven, boutons réellement connectés à la simulation.
  - BAT 1/2, EXT PWR, GEN 1/2, APU MASTER/START/GEN.
  - ADIRS 1/2/3 (OFF/NAV, alignement 7 min, 30 s avec FAST ALIGN).
  - Packs, hot air, pressurisation, hydraulique, pompes carburant, feux.
- **Électricité** : AC bus alimenté par EXT PWR, APU GEN ou générateurs moteur ; DC bus par batteries/AC. Les écrans s’éteignent selon leur bus (PFD 1 et FCU : AC ESS ; ND 1 et MCDU : AC ESS délesté sur batteries ; côté F/O : AC BUS 2) ; l’ECAM reste disponible sur batteries (DC).
- **APU** : séquence de démarrage 50 s, N, EGT, débit carburant, générateur, prélèvement d’air (N/S pour l’air), panne si démarrage sans DC/carburant.
- **ECAM** : E/WD (N1, EGT, débit, FOB, mémos/alarmes) + 13 pages SD ; page automatique sur APU pendant le démarrage.
- **ADIRS** : alignement simulé, mémo `IRS IN ALIGN n MN` sur l’ECAM.

Le cockpit est fonctionnel : overhead, auvent, PFD/ND, ECAM et piédestal. Le rendu reste construit en CSS/SVG, sans graphismes Airbus propriétaires.

## Autoland

- **APPR** arme LOC, G/S et l’autoland si un AP est engagé.
- À 400 ft : `LAND`; 150 ft : alignement `ALIGN`; 50 ft : `FLARE`; 10 ft : annonce `RETARD` et ralenti.
- Au toucher : `ROLL OUT`, AP/A-THR maintenus, spoilers armés, freinage automatique LO/MED/MAX, direction d’axe pour rester centré.
- **Capacités FMA** : `CAT 1`, `CAT 3 SINGLE` (1 AP + A/THR), `CAT 3 DUAL` (2 AP + A/THR).
- **Sécurité** : voyant rouge `AUTOLAND` sous 200 ft en cas de perte d’AP ou de signal.
- **Annonces** : 1000, 500, MINIMUM, 100, 50, 40, 30, 20, RETARD, via synthèse vocale (bip de secours).
- **Autobrake** : boutons `OFF / LO / MED / MAX` dans la barre inférieure, actif aussi en atterrissage manuel et en accélération-arrêt (voir v6).

---

## Carte

Touche **V** ou bouton **CARTE** :

- plein écran, fond **PLAN OpenStreetMap**, **SAT Esri** ou **LOCAL** ;
- mode **LOCAL** utilisable sans Internet : aéroports, pistes et navaids de la base OurAirports ;
- avion orienté, route du plan de vol, axe ILS, T/D, trace colorée par altitude ;
- **SUIVRE** l’avion, **MESURER** une distance en deux clics ;
- clic sur la carte → **DIRECT TO** vers un point ad hoc inséré dans le F-PLN ;
- mini-carte épinglable sous le ND ;
- informations latitude/longitude, altitude, cap, GS, vent et aéroport le plus proche.

---

## Ce qui est déjà là (v1 + v2)

- Boucle 60 Hz dans un Web Worker, bus d’état typé, snapshots ~30 Hz.
- Modèle de vol simplifié, ISA, vent par couches, décollage/atterrissage, deux moteurs, carburant et masse variable.
- PFD, FMA, ND ROSE/ARC/PLAN, FCU, MCDU (INIT A, INIT B, F-PLN, DIR, PERF, RAD NAV, PROG, FUEL PRED, DEP/ARR), EFIS.
- AP : HDG, TRK, NAV, LOC, ALT/ALT*, V/S, OP CLB/DES, CLB/DES, G/S, SRS, LAND, FLARE, ROLL OUT.
- A/THR : SPEED/MACH, THR CLB, THR IDLE, THR LVR, MAN TOGA/FLX.
- Base OurAirports : 135 aéroports, 374 pistes, 182 navaids, 20 ILS (fréquences publiées).
- Clavier, souris/tactile, Gamepad, alarmes AP OFF/A-THR OFF, callouts d’approche.

---

## Commandes

| Touche | Action |
|---|---|
| ↑ / ↓ ou W / S | Tangage |
| ← / → ou A / D | Roulis / braquage au sol |
| Page ↑ / + | Poussée + |
| Page ↓ / − | Poussée − |
| F / Maj+F | Volets + / − |
| G | Train |
| X | Aérofreins |
| B (maintenu) | Freins |
| Espace | TOGA |
| Z | AP disconnect |
| T | A/THR on/off |
| L | LS sur le ND |
| **V** | **Carte plein écran** |
| **O** | **Overhead (électricité, APU, ADIRS)** |
| **K** | **Check-list interactive du vol complet** |
| P | Pause |
| 1 / 2 / 4 / 8 | Temps ×1/×2/×4/×8 |
| H | Aide |
| M | Muet |

FCU : clic = pousser (managé), clic droit = tirer (sélecté), molette ou −/+ pour régler.  
MCDU : scratchpad + LSK `‹` / `›` ; suggestions dès 2 caractères ; `DEL` + LSK gauche pour supprimer.

---

## Architecture

```
src/
  core/        bus, unités, géodésie
  sim/         atmosphère, modèle de vol, moteurs ×2, ADIRS, radionav, terrain, météo,
               simulation.ts (moteur headless), scenarios.ts
  fmgc/        plan de vol, guidage latéral, profil/T-D, phases, performances
  autoflight/  modes latéraux/verticaux, A/THR, autoland.ts, FMA
  systems/     électricité, APU, ADIRS, carburant, air, pressurisation, hydraulique, feux, alertes
  navdata/     base OurAirports + recherche + ILS
  worker/      cadencement + protocole de messages
  ui/          PFD, ND, FMA, FCU, MCDU, barre de commandes, aide, callouts,
               overhead, ECAM, ScreenPower
  ui/map/      FlightMap Leaflet (plein écran + mini)
tests/         tests unitaires + tests/flights (banc de vols)
scripts/       générateur navdata
```

Le moteur de simulation est **indépendant du navigateur** (`src/sim/simulation.ts`) : le worker ne fait que le cadencement et les snapshots. C’est ce qui permet de tester des vols entiers en quelques secondes.

---

## Références

- Documentation FlyByWire et A32NX (GPL-3.0) : référence comportementale.
- **A320-family (legoboyvdlp)** : projet FlightGear GPL-2.0, très riche pour les systèmes, l’overhead, l’ECAM et les check-lists. S’en inspirer sans copier de code dans un projet non GPL.
- OurAirports : données aéroports/pistes/navaids.
- JSBSim/CesiumJS : pistes futures.

## Base de navigation et limites

`src/navdata/data.ts` est généré depuis **OurAirports** (domaine public) par `scripts/build-navdata.mjs`. Les **fréquences ILS sont publiées** (SIA AIP et sources publiques vérifiées en décembre 2026), mais ne sont pas maintenues NOTAM : ne pas les utiliser pour la navigation réelle.

### Fréquences ILS utilisées

| Aéroport | Piste | Fréquence |
|---|---|---|
| LFBO | 32L / 32R | 109.30 / 108.35 |
| LFPG | 26L / 26R / 27L / 27R | 108.35 / 111.95 / 110.70 / 110.35 |
| LFLL | 35L / 35R | 110.75 / 111.50 |
| LFMN | 04L / 04R | 109.95 / 110.70 |
| LFBD | 23 | 110.30 |
| LFML | 31R | 111.15 |
| LFRS | 03 | 109.90 |
| LFPO | 06 / 24 | 108.50 / 110.90 |
| LFSB | 15 | 111.55 |
| LFQQ | 26 | 110.75 |
| LFRN | 28 | 110.10 |
| LFKB | 34 | 111.35 |
| LFBZ | 27 | 111.35 |

Limites actuelles :
- pas de relief hors des aéroports (sol à 0 ft) ni de détection de sortie de piste : se poser en douceur dans un champ n’est pas un accident ;
- alertes ECAM : inventaire complet pour les systèmes simulés ; lois de vol simplifiées (modèle point-masse piloté en V/S : C*, THS et arrondi approchés, reconfiguration réduite aux cas principaux) ;
- pages SD complètes visuellement, mais certaines valeurs restent simplifiées ;
- page DOOR et glissières/EVAC simulées avec **vue d’évacuation animée 2D** ; pas de rendu 3D des toboggans ;
- cockpit en CSS/SVG : disposition et synoptiques améliorés, sans rendu 3D ni photos propriétaires ;
- électrique : AC/DC 1-2, bus tie, TR, ESS TR, IDG et délestage simulés ; pas de panne TR individuelle ni de commutation ADIRS/AC ESS FEED ;
- pressurisation : modèle ISA simplifié (pas d’ABORT ni de ditching) ; carburant supposé désaéré (pas d’extinction au-dessus du plafond gravité) ;
- phase 4/5/7 terminées : démarrage, huile, INIT B/FUEL PRED, packs détaillés, vol complet automatisé ;
- MCDU : HOLD, SEC F-PLN et missed approach gérés côté simulation **et** en pages dédiées ; contraintes ALT/SPD saisies en F-PLN et respectées en CLB/DES managés ; transitions SID/STAR insérables ; VOR/DME en brut (pas d’approche non-précision guidée) ;
- TAWS/TCAS simplifiés d’entraînement (pas de base terrain ni de trafic réel) ;
- SID/STAR de démonstration construites sur la base locale ; pas de procédures AIRAC officielles ni d’import CSV à chaud/IndexedDB ;
- fréquences ILS publiées mais non maintenues NOTAM ;
- modèle de vol simplifié, non certifié ; une action franche sur le sidestick déconnecte l’AP ;
- pas d’autoland LAND/FLARE au-delà de la logique implémentée (pas de FLARE manuel/check-list complète) ;
- ND 2 identique au ND 1 (seul le PFD change de sources côté F/O) ; T.O MEMO affiché dès les deux moteurs tournants (pas la tempo de 2 min) ; turbulence déterministe (somme de sinus) ;
- carte satellite dépendante du réseau (le mode LOCAL reste disponible).

---

## Avertissement

- Données : OurAirports, domaine public.
- Projet non affilié à Airbus ; « A320 » est utilisé à titre descriptif.
- Ne pas copier de code GPL (FlyByWire A32NX) sans respecter sa licence.
- Alarmes et annonces synthétisées, aucun son extrait de simulateur commercial.
- **Simulateur d’entraînement uniquement — aucune utilisation réelle.**
