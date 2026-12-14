import json
import subprocess
from urllib.parse import urlsplit

from openai.types.chat import ChatCompletionToolParam


TOOL_CATALOG: list[ChatCompletionToolParam] = [
    {
        "type": "function",
        "function": {
            "name": "curl",
            "description": (
                "Fetch an HTTP or HTTPS URL directly using curl. Returns up to 20000 "
                "characters of raw page content. Use a website URL, a site's search URL, "
                "or links from a previously fetched page. This is not a search engine "
                "and does not execute JavaScript or bypass bot protection."
            ),
            "strict": True,
            "parameters": {
                "type": "object",
                "properties": {
                    "url": {
                        "type": "string",
                        "description": "The full HTTP or HTTPS URL to fetch, including any search query parameters.",
                    }
                },
                "required": ["url"],
                "additionalProperties": False,
            },
        },
    }
]


def execute_tool(name: str, arguments: str) -> str:
    if name != "curl":
        return f"Tool error: unknown tool '{name}'."

    try:
        parameters = json.loads(arguments)
    except json.JSONDecodeError:
        return "Tool error: arguments must be valid JSON."

    if not isinstance(parameters, dict) or set(parameters) != {"url"}:
        return "Tool error: arguments must contain only 'url'."

    url = parameters["url"]
    if not isinstance(url, str) or not url.strip():
        return "Tool error: url must be a non-empty string."

    url = url.strip()
    try:
        parsed_url = urlsplit(url)
        if parsed_url.scheme not in {"http", "https"} or not parsed_url.hostname:
            return "Tool error: url must be a full HTTP or HTTPS URL."
    except ValueError:
        return "Tool error: invalid URL."

    return fetch_url(url)


def fetch_url(url: str) -> str:
    try:
        result = subprocess.run(
            [
                "curl",
                "--silent",
                "--show-error",
                "--fail",
                "--location",
                "--proto", "=http,https",
                "--proto-redir", "=http,https",
                "--max-redirs", "5",
                "--max-time", "20",
                "--max-filesize", "1000000",
                "--url", url,
            ],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=25,
            check=True,
        )
    except subprocess.CalledProcessError as error:
        return f"Fetch failed for {url}: {error.stderr.strip()}"
    except (OSError, subprocess.TimeoutExpired) as error:
        return f"Fetch failed for {url}: {error}"

    content = result.stdout
    if not content.strip():
        return f"Fetch failed for {url}: the server returned an empty page."
    if len(content) > 20000:
        content = content[:20000] + "\n[Content truncated to 20000 characters]"
    return f"URL: {url}\n\n{content}"
