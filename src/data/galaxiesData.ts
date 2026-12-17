import * as THREE from 'three';
import { raDecToSceneDir } from './nebulaeData.ts';

export type GalaxyGroup = 'local-group' | 'nearby' | 'extended';

export interface GalaxyDefinition {
  id: string;
  name: string;
  shortLabel: string;
  catalog: string;
  kindLabel: string;
  group: GalaxyGroup;
  raHours: number;
  decDeg: number;
  distLy: number;
  diameterLy: number;
  aspect: number;
  visualScale: number;
  tiltDeg: number;
  rollDeg: number;
  primaryColor: string;
  photoMap: string;
  photoCredit: string;
  description: string;
  facts: Array<[string, string]>;
  dir: [number, number, number];
  posLy: [number, number, number];
}

interface RawGalaxySeed {
  id: string;
  name: string;
  shortLabel: string;
  catalog: string;
  kindLabel: string;
  group: GalaxyGroup;
  raHours: number;
  decDeg: number;
  distLy: number;
  diameterLy: number;
  aspect: number;
  visualScale: number;
  tiltDeg: number;
  rollDeg: number;
  primaryColor: string;
  photoMap: string;
  photoCredit: string;
  description: string;
  facts: Array<[string, string]>;
}

const RAW_GALAXIES: RawGalaxySeed[] = [
  {
    id: 'barnards-galaxy',
    name: 'Barnards Galaxie',
    shortLabel: 'Barnard (NGC 6822)',
    catalog: 'NGC 6822 · IC 4895',
    kindLabel: 'Balken-Zwerggalaxie · Typ IB(s)m',
    group: 'local-group',
    raHours: 19.749,
    decDeg: -14.803,
    distLy: 1_630_000,
    diameterLy: 14_000,
    aspect: 1.104,
    visualScale: 1.75,
    tiltDeg: 8,
    rollDeg: -6,
    primaryColor: '#98c4ff',
    photoMap: '/textures/galaxies/barnards-galaxy.jpg',
    photoCredit: 'ESO / WFI',
    description:
      'Isolierte irreguläre Zwerggalaxie der Lokalen Gruppe voller junger blauer Sterne und leuchtender Wasserstoffnebel.',
    facts: [
      ['Sternbild', 'Schütze (Sagittarius)'],
      ['Sterne', '~10 Millionen'],
      ['Entdecker', 'E. E. Barnard (1884)'],
    ],
  },
  {
    id: 'andromeda',
    name: 'Andromedagalaxie (M31)',
    shortLabel: 'Andromeda (M31)',
    catalog: 'M31 · NGC 224',
    kindLabel: 'Spiralgalaxie · Typ SA(s)b',
    group: 'local-group',
    raHours: 0.7123,
    decDeg: 41.269,
    distLy: 2_537_000,
    diameterLy: 220_000,
    aspect: 2.753,
    visualScale: 1.45,
    tiltDeg: 10,
    rollDeg: -8,
    primaryColor: '#ffd49e',
    photoMap: '/textures/galaxies/andromeda.jpg',
    photoCredit: 'NOIRLab / KPNO / A. Block',
    description:
      'Größte Galaxie der Lokalen Gruppe und unsere nächste große Spiralnachbarin; in ~4,5 Milliarden Jahren wird sie mit der Milchstraße verschmelzen.',
    facts: [
      ['Sternbild', 'Andromeda'],
      ['Sterne', '~1 Billion'],
      ['Begleiter', 'M32, M110 (im Bild sichtbar)'],
    ],
  },
  {
    id: 'triangulum',
    name: 'Dreiecksnebel (M33)',
    shortLabel: 'Triangulum (M33)',
    catalog: 'M33 · NGC 598',
    kindLabel: 'Spiralgalaxie · Typ SA(s)cd',
    group: 'local-group',
    raHours: 1.5641,
    decDeg: 30.66,
    distLy: 2_730_000,
    diameterLy: 61_000,
    aspect: 1.192,
    visualScale: 1.45,
    tiltDeg: 12,
    rollDeg: 14,
    primaryColor: '#ff90b8',
    photoMap: '/textures/galaxies/triangulum.jpg',
    photoCredit: 'ESO / VST',
    description:
      'Drittgrößte Galaxie der Lokalen Gruppe – berühmt für tausende rötliche Sternentstehungsregionen (H-II-Gebiete wie NGC 604) und lockere Spiralarme.',
    facts: [
      ['Sternbild', 'Dreieck (Triangulum)'],
      ['Sterne', '~40 Milliarden'],
      ['Typ', 'Ungebalkte Spirale'],
    ],
  },
  {
    id: 'ngc300',
    name: 'NGC 300',
    shortLabel: 'NGC 300',
    catalog: 'NGC 300 · Caldwell 70',
    kindLabel: 'Spiralgalaxie · Typ SA(s)d',
    group: 'nearby',
    raHours: 0.9148,
    decDeg: -37.684,
    distLy: 6_100_000,
    diameterLy: 94_000,
    aspect: 1.0,
    visualScale: 1.5,
    tiltDeg: 10,
    rollDeg: 6,
    primaryColor: '#a6ccff',
    photoMap: '/textures/galaxies/ngc300.jpg',
    photoCredit: 'ESO / WFI',
    description:
      'Eine der uns nächsten Spiralgalaxien außerhalb der Lokalen Gruppe im Übergangsraum zur Sculptor-Gruppe – dem Dreiecksnebel M33 verblüffend ähnlich.',
    facts: [
      ['Sternbild', 'Bildhauer (Sculptor)'],
      ['Gruppe', 'Vordergrund Sculptor-Gruppe'],
      ['Besonderheit', 'Zahlreiche H-II-Sternwiegen'],
    ],
  },
  {
    id: 'ic342',
    name: 'Verborgene Galaxie (IC 342)',
    shortLabel: 'IC 342',
    catalog: 'IC 342 · Caldwell 5',
    kindLabel: 'Spiralgalaxie · Typ SAB(rs)cd',
    group: 'nearby',
    raHours: 3.7801,
    decDeg: 68.096,
    distLy: 10_700_000,
    diameterLy: 75_000,
    aspect: 1.009,
    visualScale: 1.5,
    tiltDeg: 12,
    rollDeg: -8,
    primaryColor: '#ffd89e',
    photoMap: '/textures/galaxies/ic342.jpg',
    photoCredit: 'NOIRLab / KPNO',
    description:
      'Wäre sie nicht hinter dichtem Staubband der Milchstraße verborgen, wäre IC 342 eine der hellsten Galaxien an unserem Nachthimmel.',
    facts: [
      ['Sternbild', 'Giraffe (Camelopardalis)'],
      ['Gruppe', 'IC 342 / Maffei-Gruppe'],
      ['Besonderheit', 'Nahe am galaktischen Äquator'],
    ],
  },
  {
    id: 'sculptor',
    name: 'Sculptor-Galaxie',
    shortLabel: 'Sculptor (NGC 253)',
    catalog: 'NGC 253 · Silberdollar-Galaxie',
    kindLabel: 'Starburst-Spiralgalaxie · Typ SAB(s)c',
    group: 'nearby',
    raHours: 0.7926,
    decDeg: -25.288,
    distLy: 11_400_000,
    diameterLy: 90_000,
    aspect: 1.103,
    visualScale: 1.55,
    tiltDeg: 6,
    rollDeg: 4,
    primaryColor: '#d9c4ff',
    photoMap: '/textures/galaxies/sculptor.jpg',
    photoCredit: 'ESO / WFI',
    description:
      'Eines der hellsten Mitglieder der Sculptor-Gruppe mit extrem staubreicher Scheibe und intensiver Sternentstehung.',
    facts: [
      ['Sternbild', 'Bildhauer (Sculptor)'],
      ['Gruppe', 'Sculptor-Gruppe'],
      ['Besonderheit', 'Extreme Starburst-Aktivität'],
    ],
  },
  {
    id: 'ngc4945',
    name: 'NGC 4945',
    shortLabel: 'NGC 4945',
    catalog: 'NGC 4945 · Caldwell 83',
    kindLabel: 'Balkenspirale in Kantenansicht · Typ SB(s)cd',
    group: 'nearby',
    raHours: 13.0908,
    decDeg: -49.468,
    distLy: 11_700_000,
    diameterLy: 70_000,
    aspect: 1.0,
    visualScale: 1.55,
    tiltDeg: 8,
    rollDeg: -10,
    primaryColor: '#ffcaa0',
    photoMap: '/textures/galaxies/ngc4945.jpg',
    photoCredit: 'ESO / WFI',
    description:
      'Hell leuchtende Kantengalaxie der Centaurus-A-Gruppe, die strukturell stark der Milchstraße ähnelt – allerdings mit hochaktivem Starburst-Kern.',
    facts: [
      ['Sternbild', 'Zentaur (Centaurus)'],
      ['Gruppe', 'Centaurus-A / M83-Gruppe'],
      ['Kern', 'Stark verhüllter Seyfert-2-Kern'],
    ],
  },
  {
    id: 'm81',
    name: 'Bode-Galaxie (M81)',
    shortLabel: 'M81 Bode',
    catalog: 'M81 · NGC 3031',
    kindLabel: 'Grand-Design-Spiralgalaxie · Typ SA(s)ab',
    group: 'nearby',
    raHours: 9.9259,
    decDeg: 69.065,
    distLy: 11_800_000,
    diameterLy: 96_000,
    aspect: 1.488,
    visualScale: 1.45,
    tiltDeg: 10,
    rollDeg: -10,
    primaryColor: '#ffe0a8',
    photoMap: '/textures/galaxies/m81.jpg',
    photoCredit: 'NASA / ESA Hubble',
    description:
      'Musterbeispiel einer symmetrischen Grand-Design-Spiralgalaxie im Großen Bären, gravitationsgekoppelt mit der Nachbargalaxie M82.',
    facts: [
      ['Sternbild', 'Großer Bär (Ursa Major)'],
      ['Gruppe', 'M81-Gruppe'],
      ['Kern', 'Aktives supermassereiches SL'],
    ],
  },
  {
    id: 'm82',
    name: 'Zigarrengalaxie (M82)',
    shortLabel: 'M82 Zigarre',
    catalog: 'M82 · NGC 3034',
    kindLabel: 'Starburst-Galaxie · Typ I0',
    group: 'nearby',
    raHours: 9.9312,
    decDeg: 69.68,
    distLy: 12_000_000,
    diameterLy: 41_000,
    aspect: 1.284,
    visualScale: 1.6,
    tiltDeg: 8,
    rollDeg: 12,
    primaryColor: '#ff7068',
    photoMap: '/textures/galaxies/m82.jpg',
    photoCredit: 'NASA / ESA Hubble',
    description:
      'Durch Begegnungen mit M81 entsteht in M82 zehnmal schneller neue Sternmasse als in der Milchstraße – rote Superwinde schießen senkrecht aus der Scheibe.',
    facts: [
      ['Sternbild', 'Großer Bär (Ursa Major)'],
      ['Gruppe', 'M81-Gruppe'],
      ['Besonderheit', 'Rote H-Alpha-Superwinde'],
    ],
  },
  {
    id: 'centaurus-a',
    name: 'Centaurus A',
    shortLabel: 'Centaurus A',
    catalog: 'NGC 5128 · Caldwell 77',
    kindLabel: 'Aktive Riesengalaxie · Typ S0 pec',
    group: 'nearby',
    raHours: 13.424,
    decDeg: -43.019,
    distLy: 12_400_000,
    diameterLy: 60_000,
    aspect: 1.022,
    visualScale: 1.55,
    tiltDeg: 6,
    rollDeg: -6,
    primaryColor: '#ffbe82',
    photoMap: '/textures/galaxies/centaurus-a.jpg',
    photoCredit: 'ESO / WFI',
    description:
      'Verschmelzung einer riesigen elliptischen Galaxie mit einer staubreichen Spirale – das markante dunkle Staubband schneidet quer über den hellen Sternwulst.',
    facts: [
      ['Sternbild', 'Zentaur (Centaurus)'],
      ['Kern', '55 Mio. Sonnenmassen SL + Jets'],
      ['Besonderheit', 'Starke Radio- & Röntgenquelle'],
    ],
  },
  {
    id: 'm83',
    name: 'Südliche Feuerradgalaxie (M83)',
    shortLabel: 'M83',
    catalog: 'M83 · NGC 5236',
    kindLabel: 'Balken-Spiralgalaxie · Typ SAB(s)c',
    group: 'nearby',
    raHours: 13.6169,
    decDeg: -29.866,
    distLy: 15_000_000,
    diameterLy: 55_000,
    aspect: 1.537,
    visualScale: 1.45,
    tiltDeg: 14,
    rollDeg: 8,
    primaryColor: '#ff96b8',
    photoMap: '/textures/galaxies/m83.jpg',
    photoCredit: 'NASA / ESA Hubble',
    description:
      'Farbenprächtige Balkenspirale mit zahllosen rosafarbenen Sternentstehungsgebieten und besonders vielen beobachteten Supernovae.',
    facts: [
      ['Sternbild', 'Wasserschlange (Hydra)'],
      ['Gruppe', 'M83-Untergruppe'],
      ['Supernovae', '6 historisch beobachtet'],
    ],
  },
  {
    id: 'm64',
    name: 'Black-Eye-Galaxie (M64)',
    shortLabel: 'M64 Black Eye',
    catalog: 'M64 · NGC 4826',
    kindLabel: 'Spiralgalaxie · Typ (R)SA(r)ab',
    group: 'nearby',
    raHours: 12.9454,
    decDeg: 21.683,
    distLy: 17_300_000,
    diameterLy: 54_000,
    aspect: 0.842,
    visualScale: 1.5,
    tiltDeg: 8,
    rollDeg: -4,
    primaryColor: '#e8c49a',
    photoMap: '/textures/galaxies/m64.jpg',
    photoCredit: 'NASA / ESA Hubble',
    description:
      'Bekannt für ihr auffälliges dunkles Staubband vor dem leuchtenden Kern; das äußere Gas rotiert entgegen dem inneren Sternensystem – Spur einer alten Kollision.',
    facts: [
      ['Sternbild', 'Haar der Berenike'],
      ['Besonderheit', 'Gegenläufig rotierendes Gas'],
      ['Spitzname', 'Dornröschen-Galaxie'],
    ],
  },
  {
    id: 'm101',
    name: 'Feuerradgalaxie (M101)',
    shortLabel: 'M101 Feuerrad',
    catalog: 'M101 · NGC 5457',
    kindLabel: 'Grand-Design-Spiralgalaxie · Typ SAB(rs)cd',
    group: 'extended',
    raHours: 14.0535,
    decDeg: 54.349,
    distLy: 21_000_000,
    diameterLy: 170_000,
    aspect: 1.279,
    visualScale: 1.4,
    tiltDeg: 14,
    rollDeg: 10,
    primaryColor: '#98c8ff',
    photoMap: '/textures/galaxies/m101.jpg',
    photoCredit: 'NASA / ESA Hubble',
    description:
      'Gigantische Spiralgalaxie fast exakt in Draufsicht – fast doppelt so groß wie die Milchstraße und voller leuchtender blauer Sterncluster.',
    facts: [
      ['Sternbild', 'Großer Bär (Ursa Major)'],
      ['Sterne', '~1 Billion'],
      ['Gruppe', 'M101-Gruppe'],
    ],
  },
  {
    id: 'whirlpool',
    name: 'Whirlpool-Galaxie (M51)',
    shortLabel: 'Whirlpool (M51)',
    catalog: 'M51 · NGC 5194 / NGC 5195',
    kindLabel: 'Spiralgalaxie mit Begleiter · Typ SA(s)bc',
    group: 'extended',
    raHours: 13.498,
    decDeg: 47.195,
    distLy: 23_000_000,
    diameterLy: 77_000,
    aspect: 1.441,
    visualScale: 1.45,
    tiltDeg: 14,
    rollDeg: 8,
    primaryColor: '#ff96c0',
    photoMap: '/textures/galaxies/whirlpool.jpg',
    photoCredit: 'NASA / ESA Hubble',
    description:
      'Prächtige Spiralgalaxie in Draufsicht, deren dramatische Staubbänder und pinke Sternentstehungszonen durch Gezeitenwechselwirkung mit NGC 5195 geformt werden.',
    facts: [
      ['Sternbild', 'Jagdhunde (Canes Venatici)'],
      ['Begleiter', 'NGC 5195 am äußeren Arm'],
      ['Besonderheit', 'Erste erkannte Spiralstruktur'],
    ],
  },
  {
    id: 'm106',
    name: 'Messier 106',
    shortLabel: 'M106',
    catalog: 'M106 · NGC 4258',
    kindLabel: 'Aktive Spiralgalaxie · Typ SAB(s)bc',
    group: 'extended',
    raHours: 12.316,
    decDeg: 47.304,
    distLy: 23_700_000,
    diameterLy: 135_000,
    aspect: 1.28,
    visualScale: 1.45,
    tiltDeg: 10,
    rollDeg: -10,
    primaryColor: '#ff9e90',
    photoMap: '/textures/galaxies/m106.jpg',
    photoCredit: 'NASA / ESA Hubble',
    description:
      'Besitzt zwei zusätzliche anomale „Feuerwerks-Arme“ aus leuchtendem Gas, die von gewaltigen Jets ihres zentralen Schwarzen Lochs aufgeheizt werden.',
    facts: [
      ['Sternbild', 'Jagdhunde (Canes Venatici)'],
      ['Kern', '~39 Mio. Sonnenmassen SL'],
      ['Besonderheit', 'Zusätzliche Radio-Gasarme'],
    ],
  },
  {
    id: 'sombrero',
    name: 'Sombrerogalaxie (M104)',
    shortLabel: 'Sombrero (M104)',
    catalog: 'M104 · NGC 4594',
    kindLabel: 'Spiralgalaxie in Kantenansicht · Typ SA(s)a',
    group: 'extended',
    raHours: 12.666,
    decDeg: -11.623,
    distLy: 29_300_000,
    diameterLy: 50_000,
    aspect: 1.785,
    visualScale: 1.55,
    tiltDeg: 5,
    rollDeg: -4,
    primaryColor: '#ffdcb4',
    photoMap: '/textures/galaxies/sombrero.jpg',
    photoCredit: 'NASA / ESA Hubble',
    description:
      'Berühmt für ihren gewaltigen, goldenen Zentralbulge und das messerscharfe, kreisrunde dunkle Staubband am Äquator.',
    facts: [
      ['Sternbild', 'Jungfrau (Virgo)'],
      ['Kugelsternhaufen', '~2.000 (10× Milchstraße)'],
      ['Kern', '~1 Mrd. Sonnenmassen SL'],
    ],
  },
  {
    id: 'ngc6744',
    name: 'NGC 6744 (Milchstraßen-Zwilling)',
    shortLabel: 'NGC 6744',
    catalog: 'NGC 6744 · Caldwell 101',
    kindLabel: 'Balken-Spiralgalaxie · Typ SAB(r)bc',
    group: 'extended',
    raHours: 19.1627,
    decDeg: -63.858,
    distLy: 30_000_000,
    diameterLy: 175_000,
    aspect: 1.188,
    visualScale: 1.45,
    tiltDeg: 12,
    rollDeg: 8,
    primaryColor: '#98c2ff',
    photoMap: '/textures/galaxies/ngc6744.jpg',
    photoCredit: 'ESO / WFI',
    description:
      'Gilt als der getreueste kosmische Doppelgänger unserer Milchstraße – inklusive zentralem Balken, flockigen Armen und einer kleinen Begleitgalaxie.',
    facts: [
      ['Sternbild', 'Pfau (Pavo)'],
      ['Typ', 'Milchstraßen-Analogon'],
      ['Begleiter', 'NGC 6744A (links im Bild)'],
    ],
  },
  {
    id: 'm74',
    name: 'Phantomgalaxie (M74)',
    shortLabel: 'M74 Phantom',
    catalog: 'M74 · NGC 628',
    kindLabel: 'Grand-Design-Spiralgalaxie · Typ SA(s)c',
    group: 'extended',
    raHours: 1.6116,
    decDeg: 15.784,
    distLy: 32_000_000,
    diameterLy: 95_000,
    aspect: 1.038,
    visualScale: 1.45,
    tiltDeg: 14,
    rollDeg: 6,
    primaryColor: '#a2c6ff',
    photoMap: '/textures/galaxies/m74.jpg',
    photoCredit: 'NASA / ESA Hubble',
    description:
      'Lehrbuchhafte symmetrische Spiralarme mit tausenden blauen Sternhaufen und rosa leuchtenden H-II-Nebeln.',
    facts: [
      ['Sternbild', 'Fische (Pisces)'],
      ['Sterne', '~100 Milliarden'],
      ['Gruppe', 'M74-Gruppe'],
    ],
  },
  {
    id: 'leo-triplet',
    name: 'Leo-Triplett (M65 · M66 · NGC 3628)',
    shortLabel: 'Leo-Triplett',
    catalog: 'Arp 317 · M65 / M66 / NGC 3628',
    kindLabel: 'Enges Galaxientrio',
    group: 'extended',
    raHours: 11.3375,
    decDeg: 13.3,
    distLy: 35_000_000,
    diameterLy: 120_000,
    aspect: 1.236,
    visualScale: 1.65,
    tiltDeg: 8,
    rollDeg: -4,
    primaryColor: '#ffd4a6',
    photoMap: '/textures/galaxies/leo-triplet.jpg',
    photoCredit: 'ESO / VST',
    description:
      'Berühmte Dreiergruppe aus den Spiralgalaxien M65, M66 und der Hamburger-Galaxie NGC 3628 – verbunden durch gemeinsame Gezeitenkräfte.',
    facts: [
      ['Sternbild', 'Löwe (Leo)'],
      ['Mitglieder', 'M65, M66 & NGC 3628'],
      ['Spanne', '~120.000 Lj im Bildfeld'],
    ],
  },
  {
    id: 'antennae',
    name: 'Antennen-Galaxien',
    shortLabel: 'Antennen',
    catalog: 'NGC 4038 / NGC 4039 · Arp 244',
    kindLabel: 'Kollidierendes Galaxienpaar',
    group: 'extended',
    raHours: 12.0314,
    decDeg: -18.874,
    distLy: 45_000_000,
    diameterLy: 150_000,
    aspect: 1.008,
    visualScale: 1.5,
    tiltDeg: 10,
    rollDeg: 8,
    primaryColor: '#ff7ea8',
    photoMap: '/textures/galaxies/antennae.jpg',
    photoCredit: 'NASA / ESA Hubble',
    description:
      'Zwei kollidierende Spiralgalaxien mitten in der Verschmelzung – gewaltige Schockwellen zünden Milliarden neue Sterne in pink-blauen Supersternhaufen.',
    facts: [
      ['Sternbild', 'Rabe (Corvus)'],
      ['Phase', 'Aktive Verschmelzung'],
      ['Zukunft', 'Wird zur Riesengalaxie'],
    ],
  },
  {
    id: 'ngc1232',
    name: 'Auge Gottes (NGC 1232)',
    shortLabel: 'NGC 1232',
    catalog: 'NGC 1232 · Arp 41',
    kindLabel: 'Spiralgalaxie · Typ SAB(rs)c',
    group: 'extended',
    raHours: 3.1626,
    decDeg: -20.579,
    distLy: 60_000_000,
    diameterLy: 170_000,
    aspect: 0.992,
    visualScale: 1.45,
    tiltDeg: 14,
    rollDeg: -6,
    primaryColor: '#8ebeff',
    photoMap: '/textures/galaxies/ngc1232.jpg',
    photoCredit: 'ESO / VLT',
    description:
      'Majestätische Riesenspirale im Eridanus-Haufen mit tiefblauen, fein verästelten Spiralarmen und kleiner Begleitgalaxie NGC 1232A.',
    facts: [
      ['Sternbild', 'Eridanus'],
      ['Durchmesser', '~170.000 Lj'],
      ['Haufen', 'Eridanus-Galaxienhaufen'],
    ],
  },
  {
    id: 'fornax-a',
    name: 'Fornax A (NGC 1316 & NGC 1317)',
    shortLabel: 'Fornax A (Roman)',
    catalog: 'NGC 1316 / 1317 · Fornax-Haufen',
    kindLabel: 'Verschmelzungs-Radiogalaxie · Typ SAB(s)0',
    group: 'nearby',
    raHours: 3.378,
    decDeg: -37.208,
    distLy: 60_500_000,
    diameterLy: 150_000,
    aspect: 1.42,
    visualScale: 1.55,
    tiltDeg: 10,
    rollDeg: -5,
    primaryColor: '#ffd1a3',
    photoMap: '/textures/galaxies/fornax-a.jpg',
    photoCredit: 'NASA Nancy Grace Roman (Dez. 2026)',
    description:
      'Spektakuläres Verschmelzungspaar im Sternbild Chemischer Ofen – im Dezember 2026 eines der ersten Weitfeld-Infrarotbilder des Nancy Grace Roman Teleskops.',
    facts: [
      ['Sternbild', 'Chemischer Ofen (Fornax)'],
      ['Entfernung', '~60,5 Mio. Lj'],
      ['Quelle', 'NASA Nancy Grace Roman (First Light 2026)'],
    ],
  },
  {
    id: 'ngc1300',
    name: 'NGC 1300',
    shortLabel: 'NGC 1300',
    catalog: 'NGC 1300 · Eridanus-Haufen',
    kindLabel: 'Balken-Spiralgalaxie · Typ SB(rs)bc',
    group: 'extended',
    raHours: 3.3282,
    decDeg: -19.411,
    distLy: 61_000_000,
    diameterLy: 110_000,
    aspect: 1.753,
    visualScale: 1.5,
    tiltDeg: 10,
    rollDeg: 6,
    primaryColor: '#b0d0ff',
    photoMap: '/textures/galaxies/ngc1300.jpg',
    photoCredit: 'NASA / ESA Hubble',
    description:
      'Inbegriff einer perfekten Balkenspiralgalaxie – ihr langer Sternenbalken trägt im Inneren selbst eine Miniaturspirale.',
    facts: [
      ['Sternbild', 'Eridanus'],
      ['Haufen', 'Eridanus-Galaxienhaufen'],
      ['Struktur', 'Typische Groß-Balkenspirale'],
    ],
  },
];

export const NEIGHBOR_GALAXIES: GalaxyDefinition[] = RAW_GALAXIES.map((g): GalaxyDefinition => {
  const dir = raDecToSceneDir(g.raHours, g.decDeg);
  return {
    ...g,
    dir,
    posLy: [dir[0] * g.distLy, dir[1] * g.distLy, dir[2] * g.distLy],
  };
}).sort((a, b) => a.distLy - b.distLy);

export function getNeighborGalaxyById(id: string): GalaxyDefinition | undefined {
  return NEIGHBOR_GALAXIES.find((g) => g.id === id);
}

export function getGalaxyScenePos(gal: GalaxyDefinition): THREE.Vector3 {
  return new THREE.Vector3(gal.posLy[0], gal.posLy[1], gal.posLy[2]);
}
