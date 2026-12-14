import io
import unittest

import pymupdf
from fastapi import HTTPException
from starlette.datastructures import Headers, UploadFile

from app.api.routes.documents import _read_pdf, _safe_file_name
from app.core.constants import MAX_PDF_SIZE_BYTES
from app.services.pdf_processing import InvalidPdfError, extract_pdf_text


def make_pdf(text: str = "") -> bytes:
    pdf = pymupdf.open()
    page = pdf.new_page()
    if text:
        page.insert_text((72, 72), text)
    contents = pdf.tobytes()
    pdf.close()
    return contents


def make_upload(filename: str, contents: bytes, content_type: str = "application/pdf") -> UploadFile:
    return UploadFile(
        filename=filename,
        file=io.BytesIO(contents),
        headers=Headers({"content-type": content_type}),
    )


class PdfProcessingTests(unittest.TestCase):
    def test_extracts_text_from_each_page(self):
        pdf = pymupdf.open()
        first_page = pdf.new_page()
        first_page.insert_text((72, 72), "First page")
        second_page = pdf.new_page()
        second_page.insert_text((72, 72), "Second page")
        contents = pdf.tobytes()
        pdf.close()

        result = extract_pdf_text(contents)

        self.assertEqual(result.page_count, 2)
        self.assertEqual(result.processing_status, "completed")
        self.assertIn("First page", result.extracted_text)
        self.assertIn("Second page", result.extracted_text)
        self.assertIn("[[PAGE:1]]", result.extracted_text)
        self.assertIn("[[PAGE:2]]", result.extracted_text)

    def test_empty_or_scanned_pdf_is_not_marked_complete(self):
        result = extract_pdf_text(make_pdf())

        self.assertEqual(result.page_count, 1)
        self.assertEqual(result.extracted_text, "")
        self.assertEqual(result.processing_status, "failed")
        self.assertIn("Scanned PDFs", result.processing_error)

    def test_invalid_pdf_raises_an_error(self):
        with self.assertRaises(InvalidPdfError):
            extract_pdf_text(b"%PDF-not-a-valid-document")

    def test_rejects_non_pdf_upload(self):
        upload = make_upload("notes.txt", b"not a pdf")

        with self.assertRaises(HTTPException) as raised:
            _read_pdf(upload)

        self.assertEqual(raised.exception.status_code, 415)

    def test_rejects_pdf_extension_with_unsupported_content_type(self):
        upload = make_upload("notes.pdf", b"%PDF-sample", "text/plain")

        with self.assertRaises(HTTPException) as raised:
            _read_pdf(upload)

        self.assertEqual(raised.exception.status_code, 415)

    def test_rejects_pdf_extension_without_pdf_signature(self):
        upload = make_upload("notes.pdf", b"plain text, not a PDF")

        with self.assertRaises(HTTPException) as raised:
            _read_pdf(upload)

        self.assertEqual(raised.exception.status_code, 415)

    def test_accepts_a_pdf_at_the_10_mib_limit(self):
        contents = b"%PDF-" + (b"x" * (MAX_PDF_SIZE_BYTES - len(b"%PDF-")))
        upload = make_upload("maximum.pdf", contents)

        _safe_file_name(upload.filename)
        self.assertEqual(len(_read_pdf(upload)), MAX_PDF_SIZE_BYTES)

    def test_rejects_a_pdf_over_the_10_mib_limit(self):
        contents = b"%PDF-" + (b"x" * MAX_PDF_SIZE_BYTES)
        upload = make_upload("too-large.pdf", contents)

        with self.assertRaises(HTTPException) as raised:
            _read_pdf(upload)

        self.assertEqual(raised.exception.status_code, 413)


if __name__ == "__main__":
    unittest.main()
