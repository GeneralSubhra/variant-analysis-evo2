"""CellGemma perturbation inference and dataset-matched expression decoding."""

import json
from pathlib import Path

import numpy as np


MODEL_ID = "google/cellgemma-e4b"
PROMPT_INSTRUCTION = (
    "Examine how the single-cell sample, captured in 'Source:', responds"
    " transcriptionally to the perturbation under the stated experimental"
    " conditions. You are given the dataset-wide average prediction in 'Mean"
    " Global prediction:' and you need to predict the residual from that mean"
    " to the true final expression."
)
TASK_ONE_HOT = [0.0] * 7 + [1.0]

DRUG_DATASETS = {"tahoe", "l1000", "emeraldbay", "sciplex"}
KNOCKDOWN_DATASETS = {"hepg2", "jurkat", "k562", "rpe1", "vcc"}


def load_json_from_hub(filename: str):
    from huggingface_hub import hf_hub_download

    path = hf_hub_download(MODEL_ID, filename)
    with Path(path).open(encoding="utf-8") as handle:
        return json.load(handle)


def make_expression_decoder(input_dim: int, hidden_dims: list[int]):
    import torch
    from torch import nn

    class ExpressionDecoder(nn.Module):
        def __init__(self):
            super().__init__()
            self.bn0 = nn.BatchNorm1d(input_dim + 1)
            layers = [self.bn0]
            width = input_dim + 1
            for hidden_dim in hidden_dims:
                layers.extend([nn.Linear(width, hidden_dim), nn.ReLU()])
                width = hidden_dim
            layers.append(nn.Linear(width, 1))
            self.mlp = nn.Sequential(*layers)

        def forward(self, features, control_expression):
            eps = 1e-6
            control = control_expression.view(-1, 1)
            raw_delta = self.mlp(torch.cat([features, control], dim=1))
            safe_control = control - torch.where(raw_delta >= 0, eps, -eps)
            exp_term = (raw_delta / safe_control).clamp(max=88.0)
            negative_delta = safe_control * (torch.exp(exp_term) - 1.0)
            return torch.where(raw_delta > 0, raw_delta, negative_delta) + eps

    return ExpressionDecoder()


