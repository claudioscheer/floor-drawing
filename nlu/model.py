"""PyTorch intent classifier on top of a pretrained multilingual encoder."""

from __future__ import annotations

import torch
from torch import nn
from transformers import AutoModel


class IntentModel(nn.Module):
    """
    Reads the ``[CLS]`` vector from a transformer encoder and picks one label.
    """

    def __init__(self, encoder: AutoModel, num_labels: int, dropout: float) -> None:
        super().__init__()
        self.encoder = encoder
        hidden = int(encoder.config.hidden_size)
        self.dropout = nn.Dropout(dropout)
        self.head = nn.Linear(hidden, num_labels)

    def forward(self, input_ids: torch.Tensor, attention_mask: torch.Tensor) -> torch.Tensor:
        """
        @param input_ids - Token ids, shape ``[batch, length]``
        @param attention_mask - ``1`` for real tokens, ``0`` for padding
        @returns Class logits, shape ``[batch, labels]``
        """
        hidden = self.encoder(input_ids=input_ids, attention_mask=attention_mask).last_hidden_state[:, 0]
        return self.head(self.dropout(hidden))


def freeze_bottom(model: IntentModel, layers: int) -> None:
    """
    @param model - Classifier whose encoder is a BERT-style stack
    @param layers - How many bottom transformer blocks to stop training, plus the embeddings
    """
    if layers <= 0:
        return
    for parameter in model.encoder.embeddings.parameters():
        parameter.requires_grad = False
    for block in model.encoder.encoder.layer[:layers]:
        for parameter in block.parameters():
            parameter.requires_grad = False
