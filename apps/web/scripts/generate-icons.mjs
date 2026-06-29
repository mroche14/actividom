// Génère les icônes PWA on-brand (ballon de foot blanc sur fond vert Actividom) à
// partir d'une source SVG vectorielle, puis rasterise en PNG aux dimensions
// EXACTES attendues par le manifest / iOS.
//
// Source de vérité = ce script + les SVG qu'il écrit dans `assets/`. Les PNG de
// `public/` (servis à la racine du build) en sont dérivés. Lancer :
//   node scripts/generate-icons.mjs
// Outil de rastérisation : `sharp` (libvips, moteur SVG resvg) ⇒ rendu fidèle,
// tailles garanties au pixel près. `sharp` est en devDependency, autorisé par
// `pnpm-workspace.yaml` (allowBuilds). Gratuit / open-source.

import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { writeFile } from "node:fs/promises";
import sharp from "sharp";

const here = dirname(fileURLToPath(import.meta.url));
const ASSETS = join(here, "..", "assets");
const PUBLIC = join(here, "..", "public");

// Palette de marque (cf. styles.css).
const VERT = "#0a7d39";
const VERT_FONCE = "#075f2b"; // dégradé bas, donne du volume au fond
const BLANC = "#f7faf8";
const NOIR = "#10231a"; // « noir » légèrement teinté vert, plus doux que #000

const TAU = Math.PI * 2;

/** Sommets d'un pentagone régulier (centre, rayon circonscrit, rotation rad). */
function pentagone(cx, cy, r, rot) {
  return Array.from({ length: 5 }, (_, i) => {
    const a = rot + (i * TAU) / 5;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });
}

const pts = (poly) => poly.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");

/**
 * Construit le SVG complet (512×512). `padding` = marge laissée autour du
 * ballon (en fraction de la moitié du canvas) : 0 pour les icônes « any »
 * (ballon plein cadre), plus élevé pour la version « maskable » (zone de
 * sécurité Android = cercle central de 80 %, le contenu doit y tenir).
 * `rounded` arrondit le fond (tuile d'app) ; false = fond plein cadre (le
 * masque de la plateforme se charge de la forme).
 */
function buildSvg({ rounded, padding }) {
  const S = 512;
  const c = S / 2;
  // Rayon du ballon : on part de la moitié du canvas et on retire la marge.
  const R = c * (1 - padding);

  const rc = R * 0.3; // pentagone central
  const ro = R * 0.3; // pentagones du pourtour
  const D = R * 0.74; // distance centre → pentagones du pourtour
  const seam = R * 0.05; // épaisseur des coutures

  // Pentagone central, pointe en haut (premier sommet à -90°).
  const central = pentagone(c, c, rc, -Math.PI / 2);

  // 5 pentagones du pourtour, alignés sur les ARÊTES du central (directions à
  // -54° + k·72°), chacun pointant vers l'extérieur, rognés par le cercle.
  const exterieurs = Array.from({ length: 5 }, (_, k) => {
    const dir = -Math.PI / 2 + Math.PI / 5 + (k * TAU) / 5;
    return pentagone(c + D * Math.cos(dir), c + D * Math.sin(dir), ro, dir);
  });

  // Coutures : du sommet du pentagone central jusqu'au bord du ballon.
  const coutures = central.map(([x, y]) => {
    const a = Math.atan2(y - c, x - c);
    return `M ${x.toFixed(2)} ${y.toFixed(2)} L ${(c + R * Math.cos(a)).toFixed(2)} ${(c + R * Math.sin(a)).toFixed(2)}`;
  });

  const fondForme = rounded
    ? `<rect x="0" y="0" width="${S}" height="${S}" rx="${(S * 0.22).toFixed(0)}" ry="${(S * 0.22).toFixed(0)}" fill="url(#fond)"/>`
    : `<rect x="0" y="0" width="${S}" height="${S}" fill="url(#fond)"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">
  <defs>
    <radialGradient id="fond" cx="50%" cy="32%" r="85%">
      <stop offset="0%" stop-color="${VERT}"/>
      <stop offset="100%" stop-color="${VERT_FONCE}"/>
    </radialGradient>
    <clipPath id="ballon"><circle cx="${c}" cy="${c}" r="${R}"/></clipPath>
  </defs>
  ${fondForme}
  <g>
    <circle cx="${c}" cy="${c}" r="${R}" fill="${BLANC}"/>
    <g clip-path="url(#ballon)">
      <polygon points="${pts(central)}" fill="${NOIR}"/>
      ${exterieurs.map((p) => `<polygon points="${pts(p)}" fill="${NOIR}"/>`).join("\n      ")}
      <g stroke="${NOIR}" stroke-width="${seam.toFixed(2)}" stroke-linecap="round" fill="none">
        ${coutures.map((d) => `<path d="${d}"/>`).join("\n        ")}
      </g>
    </g>
    <circle cx="${c}" cy="${c}" r="${R}" fill="none" stroke="${NOIR}" stroke-width="${(R * 0.03).toFixed(2)}" stroke-opacity="0.25"/>
  </g>
</svg>
`;
}

/** Cibles : SVG source + PNG dérivés (taille EXACTE, fond `purpose`). */
async function main() {
  // SVG « any » : ballon plein cadre, tuile arrondie (sert 192/512/apple).
  const svgAny = buildSvg({ rounded: true, padding: 0.0 });
  // SVG « maskable » : fond plein cadre, ballon réduit dans la zone de sécurité.
  const svgMaskable = buildSvg({ rounded: false, padding: 0.16 });

  await writeFile(join(ASSETS, "icon.svg"), svgAny);
  await writeFile(join(ASSETS, "icon-maskable.svg"), svgMaskable);

  const cibles = [
    { svg: svgAny, out: "icon-192.png", size: 192 },
    { svg: svgAny, out: "icon-512.png", size: 512 },
    { svg: svgMaskable, out: "icon-512-maskable.png", size: 512 },
    { svg: svgAny, out: "apple-touch-icon.png", size: 180 },
  ];

  for (const { svg, out, size } of cibles) {
    const dest = join(PUBLIC, out);
    await sharp(Buffer.from(svg)).resize(size, size).png({ compressionLevel: 9 }).toFile(dest);
    const meta = await sharp(dest).metadata();
    if (meta.width !== size || meta.height !== size) {
      throw new Error(`Dimension inattendue pour ${out} : ${meta.width}×${meta.height} (attendu ${size}×${size})`);
    }
    console.log(`✓ ${out} — ${meta.width}×${meta.height} ${meta.format}`);
  }
  console.log("Icônes générées dans public/ (+ SVG source dans assets/).");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
