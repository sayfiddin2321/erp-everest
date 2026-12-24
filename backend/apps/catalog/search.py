"""Lotin va kirill yozuvini tenglashtiradigan, imlo xatosiga chidamli qidiruv."""

import re

from django.db.models import Q, QuerySet

_CYRILLIC = str.maketrans(
    {
        "а": "a", "б": "b", "в": "v", "г": "g", "ғ": "g", "д": "d", "е": "e", "ё": "yo",
        "ж": "j", "з": "z", "и": "i", "й": "y", "к": "k", "қ": "q", "л": "l", "м": "m",
        "н": "n", "о": "o", "ў": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u",
        "ф": "f", "х": "h", "ҳ": "h", "ц": "ts", "ч": "ch", "ш": "sh", "щ": "sh", "ъ": "",
        "ы": "i", "ь": "", "э": "e", "ю": "yu", "я": "ya",
        "x": "h", "'": "", "`": "", "‘": "", "’": "", "ʻ": "", "ʼ": "",
    }
)  # fmt: skip


def normalize(text: str) -> str:
    return re.sub(r"\s+", " ", text.lower().translate(_CYRILLIC)).strip()


def search_variants(queryset: QuerySet, term: str) -> QuerySet:
    for token in normalize(term).split():
        match = Q(search_text__contains=token)
        if len(token) >= 4 and token.isalpha():  # SKU va raqamlarda taxmin qilinmaydi
            match |= Q(search_text__trigram_word_similar=token)
        queryset = queryset.filter(match)
    return queryset
