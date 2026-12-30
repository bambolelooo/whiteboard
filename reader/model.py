"""TexTeller (Apache-2.0), quantized to 8 bits, behind a pipe. See build-model.py."""

import io
import json
import os

MODELS = os.environ.get("MODELS", "/models")
THREADS = int(os.environ.get("THREADS", "4"))

# From TexTeller's own preprocessing (texteller/constants.py, utils/image.py).
SIZE = 448
MEAN, STD = 0.9545467, 0.15394445
# Darker than this counts as ink when trimming the border.
INK_LEVEL = 200

START, END = 0, 2
MAX_TOKENS = 160
HEADS, HEAD_SIZE = 16, 64


def run(pipe):
    """The child process: load, then answer pictures until it is killed."""
    import numpy as np
    import onnxruntime
    from PIL import Image

    # Nothing about what people write leaves this machine.
    onnxruntime.disable_telemetry_events()
    Image.MAX_IMAGE_PIXELS = 4_000_000

    def session(name):
        options = onnxruntime.SessionOptions()
        options.intra_op_num_threads = THREADS
        return onnxruntime.InferenceSession(
            f"{MODELS}/{name}", options, providers=["CPUExecutionProvider"]
        )

    encoder = session("encoder.onnx")
    decoder = session("decoder.onnx")
    with open(f"{MODELS}/tokenizer.json", encoding="utf8") as file:
        vocabulary = json.load(file)["model"]["vocab"]
    text_of = {i: token.replace("Ġ", " ") for token, i in vocabulary.items()}
    outputs = [o.name for o in decoder.get_outputs()]
    empty = {
        i.name: np.zeros((1, HEADS, 1, HEAD_SIZE), np.float32)
        for i in decoder.get_inputs()
        if i.name.startswith("past_key_values")
    }

    def pixels(picture):
        image = Image.open(io.BytesIO(picture), formats=["PNG"]).convert("L")
        ink = image.point(lambda level: 255 if level < INK_LEVEL else 0).getbbox()
        if ink is None:
            return None
        image = image.crop(ink)
        scale = min((SIZE - 1) / min(image.size), SIZE / max(image.size))
        width, height = (max(1, int(side * scale)) for side in image.size)
        image = image.resize((width, height), Image.BICUBIC)
        padded = np.zeros((1, 1, SIZE, SIZE), np.float32)
        padded[0, 0, :height, :width] = (np.asarray(image, np.float32) / 255 - MEAN) / STD
        return padded

    def read(picture):
        image = pixels(picture)
        if image is None:
            return {"error": "Nothing to read"}
        seen = encoder.run(None, {"pixel_values": image})[0]
        past, tokens = empty, [START]
        for step in range(MAX_TOKENS):
            inputs = {
                "input_ids": np.array([tokens[-1:]]),
                "encoder_hidden_states": seen,
                "use_cache_branch": np.array([step > 0]),
                **past,
            }
            result = dict(zip(outputs, decoder.run(None, inputs)))
            token = int(result.pop("logits")[0, -1].argmax())
            if token == END:
                break
            tokens.append(token)
            # What it saw never changes, so only the first step returns that part.
            new = {
                name.replace("present", "past_key_values"): value
                for name, value in result.items()
                if step == 0 or ".decoder." in name
            }
            past = {**past, **new}
        latex = "".join(text_of.get(i, "") for i in tokens[1:]).strip()
        latex = latex.removeprefix("\\[").removesuffix("\\]").strip()
        return {"latex": latex} if latex else {"error": "Nothing to read"}

    print("model loaded", flush=True)
    while True:
        try:
            picture = pipe.recv_bytes()
        except EOFError:
            return
        try:
            pipe.send(read(picture))
        except (OSError, ValueError, Image.DecompressionBombError) as error:
            print(f"unreadable picture: {error!r}", flush=True)
            pipe.send({"error": "Unreadable picture"})
