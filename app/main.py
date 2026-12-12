from __future__ import annotations

import asyncio
import logging
import os
import re
import time
from collections import OrderedDict
from contextlib import asynccontextmanager, suppress
from pathlib import Path

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .game_state import GameState, Participant
from .llm_service import judge
from .royal_voice import render_voice
from .tiktok_client import TikTokListener

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
log = logging.getLogger(__name__)
ROOT = Path(__file__).parent
state = GameState()
voice_clips: OrderedDict[str, bytes] = OrderedDict()
LAW_COMMAND = re.compile(r"^!?loi(?:\s+([12]))?\s*:\s*(.*)$", re.IGNORECASE | re.DOTALL)


class SimulationInput(BaseModel):
    username: str = Field(default="Visiteur du royaume", max_length=40)
    message: str = Field(default="Je demande audience auprès du Roi.", max_length=500)
    avatar: str = ""
    action: str = "comment"
    diamonds: int = 0


async def handle_like(count: int):
    state.likes += max(1, count)
    revolt = state.likes >= state.like_goal
    if revolt:
        state.likes %= state.like_goal
        state.revolt_until = time.time() + 6
        state.graced = max(0, state.graced - 1)
        state.jailed = max(0, state.jailed - 1)
        await state.publish("revolt")
    else:
        await state.publish("state")


async def handle_comment(person: Participant) -> bool:
    proposal = LAW_COMMAND.fullmatch(person.message.strip())
    if proposal is None:
        return await state.add(person)
    slot = int(proposal[1] or 1) - 1
    law = " ".join(proposal[2].split())
    balance = state.law_credits.get(person.viewer_id, 0)
    if not 5 <= len(law) <= 72 or balance < state.law_gift_goal:
        await state.publish("law_denied", {"username": person.username})
        return False
    remaining = balance - state.law_gift_goal
    if remaining:
        state.law_credits[person.viewer_id] = remaining
    else:
        state.law_credits.pop(person.viewer_id, None)
    state.laws[slot] = law
    await state.publish("law", {**state.snapshot(), "author": person.username, "slot": slot + 1})
    return True


async def handle_gift(username: str, avatar: str, gift_name: str, diamonds: int, viewer_id: str = ""):
    if viewer_id and diamonds > 0:
        state.law_credits[viewer_id] = state.law_credits.get(viewer_id, 0) + diamonds
    info = {"username": username, "gift": gift_name, "diamonds": diamonds}
    if diamonds >= 100:
        state.sovereign = {"name": username, "avatar": avatar, "until": time.time() + 180}
        await state.publish("coup", info)
    elif diamonds >= 30:
        accepted = await state.add(Participant(
            username=username, message=f"Offrande : {gift_name}", avatar=avatar, vip=True, forced_noble=True,
        ))
        await state.publish("gift", {**info, "queued": accepted})
    else:
        accepted = await state.add(Participant(
            username=username, message=f"Offrande : {gift_name}", avatar=avatar, vip=True,
        ))
        await state.publish("gift", {**info, "queued": accepted})


async def handle_follow(username: str):
    await state.publish("follow", {"username": username})


async def handle_subscription(username: str):
    await state.publish("subscription", {"username": username})


async def handle_tiktok_status(status: str, detail: str = ""):
    state.tiktok_status = status
    state.tiktok_error = detail
    await state.publish("state")


async def verdict_worker():
    while True:
        person = await state.next_person()
        subject = {"id": person.id, "username": person.username, "avatar": person.avatar,
                   "message": person.message, "vip": person.vip}
        state.current = {**subject, "titre_sujet": "Audience en cours…", "verdict": "PENDING",
                         "sentence": "Le souverain consulte ses conseillers."}
        await state.publish("judging")
        arrived = time.monotonic() + 1.5
        if person.forced_noble:
            result = {"verdict": "GRACE", "titre_sujet": "Noble de la Cour",
                      "sentence": "Je t’accueille parmi mes nobles pour honorer ton offrande !"}
            state.honors.appendleft(person.username)
        else:
            result = await judge(person.username, person.message, state.sovereign["name"],
                                 timeout=4.0, laws=tuple(state.laws))
        audio, duration = await render_voice(result["sentence"])
        if audio:
            voice_clips[person.id] = audio
            if len(voice_clips) > 16:
                voice_clips.popitem(last=False)
        await asyncio.sleep(max(0, arrived - time.monotonic()))
        state.current = {**subject, **result, "voice_url": f"/api/voice/{person.id}" if audio else None}
        if result["verdict"] == "GRACE":
            state.graced += 1
        else:
            state.jailed += 1
        await state.publish("verdict")
        await asyncio.sleep(max(4.0, duration + 1.0))
        if result["verdict"] == "CACHOT":
            state.prisoner = {"id": person.id, "username": person.username}
        state.current = None
        await state.publish("state")