class CellGemmaEngine:
    def __init__(self):
        import torch
        from transformers import AutoModelForCausalLM, AutoTokenizer

        self.tokenizer = AutoTokenizer.from_pretrained(MODEL_ID)
        self.model = AutoModelForCausalLM.from_pretrained(
            MODEL_ID,
            device_map="auto",
            dtype=torch.bfloat16,
        ).eval()
        self.controls = load_json_from_hub("controls_sample.json")
        self.kg_sentences = load_json_from_hub("kg_sentences.json")
        self.decoder_cache = {}

    def load_decoder(self, dataset: str):
        from huggingface_hub import hf_hub_download
        import safetensors.torch
        import torch

        if dataset not in self.decoder_cache:
            config = load_json_from_hub(f"decoders/{dataset}/config.json")
            decoder = make_expression_decoder(config["input_dim"], config["hidden_dims"])
            weights_path = hf_hub_download(
                MODEL_ID, f"decoders/{dataset}/model.safetensors"
            )
            decoder.load_state_dict(safetensors.torch.load_file(weights_path))
            mean_deltas = load_json_from_hub(
                f"decoders/{dataset}/mean_delta_global.json"
            )
            self.decoder_cache[dataset] = (decoder.eval(), mean_deltas)

        return self.decoder_cache[dataset]

    @staticmethod
    def rank_genes(expression: np.ndarray, genes: list[str], limit: int = 1000) -> str:
        ranked = [genes[i] for i in np.argsort(expression)[::-1] if expression[i] > 0]
        return " ".join(ranked[:limit])

    def predict(self, request: dict) -> dict:
        import torch

        kind = request["perturbation_type"]
        dataset = request["dataset"]
        allowed = DRUG_DATASETS if kind == "drug" else KNOCKDOWN_DATASETS
        if dataset not in allowed:
            raise ValueError(f"Dataset {dataset} is not supported for {kind} perturbations")

        decoder, mean_deltas = self.load_decoder(dataset)
        dataset_controls = self.controls.get(dataset)
        if not dataset_controls:
            raise ValueError(f"No bundled control profiles are available for {dataset}")
        cell_index = request.get("sample_index", 0)
        cells = dataset_controls["cells"]
        if cell_index < 0 or cell_index >= len(cells):
            raise ValueError(f"Control profile index must be between 0 and {len(cells) - 1}")

        genes = [gene.upper() for gene in dataset_controls["genes"]]
        control = np.asarray(cells[cell_index]["expression"], dtype=np.float32)
        if request.get("baseline_expression") is not None:
            gene_set = set(genes)
            supplied = {
                gene.strip().upper(): float(value)
                for gene, value in request["baseline_expression"].items()
            }
            matched = sum(gene in gene_set for gene in supplied)
            if matched < 50:
                raise ValueError(
                    f"Only {matched} submitted genes match the {dataset} decoder; "
                    "provide at least 50 matching HGNC gene symbols"
                )
            control = np.asarray([supplied.get(gene, 0.0) for gene in genes], dtype=np.float32)
        normalized_deltas = {gene.upper(): float(value) for gene, value in mean_deltas.items()}
        mean_vector = np.asarray([normalized_deltas[gene] for gene in genes], dtype=np.float32)
        baseline = np.maximum(0.0, control + mean_vector)

        if kind == "drug":
            perturbation = (
                f"Drug name: {request['drug_name']}\n"
                f"Drug SMILES: {request['drug_smiles']}\n"
                f"Concentration: {request['concentration_um']} uM"
            )
        else:
            target_gene = request["target_gene"].strip().upper()
            description = self.kg_sentences.get(target_gene)
            if not description:
                raise ValueError(f"No CellGemma knowledge-graph description for {target_gene}")
            perturbation = f"Gene knockdown: {description.strip()}"

        prompt = (
            f"{PROMPT_INSTRUCTION}\n\n{perturbation}\n\n"
            f"Source: {self.rank_genes(control, genes)}\n\n"
            f"Mean Global prediction: {self.rank_genes(baseline, genes)}\n"
            "Target: "
        )
        inputs = self.tokenizer(
            f"<bos><|turn>user\n{prompt}<turn|>\n<|turn>model\n",
            return_tensors="pt",
            add_special_tokens=False,
        ).to(self.model.device)
        end_turn_id = self.tokenizer.convert_tokens_to_ids("<turn|>")
        with torch.inference_mode():
            output = self.model.generate(
                **inputs,
                max_new_tokens=request.get("max_new_tokens", 2048),
                do_sample=True,
                temperature=0.7,
                pad_token_id=self.tokenizer.pad_token_id,
                eos_token_id=[self.tokenizer.eos_token_id, end_turn_id],
            )
        generated = self.tokenizer.decode(
            output[0, inputs["input_ids"].shape[1]:], skip_special_tokens=True
        ).strip()

        gene_to_index = {gene: index for index, gene in enumerate(genes)}
        tokens = generated.split()
        up = [token[1:].upper() for token in tokens if token.startswith("+")]
        down = [token[1:].upper() for token in tokens if token.startswith("-")]
        up = [gene for gene in up if gene in gene_to_index]
        down = [gene for gene in down if gene in gene_to_index]

        residual = np.zeros_like(baseline)
        if up or down:
            features, expression_values, indices = [], [], []
            for direction, ranked in ((1.0, up), (0.0, down)):
                for rank, gene in enumerate(ranked):
                    index = gene_to_index[gene]
                    features.append([direction, float(rank), float(len(up)), float(len(down))] + TASK_ONE_HOT)
                    expression_values.append(float(baseline[index]))
                    indices.append(index)
            with torch.inference_mode():
                deltas = decoder(
                    torch.tensor(features, dtype=torch.float32),
                    torch.tensor(expression_values, dtype=torch.float32),
                )
            residual[indices] = deltas.cpu().numpy().flatten()

        predicted = baseline + residual
        lfc = predicted - control
        top_indices = np.argsort(np.abs(lfc))[::-1][:30]
        return {
            "model": MODEL_ID,
            "dataset": dataset,
            "perturbation_type": kind,
            "sample_index": cell_index,
            "baseline_source": "custom" if request.get("baseline_expression") is not None else "bundled",
            "generated_genes": generated,
            "upregulated": up[:50],
            "downregulated": down[:50],
            "top_expression_changes": [
                {
                    "gene": genes[index],
                    "log_fold_change": float(lfc[index]),
                    "predicted_expression": float(predicted[index]),
                }
                for index in top_indices
            ],
        }
