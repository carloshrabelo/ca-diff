// What report.mjs gives the page, as JSON in <script id="data">: the refs and
// counts, one entry per changed snapshot, the icons, the themes and palettes.
export const DATA = JSON.parse(document.getElementById('data').textContent);

// A file of a snapshot's folder, as a URL relative to the report
export const file = (name, f) => `${encodeURIComponent(name)}/${f}`;