@asynccontextmanager
async def lifespan(app: FastAPI):
    worker = asyncio.create_task(verdict_worker())
    username = os.getenv("TIKTOK_USERNAME", "").strip()
    listener = TikTokListener(
        username, handle_comment, handle_like, handle_gift, handle_follow, handle_subscription, handle_tiktok_status,
        observe_only=os.getenv("TIKTOK_OBSERVE_ONLY", "false").lower() == "true",
    )
    app.state.tiktok_listener = listener
    tik_task = asyncio.create_task(listener.run()) if username else None
    yield
    worker.cancel()
    if tik_task:
        tik_task.cancel()
        with suppress(asyncio.CancelledError):
            await tik_task
    await listener.close()
    with suppress(asyncio.CancelledError):
        await worker


app = FastAPI(title="L'Audience du Roi", lifespan=lifespan)
app.mount("/static", StaticFiles(directory=ROOT / "static"), name="static")


@app.get("/")
async def home():
    return FileResponse(ROOT / "static" / "index.html")


@app.get("/admin")
async def admin():
    return FileResponse(ROOT / "static" / "admin.html")


@app.get("/api/state")
async def get_state():
    return state.snapshot()


@app.get("/api/voice/{audience_id}")
async def get_voice(audience_id: str):
    audio = voice_clips.get(audience_id)
    if audio is None:
        raise HTTPException(404, "Voix indisponible")
    return Response(audio, media_type="audio/wav")


@app.post("/api/simulate")
async def simulate(data: SimulationInput):
    if not state.simulation:
        raise HTTPException(403, "Activez SIMULATION_MODE=true pour utiliser le panneau de simulation.")
    action = data.action.lower()
    viewer_id = f"simulation:{data.username.strip().casefold()}"
    if action == "comment":
        accepted = await handle_comment(Participant(data.username, data.message, data.avatar, viewer_id=viewer_id))
        if LAW_COMMAND.fullmatch(data.message.strip()):
            return {"ok": accepted, "message": "Loi adoptée" if accepted else "Crédit insuffisant ou texte invalide"}
        return {"ok": accepted, "message": "Ajouté à la file" if accepted else "File complète"}
    if action == "like":
        await handle_like(max(1, data.diamonds or 1))
        return {"ok": True, "message": "Likes ajoutés"}
    if action == "gift":
        await handle_gift(data.username, data.avatar, data.message or "Rose", max(1, data.diamonds), viewer_id)
        return {"ok": True, "message": "Cadeau envoyé"}
    if action == "follow":
        await handle_follow(data.username)
        return {"ok": True, "message": "Suivi reçu"}
    if action == "subscription":
        await handle_subscription(data.username)
        return {"ok": True, "message": "Abonnement reçu"}
    raise HTTPException(400, "Action inconnue")


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    channel: asyncio.Queue = asyncio.Queue(maxsize=32)
    state.listeners.add(channel)
    await websocket.send_json({"event": "state", "data": state.snapshot()})
    try:
        while True:
            payload = await channel.get()
            await websocket.send_json(payload)
    except WebSocketDisconnect:
        pass
    finally:
        state.listeners.discard(channel)


@app.get("/health")
async def health():
    listener = app.state.tiktok_listener
    return {"status": "ok", "queue": state.queue_size(), "simulation": state.simulation,
            "tiktok": state.tiktok_status, "tiktok_error": state.tiktok_error,
            "tiktok_room_id": listener.room_id, "tiktok_received": dict(listener.received),
            "tiktok_observe_only": listener.observe_only}
