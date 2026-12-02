import { createAgentAnatomy } from '../../common/agent-anatomy/dist/index.js';
import { createMaze, move, observe, positionKey } from './maze.js';
import { createLlmModel, createSearchModel, INSTRUCTIONS } from './models.js';

const controls = {
  run: document.querySelector('#run'), stop: document.querySelector('#stop'),
  reset: document.querySelector('#reset'), newMaze: document.querySelector('#new-maze'),
  delay: document.querySelector('#delay'), apiKey: document.querySelector('#api-key'),
  modelId: document.querySelector('#model-id'), status: document.querySelector('#status'),
};
const world = document.createElement('div');
world.className = 'maze-world';
world.innerHTML = '<div class="maze-heading"><strong>Local explorer</strong><span id="position"></span></div><div class="maze" role="img"></div><div class="legend"><span><i class="player-key"></i> Player</span><span><i class="exit-key"></i> Exit</span><span><i class="visited-key"></i> Visited</span></div><p class="observation"></p><div class="live-metrics" aria-label="Current run metrics"></div>';
const board = world.querySelector('.maze');
let maze = createMaze(42);
let position = { ...maze.start };
let visited = new Set([positionKey(position)]);
let metrics = emptyMetrics();
let running = false;
let startedAt = 0;
let history = [];
let runSettings;

const ui = createAgentAnatomy(document.querySelector('#anatomy'), {
  models: [createSearchModel(recordDecision), createLlmModel(() => runSettings, recordDecision)],
  defaultModel: 'search',
  instructions: INSTRUCTIONS,
  maxTurns: 400,
  playground: world,
  tools: [{
    id: 'move', name: 'move', description: 'Move one cell: up, right, down, or left. Returns only the new position, open paths, and whether the exit was reached.',
    parameters: { type: 'object', properties: { direction: { type: 'string', enum: ['up', 'right', 'down', 'left'] } }, required: ['direction'], additionalProperties: false },
    async execute(input, { signal }) {
      if (typeof input !== 'object' || input === null || Array.isArray(input) || Object.keys(input).length !== 1 || typeof input.direction !== 'string') throw new Error('Provide exactly one direction.');
      const next = move(maze, position, input.direction);
      await delay(Number(controls.delay.value), signal);
      signal.throwIfAborted();
      position = next;
      metrics.moves++;
      visited.add(positionKey(position));
      renderMaze();
      return observe(maze, position);
    },
  }],
});

restoreApiKey();
controls.apiKey.addEventListener('input', saveApiKey);
controls.run.addEventListener('click', run);
controls.stop.addEventListener('click', () => ui.stop());
controls.reset.addEventListener('click', reset);
controls.newMaze.addEventListener('click', () => {
  maze = createMaze(crypto.getRandomValues(new Uint32Array(1))[0]);
  history = [];
  renderHistory();
  reset();
});
renderMaze();
renderMetrics();

async function run() {
  if (running) return;
  runSettings = { apiKey: controls.apiKey.value.trim(), model: controls.modelId.value.trim() };
  const solver = ui.getModel();
  if (solver === 'llm' && (!runSettings.apiKey || !runSettings.model)) {
    document.querySelector('#llm-settings').open = true;
    controls.status.textContent = 'Enter an OpenRouter API key and model ID first.';
    controls.apiKey.focus();
    return;
  }
  reset();
  setRunning(true);
  startedAt = performance.now();
  controls.status.textContent = solver === 'search' ? 'Depth-first search is exploring. No LLM or network requests.' : `Running ${runSettings.model}. Each decision may make a paid API request.`;
  const ticker = setInterval(renderMetrics, 100);
  let result = 'Stopped';
  try {
    await ui.run(JSON.stringify(observe(maze, position)));
    result = observe(maze, position).reachedGoal ? 'Solved' : 'Incomplete';
    controls.status.textContent = result === 'Solved' ? 'Exit reached. Switch the model and solve again to compare on the same maze.' : 'The solver stopped before reaching the exit. Check its response and tool switches.';
  } catch (error) {
    result = error.name === 'AbortError' ? 'Stopped' : 'Failed';
    controls.status.textContent = result === 'Stopped' ? 'Stopped. You can run again from the start.' : `Run failed: ${error.message}`;
  } finally {
    clearInterval(ticker);
    metrics.elapsed = performance.now() - startedAt;
    setRunning(false);
    renderMetrics();
    history.push({ ...metrics, solver: solver === 'search' ? 'Depth-first search' : runSettings.model, result });
    renderHistory();
  }
}

