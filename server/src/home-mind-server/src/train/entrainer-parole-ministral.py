# Entraînement de la voix d'Igor sur Ministral 3 14B Instruct (Mistral, Apache 2.0), avec Unsloth, sur RunPod.
#
# Dans le dossier de travail : train.jsonl, test.jsonl, outils.json (le jeu d'Igor, parole-dataset-cli.ts) et ce
# fichier. Puis, dans un terminal du pod :
#     pip install -U unsloth unsloth_zoo "transformers>=5"
#     python entrainer-parole-ministral.py
#
# Le script s'arrête de lui-même, AVANT de dépenser des heures de carte, si quelque chose ne va pas :
#   1. VÉRIFICATIONS (quelques minutes) : le gabarit de Ministral accepte chaque exemple, les outils sont en tête
#      (la mémoire de llama.cpp reste valable d'un tour à l'autre), et ce qui sera appris est exactement le tour
#      d'Igor (appels d'outils et phrase dite), rien d'autre. Deux exemples sont affichés pour le voir à l'œil.
#   2. EXAMEN DU MODÈLE BRUT : quelques questions avant l'entraînement, pour savoir d'où l'on part.
#   3. ENTRAÎNEMENT (LoRA, 1 passage sur le jeu).
#   4. EXAMEN FINAL sur des exemples jamais vus : le bon outil, et une vraie phrase en français quand il n'en faut
#      pas. En dessous des seuils, AUCUN fichier n'est fabriqué (FORCER=1 pour passer outre).
#   5. EXPORT : un fichier GGUF Q4_K_M (~9 Go) pour vm-ia.
#
# Ce qui est appris : seulement le tour en cours d'Igor (ses appels d'outils, sa phrase, sa fin). La consigne, les
# outils, l'historique, la demande et les résultats des outils sont lus mais jamais appris. Le découpage se fait sur
# le texte même du gabarit (positions des caractères), sans supposer la forme des balises.

import json, os, random, re, sys, time

MODELE = os.environ.get("MODELE", "unsloth/Ministral-3-14B-Instruct-2512")
FORCER = os.environ.get("FORCER") == "1"
SEUIL_OUTILS = 0.90   # part des demandes à outil où le PREMIER outil appelé est le bon
SEUIL_PHRASES = 0.90  # part des réponses sans outil qui sont une vraie phrase (ni vide, ni balise)
EXAMEN_N = int(os.environ.get("EXAMEN_N", "80"))
BALISES = re.compile(r"\[(/?TOOL_CALLS|ARGS|/?TOOL_RESULTS|/?INST|/?AVAILABLE_TOOLS|/?SYSTEM_PROMPT)\]|</?tool_call>|</?s>")

def stop(msg):
    print("\nARRÊT —", msg)
    sys.exit(1)

def lire_jsonl(chemin):
    return [json.loads(l)["messages"] for l in open(chemin, encoding="utf-8") if l.strip()]

OUTILS = json.load(open("outils.json", encoding="utf-8"))
TRAIN, TEST = lire_jsonl("train.jsonl"), lire_jsonl("test.jsonl")
print(f"Jeu : {len(TRAIN)} exemples d'entraînement, {len(TEST)} d'examen, {len(OUTILS)} outils.")

# ------------------------------------------------------------------ chargement
from unsloth import FastLanguageModel
import torch, transformers
print("transformers", transformers.__version__, "· torch", torch.__version__, "· carte", torch.cuda.get_device_name(0))
if int(transformers.__version__.split(".")[0]) < 5:
    stop("Ministral 3 demande transformers 5 ou plus : pip install -U \"transformers>=5\"")

LONGUEUR_MAX = 12288
try:
    model, tok = FastLanguageModel.from_pretrained(MODELE, max_seq_length=LONGUEUR_MAX, load_in_4bit=True)
except Exception as e:  # Ministral 3 est rangé comme modèle « vision » chez Unsloth : même modèle, autre porte
    print("FastLanguageModel refuse (", e, ") : essai avec FastVisionModel")
    from unsloth import FastVisionModel as FastLanguageModel
    model, tok = FastLanguageModel.from_pretrained(MODELE, max_seq_length=LONGUEUR_MAX, load_in_4bit=True)
tok = getattr(tok, "tokenizer", tok)  # un « processor » de vision porte le tokenizer dedans
if not tok.chat_template or "[AVAILABLE_TOOLS]" not in tok.chat_template:
    stop("le gabarit du tokenizer n'est pas celui de Ministral (pas de [AVAILABLE_TOOLS]).")

def rendu(messages):
    return tok.apply_chat_template(messages, tools=OUTILS, tokenize=False)

def derniere_demande(m):
    return max(i for i, x in enumerate(m) if x["role"] == "user")

