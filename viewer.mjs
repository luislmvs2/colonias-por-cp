import { availableStates, countLabel, filterByImpact, growthLabel, impactKind, lookup, modalContent, placeLabels } from './comparison.mjs';

const $ = id => document.getElementById(id);
const map = L.map('map', { preferCanvas: true, zoomAnimation: false, maxZoom: 19 }).setView([23, -102], 5);
map.attributionControl.addAttribution('<a href="./fuentes.html" target="_blank" rel="noopener">Fuentes</a>');
const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
}).addTo(map);
$('tiles').onchange = e => e.target.checked ? tiles.addTo(map) : tiles.remove();
new ResizeObserver(() => map.invalidateSize()).observe($('map'));
$('toggle-panel').onclick = () => {
  const panel = $('panel');
  panel.hidden = !panel.hidden;
  $('toggle-panel').setAttribute('aria-expanded', String(!panel.hidden));
  $('toggle-panel').textContent = panel.hidden ? 'Mostrar panel' : 'Ocultar panel';
};

const outlines = L.featureGroup().addTo(map);
const shapes = L.featureGroup().addTo(map);
const dialog = document.querySelector('dialog');
const selected = new Set(['aguascalientes']);
let states = [], entries = [], visible = [], request;

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function details(record) {
  const { summary, groups } = modalContent(record);
  $('title').textContent = `CP ${record.cp}`;
  $('summary').textContent = summary;
  $('names').replaceChildren(...groups.map(({ heading, pairs }) => {
    const group = document.createElement('div');
    group.append(element('h3', heading));
    if (pairs.length) {
      const list = document.createElement('ul');
      for (const [name, zone] of pairs) {
        const item = element('li', name);
        item.append(element('small', zone));
        list.append(item);
      }
      group.append(list);
    }
    return group;
  }));
  dialog.showModal();
  $('names').scrollTop = 0;
}
$('close').onclick = () => dialog.close();

function drawLabels() {
  const size = map.getSize();
  const points = visible.map(record => {
    const { x, y } = map.latLngToContainerPoint(record.anchor);
    return { x, y, label: record.label, record };
  });
  const buttons = placeLabels(points, size.x, size.y).map(({ x, y, label, record }) => {
    const button = element('button', label);
    button.style.left = `${x}px`;
    button.style.top = `${y}px`;
    button.style.backgroundColor = record.shape.options.color;
    button.setAttribute('aria-label', record.description);
    button.onmouseenter = button.onfocus = () => record.shape.openTooltip(record.anchor);
    button.onmouseleave = button.onblur = () => record.shape.closeTooltip();
    button.onclick = () => details(record);
    return button;
  });
  $('labels').replaceChildren(...buttons);
}
map.on('movestart', () => $('labels').replaceChildren()).on('moveend', drawLabels);

function fit(bounds = outlines.getBounds().extend(shapes.getBounds())) {
  const size = map.getSize();
  const padding = Math.min(size.x, size.y) < 450 ? [12, 12] : [30, 30];
  if (bounds.isValid()) map.fitBounds(bounds, { padding, animate: false, maxZoom: 17 });
}
$('fit').onclick = () => fit();
$('search').onsubmit = event => {
  event.preventDefault();
  const cp = $('cp').value;
  const record = lookup(visible, cp);
  if (!record) {
    $('message').textContent = `El CP ${cp} no está en la selección. Revisa los estados y las categorías seleccionadas.`;
    return;
  }
  $('message').textContent = record.description;
  fit(record.shape.getBounds());
  details(record);
};

const colors = Object.fromEntries([...$('legend').querySelectorAll('[data-impact]')].map(
  item => [item.dataset.impact, getComputedStyle(item).color],
));

function applyFilters() {
  const categories = new Set([...$('legend').querySelectorAll('input:checked')].map(
    input => input.parentElement.dataset.impact,
  ));
  visible = filterByImpact(entries, categories);
  shapes.clearLayers();
  for (const entry of visible) entry.shape.addTo(shapes);
  outlines.bringToFront();
  drawLabels();
  $('cp').disabled = $('search').querySelector('button').disabled = !visible.length;
  $('message').textContent = visible.length
    ? `${visible.length.toLocaleString('es-MX')} CP con dos o más colonias`
    : 'No hay CP visibles con estas categorías.';
}

$('legend').onchange = () => {
  if (entries.length) applyFilters();
};

function render(records) {
  for (const record of records) {
    const label = countLabel(record);
    if (!label) continue;
    const color = colors[impactKind(record)];
    const anchor = L.latLng(record.point[1], record.point[0]);
    const description = `CP ${record.cp} · ${label} colonias`;
    const shape = L.GeoJSON.geometryToLayer(record.geometry, {
      color, fillColor: color, weight: 1.5, fillOpacity: 0.32,
    });
    const { cp, before, added } = record;
    const entry = { cp, before, added, shape, label, anchor, description };
    shape.bindTooltip(() => element('b', description), { sticky: true });
    shape.on('click', () => details(entry));
    entries.push(entry);
  }
}

async function data(file, signal) {
  const response = await fetch(`./data/${file}`, { signal });
  if (!response.ok) throw new Error(file);
  return response.json();
}

async function update() {
  request?.abort();
  request = new AbortController();
  const { signal } = request;
  for (const state of states) $(state.id).checked = selected.has(state.id);
  const selection = states.filter(s => selected.has(s.id));
  const files = selection.flatMap(s => s.files);
  $('total').textContent = `(${selected.size})`;
  $('select-all').disabled = selected.size === states.length;
  $('clear').disabled = selected.size === 0;
  $('fit').disabled = $('cp').disabled = $('search').querySelector('button').disabled = true;
  entries = [];
  visible = [];
  shapes.clearLayers();
  outlines.clearLayers();
  $('labels').replaceChildren();
  if (!files.length) {
    $('message').textContent = states.length ? 'Selecciona uno o más estados.' : 'No hay estados con CP elegibles.';
    return;
  }
  $('message').textContent = 'Cargando polígonos…';
  try {
    const [chunks, boundaries] = await Promise.all([
      Promise.all(files.map(file => data(file, signal))),
      Promise.all(selection.map(state => data(`outlines/${state.id}.json`, signal))),
    ]);
    if (signal.aborted) return;
    render(chunks.flat());
    for (const geometry of boundaries) {
      L.GeoJSON.geometryToLayer(geometry, {
        color: '#26354b', weight: 2.5, dashArray: '8 5', fill: false, interactive: false,
      }).addTo(outlines);
    }
    applyFilters();
    fit();
    $('fit').disabled = false;
  } catch (error) {
    if (signal.aborted) return;
    console.error(error);
    shapes.clearLayers();
    outlines.clearLayers();
    entries = [];
    visible = [];
    $('message').textContent = 'No se pudo cargar la selección. Vuelve a seleccionar los estados.';
  }
}

try {
  states = availableStates((await data('index.json')).states);
  if (!states.some(s => selected.has(s.id))) selected.clear();
  for (const state of states) {
    const row = element('label', state.name);
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.id = state.id;
    input.onchange = () => {
      if (input.checked) selected.add(state.id);
      else selected.delete(state.id);
      update();
    };
    row.prepend(input);
    row.append(element('span', `${growthLabel(state.before, state.after)} CP`));
    $('states').append(row);
  }
  $('select-all').onclick = () => {
    for (const state of states) selected.add(state.id);
    update();
  };
  $('clear').onclick = () => { selected.clear(); update(); };

  update();
} catch (error) {
  console.error(error);
  $('message').textContent = 'No se pudo cargar la lista de estados. Recarga la página.';
}
