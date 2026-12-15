# Entraînement de la parole d'Igor (Qwen3-4B-Instruct-2507) sur le jeu fabriqué par parole-dataset-cli.ts.
# Pour Google Colab (GPU T4 gratuit suffit) avec Unsloth. Mettre train.jsonl, test.jsonl et outils.json
# dans le dossier de travail (/content), puis lancer les cellules dans l'ordre.
#
# !pip install unsloth
#
# Ce qui est appris : seulement les tours de l'assistant (appels d'outils et réponse dite) ; la consigne,
# les demandes et les résultats des outils sont masqués.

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

def lire(chemin):
    textes = []
    for ligne in open(chemin, encoding="utf-8"):
        ligne = ligne.strip()
        if not ligne:
            continue
        ex = json.loads(ligne)
        textes.append(tokenizer.apply_chat_template(ex["messages"], tools=OUTILS, tokenize=False))
    return Dataset.from_dict({"text": textes})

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
trainer.train()

# Un essai rapide avant d'exporter : la demande doit donner un appel à search_entities.
essai = json.loads(open("test.jsonl", encoding="utf-8").readline())["messages"]
debut = [m for m in essai[: max(i for i, m in enumerate(essai) if m["role"] == "user") + 1]]
entree = tokenizer.apply_chat_template(debut, tools=OUTILS, add_generation_prompt=True, return_tensors="pt").to("cuda")
FastLanguageModel.for_inference(model)
print(tokenizer.decode(model.generate(input_ids=entree, max_new_tokens=200, temperature=0.1)[0][entree.shape[1]:]))

# Export pour llama.cpp (vm-ia) : un seul fichier GGUF en Q4_K_M.
model.save_pretrained_gguf("igor-parole", tokenizer, quantization_method="q4_k_m")
# Puis télécharger igor-parole/*.gguf (Fichiers à gauche dans Colab, ou Google Drive).
