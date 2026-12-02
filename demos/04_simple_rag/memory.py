from pathlib import Path

from pydantic import BaseModel, Field, ValidationError


class Turn(BaseModel):
    user: str
    assistant: str


class Conversation(BaseModel):
    turns: list[Turn] = Field(default_factory=list)


def load_conversations(directory: Path) -> list[Conversation]:
    conversations: list[Conversation] = []
    for path in sorted(directory.glob("*.json")):
        try:
            conversations.append(Conversation.model_validate_json(path.read_text()))
        except (OSError, ValidationError) as error:
            print(f"Skipping unreadable conversation {path.name}: {error}")
    return conversations


def save_conversation(path: Path, conversation: Conversation) -> None:
    if not conversation.turns:
        return

    path.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = path.with_suffix(".tmp")
    temporary_path.write_text(conversation.model_dump_json(indent=2))
    temporary_path.replace(path)
