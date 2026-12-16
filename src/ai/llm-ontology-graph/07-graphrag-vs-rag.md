---
title: "GraphRAG vs. plain RAG: does the graph earn its keep?"
layout: layouts/piece.njk
section: ai
group: LLMs, Ontologies and Knowledge Graphs
sectionLabel: AI
order: 7
permalink: /ai/llm-ontology-graph/07-graphrag-vs-rag/
date: 2026-12-16
excerpt: "We answer the same 13 questions three ways (**from the knowledge graph**, from **all documents pasted into the prompt**, and from **the most similar text passages**), grade every answer against a hand-written answer key, and see where each approach wins and fails."
---

> 💻 **Code for this experiment:** [the notebook](https://github.com/nuneskris/learnLLMOntoGraph/blob/main/notebooks/07_graphrag_vs_rag.ipynb) · [`graphrag.py`](https://github.com/nuneskris/learnLLMOntoGraph/blob/main/src/myontograph/graphrag.py) · [all helper code](https://github.com/nuneskris/learnLLMOntoGraph/tree/main/src/myontograph) · [the full project on GitHub](https://github.com/nuneskris/learnLLMOntoGraph)

### In one sentence
We answer the same 13 questions three ways (**from the knowledge graph**, from **all documents pasted into the prompt**, and from
**the most similar text passages**), grade every answer against a hand-written answer key, and see where each approach wins and fails.

### Why are we doing this?
The earlier experiments built a whole pipeline: an ontology, extraction, validation, a graph, text-to-Cypher. That's a lot of machinery.
The obvious challenge: *couldn't Claude just read the documents?* This experiment answers it with measurements instead of opinions,
on a corpus big enough to matter (22 documents instead of 2), and with questions chosen to be fair to both sides.

### Where we are in the project
```
 Hand-built → LLM drafts → LLM extracts → Validate → Load into → Ask questions    → GraphRAG vs.
 ontology     ontology     facts          the facts   Neo4j        in plain English   plain RAG
 (done)       (done)       (done)         (done)      (done)       (done)             (THIS NOTEBOOK)
```

### Who does what
| Icon | Actor | Role in this notebook |
|---|---|---|
| 🧑 | **You** | Wrote the scenario (what "really" happened) and the answer key |
| 🤖 | **Claude** | Writes the documents from the scenario, extracts facts, answers questions in all three approaches, grades answers |
| 🐍 | **Python code** (`src/myontograph/graphrag.py`) | Runs the pipeline over the corpus, splits documents into chunks, searches them, scores answers |
| 🔢 | **Embedding model** (`bge-small-en-v1.5`, local) | Turns text into vectors, for the similarity search |
| 🗄️ | **Neo4j** (a second database, port 7688) | Holds the graph built from all 22 documents |

### Words you'll meet
| Term | Meaning here |
|---|---|
| **RAG** | *Retrieval-augmented generation*: find relevant knowledge first, then let the LLM answer from it. |
| **GraphRAG** | RAG where the retrieval step is a query on a knowledge graph (the question-answering experiment). |
| **Long context** | Skip retrieval: put all the documents in the prompt. |
| **Vector RAG** | Split documents into chunks, turn each into a vector (embedding), retrieve the chunks closest to the question. |
| **Embedding** | A list of numbers representing the meaning of a text; similar texts get nearby vectors. |
| **Chunk** | A passage of a document (here about 90 words) that is indexed and retrieved on its own. |
| **Top-k** | The k best-matching chunks (here k = 5). |
| **Corpus** | The set of documents (here 22). |
| **Structured / narrative question** | Asks for facts and relationships (*which, how many*) / asks for reasons and stories (*why, what happened*). |

> 📌 **Ontology v0.3.** **Decisions applied** (from the question-answering experiment's open questions):
> derived relationships cite their sources (t2), compare against both text approaches (u3), a 22-document corpus (v2),
> structured plus narrative questions (w2).
>
> 💰 Every Claude call is cached on disk (`data/corpus/`, `data/qa/`). The whole experiment cost about **$2.40** once; re-running costs nothing.
> 🐳 Needs the second Neo4j: `docker compose up -d` starts both (`neo4j-corpus` on ports 7475/7688), so the small graph of
> the earlier experiments stays untouched. The first run downloads the embedding model (about 65 MB, to `.cache/`).

---
## Before we start — the concepts behind `graphrag.py`

| | |
|---|---|
| **What** | The ideas this experiment is built on, one at a time, each with the step where you'll see it. |
| **Who** | 🐍 Small offline examples (🔢 the embedding model for Concept 3). No Claude, no Neo4j. |
| **Why** | The steps run a comparison. These concepts explain what is being compared, and how to compare LLM systems fairly: useful far beyond graphs. |
| **In → Out** | the concepts → small examples |

| # | Concept | In one line | Seen in |
|---|---|---|---|
| 1 | Three ways to give an LLM knowledge | Query a graph, paste everything, or retrieve similar passages. | Steps 8–10 |
| 2 | A test set with known truth | Write the truth first, then generate documents from it. | Steps 2, 3, 7 |
| 3 | Embeddings and similarity | Meaning as a vector; "related" as a small angle. | Step 10 |
| 4 | Chunking, with a header on every chunk | A passage retrieved alone must still say where and when it's from. | Step 10 |
| 5 | Retrieval is ranking: finding vs. collecting | Top-k finds *a* passage; it can't promise *all* of them. | Steps 10, 12 |
| 6 | Extraction at scale: one entity list for all documents | Each document sees the entities already found. | Step 4 |
| 7 | Conflicts at scale: a policy, not a person | "The newest document wins", applied automatically and logged. | Step 5 |
| 8 | Provenance for derived facts | A computed relationship inherits the sources it was computed from. | Step 6 |
| 9 | A fair comparison | Same questions, same answer key, same judge, a mix of question types. | Steps 7, 11 |
| 10 | Cost and scale | What each approach sends to the LLM, and how that grows with the corpus. | Step 13 |

### Concept 1 — Three ways to give an LLM knowledge

An LLM doesn't know Acme's documents. Something must put the relevant knowledge into the prompt:

| | **A. GraphRAG** | **B. Long context** | **C. Vector RAG** |
|---|---|---|---|
| Before any question | extract facts, validate, load a graph (the earlier experiments) | nothing | split into chunks, embed them |
| Per question | LLM writes a query → database returns rows → LLM answers | paste **all** documents + question | find the k most similar chunks → paste them + question |
| What the LLM reads | rows (facts) | everything | a few passages |
| Natural strength | counting, joining, multi-hop, "all X that…" | anything that's in the text | finding *the* passage about something |
| Natural weakness | anything the ontology doesn't model | cost and limits as the corpus grows | questions whose answer is spread over many passages |

```
A  question ─► 🤖 Cypher ─► 🗄️ graph ─► rows ──────────────┐
B  question ─► (all 22 documents) ─────────────────────────┼─► 🤖 answer
C  question ─► 🔢 embed ─► nearest 5 chunks ───────────────┘
```

### Concept 2 — A test set with known truth

To grade answers you need to know the right answer. If the answer key came from one of the pipelines (say, reference queries on the graph,
as in the question-answering experiment), that pipeline would be graded against itself. So the order is reversed:

1. 🧑 write a **scenario**: what "really" happened, event by event, with exact facts (`data/corpus/scenario.json`);
2. 🤖 let Claude write **realistic documents** from it: emails, memos, reports;
3. 🧑 write the **answer key** from the scenario, not from any document or pipeline (`data/corpus/answer_key.json`).

A generated document can drop or add facts, so each one is **fact-checked**: every brief lists strings that must appear
(identifiers, numbers, dates). Here's the check on a sloppy version of a document:

```python
from myontograph import graphrag as gr

scenario = gr.load_scenario()
brief = next(b for b in scenario["documents"] if b["id"] == "voltcells_sh1080")
print("Facts in the brief:", *brief["facts"], sep="\n   ")
sloppy = "Hi Acme, we shipped SH-1080 from Poznań yesterday with 25 000 cells. It's on its way to Lyon."
print("\nMust include:", brief["must_include"])
print("Missing from the sloppy text:", gr.missing_facts(sloppy, brief))
```

```text
Facts in the brief:
   Shipment SH-1080 left the VoltCells warehouse in Poznań on 22 June 2026, carrying 25,000 CL-21700 cells to the Acme plant in Lyon; its status is in transit.

Must include: ['SH-1080', '25,000', 'Poznań', '22 June 2026', 'in transit']
Missing from the sloppy text: ['22 June 2026', 'in transit']
```

> **What you just saw:** "25 000" counts as `25,000` (numbers are compared without separators), but the date and the status are missing,
so this text would be rejected. The check only catches **missing** facts; facts Claude *adds* are caught by reading (the writer is told not to add any).

### Concept 3 — Embeddings and similarity

An **embedding model** turns a text into a vector (here 384 numbers) so that texts with similar meaning get similar vectors.
**Cosine similarity** (1 = same direction, 0 = unrelated) then measures relatedness, without any shared words being needed.

```python
import warnings
warnings.filterwarnings("ignore", message="IProgress not found")   # a harmless progress-bar notice
import numpy as np
from fastembed import TextEmbedding

model = TextEmbedding(gr.EMBED_MODEL, cache_dir=str(gr.EMBED_DIR))
texts = ["VoltCells supplies the 21700 battery cells.",
         "Which company provides our Li-ion cells?",
         "Shipment SH-1042 was held at the German border.",
         "The weather in Lyon was sunny."]
v = np.array(list(model.embed(texts)))
v = v / np.linalg.norm(v, axis=1, keepdims=True)
print(f"each text -> a vector of {v.shape[1]} numbers\n")
sim = v @ v.T
for i, t in enumerate(texts):
    print(f"{t[:48]:<50}", "  ".join(f"{s:.2f}" for s in sim[i]))
```

```text
each text -> a vector of 384 numbers

VoltCells supplies the 21700 battery cells.        1.00  0.70  0.49  0.40
Which company provides our Li-ion cells?           0.70  1.00  0.42  0.31
Shipment SH-1042 was held at the German border.    0.49  0.42  1.00  0.52
The weather in Lyon was sunny.                     0.40  0.31  0.52  1.00
```

> **What you just saw:** The question *"Which company provides our Li-ion cells?"* is closest to the VoltCells sentence (no word in common
except "cells"), and far from the weather. That is what vector search exploits. Note what similarity is **not**: it doesn't know that
VoltCells is *the only* supplier, or count anything. It measures *aboutness*.

### Concept 4 — Chunking, with a header on every chunk

Whole documents are too coarse to retrieve (one email may cover three topics), so they're split into **chunks** of whole paragraphs,
about 90 words each. A chunk retrieved on its own loses its context: *"Its status is now delayed"*… which shipment? Which date?
So each chunk starts with a short **header**: document id, date and sender. (This is often called *contextual chunk headers*.)

```python
corpus = gr.load_corpus(scenario)
chunks = gr.chunk_corpus(corpus)
print(f"{len(corpus)} documents -> {len(chunks)} chunks\n")
print(next(c for c in chunks if c["doc"] == "nordcell_sh1085")["text"])
```

```text
22 documents -> 64 chunks

[nordcell_sh1085 | 3 June 2026 | Nordcell AB logistics, Västerås]
Subject: Shipment SH-1085 – delay notice
Dear Acme Bikes purchasing team,
I am writing with an update on shipment SH-1085, our first Nordcell shipment to Acme Bikes.
SH-1085 left the Nordcell warehouse in Västerås today, 3 June 2026. It is carrying 10,000 CL-21700 cells bound for your plant in Porto. Unfortunately, its status is now delayed.
```

> **What you just saw:** Without the first line, this passage wouldn't say who wrote it or when, and *"today"* or *"this shipment"*
would be ambiguous. The header costs a few words per chunk and lets the answerer reason about time and source.

### Concept 5 — Retrieval is ranking: finding vs. collecting

Vector search returns the **k most similar** chunks, ranked. That works for **finding** (*"why was SH-1042 delayed?"*: one passage holds the answer).
It's weak for **collecting** (*"which suppliers provide parts for the E-Bike X1?"*): the answer is spread over many documents, the passages
that mention the bike may not mention suppliers, and nothing guarantees that *all* relevant passages make the top 5.
A database query has no such limit: `MATCH … RETURN` returns **every** match. You'll see both behaviours in Steps 10 and 12.

### Concept 6 — Extraction at scale: one entity list for all documents

With 22 documents, the same thing is mentioned many times: *"VoltCells Ltd"*, *"VoltCells Sp. z o.o."*, *"our cell supplier"*.
If each document were extracted alone, each would invent its own ids and the graph would hold many VoltCells.
So documents are extracted **in time order**, and each extraction receives the **entities found so far** with their ids
(the same `known_entities` mechanism as the extraction experiment, now for the whole corpus). The list grows as new things appear.

### Concept 7 — Conflicts at scale: a policy, not a person

In the validation experiment, a person decided each conflict. With many documents, facts change over time
(SH-1042 was *in transit*, then *delayed*, then *delivered*) and a person can't review every one. So a **policy** decides:
**the most recent document wins** (an undated document counts as the oldest). Every decision is logged with its reason, and anything
a policy can't fix (wrong type, wrong datatype) is **quarantined**: removed from the graph but kept for a human.

```python
toy = [{"entity": "sh_1042", "property": "status", "values": [
        {"value": "in transit", "sources": [{"document": "story"}]},
        {"value": "delayed",    "sources": [{"document": "email"}]},
        {"value": "delivered",  "sources": [{"document": "customs_release"}]}]}]
decisions, notes = gr.resolve_by_recency(toy, gr.document_dates(scenario))
print(decisions)
print(notes[0])
```

```text
{('sh_1042', 'status'): 'delivered'}
sh_1042.status: keep 'delivered' (customs_release, newest)  over  'delayed' (email), 'in transit' (story)
```

> **What you just saw:** The policy keeps `delivered` because the goods-receipt note of 27 March is the newest. It's a good default for
*states* (a status, a current price). It would be wrong for facts that are true *at different times*; that's why lead times are modelled
as dated agreement versions (`validFrom`, decision h) instead of one value that gets overwritten.

### Concept 8 — Provenance for derived facts

`SUPPLIES` is **derived**: it's computed from `HAS_AGREEMENT` + `COVERS_PART` (the property chain). In the question-answering experiment,
derived relationships had no `sources`, so answers like *"VoltCells supplies the cells"* couldn't cite a document. Decision t fixes this:
a derived relationship **inherits** the sources and evidence of the relationships it was computed from.

```python
from myontograph import graphdb as gdb
from myontograph.ontology import load_ontology

onto = load_ontology()
print(gdb.derived_cypher("supplies", onto.properties["supplies"].chain, with_sources=True))
```

```text
MATCH (x)-[r1:HAS_AGREEMENT]->(n1)-[r2:COVERS_PART]->(y)
WITH x, y, collect(DISTINCT n1.id) AS via,
     reduce(acc = [], l IN collect(r1.sources) + collect(r2.sources) | acc + coalesce(l, [])) AS s,
     reduce(acc = [], l IN collect(r1.evidence) + collect(r2.evidence) | acc + coalesce(l, [])) AS e
MERGE (x)-[r:SUPPLIES]->(y)
SET r.derived = true, r.via = via, r.rule = 'hasAgreement o coversPart',
    r.sources = [i IN range(0, size(s) - 1) WHERE NOT s[i] IN s[0..i] | s[i]],
    r.evidence = [i IN range(0, size(e) - 1) WHERE NOT e[i] IN e[0..i] | e[i]]
RETURN count(r) AS created
```

> **What you just saw:** The same rule as before (`MATCH` the chain, `MERGE` the derived relationship), plus two lines that collect the
`sources` and `evidence` of every relationship along the chain and keep each value once. **Provenance is part of the derivation rule.**

### Concept 9 — A fair comparison

Comparing AI systems is easy to get wrong. The rules used here:

| Rule | How | Why |
|---|---|---|
| Same questions | 13 questions for every approach | otherwise you compare question difficulty |
| An independent answer key | written from the scenario (Concept 2) | no approach is graded against itself |
| The same grader | one judge prompt, one rubric | differences come from the answers, not the grading |
| Two scores | **mention recall** (are the key's must-mention words in the answer?) and an **LLM judge** (does it state the key's facts?) | recall is objective but literal; the judge understands wording but is an LLM (the question-answering experiment, Step 10) |
| A mix of question types | 8 **structured** (the competency questions), 4 **narrative**, 1 **hybrid** | each approach has natural strengths; a fair test includes both kinds |
| Same model, same "today" | `claude-opus-5-5`, today = 30 June 2026 | time-dependent questions mean the same thing for everyone |

### Concept 10 — Cost and scale

What each approach sends to the LLM **per question**:

| Approach | Prompt contains | Grows with the corpus? |
|---|---|---|
| A. GraphRAG | the schema (+ a list of names) and the question; then the rows | slowly: only the name list grows |
| B. Long context | **every document** | **linearly**: double the documents, double the prompt |
| C. Vector RAG | k chunks | no: always k chunks |

At 22 documents (about 4,400 words) everything fits easily, so B is cheap. At thousands of documents it stops fitting, or costs dollars
per question. Step 13 measures the prompt sizes. *(Price of `claude-opus-5-5`: $4 per million input tokens, $20 per million output tokens;
a token is about ¾ of a word.)*

Now, the steps.

---
## Step 1 — Set up: the ontology, the scenario, and the corpus database

| | |
|---|---|
| **What** | Load ontology v0.3 and the scenario, and connect to the **second** Neo4j database (port 7688). |
| **Who** | 🐍 Python, 🗄️ Neo4j |
| **Why** | The corpus graph must not overwrite the small graph that the Neo4j and question-answering experiments use. |
| **In → Out** | files → `onto`, `scenario`, `driver` |

```python
import json

AS_OF = scenario["as_of"]                      # "today" for every approach
driver = gdb.connect(gdb.CORPUS_URI_DEFAULT)   # bolt://localhost:7688 (docker compose service: neo4j-corpus)
print("Today is", AS_OF)
print(gdb.run(driver, "CALL dbms.components() YIELD name, versions RETURN name, versions"))
```

```text
Today is 2026-06-30
[{'name': 'Neo4j Kernel', 'versions': ['5.26.34']}]
```

---
## Step 2 — The scenario: what really happened

| | |
|---|---|
| **What** | Look at the ground truth: one brief per document, March to June 2026. |
| **Who** | 🧑 written by hand; 🐍 printed |
| **Why** | Everything else is measured against this: the documents are generated from it, the answer key is written from it. |
| **In → Out** | `scenario.json` → a timeline |

```python
for b in scenario["documents"]:
    facts = len(b.get("facts", [])) if not b.get("file") else "-"
    print(f"{b['date'] or 'undated':<11} {b['id']:<22} {b['kind']:<34} facts: {facts}")
```

```text
undated     story                  company overview                   facts: -
2026-03-20  email                  supplier email                     facts: -
2026-03-25  ferro_leadtime         supplier email                     facts: 2
2026-03-27  customs_release        goods-receipt note (internal email) facts: 3
2026-04-02  sh1051_delivered       goods-receipt email                facts: 1
2026-04-03  meeting_second_source  meeting notes                      facts: 2
2026-04-08  circuitra_sh1060       supplier email                     facts: 2
2026-04-10  rhone_freight          carrier email                      facts: 0
2026-04-14  nordcell_agreement     purchasing memo                    facts: 2
2026-04-17  lyon_weekly_apr        plant weekly report                facts: 2
2026-04-20  cargo_k3_launch        press release                      facts: 2
2026-04-28  driveco_sh1070         supplier email                     facts: 2
2026-05-12  alu_tech_sh1075        supplier email                     facts: 2
2026-05-18  velo_complaint         customer email                     facts: 0
2026-05-20  porto_weekly_may       plant weekly report                facts: 2
2026-06-01  krakow_warehouse       internal announcement              facts: 2
2026-06-03  nordcell_sh1085        supplier email                     facts: 1
2026-06-10  driveco_leadtime       supplier email                     facts: 1
2026-06-15  circuitra_leadtime     supplier email                     facts: 1
2026-06-20  ferro_quality          supplier email                     facts: 0
2026-06-22  voltcells_sh1080       supplier email                     facts: 1
2026-06-26  q2_review              quarterly review summary           facts: 0
```

> **What you just saw:** 2 existing documents (the overview and VoltCells' email) plus 20 new events: a second cell supplier (Nordcell),
lead-time changes (some already in force, one only from 1 July), new shipments and their deliveries, a new product (Cargo K3), a new
warehouse in Kraków, a quality problem, a customer complaint. Some briefs have **no facts** at all, only *context* (`rhone_freight`,
`velo_complaint`, `ferro_quality`): they carry information the ontology can't hold (prices, complaints, reasons). Those are there on purpose.

---
## Step 3 — Claude writes the documents

| | |
|---|---|
| **What** | Generate one realistic document per brief, then fact-check each against its must-include list. |
| **Who** | 🤖 Claude writes (low effort, cached in `data/corpus/documents/`); 🐍 checks |
| **Why** | Realistic text: facts are stated in different words, mixed with greetings, reasons and noise, as in real email. |
| **In → Out** | 20 briefs → 20 documents |

```python
written = {}
for b in scenario["documents"]:
    if not b.get("file"):
        written[b["id"]], _ = gr.generate_document(b)
problems = {d: gr.missing_facts(t, next(b for b in scenario["documents"] if b["id"] == d)) for d, t in written.items()}
print(f"{len(written)} documents written, {sum(len(t.split()) for t in written.values())} words; "
      f"missing facts: {({d: m for d, m in problems.items() if m}) or 'none'}\n")
print(written["lyon_weekly_apr"])
```

```text
20 documents written, 3915 words; missing facts: none

Document: lyon_weekly_apr
Date: 17 April 2026
Type: plant weekly report
From: Acme plant in Lyon
To: Acme Bikes operations

Subject: Lyon Plant Weekly Report – Week ending 17 April 2026

Hello team,

Here is this week's update from the Lyon plant.

Inbound shipments
Shipment SH-1060 arrived at the Lyon plant on 15 April 2026. It carried 3,000 BMS-12 boards from Circuitra, and its status is now delivered. At incoming inspection, 2% of the BMS-12 boards (60 boards) failed the electrical test. We have sent those boards back to Circuitra.

Production
Production of the E-Bike X1 is back to normal after the two-day stop in March. The line is running steadily, and we have no open issues to report this week.

Inventory
The Lyon plant continues to keep buffer stock of CL-21700 cells and HM-250 hub motors. This buffer helps protect the line against supply disruptions.

Please contact me if you need more detail on the returned boards or the inspection results.

Best regards,
Claire
Lyon Plant
```

> **What you just saw:** Every document contains its required facts. The Lyon weekly report mixes a **fact the ontology can hold**
(SH-1060 delivered, buffer stock) with **facts it can't** (60 boards failed inspection; production back to normal). That mix is what
makes the comparison interesting.

---
## Step 4 — Extract the facts from all 22 documents

| | |
|---|---|
| **What** | Run ontology-guided extraction on each document in time order, passing the entities found so far. |
| **Who** | 🤖 Claude extracts (high effort; cached); 🐍 keeps the growing entity list |
| **Why** | One shared entity list keeps the graph from holding five versions of VoltCells (Concept 6). |
| **In → Out** | 22 documents → 22 extractions |

```python
extractions = gr.extract_corpus(corpus, onto)
seen = set()
for d, r in extractions.items():
    ids = {e.id for e in r.entities}
    new = ids - seen
    seen |= ids
    print(f"{d:<22} {len(r.entities):>3} entities ({len(new):>2} new)  {len(r.relations):>3} relations  {len(r.attributes):>3} attributes")
print(f"\n{len(seen)} distinct entities in total")
```

```text
story                   43 entities (43 new)   49 relations   17 attributes
email                   11 entities ( 4 new)   13 relations   10 attributes
ferro_leadtime           7 entities ( 1 new)    6 relations    3 attributes
customs_release          6 entities ( 0 new)    4 relations    2 attributes
sh1051_delivered         8 entities ( 0 new)    7 relations    2 attributes
meeting_second_source    7 entities ( 3 new)    3 relations    3 attributes
circuitra_sh1060         9 entities ( 2 new)    7 relations    4 attributes
rhone_freight            3 entities ( 1 new)    1 relations    0 attributes
nordcell_agreement       8 entities ( 2 new)    6 relations    2 attributes
lyon_weekly_apr          9 entities ( 0 new)    7 relations    2 attributes
cargo_k3_launch          6 entities ( 1 new)    5 relations    2 attributes
driveco_sh1070           9 entities ( 2 new)    6 relations    5 attributes
alu_tech_sh1075          8 entities ( 2 new)    7 relations    4 attributes
velo_complaint           3 entities ( 0 new)    0 relations    0 attributes
porto_weekly_may         6 entities ( 0 new)    4 relations    2 attributes
krakow_warehouse         5 entities ( 2 new)    4 relations    1 attributes
nordcell_sh1085          9 entities ( 2 new)    7 relations    5 attributes
driveco_leadtime         5 entities ( 1 new)    2 relations    3 attributes
circuitra_leadtime       7 entities ( 2 new)    4 relations    3 attributes
ferro_quality            3 entities ( 0 new)    0 relations    0 attributes
voltcells_sh1080         8 entities ( 1 new)    7 relations    5 attributes
q2_review               10 entities ( 0 new)    4 relations    0 attributes

69 distinct entities in total
```

> **What you just saw:** Most documents introduce only **0–3 new** entities: the rest are reused ids (VoltCells, the Lyon plant, the cell part).
That's entity resolution working through the `known_entities` list. Documents with no ontology facts (`rhone_freight`, `velo_complaint`,
`ferro_quality`) yield almost nothing: what they say simply has no place in the ontology.

---
## Step 5 — Validate, and resolve conflicts with a policy

| | |
|---|---|
| **What** | Merge the 22 extractions, validate with the SHACL shapes from the ontology, let the *newest document wins* policy settle conflicts, quarantine anything else, validate again. |
| **Who** | 🐍 SHACL validation (the validation experiment) + the policy |
| **Why** | At this scale a person can't decide every conflict (Concept 7), but every decision must stay visible. |
| **In → Out** | 22 extractions → one valid graph + a decision log |

```python
from myontograph import extraction, validation

graphs, mech = [], []
for d, r in extractions.items():
    g, p = extraction.to_graph(r, onto)
    graphs.append(g); mech += [f"{d}: {x}" for x in p]
merged = extraction.merge(graphs)
shapes = validation.shapes_from_ontology(onto)
ok, violations = validation.validate(merged, onto, shapes)
print(f"{len(merged)} triples, {len(mech)} mechanical problems. Valid? {ok}")
validation.print_violations(violations)

prov = validation.provenance_index(extractions, onto)
decisions, notes = gr.resolve_by_recency(validation.conflicts(merged, violations, prov), gr.document_dates(scenario))
print("\nDecisions by policy:", *notes, sep="\n   ")
final, quarantined = gr.quarantine(validation.apply_decisions(merged, decisions), violations)
ok, violations = validation.validate(final, onto, shapes)
print(f"\nAfter the policy: valid? {ok}. Quarantined for a human: {quarantined or 'nothing'}")
gr.save_validated(final, prov)
```

```text
300 triples, 0 mechanical problems. Valid? False
  ✗ [too many values ] sh_1042.status  →  'status' may have only one value
  ✗ [too many values ] sh_1060.status  →  'status' may have only one value
  ✗ [too many values ] sh_1075.status  →  'status' may have only one value

Decisions by policy:
   sh_1042.status: keep 'delivered' (customs_release, newest)  over  'delayed' (email), 'in transit' (story)
   sh_1060.status: keep 'delivered' (lyon_weekly_apr, newest)  over  'in transit' (circuitra_sh1060)
   sh_1075.status: keep 'delivered' (porto_weekly_may, newest)  over  'in transit' (alu_tech_sh1075)

After the policy: valid? True. Quarantined for a human: nothing
```

> **What you just saw:** Only **three** conflicts in 22 documents, all shipment statuses that changed over time, each settled by the newest
document (e.g. SH-1042: *in transit* in the overview, *delayed* in the 20 March email, *delivered* on 27 March). **No lead-time conflicts:**
every change of terms was extracted as a **new dated agreement** (decision h), so nothing true was overwritten. Nothing needed quarantine.

---
## Step 6 — Load the graph, with sources on derived relationships

| | |
|---|---|
| **What** | Load the validated graph into the corpus database (only if it changed), derive `SUPPLIES` with inherited sources (decision t), and check them. |
| **Who** | 🐍 the Neo4j mapping from the Neo4j experiment; 🗄️ Neo4j |
| **Why** | So answers based on derived facts can cite documents (Concept 8). |
| **In → Out** | valid graph → Neo4j |

```python
nodes, rels = gr.load_validated(onto)
print(f"{len(nodes)} nodes, {len(rels)} relationships:", gr.load_if_changed(driver, onto, nodes, rels), "\n")
for r in gdb.run(driver, """MATCH (s:Supplier)-[r:SUPPLIES]->(p:Part)
                            RETURN s.name AS supplier, p.name AS part, r.via AS agreements, r.sources AS sources
                            ORDER BY supplier, part"""):
    print(f"{r['supplier']:<22} SUPPLIES {r['part']:<34} via {r['agreements']}\n{'':<32}sources: {r['sources']}")
```

```text
69 nodes, 106 relationships: unchanged: the database already holds exactly this graph, so nothing was rewritten 

Alu Tech               SUPPLIES aluminium frame FR-AL7             via ['ag_alutech_frames']
                                sources: ['story']
Circuitra              SUPPLIES battery management board BMS-12    via ['ag_circuitra_bms_2026_06', 'ag_circuitra_bms']
                                sources: ['circuitra_leadtime', 'story']
DriveCo                SUPPLIES hub motor HM-250                   via ['ag_driveco_motors_2026_07', 'ag_driveco_motors']
                                sources: ['driveco_leadtime', 'q2_review', 'story']
Ferro Frames           SUPPLIES aluminium frame FR-AL7             via ['ag_ferro_frames', 'ag_ferro_frames_2026_05']
                                sources: ['ferro_leadtime', 'story']
Nordcell AB            SUPPLIES Li-ion cell 21700                  via ['ag_nordcell_cells']
                                sources: ['nordcell_agreement', 'q2_review']
VoltCells Sp. z o.o.   SUPPLIES Li-ion cell 21700                  via ['ag_voltcells_cells_2026_04', 'ag_voltcells_cells']
                                sources: ['email', 'meeting_second_source', 'story']
```

> **What you just saw:** Six derived `SUPPLIES` relationships, each now with **sources**. Several have more than one agreement in `via`:
the dated versions (e.g. VoltCells' 21-day and 28-day agreements). `load_if_changed` compares the database with the validated graph first
and rewrites only if they differ: rebuilding can change the order in which Neo4j returns rows, and with it the prompts (and cached answers)
downstream (the question-answering experiment, Step 10).

---
## Step 7 — The exam: 13 questions and the answer key

| | |
|---|---|
| **What** | Read the questions and the hand-written answers (true on 30 June 2026). |
| **Who** | 🧑 written from the scenario |
| **Why** | The yardstick for all three approaches (Concepts 2 and 9). |
| **In → Out** | `answer_key.json` → 13 questions |

```python
key = gr.load_answer_key()
for k in key:
    print(f"{k['id']:<4} [{k['type']:<10}] {k['question']}\n     key: {k['answer'][:150]}{'…' if len(k['answer']) > 150 else ''}")
```

```text
CQ1  [structured] Which suppliers provide parts used, directly or indirectly, in the E-Bike X1?
     key: Six suppliers: VoltCells (21700 cells), Nordcell (21700 cells, since May 2026), Circuitra (BMS-12 board), Ferro Frames and Alu Tech (FR-AL7 frame), an…
CQ2  [structured] Which products are at risk if VoltCells stops delivering?
     key: All three products contain VoltCells' 21700 cells through their battery packs: the E-Bike X1, the City C2 and the Cargo K3. (Nordcell is a second sour…
CQ3  [structured] What is the lead time of each part in the E-Bike X1, and which is the longest?
     key: As of 30 June 2026: hub motor HM-250 60 days (DriveCo; 75 days only from 1 July); frame FR-AL7 42 days from Ferro Frames (since 1 May) and 28 days fro…
CQ4  [structured] Which parts have only one supplier (single-source risk)?
     key: The HM-250 hub motor (DriveCo) and the BMS-12 board (Circuitra). The cells (VoltCells, Nordcell) and the FR-AL7 frame (Ferro Frames, Alu Tech) have tw…
CQ5  [structured] Which warehouses store Li-ion cells, and in which city are they?
     key: Three: the VoltCells warehouse in Wrocław, the VoltCells warehouse in Poznań, and the Nordcell warehouse in Västerås. (The Lyon plant also keeps cells…
CQ6  [structured] Which shipments are in transit to the Lyon plant, and what do they carry?
     key: Two: SH-1070 (1,200 HM-250 hub motors from DriveCo's plant in Shenzhen, shipped 28 April) and SH-1080 (25,000 CL-21700 cells from VoltCells' warehouse…
CQ7  [structured] Which facilities does Acme Bikes operate, and in which countries?
     key: Four: the plant in Lyon (France), the plant in Porto (Portugal), the central warehouse in Mâcon (France) and the warehouse in Kraków (Poland, opened 1…
CQ8  [structured] Which shipments left a facility in Poland in March 2026?
     key: Two: SH-1042 (from the VoltCells warehouse in Wrocław, 3 March) and SH-1051 (from the VoltCells warehouse in Poznań, 18 March).
N1   [narrative ] Why was shipment SH-1042 delayed, and when did it reach the Lyon plant?
     key: German customs held it at the border because the dangerous-goods declaration for the lithium cells was incomplete. It was released on 25 March and arr…
N2   [narrative ] Why did Acme decide to add a second supplier for the 21700 cells, and who was chosen?
     key: VoltCells was the only source; the customs hold of SH-1042 stopped the Lyon line for two days; and VoltCells raised its lead time from 21 to 28 days b…
N3   [narrative ] What quality problems with parts were reported between April and June 2026?
     key: At the Lyon plant's incoming inspection in April, 2% of the BMS-12 boards from shipment SH-1060 (60 boards) failed the electrical test and were sent b…
N4   [narrative ] What did Velo Distribution complain about?
     key: That E-Bike X1 deliveries to bike shops were about two weeks late in April and May 2026, which made three bike shops cancel their orders; Velo asked f…
N5   [hybrid    ] How has the lead time for the 21700 cells changed in 2026, and why?
     key: VoltCells raised it from 21 to 28 days from 1 April 2026 because of raw-material shortages. Since 1 May 2026 Nordcell is a second source with a 35-day…
```

> **What you just saw:** The 8 competency questions now have **different answers** than in the question-answering experiment: six suppliers
instead of five, three products at risk (the Cargo K3), cells no longer single-sourced, SH-1042 no longer in transit. Several depend on
**time** (CQ3: DriveCo's 75 days apply only from tomorrow). The 5 new questions ask *why* and *what happened*.

---
## Step 8 — Approach A: GraphRAG

| | |
|---|---|
| **What** | Ask each question through the pipeline of the question-answering experiment, on the corpus graph. |
| **Who** | 🤖 Claude writes Cypher → 🔒 → 🗄️ Neo4j → 🤖 Claude answers from the rows |
| **Why** | The approach the whole project builds towards. |
| **In → Out** | 13 questions → 13 answers |

```python
from myontograph import qa

docs_about = {b["id"]: f"{b['kind']}, {b['date'] or 'undated'}" for b in scenario["documents"]}
schema = qa.schema_for_llm(onto, driver, derived_sources=True, documents=docs_about)
answers = {"graph": {}, "documents": {}, "vector": {}}
prompts = {"graph": {}, "documents": {}, "vector": {}}
for k in key:
    t = qa.ask(k["question"], onto, driver, schema, AS_OF)
    answers["graph"][k["id"]] = t["answer"]["answer"]
    prompts["graph"][k["id"]] = (len(qa.CYPHER_SYSTEM) + len(qa.cypher_prompt(k["question"], schema))
                                 + len(qa.ANSWER_SYSTEM) + len(json.dumps(t["rows"], ensure_ascii=False)) + len(t["attempts"][-1]["cypher"]))
    retry = "  (after 1 retry)" if len(t["attempts"]) > 1 else ""
    print(f"{k['id']:<4} {answers['graph'][k['id']][:160]}{retry}")
```

```text
CQ1  Six suppliers provide parts used in the E-Bike X1: Alu Tech (aluminium frame FR-AL7; story), Ferro Frames (aluminium frame FR-AL7; ferro_leadtime, story), Circu  (after 1 retry)
CQ2  Three products use the Li-ion cell 21700 that VoltCells supplies: Cargo K3, City C2 and E-Bike X1. The risk is mitigated because none of them is single-sourced.  (after 1 retry)
CQ3  Lead times for E-Bike X1 parts, by supplier: hub motor HM-250 is 60 days from DriveCo (driveco_leadtime, story). The aluminium frame FR-AL7 is 42 days from Ferr
CQ4  Two parts are single-sourced: the battery management board BMS-12, supplied only by Circuitra (sources: circuitra_leadtime, story), and the hub motor HM-250, su
CQ5  Three warehouses store Li-ion cell 21700: the Nordcell warehouse in Västerås (source: nordcell_agreement), the VoltCells warehouse in Poznań (source: email), an
CQ6  Two shipments are in transit to the Acme plant in Lyon. SH-1070 carries 1,200 hub motors HM-250 from the DriveCo plant in Shenzhen and shipped on 2026-04-28 (so
CQ7  Acme Bikes operates four facilities: in France, the Acme plant in Lyon (sources: lyon_weekly_apr, story, voltcells_sh1080) and the Acme central warehouse in Mâc
CQ8  Two shipments left Polish facilities in March 2026: (1) SH-1042 on 2026-03-03 from the VoltCells warehouse in Wrocław to the Acme plant in Lyon, carrying 20,000
N1   The results do not say why SH-1042 was delayed; no delay cause is recorded in the graph. What they do show: SH-1042 carried 20,000 Li-ion 21700 cells and left t
N2   The results suggest Acme added a second source because VoltCells Sp. z o.o. was its only supplier of the 21700 cells and raised its lead time from 21 to 28 days
N3   The graph contains no answer: the query found no parts with quality-related issues (such as defects, cracks, rejects or returns) reported in the April–June 2026  (after 1 retry)
N4   The graph contains no answer: the query returned no results for anything sourced from a Velo Distribution complaint, so there is no recorded information about w
N5   VoltCells Sp. z o.o. raised the lead time for the Li-ion cell 21700 from 21 to 28 days, effective 1 April 2026 (sources: email, meeting_second_source, story). A
```

> **What you just saw:** The structured questions get precise answers, with sources (now including the derived `SUPPLIES` facts).
The narrative questions get partial answers at best: the graph knows SH-1042 was *delivered*, not *why* it was late.
Three questions needed the one retry (decision s): the first query failed in Neo4j and Claude fixed it from the error message.

---
## Step 9 — Approach B: all documents in the prompt

| | |
|---|---|
| **What** | Paste all 22 documents (about 4,400 words) into the prompt with each question. |
| **Who** | 🤖 Claude reads everything and answers |
| **Why** | The simplest possible baseline: no extraction, no database, no retrieval. |
| **In → Out** | 13 questions + 22 documents → 13 answers |

```python
for k in key:
    a, _, prompt = gr.answer_from_documents(k["question"], corpus, AS_OF)
    answers["documents"][k["id"]] = a.answer
    prompts["documents"][k["id"]] = len(prompt) + len(gr.TEXT_SYSTEM)
    print(f"{k['id']:<4} {a.answer[:160]}")
```

```text
CQ1  The E-Bike X1 is built from a BP-500 battery pack (made of CL-21700 cells and a BMS-12 board), an FR-AL7 frame and an HM-250 hub motor. Today these parts come f
CQ2  VoltCells supplies the CL-21700 cells, which go into both battery packs. The products at risk are the E-Bike X1 (BP-500, Lyon), the City C2 (BP-300, Porto) and 
CQ3  As of today, the E-Bike X1 part lead times are:
- Hub motor HM-250 (DriveCo): 60 days, rising to 75 days from 1 July 2026 (tomorrow).
- Frame FR-AL7: 42 days fr
CQ4  As of today, two purchased parts have only one supplier: the HM-250 hub motor, sourced only from DriveCo in Shenzhen, and the BMS-12 battery management board, s
CQ5  Three warehouses store CL-21700 Li-ion cells: VoltCells' warehouse in Wrocław, Poland; VoltCells' second warehouse in Poznań, Poland (opened March 2026, now als
CQ6  Two shipments are in transit to Lyon according to the latest documents. SH-1080 left VoltCells' Poznań warehouse on 22 June 2026 carrying 25,000 CL-21700 cells,
CQ7  Acme Bikes operates four facilities: the Lyon plant in France (assembles the E-Bike X1), the Porto plant in Portugal (builds the City C2 and the upcoming Cargo 
CQ8  Two shipments left Polish facilities in March 2026: SH-1042, which departed VoltCells' Wrocław warehouse on 3 March 2026 with 20,000 CL-21700 cells for the Lyon
N1   SH-1042 (20,000 CL-21700 cells from VoltCells' Wrocław warehouse) was held by German customs at the border because the dangerous-goods declaration for the lithi
N2   At a purchasing meeting on 3 April 2026, Acme decided to qualify a second source because VoltCells was its only supplier of CL-21700 cells, which left it expose
N3   The only part quality problem reported in that period was with BMS-12 boards from Circuitra: at incoming inspection of shipment SH-1060 at the Lyon plant (deliv
N4   On 18 May 2026, Velo Distribution complained that E-Bike X1 deliveries to its bike shop customers arrived about two weeks late in April and May 2026. It said th
N5   VoltCells, the original sole source of the 21700 cells, raised its lead time from 21 to 28 days on 1 April 2026 because of raw-material shortages. To cut its re
```

> **What you just saw:** Fluent, complete answers to both kinds of question, including the *why* questions and the time-dependent ones
(it noticed that DriveCo's 75 days start tomorrow). At this size, reading everything is easy for the model.

---
## Step 10 — Approach C: vector RAG

| | |
|---|---|
| **What** | Embed the 64 chunks once; for each question retrieve the 5 most similar chunks and answer from those only. |
| **Who** | 🔢 the embedding model finds chunks; 🤖 Claude answers from them |
| **Why** | The most common RAG design in practice. |
| **In → Out** | 13 questions → 5 chunks each → 13 answers |

```python
index = gr.VectorIndex(chunks)
print("Retrieved for CQ1 (", key[0]["question"], "):")
for score, c in index.search(key[0]["question"], 5):
    print(f"   {score:.2f}  {c['doc']:<20} {c['text'].splitlines()[1][:80]}")
print()
for k in key:
    a, _, prompt, hits = gr.answer_from_chunks(k["question"], index, AS_OF)
    answers["vector"][k["id"]] = a.answer
    prompts["vector"][k["id"]] = len(prompt) + len(gr.CHUNK_SYSTEM)
    print(f"{k['id']:<4} {a.answer[:160]}")
```

```text
Retrieved for CQ1 ( Which suppliers provide parts used, directly or indirectly, in the E-Bike X1? ):
   0.75  story                Each E-Bike X1 is built from a battery pack (BP-500), an aluminium frame (FR-AL7
   0.74  story                # Acme Bikes — supply chain overview (fictional)
   0.73  velo_complaint       We value our partnership with Acme and want to keep the E-Bike X1 strong in our 
   0.73  lyon_weekly_apr      Production
   0.70  velo_complaint       Subject: Late E-Bike X1 deliveries and request for compensation

CQ1  The excerpts don't name any suppliers. They only list the parts used in the E-Bike X1. Directly, it uses the BP-500 battery pack, the FR-AL7 aluminium frame and
CQ2  The excerpts don't name specific finished products or bike models. They show that VoltCells is Acme's only source for its 21700 battery cells (CL-21700), so any
CQ3  The excerpts only give a lead time for one E-Bike X1 part: the FR-AL7 aluminium frame from Ferro Frames. It has been 42 days since 1 May 2026, up from 35 days, 
CQ4  Based on the excerpts, the parts that still appear to be single-sourced are the hub motors from DriveCo in Shenzhen, with a 60-day lead time that is rising from
CQ5  Three warehouses store 21700 Li-ion cells (CL-21700): VoltCells' warehouse in Wrocław, Poland; VoltCells' second warehouse in Poznań, Poland (opened by March 20
CQ6  As of today, only SH-1080 is in transit to Lyon. It carries 25,000 CL-21700 cells from VoltCells and left their Poznań warehouse on 22 June 2026. SH-1042 (20,00
CQ7  Acme Bikes runs four facilities: an assembly plant in Lyon, France (builds the E-Bike X1); a smaller plant in Porto, Portugal (builds the City C2 and, since its
CQ8  Two shipments: SH-1051 left VoltCells' Poznań warehouse in Poland on 18 March 2026 with 15,000 cells for Porto. SH-1042 left VoltCells' Wrocław warehouse on 3 M
N1   SH-1042 (20,000 21700 lithium cells from VoltCells) was held by German customs at the border because its dangerous-goods declaration for the lithium cells was i
N2   Nordcell AB, a cell maker in Västerås, Sweden, was chosen at the 3 April 2026 purchasing meeting. The meeting notes don't give a reason for the decision. The la
N3   The only parts quality problem in the excerpts involves Circuitra's BMS-12 boards. Shipment SH-1060 reached Lyon on 15 April 2026 with 3,000 boards, and 2% of t
N4   On 18 May 2026, Velo Distribution complained that E-Bike X1 deliveries to its bike shop customers in April and May 2026 arrived about two weeks late. Because of
N5   VoltCells' lead time for 21700 cells went from 21 days to 28 days, effective 1 April 2026. VoltCells said this was due to raw-material shortages. Separately, si
```

> **What you just saw:** For CQ1 the search finds passages *about the E-Bike X1* (its parts, a complaint about late deliveries), but not the
passages that name the **suppliers**, which never mention the bike. So the answerer, honestly, says the excerpts don't name suppliers.
That's Concept 5: similarity finds *a* relevant passage, not *all* the facts a question needs. The narrative questions, where one passage holds the answer, go well.

---
## Step 11 — Grade all three approaches

| | |
|---|---|
| **What** | Score every answer two ways against the key: mention recall and the LLM judge. |
| **Who** | 🐍 recall; 🤖 Claude as judge (one rubric for all) |
| **Why** | A fair comparison (Concept 9). |
| **In → Out** | 39 answers → scores |

```python
from collections import Counter

scores = {}
for k in key:
    for approach in answers:
        j, _ = gr.judge(k["question"], k["answer"], answers[approach][k["id"]])
        recall, missing = gr.mention_recall(answers[approach][k["id"]], k["must_mention"])
        scores[(k["id"], approach)] = {"verdict": j.verdict, "recall": recall, "missing": missing, "reason": j.reason}

short = {"correct": "✓", "partially_correct": "~", "incorrect": "✗"}
print(f"{'':<5}{'type':<11}" + "".join(f"{a:<22}" for a in answers))
for k in key:
    row = "".join(f"{short[scores[(k['id'], a)]['verdict']]} recall {scores[(k['id'], a)]['recall']:.2f}{'':<8}" for a in answers)
    print(f"{k['id']:<5}{k['type']:<11}{row}")

print("\nCorrect (judge), by question type:")
for qtype in ("structured", "narrative", "hybrid"):
    ids = [k["id"] for k in key if k["type"] == qtype]
    print(f"   {qtype:<11}" + "".join(f"{a}: {sum(scores[(i, a)]['verdict'] == 'correct' for i in ids)}/{len(ids)}   " for a in answers))
print("   all        " + "".join(f"{a}: {sum(scores[(k['id'], a)]['verdict'] == 'correct' for k in key)}/{len(key)}   " for a in answers))
```

```text
     type       graph                 documents             vector                
CQ1  structured ✓ recall 1.00        ✓ recall 1.00        ✗ recall 0.00        
CQ2  structured ✓ recall 1.00        ✓ recall 1.00        ✗ recall 0.00        
CQ3  structured ✓ recall 1.00        ✓ recall 1.00        ✗ recall 0.40        
CQ4  structured ✓ recall 1.00        ✓ recall 1.00        ✓ recall 0.00        
CQ5  structured ✓ recall 1.00        ✓ recall 1.00        ✓ recall 1.00        
CQ6  structured ✓ recall 1.00        ✓ recall 1.00        ~ recall 0.50        
CQ7  structured ✓ recall 1.00        ✓ recall 1.00        ✓ recall 1.00        
CQ8  structured ✓ recall 1.00        ✓ recall 1.00        ✓ recall 1.00        
N1   narrative  ~ recall 0.67        ✓ recall 1.00        ✓ recall 1.00        
N2   narrative  ~ recall 0.67        ✓ recall 1.00        ~ recall 0.33        
N3   narrative  ✗ recall 0.00        ✓ recall 1.00        ✓ recall 1.00        
N4   narrative  ✗ recall 0.00        ✓ recall 1.00        ✓ recall 1.00        
N5   hybrid     ~ recall 0.75        ✓ recall 1.00        ✓ recall 1.00        

Correct (judge), by question type:
   structured graph: 8/8   documents: 8/8   vector: 4/8   
   narrative  graph: 0/4   documents: 4/4   vector: 3/4   
   hybrid     graph: 0/1   documents: 1/1   vector: 1/1   
   all        graph: 8/13   documents: 13/13   vector: 8/13   
```

> **What you just saw:** (✓ correct, ~ partially correct, ✗ incorrect)
* **GraphRAG: 8/8 structured, 0/4 narrative.** Exact on everything the ontology models; it can't answer what the ontology doesn't hold.
* **All documents in the prompt: 13/13.** At 22 short documents, the strongest approach on every kind of question.
* **Vector RAG: 4/8 structured, 3/4 narrative.** Good at *finding* a passage, weak at *collecting* facts spread across documents (CQ1–CQ3, CQ6).
* **The scores disagree once:** for CQ4 the vector answer says *"hub motors from DriveCo and BMS boards from Circuitra"*: the judge rightly says
  correct, but recall is 0, because the key's words were `HM-250` and `BMS-12`. Literal scores need tolerant matching, or a judge beside them.

---
## Step 12 — Look closely: why each approach failed where it did

| | |
|---|---|
| **What** | Read the failures: what the graph query looked for in a narrative question, and what the search retrieved for a collecting question. |
| **Who** | 🐍 prints; 🧑 you read |
| **Why** | Scores say *how often*; the failures say *why*, and what would fix them. |
| **In → Out** | → the failing queries and retrievals |

```python
t = qa.ask(next(k for k in key if k["id"] == "N3")["question"], onto, driver, schema, AS_OF)
print("── GraphRAG on N3 (quality problems):\n" + t["attempts"][-1]["cypher"][:700] + " …")
print("   rows:", t["rows"], "\n   answer:", t["answer"]["answer"], "\n")

q6 = next(k for k in key if k["id"] == "CQ6")
print("── Vector RAG on CQ6 (" + q6["question"] + ")")
for score, c in index.search(q6["question"], 5):
    print(f"   {score:.2f}  {c['doc']:<20} {c['text'].splitlines()[1][:80]}")
print("   answer:", answers["vector"]["CQ6"][:300])
```

```text
── GraphRAG on N3 (quality problems):
WITH ['sh1051_delivered','meeting_second_source','circuitra_sh1060','rhone_freight','nordcell_agreement','lyon_weekly_apr','cargo_k3_launch','driveco_sh1070','alu_tech_sh1075','velo_complaint','porto_weekly_may','krakow_warehouse','nordcell_sh1085','driveco_leadtime','circuitra_leadtime','ferro_quality','voltcells_sh1080','q2_review'] AS docs, ['quality','defect','crack','faulty','reject','damage','fail','scrap','return','nonconform','non-conform','weld','tolerance','recall'] AS kw MATCH (p:Part)-[r]-(x) WITH p, r, x, docs, kw, coalesce(r.evidence, []) + reduce(acc = [], k IN [k IN keys(x) WHERE k STARTS WITH 'evidence_'] | acc + x[k]) + reduce(acc2 = [], k IN [k IN keys(p) WHERE k STARTS WI …
   rows: [] 
   answer: The graph contains no answer: the query found no parts with quality-related issues (such as defects, cracks, rejects or returns) reported in the April–June 2026 documents. 

── Vector RAG on CQ6 (Which shipments are in transit to the Lyon plant, and what do they carry?)
   0.75  lyon_weekly_apr      Subject: Lyon Plant Weekly Report – Week ending 17 April 2026
   0.73  voltcells_sh1080     Once the cells arrive at your Lyon plant, please send us a short confirmation of
   0.72  customs_release      Subject: Goods receipt – SH-1042 delivered to Lyon plant
   0.72  voltcells_sh1080     Subject: Shipment SH-1080 dispatched – CL-21700 cells in transit to Lyon
   0.72  story                VoltCells operates its own warehouse in Wrocław, which stores cells ready for sh
   answer: As of today, only SH-1080 is in transit to Lyon. It carries 25,000 CL-21700 cells from VoltCells and left their Poznań warehouse on 22 June 2026. SH-1042 (20,000 CL-21700 cells) is still listed as in transit in the undated company overview, but it was delivered to Lyon on 27 March 2026 after German 
```

> **What you just saw:**
* **GraphRAG on a narrative question:** Claude did its best: it searched the evidence quotes for words like *defect* or *fail*. But extraction
  only kept facts that fit the ontology, so the inspection result never entered the graph. The query returned nothing, and the answer
  correctly says so. **A graph can only answer what its ontology models**: reasons, complaints and prices were out of scope by design.
* **Vector RAG on a collecting question:** the top 5 chunks are two passages of SH-1080's dispatch email, the April Lyon report, and two
  passages about SH-1042, but not DriveCo's April email about SH-1070, which is also on its way to Lyon. One of the two shipments was
  missed, and the answer (*"only SH-1080 is in transit"*) gives no sign that anything is missing.

---
## Step 13 — Cost and scale

| | |
|---|---|
| **What** | Compare how much text each approach sends to Claude per question, and project it to a larger corpus. |
| **Who** | 🐍 measured from the prompts above |
| **Why** | At 22 documents everything is cheap. The real question is what happens at 2,000 (Concept 10). |
| **In → Out** | prompt sizes → tokens and dollars per question |

```python
words_per_doc = sum(len(t.split()) for t in corpus.values()) / len(corpus)
print(f"{'approach':<12}{'avg prompt now':>16}{'≈ tokens':>10}   at 2,000 documents (≈ tokens, input $/question)")
for a in answers:
    chars = sum(prompts[a].values()) / len(prompts[a])
    tokens = chars / 4
    if a == "documents":
        big = tokens * 2000 / len(corpus)
        note = f"{big:>10,.0f}  ${big * 4e-6:.2f}   grows with every document; beyond ~700k words it no longer fits a 1M-token context"
    elif a == "graph":
        note = f"{tokens * 1.5:>10,.0f}  ${tokens * 1.5 * 4e-6:.3f}  grows slowly (the name list in the schema; could be searched instead)"
    else:
        note = f"{tokens:>10,.0f}  ${tokens * 4e-6:.3f}  constant: always 5 chunks"
    print(f"{a:<12}{chars:>14,.0f} c{tokens:>10,.0f}   {note}")
print(f"\n(average document: {words_per_doc:.0f} words; ≈ 4 characters per token; input price $4 per million tokens)")
```

```text
approach      avg prompt now  ≈ tokens   at 2,000 documents (≈ tokens, input $/question)
graph                9,020 c     2,255        3,383  $0.014  grows slowly (the name list in the schema; could be searched instead)
documents           28,286 c     7,071      642,855  $2.57   grows with every document; beyond ~700k words it no longer fits a 1M-token context
vector               3,120 c       780          780  $0.003  constant: always 5 chunks

(average document: 200 words; ≈ 4 characters per token; input price $4 per million tokens)
```

> **What you just saw:** Today all three are cheap: from under 1,000 tokens (vector RAG) to about 7,000 (all documents) per question.
But the long-context prompt grows with every document: at 2,000 documents of this size it would be **over 600,000 tokens per question**
(about $2.60 of input each, and much slower), and beyond roughly 3,000 documents it no longer fits in a 1-million-token context at all. GraphRAG and vector RAG stay roughly constant. (Prompt caching can cut the
cost of re-sending the same documents, but not the limit.) These projections are arithmetic, not measurements: their point is the *shape* of the growth.

---
## What this experiment taught us

| What we saw | Step | Lesson |
|---|---|---|
| The pipeline scaled to 22 documents with 3 conflicts, all settled by a policy | 4–5 | Shared entity lists and dated versions keep a growing graph consistent; a logged policy replaces case-by-case decisions. |
| Derived `SUPPLIES` facts now cite documents | 6 | Provenance must be part of every derivation rule. |
| GraphRAG: 8/8 structured, 0/4 narrative | 11–12 | A graph answers exactly what its ontology models, and nothing else. |
| Documents in the prompt: 13/13 | 11 | At small scale, long context is the strongest and simplest baseline. Always measure against it. |
| Vector RAG: 4/8 structured, 3/4 narrative | 10–12 | Similarity search finds passages; it can't collect *all* facts or count. Its misses are silent. |
| Recall 0 but judged correct (CQ4) | 11 | Literal scores need tolerant matching; read disagreements between scores. |
| Long-context prompts grow with the corpus | 13 | The graph's value grows with scale; long context's cost grows with scale. |

**The honest summary:** on a small corpus, a graph is **not** needed to answer questions: pasting everything in wins. The graph earns its keep
when the corpus outgrows the prompt, when questions need **complete** answers (*all* suppliers, *every* shipment in transit), and when answers
must be **checkable** (a query and rows you can inspect). The text earns its keep for *why* and *what happened*. Real systems combine them.

---
## 🎯 Key takeaways: patterns to reuse

The table above is *what happened*. These are the lessons to carry into your own projects.

**1. Always measure against the simplest baseline.**
* **Do:** before building retrieval, try "put all the documents in the prompt" and score it on your own questions.
* **Why:** it won every question here (Step 11). If it's good enough at your scale, the rest is cost you don't need yet.
* **Watch out:** re-check as the corpus grows. The baseline that wins at 22 documents stops fitting at a few thousand (Step 13).

**2. Build the test set from a known truth.**
* **Do:** write the scenario first, generate or collect documents from it, and write the answer key from the scenario. Fact-check generated documents.
* **Why:** an answer key taken from one of the systems grades that system against itself (Concept 2).
* **Watch out:** synthetic text is cleaner than real text. Add real documents to the test set when you have them.

**3. Choose the retrieval by the shape of the question.**
* **Do:** route *collecting* questions (all X that…, how many, which… across documents) to a structured query, and *finding* questions (why, what happened) to text.
* **Why:** GraphRAG got every structured question and no narrative one; vector RAG the reverse tendency (Steps 11–12).
* **Watch out:** many real questions are hybrid (N5: numbers from the graph, the reason from the text).

**4. A knowledge graph answers only what its ontology models.**
* **Do:** decide deliberately what the ontology leaves out, and keep the source text available for everything else.
* **Why:** reasons, complaints and prices never entered the graph, so no query could find them (Step 12).
* **Watch out:** this isn't fixed by better prompting. It's a modelling decision.

**5. Expect silent misses from top-k retrieval.**
* **Do:** for questions that need completeness, don't rely on similarity search alone; check coverage, or use a query.
* **Why:** vector RAG answered *"only SH-1080 is in transit"* with no hint that SH-1070 was missing (Step 12).
* **Watch out:** raising k helps a little and costs more; it never guarantees *all*.

**6. Make every automated decision visible.**
* **Do:** when a policy replaces a person (conflicts, quarantine), log each decision with its reason and keep what was removed.
* **Why:** "newest document wins" is right for states and wrong for facts true at different times (Concept 7). Only a log lets you spot the difference.
* **Watch out:** model time-dependent facts as dated versions, so a policy never has to overwrite them.

**7. Keep pipelines reproducible.**
* **Do:** cache LLM calls by content, and rebuild derived data (like the graph) only when its input changed.
* **Why:** a rebuild can reorder rows, change prompts and silently re-ask the LLM, with new answers (Step 6; the question-answering experiment, Step 10).
* **Watch out:** cache keys must include everything that shapes the answer: model, effort, system prompt, prompt.

---
## 🧭 Decisions taken

The four open questions from the question-answering experiment, as decided and applied here.

| # | Question | Choice | Why | Result |
|---|---|---|---|---|
| t | **Sources for derived relationships** | Derived `SUPPLIES` inherits the sources and evidence of the agreements behind it | So every answer can cite documents | All 6 `SUPPLIES` relationships cite their documents (Step 6) |
| u | **What to compare against** | **Both**: all documents in the prompt, and vector RAG (local `bge-small-en-v1.5`, chunks of ~90 words, top 5) | The strongest baseline at small scale, and the most common design | Long context 13/13, vector RAG 8/13, GraphRAG 8/13 (Step 11) |
| v | **How many documents** | 20 generated documents from a hand-written scenario + the original 2 | With 2 documents retrieval is trivial; scale is where approaches differ | Pipeline held up: 3 conflicts, all settled by policy (Step 5) |
| w | **Which questions** | The 8 competency questions + 4 narrative + 1 hybrid | A fair test includes each approach's strengths | The question type decided the winner more than anything else (Step 11) |

New choices made along the way:

| # | Question | Choice | Why |
|---|---|---|---|
| x | **Where the corpus graph lives** | A second Neo4j database (`neo4j-corpus`, ports 7475/7688) | The earlier experiments keep their small graph and stay reproducible |
| y | **Conflicts at scale** | Policy *newest document wins*, every decision logged; other violations quarantined for a human | A person can't review every conflict; a log keeps it auditable |
| z | **Answer key** | Hand-written from the scenario, graded by mention recall + an LLM judge | Independent of all three approaches |
