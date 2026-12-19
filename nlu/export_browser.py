"""Export the local fine-tuned mT5 for batch-one greedy decoding in a browser.

The embedding table is shared by both graphs. Store each row as bytes with
its own scale so the worker only expands vectors for the tokens it needs.
"""
import json
import shutil
import tempfile
from pathlib import Path

import torch
from onnxruntime.quantization import quantize_dynamic, QuantType
from transformers import AutoModelForSeq2SeqLM

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'nlu/output/structure'
OUT = ROOT / 'public/model'


class Encoder(torch.nn.Module):
    """Encode unpadded tokens and project the static cross-attention cache."""

    def __init__(self, model):
        super().__init__()
        self.stack = model.encoder
        self.stack.embed_tokens = None
        self.cross = torch.nn.ModuleList(b.layer[1].EncDecAttention for b in model.decoder.block)

    def forward(self, embeddings):
        hidden = self.stack(inputs_embeds=embeddings).last_hidden_state
        return torch.stack([heads(proj(hidden)) for layer in self.cross for proj in (layer.k, layer.v)])


def heads(value):
    return value.reshape(-1, 6, 64).transpose(0, 1)


class Step(torch.nn.Module):
    """One mT5 token. The newest query sees every past key, with no padding."""

    def __init__(self, model, limit):
        super().__init__()
        self.blocks = model.decoder.block
        self.norm = model.decoder.final_layer_norm
        self.head = model.lm_head
        bias = self.blocks[0].layer[0].SelfAttention.compute_bias(limit, limit)
        self.register_buffer('bias', bias[0, :, -1:, :].detach())

    def forward(self, token, memory, past):
        present = []
        bias = self.bias[:, :, -(past.shape[2] + 1):]
        x = token
        for i, block in enumerate(self.blocks):
            local, cross, ff = block.layer
            attn = local.SelfAttention
            h = local.layer_norm(x)
            k = torch.cat([past[2*i], heads(attn.k(h))], dim=1)
            v = torch.cat([past[2*i+1], heads(attn.v(h))], dim=1)
            present.extend([k, v])
            weights = (heads(attn.q(h)) @ k.transpose(1, 2) + bias).softmax(-1)
            x = x + attn.o((weights @ v).reshape(1, 384))
            attn = cross.EncDecAttention
            q = heads(attn.q(cross.layer_norm(x)))
            weights = (q @ memory[2*i].transpose(1, 2)).softmax(-1)
            x = x + attn.o((weights @ memory[2*i+1]).reshape(1, 384))
            x = ff(x)
        return self.head(self.norm(x)).argmax(-1).int(), torch.stack(present)


def export(module, inputs, outputs, axes, name, *, unsigned=False):
    with tempfile.TemporaryDirectory() as temp:
        path = Path(temp) / 'model.onnx'
        torch.onnx.export(module.eval(), tuple(inputs.values()), path, dynamo=False,
                          input_names=list(inputs), output_names=outputs,
                          dynamic_axes=axes, opset_version=17)
        quantize_dynamic(path, OUT / name, op_types_to_quantize=['MatMul'],
                         weight_type=QuantType.QUInt8 if unsigned else QuantType.QInt8, per_channel=True)


@torch.no_grad()
def main():
    task = json.loads((SOURCE / 'task.json').read_text())
    model = AutoModelForSeq2SeqLM.from_pretrained(SOURCE, local_files_only=True,
                                                 attn_implementation='eager').eval()
    config = model.config
    if (config.model_type, config.num_decoder_layers, config.num_heads, config.d_kv,
            config.d_model) != ('mt5', 8, 6, 64, 512):
        raise ValueError('This exporter targets the Forma mT5-small checkpoint.')
    OUT.mkdir(exist_ok=True)
    table = model.shared.weight
    scale = table.abs().amax(1).clamp_min(1e-10) / 127
    scale.numpy().tofile(OUT / 'scale.bin')
    (table / scale[:, None]).round().to(torch.int8).numpy().tofile(OUT / 'tokens.bin')
    export(Encoder(model), {'embeddings': table[:12].unsqueeze(0)}, ['memory'],
           {'embeddings': {1:'source'}, 'memory': {2:'source'}}, 'encoder.onnx')
    export(Step(model, task['max_target_length']),
           {'token': table[:1], 'memory': torch.randn(16,6,12,64), 'past': torch.randn(16,6,2,64)},
           ['id','present'], {'memory':{2:'source'},'past':{2:'length'},'present':{2:'next'}},
           'step.onnx')
    for file in ('tokenizer.json','tokenizer_config.json','task.json'):
        shutil.copyfile(SOURCE/file, OUT/file)


if __name__ == '__main__':
    main()
