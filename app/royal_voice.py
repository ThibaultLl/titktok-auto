"""Generate short French voice clips locally for the broadcast page."""
import asyncio
import io
import logging
import wave
from functools import lru_cache

log = logging.getLogger(__name__)


@lru_cache(maxsize=1)
def voice():
    from piper import PiperVoice

    return PiperVoice.load("/opt/voices/fr_FR-tom-medium.onnx")


def _render(text: str) -> tuple[bytes, float]:
    from piper import SynthesisConfig

    buffer = io.BytesIO()
    spoken = text.replace("’", "'").strip()
    config = SynthesisConfig(length_scale=0.93, noise_scale=0.55, noise_w_scale=0.65)
    with wave.open(buffer, "wb") as target:
        voice().synthesize_wav(spoken, target, syn_config=config)
    buffer.seek(0)
    with wave.open(buffer, "rb") as source:
        duration = source.getnframes() / source.getframerate()
    return buffer.getvalue(), duration


async def render_voice(text: str) -> tuple[bytes, float]:
    try:
        return await asyncio.to_thread(_render, text[:400])
    except Exception:
        log.exception("Could not synthesize the royal verdict")
        return b"", 0.0
