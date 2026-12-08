from checker.compare import CORRECT, MISSED, WRONG, compare
from checker.quran_text import ayah

IKHLAS_1 = ["قُلْ", "هُوَ", "اللَّهُ", "أَحَدٌ"]


def statuses(result):
    return [w.status for w in result.words]


def test_exact_recitation_all_correct():
    r = compare(IKHLAS_1, "قُلْ هُوَ اللَّهُ أَحَدٌ")
    assert statuses(r) == [CORRECT] * 4
    assert r.passed and r.extras == []


def test_uthmani_heard_against_imlaei_reference():
    r = compare(IKHLAS_1, "قُلْ هُوَ ٱللَّهُ أَحَدٌ")
    assert r.passed


def test_look_alike_spellings_count_as_correct():
    # alef maksura vs ya, ta marbuta vs ha, hamza on alef vs bare alef
    ref = ["إِيَّاكَ", "عَلَى", "رَحْمَةً"]
    assert compare(ref, "اياك علي رحمه").passed


def test_missed_word():
    r = compare(IKHLAS_1, "قُلْ اللَّهُ أَحَدٌ")
    assert statuses(r) == [CORRECT, MISSED, CORRECT, CORRECT]
    assert not r.passed


def test_missed_last_word():
    r = compare(IKHLAS_1, "قُلْ هُوَ اللَّهُ")
    assert statuses(r) == [CORRECT, CORRECT, CORRECT, MISSED]


def test_extra_word_reported_but_ayah_still_passes():
    r = compare(IKHLAS_1, "قُلْ هُوَ هُوَ اللَّهُ أَحَدٌ")
    assert statuses(r) == [CORRECT] * 4
    assert r.extras == ["هو"]
    assert r.passed


def test_wrong_word_in_place():
    r = compare(IKHLAS_1, "قُلْ هُوَ اللَّهُ وَاحِدٌ")
    assert statuses(r) == [CORRECT, CORRECT, CORRECT, WRONG]
    assert r.words[3].heard == "واحد"


def test_one_letter_slip_is_wrong():
    r = compare(IKHLAS_1, "قُلْ هُوَ اللَّهُ أَحَدَ".replace("أَحَدَ", "أَهَدٌ"))
    assert statuses(r)[3] == WRONG


def test_nothing_heard_all_missed():
    r = compare(IKHLAS_1, "")
    assert statuses(r) == [MISSED] * 4


def test_different_ayah_fails():
    r = compare(IKHLAS_1, "اللَّهُ الصَّمَدُ")
    assert not r.passed


def test_basmala_before_first_ayah_is_ignored():
    r = compare(IKHLAS_1, "بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ قُلْ هُوَ اللَّهُ أَحَدٌ")
    assert r.passed and r.extras == []


def test_basmala_kept_when_it_is_the_ayah():
    ref = [w["imlaei"] for w in ayah(1, 1)["words"]]
    assert compare(ref, "بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ").passed


def test_istiadha_before_ayah_is_ignored():
    r = compare(IKHLAS_1, "أَعُوذُ بِاللَّهِ مِنَ الشَّيْطَانِ الرَّجِيمِ قُلْ هُوَ اللَّهُ أَحَدٌ")
    assert r.passed


def test_reference_word_with_inner_space_heard_as_two_words():
    ref = [w["imlaei"] for w in ayah(109, 1)["words"]]
    r = compare(ref, "قُلْ يَا أَيُّهَا الْكَافِرُونَ")
    assert r.passed and r.extras == []


def test_reference_text_covers_the_game_surahs():
    for surah, count in {1: 7, 105: 5, 108: 3, 112: 4, 114: 6}.items():
        assert ayah(surah, count) is not None
        assert ayah(surah, count + 1) is None


# Stops (waqf) at the end of an ayah

NASR_3 = [w["imlaei"] for w in ayah(110, 3)["words"]]
NASR_3_SAID = "فسبح بحمد ربك واستغفره انه كان "


def test_stop_on_tanwin_fath_without_final_alef():
    # AbdulBaset's 110:3 comes out of the model as "تواب"
    assert compare(NASR_3, NASR_3_SAID + "تَوَّاب").passed


def test_stop_on_tanwin_fath_as_long_alef():
    assert compare(NASR_3, NASR_3_SAID + "تَوَّابَا").passed
    assert compare(NASR_3, NASR_3_SAID + "توابااا").passed


def test_stop_with_dropped_final_vowel():
    assert compare(IKHLAS_1, "قل هو الله احد").passed
    assert compare(IKHLAS_1, "قُلْ هُوَ اللَّهُ أَحَدْ").passed


def test_stop_on_ta_marbuta_read_as_ha():
    ref = ["وَيْلٌ", "لِكُلِّ", "هُمَزَةٍ", "لُمَزَةٍ"]  # 104:1
    assert compare(ref, "ويل لكل همزه لمزه").passed
    assert compare(ref, "ويل لكل همزة لمزة").passed


def test_stop_on_tanwin_fath_after_hamza_as_long_alef():
    assert compare(["مَاءً"], "ماءا").passed


def test_stop_on_alef_maksura_written_as_alef():
    assert compare(["هُدًى"], "هدا").passed


def test_pausal_forms_only_on_the_last_word():
    # tanwin fath cut short in the middle of an ayah is still a slip
    r = compare(["تَوَّابًا", "كَانَ"], "تواب كان")
    assert statuses(r) == [WRONG, CORRECT]


def test_pausal_forms_do_not_accept_another_word():
    r = compare(NASR_3, NASR_3_SAID + "توب")
    assert statuses(r)[-1] == WRONG
