"""L'add-on devient un simple « lien » : il installe l'intégration, rien d'autre.

Le cœur d'Igor tourne dans sa VM (standalone.sh, sans s6) : retirer Shodh et
le serveur du bundle s6 de l'add-on ne doit pas toucher à ce démarrage-là.
"""

from __future__ import annotations

import pathlib
import re
import subprocess

import yaml

NIVES = pathlib.Path(__file__).resolve().parents[1]
S6 = NIVES / "rootfs/etc/s6-overlay/s6-rc.d"
BIN = NIVES / "rootfs/usr/local/bin"


def test_config_yaml_sans_options_serveur():
    cfg = yaml.safe_load((NIVES / "config.yaml").read_text(encoding="utf-8"))
    for cle in ("ingress", "ingress_port", "panel_icon", "panel_title", "ports", "ports_description",
                "memory", "discovery", "hassio_api"):
        assert cle not in cfg, cle
    assert cfg["options"] == {"log_level": "info"}
    assert list(cfg["schema"]) == ["log_level"]
    # L'image reste la même (la VM et igor-geo la lancent autrement).
    assert cfg["image"] == "ghcr.io/blend0963/mado-{arch}"
    assert cfg["init"] is False
    assert cfg["homeassistant_api"] is True  # thème et notification de redémarrage
    assert "config:rw" in cfg["map"]  # copie de l'intégration dans /config
    for fichier in ("en.yaml", "fr.yaml"):
        trad = yaml.safe_load((NIVES / "translations" / fichier).read_text(encoding="utf-8"))
        assert set(trad["configuration"]) == {"log_level"}, fichier


def _dependances(service: str) -> set[str]:
    d = S6 / service / "dependencies.d"
    return {p.name for p in d.iterdir()} if d.is_dir() else set()


def test_bundle_s6_du_lien():
    contenu = {p.name for p in (S6 / "user/contents.d").iterdir()}
    assert contenu == {"init-options", "install-integration", "ha-restart"}
    # Aucun service restant ne dépend d'un service retiré (s6-rc les relancerait).
    services = {p.name for p in S6.iterdir() if p.is_dir()}
    for retire in ("shodh", "shodh-watchdog", "nives-server", "discovery"):
        assert retire not in services, retire
    for service in services - {"user"}:
        assert _dependances(service) <= services | {"base"}, service
    assert _dependances("ha-restart") == {"install-integration"}


def test_init_options_ne_fabrique_plus_de_jeton(tmp_path):
    script = (BIN / "options-to-env.sh").read_text(encoding="utf-8")
    for mot in ("openssl rand", "API_TOKEN", "API_AUTH_GRACE", "SHODH", "rotate_api_token", "byok"):
        assert mot not in script, mot
    # Essai réel : un faux /data et un faux /config, le niveau du journal seul en ressort,
    # et les restes de l'ancien passage du jeton sont effacés de /config.
    data, config, env = tmp_path / "data", tmp_path / "config", tmp_path / "env"
    for d in (data, config / "nives", env):
        d.mkdir(parents=True)
    (data / "options.json").write_text('{"log_level": "debug", "byok": {"api_key": "XXX"}}')
    (config / "nives/.api_token").write_text("vieux")
    (config / "nives/.api_token.ack").write_text("v2:vieux")
    r = subprocess.run(
        ["bash", str(BIN / "options-to-env.sh")],
        env={"PATH": "/usr/bin:/bin", "IGOR_OPTIONS": str(data / "options.json"),
             "IGOR_CONFIG_DIR": str(config), "S6_ENV_DIR": str(env)},
        capture_output=True, text=True, timeout=30,
    )
    assert r.returncode == 0, r.stderr
    assert {p.name for p in env.iterdir()} == {"LOG_LEVEL"}
    assert (env / "LOG_LEVEL").read_text() == "debug"
    assert not (config / "nives/.api_token").exists()
    assert not (config / "nives/.api_token.ack").exists()
    assert "XXX" not in r.stdout + r.stderr


def test_scripts_shell_valides():
    scripts = [BIN / "options-to-env.sh", BIN / "standalone.sh"]
    scripts += [p for p in S6.glob("*/run")]
    for s in scripts:
        r = subprocess.run(["bash", "-n", str(s)], capture_output=True, text=True)
        assert r.returncode == 0, (s, r.stderr)


def test_la_vm_ne_depend_pas_de_s6():
    # La VM lance standalone.sh comme point d'entrée (pas /init) : il ne doit
    # rien attendre de s6 ni des options de l'add-on.
    texte = (BIN / "standalone.sh").read_text(encoding="utf-8")
    assert "s6" not in texte.replace("s6-overlay", "")
    assert "options-to-env" not in texte and "with-contenv" not in texte
    docker = (NIVES / "Dockerfile").read_text(encoding="utf-8")
    # L'image garde Shodh, le serveur et igor-geo : la VM en a besoin.
    for besoin in ("/usr/local/bin/shodh", "COPY --from=builder /build/dist", "/opt/igor-geo", "COPY nives/rootfs /"):
        assert besoin in docker, besoin
    assert re.search(r'ENTRYPOINT \["/init"\]', docker)
