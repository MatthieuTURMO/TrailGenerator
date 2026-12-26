const nombre = (valeur, decimales) =>
  valeur.toLocaleString('fr-FR', { maximumFractionDigits: decimales, useGrouping: false });

export const nomBoucle = ({ distance, denivele }) =>
  `Boucle ${nombre(distance / 1000, 1)} km ${nombre(denivele, 0)} m D+`;

export const nomFichier = ({ distance, denivele }) =>
  `boucle-${(distance / 1000).toFixed(1)}km-${Math.round(denivele)}m.gpx`;

export function echapperXml(texte) {
  const entites = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
  return String(texte)
    .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/[&<>"']/g, (c) => entites[c]);
}

export function creerGpx(coords, nom) {
  const points = coords.map(
    ([lon, lat, altitude]) =>
      `      <trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"><ele>${altitude.toFixed(1)}</ele></trkpt>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="TrailGenerator" xmlns="http://www.topografix.com/GPX/1/1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">
  <metadata>
    <name>${echapperXml(nom)}</name>
    <desc>Itinéraire openrouteservice.org par HeiGIT, données © contributeurs OpenStreetMap</desc>
  </metadata>
  <trk>
    <name>${echapperXml(nom)}</name>
    <type>running</type>
    <trkseg>
${points.join('\n')}
    </trkseg>
  </trk>
</gpx>
`;
}
