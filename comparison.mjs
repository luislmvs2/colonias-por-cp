export function growthLabel(before, after) {
  return after > before ? `${before} → ${after}` : String(after);
}

export function countLabel({ before, added }) {
  const total = before.length + added.length;
  return total >= 2 ? growthLabel(before.length, total) : null;
}

export function impactKind({ before, added }) {
  if (!before.length) return 'new';
  return added.length ? 'increased' : 'unchanged';
}

export function filterByImpact(records, categories) {
  return records.filter(record => categories.has(impactKind(record)));
}

export function modalContent({ before, added }) {
  return {
    summary: `Catálogo ampliado: ${before.length + added.length} colonias`,
    groups: [
      { heading: `En ambos catálogos (${before.length})`, pairs: before },
      { heading: `Nuevas en la ampliación (${added.length})`, pairs: added },
    ],
  };
}

export function availableStates(states) {
  return states.filter(s => s.after > 0);
}

export function lookup(visible, cp) {
  return visible.find(record => record.cp === cp);
}

// Mark every grid cell touched by a count, including spacing between adjacent buttons.
export function placeLabels(points, width, height) {
  const occupied = new Set();
  return points.filter(({ x, y, label = '' }) => {
    const half = Math.max(20, 10 + label.length * 4.5);
    if (x < half || x > width - half || y < 16 || y > height - 16) return false;
    const cells = [];
    for (let i = Math.floor((x - half) / 16); i <= (x + half) / 16; i++) {
      for (let j = Math.floor((y - 16) / 16); j <= (y + 16) / 16; j++) {
        const key = `${i}:${j}`;
        if (occupied.has(key)) return false;
        cells.push(key);
      }
    }
    cells.forEach(key => occupied.add(key));
    return true;
  });
}
