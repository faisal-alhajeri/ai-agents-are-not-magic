import json
import subprocess

from openai.types.chat import ChatCompletionToolParam


TOOL_CATALOG: list[ChatCompletionToolParam] = [
    {
        "type": "function",
        "function": {
            "name": "web_search",
            "description": (
                "Search the web using DuckDuckGo and return up to 20000 characters of raw HTML. "
                "Uses curl: JavaScript is not executed and bot protection may block results."
            ),
            "strict": True,
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "The search query to look up on the web.",
                    }
                },
                "required": ["query"],
                "additionalProperties": False,
            },
        },
    }
]


def execute_tool(name: str, arguments: str) -> str:
    if name != "web_search":
        return f"Tool error: unknown tool '{name}'."

    try:
        parameters = json.loads(arguments)
    except json.JSONDecodeError:
        return "Tool error: arguments must be valid JSON."

    if not isinstance(parameters, dict) or set(parameters) != {"query"}:
        return "Tool error: arguments must contain only 'query'."

    query = parameters["query"]
    if not isinstance(query, str) or not query.strip():
        return "Tool error: query must be a non-empty string."

    return web_search(query)


def web_search(query: str) -> str:
    try:
        result = subprocess.run(
            [
                "curl",
                "--silent",
                "--show-error",
                "--fail",
                "--location",
                "--max-time", "20",
                "--max-filesize", "1000000",
                "--get",
                "--data-urlencode", f"q={query}",
                "https://html.duckduckgo.com/html/",
            ],
            capture_output=True,
            text=True,
            timeout=25,
            check=True,
        )
    except subprocess.CalledProcessError as error:
        return f"Search failed: {error.stderr.strip()}"
    except (OSError, subprocess.TimeoutExpired) as error:
        return f"Search failed: {error}"

    html = result.stdout
    if not html.strip():
        return "Search failed: the server returned an empty page."
    if len(html) > 20000:
        return html[:20000] + "\n[HTML truncated to 20000 characters]"
    return html
