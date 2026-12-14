import json

from openai import APIError, OpenAI
from openai.types.chat import ChatCompletionMessageParam, ChatCompletionToolParam


TOOL_CATALOG: list[ChatCompletionToolParam] = [
    {
        "type": "function",
        "function": {
            "name": "delegate_task",
            "description": (
                "Send a focused, self-contained task to a fresh subagent and get its answer. "
                "Include all necessary context and the desired output. The subagent cannot "
                "see this conversation, use tools, or delegate further."
            ),
            "strict": True,
            "parameters": {
                "type": "object",
                "properties": {
                    "task": {
                        "type": "string",
                        "description": "The complete task, context, and expected output for the subagent.",
                    }
                },
                "required": ["task"],
                "additionalProperties": False,
            },
        },
    }
]


def execute_tool(client: OpenAI, model: str, name: str, arguments: str) -> str:
    if name != "delegate_task":
        return f"Tool error: unknown tool '{name}'."
    try:
        parameters = json.loads(arguments)
    except json.JSONDecodeError:
        return "Tool error: arguments must be valid JSON."
    if not isinstance(parameters, dict) or set(parameters) != {"task"}:
        return "Tool error: arguments must contain only 'task'."
    task = parameters["task"]
    if not isinstance(task, str) or not task.strip():
        return "Tool error: task must be a non-empty string."

    try:
        return delegate_task(client, model, task)
    except APIError as error:
        return f"Subagent request failed: {error}"


def delegate_task(client: OpenAI, model: str, task: str) -> str:
    messages: list[ChatCompletionMessageParam] = [
        {
            "role": "system",
            "content": (
                "You are a subagent handling one delegated task. Complete the task directly "
                "and return a concise, useful result to the main agent. You have no access "
                "to the main conversation or tools. State uncertainties and do not claim "
                "to have browsed the web or executed code."
            ),
        },
        {"role": "user", "content": task},
    ]
    response = client.chat.completions.create(model=model, messages=messages)
    message = response.choices[0].message
    return message.refusal or message.content or "Subagent returned no answer."
