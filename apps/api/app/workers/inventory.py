import asyncio
from os import environ

from arq import cron
from arq.connections import RedisSettings
from sqlalchemy.orm import Session

from app.db import engine
from app.services.inventory import MINUTES, Sources, sync


def pull(ctx, source):
    sources = ctx.get("inventory", Sources())
    if getattr(sources, source) is None:
        return
    with Session(engine, expire_on_commit=False) as db:
        sync(db, sources, source)


async def platform(ctx):
    await asyncio.to_thread(pull, ctx, "platform")


async def wms(ctx):
    await asyncio.to_thread(pull, ctx, "wms")


class WorkerSettings:
    redis_settings = RedisSettings.from_dsn(environ.get("REDIS_URL", "redis://redis:6379/0"))
    functions = []
    cron_jobs = [cron(fn, minute=set(range(0, 60, MINUTES[fn.__name__]))) for fn in (platform, wms)]
