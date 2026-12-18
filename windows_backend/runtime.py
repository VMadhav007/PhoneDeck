"""One lazy MTA loop for WinRT objects shared by both HTTP listeners."""
import asyncio
from concurrent.futures import Future
from threading import Lock, Thread

_lock = Lock()
_ready = None


def _serve(ready):
    try:
        from winrt.runtime import ApartmentType, init_apartment, uninit_apartment
        init_apartment(ApartmentType.MULTI_THREADED)
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
    except Exception as error:
        ready.set_exception(error)
        return
    ready.set_result(loop)
    try:
        loop.run_forever()
    finally:
        pending = asyncio.all_tasks(loop)
        for task in pending:
            task.cancel()
        if pending:
            loop.run_until_complete(asyncio.gather(*pending, return_exceptions=True))
        loop.close()
        uninit_apartment()


def run(operation, *args, timeout=5):
    global _ready
    with _lock:
        if _ready is None:
            _ready = Future()
            Thread(target=_serve, args=(_ready,), daemon=True, name="PhoneDeck WinRT").start()
        ready = _ready
    loop = ready.result(timeout=4)
    pending = asyncio.run_coroutine_threadsafe(operation(*args), loop)
    try:
        return pending.result(timeout)
    except TimeoutError:
        pending.cancel()
        raise


def close():
    global _ready
    with _lock:
        ready, _ready = _ready, None
    if ready is not None:
        def stop(future):
            if not future.exception():
                loop = future.result()
                loop.call_soon_threadsafe(loop.stop)
        ready.add_done_callback(stop)
