export const styles = `
.agent-anatomy {
  --aa-surface: #ffffff;
  --aa-background: #f1f5fa;
  --aa-ink: #172b46;
  --aa-muted: #62748c;
  --aa-border: #d8e2ef;
  --aa-llm-color: #365fce;
  --aa-agent-color: #087f83;
  --aa-tool-color: #b96b22;
  box-sizing: border-box;
  display: grid;
  grid-template-columns: minmax(260px, 1fr) minmax(0, 2fr);
  gap: 16px;
  padding: 16px;
  border: 1px solid var(--aa-border);
  border-radius: 20px;
  background: var(--aa-background);
  color: var(--aa-ink);
  font: 14px/1.6 'Segoe UI', system-ui, sans-serif;
  container-type: inline-size;
}
.agent-anatomy *, .agent-anatomy *::before, .agent-anatomy *::after { box-sizing: border-box; }
.agent-anatomy .aa-stack { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
.agent-anatomy .aa-panel {
  --aa-color: var(--aa-llm-color);
  padding: 22px;
  min-width: 0;
  border: 1px solid var(--aa-border);
  border-radius: 12px;
  background: var(--aa-surface);
  transition: border-color 180ms, box-shadow 180ms;
}
.agent-anatomy .aa-agent { --aa-color: var(--aa-agent-color); }
.agent-anatomy .aa-tools { --aa-color: var(--aa-tool-color); flex: 1; }
.agent-anatomy .aa-panel[data-active="true"] {
  border-color: var(--aa-color);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--aa-color) 35%, transparent), 0 0 32px color-mix(in srgb, var(--aa-color) 45%, transparent), inset 0 0 20px color-mix(in srgb, var(--aa-color) 10%, transparent);
}
.agent-anatomy .aa-header { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.agent-anatomy .aa-header h2 { margin: 0; font: 650 19px/1.3 'Trebuchet MS', system-ui, sans-serif; letter-spacing: -.4px; }
.agent-anatomy .aa-caption { margin: 5px 0 18px; color: var(--aa-muted); font-size: 12px; }
.agent-anatomy .aa-header .aa-caption { margin: 0; }
.agent-anatomy .aa-status, .agent-anatomy .aa-count { color: var(--aa-muted); font: 11px/1.5 ui-monospace, monospace; }
.agent-anatomy .aa-status { display: flex; align-items: center; gap: 7px; }
.agent-anatomy .aa-status::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: var(--aa-border); }
.agent-anatomy [data-active="true"] > .aa-header .aa-status { color: var(--aa-color); }
.agent-anatomy [data-active="true"] > .aa-header .aa-status::before { background: var(--aa-color); animation: aa-pulse 1.6s ease-in-out infinite; }
.agent-anatomy .aa-settings { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; margin-bottom: 16px; color: var(--aa-muted); font-size: 12px; }
.agent-anatomy .aa-settings summary { cursor: pointer; color: var(--aa-llm-color); }
.agent-anatomy .aa-settings p { margin: 4px 0 0; }
.agent-anatomy .aa-settings form, .agent-anatomy .aa-model-label { display: flex; align-items: center; gap: 8px; }
.agent-anatomy .aa-settings form, .agent-anatomy .aa-key input { margin-top: 6px; }
.agent-anatomy .aa-settings button { padding: 8px 12px; font: inherit; background: var(--aa-llm-color); color: white; border: none; border-radius: 6px; cursor: pointer; }
.agent-anatomy .aa-settings input, .agent-anatomy .aa-model { min-width: 0; width: 100%; padding: 8px; border: 1px solid var(--aa-border); border-radius: 6px; background: var(--aa-surface); color: var(--aa-ink); font: inherit; }
.agent-anatomy .aa-model:focus-visible { outline: 3px solid var(--aa-llm-color); outline-offset: 2px; }
.agent-anatomy .aa-model:disabled { opacity: .6; }
.agent-anatomy .aa-response { white-space: pre-wrap; overflow-wrap: anywhere; max-height: 300px; min-height: 64px; overflow: auto; }
.agent-anatomy .aa-response:empty::before { content: 'The model’s response will appear here.'; color: var(--aa-muted); }
.agent-anatomy .aa-message { margin: 0; overflow-wrap: anywhere; }
.agent-anatomy .aa-tool-list { display: flex; flex-direction: column; gap: 8px; }
.agent-anatomy .aa-tool { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 12px; border: 1px solid var(--aa-border); border-radius: 8px; cursor: pointer; }
.agent-anatomy .aa-tool[data-active="true"] { border-color: var(--aa-tool-color); background: color-mix(in srgb, var(--aa-tool-color) 8%, var(--aa-surface)); box-shadow: inset 4px 0 var(--aa-tool-color), 0 0 16px color-mix(in srgb, var(--aa-tool-color) 40%, transparent); }
.agent-anatomy .aa-tool[data-enabled="false"] .aa-tool-text { opacity: .55; }
.agent-anatomy .aa-tool-text { display: flex; flex-direction: column; min-width: 0; overflow-wrap: anywhere; }
.agent-anatomy .aa-tool-text strong { font-weight: 600; font-size: 13px; }
.agent-anatomy .aa-tool-text span { color: var(--aa-muted); font-size: 11px; }
.agent-anatomy .aa-tool input { appearance: none; flex-shrink: 0; margin: 0; width: 32px; height: 19px; padding: 3px; border: none; border-radius: 20px; background: var(--aa-border); cursor: pointer; }
.agent-anatomy .aa-tool input::before { content: ''; display: block; width: 13px; height: 13px; background: white; border-radius: 50%; transition: transform 120ms; }
.agent-anatomy .aa-tool input:checked { background: var(--aa-agent-color); }
.agent-anatomy .aa-tool input:checked::before { transform: translateX(13px); }
.agent-anatomy .aa-tool input:focus-visible { outline: 3px solid var(--aa-llm-color); outline-offset: 4px; }
.agent-anatomy .aa-tool:focus-within { border-color: var(--aa-llm-color); }
.agent-anatomy .aa-empty { margin: 0; color: var(--aa-muted); }
.agent-anatomy .aa-stage { display: flex; flex-direction: column; }
.agent-anatomy .aa-stage > .aa-header { padding-bottom: 20px; border-bottom: 1px solid var(--aa-border); }
.agent-anatomy .aa-playground { flex: 1; min-width: 0; min-height: 280px; padding-top: 20px; overflow-wrap: anywhere; }
@keyframes aa-pulse { 50% { opacity: .35; } }
@container (max-width: 640px) {
  .agent-anatomy .aa-stack { grid-column: 1 / -1; }
  .agent-anatomy .aa-stage { grid-column: 1 / -1; }
}
@media (max-width: 480px) {
  .agent-anatomy { grid-template-columns: minmax(0, 1fr); padding: 8px; gap: 8px; }
  .agent-anatomy .aa-panel { padding: 16px; }
}
@media (prefers-reduced-motion: reduce) {
  .agent-anatomy *, .agent-anatomy *::before { animation: none !important; transition: none !important; }
}
`;
