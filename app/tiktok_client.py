"""Optional TikTokLive adapter. The app remains usable when no live is configured."""
import asyncio
import logging
from collections import Counter
from typing import Callable

from .game_state import Participant

log = logging.getLogger(__name__)


def _viewer_id(user) -> str:
    user_id = getattr(user, "id", None)
    if user_id and str(user_id) != "0":
        return f"tiktok:id:{user_id}"
    handle = getattr(user, "unique_id", None)
    return f"tiktok:handle:{handle.casefold()}" if handle else ""


def _avatar_url(user) -> str:
    avatar = getattr(user, "avatar", "")
    if isinstance(avatar, str):
        return avatar
    urls = getattr(avatar, "url_list", None) or getattr(avatar, "urls", None) or []
    return str(urls[0]) if urls else ""


class TikTokListener:
    def __init__(self, username: str, on_participant: Callable, on_like: Callable, on_gift: Callable,
                 on_follow: Callable, on_subscription: Callable, on_status: Callable,
                 *, observe_only: bool = False):
        self.username = username.strip().lstrip("@")
        self.on_participant, self.on_like = on_participant, on_like
        self.on_gift, self.on_follow = on_gift, on_follow
        self.on_subscription = on_subscription
        self.on_status = on_status
        self.client = None
        self.observe_only = observe_only
        self.received = Counter(dict.fromkeys(("comment", "follow", "subscription", "gift", "like"), 0))
        self.room_id = None

    def record(self, kind: str):
        self.received[kind] += 1
        if kind != "like" or self.received[kind] == 1:
            log.info("TikTok event received: %s (#%d)", kind, self.received[kind])

    async def run(self):
        if not self.username:
            log.warning("TIKTOK_USERNAME absent; TikTok listener disabled")
            await self.on_status("not_configured")
            return
        retry_delay = 3
        while True:
            try:
                from TikTokLive import TikTokLiveClient
                from TikTokLive.events import CommentEvent, ConnectEvent, DisconnectEvent, FollowEvent, GiftEvent, LikeEvent, SubNotifyEvent

                client = self.client = TikTokLiveClient(unique_id=self.username.lower())

                @self.client.on(ConnectEvent)
                async def connected(_event):
                    self.room_id = client.room_id
                    log.info("Connected to TikTok LIVE @%s (room %s)", self.username, self.room_id)
                    await self.on_status("connected")

                @self.client.on(DisconnectEvent)
                async def disconnected(_event):
                    log.warning("TikTok LIVE disconnected from @%s", self.username)
                    await self.on_status("reconnecting")

                @self.client.on(CommentEvent)
                async def comment(event):
                    self.record("comment")
                    if self.observe_only:
                        return
                    user = getattr(event, "user", None)
                    message = (getattr(event, "content", None) or getattr(event, "comment", None) or "").strip()
                    if message:
                        accepted = await self.on_participant(Participant(
                            username=getattr(user, "nickname", None) or getattr(user, "unique_id", None) or "Visiteur",
                            message=message,
                            avatar=_avatar_url(user),
                            viewer_id=_viewer_id(user),
                        ))
                        self.received["comment_accepted" if accepted else "comment_rejected"] += 1
                    else:
                        self.received["comment_empty"] += 1

                @self.client.on(LikeEvent)
                async def like(event):
                    self.record("like")
                    if not self.observe_only:
                        await self.on_like(max(1, int(getattr(event, "count", 1))))

                @self.client.on(GiftEvent)
                async def gift(event):
                    self.record("gift")
                    if self.observe_only:
                        return
                    gift_info = getattr(event, "gift", None)
                    # Process streakable gifts once, after the streak has finished.
                    if gift_info is None or getattr(event, "streaking", False):
                        return
                    user = event.user
                    diamonds = int(getattr(gift_info, "diamond_count", 1) or 1)
                    repeats = max(1, int(getattr(event, "repeat_count", 1) or 1))
                    await self.on_gift(getattr(user, "nickname", "Visiteur"), _avatar_url(user),
                                       getattr(gift_info, "name", "Cadeau"), diamonds * repeats,
                                       _viewer_id(user), repeats)

                @self.client.on(FollowEvent)
                async def follow(event):
                    self.record("follow")
                    if not self.observe_only:
                        await self.on_follow(getattr(event.user, "nickname", None) or "Visiteur")

                @self.client.on(SubNotifyEvent)
                async def subscription(event):
                    self.record("subscription")
                    if not self.observe_only:
                        await self.on_subscription(getattr(event.user, "nickname", None) or "Visiteur")

                await self.on_status("connecting")
                # TikTokLive.start() returns a background task. Awaiting just start()
                # used to exit the listener immediately and left failures unobserved.
                task = await self.client.start(process_connect_events=False)
                retry_delay = 3
                await task
                await self.on_status("reconnecting")
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                detail = str(exc)[:240]
                if type(exc).__name__ in {"UserOfflineError", "UserNotFoundError"}:
                    log.warning("TikTok LIVE @%s is not available yet: %s", self.username, detail)
                    await self.on_status("live_offline", detail)
                    retry_delay = max(retry_delay, 30)
                else:
                    log.exception("TikTok LIVE listener failed for @%s", self.username)
                    await self.on_status("reconnecting", detail)
            finally:
                if self.client:
                    try:
                        try:
                            await self.client.disconnect()
                        finally:
                            await self.client.web.close()
                    except Exception:
                        log.debug("TikTok client already stopped", exc_info=True)
                    self.client = None
            await asyncio.sleep(retry_delay)
            retry_delay = min(retry_delay * 2, 60)

    async def close(self):
        if self.client:
            try:
                await self.client.stop()
            except Exception:
                log.debug("TikTok client already stopped", exc_info=True)
