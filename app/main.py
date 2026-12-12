from __future__ import annotations

import asyncio
import logging
import os
import re
import time
from collections import OrderedDict, deque
from contextlib import asynccontextmanager, suppress
from pathlib import Path
from unicodedata import combining, normalize
from uuid import uuid4

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .court_events import EVENT_COMMANDS
from .game_state import GameState, Participant
from .llm_service import judge
from .royal_voice import render_voice
from .tiktok_client import TikTokListener

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
log = logging.getLogger(__name__)
ROOT = Path(__file__).parent
state = GameState()
voice_clips: OrderedDict[str, bytes] = OrderedDict()
spoken_turn = asyncio.Lock()
follow_names: asyncio.Queue[str] = asyncio.Queue()
LAW_COMMAND = re.compile(r"^!?loi(?:\s+([12]))?\s*:\s*(.*)$", re.IGNORECASE | re.DOTALL)
GUARD_REQUEST = re.compile(
    r"^!garde[\s!.?]*$|\b(?:devenir|être)\s+(?:(?:un|une|ton|ta|votre)\s+)?garde\b",
    re.IGNORECASE,
)
DOUDOU_REQUEST = re.compile(r"\b(?:a+l+o+|he+l+o+)\s*(?:mon\s+)?do+u+\s*do+u+\b")
THRONE_REQUEST = re.compile(
    r"\b(?:je (?:veux|voudrais|souhaite|compte|vais|peux|pourrais|dois)|j aimerais|puis je|est ce que je peux)\s+"
    r"(?:(?:te|vous) (?:remplacer|detroner|renverser)|(?:remplacer|detroner|renverser) (?:le roi|le souverain)|"
    r"(?:prendre|occuper|usurper|reclamer|recuperer) (?:(?:ta|votre) place|(?:ton|votre|le) trone|"
    r"(?:ta|votre|la) couronne|le pouvoir)|"
    r"(?:avoir\s+)?(?:(?:ta|votre) (?:couronne|place)|(?:ton|votre) trone)|"
    r"(?:devenir|etre) (?:le |la |ton |ta )?(?:roi|reine|souverain|souveraine)|"
    r"regner a ta place|m asseoir sur (?:ton|le) trone)\b"
    r"|\bje (?:te (?:remplace|detrone|renverse)|(?:prends|reclame|recupere) "
    r"(?:ta place|ta couronne|ton trone|le trone|la couronne)|suis (?:le nouveau roi|la nouvelle reine))\b"
    r"|\b(?:donne|cede|laisse) moi (?:ta couronne|ton trone|ta place|la couronne|le trone)\b"
    r"|\b(?:ta couronne|ton trone|le trone|la couronne) (?:est|sera) a moi\b"
)


def chat_search_text(message: str) -> str:
    unaccented = "".join(letter for letter in normalize("NFKD", message.casefold()) if not combining(letter))
    return re.sub(r"[\W_]+", " ", unaccented)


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
    message = person.message.strip()
    command = message.casefold()
    if command in EVENT_COMMANDS:
        accepted = state.court_events.vote(person.viewer_id, command, time.time())
        if accepted:
            await state.publish("state")
        return accepted
    proposal = LAW_COMMAND.fullmatch(message)
    if proposal is None:
        if DOUDOU_REQUEST.search(chat_search_text(message)):
            await state.publish("allo_doudou", {"id": person.id})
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


async def handle_gift(username: str, avatar: str, gift_name: str, diamonds: int,
                      viewer_id: str = "", count: int = 1):
    state.record_gift(username, gift_name, count)
    if viewer_id and diamonds > 0:
        state.law_credits[viewer_id] = state.law_credits.get(viewer_id, 0) + diamonds
    info = {"username": username, "gift": gift_name, "diamonds": diamonds, "count": count}
    if " ".join(gift_name.split()).casefold() in {"galaxie", "galaxy"}:
        state.dethrone(username, avatar)
        await state.publish("coup")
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
    await state.publish("state")


async def handle_follow(username: str):
    await state.publish("follow", {"username": username})
    follow_names.put_nowait(" ".join(username.split())[:32] or "nouveau sujet")


async def store_voice(clip_id: str, sentence: str) -> tuple[str | None, float]:
    audio, duration = await render_voice(sentence)
    if not audio:
        return None, 0.0
    voice_clips[clip_id] = audio
    if len(voice_clips) > 16:
        voice_clips.popitem(last=False)
    return f"/api/voice/{clip_id}", duration


async def follow_voice_worker():
    while True:
        names = [await follow_names.get()]
        async with spoken_turn:
            while not follow_names.empty():
                names.append(follow_names.get_nowait())
            shown_names = " et ".join(names[:2]) if len(names) <= 2 else ", ".join(names[:3])
            if len(names) > 3:
                shown_names += " et les autres nouveaux sujets"
            sentence = f"Je te souhaite la bienvenue à ma cour, {shown_names} !" if len(names) == 1 else (
                f"Je vous souhaite la bienvenue à ma cour, {shown_names} !"
            )
            clip_id = f"follow-{uuid4().hex[:12]}"
            url, duration = await store_voice(clip_id, sentence)
            if url:
                await state.publish("follow_voice", {"id": clip_id, "voice_url": url, "kind": "follow"})
                await asyncio.sleep(duration + .45)


async def handle_subscription(username: str):
    await state.publish("subscription", {"username": username})


