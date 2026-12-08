from checker.normalise import normalise_word, normalise_words


def test_strips_harakat_and_shadda():
    assert normalise_word("قُلْ") == "قل"
    assert normalise_word("ٱللَّهُ") == "الله"


def test_strips_quranic_marks_and_dagger_alef():
    # small high signs, small waw, dagger alef and tatweel all go
    assert normalise_word("يَـٰٓأَيُّهَا") == "يايها"
    assert normalise_word("مَالُهُۥ") == "ماله"
    assert normalise_word("ٱلْعَـٰلَمِينَ") == "العلمين"


def test_alef_forms_fold_to_bare_alef():
    for w in ("أحد", "إياك", "آمنوا", "ٱلناس"):
        assert normalise_word(w)[0] == "ا"


def test_alef_maksura_and_ya_are_one_letter():
    assert normalise_word("ٱلْهُدَىٰ") == normalise_word("الهدي")
    assert normalise_word("عَلَى") == normalise_word("علي")


def test_ta_marbuta_and_ha_are_one_letter():
    assert normalise_word("ٱلْحُطَمَةِ") == normalise_word("الحطمه")


def test_hamza_seats_fold():
    assert normalise_word("يُؤْمِنُونَ") == "يومنون"
    assert normalise_word("ئ") == "ي"


def test_alef_run_collapses():
    assert normalise_word("أَفْوَاجًاًا") == normalise_word("أَفْوَاجًا")


def test_inner_space_goes():
    assert normalise_word("يَا أَيُّهَا") == "يايها"


def test_words_split_and_drop_numbers_and_marks():
    assert normalise_words("قُلْ هُوَ ٱللَّهُ أَحَدٌ ١ ۞") == ["قل", "هو", "الله", "احد"]


def test_latin_and_punctuation_removed():
    assert normalise_words("hello، قُلْ!") == ["قل"]
