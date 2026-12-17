import type { DwarfExoticId } from '../scene/dwarfAndExoticLayer.ts';
import type { ExoticStarId } from '../scene/exoticStarsLayer.ts';
import type { DeepSkySculptureId } from '../scene/deepSkySculpturesLayer.ts';
import type { ExtremeCosmosId } from '../scene/extremeCosmosLayer.ts';
import type { GalacticLandmarkId } from '../scene/milkyWay3D.ts';
import type { SpaceDomain } from './cameraController.ts';

export type JourneyPreset = 'compact' | 'extended';

export interface JourneyStage {
  id: string;
  index: number;
  shortLabel: string;
  title: string;
  scaleLabel: string;
  caption: string;
  detail: string;
  highlights: string[];
  domain: SpaceDomain;
  galacticId?: GalacticLandmarkId;
  solarBodyId?: 'earth' | 'moon' | 'l2' | 'mars' | 'jupiter' | 'saturn' | 'uranus' | 'neptune';
  exoticSolarId?: DwarfExoticId;
  exoticStarId?: ExoticStarId;
  deepSkySculptureId?: DeepSkySculptureId;
  extremeCosmosId?: ExtremeCosmosId;
  solarMode?:
    | 'gelting-dike-land'
    | 'earth-orbit-align'
    | 'earth-launch-to-moon'
    | 'l2-observatories'
    | 'mars-rovers'
    | 'mars-land'
    | 'didymos-flyby'
    | 'planet-flyby';
  flightDurationSec: number;
  dwellDurationSec: number;
  orbitSpeedRadPerSec: number;
  dwellMotion?:
    | 'orbit'
    | 'foam-cruise'
    | 'moon-orbit'
    | 'l2-tour'
    | 'mars-rover-stop'
    | 'mars-sky-pan'
    | 'earth-moon-aim'
    | 'planet-moon-tour'
    | 'gelting-sky-pan';
}

