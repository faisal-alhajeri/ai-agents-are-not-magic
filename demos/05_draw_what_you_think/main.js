import { createAgentAnatomy } from '../../common/agent-anatomy/dist/index.js';
import { CANVAS, applyDrawingTool, renderDrawing, createDrawingTools } from './drawing.js';
import { createDrawingModel } from './model.js';

const controls = {
  form: document.querySelector('#prompt-form'), prompt: document.querySelector('#prompt'),
  draw: document.querySelector('#draw'), stop: document.querySelector('#stop'), new: document.querySelector('#new'),
  apiKey: document.querySelector('#api-key'), model: document.querySelector('#model-id'), status: document.querySelector('#status'),
};
const playground = document.createElement('div');
playground.className = 'drawing-studio';
playground.innerHTML = '<div class="canvas-heading"><strong>The drawing board</strong><span>900 × 600 · origin (0, 0)</span></div><div class="drawing-surface"><canvas width="900" height="600" role="img" aria-label="Empty drawing canvas"></canvas></div><p class="scene-count"></p><details class="scene-details"><summary>Inspect elements · back to front</summary><ol class="elements"></ol></details>';
const canvas = playground.querySelector('canvas');
let shapes = [];
let running = false;
let settings;
const model = createDrawingModel(() => settings, () => shapes);
const ui = createAgentAnatomy(document.querySelector('#anatomy'), {
  models: [model], maxTurns: 80, playground,
  tools: createDrawingTools(async (tool, input, { signal }) => {
    await pause(140, signal);
    signal.throwIfAborted();
    shapes = applyDrawingTool(shapes, tool, input);
    renderScene();
    return { id: input.id, action: tool === 'remove_element' ? 'removed' : 'created', elements: shapes.length };
  }),
});

restoreApiKey();
controls.apiKey.addEventListener('input', saveApiKey);
controls.form.addEventListener('submit', draw);
controls.stop.addEventListener('click', () => ui.stop());
controls.new.addEventListener('click', () => {
  if (running) return;
  shapes = [];
  model.resetConversation();
  ui.reset();
  document.querySelector('#conversation').replaceChildren();
  controls.status.textContent = 'New drawing. Describe a scene to start.';
  controls.prompt.value = '';
  renderScene();
  controls.prompt.focus();
});
renderScene();

async function draw(event) {
  event.preventDefault();
  const prompt = controls.prompt.value.trim();
  if (running || !prompt) return;
  settings = { apiKey: controls.apiKey.value.trim(), model: controls.model.value.trim() };
  if (!settings.apiKey || !settings.model) {
    document.querySelector('#connection').open = true;
    controls.status.textContent = 'Enter an API key and model ID first.';
    (!settings.apiKey ? controls.apiKey : controls.model).focus();
    return;
  }
  setRunning(true);
  model.beginTurn();
  appendConversation('You', prompt);
  controls.prompt.value = '';
  controls.status.textContent = 'Drawing… Watch the model choose and use tools.';
  try {
    const answer = await ui.run(prompt);
    appendConversation('Agent', answer || 'Drawing turn complete.');
    controls.status.textContent = 'Ready for your next change. The drawing and conversation are kept.';
  } catch (error) {
    const message = error.name === 'AbortError' ? 'Stopped. Existing shapes are kept; ask for another change to continue.' : `Drawing failed: ${error.message} Existing shapes are kept; you can retry.`;
    appendConversation('Status', message);
    controls.status.textContent = message;
  } finally {
    setRunning(false);
    controls.prompt.focus();
  }
}

function renderScene() {
  renderDrawing(canvas, shapes);
  canvas.setAttribute('aria-label', shapes.length ? `Drawing with ${shapes.length} elements: ${shapes.map(shape => shape.id).join(', ')}` : 'Empty drawing canvas. Describe a scene to start.');
  playground.querySelector('.scene-count').textContent = `${shapes.length} elements · Three simple tools. Many possible drawings.`;
  playground.querySelector('.elements').replaceChildren(...shapes.map(shape => {
    const item = document.createElement('li');
    item.textContent = `${shape.id} · ${shape.type} · (${shape.x}, ${shape.y}) · ${shape.type === 'circle' ? `r ${shape.radius}` : `${shape.width} × ${shape.height}`}`;
    return item;
  }));
}

function setRunning(value) {
  running = value;
  for (const control of [controls.draw, controls.new, controls.apiKey, controls.model, controls.prompt]) control.disabled = value;
  controls.stop.disabled = !value;
}

function appendConversation(speaker, text) {
  const item = document.createElement('li');
  const label = document.createElement('strong');
  label.textContent = speaker;
  const content = document.createElement('p');
  content.textContent = text;
  item.append(label, content);
  document.querySelector('#conversation').append(item);
}

function restoreApiKey() {
  try {
    controls.apiKey.value = localStorage.getItem('draw-what-you-think.openrouter-api-key') ?? '';
  } catch {
    controls.status.textContent = 'Browser storage is unavailable. The API key will only last until this page closes.';
  }
}

function saveApiKey() {
  try {
    const apiKey = controls.apiKey.value.trim();
    if (apiKey) localStorage.setItem('draw-what-you-think.openrouter-api-key', apiKey);
    else localStorage.removeItem('draw-what-you-think.openrouter-api-key');
  } catch {
    controls.status.textContent = 'Could not save the API key. You can still use it for this session.';
  }
}

function pause(milliseconds, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => { clearTimeout(timer); reject(signal.reason); };
    const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, milliseconds);
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
  });
}
