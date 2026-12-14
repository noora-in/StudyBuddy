from dataclasses import dataclass

import pymupdf


@dataclass(frozen=True)
class PdfTextResult:
    page_count: int
    extracted_text: str
    processing_status: str
    processing_error: str | None


class InvalidPdfError(ValueError):
    pass


def extract_pdf_text(contents: bytes) -> PdfTextResult:
    try:
        with pymupdf.open(stream=contents, filetype="pdf") as pdf:
            page_text = [
                (page_number, page.get_text("text").strip())
                for page_number, page in enumerate(pdf, start=1)
            ]
    except (pymupdf.FileDataError, pymupdf.EmptyFileError, RuntimeError) as error:
        raise InvalidPdfError("This file could not be read as a valid PDF.") from error

    page_count = len(page_text)
    extracted_text = "\n\n".join(
        f"[[PAGE:{page_number}]]\n{text}"
        for page_number, text in page_text
        if text
    )
    if not extracted_text:
        return PdfTextResult(
            page_count=page_count,
            extracted_text="",
            processing_status="failed",
            processing_error="No selectable text was found. Scanned PDFs are not supported.",
        )

    return PdfTextResult(
        page_count=page_count,
        extracted_text=extracted_text,
        processing_status="completed",
        processing_error=None,
    )
