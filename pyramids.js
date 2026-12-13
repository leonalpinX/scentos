import {normalized} from './model.js';

// Keep reference notes separate from editable catalogue data and personal profiles.
export function pyramidFor(fragrance, book) {
  if (!fragrance || !Array.isArray(book?.duefte)) return null;
  const {brand, name, concentration, id} = fragrance;
  const identity = [brand, name, concentration].map(normalized);
  if (!identity.every(Boolean)) return null;

  // A known ID with changed fields is ambiguous. Only use the name fallback for other IDs.
  const byId = id ? book.duefte.filter(row => row?.id === id) : [];
  const matches = (byId.length ? byId : book.duefte).filter(row =>
    row && normalized(row.marke) === identity[0] &&
    normalized(row.name) === identity[1] && normalized(row.konzentration) === identity[2]
  );
  return matches.length === 1 && matches[0].duftpyramide ? matches[0] : null;
}

const pyramidEsc = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));
const pyramidNotes = notes => Array.isArray(notes) ? notes.map(pyramidEsc).join(' · ') : '';

function pyramidSource(url, label) {
  const text = pyramidEsc(label);
  try {
    const dest = new URL(url);
    if (dest.protocol === 'https:' && !dest.username && !dest.password) {
      return `<a href="${pyramidEsc(dest.href)}" target="_blank" rel="noopener noreferrer">${text}<span aria-hidden="true"> ↗</span></a>`;
    }
  } catch { /* Keep the attribution even if the URL is unavailable. */ }
  return text;
}

export function pyramidView(fragrance, book) {
  const row = pyramidFor(fragrance, book);
  if (!row) return '';
  const {duftpyramide: p, hersteller: maker = {}} = row;
  const phases = [
    ['Kopfnote', 'Auftakt', p.kopfnote],
    ['Herznote', 'Charakter', p.herznote],
    ['Basisnote', 'Ausklang', p.basisnote],
  ];
  const warning = row.zuordnungBestaetigen
    ? `<p class="pyr-variant"><strong>Variante offen</strong> · ${pyramidEsc(row.variante)}<br>${pyramidEsc(row.hinweis)}</p>`
    : '';
  const extra = pyramidNotes(maker.weitereNuancen);
  const sameSource = p.quelle && p.quelle === maker.quelle;
  const sources = sameSource
    ? pyramidSource(p.quelle, `Pyramide und Herstellerangaben · ${p.anbieter}`)
    : `${pyramidSource(p.quelle, `Pyramide · ${p.anbieter}`)}${pyramidSource(maker.quelle, `Hersteller · ${row.marke}`)}`;
  return `<details class="pyr">
    <summary><span class="pyr-icon" aria-hidden="true"></span>Duftpyramide${warning ? ' · Variante offen' : ''}</summary>
    ${warning}
    <dl class="pyr-levels">${phases.map(([title, subtitle, values]) =>
      `<div><dt>${title} <span>${subtitle}</span></dt><dd>${pyramidNotes(values) || 'Keine Angabe'}</dd></div>`
    ).join('')}</dl>
    <div class="pyr-maker">
      <strong>Herstellerangaben · ${pyramidEsc(row.marke)}</strong>
      <p>${pyramidNotes(maker.duftnoten) || 'Keine Angabe'}</p>
      ${extra ? `<p><b>Weitere Nuancen</b> · ${extra}</p>` : ''}
    </div>
    ${row.hinweis && !warning ? `<p class="pyr-note">${pyramidEsc(row.hinweis)}</p>` : ''}
    <div class="pyr-sources">${sources}</div>
  </details>`;
}
