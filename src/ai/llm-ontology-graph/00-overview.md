---
title: "LLMs, Ontologies and Knowledge Graphs: Series Overview"
layout: layouts/piece.njk
section: ai
group: LLMs, Ontologies and Knowledge Graphs
sectionLabel: AI
order: 0
permalink: /ai/llm-ontology-graph/
date: 2026-12-15
excerpt: A hands-on learning project on how LLMs, OWL ontologies and property graphs fit together, built step by step on a simple supply-chain domain.
---

This series is a hands-on learning project: **how LLMs, OWL ontologies and property graphs fit together**. It uses a deliberately simple supply-chain domain, because the technology is the focus, not the domain.

The running example is **Acme Bikes**, a fictional e-bike maker with plants in Lyon and Porto, a warehouse in Mâcon, and suppliers such as VoltCells (Li-ion battery cells). Each experiment is a Jupyter notebook, published here with its code and real outputs.

> 💻 **All the code is on GitHub:** [nuneskris/learnLLMOntoGraph](https://github.com/nuneskris/learnLLMOntoGraph). The notebooks call helper code in [`src/myontograph/`](https://github.com/nuneskris/learnLLMOntoGraph/tree/main/src/myontograph), which is where most of the logic lives. Each experiment links to the files it uses.

## The idea in one picture

```text
supply_chain.ttl (OWL) ──► mapping layer (Python) ──► extraction schema ──► LLM (Claude) extracts from text
        │                                                              │
        └──────────── validation (domain / range / functional) ◄───────┘
                                     │
                                     ▼
                            Neo4j  ◄── LLM: question → Cypher → grounded answer
```

* **Ontology (OWL)**: the contract. It defines the allowed classes, relationships and rules.
* **LLM (Claude)**: drafts ontologies, extracts facts that fit the ontology, and turns questions into graph queries.
* **Property graph (Neo4j)**: stores and queries the facts.

## The experiments

| # | Experiment | What it covers |
|---|---|---|
| 1 | **Ontology**: [The ontology: our contract](/ai/llm-ontology-graph/01-ontology-basics/) | A hand-built OWL ontology, what a reasoner infers from it, and a first look at how it maps onto Neo4j |
| 2 | **Drafting**: [Let the LLM design an ontology](/ai/llm-ontology-graph/02-llm-drafts-ontology/) | Claude drafts an ontology blind; we compare it with the hand-built one |
| 3 | **Extraction**: [The LLM extracts facts, guided by the ontology](/ai/llm-ontology-graph/03-ontology-guided-extraction/) | OWL → Pydantic schema → Claude structured output, entity resolution and conflicting documents |
| 4 | **Validation**: [Validate the facts before they enter the graph](/ai/llm-ontology-graph/04-validation/) | SHACL rules generated from OWL, provenance, and resolving conflicts |
| 5 | **Neo4j**: [Load the validated facts into Neo4j](/ai/llm-ontology-graph/05-load-into-neo4j/) | Mapping OWL to a property graph, derived relationships, and queries that depend on the date |
| 6 | **Question answering**: [Ask the graph questions in plain English](/ai/llm-ontology-graph/06-ask-in-plain-english/) | Text-to-Cypher with the ontology as context, read-only safety, and an evaluation on 8 questions |
| 7 | **GraphRAG**: [GraphRAG vs. plain RAG: does the graph earn its keep?](/ai/llm-ontology-graph/07-graphrag-vs-rag/) | The graph vs. all documents in the prompt vs. vector RAG, on 22 documents and 13 questions graded against a hand-written answer key |

Each experiment starts with **the concepts behind its code**, explained with small examples, and ends with **🎯 key takeaways** (patterns to reuse in your own projects) and **🧭 decisions taken**: the design choices the next experiment builds on.

## Decisions made along the way

| Decision | Choice |
|---|---|
| Ontology language | OWL (Turtle files, `rdflib` + `owlrl`) |
| Graph store | Neo4j 5 Community in Docker |
| OWL → graph mapping | Our own Python code (no n10s plugin), so every rule is visible |
| LLM | Claude API |
| Format | Jupyter notebooks, one per experiment |
| Domain | Simple supply chain |
| Edge attributes (lead time) | Modeled properly: a `SupplyAgreement` class + an OWL property chain deriving `supplies` |
| Neo4j labels | All ancestor labels + a shared `:Entity` base label; the graph is rebuilt from sources + ontology |
| LLM input for ontology drafting | Both the raw domain text and the competency questions |
| Drafting-experiment merges → ontology v0.2 | `City` → `Country`, single-item shipments; no Distributor, Carrier, Certification or bill-of-materials lines |
| Extraction vocabulary | Base facts only; derived (`supplies`) and inverse (`suppliedBy`) relations are computed, not extracted |
| Extraction-experiment decisions → ontology v0.3 | Provenance + flag conflicts, `validFrom` agreement versions, any facility may store items |
| Validation | SHACL shapes generated from OWL; validate before any inference; human decisions stored as data |
| Neo4j mapping | `SupplyAgreement` is a node; `SUPPLIES` materialized from the property chain; indirect components via path queries; provenance as `sources`/`evidence` properties; only validated data is loaded |
| Question answering | Schema context generated from the ontology (+ example values); read-only with two locks (keyword check + read transaction); evaluated on the 8 competency questions against reference queries; answers cite sources; one retry on error |
| GraphRAG vs. plain RAG | Derived relationships inherit sources; compared with all-documents-in-the-prompt and vector RAG; a 22-document corpus generated from a hand-written scenario; structured + narrative questions graded against a hand-written answer key; conflicts settled by a logged *newest document wins* policy |

## The stack

Python with `rdflib`, `owlrl`, `pyshacl` and Pydantic; the Claude API for drafting, extraction and question answering; Neo4j 5 in Docker for the graph.

## Get the code

| Folder | What's in it |
|---|---|
| [`notebooks/`](https://github.com/nuneskris/learnLLMOntoGraph/tree/main/notebooks) | One notebook per experiment |
| [`src/myontograph/`](https://github.com/nuneskris/learnLLMOntoGraph/tree/main/src/myontograph) | The reusable code: `ontology.py`, `llm.py`, `drafting.py`, `extraction.py`, `validation.py`, `graphdb.py`, `qa.py` |
| [`ontology/`](https://github.com/nuneskris/learnLLMOntoGraph/tree/main/ontology) | `supply_chain.ttl` (current version), `CHANGELOG.md`, and frozen earlier versions |
| [`data/`](https://github.com/nuneskris/learnLLMOntoGraph/tree/main/data) | Input documents, competency questions, and cached Claude answers so the notebooks re-run for free |

To run it yourself:

```text
uv sync                         # creates .venv and installs dependencies
copy .env.example .env          # then add your ANTHROPIC_API_KEY (needed from the drafting experiment on)
docker compose up -d            # Neo4j (needed from the Neo4j experiment on) -> http://localhost:7474
uv run jupyter lab              # open notebooks/
```