export const JOURNEY_STAGES: JourneyStage[] = [
  {
    id: 'gelting-dike',
    index: 1,
    shortLabel: '1 · Deich Gelting',
    title: 'Landung auf dem Deich · Gammeldamm (Gelting)',
    scaleLabel: '620 km → Deich (54,76° N, 9,97° O)',
    caption:
      'Aus dem Orbit von Norden über die Flensburger Förde vorbei am Leuchtturm Falshöft direkt auf das Campingplatz-Häuschen zu und sanft auf den Deich (bei Tageslicht, 1-Klick auf Abendhimmel).',
    detail:
      'Wir fliegen aus nördlicher Richtung über Dänemark und die Geltinger Bucht ein, passieren dicht den rot-weißen Leuchtturm Falshöft, folgen dem Gammeldamm direkt zum Anmelde-Häuschen von Camping Ostseesonne samt Schranke und setzen sanft auf dem Deich auf. Per Button lässt sich jederzeit zwischen Tag und exaktem Abendhimmel umschalten.',
    highlights: ['Nordanflug über Falshöft', 'Ostseesonne-Häuschen & Schranke', 'Deich · Tag ↔ Abendhimmel'],
    domain: 'solar-system',
    solarBodyId: 'earth',
    solarMode: 'gelting-dike-land',
    flightDurationSec: 18.5,
    dwellDurationSec: 14.0,
    orbitSpeedRadPerSec: 0,
    dwellMotion: 'gelting-sky-pan',
  },
  {
    id: 'earth-orbit',
    index: 2,
    shortLabel: '2 · Erdumrundung',
    title: 'Start in den Orbit & volle Erdumrundung',
    scaleLabel: 'Deich → 620 km → Mondpeilung',
    caption:
      'Vom Deich heben wir ab zurück über die Ostsee in die Umlaufbahn – und umrunden die Erde einmal komplett bis zum Mond.',
    detail:
      'In ruhigem Steigflug verlassen wir Gammeldamm und Geltinger Bucht Richtung Weltraum und ziehen mit Blick auf Kontinente, Ozeane und Wolkenbänder eine volle Kreisbahn um die gesamte Erde, bis der Mond exakt über dem Horizont aufgeht.',
    highlights: ['Start vom Deich in den Orbit', '360°+ Erdumrundung', 'Zielpeilung direkt zum Mond'],
    domain: 'solar-system',
    solarBodyId: 'earth',
    solarMode: 'earth-orbit-align',
    flightDurationSec: 22.0,
    dwellDurationSec: 2.5,
    orbitSpeedRadPerSec: 0,
    dwellMotion: 'earth-moon-aim',
  },
  {
    id: 'moon-flyby',
    index: 3,
    shortLabel: '3 · Flug zum Mond',
    title: 'Gerader Kurvenflug zum Mond & 360°-Runde',
    scaleLabel: '384.400 km · Erde → Mond',
    caption:
      'Den Mond fest im Blick beschleunigen wir sauber am Erdhorizont vorbei direkt zum Mond – samt voller Umrundung.',
    detail:
      'Vom tangentialen Abflugpunkt gleitet die Kamera ohne Richtungswechsel in einer weiten, ruhigen Bahn direkt auf die leuchtende Mondkugel zu. Nach der Überquerung der 384.400 km umkreisen wir unseren Trabanten in voller Fahrt einmal rundum über Mare und Krater.',
    highlights: ['Direkter Vorwärtsflug', '384.400 km Distanz', '360°-Umrundung des Mondes'],
    domain: 'solar-system',
    solarBodyId: 'moon',
    solarMode: 'earth-launch-to-moon',
    flightDurationSec: 9.5,
    dwellDurationSec: 12.0,
    orbitSpeedRadPerSec: 0.52,
    dwellMotion: 'moon-orbit',
  },
  {
    id: 'l2-observatories',
    index: 4,
    shortLabel: '4 · L2 Teleskope',
    title: 'Lagrange-Punkt L2 · JWST, Roman, Euclid & Gaia',
    scaleLabel: '~1,5 Mio. km hinter der Erde · 3,9× Mondabstand',
    caption:
      'Am Gravitationsgleichgewicht L2 jenseits der Mondbahn umkreisen unsere Weltraumteleskope auf eigenen 3D-Halo- und Lissajous-Bahnen diesen Punkt.',
    detail:
      'Rund 1,5 Millionen Kilometer außerhalb der Erde — fast viermal weiter draußen als der Mond — liegt der Lagrange-Punkt L2. Auf großen Nord- und Süd-Halo-Orbits sowie engeren Lissajous-Bahnen bleiben James Webb, Nancy Grace Roman, ESA Euclid und Gaia außerhalb des Erdschattens im Dauersonnenlicht, während ihre Schutzschilde Sonne, Erde und Mond gemeinsam abschirmen.',
    highlights: ['JWST (6,5m Gold-Spiegel)', 'Nancy Grace Roman · ESA Euclid', 'Gaia DR3/DR4 · Halo-Orbit'],
    domain: 'solar-system',
    solarBodyId: 'l2',
    solarMode: 'l2-observatories',
    flightDurationSec: 8.5,
    dwellDurationSec: 12.0,
    orbitSpeedRadPerSec: 0.14,
    dwellMotion: 'l2-tour',
  },
  {
    id: 'mars-rovers',
    index: 5,
    shortLabel: '5 · Mars & 3D-Landung',
    title: 'Mars-Anflug & 3D-Landung bei Perseverance',
    scaleLabel: '~228 Mio. km → Jezero-Krater (1:1)',
    caption:
      'Hinab in den Jezero-Krater direkt neben Mars-Rover Perseverance und Hubschrauber Ingenuity — in echtem 1:1-Terrain.',
    detail:
      'Wir tauchen durch die dünne, rötliche Mars-Atmosphäre hinab direkt neben den Sechsrad-Rover Perseverance und den schwebenden Mars-Helikopter Ingenuity im Jezero-Krater. Zwischen Felsen, Sanddünen und Reifenspuren blicken wir in den butterscotchfarbenen Marshimmel mit kleinem Phobos.',
    highlights: ['3D-Landung Jezero-Krater', 'Perseverance & Ingenuity (1:1)', 'Butterscotch-Himmel & Phobos'],
    domain: 'solar-system',
    solarBodyId: 'mars',
    solarMode: 'mars-land',
    flightDurationSec: 9.5,
    dwellDurationSec: 12.5,
    orbitSpeedRadPerSec: 0,
    dwellMotion: 'mars-sky-pan',
  },
  {
    id: 'didymos-flyby',
    index: 6,
    shortLabel: '6 · Didymos & DART',
    title: 'Asteroidengürtel · (65803) Didymos & Dimorphos',
    scaleLabel: '~1,64 AE · Doppelasteroid + ESA Hera',
    caption:
      'Hinaus in den inneren Asteroidengürtel zu Didymos und Mond Dimorphos mit dem frischen NASA-DART-Einschlagskrater und ESA Hera.',
    detail:
      'Die NASA-Sonde DART schlug 2022 gezielt auf Dimorphos ein und lenkte erstmals die Bahn eines Asteroiden messbar ab. Rund um die beiden schuttbedeckten Himmelskörper glitzert eine feine Auswurffahne im Sonnenlicht, während ESA Hera die Vermessung durchführt.',
    highlights: ['DART-Einschlagskrater', 'Staubschweif & Felsbrocken', 'Raumsonde ESA Hera vor Ort'],
    domain: 'solar-system',
    solarMode: 'didymos-flyby',
    flightDurationSec: 9.0,
    dwellDurationSec: 9.0,
    orbitSpeedRadPerSec: 0.16,
    dwellMotion: 'orbit',
  },
  {
    id: 'jupiter-flyby',
    index: 7,
    shortLabel: '7 · Jupiter & Monde',
    title: 'Jupiter, NASA Juno & Galileische Monde',
    scaleLabel: '~778 Mio. km (5,2 AE) · Jupitersystem',
    caption:
      'Zum 4K-Gasriesen Jupiter mit Großen Roten Fleck, polarer Raumsonde Juno und Vulkanmond Io.',
    detail:
      'Zunächst bewundern wir die dynamisch ziehenden Wolkenbänder des größten Planeten im Sonnensystem sowie die drei riesigen Solarflügel der Polar-Sonde Juno. Danach schwenkt unsere Kamera hinaus zu Vulkanmond Io (mit glühenden Lavaspalten) sowie den Eiswelten Europa und Ganymed.',
    highlights: ['Ø 139.820 km (4K)', 'NASA Juno & Europa Clipper', 'Io-Vulkane · Europa · Ganymed'],
    domain: 'solar-system',
    solarBodyId: 'jupiter',
    solarMode: 'planet-flyby',
    flightDurationSec: 9.5,
    dwellDurationSec: 15.0,
    orbitSpeedRadPerSec: 0.14,
    dwellMotion: 'planet-moon-tour',
  },
  {
    id: 'saturn-flyby',
    index: 8,
    shortLabel: '8 · Saturn & Monde',
    title: 'Saturn, glitzernde Eisringe, Enceladus & Titan',
    scaleLabel: '~1,43 Mrd. km (9,5 AE) · Saturnsystem',
    caption:
      'Über Saturns funkelndes Ringsystem zu den aktiven Eisgeysiren des Enceladus und zum orange umhüllten Riesenmond Titan.',
    detail:
      'Millionen aus Wassereis bestehende Ringteilchen spannen sich über 282.000 km um Saturn. Nach dem Blick über Cassini-Teilung und Ringschatten besuchen wir direkt die Eisfontänen am Südpol von Enceladus sowie den von dichtem Stickstoff-Methan-Dunst umgebenen Riesenmond Titan.',
    highlights: ['4K Ringe + Eisglitzern', 'Enceladus Eisgeysire', 'Riesenmond Titan'],
    domain: 'solar-system',
    solarBodyId: 'saturn',
    solarMode: 'planet-flyby',
    flightDurationSec: 9.5,
    dwellDurationSec: 15.0,
    orbitSpeedRadPerSec: 0.14,
    dwellMotion: 'planet-moon-tour',
  },
  {
    id: 'uranus-flyby',
    index: 9,
    shortLabel: '9 · Uranus & Titania',
    title: 'Eisriese Uranus & Mond Titania',
    scaleLabel: '~2,87 Mrd. km (19,2 AE) · Eisriese',
    caption:
      'Vorbei am türkisblauen Eisriesen Uranus mit seiner extrem gekippten Rotationsachse und dem größten Mond Titania.',
    detail:
      'Uranus rollt fast liegend mit 97,8° Achsneigung auf seiner Bahn um die Sonne, begleitet von einem zarten vertikalen Ringsystem. Im Vorbeiflug besuchen wir auch seinen größten Eis-Gesteins-Mond Titania.',
    highlights: ['97,8° Achsneigung', 'Zarte vertikale Ringe', 'Eismond Titania'],
    domain: 'solar-system',
    solarBodyId: 'uranus',
    solarMode: 'planet-flyby',
    flightDurationSec: 9.0,
    dwellDurationSec: 9.5,
    orbitSpeedRadPerSec: 0.14,
    dwellMotion: 'planet-moon-tour',
  },
  {
    id: 'neptune-flyby',
    index: 10,
    shortLabel: '10 · Neptun & Triton',
    title: 'Sturmwelt Neptun & Eismond Triton',
    scaleLabel: '~4,50 Mrd. km (30,1 AE) · Außenposten',
    caption:
      'Am äußersten Riesenplaneten Neptun toben Überschallstürme – umkreist vom rückläufigen Eismond Triton.',
    detail:
      'In 4,5 Milliarden Kilometern Sonnenabstand empfängt Neptun nur rund ein Tausendstel des irdischen Sonnenlichts, leuchtet jedoch durch Methan tiefkobaltblau. Vor dem Übergang in die Gesamtschau werfen wir einen nahen Blick auf seinen eingefangenen Kuipergürtel-Mond Triton.',
    highlights: ['30,1 AE · 4,5 Mrd. km', 'Stürme bis 2.100 km/h', 'Rückläufiger Mond Triton'],
    domain: 'solar-system',
    solarBodyId: 'neptune',
    solarMode: 'planet-flyby',
    flightDurationSec: 9.0,
    dwellDurationSec: 9.5,
    orbitSpeedRadPerSec: 0.14,
    dwellMotion: 'planet-moon-tour',
  },
  {
    id: 'solar-system',
    index: 11,
    shortLabel: '11 · Sonnensystem & Sonden',
    title: 'Unser Sonnensystem · Heliopause & Voyager 1',
    scaleLabel: '~150 Einh. · Bis 167 AE Heliopause',
    caption: 'Gesamtblick auf alle acht Planetenbahnen samt aktivem Kometen, äußerer Heliopause und Voyager 1 im interstellaren Raum.',
    detail:
      'Alle acht Planeten kreisen nahezu in der Ekliptik-Ebene um die Sonne. Weiter außen zieht ein aktiver Doppelschweif-Komet seine Bahn, während New Horizons im Kuipergürtel und Voyager 1 & 2 jenseits der schützenden Heliopause in den interstellaren Raum vorstoßen.',
    highlights: ['8 Planeten + 14 Sonden', 'Doppelschweif-Komet & Heliopause', 'Voyager 1 (~167 AE)'],
    domain: 'solar-system',
    flightDurationSec: 8.0,
    dwellDurationSec: 6.5,
    orbitSpeedRadPerSec: 0.045,
  },
  {
    id: 'nebula-corridor',
    index: 12,
    shortLabel: '12 · Nebel (Roman & JWST)',
    title: 'Milchstraßen-Band & Roman/JWST-Nebel-Korridor',
    scaleLabel: '~1.450 Lj · Orion, Adler & Carina',
    caption:
      'Hinaus entlang unserer Galaxien-Ebene durch hochauflösende Nancy-Grace-Roman- (Dez. 2026), JWST- und Hubble-Nebel mit Parallaxen-Tiefeneffekt.',
    detail:
      'In wenigen hundert bis tausend Lichtjahren Entfernung durchqueren wir den lokalen Orion-Arm. Leuchtende Gas- und Staubwolken wie der Orionnebel (brandneues Roman-First-Light-Panorama Dez. 2026), Adler- und Carinanebel schalten in der Nähe stufenlos auf 4K-Details um.',
    highlights: ['Orion (Roman Dez. 2026) · Carina', 'JWST · Hubble · 2.5D-Tiefe', 'Sternentstehung im Orion-Arm'],
    domain: 'interstellar',
    flightDurationSec: 8.2,
    dwellDurationSec: 8.5,
    orbitSpeedRadPerSec: 0.04,
  },
  {
    id: 'milky-way',
    index: 13,
    shortLabel: '13 · Milchstraße & Sgr A*',
    title: 'Unsere Milchstraße & Sagittarius A*',
    scaleLabel: '~123.000 Lj · Balkenspirale',
    caption:
      '100–400 Milliarden Sterne in vier Spiralarmen, rel. Schwarzes Loch Sagittarius A* im Kern und beide Magellanschen Wolken.',
    detail:
      'Aus der staubigen Scheibe hinaus öffnet sich der Blick auf unsere Heimatgalaxie: eine Balkenspirale mit dem supermassereichen Schwarzen Loch Sagittarius A* im Zentrum, eingebettet in das Roman-Infrarotpanorama des Milchstraßenherzens (Dez. 2026). Unsere Sonne liegt ~26.700 Lj weit draußen.',
    highlights: ['Ø ~105.000 Lj', 'Sgr A* + Roman Herz-Panorama', 'Sonne: 26.700 Lj vom Kern'],
    domain: 'interstellar',
    galacticId: 'milky-way',
    flightDurationSec: 9.8,
    dwellDurationSec: 8.5,
    orbitSpeedRadPerSec: 0.045,
  },
  {
    id: 'local-group',
    index: 14,
    shortLabel: '14 · Lokale Gruppe',
    title: 'Die Lokale Gruppe',
    scaleLabel: '~2,5 Mio. Lj · Galaxiengruppe',
    caption:
      'Milchstraße, 4K-Andromedagalaxie (M31) und Dreiecksnebel (M33) auf gravitativer Annäherung.',
    detail:
      'Unsere Galaxis bildet zusammen mit Andromeda (~2,5 Mio. Lj entfernt), dem Dreiecksnebel und über 50 Zwerggalaxien ein gravitativ gebundenes System. Mit rund 110 km/s nähern sich Milchstraße und Andromeda an und werden in ~4,5 Milliarden Jahren verschmelzen.',
    highlights: ['M31 Andromeda (4K): 2,54 Mio. Lj', '> 50 Zwerggalaxien', 'Verschmelzung in ~4,5 Mrd. J.'],
    domain: 'interstellar',
    galacticId: 'local-group',
    flightDurationSec: 7.8,
    dwellDurationSec: 8.0,
    orbitSpeedRadPerSec: 0.04,
  },
  {
    id: 'neighbor-galaxies',
    index: 15,
    shortLabel: '15 · 25 Galaxien',
    title: 'Kosmische Nachbarschaft',
    scaleLabel: '~105 Mio. Lj · 25 Foto-Galaxien',
    caption:
      '25 reale Nachbargalaxien von Centaurus A über Sombrero bis Whirlpool – dahinter taucht das tiefe 2MRS-Feld auf.',
    detail:
      'Jenseits der Lokalen Gruppe erstrecken sich markante Galaxien-Gruppen sowie majestätische Einzelgänger wie Sombrero (M104), Centaurus A und Whirlpool (M51) mit hochauflösenden Nahansichten — im Übergang zum Virgo-Galaxienhaufen.',
    highlights: ['25 reale Observatoriums-Fotos', 'M51 · M104 · Centaurus A (4K)', 'Übergang zum Virgo-Haufen'],
    domain: 'interstellar',
    galacticId: 'cosmos-all',
    flightDurationSec: 8.0,
    dwellDurationSec: 8.0,
    orbitSpeedRadPerSec: 0.04,
  },
  {
    id: 'deep-field',
    index: 16,
    shortLabel: '16 · Galaxienmeer',
    title: 'Galaxienmeer (Roman Abell 3128 & Hubble Deep Field)',
    scaleLabel: '~225 Mio. Lj · Deep Field',
    caption:
      'Hunderte Spiral-, Balken- und Ellipsengalaxien schweben vor Nancy Grace Romans erstem Tiefenfeld-Panorama von Abell 3128 (Dez. 2026).',
    detail:
      'Richtet ein Weltraumteleskop wie NASA Roman oder Hubble seinen Blick tief in den Raum, füllt sich das Bild mit tausenden ganzen Galaxien. Jeder einzelne Lichtpunkt hier beherbergt hunderte Milliarden eigene Sonnen und mögliche Planetensysteme.',
    highlights: ['Roman Abell 3128 (Dez. 2026)', 'Tausende Galaxien in 3D', 'Hubble Deep Field'],
    domain: 'interstellar',
    galacticId: 'deep-field',
    flightDurationSec: 8.2,
    dwellDurationSec: 9.5,
    orbitSpeedRadPerSec: 0.038,
  },
  {
    id: 'laniakea',
    index: 17,
    shortLabel: '17 · Laniakea',
    title: 'Laniakea & 2MRS-Galaxienhimmel',
    scaleLabel: '~430 Mio. Lj · 43.486 Galaxien',
    caption:
      'Unser Superhaufen mit Virgo, Großem Attraktor und Coma – dargestellt aus 43.486 realen 2MRS-Galaxien.',
    detail:
      'Laniakea (hawaiisch für „unermesslicher Himmel“) ist das rund 520 Millionen Lichtjahre große gravitative Einzugsgebiet unserer Milchstraße. Auf flussähnlichen Bahnen strömen Zehntausende Galaxien aus den Leerräumen auf das gemeinsame Schwerezentrum beim Großen Attraktor zu.',
    highlights: ['43.486 echte 2MRS-Galaxien', 'Virgo · Coma · Shapley', 'Ø ~520 Mio. Lj Becken'],
    domain: 'interstellar',
    galacticId: 'laniakea',
    flightDurationSec: 8.0,
    dwellDurationSec: 8.5,
    orbitSpeedRadPerSec: 0.038,
  },
  {
    id: 'cosmic-web',
    index: 18,
    shortLabel: '18 · Kosmos-Schaum',
    title: 'Kosmischer Schaum (Cosmic Web)',
    scaleLabel: '~3,8 Mrd. Lj · Filamente & Voids',
    caption:
      'Leuchtende Galaxien-Filamente, neblige Schwaden und Superhaufen-Knoten umspannen gigantische dunkle Leerräume (Voids).',
    detail:
      'Auf Skalen von Milliarden Lichtjahren ordnet sich alle Materie entlang feiner Fäden wie Seifenschaum an. Entlang eines Gerüsts aus Dunkler Materie entstehen dichte Galaxienwände und Knotenpunkte, während dazwischen hunderte Millionen Lichtjahre breite kosmische Voids fast leer bleiben.',
    highlights: ['Dunkle-Materie-Filamente', 'Gigantische Leerräume (Voids)', 'Sloan Great Wall (~1,37 Mrd. Lj)'],
    domain: 'interstellar',
    galacticId: 'cosmic-web',
    flightDurationSec: 10.5,
    dwellDurationSec: 16.5,
    orbitSpeedRadPerSec: 0.115,
    dwellMotion: 'foam-cruise',
  },
  {
    id: 'observable-universe',
    index: 19,
    shortLabel: '19 · Universum (CMB)',
    title: 'Beobachtbares Universum (Planck CMB)',
    scaleLabel: '93 Mrd. Lj Ø · 13,8 Mrd. J. Licht',
    caption:
      'Durch Raumexpansion 46,5 Mrd. Lj Radius bei 13,8 Mrd. Jahren Alter – umhüllt vom ersten Echo des Urknalls.',
    detail:
      'Warum misst das beobachtbare Universum 93 Milliarden Lichtjahre Durchmesser, obwohl es erst 13,8 Milliarden Jahre alt ist? Während das älteste Licht zu uns unterwegs war, dehnte sich der Raum selbst beständig aus. Ganz außen zeigt die ESA-Planck-Karte (CMB) das Nachglühen 380.000 Jahre nach dem Urknall – die Keime aller heutigen Galaxien.',
    highlights: ['93 Mrd. Lj Ø (Expansion)', '13,8 Mrd. J. Lichtlaufzeit', 'ESA Planck CMB (380.000 J. n. Urknall)'],
    domain: 'interstellar',
    galacticId: 'observable-universe',
    flightDurationSec: 9.2,
    dwellDurationSec: 10.0,
    orbitSpeedRadPerSec: 0.035,
  },
];