# ------------------------------------------------------------------ 1. vérifications
def decouper(m):
    """Le texte complet et les tranches [début, fin) de caractères à apprendre (le tour en cours d'Igor)."""
    d = derniere_demande(m)
    avant = rendu(m[: d + 1])
    appris, prec = [], avant
    for k in range(d + 1, len(m)):
        t = rendu(m[: k + 1])
        if not t.startswith(prec):
            raise ValueError(f"le rendu de {k + 1} messages ne prolonge pas celui de {k}")
        if m[k]["role"] == "assistant":
            appris.append((len(prec), len(t)))
        prec = t
    return prec, appris

def encoder(m):
    texte, appris = decouper(m)
    enc = tok(texte, add_special_tokens=False, return_offsets_mapping=True)
    ids, pos = enc["input_ids"], enc["offset_mapping"]
    labels = [i if any(a <= deb < b for a, b in appris) else -100 for i, (deb, fin) in zip(ids, pos)]
    return {"input_ids": ids, "attention_mask": [1] * len(ids), "labels": labels}, texte, appris

print("\n== 1. Vérifications")
t0 = time.time()
exemple = rendu(TRAIN[0])
i_outils, i_inst = exemple.find("[AVAILABLE_TOOLS]"), exemple.find("[INST]")
if not (0 <= i_outils < i_inst):
    stop("les outils ne sont pas avant la première demande : la mémoire de llama.cpp serait perdue à chaque tour.")
print("OK — consigne puis outils en tête, avant toute demande")

DONNEES, longueurs = [], []
for n, m in enumerate(TRAIN):
    try:
        e, texte, appris = encoder(m)
    except Exception as err:
        stop(f"exemple {n} refusé par le gabarit : {err}")
    if sum(1 for x in e["labels"] if x != -100) == 0:
        stop(f"exemple {n} : rien à apprendre")
    if not texte.startswith(tok.bos_token or ""):
        stop("le texte ne commence pas par le jeton de début")
    DONNEES.append(e)
    longueurs.append(len(e["input_ids"]))
print(f"OK — {len(DONNEES)} exemples rendus en {time.time() - t0:.0f} s ; longueur min {min(longueurs)}, moyenne {sum(longueurs) // len(longueurs)}, max {max(longueurs)} jetons")
if max(longueurs) > LONGUEUR_MAX:
    stop(f"un exemple dépasse {LONGUEUR_MAX} jetons")

# Les mêmes balises spéciales que llama.cpp lira : un seul jeton chacune, présentes là où il faut.
appel_id = tok.convert_tokens_to_ids("[TOOL_CALLS]")
avec_outil = next(i for i, m in enumerate(TRAIN) if any(x.get("tool_calls") for x in m))
sans_outil = next(i for i, m in enumerate(TRAIN) if not any(x.get("tool_calls") for x in m) and TRAIN[i][-1]["content"])
if appel_id not in DONNEES[avec_outil]["input_ids"]:
    stop("[TOOL_CALLS] n'est pas un jeton unique dans le texte encodé")
for nom, i in (("SANS OUTIL", sans_outil), ("AVEC OUTIL", avec_outil)):
    e = DONNEES[i]
    appris = tok.decode([t for t, l in zip(e["input_ids"], e["labels"]) if l != -100])
    print(f"\n-- {nom} — demande : {TRAIN[i][derniere_demande(TRAIN[i])]['content'][-80:]!r}")
    print(f"   APPRIS : {appris!r}")
    if nom == "SANS OUTIL" and (BALISES.sub("", appris).strip() == "" or "[TOOL_CALLS]" in appris):
        stop("ce qui est appris pour une réponse sans outil n'est pas une phrase")
    if nom == "AVEC OUTIL" and not appris.startswith("[TOOL_CALLS]"):
        stop("ce qui est appris pour un ordre ne commence pas par l'appel d'outil")
    if "[INST]" in appris or "[TOOL_RESULTS]" in appris or "[AVAILABLE_TOOLS]" in appris:
        stop("la demande, les outils ou leurs résultats seraient appris")
print("\nOK — seul le tour d'Igor est appris")

# ------------------------------------------------------------------ examen
def generer(m, n=200):
    d = derniere_demande(m)
    invite = tok(rendu(m[: d + 1]), add_special_tokens=False, return_tensors="pt").to("cuda")
    with torch.no_grad():
        sortie = model.generate(**invite, max_new_tokens=n, do_sample=False)
    return tok.decode(sortie[0][invite["input_ids"].shape[1]:], skip_special_tokens=False)

def attendu(m):
    d = derniere_demande(m)
    r = m[d + 1]
    return r["tool_calls"][0]["function"]["name"] if r.get("tool_calls") else None

