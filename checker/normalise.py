"""Arabic normalisation for comparing what was heard with the reference text.

Removes diacritics and Quranic marks, then folds spelling variants that look
alike and sound the same, so that the recognition model's spelling and the
Quran Foundation text meet in one form.
"""

import re

# Harakat, shadda, sukun, tanween, small alef and other combining marks.
_DIACRITICS = re.compile(
    "["
    "ؐ-ؚ"  # Quranic honorifics and small marks
    "ً-ٟ"  # fathatan .. wavy hamza below
    "ٰ"  # superscript (dagger) alef
    "ۖ-ۭ"  # Quranic annotation signs, small waw, small ya, rub el hizb
    "࣓-ࣿ"  # extended Arabic marks
    "ـ"  # tatweel
    "]"
)

_FOLD = str.maketrans({
    "آ": "ا",  # alef with madda -> alef
    "أ": "ا",  # alef with hamza above -> alef
    "إ": "ا",  # alef with hamza below -> alef
    "ٱ": "ا",  # alef wasla -> alef
    "ٲ": "ا",
    "ٳ": "ا",
    "ى": "ي",  # alef maksura -> ya
    "ی": "ي",  # Farsi ya -> ya
    "ے": "ي",  # ya barree -> ya
    "ئ": "ي",  # ya with hamza -> ya
    "ؤ": "و",  # waw with hamza -> waw
    "ة": "ه",  # ta marbuta -> ha
    "ہ": "ه",  # heh goal -> ha
    "ک": "ك",  # keheh -> kaf
})

# A long madd can come out of the model as a doubled alef ("افواجاا").
_ALEF_RUN = re.compile("\u0627{2,}")

_NON_ARABIC_LETTER = re.compile("[^ء-ي\\s]")


def normalise_word(word: str) -> str:
    """Normalise one written word; inner spaces go (the API writes "يا أيها" as one word)."""
    w = _DIACRITICS.sub("", word)
    w = w.translate(_FOLD)
    w = _NON_ARABIC_LETTER.sub("", w)
    return _ALEF_RUN.sub("\u0627", "".join(w.split()))


def normalise_words(text: str) -> list[str]:
    """Split text into normalised words, dropping anything that empties out."""
    out = []
    for raw in text.split():
        w = normalise_word(raw)
        if w:
            out.append(w)
    return out


_TANWIN_FATH = "ً"
_ALEF, _YA = "\u0627", "\u064a"


def pausal_forms(word: str) -> set[str]:
    """Normalised spellings of a word said with a stop on it (waqf).

    At the end of an ayah a reciter stops: final short vowels drop, tanwin fath
    is read as a long alef or, by some reciters, cut short, and ta marbuta is
    read as ha. Diacritics are already stripped and ta marbuta already folds to
    ha, so dropped vowels and the ha need nothing more; this adds the spellings
    a stop on tanwin fath or alef maksura can come out as.
    """
    base = normalise_word(word)
    forms = {base}
    if not base:
        return forms
    if _TANWIN_FATH in word:
        if base.endswith(_ALEF):
            forms.add(base[:-1])  # "توابا" heard as "تواب"
        else:
            forms.add(base + _ALEF)  # "ماء" heard as "ماءا"
    if word.rstrip("ًَٰ ").endswith("ى") and base.endswith(_YA):
        forms.add(base[:-1] + _ALEF)  # alef maksura written as alef
    return forms