const ENTDECKER_INSERTS: Array<{ afterId: string; stage: Omit<JourneyStage, 'index'> }> = [
  {
    afterId: 'neptune-flyby',
    stage: {
      id: 'pluto-kuiper',
      shortLabel: 'Pluto & Charon',
      title: 'Pluto & Charon im Kuipergürtel',
      scaleLabel: '~39,5 AE · Doppel-Zwergplanet',
      caption:
        'Am Rand unseres Sonnensystems umkreisen sich Pluto und Charon um einen gemeinsamen Schwerpunkt – mit dem hellen Eisherz Sputnik Planitia.',
      detail:
        'Fast sechs Milliarden Kilometer von der Sonne entfernt schwebt der berühmteste Doppel-Zwergplanet im Kuipergürtel. Stickstoff-Gletscher, roter Tholin-Schnee und ein blauer Methan-Dunstschleier erwarten unseren Besuch vor dem Übergang in die Gesamtschau.',
      highlights: ['39,5 AE · 5,9 Mrd. km', 'Eisherz „Sputnik Planitia“', 'Doppel-Zwergplanet Pluto & Charon'],
      domain: 'solar-system',
      exoticSolarId: 'pluto',
      flightDurationSec: 7.0,
      dwellDurationSec: 9.0,
      orbitSpeedRadPerSec: 0.28,
    },
  },
  {
    afterId: 'solar-system',
    stage: {
      id: 'trappist1-exoplanets',
      shortLabel: 'TRAPPIST-1',
      title: 'Exoplaneten-System TRAPPIST-1',
      scaleLabel: '40,7 Lj · 7 erdgroße Welten',
      caption:
        'Unser erster Stopp bei einem fremden Stern: Gleich sieben felsige Exoplaneten kreisen um diesen kompakten Roten Zwerg – drei in der grünen Lebenszone.',
      detail:
        'Nur 40,7 Lichtjahre entfernt liegt eines der aufregendsten Planetensysteme der Astronomie. Alle sieben Planeten b bis h kreisen so dicht um ihren kühlen M8V-Zwergstern, dass das gesamte System locker in die Merkurbahn passen würde.',
      highlights: ['40,7 Lj · Sternbild Wassermann', '7 Gesteinsplaneten (3 habitabel)', 'Passt komplett in Merkurbahn'],
      domain: 'interstellar',
      exoticStarId: 'trappist1',
      flightDurationSec: 6.5,
      dwellDurationSec: 9.5,
      orbitSpeedRadPerSec: 0.22,
    },
  },
  {
    afterId: 'nebula-corridor',
    stage: {
      id: 'crab-pulsar-m1',
      shortLabel: 'Krebs-Pulsar (M1)',
      title: 'Krebs-Pulsar PSR B0531+21 im M1-Herz',
      scaleLabel: '~6.500 Lj · 30×/s Neutronenstern',
      caption:
        'Tief im Inneren des Krebsnebels peitscht ein 20 km kleiner Neutronenstern 30-mal pro Sekunde zwei Leuchtturm-Strahlen durch seinen Schock-Torus.',
      detail:
        'Entstanden bei der Supernova des Jahres 1054 n. Chr., vereint der Krebs-Pulsar rund 1,4 Sonnenmassen in einer stadtgroßen Kugel. Geneigte Magnetfeld-Dipole und relativistische Jets laden den gesamten Supernova-Überrest ringsum mit Energie auf.',
      highlights: ['Ø 20 km · 30,2 Hz Rotation', 'Synchrotron-Torus & Dipolfeld', 'Mitten im Krebsnebel (M1)'],
      domain: 'interstellar',
      exoticStarId: 'crab-pulsar',
      flightDurationSec: 6.8,
      dwellDurationSec: 9.5,
      orbitSpeedRadPerSec: 0.25,
    },
  },
  {
    afterId: 'milky-way',
    stage: {
      id: 'tarantula-lmc',
      shortLabel: 'Tarantelnebel (LMC)',
      title: 'Tarantelnebel (30 Doradus) & Superhaufen R136',
      scaleLabel: '~160.000 Lj · Gr. Magellansche Wolke',
      caption:
        'In der Großen Magellanschen Wolke lodert die mächtigste Sternenwiege der Lokalen Gruppe – gespeist von den massereichsten bekannten Riesensternen.',
      detail:
        'Rund 1.000 Lichtjahre weit spannen sich glühende Wasserstoff-Filamente um die türkise Superblase von R136. Wäre der Tarantelnebel uns so nah wie der Orionnebel, würden seine Sterne nachts auf der Erde Schatten werfen.',
      highlights: ['Spannweite ~1.000 Lichtjahre', 'R136 Hyperriesen (>200 M☉)', 'In der Magellanschen Wolke'],
      domain: 'interstellar',
      deepSkySculptureId: 'tarantula-nebula',
      flightDurationSec: 7.2,
      dwellDurationSec: 9.5,
      orbitSpeedRadPerSec: 0.18,
    },
  },
  {
    afterId: 'laniakea',
    stage: {
      id: 'gw150914-merger',
      shortLabel: 'GW150914 (Wellen)',
      title: 'GW150914 · Verschmelzende Schwarze Löcher',
      scaleLabel: '~1,3 Mrd. Lj · Raumzeit-Kräuselung',
      caption:
        'Zwei Schwarze Löcher umkreisen einander kurz vor der Kollision mit halber Lichtgeschwindigkeit und schicken spiralende Gravitationswellen durch das All.',
      detail:
        'Das historische LIGO-Ereignis vom 14. September 2015: Ein 36-M☉- und ein 29-M☉-Schwarzes Loch verschmelzen zu 62 Sonnenmassen — die fehlenden 3 Sonnenmassen strahlen binnen 0,2 Sekunden als reine Kräuselung der Raumzeit davon.',
      highlights: ['36 M☉ + 29 M☉ → 62 M☉ Loch', '3 Sonnenmassen Gravitationswellen', 'LIGO Erstnachweis (2015)'],
      domain: 'interstellar',
      extremeCosmosId: 'gw150914',
      flightDurationSec: 7.8,
      dwellDurationSec: 10.5,
      orbitSpeedRadPerSec: 0.22,
    },
  },
];

