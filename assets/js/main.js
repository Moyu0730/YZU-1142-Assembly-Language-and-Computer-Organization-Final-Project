/**
 * Composition root: builds the model, views and controllers and wires them together.
 *
 *   FloorplanModel ─┐              ┌─ CanvasView
 *   ViewState ──────┤              ├─ SidebarView
 *   CommandHistory ─┼─ (Observer) ─┼─ ScoreView
 *   SettingsModel ──┘              ├─ SettingsView
 *                                  └─ ExportView (PNG / PDF via floorplan_renderer + core/pdf)
 *          ▲
 *          └── AppController ◀── PointerController / IoController / keyboard
 */
import { FloorplanModel } from './core/floorplan_model.js';
import { ViewState } from './core/view_state.js';
import { CommandHistory } from './core/commands.js';
import { SettingsModel } from './core/settings_model.js';
import { CanvasView } from './views/canvas_view.js';
import { SidebarView } from './views/sidebar_view.js';
import { ScoreView } from './views/score_view.js';
import { SettingsView } from './views/settings_view.js';
import { ExportView } from './views/export_view.js';
import { AppController } from './controllers/app_controller.js';
import { PointerController } from './controllers/pointer_controller.js';
import { IoController } from './controllers/io_controller.js';
import { $ } from './utils.js';

/** localStorage can throw (private mode, blocked site data); SettingsModel treats null as "no storage". */
function browserStorage() {
  try { return window.localStorage; } catch { return null; }
}

const settings = new SettingsModel(browserStorage(), { prefersDark: matchMedia('(prefers-color-scheme: dark)').matches });
new SettingsView({ dialog: $('settings'), openButton: $('bSettings'), resetButton: $('bResetSettings') }, settings);

const model = new FloorplanModel();
const view = new ViewState();
const history = new CommandHistory();
const app = new AppController(model, view, history);

const canvasView = new CanvasView({
  canvas: $('cv'), stage: $('stage'), legend: $('legend'), banner: $('banner'), tip: $('tip'),
}, model, view, settings);
new SidebarView(model, view, history, app);
new ScoreView($('score'), model, view, app, settings);
new PointerController(canvasView, model, view, app, settings);
new ExportView({
  dialog: $('exportDialog'), openButton: $('bExportImage'), downloadButton: $('bDoExport'), preview: $('exportPreview'),
  scaleField: $('exportScaleField'), bgSwatch: $('exportBgSwatch'), bgText: $('exportBgText'), info: $('exportInfo'),
}, model, view, settings);
new IoController(app);

$('zIn').addEventListener('click', () => canvasView.zoomCenter(1.25));
$('zOut').addEventListener('click', () => canvasView.zoomCenter(0.8));
$('zFit').addEventListener('click', () => canvasView.fit());

document.addEventListener('keydown', e => {
  if (e.target.matches('input, select, textarea')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); app.undo(); }
  else if (e.key === 'Escape') app.clearSelection();
  else if (e.key.toLowerCase() === 'f' && !e.ctrlKey && !e.metaKey) canvasView.fit();
});

app.loadSample();
