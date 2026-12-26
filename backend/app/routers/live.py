"""Single-process WebSocket signals. Data reads and writes stay on authorized HTTP routes."""
import asyncio
from contextlib import suppress
from threading import Lock
from time import monotonic

from anyio import CancelScope
from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from sqlalchemy import event
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from ..database import CORS_ORIGINS, SESSION_COOKIE_NAME, SessionLocal
from ..dependencies.auth import authenticate_cookie, require_project_access
from ..models.message import Message
from ..models.notification import Notification
from ..models.task_comment import TaskComment

router = APIRouter()
_channels = {}
_lock = Lock()


def publish(channel, signal):
    with _lock:
        listeners = list(_channels.get(channel, {}).values())
    for loop, enqueue, _, _ in listeners:
        with suppress(RuntimeError):
            loop.call_soon_threadsafe(enqueue, signal)


@event.listens_for(Session, "after_flush")
def collect(db, context):
    signals = db.info.setdefault("signals", set())
    for row in db.new.union(db.dirty):
        if isinstance(row, Notification):
            signals.add(("notifications", row.user_id))
        elif isinstance(row, Message):
            signals.add(("chat", row.project_id))
        elif isinstance(row, TaskComment):
            signals.add(("thread", row.task_id))


@event.listens_for(Session, "after_commit")
def deliver(db):
    if not db.in_nested_transaction():
        for channel in db.info.pop("signals", ()):
            publish(channel, "refresh")


@event.listens_for(Session, "after_rollback")
def discard(db):
    if not db.in_nested_transaction():
        db.info.pop("signals", None)


def identity(token, project_id, task_id, writing=False):
    with SessionLocal() as db:
        user = authenticate_cookie(token, db).user
        if project_id is not None:
            require_project_access(project_id, user, db, write=writing)
        if task_id is not None:
            from .tasks import _task_for_user
            _task_for_user(task_id, user, db)
        return user.id, user.name


@router.websocket("/api/live")
async def live(socket: WebSocket, project_id: int | None = None, task_id: int | None = None):
    if socket.headers.get("origin") not in CORS_ORIGINS or (project_id is not None and task_id is not None):
        await socket.close(1008)
        return
    token = socket.cookies.get(SESSION_COOKIE_NAME)

    async def verify(write=False):
        return await run_in_threadpool(identity, token, project_id, task_id, write)

    try:
        uid, name = await verify()
    except HTTPException:
        await socket.close(1008)
        return

    channel = ("notifications", uid)
    if project_id is not None:
        channel = ("chat", project_id)
    elif task_id is not None:
        channel = ("thread", task_id)

    await socket.accept()
    inbox = asyncio.Queue(maxsize=32)

    def enqueue(signal):
        if not inbox.full():
            inbox.put_nowait(signal)

    with _lock:
        _channels.setdefault(channel, {})[socket] = (asyncio.get_running_loop(), enqueue, uid, name)
    if project_id is not None:
        publish(channel, "presence")

    async def send_updates():
        while True:
            try:
                signal = await asyncio.wait_for(inbox.get(), 25)
            except asyncio.TimeoutError:
                signal = "ping"
            await verify()
            if signal == "presence":
                with _lock:
                    online = {entry[2]: entry[3] for entry in _channels[channel].values()}
                await socket.send_json({"type": signal, "online": list(online.values())})
            elif isinstance(signal, tuple):
                if signal[1] != uid:
                    await socket.send_json({"type": "typing", "name": signal[2]})
            else:
                await socket.send_json({"type": signal})

    async def receive_updates():
        last = 0
        while True:
            data = await socket.receive_text()
            if project_id is not None and data == "typing" and monotonic() - last > 1:
                last = monotonic()
                await verify(True)
                publish(channel, ("typing", uid, name))

    workers = [asyncio.create_task(fn()) for fn in (send_updates, receive_updates)]
    try:
        done, _ = await asyncio.wait(workers, return_when=asyncio.FIRST_COMPLETED)
        for worker in done:
            worker.result()
    except HTTPException:
        await socket.close(1008)
    except (WebSocketDisconnect, OSError):
        pass
    finally:
        with _lock:
            del _channels[channel][socket]
            if not _channels[channel]:
                del _channels[channel]
        for worker in workers:
            worker.cancel()
        if project_id is not None:
            publish(channel, "presence")
        # Finish joining both workers even if the ASGI host cancels during disconnect.
        with CancelScope(shield=True):
            await asyncio.gather(*workers, return_exceptions=True)
