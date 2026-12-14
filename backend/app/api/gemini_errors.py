import logging

from fastapi import HTTPException, status
from google.genai.errors import APIError as GeminiAPIError

logger = logging.getLogger(__name__)


def gemini_error_to_http_exception(
    error: GeminiAPIError,
    feature_name: str,
) -> HTTPException:
    error_code = getattr(error, "code", None)
    if not isinstance(error_code, int):
        error_code = getattr(error, "status_code", None)

    error_message = str(getattr(error, "message", "")).casefold()
    if error_code == 429:
        logger.warning("Gemini quota or rate limit reached.")
        return HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="The AI service is at its current limit. Please wait a moment and try again.",
        )
    if error_code in {401, 403, 404} or (
        error_code == 400 and ("api key" in error_message or "api_key" in error_message)
    ):
        logger.warning("Gemini rejected the configured key or model.")
        return HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"{feature_name} is not available. Check the Gemini key and model configured on the server.",
        )
    if error_code in {408, 504}:
        logger.warning("Gemini request timed out.")
        return HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="The AI service took too long to respond. Please try again.",
        )

    logger.warning("Gemini request failed with status %s.", error_code or "unknown")
    return HTTPException(
        status_code=status.HTTP_502_BAD_GATEWAY,
        detail="The AI service couldn't answer right now. Please try again.",
    )
