# Credits

## Recitation model

FastConformer-Quran by Muno459, https://huggingface.co/Muno459/fastconformer-quran

Used under the Quran-Lab No-Profit License 1.1 (NPL-1.1). The model may be used and hosted, but no profit may be made from it; a free hosted service is allowed. The weights are not in this repository. Anyone who distributes the model files must keep its LICENSE file with them.

The model is fine-tuned from NVIDIA's stt_ar_fastconformer_hybrid_large_pcd_v1.0 (CC-BY-4.0), https://huggingface.co/nvidia/stt_ar_fastconformer_hybrid_large_pcd_v1.0, and trained on Tarteel's EveryAyah (CC-BY-4.0) and other recitation datasets named on the model page.

The code in this repository that runs the model (audio features, decoding, comparison) was written for this project.

## Quran text and audio

Quran Foundation's Content API, https://api.quran.com/api/v4 (Quran.com). The Uthmani and imlaei text of every ayah and word in `data/quran_text.json` comes from it, fetched by `scripts/fetch_quran_text.py`. The tests download reciters' ayah audio through its recitations endpoint.

## Libraries

- FastAPI and Starlette (MIT)
- Pydantic (MIT)
- Uvicorn (BSD-3-Clause)
- python-multipart (Apache-2.0)
- ONNX Runtime (MIT)
- NumPy (BSD-3-Clause)
- huggingface_hub (Apache-2.0)
- HTTPX (BSD-3-Clause)
- pytest (MIT)
- FFmpeg (LGPL/GPL), called as a separate program

## Tools

Built with Claude Code (AI coding assistant) by Anthropic.
