import test from 'node:test';
import assert from 'node:assert/strict';
import { applyDrawingTool, createDrawingTools, renderDrawing } from '../drawing.js';

const wheel = { id: 'left-wheel', x: 100, y: 200, radius: 30, strokeWidth: 2, stroke: '#112233', fill: '#334455', filled: true };
const road = { id: 'road', x: 0, y: 200, width: 900, height: 100, strokeWidth: 0, stroke: '#112233', fill: '#334455', filled: false };

test('creates, removes, and replaces named shapes without mutating the scene', () => {
  const original = [];
  const first = applyDrawingTool(original, 'draw_rectangle', road);
  const second = applyDrawingTool(first, 'draw_circle', wheel);
  const removed = applyDrawingTool(second, 'remove_element', { id: wheel.id });
  const edited = applyDrawingTool(removed, 'draw_circle', { ...wheel, radius: 40 });
  assert.deepEqual(original, []);
  assert.equal(first.length, 1);
  assert.equal(second[1].radius, 30);
  assert.equal(edited[1].radius, 40);
  assert.deepEqual(edited[0], second[0]);
});

test('rejects invalid geometry, duplicate IDs, unknown tools and invalid styles', () => {
  for (const patch of [{ radius: -1 }, { x: 0 }, { x: NaN }, { x: '100' }, { y: 600 }, { strokeWidth: 41 }, { filled: 'yes' }, { fill: 'red' }, { id: '<script>' }, { unexpected: true }]) {
    assert.throws(() => applyDrawingTool([], 'draw_circle', { ...wheel, ...patch }));
  }
  assert.throws(() => applyDrawingTool([], 'draw_circle', null));
  assert.throws(() => applyDrawingTool([], 'unknown', wheel));
  assert.throws(() => applyDrawingTool([], 'remove_element', { id: 'missing' }));
  assert.throws(() => applyDrawingTool(applyDrawingTool([], 'draw_circle', wheel), 'draw_circle', wheel));
  assert.throws(() => applyDrawingTool([], 'draw_rectangle', { ...road, width: 0 }));
});

test('tool schemas match validated inputs and execute through the supplied handler', () => {
  const calls = [];
  const tools = createDrawingTools((...args) => calls.push(args));
  assert.equal(tools.length, 3);
  for (const tool of tools) assert.deepEqual(tool.parameters.required, Object.keys(tool.parameters.properties));
  tools[0].execute(wheel, { signal: 'signal' });
  assert.deepEqual(calls[0], ['draw_circle', wheel, { signal: 'signal' }]);
});

test('canvas renders in layer order, honors fill and does not stroke at width zero', () => {
  const calls = [];
  const context = new Proxy({}, { get: (_, key) => (...args) => calls.push([key, ...args]), set: () => true });
  const shapes = applyDrawingTool(applyDrawingTool([], 'draw_rectangle', road), 'draw_circle', wheel);
  renderDrawing({ width: 900, height: 600, getContext: () => context }, shapes);
  assert.equal(calls.filter(call => call[0] === 'fill').length, 1);
  assert.equal(calls.filter(call => call[0] === 'stroke').length, 1);
  assert.ok(calls.findIndex(call => call[0] === 'rect') < calls.findIndex(call => call[0] === 'arc'));
});
