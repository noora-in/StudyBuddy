import re
from dataclasses import dataclass

PAGE_MARKER = re.compile(r"(?m)^\[\[PAGE:(\d+)\]\]\s*$")
WORD_PATTERN = re.compile(r"\w{3,}", re.UNICODE)
STOP_WORDS = {
    "about",
    "after",
    "also",
    "are",
    "can",
    "could",
    "does",
    "from",
    "have",
    "into",
    "that",
    "the",
    "their",
    "there",
    "these",
    "this",
    "what",
    "when",
    "where",
    "which",
    "with",
    "would",
}
CHUNK_SIZE = 3_000
CHUNK_OVERLAP = 250
MAX_CONTEXT_CHARS = 24_000
MAX_CONTEXT_CHUNKS = 8
MAX_SMART_NOTES_CONTEXT_CHARS = 100_000
MAX_SMART_NOTES_CONTEXT_CHUNKS = 32
MAX_FLASHCARD_CONTEXT_CHARS = 24_000
MAX_FLASHCARD_CONTEXT_CHUNKS = 8


@dataclass(frozen=True)
class ContextChunk:
    page_number: int | None
    text: str
    position: int


@dataclass(frozen=True)
class SelectedContext:
    text: str
    page_numbers: frozenset[int]


@dataclass(frozen=True)
class SmartNotesContext:
    text: str
    page_numbers: frozenset[int]
    is_sampled: bool


def _chunks_for_page(text: str, page_number: int | None, start_position: int) -> list[ContextChunk]:
    cleaned = text.strip()
    if not cleaned:
        return []

    chunks = []
    start = 0
    while start < len(cleaned):
        end = min(start + CHUNK_SIZE, len(cleaned))
        chunks.append(
            ContextChunk(
                page_number=page_number,
                text=cleaned[start:end],
                position=start_position + start,
            )
        )
        if end == len(cleaned):
            break
        start = end - CHUNK_OVERLAP
    return chunks


def _document_chunks(extracted_text: str) -> list[ContextChunk]:
    markers = list(PAGE_MARKER.finditer(extracted_text))
    if not markers:
        return _chunks_for_page(extracted_text, None, 0)

    chunks = []
    for index, marker in enumerate(markers):
        end = markers[index + 1].start() if index + 1 < len(markers) else len(extracted_text)
        chunks.extend(
            _chunks_for_page(
                extracted_text[marker.end():end],
                int(marker.group(1)),
                marker.start(),
            )
        )
    return chunks


def _relevance_score(chunk: ContextChunk, terms: set[str]) -> int:
    if not terms:
        return 0
    content = chunk.text.casefold()
    return sum(
        1
        for term in terms
        if re.search(rf"\b{re.escape(term)}\b", content)
    )


def select_relevant_context(extracted_text: str, question: str) -> SelectedContext:
    chunks = _document_chunks(extracted_text)
    if not chunks:
        return SelectedContext(text="", page_numbers=frozenset())

    terms = {
        term.casefold()
        for term in WORD_PATTERN.findall(question)
        if term.casefold() not in STOP_WORDS
    }
    scored = [
        (_relevance_score(chunk, terms), chunk.position, chunk)
        for chunk in chunks
    ]
    scored.sort(key=lambda item: (-item[0], item[1]))
    relevant = [item for item in scored if item[0] > 0]
    candidates = relevant if relevant else scored
    selected = [item[2] for item in candidates[:MAX_CONTEXT_CHUNKS]]

    excerpts = []
    page_numbers = set()
    total_chars = 0
    for chunk in sorted(selected, key=lambda item: item.position):
        separator = "\n\n" if excerpts else ""
        label = f"[Page {chunk.page_number}]\n" if chunk.page_number else "[Document excerpt]\n"
        remaining = MAX_CONTEXT_CHARS - total_chars - len(separator) - len(label)
        if remaining <= 0:
            break
        excerpt = chunk.text[:remaining]
        excerpts.append(f"{label}{excerpt}")
        total_chars += len(separator) + len(label) + len(excerpt)
        if chunk.page_number:
            page_numbers.add(chunk.page_number)

    return SelectedContext(
        text="\n\n".join(excerpts),
        page_numbers=frozenset(page_numbers),
    )


def select_smart_notes_context(
    extracted_text: str,
    max_context_chars: int = MAX_SMART_NOTES_CONTEXT_CHARS,
    max_context_chunks: int = MAX_SMART_NOTES_CONTEXT_CHUNKS,
) -> SmartNotesContext:
    if max_context_chars < 1 or max_context_chunks < 1:
        raise ValueError("Context limits must be positive.")

    chunks = _document_chunks(extracted_text)
    if not chunks:
        return SmartNotesContext(text="", page_numbers=frozenset(), is_sampled=False)

    is_sampled = len(chunks) > max_context_chunks
    if is_sampled:
        last_index = len(chunks) - 1
        selected_indices = (
            {last_index // 2}
            if max_context_chunks == 1
            else {
                round(index * last_index / (max_context_chunks - 1))
                for index in range(max_context_chunks)
            }
        )
        selected_chunks = [chunks[index] for index in sorted(selected_indices)]
    else:
        selected_chunks = chunks

    excerpts = []
    page_numbers = set()
    total_chars = 0
    for chunk in selected_chunks:
        separator = "\n\n" if excerpts else ""
        label = f"[Page {chunk.page_number}]\n" if chunk.page_number else "[Document excerpt]\n"
        remaining = max_context_chars - total_chars - len(separator) - len(label)
        if remaining <= 0:
            is_sampled = True
            break
        excerpt = chunk.text[:remaining]
        if len(excerpt) < len(chunk.text):
            is_sampled = True
        excerpts.append(f"{label}{excerpt}")
        total_chars += len(separator) + len(label) + len(excerpt)
        if chunk.page_number:
            page_numbers.add(chunk.page_number)

    return SmartNotesContext(
        text="\n\n".join(excerpts),
        page_numbers=frozenset(page_numbers),
        is_sampled=is_sampled,
    )


def select_flashcards_context(extracted_text: str) -> SmartNotesContext:
    return select_smart_notes_context(
        extracted_text,
        max_context_chars=MAX_FLASHCARD_CONTEXT_CHARS,
        max_context_chunks=MAX_FLASHCARD_CONTEXT_CHUNKS,
    )
