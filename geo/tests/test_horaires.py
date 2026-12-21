"""Les horaires d'un lieu à une heure donnée (le long du trajet, croquis 157) : portés de llm/horaires-lieu.ts du
cœur, sur les mêmes cas."""
from __future__ import annotations

import datetime as dt

from igor_geo import horaires as H

PARIS = "Europe/Paris"


def ms(h, m=0, day=4):
    """Un vendredi (4 décembre 2026) à l'heure de Paris (UTC+1)."""
    return int((dt.datetime(2026, 12, day, h, m, tzinfo=dt.timezone.utc) - dt.timedelta(hours=1)).timestamp() * 1000)


def test_lit_les_jours_les_plages_24_7_et_off():
    assert H.lire("24/7") == [[(0, 1440)]] * 7
    s = H.lire("Mo-Fr 08:00-12:00,14:00-19:00; Sa 09:00-12:00; Su off")
    assert s[0] == [(480, 720), (840, 1140)] and s[5] == [(540, 720)] and s[6] == []
    assert H.lire("Mo-Su 10:00-18:00; Tu off")[1] == []
    assert H.lire("Tu-Sa 12:00-14:00")[0] == []
    assert [len(d) for d in H.lire("Sa-Mo 10:00-12:00")] == [1, 0, 0, 0, 0, 1, 1]
    assert H.lire("Fr,Sa 18:00-02:00")[4] == [(1080, 1560)]


def test_en_cas_de_doute_rien():
    for oh in ["", "sunrise-sunset", "Mo-Fr 08:00-19:00; PH off", "PH 10:00-12:00", "Jan-Mar Mo-Fr 09:00-17:00",
               "week 1-10 Mo 09:00-17:00", 'Mo-Fr 09:00-17:00 "sur rendez-vous"', "Mo-Fr 09:00-17:00 open", "Mo 25:00-26:00",
               "Mo 10:70-12:00", "Mo-Fr 09:00+", "Mo 10:00-12:00, Tu 14:00-16:00", "Mo[1] 10:00-12:00", "x" * 301,
               "Lu-Ve 09:00-17:00", "09h-17h", None, 42]:
        assert H.lire(oh) is None, oh
        assert H.a_l_heure(oh, ms(10), PARIS) == {"ouvert": None}, oh
    assert H.a_l_heure("24/7", ms(10), "Nulle/Part") == {"ouvert": None}


def test_ouvert_ferme_a_ouvre_a_a_l_heure_de_passage():
    oh = "Mo-Fr 08:00-12:00,14:00-19:00; Sa 09:00-12:00"
    assert H.a_l_heure(oh, ms(10), PARIS) == {"ouvert": True, "ferme_a": "12:00"}
    assert H.a_l_heure(oh, ms(12, 30), PARIS) == {"ouvert": False, "ouvre_a": "14:00"}
    assert H.a_l_heure(oh, ms(19), PARIS) == {"ouvert": False, "ouvre_a": "demain 09:00"}
    assert H.a_l_heure(oh, ms(13, 0, 5), PARIS) == {"ouvert": False, "ouvre_a": "lundi 08:00"}
    assert H.a_l_heure("24/7", ms(3), PARIS) == {"ouvert": True}
    assert H.a_l_heure("Mo-Su off", ms(3), PARIS) == {"ouvert": False}


def test_passe_minuit():
    assert H.a_l_heure("Fr 18:00-02:00", ms(1, 30, 5), PARIS) == {"ouvert": True, "ferme_a": "02:00"}
    assert H.etat(H.lire("Fr 20:00-24:00; Sa 00:00-03:00"), 4, 23 * 60 + 30) == {"ouvert": True, "ferme_dans": 210}
