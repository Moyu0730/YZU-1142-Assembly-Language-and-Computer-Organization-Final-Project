/**
 * IoController - file inputs, drag-and-drop, sample menu and help dialog.
 * Classifies dropped JSON as testcase or solution and hands it to AppController.
 */
import { sampleCase } from '../core/engine.js';
import { $, toast, downloadJson } from '../utils.js';

const isTestcase = json => !Array.isArray(json) && Array.isArray(json.area_targets);

async function readJson(file) {
  try { return JSON.parse(await file.text()); } catch (err) { toast(`${file.name}：${err.message}`, true); return null; }
}

export class IoController {
  constructor(app) {
    this.app = app;
    this.#bindFileInputs();
    this.#bindDragAndDrop();
    this.#bindSampleMenu();
    this.#bindHelp();
  }

  #bindFileInputs() {
    const bind = (id, load) => $(id).addEventListener('change', async e => {
      const file = e.target.files[0];
      e.target.value = '';
      const json = file && await readJson(file);
      if (json) load(json, file.name);
    });
    bind('fCase', (json, name) => this.app.loadCase(json, name));
    bind('fSol', (json, name) => this.app.loadSolution(json, name));
  }

  #bindDragAndDrop() {
    const hint = $('dropHint');
    let depth = 0;
    document.addEventListener('dragenter', e => { e.preventDefault(); depth++; hint.hidden = false; });
    document.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; hint.hidden = true; } });
    document.addEventListener('dragover', e => e.preventDefault());
    document.addEventListener('drop', async e => {
      e.preventDefault();
      depth = 0;
      hint.hidden = true;
      // Parse every file first so a testcase always loads before a solution dropped with it.
      const files = (await Promise.all([...e.dataTransfer.files].map(async f => ({ name: f.name, json: await readJson(f) }))))
        .filter(f => f.json);
      files.filter(f => isTestcase(f.json)).forEach(f => this.app.loadCase(f.json, f.name));
      files.filter(f => !isTestcase(f.json)).forEach(f => this.app.loadSolution(f.json, f.name));
    });
  }

  #bindSampleMenu() {
    const menu = $('menu'), button = $('bMenu');
    const setOpen = open => { menu.hidden = !open; button.setAttribute('aria-expanded', String(open)); };
    button.addEventListener('click', e => { e.stopPropagation(); setOpen(menu.hidden); });
    document.addEventListener('click', () => setOpen(false));
    menu.addEventListener('click', e => {
      const action = e.target.closest('[data-act]')?.dataset.act;
      if (action === 'load') this.app.loadSample();
      if (action === 'dlCase') downloadJson('sample_testcase.json', sampleCase());
      if (action === 'dlSol') downloadJson('sample_solution.json', { positions: sampleCase().ground_truth });
    });
  }

  #bindHelp() {
    const dialog = $('help');
    $('bHelp').addEventListener('click', () => dialog.showModal());
    dialog.addEventListener('click', e => {
      if (e.target === dialog || e.target.closest('[data-close]')) dialog.close();
    });
  }
}
