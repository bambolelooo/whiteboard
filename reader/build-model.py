"""Make the three files the reader needs, in the folder given as the argument.

Published quantized builds of TexTeller leave out the decoder that remembers its
earlier steps, which is about twice as fast, so this quantizes that one here:

    docker run --rm -v "$PWD/reader:/reader" python:3.12-slim sh -c \
      "pip install onnx==1.24.0 onnxruntime==1.32.0 && python /reader/build-model.py /reader/models"

Downloads about 1 GB, keeps 317 MB, and needs a few GB of free memory.
"""

import hashlib
import os
import sys
import tempfile
import urllib.request

from onnxruntime.quantization import QuantType, quantize_dynamic

QUANTIZED = "https://huggingface.co/onnx-community/TexTeller-ONNX/resolve/9727784d91d7f8437dc7140941c4335284ce075e"
ORIGINAL = "https://huggingface.co/OleehyO/TexTeller/resolve/7b96df06b9d81cdb129c3bef68b7250bc3e2b0ea"


def download(url, path, sha256):
    urllib.request.urlretrieve(url, path)
    with open(path, "rb") as file:
        if hashlib.file_digest(file, "sha256").hexdigest() != sha256:
            raise SystemExit(f"{url} is not the expected file")


target = sys.argv[1]
os.makedirs(target, exist_ok=True)
download(
    f"{QUANTIZED}/onnx/encoder_model_int8.onnx",
    f"{target}/encoder.onnx",
    "4b478e6dbc05b83615e1760b625b20a42648c36ace766682a247dacba8ceab27",
)
download(
    f"{QUANTIZED}/tokenizer.json",
    f"{target}/tokenizer.json",
    "ec4ca954798a092faf6fefcfa47fb5f85d76cdf6ab170b624ae1a683d53dae14",
)
with tempfile.TemporaryDirectory() as folder:
    full = f"{folder}/decoder.onnx"
    download(
        f"{ORIGINAL}/decoder_model_merged.onnx",
        full,
        "8b78f10f67da98528fb507977f6d041fe0a8fb486a56b2132156f93b2d5de575",
    )
    quantize_dynamic(
        full,
        f"{target}/decoder.onnx",
        weight_type=QuantType.QInt8,
        extra_options={"EnableSubgraph": True, "MatMulConstBOnly": True, "DefaultTensorType": 1},
    )
