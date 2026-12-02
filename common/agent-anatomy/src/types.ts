export interface ToolDefinition {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly enabled?: boolean;
}

export interface ToolState extends ToolDefinition {
  readonly enabled: boolean;
  readonly active: boolean;
}

export interface AgentAnatomyOptions {
  readonly tools?: readonly ToolDefinition[];
  readonly playground?: Node;
  readonly onToolsChange?: (tools: readonly ToolState[]) => void;
}

export interface AgentAnatomy {
  readonly element: HTMLElement;
  readonly playground: HTMLElement;
  setLLMThinking(thinking: boolean): void;
  setLLMResponse(response: string): void;
  appendLLMResponse(chunk: string): void;
  setAgentState(state: 'idle' | 'working', message?: string): void;
  addTool(tool: ToolDefinition): void;
  removeTool(id: string): void;
  setToolEnabled(id: string, enabled: boolean): void;
  setActiveTool(id: string | null): void;
  getTools(): ToolState[];
  getEnabledTools(): ToolState[];
  setPlayground(content: Node | null): void;
  reset(): void;
  destroy(): void;
}