export const EXTENDED_JOURNEY_STAGES: JourneyStage[] = (() => {
  const list: JourneyStage[] = [];
  for (const base of JOURNEY_STAGES) {
    list.push({ ...base });
    const ins = ENTDECKER_INSERTS.find((e) => e.afterId === base.id);
    if (ins) {
      list.push({ ...ins.stage, index: 0 });
    }
  }
  return list.map((st, idx) => ({
    ...st,
    index: idx + 1,
    shortLabel: `${idx + 1} · ${st.shortLabel.replace(/^\d+\s*·\s*/, '')}`,
  }));
})();

export type JourneyPhase = 'idle' | 'flying' | 'dwelling' | 'paused' | 'completed';
export type JourneyDirection = 'forward' | 'reverse';

export interface JourneySnapshot {
  preset: JourneyPreset;
  stageCount: number;
  phase: JourneyPhase;
  direction: JourneyDirection;
  stageIndex: number;
  stage: JourneyStage;
  progress: number;
  running: boolean;
}

export interface JourneyDriver {
  flyToStage: (stage: JourneyStage, fromStage: JourneyStage | null, cinematic: boolean) => void;
  prewarmStage?: (stage: JourneyStage) => void;
  pauseCameraMotion?: () => void;
  isCameraMoving: () => boolean;
  applyOrbitDrift: (
    dt: number,
    radPerSec: number,
    stage?: JourneyStage,
    dwellProgress?: number
  ) => void;
  onStateChange: (snap: JourneySnapshot) => void;
}

