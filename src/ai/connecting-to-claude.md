---
title: "Connecting to Claude: Without and With LangChain"
layout: layouts/piece.njk
section: ai
group: Agentic AI Fundamentals
sectionLabel: AI
permalink: /ai/connecting-to-claude/
date: 2026-12-15
excerpt: The same ten steps done twice, once with the raw Anthropic SDK and once with LangChain, to see exactly what the framework adds.
---

There are two common ways to call Claude from Python:

* the **Anthropic SDK** (`anthropic` package): Anthropic's own client, a thin layer over the HTTP API;
* **LangChain**: a framework that wraps the same API (and many other providers) in standard building blocks: chat models, messages, tools, and later agents and LangGraph workflows.

The running example is **Acme Bikes**, a fictional e-bike maker with plants in Lyon and Porto, a warehouse in Mâcon, and suppliers such as VoltCells (Li-ion battery cells). The questions we ask Claude are about that kind of supply chain.

To see what LangChain actually adds, every step is done **twice**:

* 🅰️ **Without LangChain**: the raw Anthropic SDK (`anthropic.Anthropic().messages.create(...)`)
* 🦜 **With LangChain**: `init_chat_model(...)` and message objects

followed by a short **What changed** note. Same model (`claude-sonnet-5-5`), same prompts.

**Steps**

1. Load the keys
2. Create a client / a model
3. A simple call
4. Reading the reply: text, tokens, model, stop reason
5. System + user messages
6. A multi-turn conversation
7. Content blocks
8. Streaming
9. Tracing in LangSmith (and how to trace the raw SDK too)
10. Summary: when to use which

## 1. Load the keys

The keys live in a `.env` file in the project root, never in the code. `python-dotenv` reads that file into environment variables. Both the Anthropic SDK and LangChain find `ANTHROPIC_API_KEY` there by name; LangSmith uses `LANGSMITH_API_KEY`, `LANGSMITH_TRACING=true` and `LANGSMITH_PROJECT=mission-graph`.

We only print *whether* each key is set, never its value.

```python
import os
from pathlib import Path
from dotenv import load_dotenv

PROJECT_ROOT = Path.cwd().parent if Path.cwd().name == "notebooks" else Path.cwd()
load_dotenv(PROJECT_ROOT / ".env")

for name in ["ANTHROPIC_API_KEY", "LANGSMITH_API_KEY", "LANGSMITH_TRACING", "LANGSMITH_PROJECT"]:
    value = os.environ.get(name)
    shown = value if name in ("LANGSMITH_TRACING", "LANGSMITH_PROJECT") else ("set" if value else "MISSING")
    print(f"{name:20} {shown}")
```

```text
ANTHROPIC_API_KEY    set
LANGSMITH_API_KEY    set
LANGSMITH_TRACING    true
LANGSMITH_PROJECT    mission-graph
```

## 2. Create a client / a model

🅰️ **Without LangChain**: you create an Anthropic **client**. The model name is passed on every call.

```python
import anthropic

MODEL = "claude-sonnet-5-5"
client = anthropic.Anthropic()      # reads ANTHROPIC_API_KEY from the environment
type(client).__name__
```

```text
'Anthropic'
```

🦜 **With LangChain**: `init_chat_model("provider:model")` returns a **chat model** object with the model baked in.

```python
from langchain.chat_models import init_chat_model

model = init_chat_model(f"anthropic:{MODEL}")
type(model).__name__
```

```text
'ChatAnthropic'
```

**What changed**

* The SDK gives you a *client for one provider*; LangChain gives you a *model object*. To use OpenAI or Gemini instead, you change only the string (`"openai:..."`), and all the code below stays the same.
* Under the hood, `ChatAnthropic` uses the same Anthropic SDK.

## 3. A simple call

🅰️ **Without LangChain**: `messages.create` needs the model, a `max_tokens` limit, and a list of message **dicts**.

```python
QUESTION = "In one sentence: what is a supply chain?"

response = client.messages.create(
    model=MODEL,
    max_tokens=1024,
    messages=[{"role": "user", "content": QUESTION}],
)
print(response.content[0].text)
```

