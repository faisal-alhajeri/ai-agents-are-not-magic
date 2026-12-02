import { createAgentAnatomy } from '../dist/index.js';

const world = document.createElement('div');
world.className = 'world';
world.innerHTML = '<div class="track"></div><p class="hint">Ask the agent to reach the flag. Toggle tools to change what it can do.</p>';
const track = world.querySelector('.track');
let position = 0;
const ui = createAgentAnatomy(document.querySelector('#anatomy'), {
  models: [createDemoModel('steady', 'Demo · steady', 450), createDemoModel('quick', 'Demo · quick', 120)],
  instructions: 'Move the player to the flag using the available tools.',
  tools: [
    {
      id: 'move', name: 'move', description: 'Move the player one step to the right',
      parameters: { type: 'object', properties: { direction: { type: 'string', enum: ['right'] } }, required: ['direction'], additionalProperties: false },
      async execute({ direction }, { signal }) {
        if (direction !== 'right') throw new Error('Only right is supported.');
        await delay(500, signal);
        position = Math.min(position + 1, 4);
        renderTrack();
        return { position, reachedGoal: position === 4 };
      },
    },
    {
      id: 'inspect', name: 'inspect', description: 'Read the current environment',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      execute() { return { position, goal: 4 }; },
    },
  ],
  playground: world,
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

function createDemoModel(id, name, wait) {
  return {
    id, name,
    async generate({ messages, tools, signal, onText }) {
      await delay(wait, signal);
      const results = messages.filter(message => message.role === 'tool' && !message.error);
      const last = results.at(-1);
      const reachedGoal = last?.result?.reachedGoal || last?.result?.position === 4;
      const canMove = tools.some(tool => tool.id === 'move');
      const shouldInspect = !results.length && tools.some(tool => tool.id === 'inspect');
      const toolId = shouldInspect ? 'inspect' : canMove && !reachedGoal ? 'move' : null;
      const text = toolId === 'inspect' ? 'I will inspect the environment.' : toolId === 'move' ? 'The flag is to the right. I will move one step.' : reachedGoal ? 'The player reached the goal.' : 'The move tool is disabled. Enable it and try again.';
      for (const word of text.split(' ')) {
        signal.throwIfAborted();
        onText(`${word} `);
        await delay(25, signal);
      }
      return { text, toolCalls: toolId ? [{ id: `call-${messages.length}`, toolId, input: toolId === 'move' ? { direction: 'right' } : {} }] : [] };
    },
  };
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

const runButton = document.querySelector('#run');
const resetButton = document.querySelector('#reset');
const stopButton = document.querySelector('#stop');
stopButton.disabled = true;
runButton.onclick = async () => {
  runButton.disabled = true;
  resetButton.disabled = true;
  stopButton.disabled = false;
  try {
    await ui.run('Reach the flag.');
  } catch (error) {
    if (error.name !== 'AbortError') console.error(error);
  } finally {
    runButton.disabled = false;
    resetButton.disabled = false;
    stopButton.disabled = true;
  }
};
stopButton.onclick = () => ui.stop();
resetButton.onclick = () => {
  position = 0;
  renderTrack();
  ui.reset();
};
renderTrack();