function clamp01(t: number): number {
  return Math.max(0, Math.min(1, t));
}

export class CosmicJourneyController {
  public preset: JourneyPreset = 'compact';
  public phase: JourneyPhase = 'idle';
  public direction: JourneyDirection = 'forward';
  public stageIndex = 0;
  public activeStageIndex: number | null = null;

  private guidedMode = false;
  private pausedFrom: 'flying' | 'dwelling' = 'dwelling';
  private stageElapsed = 0;
  private dwellElapsed = 0;
  private progress = 0;
  private readonly driver: JourneyDriver;

  constructor(driver: JourneyDriver) {
    this.driver = driver;
  }

  public getStages(): readonly JourneyStage[] {
    return this.preset === 'extended' ? EXTENDED_JOURNEY_STAGES : JOURNEY_STAGES;
  }

  public setPreset(preset: JourneyPreset): void {
    if (this.preset === preset) return;
    this.preset = preset;
    if (this.phase !== 'idle') {
      this.stop();
      return;
    }
    this.stageIndex = 0;
    this.progress = 0;
    this.notify();
  }

  public getSnapshot(): JourneySnapshot {
    const stages = this.getStages();
    const stage = stages[this.stageIndex] ?? stages[0];
    return {
      preset: this.preset,
      stageCount: stages.length,
      phase: this.phase,
      direction: this.direction,
      stageIndex: this.stageIndex,
      stage,
      progress: this.progress,
      running: this.phase === 'flying' || this.phase === 'dwelling',
    };
  }