```text
A supply chain is the network of people, organizations, resources, and activities involved in producing a product and delivering it from raw materials to the final customer.
```

🦜 **With LangChain**: `.invoke()` accepts a plain string and returns an `AIMessage`.

```python
reply = model.invoke(QUESTION)
print(reply.text)
```

```text
A supply chain is the network of people, organizations, resources, and activities involved in producing a product and delivering it to the end customer, from raw material sourcing through manufacturing, distribution, and final sale.
```

**What changed**

* A string is enough; LangChain turns it into a user message for you.
* `max_tokens` is required by the SDK; LangChain fills in a sensible default.
* Reading the answer: `response.content[0].text` (first content block) vs `reply.text` (all text, joined).

## 4. Reading the reply: tokens, model, stop reason

🅰️ **Without LangChain**: the SDK's `Message` object has Anthropic-specific fields.

```python
print("usage:   ", response.usage)
print("model:   ", response.model)
print("stopped: ", response.stop_reason)
```

```text
usage:    Usage(cache_creation=CacheCreation(ephemeral_1h_input_tokens=0, ephemeral_5m_input_tokens=0), cache_creation_input_tokens=0, cache_read_input_tokens=0, inference_geo='global', input_tokens=22, output_tokens=46, output_tokens_details=OutputTokensDetails(thinking_tokens=0), server_tool_use=None, service_tier='standard', speed='standard')
model:    claude-sonnet-5-5
stopped:  end_turn
```

🦜 **With LangChain**: the same facts, in **standard** places that look the same for every provider.

```python
print("usage:   ", reply.usage_metadata)
print("model:   ", reply.response_metadata.get("model_name"))
print("stopped: ", reply.response_metadata.get("stop_reason"))
```

```text
usage:    {'input_tokens': 22, 'output_tokens': 65, 'total_tokens': 87, 'input_token_details': {'cache_read': 0, 'cache_creation': 0, 'ephemeral_5m_input_tokens': 0, 'ephemeral_1h_input_tokens': 0}, 'output_token_details': {'reasoning': 0}}
model:    claude-sonnet-5-5
stopped:  end_turn
```

**What changed**

* `response.usage.input_tokens` → `reply.usage_metadata["input_tokens"]`, which also gives you `total_tokens`.
* Provider-specific details (model name, stop reason) move into `response_metadata`.
* The token counts of the two calls are close but rarely identical: they are two separate calls, and the answer is worded differently each time.

## 5. System + user messages

🅰️ **Without LangChain**: the system prompt is a **separate parameter**, `system=`; the conversation is a list of dicts.

```python
SYSTEM = "You are a supply-chain analyst. Answer in at most two short bullet points."
ASK = "Why is a single-source supplier a risk?"

response = client.messages.create(
    model=MODEL,
    max_tokens=1024,
    system=SYSTEM,
    messages=[{"role": "user", "content": ASK}],
)
print(response.content[0].text)
```

```text
- **Single point of failure:** If that supplier suffers a disruption (fire, bankruptcy, quality failure, natural disaster, geopolitical event), you have no backup, so production and deliveries can stop and recovery can take months because alternatives must be found, qualified, and ramped up.
- **Weak leverage:** Dependence reduces your bargaining power, exposing you to price hikes, unfavorable terms, capacity allocation to other customers, or reduced incentive for the supplier to improve quality and service.
```

🦜 **With LangChain**: the system prompt is just the first message in the list, as a `SystemMessage`.

```python
from langchain.messages import SystemMessage, HumanMessage

messages = [SystemMessage(SYSTEM), HumanMessage(ASK)]
reply = model.invoke(messages)
print(reply.text)
```

```text
- **Single point of failure:** If that supplier suffers a disruption (fire, bankruptcy, quality failure, strike, natural disaster, or geopolitical event), you have no backup and production or sales can halt quickly.
- **Weak leverage:** Dependence reduces your bargaining power, exposing you to price hikes, longer lead times, or unfavorable terms, and switching suppliers is slow and costly (qualification, tooling, contracts).
```

**What changed**

