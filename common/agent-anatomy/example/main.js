import { createAgentAnatomy } from '../dist/index.js';

const world = document.createElement('div');
world.className = 'world';
world.innerHTML = '<div class="track"></div><p class="hint">Call <code>move</code> to move the player. Disable the tool to remove it from the agent’s available actions.</p>';
const track = world.querySelector('.track');
let position = 0;
let timer;
const ui = createAgentAnatomy(document.querySelector('#anatomy'), {
  tools: [
    { id: 'move', name: 'move', description: 'Move the player one step to the right' },
    { id: 'inspect', name: 'inspect', description: 'Read the current environment' },
  ],
  playground: world,
  onToolsChange(tools) {
    document.querySelector('#move').disabled = !tools.some(tool => tool.id === 'move' && tool.enabled);
  },
});

function renderTrack() {
  track.replaceChildren(...Array.from({ length: 5 }, (_, index) => {
    const cell = document.createElement('div');
    cell.className = 'cell';
    cell.dataset.player = String(index === position);
    cell.textContent = index === position ? '●' : index === 4 ? '⚑' : '';
    cell.setAttribute('aria-label', index === position ? 'Player' : index === 4 ? 'Goal' : 'Empty');
    return cell;
  }));
}

function stopActivity() {
  clearTimeout(timer);
  ui.setLLMThinking(false);
  ui.setAgentState('idle');
  ui.setActiveTool(null);
}

document.querySelector('#think').onclick = () => {
  stopActivity();
  ui.setLLMResponse('');
  ui.setLLMThinking(true);
};
document.querySelector('#answer').onclick = () => {
  stopActivity();
  ui.setLLMResponse('The goal is to the right. I can use the move tool to take the next step.');
};
document.querySelector('#move').onclick = () => {
  if (!ui.getEnabledTools().some(tool => tool.id === 'move')) return;
  stopActivity();
  ui.setAgentState('working', 'Calling move({ direction: "right" })');
  ui.setActiveTool('move');
  position = Math.min(position + 1, 4);
  renderTrack();
  timer = setTimeout(() => {
    stopActivity();
    ui.setLLMResponse(position === 4 ? 'The player reached the goal.' : 'Moved one step right. Ready for the next action.');
  }, 1200);
};
document.querySelector('#reset').onclick = () => {
  clearTimeout(timer);
  position = 0;
  renderTrack();
  ui.reset();
};
renderTrack();
