import { chooseDepthFirstMove } from './maze.js';

export async function runDepthFirstSearch(initial, step, onDecision, signal) {
  const observations = [initial];
  while (true) {
    signal.throwIfAborted();
    const start = performance.now();
    const action = chooseDepthFirstMove(observations);
    onDecision({ milliseconds: performance.now() - start });
    if (!action.direction) return;
    observations.push(await step(action.direction, signal));
  }
}
