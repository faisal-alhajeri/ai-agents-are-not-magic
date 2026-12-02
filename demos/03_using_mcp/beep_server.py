import math
import shutil
import struct
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

from mcp.server.fastmcp import FastMCP


server = FastMCP("beep")


@server.tool(description="Play a short beep on the machine running this MCP server.")
def beep() -> str:
    player = next(
        (path for name in ("pw-play", "paplay", "aplay", "afplay") if (path := shutil.which(name))),
        None,
    )
    if player is None:
        print("\a", end="", file=sys.stderr, flush=True)
        return "Terminal bell sent. It is audible only if the terminal's bell is enabled."

    with tempfile.TemporaryDirectory() as directory:
        sound_path = Path(directory) / "beep.wav"
        sample_rate = 44100
        samples = b"".join(
            struct.pack("<h", int(8000 * math.sin(2 * math.pi * 880 * index / sample_rate)))
            for index in range(sample_rate // 5)
        )
        with wave.open(str(sound_path), "wb") as sound:
            sound.setnchannels(1)
            sound.setsampwidth(2)
            sound.setframerate(sample_rate)
            sound.writeframes(samples)

        try:
            subprocess.run(
                [player, str(sound_path)],
                capture_output=True,
                text=True,
                timeout=5,
                check=True,
            )
        except subprocess.CalledProcessError as error:
            raise RuntimeError(f"Audio playback failed: {error.stderr.strip()}") from error
        except (OSError, subprocess.TimeoutExpired) as error:
            raise RuntimeError(f"Audio playback failed: {error}") from error

    return "Beep played."


if __name__ == "__main__":
    server.run(transport="stdio")
