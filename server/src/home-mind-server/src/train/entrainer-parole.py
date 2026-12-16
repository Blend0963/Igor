# Entraînement de la parole d'Igor (Qwen3-4B-Instruct-2507) sur le jeu fabriqué par parole-dataset-cli.ts.
# Sur RunPod (ou Colab) avec Unsloth. Mettre train.jsonl, test.jsonl et outils.json dans le dossier de travail,
# puis lancer les cellules dans l'ordre.
#
# !pip install unsloth
#
# Ce qui est appris : seulement le tour EN COURS de l'assistant (appels d'outils et réponse dite, vide pour un
# ordre bien fait) ; la consigne, l'historique (dont les anciennes réponses, qui n'ont pas leurs appels
# d'outils : les apprendre ferait répondre « C'est fait » sans rien faire), la demande et les résultats des
# outils sont masqués.

import json
from unsloth import FastLanguageModel
from unsloth.chat_templates import train_on_responses_only
from datasets import Dataset
from trl import SFTTrainer, SFTConfig

MODELE = "unsloth/Qwen3-4B-Instruct-2507"
LONGUEUR = 8192  # les outils raccourcis font ~5 000 jetons, un exemple en ajoute quelques centaines

model, tokenizer = FastLanguageModel.from_pretrained(MODELE, max_seq_length=LONGUEUR, load_in_4bit=True)
model = FastLanguageModel.get_peft_model(
    model, r=32, lora_alpha=32, lora_dropout=0, bias="none",
    target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
    use_gradient_checkpointing="unsloth", random_state=3407,
)

OUTILS = json.load(open("outils.json", encoding="utf-8"))

def debut_du_tour(messages):
    """Le nombre de jetons avant la réponse du tour en cours (tout jusqu'à la dernière demande comprise)."""
    dernier = max(i for i, m in enumerate(messages) if m["role"] == "user")
    return len(tokenizer.apply_chat_template(messages[: dernier + 1], tools=OUTILS, add_generation_prompt=True, tokenize=True))

def lire(chemin):
    textes, debuts = [], []
    for ligne in open(chemin, encoding="utf-8"):
        ligne = ligne.strip()
        if not ligne:
            continue
        ex = json.loads(ligne)
        textes.append(tokenizer.apply_chat_template(ex["messages"], tools=OUTILS, tokenize=False))
        debuts.append(debut_du_tour(ex["messages"]))
    return Dataset.from_dict({"text": textes, "debut": debuts})

train, test = lire("train.jsonl"), lire("test.jsonl")
print(train[0]["text"][-1500:])  # vérifier à l'œil la fin d'un exemple

trainer = SFTTrainer(
    model=model, tokenizer=tokenizer, train_dataset=train, eval_dataset=test,
    args=SFTConfig(
        dataset_text_field="text", max_seq_length=LONGUEUR,
        per_device_train_batch_size=1, gradient_accumulation_steps=8,
        num_train_epochs=2, learning_rate=1e-4, lr_scheduler_type="cosine", warmup_ratio=0.03,
        logging_steps=10, eval_strategy="steps", eval_steps=100, save_strategy="no",
        optim="adamw_8bit", weight_decay=0.01, seed=3407, output_dir="sortie", report_to="none",
    ),
)
trainer = train_on_responses_only(trainer, instruction_part="<|im_start|>user\n", response_part="<|im_start|>assistant\n")

# Masquer aussi l'historique : rien n'est appris avant le début du tour en cours.
# (Les débuts sont gardés à part : le formateur peut retirer les colonnes qu'il ne connaît pas ; l'ordre, lui, reste.)
DEBUTS = {"train": list(train["debut"]), "test": list(test["debut"])}
def masquer(debuts):
    def f(ex, i):
        n = min(debuts[i], len(ex["labels"]))
        ex["labels"] = [-100] * n + list(ex["labels"][n:])
        return ex
    return f
assert len(trainer.train_dataset) == len(DEBUTS["train"]), "le formateur a changé le nombre d'exemples"
trainer.train_dataset = trainer.train_dataset.map(masquer(DEBUTS["train"]), with_indices=True)
trainer.eval_dataset = trainer.eval_dataset.map(masquer(DEBUTS["test"]), with_indices=True)
appris = sum(1 for x in trainer.train_dataset[0]["labels"] if x != -100)
print("jetons appris dans le premier exemple :", appris)
assert appris > 0, "rien à apprendre : vérifier le gabarit"
trainer.train()

# Un essai rapide avant d'exporter : la demande doit donner un appel à search_entities.
essai = json.loads(open("test.jsonl", encoding="utf-8").readline())["messages"]
debut = [m for m in essai[: max(i for i, m in enumerate(essai) if m["role"] == "user") + 1]]
entree = tokenizer.apply_chat_template(debut, tools=OUTILS, add_generation_prompt=True, return_tensors="pt").to("cuda")
FastLanguageModel.for_inference(model)
print(tokenizer.decode(model.generate(input_ids=entree, max_new_tokens=200, temperature=0.1)[0][entree.shape[1]:]))

# Export pour llama.cpp (vm-ia) : un seul fichier GGUF en Q4_K_M. Si cette étape échoue (déjà vu sur RunPod),
# le fichier BF16 est là quand même : le quantifier à la main avec llama-quantize (voir parole-entrainee.txt dans
# l'atelier), puis télécharger le fichier Q4_K_M (2,4 Go environ).
try:
    model.save_pretrained_gguf("igor-parole", tokenizer, quantization_method="q4_k_m")
except Exception as e:
    print("Export Q4_K_M échoué :", e, "— quantifier le BF16 à la main.")