function reset() {
  if (running) return;
  position = { ...maze.start };
  visited = new Set([positionKey(position)]);
  metrics = emptyMetrics();
  ui.reset();
  renderMaze();
  renderMetrics();
  controls.status.textContent = 'Maze reset. Both solvers start from the same position.';
}

function renderMaze() {
  board.style.setProperty('--maze-size', maze.cells.length);
  board.setAttribute('aria-label', `Maze. Player at column ${position.x}, row ${position.y}. Exit at column ${maze.goal.x}, row ${maze.goal.y}.`);
  const cells = maze.cells.flatMap((row, y) => row.map((value, x) => {
    const cell = document.createElement('span');
    const player = x === position.x && y === position.y;
    const goal = x === maze.goal.x && y === maze.goal.y;
    cell.className = `maze-cell ${value === '#' ? 'wall' : 'path'}${visited.has(positionKey({ x, y })) ? ' visited' : ''}${goal ? ' goal' : ''}${player ? ' player' : ''}`;
    cell.textContent = player ? '●' : goal ? 'E' : '';
    cell.setAttribute('aria-hidden', 'true');
    return cell;
  }));
  board.replaceChildren(...cells);
  world.querySelector('#position').textContent = `(${position.x}, ${position.y}) · seed ${maze.seed}`;
  const observation = observe(maze, position);
  world.querySelector('.observation').textContent = observation.reachedGoal ? 'Exit reached.' : `Solver sees: (${position.x}, ${position.y}) · open: ${observation.openPaths.join(', ')}`;
  renderMetrics();
}

function recordDecision(update) {
  if (!running) return;
  metrics.decisions += update.milliseconds === undefined ? 0 : 1;
  metrics.decisionMs += update.milliseconds ?? 0;
  metrics.apiCalls += update.apiCalls ?? 0;
  metrics.tokens += update.tokens ?? 0;
  if (typeof update.cost === 'number') metrics.cost = (metrics.cost ?? 0) + update.cost;
  renderMetrics();
}

function renderMetrics() {
  const elapsed = running ? performance.now() - startedAt : metrics.elapsed;
  world.querySelector('.live-metrics').textContent = `${metrics.moves} moves · ${metrics.decisions} decisions · ${formatTime(elapsed)} elapsed · ${metrics.apiCalls} API calls · ${metrics.tokens} tokens`;
}

function renderHistory() {
  const body = document.querySelector('#results');
  body.replaceChildren();
  if (!history.length) {
    const row = body.insertRow();
    const cell = row.insertCell();
    cell.colSpan = 8;
    cell.textContent = 'Run either solver to record a result.';
    return;
  }
  for (const entry of history) {
    const row = body.insertRow();
    for (const value of [entry.solver, entry.result, entry.moves, formatTime(entry.decisionMs), formatTime(entry.elapsed), entry.apiCalls, entry.tokens, entry.apiCalls === 0 ? '$0' : entry.cost === null ? 'Not reported' : `$${entry.cost.toFixed(6)}`]) {
      row.insertCell().textContent = String(value);
    }
  }
}

function setRunning(value) {
  running = value;
  for (const control of [controls.run, controls.reset, controls.newMaze, controls.apiKey, controls.modelId, controls.delay]) control.disabled = value;
  controls.stop.disabled = !value;
}

function restoreApiKey() {
  try {
    controls.apiKey.value = localStorage.getItem('maze-solver.openrouter-api-key') ?? '';
  } catch {
    controls.status.textContent = 'Browser storage is unavailable. The API key will only last until this page closes.';
  }
}

function saveApiKey() {
  try {
    const apiKey = controls.apiKey.value.trim();
    if (apiKey) localStorage.setItem('maze-solver.openrouter-api-key', apiKey);
    else localStorage.removeItem('maze-solver.openrouter-api-key');
  } catch {
    controls.status.textContent = 'Could not save the API key. You can still use it for this session.';
  }
}

function emptyMetrics() {
  return { moves: 0, decisions: 0, decisionMs: 0, elapsed: 0, apiCalls: 0, tokens: 0, cost: null };
}

function formatTime(milliseconds) {
  return milliseconds < 1000 ? `${milliseconds.toFixed(1)} ms` : `${(milliseconds / 1000).toFixed(2)} s`;
}

function delay(milliseconds, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, milliseconds);
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
  });
}
