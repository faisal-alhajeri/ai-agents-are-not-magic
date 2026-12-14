import test from 'node:test';
import assert from 'node:assert/strict';
import { createMaze, observe, move, chooseDepthFirstMove } from '../maze.js';
import { runDepthFirstSearch } from '../search.js';

test('maze generation is reproducible and observations reveal only local paths', () => {
  const maze = createMaze(42);
  assert.deepEqual(maze, createMaze(42));
  assert.notDeepEqual(maze.cells, createMaze(43).cells);
  assert.deepEqual(Object.keys(observe(maze, maze.start)), ['position', 'openPaths', 'reachedGoal']);
  assert.throws(() => createMaze(42, 6));
  assert.throws(() => move(maze, maze.start, 'up'), /blocked/);
  assert.throws(() => move(maze, maze.start, 'diagonal'), /Direction/);
  assert.throws(() => move(maze, maze.start, 'toString'), /Direction/);
});

test('standalone depth-first search solves 100 mazes using only observations', async () => {
  for (let seed = 0; seed < 100; seed++) {
    const maze = createMaze(seed);
    let position = maze.start;
    let decisions = 0;
    const step = direction => {
      position = move(maze, position, direction);
      return observe(maze, position);
    };
    await runDepthFirstSearch(observe(maze, position), step, () => assert.ok(++decisions <= 400), new AbortController().signal);
    assert.ok(observe(maze, position).reachedGoal, `Seed ${seed}`);
  }
});

test('search backtracks from a dead end and handles an unreachable exit', () => {
  const observations = [
    { position: { x: 1, y: 1 }, openPaths: ['right', 'down'], reachedGoal: false },
    { position: { x: 2, y: 1 }, openPaths: ['left'], reachedGoal: false },
  ];
  assert.equal(chooseDepthFirstMove(observations).direction, 'left');
  observations.push(observations[0]);
  assert.equal(chooseDepthFirstMove(observations).direction, 'down');
  assert.match(chooseDepthFirstMove([{ position: { x: 1, y: 1 }, openPaths: [], reachedGoal: false }]).text, /No exit/);
});

test('search honors cancellation before taking another step', async () => {
  const controller = new AbortController();
  const maze = createMaze(42);
  const initial = observe(maze, maze.start);
  let moves = 0;
  await assert.rejects(runDepthFirstSearch(initial, () => {
    moves++;
    controller.abort();
    return initial;
  }, () => {}, controller.signal), { name: 'AbortError' });
  assert.equal(moves, 1);
});
