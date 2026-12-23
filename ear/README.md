# igor-ear — Igor without a wake word, by name

A small service for the Linux machine that holds the voice satellite's
microphone (linux-voice-assistant). Say "Igor" anywhere in the sentence,
"Igor, éteins la lumière" or "éteins la lumière Igor", and Igor answers
through the satellite, no "Ok Nabu" first.

```
microphone (PipeWire, shared with linux-voice-assistant)
  → voice activity (Silero, CPU, ~0.3 ms per 32 ms frame)
  → local transcription, only to hear the name (Whisper small; GPU, else CPU)
  → "Igor" in the sentence? (or "Igor" alone, then the order; or the answer
    to a question Igor just asked)
  → the recorded audio goes to Home Assistant's Assist pipeline in the
    satellite's name: Voxtral transcribes it properly, Igor answers in its
    spoken style, the wall tablet shows it
  → the satellite says the answer (assist_satellite.announce)
```

A long request is fine: Igor gets the whole recording (up to a minute), and
a pause of less than 0.6 s (`[mode] join_gap`; 1.2 s, `order_gap`, once Igor
waits for an order) does not end it; Whisper only checks the first
8 and last 6 seconds for the name. Nothing leaves the machine unless the
sentence names Igor. While the
satellite is busy (after its own wake word, or speaking) the service stays
quiet, so the wake word keeps working and Igor never answers its own voice.
While Igor speaks through the satellite (an answer, its "Oui ?") the ear is
closed: for the whole announce call, then, since Home Assistant may answer
before the voice even plays, until the voice has come out of the speakers
(4 s at most) and they have fallen quiet (2 s at most, if a television
plays). The journal says each time how long and why ("Ear closed 3.2 s
while Igor spoke…"). And should its voice still come back, a sentence that
starts with what Igor just said (in the last 30 s) is its own: dropped
(`own_voice`), or, with words after it, only those are read.

The name is heard twice: by Whisper, and by Vosk (`[name] spotter`), a
small French recogniser on the CPU that runs at the same time. The name
heard by either one counts; Vosk is steadier on a short name said alone,
at the start or the end, where Whisper "base" writes "Hector" or "ignore".
`[name] names` sets the names it answers to (`["igor"]`, `["mado"]`, or
both); Whisper is told to expect them. `install.sh` installs Vosk and its
41 MB model (checked against its SHA-256).

Said alone, "Igor" gets a short question aloud in its own voice ("Oui,
monsieur ?", "Que puis-je pour vous ?"…: about seventy, each said once in
random order before any comes back; `[mode] name_reply` replaces them, `[]`
for silence). Once it has finished saying it, the tablet shows "Je vous
écoute…", and the next sentence begun within `name_wait` seconds (8), however
long it lasts, is the order:
whatever is said then is for Igor, without the name (the satellite still
reporting its own reply, or Whisper doubting a short answer, no longer drop
it). With `[mode] name_alone = "satellite"` the satellite says the reply and
listens itself instead (`assist_satellite.start_conversation`), as after its
wake word; if it cannot, this ear takes the order.

Igor talked about rather than to is ignored (`mention` in the journal):
"c'est Igor l'autre jour qui a fait ça", "demande à Igor", "Igor a encore
éteint". French marks it around the name (a word like c'est, à, de, avec,
le, que just before it, or a third-person verb right after it with no
comma); said to Igor, the name stands apart, first or last or between
commas, and an order ("Igor éteins…") is always taken.

Whisper sometimes pads a lone "Igor" with a word or two ("Je m'appelle
Igor"). Such a short call (at most three words around the name, with no
verb, room, device, question or thanks) still goes to Igor as it is, in
case it was a short order; then the next sentence, begun within
`followup_seconds` (8), is taken without the name.

**Observation mode** (the default, `[mode] act = false`): nothing is sent;
each sentence is noted in `~/.local/state/igor-ear/observations.jsonl` on
this machine with what would have happened, to judge the name detection on
real life first. Audio is never written to disk; notes are deleted after
`keep_days` (7 by default).