def examen(exemples, titre, montrer=12):
    FastLanguageModel.for_inference(model)
    outils_ok = outils_n = phrases_ok = phrases_n = 0
    vues = 0
    for m in exemples:
        brut = generer(m)
        a = attendu(m)
        appel = re.search(r"\[TOOL_CALLS\]\s*([A-Za-z0-9_]+)", brut)
        if a:
            outils_n += 1
            outils_ok += bool(appel and appel.group(1) == a)
        else:
            phrases_n += 1
            phrase = BALISES.sub("", brut).strip()
            ok = not appel and len(phrase) >= 2
            phrases_ok += ok
            if vues < montrer:
                vues += 1
                print(f"   {'OK ' if ok else 'FAUX'} « {m[derniere_demande(m)]['content'].split('## Demande')[-1].strip()} » → {phrase[:160]!r}")
    to = outils_ok / max(outils_n, 1)
    tp = phrases_ok / max(phrases_n, 1)
    print(f"{titre} : outils {outils_ok}/{outils_n} ({to:.0%}) · phrases {phrases_ok}/{phrases_n} ({tp:.0%})")
    FastLanguageModel.for_training(model)
    return to, tp

random.seed(7)
EXAMEN = random.sample(TEST, min(EXAMEN_N, len(TEST)))
# Toujours des questions sans outil dans l'examen (se présenter, l'heure, merci) : c'est là que Qwen a cassé.
EXAMEN += [m for m in TEST if attendu(m) is None and m not in EXAMEN][:20]

print("\n== 2. Examen du modèle brut (avant entraînement)")
if os.environ.get("SANS_EXAMEN_BRUT") != "1":  # déjà passé lors d'un premier essai : SANS_EXAMEN_BRUT=1
    examen(EXAMEN[:24], "Avant")

# ------------------------------------------------------------------ 3. entraînement
print("\n== 3. Entraînement")
model = FastLanguageModel.get_peft_model(
    model, r=32, lora_alpha=32, lora_dropout=0, bias="none",
    target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
    use_gradient_checkpointing="unsloth", random_state=3407,
)
from datasets import Dataset
from transformers import Trainer, TrainingArguments, DataCollatorForSeq2Seq
jeu = Dataset.from_list(DONNEES)
# Les noms des réglages changent d'une version de transformers à l'autre (la 5 a retiré warmup_ratio) : la mise en
# route est donnée en pas, et un réglage inconnu de la version installée est laissé de côté (et dit), sans arrêter.
import inspect
pas = max(1, -(-len(DONNEES) // 8))
voulus = dict(
    output_dir="sortie", per_device_train_batch_size=1, gradient_accumulation_steps=8,
    num_train_epochs=1, learning_rate=1e-4, lr_scheduler_type="cosine", warmup_steps=max(1, round(pas * 0.03)),
    optim="adamw_8bit", weight_decay=0.01, bf16=True, logging_steps=10, save_strategy="no",
    report_to="none", seed=3407, group_by_length=True, remove_unused_columns=False,
)
connus = set(inspect.signature(TrainingArguments.__init__).parameters)
ignores = sorted(k for k in voulus if k not in connus)
if ignores:
    print("Réglages inconnus de cette version de transformers, laissés de côté :", ", ".join(ignores))
args = TrainingArguments(**{k: v for k, v in voulus.items() if k in connus})
trainer = Trainer(model=model, args=args, train_dataset=jeu,
                  data_collator=DataCollatorForSeq2Seq(tok, padding=True, label_pad_token_id=-100))
t0 = time.time()
trainer.train()
print(f"Entraînement fini en {(time.time() - t0) / 60:.0f} min")

# ------------------------------------------------------------------ 4. examen final
print("\n== 4. Examen final (exemples jamais vus)")
to, tp = examen(EXAMEN, "Après", montrer=20)
if (to < SEUIL_OUTILS or tp < SEUIL_PHRASES) and not FORCER:
    model.save_pretrained("lora-igor")  # le petit fichier LoRA est gardé, pour comprendre sans tout refaire
    stop(f"examen raté (seuils : outils {SEUIL_OUTILS:.0%}, phrases {SEUIL_PHRASES:.0%}). Aucun GGUF fabriqué. "
         "Le LoRA est dans lora-igor/. Envoyez cette sortie à Igor avant toute nouvelle dépense.")

# ------------------------------------------------------------------ 5. export
print("\n== 5. Export GGUF Q4_K_M")
model.save_pretrained("lora-igor")
try:
    model.save_pretrained_gguf("igor-ministral", tok, quantization_method="q4_k_m")
    print("FINI — le fichier …Q4_K_M….gguf est dans igor-ministral/ (environ 9 Go) : à copier sur Nextcloud.")
except Exception as e:
    print("Export GGUF direct échoué :", e)
    print("Repli : le modèle fusionné en 16 bits, puis la conversion par llama.cpp (commandes dans LISEZMOI).")
    model.save_pretrained_merged("fusionne", tok, save_method="merged_16bit")
    print("Fusionné dans fusionne/. Voir LISEZMOI pour la conversion.")