* Dicts with `"role"` keys → message **classes** (`SystemMessage`, `HumanMessage`, `AIMessage`).
* The system prompt lives *inside* the message list. LangChain moves it into Anthropic's `system=` for you (other providers want it elsewhere; that's LangChain's job now).

## 6. A multi-turn conversation

The model has no memory between calls. To continue a conversation you send **the whole history** again.

🅰️ **Without LangChain**: you append the assistant's reply as a dict, then the next user turn.

```python
FOLLOW_UP = "Give one way to reduce that risk, in one sentence."

history = [
    {"role": "user", "content": ASK},
    {"role": "assistant", "content": response.content},   # the previous reply's content blocks
    {"role": "user", "content": FOLLOW_UP},
]
response2 = client.messages.create(model=MODEL, max_tokens=1024, system=SYSTEM, messages=history)
print(response2.content[0].text)
```

```text
Qualify and maintain a second source (even for a minority share of volume) so you have a ready alternative if the primary supplier fails or raises prices.
```

🦜 **With LangChain**: the reply is already a message (`AIMessage`), so you append it as it is.

```python
messages += [reply, HumanMessage(FOLLOW_UP)]
reply2 = model.invoke(messages)
print(reply2.text)
```

```text
Qualify and maintain a second source (even for a minority share of volume) so you can shift orders quickly if the primary supplier fails.
```

**What changed**

* No converting the reply back into a dict: an `AIMessage` goes straight back into the list.
* The history is a plain Python list in both cases. Later, LangGraph will keep this list for you (as *state*), so you don't manage it by hand.

## 7. Content blocks

A reply can hold several pieces: text, thinking, tool calls. Both libraries expose them as a list of **blocks**.

🅰️ **Without LangChain**: Anthropic's own block objects (`TextBlock`, `ThinkingBlock`, `ToolUseBlock`, ...).

```python
for block in response2.content:
    print(type(block).__name__, "| type =", block.type, "|", block.text[:70])
```

```text
TextBlock | type = text | Qualify and maintain a second source (even for a minority share of vol
```

🦜 **With LangChain**: `.content_blocks` gives **standard dicts** with the same keys for every provider.

```python
for block in reply2.content_blocks:
    print(block["type"], "->", str(block.get("text", block))[:70])
```

```text
text -> Qualify and maintain a second source (even for a minority share of vol
```

**What changed**

* Provider-specific objects → standard dicts (`{"type": "text", "text": ...}`). Code that reads tool calls or reasoning works the same whether the model is Claude, GPT or Gemini.

## 8. Streaming

🅰️ **Without LangChain**: `messages.stream(...)` is a context manager; `.text_stream` yields text pieces, and `get_final_message()` gives the complete reply at the end.

```python
STREAM_Q = "Name three things that can delay a shipment of battery cells. One line each."

with client.messages.stream(model=MODEL, max_tokens=1024,
                            messages=[{"role": "user", "content": STREAM_Q}]) as stream:
    for text in stream.text_stream:
        print(text, end="", flush=True)
    final = stream.get_final_message()
print("\n\nfinal message tokens:", final.usage.input_tokens, "in,", final.usage.output_tokens, "out")
```

The text arrives in small fragments, a few characters at a time. Put back together, it reads:

```text
1. **Dangerous goods compliance issues**: Lithium cells require specific UN38.3 testing documentation, labeling, and packaging, and any errors can cause carrier rejection.
2. **Customs clearance holds**: Missing or incorrect paperwork, tariff classification disputes, or inspections can stall cells at the border.
3. **Carrier capacity restrictions**: Airlines and shipping lines limit or refuse lithium battery cargo, leading to rebooking or long waits.

final message tokens: 30 in, 166 out
```

🦜 **With LangChain**: `.stream()` yields `AIMessageChunk`s; adding them with `+` builds the full message.

```python
full = None
for chunk in model.stream(STREAM_Q):
    print(chunk.text, end="", flush=True)
    full = chunk if full is None else full + chunk
print("\n\nchunks added together ->", type(full).__name__, "| tokens:", full.usage_metadata)
```

