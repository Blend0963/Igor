from igor_ear.direct import play_mp3
from igor_ear.voix_volume import avec_volume, ecrire_volume_igor, lire_volume_igor


def test_absent_means_full_volume(tmp_path):
    assert lire_volume_igor(str(tmp_path / "rien")) == 100


def test_written_and_bounded(tmp_path):
    f = str(tmp_path / "v")
    ecrire_volume_igor(40, f)
    assert lire_volume_igor(f) == 40
    ecrire_volume_igor(250, f)
    assert lire_volume_igor(f) == 100


def test_ffplay_gets_the_volume_other_players_untouched():
    assert avec_volume(["ffplay", "-nodisp", "-i", "-"], 40) == ["ffplay", "-volume", "40", "-nodisp", "-i", "-"]
    assert avec_volume(["ffplay", "-i", "-"], 100) == ["ffplay", "-i", "-"]
    assert avec_volume(["mpv", "-"], 40) == ["mpv", "-"]


def test_play_uses_the_volume():
    vu = {}

    class R:
        returncode = 0
        stderr = b""

    def run(cmd, **k):
        vu["cmd"] = cmd
        return R()

    play_mp3(["ffplay", "-i", "-"], b"x", run=run, volume=lambda: 30)
    assert vu["cmd"][:3] == ["ffplay", "-volume", "30"]
