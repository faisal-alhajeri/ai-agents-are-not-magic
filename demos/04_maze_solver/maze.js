export const DIRECTIONS = Object.freeze({
  up: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
});

export function createMaze(seed = Date.now(), size = 15) {
  if (!Number.isInteger(size) || size < 5 || size % 2 === 0) throw new Error('Maze size must be an odd integer of at least 5.');
  const cells = Array.from({ length: size }, () => Array(size).fill('#'));
  const random = seededRandom(seed);
  const stack = [{ x: 1, y: 1 }];
  cells[1][1] = '.';
  while (stack.length) {
    const current = stack.at(-1);
    const choices = Object.values(DIRECTIONS).filter(({ x, y }) => {
      const next = { x: current.x + x * 2, y: current.y + y * 2 };
      return next.x > 0 && next.y > 0 && next.x < size - 1 && next.y < size - 1 && cells[next.y][next.x] === '#';
    });
    if (!choices.length) {
      stack.pop();
      continue;
    }
    const delta = choices[Math.floor(random() * choices.length)];
    const next = { x: current.x + delta.x * 2, y: current.y + delta.y * 2 };
    cells[current.y + delta.y][current.x + delta.x] = '.';
    cells[next.y][next.x] = '.';
    stack.push(next);
  }
  return { cells, start: { x: 1, y: 1 }, goal: { x: size - 2, y: size - 2 }, seed };
}

export function observe(maze, position) {
  const openPaths = Object.entries(DIRECTIONS)
    .filter(([, delta]) => maze.cells[position.y + delta.y]?.[position.x + delta.x] === '.')
    .map(([direction]) => direction);
  return { position: { ...position }, openPaths, reachedGoal: position.x === maze.goal.x && position.y === maze.goal.y };
}

export function move(maze, position, direction) {
  if (!Object.hasOwn(DIRECTIONS, direction)) throw new Error('Direction must be up, right, down, or left.');
  if (!observe(maze, position).openPaths.includes(direction)) throw new Error(`The path ${direction} is blocked.`);
  const delta = DIRECTIONS[direction];
  return { x: position.x + delta.x, y: position.y + delta.y };
}

export function chooseDepthFirstMove(observations) {
  const visited = new Set();
  const path = [];
  for (const observation of observations) {
    const key = positionKey(observation.position);
    visited.add(key);
    const previous = path.findIndex(position => positionKey(position) === key);
    if (previous >= 0) path.splice(previous + 1);
    else path.push(observation.position);
  }
  const current = observations.at(-1);
  if (!current) throw new Error('An initial observation is required.');
  if (current.reachedGoal) return { text: 'Reached the exit.' };
  for (const direction of current.openPaths) {
    const delta = DIRECTIONS[direction];
    const next = { x: current.position.x + delta.x, y: current.position.y + delta.y };
    if (!visited.has(positionKey(next))) return { direction, text: `Explore the unvisited path ${direction}.` };
  }
  const parent = path.at(-2);
  if (!parent) return { text: 'All reachable paths have been explored. No exit found.' };
  const direction = current.openPaths.find(direction => {
    const delta = DIRECTIONS[direction];
    return current.position.x + delta.x === parent.x && current.position.y + delta.y === parent.y;
  });
  if (!direction) throw new Error('The backtracking path is unavailable.');
  return { direction, text: `Dead end or explored junction. Backtrack ${direction}.` };
}

export function positionKey(position) {
  return `${position.x},${position.y}`;
}

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6D2B79F5;
    let value = Math.imul(state ^ state >>> 15, 1 | state);
    value ^= value + Math.imul(value ^ value >>> 7, 61 | value);
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  };
}