```text
1. **Customs clearance issues**: Lithium-ion cells are regulated, so missing or incorrect paperwork can hold them at the border.
2. **Dangerous goods compliance failures**: Cells that lack proper UN38.3 test certification, labeling, or packaging can be refused by carriers.
3. **Carrier or capacity limits**: Airlines and freight carriers restrict lithium battery shipments, which can lead to bumped or rerouted cargo.

chunks added together -> AIMessageChunk | tokens: {'input_tokens': 30, 'output_tokens': 157, 'total_tokens': 187, 'input_token_details': {'cache_creation': 0, 'cache_read': 0}, 'output_token_details': {'reasoning': 0}}
```

**What changed**

* No context manager; `.stream()` has the same inputs as `.invoke()`. Every LangChain model, chain and (later) LangGraph graph has the same `.invoke()` / `.stream()` pair.
* Chunks are messages, so `chunk1 + chunk2` just works.

## 9. Tracing in LangSmith

Open [LangSmith](https://smith.langchain.com) → **Projects → `mission-graph`**.

* Every **🦜 LangChain** call above is there as a run (`ChatAnthropic`), with no extra code: `LANGSMITH_TRACING=true` is enough.
* None of the **🅰️ raw SDK** calls are there. The SDK knows nothing about LangSmith.

To trace raw SDK calls, wrap the client with `langsmith.wrappers.wrap_anthropic`. The calls stay exactly the same.

```python
from langsmith.wrappers import wrap_anthropic

traced_client = wrap_anthropic(anthropic.Anthropic())

response = traced_client.messages.create(
    model=MODEL,
    max_tokens=1024,
    system=SYSTEM,
    messages=[{"role": "user", "content": ASK}],
)
print(response.content[0].text)
```

```text
- **Single point of failure:** Any disruption at that supplier (fire, bankruptcy, strike, quality problem, natural disaster, geopolitical event) can halt your production or deliver a stockout, with no ready alternative to fill the gap.
- **Weak leverage and resilience:** Dependence reduces your bargaining power (price hikes, longer lead times, less flexibility), and qualifying a replacement supplier takes months, which prolongs any recovery.
```

For your own functions (for example a helper that calls the SDK and post-processes the result), LangSmith's `@traceable` decorator does the same job: it records the function's inputs and outputs as a run.

**What to compare in LangSmith**

1. Find the newest run, created by `wrap_anthropic` (a run named like `ChatAnthropic` or `messages.create`). Open it next to the 🦜 run from section 5: same system prompt, same question.
2. Compare the **inputs**: the raw run shows the SDK's `system=` + `messages` dicts; the LangChain run shows typed messages (System / Human).
3. Compare **tokens and latency** of the two.
4. Open the multi-turn 🦜 run from section 6: the input holds the whole conversation.
5. Check that the other 🅰️ calls (sections 3 to 8) are **not** there.

## 10. Summary: when to use which

| | 🅰️ Raw Anthropic SDK | 🦜 LangChain |
|---|---|---|
| Create | `anthropic.Anthropic()`, model on each call | `init_chat_model("anthropic:claude-sonnet-5-5")` |
| Simple call | `messages.create(model, max_tokens, messages=[{...}])` | `model.invoke("text")` |
| Answer text | `response.content[0].text` | `reply.text` |
| Tokens | `response.usage` | `reply.usage_metadata` |
| System prompt | `system=` parameter | `SystemMessage` in the list |
| History | list of dicts; reply's content appended by hand | list of messages; append the `AIMessage` |
| Content | Anthropic block objects | standard `content_blocks` dicts |
| Streaming | `with messages.stream(...) as s: s.text_stream` | `for chunk in model.stream(...)` |
| Tracing | add `wrap_anthropic` / `@traceable` | automatic |
| Switch provider | rewrite the calls | change one string |
| Newest Claude features | available first, all parameters | usually soon after, some via extra kwargs |

**Use the raw SDK** when you only ever call Claude, need a brand-new API feature the day it ships, or want the fewest moving parts (a small script, or a helper package that only talks to Claude).

**Use LangChain** when you want tools, agents and **LangGraph** workflows, provider independence, and **LangSmith** tracing.

Next in this series: structured output.
