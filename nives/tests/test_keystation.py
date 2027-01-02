"""La borne de la clé (keystation.py) : signature, rejeu, silence."""

import importlib.util
import json
import pathlib

import pytest

_SPEC = importlib.util.spec_from_file_location("nives_keystation", pathlib.Path(__file__).resolve().parents[1] / "rootfs/opt/nives/keystation.py")
K = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(K)

SECRET = "un-secret-de-test-assez-long-0123"


def msg(seq, present, secret=SECRET):
    body = json.dumps({"seq": seq, "present": present}).encode()
    return body, K.sign(secret, body)


def test_a_signed_message_is_taken():
    assert K.verify(SECRET, *msg(1, True), 0) == {"seq": 1, "present": True}
    assert K.verify(SECRET, *msg(7, False), 6) == {"seq": 7, "present": False}


def test_wrong_secret_missing_or_altered_signature():
    body, sig = msg(1, True, "un-autre-secret-de-test-0123456")
    with pytest.raises(K.Refused, match="signature"):
        K.verify(SECRET, body, sig, 0)
    body, sig = msg(1, False)
    with pytest.raises(K.Refused, match="signature"):
        K.verify(SECRET, body.replace(b"false", b"true "), sig, 0)  # « absent » rewritten as « present »
    for bad in (None, "", "zz", sig[:-2]):
        with pytest.raises(K.Refused, match="signature"):
            K.verify(SECRET, body, bad, 0)
    with pytest.raises(K.Refused, match="no secret"):
        K.verify("", body, K.sign("", body), 0)


def test_a_replayed_or_older_message_is_refused():
    body, sig = msg(5, True)
    assert K.verify(SECRET, body, sig, 4)["seq"] == 5
    for last in (5, 6, 100):
        with pytest.raises(K.Refused, match="replayed"):
            K.verify(SECRET, body, sig, last)


@pytest.mark.parametrize("payload", [b"pas du json", b"[1, 2]", b'{"seq": 0, "present": true}', b'{"seq": "3", "present": true}',
                                     b'{"seq": true, "present": true}', b'{"seq": 3, "present": "yes"}', b'{"seq": 3}', b"\xff\xfe"])
def test_malformed_messages_are_refused_even_when_signed(payload):
    with pytest.raises(K.Refused):
        K.verify(SECRET, payload, K.sign(SECRET, payload), 0)


def test_a_long_message_is_refused():
    body = b'{"seq": 1, "present": true, "x": "' + b"a" * K.MAX_BODY + b'"}'
    with pytest.raises(K.Refused, match="too long"):
        K.verify(SECRET, body, K.sign(SECRET, body), 0)


def test_station_follows_the_key():
    s = K.Station()
    assert not s.available(0) and not s.is_on(0)  # nothing heard: unavailable, never « on »
    assert s.take({"seq": 1, "present": True}, 10) == "inserted"
    assert s.is_on(11) and s.available(11) and s.last_seq == 1
    assert s.take({"seq": 2, "present": True}, 30) is None  # a heartbeat
    assert s.take({"seq": 3, "present": False}, 31) == "removed"
    assert not s.is_on(32) and s.available(32)
    assert s.take({"seq": 4, "present": False}, 40) is None
    assert s.take({"seq": 5, "present": True}, 41) == "inserted"


def test_a_silent_station_never_reads_as_present():
    s = K.Station()
    s.take({"seq": 1, "present": True}, 0)
    assert s.is_on(K.SILENT_AFTER - 1)
    assert not s.is_on(K.SILENT_AFTER) and not s.available(K.SILENT_AFTER)
    assert s.went_silent(K.SILENT_AFTER) is True
    assert s.went_silent(K.SILENT_AFTER + 5) is False  # told once
    # Back after the silence: it counts as inserted again.
    assert s.take({"seq": 2, "present": True}, K.SILENT_AFTER + 10) == "inserted"
    assert s.went_silent(K.SILENT_AFTER + 11) is False


def test_the_sequence_survives_a_restart():
    s = K.Station(last_seq=41)
    body, sig = msg(41, True)
    with pytest.raises(K.Refused, match="replayed"):
        K.verify(SECRET, body, sig, s.last_seq)
    assert K.verify(SECRET, *msg(42, True), s.last_seq)["seq"] == 42
    assert not s.is_on(0)  # restarted: unavailable until the station speaks


def test_un_message_date_doit_etre_frais():
    """Relecture de sécurité : un message retenu sur le réseau ne se rejoue pas plus tard."""
    import json

    def date(seq, present, ts):
        body = json.dumps({"seq": seq, "present": present, "ts": ts}).encode()
        return body, K.sign(SECRET, body)

    assert K.verify(SECRET, *date(3, True, 1000), 2, now=1030) == {"seq": 3, "present": True, "ts": 1000}
    for ts, now in ((1000, 1000 + K.MAX_AGE + 1), (1000 + K.MAX_AGE + 1, 1000)):
        with pytest.raises(K.Refused):
            K.verify(SECRET, *date(3, True, ts), 2, now=now)
    with pytest.raises(K.Refused):
        K.verify(SECRET, *date(3, True, "hier"), 2, now=1000)
    # Une borne d'avant (sans heure) passe encore… jusqu'à ce qu'une borne ait envoyé son heure.
    assert K.verify(SECRET, *msg(3, True), 2) == {"seq": 3, "present": True}
    with pytest.raises(K.Refused):
        K.verify(SECRET, *msg(3, True), 2, ts_required=True)