## Install

```sh
sudo apt install -y git
git clone --depth 1 https://github.com/Blend0963/MaDo.git ~/MaDo
bash ~/MaDo/ear/install.sh
```

Then edit `~/.config/igor-ear/config.toml`: microphone source (from
`pactl list short sources`), Home Assistant URL (its address on the local
network, `http://<ip>:8123`: through a public name, every sentence leaves the
house and back, and a name that resolves slowly adds seconds to each one;
one install measured 5.1 s against 0.014 s), a long-lived token
(Profile > Security), the satellite entity and optionally a presence entity.
`act = true` once observation looks right. Then:

```sh
~/.local/share/igor-ear/run.sh bench                 # time the transcription
systemctl --user enable --now igor-ear              # start listening
journalctl --user -u igor-ear -f                    # follow it
~/.local/share/igor-ear/run.sh report               # what it would have sent
~/.local/share/igor-ear/run.sh check "éteins le salon Igor"   # test the rule
```

Update: `git -C ~/MaDo pull && bash ~/MaDo/ear/install.sh && systemctl --user restart igor-ear`.

A USB microphone that drops and comes back (a loose plug, a hub, a VM's USB
passthrough) is a new PipeWire source: a stream on the old one is moved
elsewhere and hears nothing of the room, while everything looks « running ».
igor-ear watches the source's number, reads the microphone again by itself and
restarts `[audio] restart_with_mic` (linux-voice-assistant by default, which
would keep the old one). `pactl list short sources`: the microphone should be
RUNNING; SUSPENDED means nobody reads it.

## The wall's « parler » button

The wall's « parler » button (Igor 0.36.8 or later) goes through this ear when
it runs: Igor's `nives.listen` service fires `igor_ear_listen`, this ear says
« Je vous écoute » through the satellite and takes the next sentence, within
about ten seconds, with its own microphone, without the name. The wall knows
the ear is there by `sensor.igor_ear`, sent every minute; without it, the
satellite listens itself, as before.

## Smart mode: without the name

`[mode] addressing = "smart"` also takes requests said without "Igor". A
sentence that looks like one (it starts with an order, "éteins la lumière",
or is a question) goes to a small AI on this machine, with the sentences
heard just before; it says whether the sentence is for Igor or for someone
in the room. Nothing heard leaves the machine for this. "Igor" in the
sentence still works as always, and `addressing = "name"` switches back.

