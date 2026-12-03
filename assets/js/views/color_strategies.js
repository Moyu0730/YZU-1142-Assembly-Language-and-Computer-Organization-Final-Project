/**
 * Strategy pattern: block colouring modes.
 * Each strategy maps a block to a colour and describes its legend; the canvas
 * and the colour <select> only depend on this interface.
 */
import { isFixed, isPre } from '../core/engine.js';
import { boundaryText } from '../utils.js';

const CATEGORICAL = ['#2563eb', '#e11d48', '#059669', '#d97706', '#7c3aed', '#0891b2', '#db2777', '#65a30d', '#ea580c', '#4f46e5', '#0d9488', '#b45309'];
const categorical = id => CATEGORICAL[(id - 1) % CATEGORICAL.length];

/** Colour blocks by the id stored in one constraint column; unconstrained blocks stay neutral. */
const byConstraintColumn = (column, label, name) => ({
  label,
  color: (tc, i) => tc.cons[i][column] ? categorical(tc.cons[i][column]) : null,
  legend: tc => [...new Set(tc.cons.map(c => c[column]).filter(Boolean))]
    .sort((a, b) => a - b)
    .map(id => [categorical(id), name(id)]),
});

export const COLOR_STRATEGIES = {
  type: {
    label: '區塊類型',
    color: (tc, i, theme) => isPre(tc, i) ? theme.pre : isFixed(tc, i) ? theme.fixed : theme.soft,
    legend: (tc, theme) => [[theme.soft, 'Soft'], [theme.fixed, 'Fixed'], [theme.pre, 'Preplaced']],
  },
  cluster: byConstraintColumn(3, 'Grouping 群組', id => `G${id}`),
  mib: byConstraintColumn(2, 'MIB 群組', id => `M${id}`),
  boundary: byConstraintColumn(4, 'Boundary 約束', boundaryText),
};