  public start(startIndex = 0): void {
    this.direction = 'forward';
    this.startStage(startIndex, true);
  }

  public startReverse(startIndex?: number): void {
    const idx = startIndex ?? this.getStages().length - 1;
    this.direction = 'reverse';
    this.startStage(idx, true);
  }

  public pause(): void {
    if (this.phase === 'flying' || this.phase === 'dwelling') {
      this.pausedFrom = this.phase;
      this.phase = 'paused';
      this.driver.pauseCameraMotion?.();
      this.notify();
    }
  }

  public togglePlayPause(): void {
    if (this.phase === 'idle' || this.phase === 'completed') {
      this.start(0);
      return;
    }
    if (this.phase === 'flying' || this.phase === 'dwelling') {
      this.pause();
      return;
    }
    if (this.phase === 'paused') {
      if (!this.guidedMode) {
        this.guidedMode = true;
      }
      if (this.pausedFrom === 'flying' && !this.driver.isCameraMoving()) {
        this.startStage(this.stageIndex, true);
        return;
      }
      this.phase = this.driver.isCameraMoving() ? 'flying' : this.pausedFrom;
      this.notify();
    }
  }

  public stop(): void {
    this.phase = 'idle';
    this.direction = 'forward';
    this.guidedMode = false;
    this.activeStageIndex = null;
    this.stageElapsed = 0;
    this.dwellElapsed = 0;
    this.progress = 0;
    this.notify();
  }