async def handle_tiktok_status(status: str, detail: str = ""):
    state.tiktok_status = status
    state.tiktok_error = detail
    await state.publish("state")


async def court_events_worker(auto_enabled: bool):
    was_live = False
    while True:
        now = time.time()
        events = state.court_events
        live = auto_enabled and state.tiktok_status == "connected"
        if live and not was_live:
            events.next_at = now + 15
        was_live = live

        outcome = events.finish_if_ready(now, state.prisoner is not None)
        if outcome:
            if outcome == "escape":
                state.prisoner = None
            await state.publish("state")
        elif live and now >= events.next_at and events.start(now, state.prisoner is not None):
            await state.publish("court_event_start")
        await asyncio.sleep(.5)


async def verdict_worker():
    recent_lines: deque[str] = deque(maxlen=8)
    consecutive_refusals = 0
    while True:
        person = await state.next_person()
        guard_request = bool(person.viewer_id and GUARD_REQUEST.search(person.message.strip()))
        serving = guard_request and any(guard and guard["viewer_id"] == person.viewer_id for guard in state.guards)
        subject = {"id": person.id, "username": person.username, "avatar": person.avatar,
                   "message": "Je demande à devenir garde du roi." if person.message.strip().casefold() == "!garde"
                   else person.message, "vip": person.vip}
        state.current = {**subject, "titre_sujet": "Audience en cours…", "verdict": "PENDING",
                         "sentence": "Le souverain consulte ses conseillers."}
        await state.publish("judging")
        arrived = time.monotonic() + 1.5
        if THRONE_REQUEST.search(chat_search_text(person.message)):
            result = {"verdict": "CACHOT", "titre_sujet": "Prétendant au trône",
                      "sentence": "Je t’envoie au cachot : pour me détrôner, il fallait une Galaxie !"}
        elif person.forced_noble:
            result = {"verdict": "GRACE", "titre_sujet": "Noble de la Cour",
                      "sentence": "Je t’accueille parmi mes nobles pour honorer ton offrande !"}
            state.honors.appendleft(person.username)
        else:
            result = await judge(person.username, subject["message"], state.sovereign["name"],
                                 timeout=4.0, laws=tuple(state.laws), recent=tuple(recent_lines),
                                 guarantee_grace=consecutive_refusals >= 4)
            consecutive_refusals = consecutive_refusals + 1 if result["verdict"] == "CACHOT" else 0
        appointed = guard_request and result["verdict"] == "GRACE" and not serving
        if guard_request and result["verdict"] == "GRACE":
            result = {**result, "titre_sujet": "Garde royal", "appointed": appointed,
                      "sentence": ("Je te nomme garde, prends ton poste derrière mon trône !" if appointed
                                   else "Je te maintiens dans ma garde, reprends ton poste !")}
        recent_lines.append(result["sentence"])
        async with spoken_turn:
            url, duration = await store_voice(person.id, result["sentence"])
            await asyncio.sleep(max(0, arrived - time.monotonic()))
            state.current = {**subject, **result, "voice_url": url}
            if result["verdict"] == "GRACE":
                state.graced += 1
            else:
                state.jailed += 1
            await state.publish("verdict")
            await asyncio.sleep(max(4.0, duration + 1.0))
        if result["verdict"] == "CACHOT":
            state.prisoner = {"id": person.id, "username": person.username}
        if appointed:
            state.recruit_guard(person)
        state.complete_audience(person.id)
        state.current = None
        await state.publish("state")


@asynccontextmanager
async def lifespan(app: FastAPI):
    worker = asyncio.create_task(verdict_worker())
    greeter = asyncio.create_task(follow_voice_worker())
    username = os.getenv("TIKTOK_USERNAME", "").strip()
    listener = TikTokListener(
        username, handle_comment, handle_like, handle_gift, handle_follow, handle_subscription, handle_tiktok_status,
        observe_only=os.getenv("TIKTOK_OBSERVE_ONLY", "false").lower() == "true",
    )
    app.state.tiktok_listener = listener
    court_worker = asyncio.create_task(court_events_worker(not listener.observe_only))
    tik_task = asyncio.create_task(listener.run()) if username else None
    yield
    worker.cancel()
    greeter.cancel()
    court_worker.cancel()
    if tik_task:
        tik_task.cancel()
        with suppress(asyncio.CancelledError):
            await tik_task
    await listener.close()
    with suppress(asyncio.CancelledError):
        await worker
    with suppress(asyncio.CancelledError):
        await greeter
    with suppress(asyncio.CancelledError):
        await court_worker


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
        if data.message.strip().casefold() in EVENT_COMMANDS:
            return {"ok": accepted, "message": "Vote enregistré" if accepted else "Aucun vote possible pour ce sujet"}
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
    if action == "court_event":
        started = state.court_events.start(time.time(), state.prisoner is not None)
        if started:
            await state.publish("court_event_start")
        return {"ok": started, "message": "Défi lancé" if started else "Un défi est déjà en cours"}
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
            "queue_enqueued": state.enqueued, "queue_processed": state.processed,
            "queue_dropped": state.dropped, "queue_in_audience": state.current is not None,
            "tiktok": state.tiktok_status, "tiktok_error": state.tiktok_error,
            "tiktok_room_id": listener.room_id, "tiktok_received": dict(listener.received),
            "tiktok_observe_only": listener.observe_only}
