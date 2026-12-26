from collections import OrderedDict, deque
from math import ceil
from threading import Lock
from time import monotonic
from typing import Callable

from fastapi import HTTPException, Request, status


class InMemoryRateLimiter:
    def __init__(self, clock: Callable[[], float] = monotonic, max_clients: int = 4096):
        self._clock = clock
        self._max_clients = max_clients
        self._requests: OrderedDict[tuple[str, str], deque[float]] = OrderedDict()
        self._lock = Lock()

    def reset(self) -> None:
        with self._lock:
            self._requests.clear()

    def check(
        self,
        scope: str,
        client_key: str,
        limit: int,
        window_seconds: int,
    ) -> None:
        now = self._clock()
        key = (scope, client_key)
        with self._lock:
            requests = self._requests.get(key)
            if requests is None:
                if len(self._requests) >= self._max_clients:
                    self._requests.popitem(last=False)
                requests = deque()
                self._requests[key] = requests
            else:
                self._requests.move_to_end(key)

            cutoff = now - window_seconds
            while requests and requests[0] <= cutoff:
                requests.popleft()

            if len(requests) >= limit:
                retry_after = max(1, ceil(window_seconds - (now - requests[0])))
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Too many requests. Try again later.",
                    headers={"Retry-After": str(retry_after)},
                )
            requests.append(now)


auth_rate_limiter = InMemoryRateLimiter()


def auth_rate_limit(scope: str, limit: int, window_seconds: int = 60):
    def enforce(request: Request) -> None:
        client_key = request.client.host if request.client is not None else "unknown"
        auth_rate_limiter.check(scope, client_key, limit, window_seconds)

    return enforce
