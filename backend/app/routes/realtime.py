import logging
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query
from typing import Optional

from app.core.database import get_database
from app.core.security import decode_access_token
from app.services.realtime_service import realtime_manager

logger = logging.getLogger("mediclear.realtime")

router = APIRouter()


@router.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket, token: Optional[str] = Query(None)):
    user_id = None
    username = None
    role = None

    if token:
        payload = decode_access_token(token)
        if payload:
            username = payload.get("sub")
            role = payload.get("role")
            db = get_database()
            if db is not None and username:
                user_doc = await db.users.find_one({"username": username}, {"_id": 1, "role": 1})
                if user_doc:
                    user_id = str(user_doc["_id"])
                    role = user_doc.get("role", role)

    await realtime_manager.connect(websocket, user_id=user_id, username=username, role=role)
    try:
        await websocket.send_json(
            {
                "type": "CONNECTED",
                "data": {
                    "authenticated": bool(username),
                    "username": username,
                    "role": role,
                    "active_connections": realtime_manager.active_count,
                },
            }
        )
        while True:
            # Keep connection alive and handle client ping
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_json({"type": "PONG", "data": {}})
    except WebSocketDisconnect:
        realtime_manager.disconnect(websocket)
    except Exception:
        realtime_manager.disconnect(websocket)


@router.get("/status")
async def realtime_status():
    return {"active_connections": realtime_manager.active_count}
