import os
from pathlib import Path

from dotenv import load_dotenv
from openai import APIError, OpenAI
from openai.types.chat import ChatCompletionMessageParam


def main() -> None:
    load_dotenv(Path(__file__).with_name(".env"))
    api_key = os.environ.get("OPENROUTER_API_KEY")
    if not api_key:
        raise SystemExit("Set OPENROUTER_API_KEY in demos/01_simple/.env before running this demo.")

    model = os.environ.get("OPENROUTER_MODEL", "openai/gpt-4o-mini")
    client = OpenAI(api_key=api_key, base_url="https://openrouter.ai/api/v1")
    messages: list[ChatCompletionMessageParam] = [
        {"role": "system", "content": "You are a helpful assistant always respond with arabic."}
    ]

    while True:
        user_input = input("You: ").strip()

        messages.append({"role": "user", "content": user_input})
        response = client.chat.completions.create(model=model, messages=messages)

        reply = response.choices[0].message.content or ""
        messages.append({"role": "assistant", "content": reply})
        print(f"Assistant: {reply}\n")


if __name__ == "__main__":
    main()
