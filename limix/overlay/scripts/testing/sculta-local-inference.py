"""Optional offline model probe for the isolated Limix Bot acceptance fixture."""

import sys

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

name = "Qwen/Qwen2.5-Coder-0.5B-Instruct"
revision = "ea3f2471cf1b1f0db85067f1ef93848e38e88c25"
torch.set_num_threads(6)
tokenizer = AutoTokenizer.from_pretrained(name, revision=revision, local_files_only=True)
model = AutoModelForCausalLM.from_pretrained(name, revision=revision, local_files_only=True, dtype=torch.float32)
messages = [
    {"role": "system", "content": "Translate the request to Sculta-Pipe. Return only one assignment. Always use the variable name part. Syntax example for a 9 by 7 by 4 mm block: part = box(9,7,4). Length, width, height are in millimeters."},
    {"role": "user", "content": sys.stdin.buffer.read().decode("utf-8")},
]
tokens = tokenizer.apply_chat_template(messages, add_generation_prompt=True, tokenize=True, return_tensors="pt", return_dict=True)
with torch.inference_mode():
    output = model.generate(**tokens, max_new_tokens=80, do_sample=False)
print(tokenizer.decode(output[0, tokens["input_ids"].shape[1]:], skip_special_tokens=True).strip())
