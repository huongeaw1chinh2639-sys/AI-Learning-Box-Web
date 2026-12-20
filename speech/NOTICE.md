# Browser speech recognition

This directory includes the unmodified quantized [Xenova/whisper-tiny](https://huggingface.co/Xenova/whisper-tiny/tree/5332fcc35e32a33b86612b9a57a89be7906102b1) ONNX models and tokenizer/configuration at revision 5332fcc35e32a33b86612b9a57a89be7906102b1 (Apache 2.0, see LICENSE-transformers.txt), derived from OpenAI Whisper (LICENSE-whisper.txt).

The JavaScript and ONNX Runtime Web WASM binaries come from [Transformers.js 2.17.2](https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2/dist/) (LICENSE-transformers.txt and LICENSE-ort.txt). Model files load on demand and inference runs locally.
