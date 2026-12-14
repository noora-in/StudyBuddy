import math
import time
from collections import defaultdict, deque
from threading import Lock
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status

from app.core.security import AuthenticatedUser, get_current_user


class InMemorySlidingWindowRateLimiter:
    def __init__(self) -> None:
        self._events: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check(
        self,
        key: str,
        limit: int,
        window_seconds: int,
        *,
        now: float | None = None,
    ) -> int | None:
        if limit < 1 or window_seconds < 1:
            raise ValueError("Rate-limit values must be positive.")

        current_time = time.monotonic() if now is None else now
        cutoff = current_time - window_seconds
        with self._lock:
            events = self._events[key]
            while events and events[0] <= cutoff:
                events.popleft()

            if len(events) >= limit:
                return max(1, math.ceil(events[0] + window_seconds - current_time))

            events.append(current_time)
            return None

    def reset(self) -> None:
        with self._lock:
            self._events.clear()


rate_limiter = InMemorySlidingWindowRateLimiter()


def rate_limit_dependency(
    scope: str,
    limit: int,
    window_seconds: int = 60,
    *,
    limiter: InMemorySlidingWindowRateLimiter = rate_limiter,
):
    async def enforce_rate_limit(
        request: Request,
        current_user: Annotated[
            AuthenticatedUser | None,
            Depends(get_current_user),
        ],
    ) -> None:
        if current_user is not None:
            identity = f"user:{current_user.id}"
        else:
            client_host = request.client.host if request.client else "unknown"
            identity = f"ip:{client_host}"

        retry_after = limiter.check(
            f"{scope}:{identity}",
            limit,
            window_seconds,
        )
        if retry_after is not None:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Please try again shortly.",
                headers={"Retry-After": str(retry_after)},
            )

    return enforce_rate_limit
