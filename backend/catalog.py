"""The same course manifest drives the reader, journal and tutor."""
import json
from pathlib import Path

MANIFEST = Path(__file__).resolve().parents[1] / "content" / "cs231n" / "registry.json"
with MANIFEST.open(encoding="utf-8") as source:
    course = json.load(source)

LESSONS = frozenset(n for group in course["groups"] for n in group["ids"])
LESSON_KEYS = frozenset(map(str, LESSONS))
DEFAULT_LESSON = course["defaultLesson"]
CHAPTER_LENGTHS = {key: chapter["size"] for key, chapter in course["chapters"].items()}
LECTURE_SIZES = {str(spec["lesson"]): spec["size"] for spec in course["chapters"].values()
                 if not spec.get("workshop")}

WORKSHOP_FLAGS = tuple(key + "Open" for key, spec in course["chapters"].items() if spec.get("workshop"))

if DEFAULT_LESSON not in LESSONS or any(
    chapter["lesson"] not in LESSONS or type(chapter["size"]) is not int or chapter["size"] < 1
    for chapter in course["chapters"].values()
):
    raise ValueError("Invalid course manifest")