  public next(): void {
    const stages = this.getStages();
    if (this.stageIndex + 1 >= stages.length) {
      if (this.guidedMode) {
        this.phase = 'completed';
        this.guidedMode = false;
        this.progress = 1;
        this.notify();
      } else {
        this.startStage(0, false);
      }
      return;
    }
    this.startStage(this.stageIndex + 1, this.guidedMode && this.phase !== 'idle');
  }

  public prev(): void {
    const prevIdx = Math.max(0, this.stageIndex - 1);
    this.startStage(prevIdx, this.guidedMode && this.phase !== 'idle');
  }

  public flySingleStage(index: number): void {
    const keepGuided = this.phase === 'flying' || this.phase === 'dwelling' || this.phase === 'paused';
    this.startStage(index, keepGuided);
  }

  public pauseOnUserInteraction(): void {
    if (!this.guidedMode) return;
    if (this.phase === 'flying' || this.phase === 'dwelling') {
      this.pausedFrom = this.phase;
      this.phase = 'paused';
      this.notify();
    }
  }

  public update(dt: number): void {
    if (this.phase !== 'flying' && this.phase !== 'dwelling') return;

    const step = Math.max(0, Math.min(dt, 0.2));
    const stages = this.getStages();
    const stage = stages[this.stageIndex] ?? stages[0];

    if (this.phase === 'flying') {
      this.stageElapsed += step;
      this.progress = clamp01((this.stageElapsed / Math.max(0.5, stage.flightDurationSec)) * 0.45);

      if (this.stageElapsed >= 0.35 && !this.driver.isCameraMoving()) {
        if (!this.guidedMode) {
          this.phase = 'idle';
          this.progress = 1;
          this.notify();
          return;
        }
        this.phase = 'dwelling';
        this.dwellElapsed = 0;
        this.progress = 0.45;
        this.notify();
        return;
      }

      this.driver.onStateChange(this.getSnapshot());
      return;
    }

    // phase === 'dwelling'
    this.dwellElapsed += step;
    const dwellProgress = clamp01(this.dwellElapsed / Math.max(0.5, stage.dwellDurationSec));
    this.driver.applyOrbitDrift(step, stage.orbitSpeedRadPerSec, stage, dwellProgress);
    this.progress = clamp01(0.45 + dwellProgress * 0.55);

    if (this.dwellElapsed >= stage.dwellDurationSec) {
      const nextIndex = this.direction === 'reverse' ? this.stageIndex - 1 : this.stageIndex + 1;
      if (nextIndex >= 0 && nextIndex < stages.length) {
        this.startStage(nextIndex, true);
      } else {
        this.phase = 'completed';
        this.guidedMode = false;
        this.progress = 1;
        this.notify();
      }
      return;
    }

    this.driver.onStateChange(this.getSnapshot());
  }

  private startStage(index: number, guided: boolean): void {
    const stages = this.getStages();
    const clamped = Math.max(0, Math.min(stages.length - 1, index));
    const fromStage = this.activeStageIndex !== null ? stages[this.activeStageIndex] : null;
    const targetStage = stages[clamped];

    this.stageIndex = clamped;
    this.activeStageIndex = clamped;
    this.guidedMode = guided;
    this.phase = 'flying';
    this.stageElapsed = 0;
    this.dwellElapsed = 0;
    this.progress = 0;

    this.driver.prewarmStage?.(targetStage);
    const stepDir = this.direction === 'reverse' ? -1 : 1;
    const look1 = stages[clamped + stepDir];
    if (look1) this.driver.prewarmStage?.(look1);
    const look2 = stages[clamped + stepDir * 2];
    if (look2) this.driver.prewarmStage?.(look2);

    this.driver.flyToStage(targetStage, fromStage, guided);
    this.notify();
  }

  private notify(): void {
    this.driver.onStateChange(this.getSnapshot());
  }
}
