"""Les passages en direct d'IDFM (SIRI Lite stop-monitoring) : réponses simulées d'après la documentation de PRIM."""
from datetime import datetime, timedelta, timezone

import extras as X
import siri_idfm as S

NOW = datetime(2026, 12, 21, 17, 0, 0, tzinfo=timezone.utc)
LIGNES = [{"mode": "RER", "line": "A", "color": "#E2231A", "text_color": "#FFFFFF", "ref": "C01742"},
          {"mode": "Bus", "line": "38", "color": "#6E8494", "text_color": "#FFFFFF", "ref": "C01080"}]


def visite(ligne, dest, attendu=None, prevu=None, quai=None):
    call = {}
    if attendu is not None:
        call["ExpectedDepartureTime"] = (NOW + timedelta(seconds=attendu)).isoformat().replace("+00:00", "Z")
    if prevu is not None:
        call["AimedDepartureTime"] = (NOW + timedelta(seconds=prevu)).isoformat().replace("+00:00", "Z")
    if quai:
        call["DestinationDisplay"] = [{"value": quai}]
    return {"MonitoredVehicleJourney": {"LineRef": {"value": f"STIF:Line::{ligne}:"}, "DestinationName": [{"value": dest}], "MonitoredCall": call}}


def corps(*v):
    return {"Siri": {"ServiceDelivery": {"StopMonitoringDelivery": [{"MonitoredStopVisit": list(v)}]}}}


def test_monitoring_ref_from_navitia_ids():
    assert S.monitoring_ref("stop_area:IDFM:71517") == "STIF:StopArea:SP:71517:"
    assert S.monitoring_ref("stop_point:IDFM:22104") == "STIF:StopPoint:Q:22104:"
    for bad in ("stop_area:SNCF:87381111", "stop_area:IDFM:71517:x", "stop_area:IDFM:", "", None, "stop_area:IDFM:monomodal"):
        assert S.monitoring_ref(bad) is None
    assert S.line_ref("line:IDFM:C01742") == "C01742" and S.line_ref("line:SNCF:X") is None


def test_live_passages_expected_time_delay_and_departed_ones_dropped():
    b = corps(visite("C01742", "Cergy-le-Haut", attendu=-120, prevu=-120),  # parti il y a 2 min : écarté
              visite("C01742", "Cergy-le-Haut", attendu=300, prevu=180),     # 5 min, 2 min de retard
              visite("C01742", "Boissy", attendu=20, prevu=20, quai="Boissy-Saint-Léger"),
              visite("C01080", "Gare du Nord", prevu=600),                     # théorique seulement
              visite("C99999", "Inconnue", attendu=60))                         # ligne pas de l'arrêt : écartée
    got = S.parse(b, LIGNES, NOW)
    assert [(d["line"], d["direction"], d["min"]) for d in got] == [("A", "Boissy-Saint-Léger", 0), ("A", "Cergy-le-Haut", 5), ("38", "Gare du Nord", 10)]
    a = got[1]
    assert a["realtime"] is True and a["delay"] == 2 and a["at"] == int((NOW + timedelta(seconds=300)).timestamp() * 1000)
    assert a["time"] == "18:05"  # heure de Paris
    assert got[2]["realtime"] is False and got[2]["delay"] == 0
    assert a["color"] == "#E2231A" and "ref" not in a


def test_two_per_line_and_direction_and_bad_bodies():
    b = corps(*[visite("C01742", "Cergy-le-Haut", attendu=60 * i) for i in range(1, 6)])
    assert len(S.parse(b, LIGNES, NOW)) == 2
    for bad in (None, {}, {"Siri": None}, {"Siri": {"ServiceDelivery": {"StopMonitoringDelivery": None}}}, corps("x", {"MonitoredVehicleJourney": 3})):
        assert S.parse(bad, LIGNES, NOW) == []
    # Sans le code d'IDFM des lignes (une liste d'avant), rien : le repli de Navitia fait le reste.
    assert S.parse(corps(visite("C01742", "Cergy", attendu=60)), [{k: v for k, v in LIGNES[0].items() if k != "ref"}], NOW) == []


def test_navitia_lines_keep_the_idfm_code_and_departures_get_their_instant():
    lignes = X.parse_lines({"lines": [{"id": "line:IDFM:C01742", "code": "A", "commercial_mode": {"name": "RER"}},
                                      {"id": "line:SNCF:J", "code": "J", "commercial_mode": {"name": "Transilien"}}]})
    assert lignes[0]["ref"] == "C01742" and "ref" not in lignes[1]
    d = X.parse_departures({"context": {"current_datetime": "20261221T180000", "timezone": "Europe/Paris"}, "departures": [
        {"display_informations": {"code": "A", "direction": "Cergy"}, "stop_date_time": {"departure_date_time": "20261221T180500"}}]})
    assert d["departures"][0]["at"] == int(datetime(2026, 12, 21, 17, 5, tzinfo=timezone.utc).timestamp() * 1000)
    # Un fuseau inconnu : Paris.
    d = X.parse_departures({"context": {"current_datetime": "20261221T180000", "timezone": "Nulle/Part"}, "departures": [
        {"display_informations": {"code": "A"}, "stop_date_time": {"departure_date_time": "20261221T180500"}}]})
    assert d["departures"][0]["at"] == int(datetime(2026, 12, 21, 17, 5, tzinfo=timezone.utc).timestamp() * 1000)
