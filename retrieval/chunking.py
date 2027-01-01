"""Split documents into passages. Paragraphs are never merged, because in support
documents each one usually covers its own topic, and mixing topics blurs the embedding."""
import re


def chunk_text(text: str, max_words: int = 130) -> list[str]:
    chunks: list[str] = []
    for paragraph in re.split(r"\n\s*\n", text.strip()):
        current: list[str] = []
        for sentence in re.split(r"(?<=[.!?])\s+", " ".join(paragraph.split())):
            words = sentence.split()
            for part in (words[i:i + max_words] for i in range(0, len(words), max_words)):
                if current and len(current) + len(part) > max_words:
                    chunks.append(" ".join(current))
                    current = []
                current += part
        if current:
            chunks.append(" ".join(current))
    return chunks