- **The AI** runs in [Ollama](https://ollama.com), on this machine:
  ```sh
  curl -fsSL https://ollama.com/install.sh | sh
  ollama pull qwen2.5:3b
  ```
  qwen2.5:3b needs about 2.5 GB of memory (give the VM 6 GB or more) and
  takes 2 to 3 seconds per judged sentence on 4 CPU cores, less on a GPU.
  Measured on 34 everyday sentences: 33 right, no false "yes", one question
  missed. A model this small says "no" when unsure; say "Igor" then.
- **Television and radio**: while sound plays, sentences without the name
  are not judged at all, so a film cannot give orders. By default
  (`[smart] sound_from = "speakers"`) igor-ear listens to what comes out of
  this machine's speakers (the monitor of its output, 8 kHz mono): the
  television, the radio, a phone over Bluetooth, anything the hub plays. A
  muted output or one at 0 % counts as silence, and sound counts for 3 s
  more so a pause in a film does not reopen the judge. Set the threshold
  with `~/.local/share/igor-ear/run.sh sound` (once with music playing, once
  in silence) and `quiet_db`. `sound_from = "players"` uses the Home
  Assistant media players listed in `media_players` instead, `"both"` both.
  `when_media = "closed"` goes further: nothing is heard, not even the name,
  and the ear reopens as soon as the sound stops (an eighth of a second's
  measure, then `sound_hold`, 0.3 s by default in this mode; 3 s in the
  others so a film's pauses keep the smart judge paused). Measure the
  silence first with `run.sh sound`: a hiss above `quiet_db` keeps the ear
  closed. When the television comes in on one of the machine's inputs
  (its sound card's line or mic input), `[media] watch_source` reads that
  input directly: only the television counts, never Igor's own voice.
  These settings are in `[media]` and `when_media = "closed"` works in the
  "name" mode too: while the television plays, the ear is closed, except
  for the answer to a question Igor has just asked.
  With `when_media = "strict"`, in either mode, the ear is
  stricter while sound plays, since a film's voices were most of its false
  starts: the name must be heard by Whisper (Vosk alone or a name one
  letter off is ignored, `vosk_ignored` / `near_name_media`), and Igor's
  listening windows (after "Igor" alone, after its question) take only an
  order, a question or an answer of three words at most
  (`media_not_request` otherwise). Measure the silence first with
  `run.sh sound`: if it reads above `quiet_db`, the ear takes the house for
  noisy all the time and stays strict.
- **Try it first**: with `[smart] act = false` (the default) Igor only notes
  what it would have done, `WOULD ACT` in the journal and
  `smart_would_act` in the observations. Read a few days of it, then set
  `act = true`.

## Answers said as they are written

Igor's answer streams in from Home Assistant (intent-progress events, a
recent Home Assistant). Each whole sentence is announced as soon as it is
written, the next one once the previous has been heard to its end, so a
long answer starts speaking without waiting for the rest nor for the voice
of the rest. The journal says when the first sentence went out ("First
sentence said after …"). With a Home Assistant that does not stream the
answer, it is said whole at the end, as before.

## The sound machine's controls: television volume and Bluetooth

On the machine that plays the house's sound, `run.sh son` (the
`igor-sound` service) lets every screen of the house set the television's
volume and the Bluetooth, through Home Assistant helpers any card can show:

| Helper | What it does |
|---|---|
| `input_number.volume_tele` (0–100, step 1) | the television's volume |
| `input_boolean.bluetooth` | the Bluetooth controller on or off |
| `input_button.bluetooth_appairer` | looks for two minutes; the first audio device that shows up (headset, headphones, speaker: by its class or its A2DP « Audio Sink », « Headset », « Handsfree » profiles) is paired, trusted and connected. Refused: a device without an audio-output profile, class or icon (a phone that only sends audio, for instance); any device whose class is given and is not Audio/Video; any device that also announces an input profile (HID `00001124-…`, HID over GATT `00001812-…`), an `input-…` icon or a BLE HID appearance. It is read again once paired: if an input profile shows up then, it is removed (`bluetoothctl remove`) and never trusted. |
| `input_button.bluetooth_deconnecter` | disconnects the audio devices |
| `input_text.bluetooth_appareil` | the audio device connected, or « aucun » (written by the service) |

The sound card stays at its base level. The television comes in on the
card's input and plays through a PipeWire loopback
(`pactl load-module module-loopback source=<the card's input> channels=1`)
to the equaliser and the card: its volume is that loopback's stream
(`pactl set-sink-input-volume`). A volume changed elsewhere (pavucontrol) is
published back to the helper; the service never obeys its own writes, nor
the values found when it connects. Values that are not a number from 0 to
100 are refused. The names are set in `[sound]` (config.example.toml);
`loopback_source` picks the loopback when several are loaded; when more
than one stream could be the television's, nothing is set and the journal
says so.

On the sound machine, run `bluetoothd` without its input plugins, so that
no Bluetooth keyboard or mouse can ever type on it, whatever gets paired:
a systemd drop-in `/etc/systemd/system/bluetooth.service.d/igor.conf`
with an empty `ExecStart=` then `ExecStart=<path of bluetoothd> -P input,hog`
(the path is the one `systemctl cat bluetooth` shows), then
`sudo systemctl daemon-reload && sudo systemctl restart bluetooth`.

Only the watch of entities and service calls are used, so the
`[home_assistant]` token may belong to an account that is not an
administrator.

```sh
~/.local/share/igor-ear/run.sh son --check      # what it sees, changes nothing
systemctl --user enable --now igor-sound
journalctl --user -u igor-sound -f
```

Note: `run.sh sound` (without « son ») is another, older command: it
measures the speakers' level for `[media] quiet_db`.

## « C'est quoi cette chanson ? »

With `[music] enabled = true` (act mode), « Igor, c'est quoi cette chanson ? », « qui chante ? »
or « shazam » is recognised here, by a closed list of sentences (`igor_ear/music.py`, the same
list as the Android app), and never goes to the Assist pipeline:

1. a media player of `[media] media_players` that plays, with a title and an artist: Igor says
   « C'est <titre>, de <artiste>. » at once;
2. otherwise Igor says « J'écoute. », the main loop hands the next `[music] seconds` (10, from 6
   to 12) of the microphone it already reads to the question instead of Whisper, and the excerpt,
   as a WAV in memory, goes to Home Assistant (`POST /api/nives/musique`, the token igor-ear
   already has), which passes it to Igor's core. Only the core holds ACRCloud's host, key and
   secret (« Réglages d'Igor » → Reconnaissance musicale). Below `[media] quiet_db`, nothing is
   sent: « Je n'entends pas de musique. »

Nothing is recorded before the question. The notes and the journal say `MUSIC` (or
`WOULD LISTEN (music)` in observation mode), never the title. Limits: with
`[media] when_media = "closed"` the ear hears nothing while music plays, so not the question
either (the wall's « parler » button still opens it); in "name" or "strict" mode « Igor » must
be said.

## La voix directe (sans Home Assistant)

Par défaut, une phrase pour Igor part en son vers Home Assistant, qui la
retranscrit, appelle Igor, puis fait parler le satellite. La route directe
sépare la voix de Home Assistant : l'oreille envoie à Igor le **texte** déjà
transcrit par Whisper (jamais le son), reçoit la réponse, demande la voix du
cœur et la joue sur cette machine. Le mur passe en animation d'écoute, puis
ouvre la page d'une demande écrite : la phrase entendue, la réponse et ses
pièces. L'oreille dit aussi au cœur deux faits, par oui ou par non (`signaux.py`,
`POST /site/app/igor/voix`) : une voix est entendue pendant qu'Igor attend un
ordre, et la réponse sort des enceintes ; l'œil du mur les suit. Jamais le son
ni un niveau. Les deux scénarios restent : « Igor » seul, puis « Oui ? », puis
l'ordre ; et « quelle heure est-il Igor » d'une traite. Aucune action lourde
(scène, script, serrure, alarme, portail) n'est faite par cette voix : elle
est refusée, comme pour le mur.

**Passer en direct**

1. Sur le site d'Igor, ajoutez le rôle de l'oreille (un appareil qui parle,
   ni administrateur ni mur) : `name: oreille`, `device: true`, `talk: true`,
   `oreille: true`.
2. Sur cette machine, installez la version à jour (`./install.sh` : il ajoute
   ffmpeg, la signature et `igor_mur`), puis appairez-la avec le code que
   donne la page « Appareils » du site, en choisissant le rôle `oreille` :

   ```
   cd ~/.local/share/igor-ear
   IGOR_MUR_ETAT=~/.local/state/igor-ear/site venv/bin/python -m igor_mur appairer --site igor.example.org CODE
   ```

   Vérifiez l'empreinte affichée dans « Appareils », puis confirmez
   l'appareil. La clé reste dans `~/.local/state/igor-ear/site/cle.pem`
   (lisible par vous seul) ; elle ne quitte jamais la machine.
3. Dans `config.toml`, section `[igor]` : `route = "direct"` et
   `site = "igor.example.org"`. Redémarrez : `systemctl --user restart igor-ear`.
   Le journal dit « Voice route: direct to Igor ».
4. Essayez : « Igor, quelle heure est-il ». Le journal donne
   « Igor answered in … s (direct: …) ».

**Revenir en arrière** : `route = "home_assistant"` (ou retirez la ligne),
puis redémarrez. Rien d'autre à défaire ; l'appareil peut rester appairé.
Si le direct échoue pour une phrase (site injoignable, erreur du cœur), cette
phrase passe par Home Assistant et le journal le dit
(« goes through Home Assistant »). Si l'oreille n'est pas appairée, elle
reste sur Home Assistant et le dit au démarrage.

**Couper la parole à Igor** (0.96.0, route directe seulement) : à allumer
dans « Réglages d'Igor », rubrique Voix, « Couper la parole à Igor » (éteint
par défaut). Pendant qu'Igor répond, le micro reste ouvert : dès qu'une voix
dure environ 0,3 s, Igor se met en pause et la phrase est prise jusqu'au
silence. « Tais-toi », « stop », « chut », « arrête » le font taire (le mur
ferme sa réponse), même mal transcrits (« t'es toi », depuis 0.96.1) ; une demande pour lui remplace sa réponse ; rien d'entendu, sa
propre voix ou une phrase pour quelqu'un d'autre le laissent reprendre. Il
faut un micro dont l'annulation d'écho retire la voix d'Igor : si l'oreille
s'entend deux fois dans une même réponse, elle ne coupe plus jusqu'à la
suivante et le journal le dit (« Igor heard itself … is the echo
cancelled? »). Le journal dit chaque coupure (« Interrupted (…) »).

## Arrêter Igor, sourdine, mode invité, qui parle (lot « la maison qui écoute »)

- **Les ordres du cœur** arrivent par le canal de la discussion, tenu ouvert jusqu'à 25 s (`?attendre=25`) :
  `ecouter` (« Demander à Igor » touché sur le mur : la phrase qui suit est pour Igor, sans le nom ; faux : on y
  renonce),
  `arreter` (la voix est coupée, l'écoute abandonnée, la relance et la discussion fermées), `sourdine` (le micro
  est fermé à la source, `parec` arrêté ; rien ne part), `invite` (le nom devient obligatoire pour tout). Un cœur
  d'avant répond aussitôt : l'oreille revient au relevé toutes les 2 s.
- **Les mots d'arrêt** sans le nom (`[igor] mots_arret`, en marche) : « stop », « arrête », « tais-toi », « chut »,
  « ça suffit », « c'est bon » pendant qu'Igor parle, juste après sa réponse et en discussion ; « merci » seulement
  pendant qu'Igor parle. Igor se tait tout de suite, puis le cœur est prévenu (`POST /site/app/igor/arreter`).
- **Qui parle ?** (facultatif) : `~/igor-ear/venv/bin/pip install -r requirements-voix.txt`, puis
  `./run.sh apprendre-voix` (15 phrases sans « Igor » ; le modèle ResNet34 est téléchargé une fois). Seules des
  empreintes sont gardées, dans `~/.local/state/igor-ear/voix`, jamais le son ; rien ne quitte la machine.
  Chaque demande porte ensuite `locuteur: {score, modele: "resnet34"}` et la note est écrite au journal
  (`observations.jsonl`). `./run.sh effacer-voix` l'oublie. Mesuré : le propriétaire 0,45 à 0,61, d'autres voix
  0,30 à 0,33.
- **Ordres sans le nom** (`[voix] ordres_sans_nom`, éteint) : voix reconnue (note ≥ `seuil_ordres`, 0,50) **et**
  avis du juge (mode `smart`) ; la demande porte `sans_nom: true` pour que le cœur revérifie.

## Resources

**On an AMD card, or any machine running whisper-server** (the Radeon VII
VM): set `[stt] server = "http://127.0.0.1:8178"`. Each sentence is then
transcribed by whisper.cpp on the GPU, about half a second, instead of
faster-whisper on two CPU cores at low priority (faster-whisper only knows
NVIDIA cards; on an AMD one it falls back to the CPU and logs "GPU
unusable"). The journal says which one runs at start ("Transcription:"),
and after each sentence sent, how long Igor took to answer ("Igor answered
in …").

The service runs at low priority (nice 10, at most two CPUs, idle I/O,
2 GB of memory) so that sound and Bluetooth on the same machine come first.
On a GTX 960 (2 GB, compute capability 5.2) CTranslate2 runs float32 only:
"small" fits in about 1 GB. CTranslate2 4.x has no kernels for such Maxwell
cards ("cudaErrorInvalidDevice"), so `install.sh` detects a compute
capability below 6.0 and installs CTranslate2 3.24 with CUDA 11 on a
Python 3.12 that uv downloads into the app folder.

## L'agent du mur

`igor_mur/` est l'agent du mur : un petit programme Python (bibliothèque standard et `python3-cryptography`)
qui garde la clé de l'appareil, parle au site d'Igor comme le téléphone (demandes signées) et allume ou
éteint l'écran. Le navigateur du kiosque n'a aucun mot de passe : il reçoit de l'agent un lien à usage unique.

```sh
python3 -m igor_mur appairer --site HOTE CODE   # une fois : affiche l'empreinte, attend la confirmation (10 min au plus)
python3 -m igor_mur service                     # l'agent (compte système igor-mur-agent)
python3 -m igor_mur lien                        # affiche le lien d'ouverture du kiosque
python3 -m igor_mur ecran                       # allume/éteint l'écran (session de l'utilisateur mur)
python3 -m igor_mur essai-ecran off|on          # essai à la main, dans la session de l'utilisateur mur
python3 -m igor_mur version                     # la version du paquet (`__version__`, lue par la mise à jour du mur)
```

- État : `/var/lib/igor-mur-agent/etat.json` et `cle.pem` (en `0600`), dossier changeable par `IGOR_MUR_ETAT`.
- Prise Unix : `/run/igor-mur/agent.sock` (`0660`, groupe `mur` fixé par systemd), changeable par `IGOR_MUR_PRISE`.
  Commandes : `lien` et `ecouter` (flux des ordres d'écran).
- Chien de garde (`igor_mur/garde.py`) : toutes les 15 s, l'agent demande au site depuis combien de temps la page du
  kiosque n'a rien demandé (`POST /site/app/mur/api/vivant`, signé). Muette plus de 60 s (bloquée sur « Reconnexion… »),
  il envoie `{"kind":"relancer"}` au service d'écran, qui ferme le navigateur du kiosque (`pkill` sur son profil,
  `~/.local/share/igor-mur/`, ou la commande `IGOR_MUR_RELANCE`) ; `kiosque.sh` le relance avec un lien neuf. Au plus
  une relance toutes les 2 min, puis 5, puis 10 min ; chaque relance est journalisée avec sa cause. Site injoignable :
  rien (le kiosque montre déjà sa page locale et réessaie seul). Un navigateur figé qui ignore la demande polie
  (SIGTERM) est tué (SIGKILL) au bout de 10 s.
- Mise à jour sans administrateur : l'ordre `{"kind":"maj","value":"agent"}` (frais, rien d'autre) pose seulement le
  fichier vide `/run/igor-mur/maj-demandee` ; le service root du mur `igor-mur-maj` (installé par l'installateur du
  dépôt de travail) retélécharge `ear/igor_mur` depuis `master`, l'essaie sous le compte de l'agent, le remplace en
  gardant l'ancien et revient en arrière si l'agent ne tient pas. Il refuse un paquet sans `__version__` lisible ou
  plus ancien que celui en place : **augmenter `__version__` (`igor_mur/__init__.py`) à chaque changement de l'agent.**
- Seuls les ordres `ecran` frais (120 s au plus, selon l'heure du site) sont relayés ; `luminosite` est ignorée pour l'instant.
- L'écran passe par `gdbus` (`org.gnome.ScreenSaver`), avec repli sur `org.gnome.Mutter.DisplayConfig` (`PowerSaveMode`)
  sous GNOME Kiosk. Ce point n'est pas essayé hors de la vraie machine.
- Essais : `python3 -m pytest -q ear/tests/test_mur_*.py` ; l'essai croisé avec le site est
  `src/site/devices.compat.test.ts` (la fixture se régénère avec `REGENERER=1`).

## Tests

```sh
pip install pytest numpy && python -m pytest ear/tests
```
