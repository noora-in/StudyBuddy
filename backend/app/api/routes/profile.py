import logging
import re
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from postgrest.exceptions import APIError
from storage3.exceptions import StorageApiError

from app.core.config import SupabaseConfigurationError
from app.core.constants import (
    MAX_PROFILE_AVATAR_SIZE_BYTES,
    PROFILE_AVATAR_SIGNED_URL_TTL_SECONDS,
)
from app.core.security import CurrentUser
from app.core.rate_limit import rate_limit_dependency
from app.schemas.profile import ProfileResponse, ProfileUpdateRequest
from app.services import profile_store

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/profile", tags=["profile"])

AVATAR_TYPES = {
    "image/jpeg": ("jpg", lambda data: data.startswith(b"\xff\xd8\xff")),
    "image/png": ("png", lambda data: data.startswith(b"\x89PNG\r\n\x1a\n")),
    "image/webp": (
        "webp",
        lambda data: data.startswith(b"RIFF") and data[8:12] == b"WEBP",
    ),
}
AVATAR_OBJECT_NAME = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$",
    re.IGNORECASE,
)


def _profile_error(error: Exception) -> HTTPException:
    if isinstance(error, SupabaseConfigurationError):
        return HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Profile storage is not configured on the server.",
        )
    logger.warning("Profile operation failed (%s).", type(error).__name__)
    return HTTPException(
        status_code=status.HTTP_502_BAD_GATEWAY,
        detail="Your profile could not be loaded or saved. Please try again.",
    )


def _profile_response(record: dict, user_id: UUID) -> ProfileResponse:
    data = dict(record)
    avatar_path = data.pop("avatar_path", None)
    data["avatar_url"] = None

    if avatar_path:
        prefix = f"{user_id}/"
        if (
            not isinstance(avatar_path, str)
            or not avatar_path.startswith(prefix)
            or not AVATAR_OBJECT_NAME.fullmatch(avatar_path[len(prefix):])
        ):
            logger.error("Profile avatar path did not belong to user %s.", user_id)
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Your profile picture could not be loaded.",
            )
        result = profile_store.create_avatar_signed_url(
            avatar_path,
            PROFILE_AVATAR_SIGNED_URL_TTL_SECONDS,
        )
        signed_url = result.get("signedURL") or result.get("signedUrl")
        if not signed_url:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Your profile picture could not be loaded. Please try again.",
            )
        data["avatar_url"] = signed_url

    return ProfileResponse.model_validate(data)


async def _read_avatar(file: UploadFile) -> tuple[bytes, str, str]:
    if file.size is not None and file.size > MAX_PROFILE_AVATAR_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="Profile pictures must be 5 MB or smaller.",
        )

    contents = await file.read(MAX_PROFILE_AVATAR_SIZE_BYTES + 1)
    if len(contents) > MAX_PROFILE_AVATAR_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="Profile pictures must be 5 MB or smaller.",
        )

    detected_type = next(
        (
            (content_type, extension)
            for content_type, (extension, matches) in AVATAR_TYPES.items()
            if matches(contents)
        ),
        None,
    )
    if not detected_type or (
        file.content_type and file.content_type != detected_type[0]
    ):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Choose a JPEG, PNG, or WebP image.",
        )
    return contents, detected_type[0], detected_type[1]


@router.get("", response_model=ProfileResponse)
def get_profile(current_user: CurrentUser) -> ProfileResponse:
    try:
        record = profile_store.get_profile(current_user.id)
        if not record:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Your profile has not been created yet.",
            )
        return _profile_response(record, current_user.id)
    except HTTPException:
        raise
    except (APIError, StorageApiError, httpx.HTTPError, SupabaseConfigurationError) as error:
        raise _profile_error(error) from error


@router.patch(
    "",
    response_model=ProfileResponse,
    dependencies=[Depends(rate_limit_dependency("profile_update", 30))],
)
def update_profile(
    request: ProfileUpdateRequest,
    current_user: CurrentUser,
) -> ProfileResponse:
    values = request.model_dump(exclude_unset=True)
    if not values:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Make at least one profile change before saving.",
        )

    try:
        record = profile_store.update_profile(current_user.id, values)
        if not record:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Your profile has not been created yet.",
            )
        return _profile_response(record, current_user.id)
    except HTTPException:
        raise
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Your profile has not been created yet.",
        ) from error
    except (APIError, StorageApiError, httpx.HTTPError, SupabaseConfigurationError) as error:
        raise _profile_error(error) from error


@router.post(
    "/avatar",
    response_model=ProfileResponse,
    dependencies=[Depends(rate_limit_dependency("avatar_upload", 10))],
)
async def upload_profile_avatar(
    current_user: CurrentUser,
    file: UploadFile = File(...),
) -> ProfileResponse:
    contents, content_type, extension = await _read_avatar(file)
    try:
        record = profile_store.upload_profile_avatar(
            current_user.id,
            contents,
            content_type,
            extension,
        )
        if not record:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Your profile has not been created yet.",
            )
        return _profile_response(record, current_user.id)
    except HTTPException:
        raise
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Your profile has not been created yet.",
        ) from error
    except (APIError, StorageApiError, httpx.HTTPError, SupabaseConfigurationError) as error:
        raise _profile_error(error) from error


@router.delete(
    "/avatar",
    response_model=ProfileResponse,
    dependencies=[Depends(rate_limit_dependency("avatar_remove", 10))],
)
def remove_profile_avatar(current_user: CurrentUser) -> ProfileResponse:
    try:
        record = profile_store.remove_profile_avatar(current_user.id)
        if not record:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Your profile has not been created yet.",
            )
        return _profile_response(record, current_user.id)
    except HTTPException:
        raise
    except (APIError, StorageApiError, httpx.HTTPError, SupabaseConfigurationError) as error:
        raise _profile_error(error) from error
