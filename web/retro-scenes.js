'use strict';
// Décors des ateliers « tableau » de la rétrospective. Chaque décor : { name, svg (grille 1200 × 675), zones }.
// zones : une par colonne, dans l'ordre des colonnes du format, en % du tableau { x, y, w, h }.
// Le tableau affiche le libellé de chaque colonne dans sa zone, et un nouveau post-it se place d'office dans la zone de sa colonne.
// Les trois premiers décors (route, voilier, montagne) sont dans retro.js ; leurs zones sont déclarées ici.

const RS_G = (id, a, b) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
const RS_BG = (id, a, b) => `<defs>${RS_G(id, a, b)}</defs><rect width="1200" height="675" fill="url(#${id})"/>`;
const RS_PANEL = (x, y, w, h, fill = '#fff', op = .55) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="22" fill="${fill}" opacity="${op}"/>`;
const RS_TXT = (list, size = 70) => `<g font-size="${size}">${list.map(([t, x, y]) => `<text x="${x}" y="${y}">${t}</text>`).join('')}</g>`;

const RS_SCENES_EXT = {
  // Zones des décors historiques
  route: { zones: [{ x: 3, y: 62, w: 30, h: 34 }, { x: 36, y: 30, w: 28, h: 34 }, { x: 62, y: 62, w: 34, h: 34 }] },
  voilier: { zones: [{ x: 3, y: 18, w: 30, h: 28 }, { x: 36, y: 66, w: 28, h: 30 }, { x: 3, y: 66, w: 30, h: 30 }] },
  montagne: { zones: [{ x: 3, y: 38, w: 28, h: 40 }, { x: 62, y: 40, w: 34, h: 38 }, { x: 33, y: 6, w: 30, h: 28 }] },

  etoile: { name: 'Étoile de mer', zones: [{ x: 38, y: 3, w: 24, h: 24 }, { x: 4, y: 24, w: 26, h: 24 }, { x: 70, y: 24, w: 26, h: 24 }, { x: 8, y: 66, w: 28, h: 30 }, { x: 64, y: 66, w: 28, h: 30 }],
    svg: `${RS_BG('ge', '#bfe8f7', '#ffeccc')}<rect y="470" width="1200" height="205" fill="#f3dca6"/>
      <polygon points="600,60 650,230 830,230 685,335 740,510 600,405 460,510 515,335 370,230 550,230" fill="#f4845f"/>
      <polygon points="600,120 630,235 740,235 650,300 685,405 600,340 515,405 550,300 460,235 570,235" fill="#f9a37e" opacity=".8"/>
      <g fill="#fff" opacity=".6"><circle cx="600" cy="290" r="18"/><circle cx="560" cy="230" r="8"/><circle cx="650" cy="230" r="8"/></g>
      ${RS_TXT([['🐚', 90, 640], ['🪸', 1050, 640], ['🌊', 560, 650]], 56)}` },

  montgolfiere: { name: 'Montgolfière', zones: [{ x: 31, y: 3, w: 38, h: 40 }, { x: 3, y: 62, w: 30, h: 34 }, { x: 70, y: 3, w: 27, h: 34 }],
    svg: `${RS_BG('gm', '#8fd0ff', '#fdf3dc')}<g fill="#fff" opacity=".9"><ellipse cx="160" cy="120" rx="100" ry="28"/><ellipse cx="1040" cy="180" rx="110" ry="30"/><ellipse cx="1090" cy="160" rx="70" ry="26"/></g>
      <ellipse cx="600" cy="215" rx="190" ry="200" fill="#e76f51"/><path d="M600 15 C500 90 480 330 540 405 H660 C720 330 700 90 600 15Z" fill="#f4a261"/><path d="M600 15 C560 120 560 320 575 405 H625 C640 320 640 120 600 15Z" fill="#ffd166"/>
      <line x1="540" y1="405" x2="570" y2="470" stroke="#5b3a1a" stroke-width="5"/><line x1="660" y1="405" x2="630" y2="470" stroke="#5b3a1a" stroke-width="5"/><rect x="560" y="470" width="80" height="55" rx="8" fill="#8b5a2b"/>
      <path d="M0 640 Q300 560 600 630 T1200 600 V675 H0Z" fill="#6fbf73"/>${RS_TXT([['🪨', 70, 650], ['🪨', 180, 665], ['☁️', 930, 120]], 58)}` },

  speedboat: { name: 'Speedboat', zones: [{ x: 30, y: 38, w: 30, h: 30 }, { x: 3, y: 62, w: 30, h: 34 }, { x: 36, y: 70, w: 28, h: 26 }, { x: 68, y: 8, w: 29, h: 40 }],
    svg: `${RS_BG('gs', '#b6e3ff', '#fff6dc')}<rect y="300" width="1200" height="375" fill="#2f8fd1"/><rect y="300" width="1200" height="60" fill="#4cc9f0" opacity=".6"/>
      <path d="M940 310 Q1030 200 1130 310Z" fill="#e8c27a"/><path d="M880 315 H1180 Q1140 345 1030 342 Q930 345 880 315Z" fill="#d9a95b"/>${RS_TXT([['🌴', 1010, 290]], 90)}
      <path d="M330 400 H700 L640 470 H400Z" fill="#e63946"/><path d="M470 400 L520 340 H620 L650 400Z" fill="#fff"/><path d="M330 400 H700" stroke="#fff" stroke-width="6"/>
      <g fill="none" stroke="#fff" stroke-width="6" opacity=".7" stroke-linecap="round"><path d="M80 440q40-26 80 0t80 0t80 0"/><path d="M260 500q40-26 80 0t80 0"/></g>
      ${RS_TXT([['⚓', 560, 600], ['🪨', 80, 620], ['🪨', 190, 650], ['🪨', 780, 640], ['🏝️', 1030, 150]], 58)}` },

  cochons: { name: 'Trois petits cochons', zones: [{ x: 3, y: 8, w: 29, h: 84 }, { x: 35, y: 8, w: 29, h: 84 }, { x: 67, y: 8, w: 30, h: 84 }],
    svg: `${RS_BG('gc', '#bfe6ff', '#d9f2c4')}<rect y="520" width="1200" height="155" fill="#7cc77a"/>
      <g><polygon points="60,320 200,180 340,320" fill="#d8a93b"/><rect x="90" y="320" width="220" height="200" fill="#f1cf6a"/><rect x="170" y="400" width="60" height="120" fill="#8b5a2b"/></g>
      <g><polygon points="450,320 600,170 750,320" fill="#a0522d"/><rect x="480" y="320" width="240" height="200" fill="#c98b55"/><g stroke="#8b5a2b" stroke-width="4"><path d="M480 370H720M480 420H720M480 470H720"/></g><rect x="570" y="400" width="60" height="120" fill="#5b3a1a"/></g>
      <g><polygon points="850,320 1000,170 1150,320" fill="#b22222"/><rect x="880" y="320" width="240" height="200" fill="#d9674a"/><g stroke="#fbe3d6" stroke-width="3"><path d="M880 360H1120M880 400H1120M880 440H1120M880 480H1120"/></g><rect x="970" y="400" width="60" height="120" fill="#6b2d1a"/></g>
      ${RS_TXT([['🐷', 130, 600], ['🐷', 520, 600], ['🐷', 930, 600], ['🌾', 40, 560], ['🪵', 440, 560], ['🧱', 840, 560]], 56)}` },

  journal: { name: 'Une de journal', zones: [{ x: 4, y: 20, w: 40, h: 36 }, { x: 4, y: 60, w: 44, h: 34 }, { x: 52, y: 60, w: 44, h: 34 }, { x: 56, y: 20, w: 40, h: 36 }],
    svg: `<rect width="1200" height="675" fill="#efe6d2"/><rect x="30" y="20" width="1140" height="635" fill="#fbf6ea" stroke="#2b2b2b" stroke-width="4"/>
      <text x="600" y="100" text-anchor="middle" font-size="76" font-family="Georgia,serif" font-weight="700" fill="#222">LA GAZETTE DU SPRINT</text>
      <line x1="60" y1="120" x2="1140" y2="120" stroke="#222" stroke-width="4"/><line x1="60" y1="130" x2="1140" y2="130" stroke="#222" stroke-width="1.5"/>
      <line x1="600" y1="150" x2="600" y2="635" stroke="#bbb" stroke-width="2"/><line x1="60" y1="395" x2="1140" y2="395" stroke="#bbb" stroke-width="2"/>
      <g stroke="#cfc6b0" stroke-width="6"><path d="M80 175H560M80 195H540M80 215H560M640 175H1120M640 195H1100M640 215H1120"/></g>${RS_TXT([['📰', 1050, 105]], 44)}` },

  film: { name: 'Affiche de cinéma', zones: [{ x: 4, y: 18, w: 29, h: 32 }, { x: 35, y: 14, w: 30, h: 40 }, { x: 67, y: 18, w: 29, h: 32 }, { x: 25, y: 62, w: 50, h: 32 }],
    svg: `${RS_BG('gf', '#2b1a4a', '#0e0a1e')}<rect x="0" y="0" width="1200" height="40" fill="#111"/><g fill="#f5d06a">${Array.from({ length: 30 }, (_, i) => `<rect x="${12 + i * 40}" y="12" width="16" height="16" rx="3"/>`).join('')}</g>
      <g fill="#111"><rect x="0" y="635" width="1200" height="40"/></g><g fill="#f5d06a">${Array.from({ length: 30 }, (_, i) => `<rect x="${12 + i * 40}" y="647" width="16" height="16" rx="3"/>`).join('')}</g>
      <path d="M600 40 L360 330 H840Z" fill="#fff7c2" opacity=".12"/>${RS_TXT([['🎬', 40, 130], ['🍿', 1090, 140], ['⭐', 1080, 620], ['🎞️', 50, 620]], 62)}` },

  chapeaux: { name: 'Les six chapeaux', zones: [{ x: 3, y: 6, w: 30, h: 42 }, { x: 35, y: 6, w: 30, h: 42 }, { x: 67, y: 6, w: 30, h: 42 }, { x: 3, y: 52, w: 30, h: 44 }, { x: 35, y: 52, w: 30, h: 44 }, { x: 67, y: 52, w: 30, h: 44 }],
    svg: `<rect width="1200" height="675" fill="#f1eee8"/>${[['#fdfdfd', 20, 30], ['#e53935', 420, 30], ['#222', 820, 30], ['#fdd835', 20, 350], ['#43a047', 420, 350], ['#1e88e5', 820, 350]].map(([f, x, y]) => `<g><rect x="${x}" y="${y}" width="360" height="295" rx="22" fill="${f}" opacity=".28" stroke="${f === '#fdfdfd' ? '#999' : f}" stroke-width="3"/><ellipse cx="${x + 300}" cy="${y + 255}" rx="48" ry="12" fill="${f}" stroke="#555" stroke-width="2"/><rect x="${x + 270}" y="${y + 215}" width="60" height="42" rx="8" fill="${f}" stroke="#555" stroke-width="2"/></g>`).join('')}` },

  rose: { name: 'Le rosier', zones: [{ x: 5, y: 6, w: 38, h: 36 }, { x: 57, y: 30, w: 38, h: 30 }, { x: 5, y: 66, w: 90, h: 28 }],
    svg: `${RS_BG('gr', '#cfeefc', '#f5ffe9')}<rect y="520" width="1200" height="155" fill="#8b5a2b"/><path d="M0 520 Q300 490 600 520 T1200 510 V540 H0Z" fill="#5fae5f"/>
      <path d="M600 520 C590 400 610 300 600 190" fill="none" stroke="#3f8f46" stroke-width="12"/><path d="M600 440 C540 420 500 380 470 380 C500 430 550 450 600 440Z" fill="#4caf50"/><path d="M600 360 C660 340 700 300 730 300 C700 350 650 370 600 360Z" fill="#4caf50"/>
      <circle cx="600" cy="170" r="70" fill="#e91e63"/><circle cx="600" cy="170" r="45" fill="#f06292"/><circle cx="600" cy="170" r="20" fill="#c2185b"/>
      <ellipse cx="740" cy="300" rx="28" ry="38" fill="#a5d6a7"/><ellipse cx="740" cy="290" rx="18" ry="28" fill="#81c784"/>
      <g fill="#6b8e23"><path d="M590 480l-16-26 22 6zM610 420l16-26-22 6z"/></g>${RS_TXT([['🌹', 80, 640], ['🌱', 540, 650], ['🌵', 1040, 650], ['🐝', 800, 160]], 56)}` },

  swot: { name: 'Matrice SWOT', zones: [{ x: 3, y: 9, w: 46, h: 40 }, { x: 51, y: 9, w: 46, h: 40 }, { x: 3, y: 54, w: 46, h: 42 }, { x: 51, y: 54, w: 46, h: 42 }],
    svg: `<rect width="1200" height="675" fill="#eef1f6"/><rect x="20" y="40" width="570" height="290" rx="18" fill="#c8f0d2"/><rect x="610" y="40" width="570" height="290" rx="18" fill="#ffe2bf"/>
      <rect x="20" y="345" width="570" height="290" rx="18" fill="#c9e2ff"/><rect x="610" y="345" width="570" height="290" rx="18" fill="#ffcdc9"/>
      <g font-family="sans-serif" font-size="22" font-weight="700" fill="#1f2937" opacity=".5"><text x="30" y="30">Interne : utile</text><text x="620" y="30">Interne : nuisible</text><text x="30" y="660">Externe : utile</text><text x="620" y="660">Externe : nuisible</text></g>` },

  meteo: { name: 'Ciel et météo', zones: [{ x: 3, y: 4, w: 36, h: 42 }, { x: 38, y: 28, w: 30, h: 36 }, { x: 62, y: 56, w: 35, h: 40 }],
    svg: `${RS_BG('gme', '#6bc4ff', '#cfe8ff')}<circle cx="190" cy="150" r="140" fill="#ffe9a3" opacity=".55"/><circle cx="190" cy="150" r="80" fill="#ffd54a"/>
      <g fill="#fff"><ellipse cx="560" cy="300" rx="190" ry="60"/><ellipse cx="660" cy="250" rx="120" ry="60"/><ellipse cx="470" cy="260" rx="110" ry="50"/></g>
      <rect x="720" y="380" width="480" height="295" fill="#3b4258"/><g fill="#4b5470"><ellipse cx="900" cy="440" rx="200" ry="70"/><ellipse cx="1040" cy="400" rx="150" ry="70"/></g>
      <path d="M980 480 L930 560 H975 L940 640 L1030 540 H985 L1020 480Z" fill="#ffd54a"/><g stroke="#9cc3ff" stroke-width="5" stroke-linecap="round"><path d="M780 520l-14 40M830 540l-14 40M1100 520l-14 40M1140 580l-14 40"/></g>` },

  frise: { name: 'Ligne de temps', zones: [{ x: 3, y: 22, w: 30, h: 66 }, { x: 35, y: 22, w: 30, h: 66 }, { x: 67, y: 22, w: 30, h: 66 }],
    svg: `${RS_BG('gt', '#eef4ff', '#fff')}<g fill="#fff" stroke="#c7d3ea" stroke-width="3"><rect x="20" y="130" width="370" height="520" rx="18"/><rect x="415" y="130" width="370" height="520" rx="18"/><rect x="810" y="130" width="370" height="520" rx="18"/></g>
      <line x1="40" y1="80" x2="1160" y2="80" stroke="#4d6fb8" stroke-width="10" stroke-linecap="round"/><polygon points="1180,80 1140,56 1140,104" fill="#4d6fb8"/>
      <g fill="#4d6fb8"><circle cx="205" cy="80" r="20"/><circle cx="600" cy="80" r="20"/><circle cx="995" cy="80" r="20"/></g>` },

  pourquoi: { name: 'Chaîne des pourquoi', zones: [{ x: 3, y: 6, w: 30, h: 40 }, { x: 35, y: 6, w: 30, h: 40 }, { x: 67, y: 6, w: 30, h: 40 }, { x: 25, y: 54, w: 50, h: 40 }],
    svg: `${RS_BG('gp', '#f4f0ff', '#fff')}<g fill="none" stroke="#9b8bd6" stroke-width="8" stroke-linecap="round"><path d="M390 140H430"/><path d="M780 140H820"/><path d="M200 320 C200 380 450 340 600 400"/><path d="M600 320V380"/><path d="M1000 320 C1000 380 760 340 600 400"/></g>
      <g fill="#fff" stroke="#c9bff0" stroke-width="3"><rect x="20" y="30" width="370" height="290" rx="18"/><rect x="415" y="30" width="370" height="290" rx="18"/><rect x="810" y="30" width="370" height="290" rx="18"/><rect x="300" y="365" width="600" height="290" rx="18"/></g>
      ${RS_TXT([['🎯', 30, 75], ['❓', 430, 75], ['🌳', 825, 75], ['🛠️', 315, 410]], 40)}` },

  feux: { name: 'Feux tricolores', zones: [{ x: 3, y: 6, w: 30, h: 88 }, { x: 35, y: 6, w: 30, h: 88 }, { x: 67, y: 6, w: 30, h: 88 }],
    svg: `<rect width="1200" height="675" fill="#eef2f1"/>${[['#43a047', 20], ['#fb8c00', 415], ['#e53935', 810]].map(([f, x]) => `<rect x="${x}" y="25" width="370" height="625" rx="22" fill="${f}" opacity=".18" stroke="${f}" stroke-width="3"/><circle cx="${x + 185}" cy="640" r="0" fill="${f}"/><circle cx="${x + 320}" cy="75" r="30" fill="${f}"/>`).join('')}` },
};
