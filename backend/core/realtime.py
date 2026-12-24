from asgiref.sync import async_to_sync
from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from channels.layers import get_channel_layer
from django.db import transaction

from .models import User


def group(workspace_id) -> str:
    return f"workspace.{workspace_id}"


def broadcast(workspace_id, *topics: str, **data) -> None:
    """Tells open browsers which data changed. Carries ids only, never message content."""

    def send():
        event = {"type": "changed", "topics": list(topics), "data": {k: str(v) for k, v in data.items()}}
        async_to_sync(get_channel_layer().group_send)(group(workspace_id), event)

    transaction.on_commit(send, robust=True)


class WorkspaceConsumer(AsyncJsonWebsocketConsumer):
    async def connect(self):
        user = self.scope["user"]
        self.group = None
        if not isinstance(user, User) or not user.is_authenticated:
            await self.close(code=4401)
            return
        workspace_id = await database_sync_to_async(lambda: user.workspace_id)()
        self.group = group(workspace_id)
        await self.channel_layer.group_add(self.group, self.channel_name)
        await self.accept()

    async def disconnect(self, code):
        if self.group:
            await self.channel_layer.group_discard(self.group, self.channel_name)

    async def changed(self, event):
        await self.send_json({"topics": event["topics"], **event["data"]})
