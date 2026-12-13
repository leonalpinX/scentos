import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {migrateLegacy} from '../model.js';
import {pyramidFor, pyramidView} from '../pyramids.js';

const load = name => JSON.parse(readFileSync(new URL('../' + name, import.meta.url), 'utf8'));
const book = load('scentos_pyramids.json');
const {catalog} = migrateLegacy(load('scentos_public_catalog.json'));
const find = id => catalog.find(row => row.id === id);

test('Alle 13 Varianten haben drei Duftphasen und nachvollziehbare Quellen', () => {
  assert.equal(catalog.length, 13);
  assert.equal(book.duefte.length, catalog.length);
  assert.equal(new Set(book.duefte.map(row => row.id)).size, 13);
  for (const fragrance of catalog) {
    const row = pyramidFor(fragrance, book);
    assert.equal(row?.id, fragrance.id);
    const html = pyramidView(fragrance, book);
    assert.match(html, /^<details class="pyr">/);
    for (const key of ['Kopfnote', 'Herznote', 'Basisnote']) {
      const notes = row.duftpyramide[key.toLowerCase()];
      assert.ok(notes.length && notes.every(note => note.trim() && html.includes(note)));
      assert.ok(html.includes(key));
    }
    assert.ok(html.includes('Herstellerangaben'));
    assert.ok(row.hersteller.duftnoten.length && row.hersteller.duftnoten.every(note => html.includes(note)));
    assert.ok(row.hersteller.weitereNuancen.every(note => html.includes(note)));
    const sources = new Set([row.duftpyramide.quelle, row.hersteller.quelle]);
    assert.equal(html.match(/<a href=/g)?.length, sources.size);
    for (const url of sources) {
      assert.match(url, /^https:\/\//);
      assert.ok(html.includes(url));
    }
    assert.equal(html.match(/rel="noopener noreferrer"/g)?.length, sources.size);
  }
});

test('Ombré Leather bleibt nach Konzentration getrennt, auch bei widersprüchlicher ID', () => {
  const parfum = find('tf-ombre-leather');
  const edp = find('tf-ombre-leather-edp');
  assert.ok(pyramidFor(parfum, book).duftpyramide.kopfnote.includes('Veilchenblatt'));
  assert.ok(pyramidFor(edp, book).duftpyramide.kopfnote.includes('Kardamom'));
  assert.equal(pyramidFor({...edp, id: parfum.id}, book), null);
  assert.equal(pyramidFor({...parfum, concentration: ''}, book), null);
  assert.equal(pyramidFor({...edp, brand: 'Andere Marke'}, book), null);
  assert.equal(pyramidFor({...edp, name: 'Anderer Duft'}, book), null);
});

test('Gleiches Produkt unter neuer ID funktioniert, mehrdeutige Einträge und unbekannte Düfte nicht', () => {
  const oud = find('tf-oud-wood-edp');
  const local = {...oud, id:'local', name:'  OUD  Wood ', brand:'Tom FORD'};
  assert.equal(pyramidFor(local, book).id, oud.id);
  const duplicate = {...pyramidFor(oud, book), id:'unbekannte-edition'};
  assert.equal(pyramidFor(local, {duefte:[...book.duefte,duplicate]}), null);
  assert.equal(pyramidView({...local, name:'Oud'}, book), '');
  assert.equal(pyramidView({...local, concentration:'Parfum'}, book), '');
  assert.equal(pyramidView(local, null), '');
  assert.equal(pyramidFor(null, book), null);
});

test('Sì ist explizit als offene Variantenfrage markiert', () => {
  const html = pyramidView(find('armani-si-edp-intense'), book);
  assert.match(html, /Variante offen/);
  assert.match(html, /WW-00745-ARM/);
  assert.match(html, /Nachfüllbar/);
  assert.doesNotMatch(html, /Probe/);
  assert.doesNotMatch(pyramidView(find('tf-oud-wood-edp'), book), /Variante offen/);
});

test('Texte werden HTML-escaped und unsichere Quellen erzeugen keine aktiven Links', () => {
  const row = structuredClone(book.duefte[0]);
  const attack = '<img src=x onerror="fail()"> & <script>';
  row.duftpyramide.kopfnote = [attack];
  row.hersteller.weitereNuancen = [attack];
  row.hinweis = row.duftpyramide.anbieter = attack;
  row.hersteller.quelle = 'javascript:fail()';
  row.duftpyramide.quelle = 'data:text/html,example';
  const html = pyramidView(find(row.id), {duefte:[row]});
  assert.doesNotMatch(html, /<img|<script|href=|javascript:|data:text/);
  assert.equal(html.split('&lt;img src=x onerror=&quot;fail()&quot;&gt; &amp; &lt;script&gt;').length - 1, 4);
});
