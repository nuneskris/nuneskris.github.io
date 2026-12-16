---
title: "Let the LLM design an ontology"
layout: layouts/piece.njk
section: ai
group: LLMs, Ontologies and Knowledge Graphs
sectionLabel: AI
order: 2
permalink: /ai/llm-ontology-graph/02-llm-drafts-ontology/
date: 2026-12-15
excerpt: "We ask Claude to design a supply-chain ontology **without showing it the one manually created**, then compare its design with the one we built by hand in the ontology experiment."
---

> 💻 **Code for this experiment:** [the notebook](https://github.com/nuneskris/learnLLMOntoGraph/blob/main/notebooks/02_llm_drafts_ontology.ipynb) · [`drafting.py`](https://github.com/nuneskris/learnLLMOntoGraph/blob/main/src/myontograph/drafting.py) · [`llm.py`](https://github.com/nuneskris/learnLLMOntoGraph/blob/main/src/myontograph/llm.py) · [all helper code](https://github.com/nuneskris/learnLLMOntoGraph/tree/main/src/myontograph) · [the full project on GitHub](https://github.com/nuneskris/learnLLMOntoGraph)

### In one sentence
We ask Claude to design a supply-chain ontology **without showing it the one manually created**, then compare its design with the one we built by hand in the ontology experiment.

### Why are we doing this?
Building an ontology by hand is slow and needs an expert. LLMs know a lot about modeling. Can one do the first draft?
Even if the answer is "partly", seeing *what it gets right and wrong* teaches us where the LLM belongs in the pipeline.

### Where we are in the project
```
 Hand-built   →   LLM drafts an    →   LLM extracts    →   Validate    →   Load into   →   Ask questions
 ontology         ontology             facts from text     the facts       Neo4j           in plain English
 (done)           (THIS NOTEBOOK)
```

### Who does what (icons used in every step)
| Icon | Actor | Role in this notebook |
|---|---|---|
| 🧑 | **You** (the human) | Wrote the competency questions; decides what to keep from the LLM's ideas |
| 🐍 | **Python code** (our code in `src/myontograph/`) | Prepares prompts, converts the answer to OWL, checks and compares |
| 🤖 | **Claude** (the LLM, via the API) | Designs the ontology; later matches its terms to ours |

### Words you'll meet
| Term | Meaning here |
|---|---|
| **Competency question** | A question the finished graph must be able to answer. It defines *what the ontology is for*. |
| **Prompt** | The text we send to Claude. |
| **Structured output** | We give Claude a fixed form (a schema). Its answer *must* fill that form, with no free text. |
| **Pydantic** | A Python library for defining such forms as classes, and checking data against them. |
| **Draft** | The ontology Claude proposes. |
| **Alignment** | Matching terms between two ontologies by *meaning* (e.g. `Part` ≈ `Component`). |
| **Reified / reification** | Turning a relationship into a thing (a class) so it can have its own attributes, e.g. `SupplyAgreement` holding a lead time. |

> 📌 **Ontology version:** we compare against **v0.1** (the hand-built ontology from the ontology experiment, frozen in `ontology/versions/v0.1/`). The changes merged after this experiment are listed in `ontology/CHANGELOG.md`.
>
> 💰 Claude's answers are saved in `data/drafts/`. Running this notebook again costs nothing. To ask Claude again, pass `force=True`.

---
## Before we start — the concepts behind `drafting.py`

| | |
|---|---|
| **What** | The ideas that `src/myontograph/drafting.py` is built on, one at a time, each with the step where you'll see it in action. |
| **Who** | 🐍 Small, offline examples. No call to 🤖 Claude in this section. |
| **Why** | The steps below show *what happens*. These concepts explain *why it's done that way*, and they apply to any project where an LLM designs or fills a schema. |
| **In → Out** | the concepts → a toy draft, its OWL, and a check that catches a mistake |

| # | Concept | In one line | Seen in |
|---|---|---|---|
| 1 | Competency questions | An ontology is designed to answer specific questions; they define its scope. | Steps 1, 8, 12 |
| 2 | Schema vs data (TBox vs ABox) | Classes describe *kinds* of things; specific companies and products are data. | Step 3 |
| 3 | Structured output | The LLM must answer by filling a typed form, not by writing free text. | Steps 2, 4 |
| 4 | The form limits what the LLM can say | A field that isn't in the form can't be proposed. | Steps 2, 10 |
| 5 | Prompt = role + rules + data | The system prompt sets the role and rules; tags separate our data from our instructions. | Step 3 |
| 6 | LLM proposes content, code writes syntax | Claude produces JSON; our code turns it into OWL triples. | Step 5 |
| 7 | Shape vs meaning | A valid form can still be inconsistent, so code checks it. | Step 6 |
| 8 | Ontology alignment | Comparing two ontologies by meaning, not by spelling. | Steps 9, 10 |
| 9 | Evaluating a draft | Coverage vs extras, and a *claim* vs a *proof*. | Steps 8, 11, 12 |
| 10 | Non-determinism and caching | The same prompt can give a different answer, so answers are saved. | Step 4 |

### Concept 1 — Competency questions

A **competency question** (CQ) is a question the finished knowledge graph must be able to answer, e.g. *"Which suppliers provide parts for the E-Bike?"*.
CQs are to an ontology what requirements are to software:
* they set the **scope**: a term no question needs is a candidate for removal;
* they give a **test**: an ontology is "done" when every CQ can be written as a query over it (the question-answering experiment does exactly that).

A domain description (our story) tells the designer *what exists*; the CQs say *what matters*. Step 8 runs the experiment that shows the difference.

### Concept 2 — Schema vs data (TBox vs ABox)

Description logics (the theory behind OWL) split knowledge into two boxes:

| | TBox (terminology) | ABox (assertions) |
|---|---|---|
| Contains | classes, properties, rules | individuals and facts about them |
| Example | `Supplier`, `supplies`, "`hasComponent` is transitive" | `VoltCells`, "VoltCells supplies Cell" |
| In this project | `supply_chain.ttl` (ontology and drafting experiments) | `examples.ttl`, facts extracted from text (the extraction experiment) |

A frequent mistake, by people and LLMs alike, is putting ABox things in the TBox: a class `VoltCells`, or a class `EBikeX1`.
That's why the system prompt says *"Do not create classes for individual things ... those are data, not schema."* In this experiment we only ask for a TBox.

### Concept 3 — Structured output

Instead of asking *"please answer in JSON"* and hoping, we give the API a **schema** and the model's answer is constrained to fit it.
The schema is written once, in Python, as Pydantic classes (`OntologyDraft`, `DraftClass`, ...). Pydantic turns it into **JSON Schema**,
the language-neutral description the API actually receives, and later checks the answer against the same classes.

```
Pydantic classes ──► JSON Schema ──► API constrains Claude's answer ──► JSON ──► Pydantic validates ──► OntologyDraft object
```

Here's the JSON Schema for one part of the form:

```python
import json
from myontograph.drafting import OntologyDraft

schema = OntologyDraft.model_json_schema()
print(json.dumps(schema["$defs"]["DraftDatatypeProperty"], indent=2))
```

```text
{
  "properties": {
    "name": {
      "description": "lowerCamelCase attribute name, e.g. 'leadTimeDays'",
      "title": "Name",
      "type": "string"
    },
    "domain": {
      "description": "Class name the attribute belongs to",
      "title": "Domain",
      "type": "string"
    },
    "datatype": {
      "enum": [
        "string",
        "integer",
        "decimal",
        "date",
        "boolean"
      ],
      "title": "Datatype",
      "type": "string"
    },
    "description": {
      "title": "Description",
      "type": "string"
    }
  },
  "required": [
    "name",
    "domain",
    "datatype",
    "description"
  ],
  "title": "DraftDatatypeProperty",
  "type": "object"
}
```

> **What you just saw:** Every field has a type, and `datatype` is an `enum`: the model can only choose one of five values (`string`, `integer`, ...).
That is a **hard constraint**: an invented type like `"money"` is impossible.
The `description` texts are **soft constraints**: they're instructions the model reads (*"lowerCamelCase attribute name"*), but nothing enforces them.
Field descriptions are part of the prompt, which makes the schema a place to write instructions.

### Concept 4 — The form limits what the LLM can say

The form is also a **ceiling** on expressiveness. Compare it with the OWL features in the ontolgy basis page.

```python
fields = {name for m in schema["$defs"].values() for name in m.get("properties", {})}
owl_features = {
    "subclass (one parent)":      "parent" in fields,
    "domain / range":             {"domain", "range"} <= fields,
    "transitive":                 "transitive" in fields,
    "functional":                 "functional" in fields,
    "inverse properties":         "inverse_of" in fields,
    "property chains":            "chain" in fields,
    "disjoint classes":           "disjoint_with" in fields,
    "several parents per class":  "parents" in fields,
}
for feature, possible in owl_features.items():
    print(f"  {'✓' if possible else '✗'} {feature}")
```

```text
  ✓ subclass (one parent)
  ✓ domain / range
  ✓ transitive
  ✓ functional
  ✗ inverse properties
  ✗ property chains
  ✗ disjoint classes
  ✗ several parents per class
```

> **What you just saw:** The LLM can propose subclasses, domains/ranges, transitive and functional properties, and nothing else.
However good its idea, it can't propose a property chain or a disjointness rule. This is a **design trade-off**: a smaller form gives simpler, more predictable answers,
a bigger one more expressive ones. Step 10 shows the cost (`supplies` has no match because no chain could be expressed).
**Whoever designs the schema decides what the LLM is allowed to say**, a lesson that comes back in the extraction experiment, where the *ontology* becomes the form.

### Concept 5 — Prompt = role + rules + data

The request to Claude has two parts:
* the **system prompt** (`SYSTEM`): a role (*"experienced ontology engineer"*) and modeling principles. It's the same for every variant;
* the **user message** (`build_prompt()`): the task plus *our data*, wrapped in tags such as `<domain_description>` and `<competency_questions>`.

The tags matter: they mark where the data begins and ends, so text inside the story is read as *material to model*, not as *instructions to follow*.
Changing only the user message, and keeping everything else equal, is what makes Step 8 a fair experiment.

### Concept 6 — LLM proposes content, code writes syntax

Claude never writes Turtle. It fills the form, and `draft_to_graph()` turns each field into OWL triples using fixed rules:

| Draft field | OWL triple written by code |
|---|---|
| a class `C` | `d:C rdf:type owl:Class` |
| `parent: P` | `d:C rdfs:subClassOf d:P` |
| an object property `p` | `d:p rdf:type owl:ObjectProperty` + `rdfs:domain`, `rdfs:range` |
| `transitive: true` / `functional: true` | `d:p rdf:type owl:TransitiveProperty` / `owl:FunctionalProperty` |
| a datatype property with `datatype: integer` | `d:p rdf:type owl:DatatypeProperty` + `rdfs:range xsd:integer` |
| `description` | `rdfs:comment "..."` |

This splits the work by strength: the LLM handles **meaning** (what to model), code handles **form** (valid OWL every time). The JSON is an *intermediate representation* between the two.

All draft terms go in their own **namespace**, `d:` (`http://example.org/draft#`), so a draft's `Supplier` can never be mistaken for our official `sc:Supplier`,
even when both are loaded in one graph. Same name, different IRI, different term (the ontology experiment, Concept 2).

Let's build a tiny draft by hand, as if Claude had answered, and convert it:

```python
from myontograph.drafting import DraftClass, DraftObjectProperty, DraftDatatypeProperty, draft_to_graph

toy = OntologyDraft(
    classes=[
        DraftClass(name="Organization", parent=None, description="A company."),
        DraftClass(name="Supplier", parent="Organization", description="A company that sells parts."),
        DraftClass(name="Part", parent=None, description="A component."),
    ],
    object_properties=[
        DraftObjectProperty(name="supplies", domain="Supplier", range="Part",
                            transitive=False, functional=False, description="Supplier sells this part."),
    ],
    datatype_properties=[
        DraftDatatypeProperty(name="leadTimeDays", domain="Supplier", datatype="integer", description="Days to deliver."),
    ],
    question_coverage=[],
    design_notes="A toy example, written by hand.",
)
print(draft_to_graph(toy).serialize(format="turtle"))
```

```text
@prefix d: <http://example.org/draft#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .

d:leadTimeDays a owl:DatatypeProperty ;
    rdfs:comment "Days to deliver." ;
    rdfs:domain d:Supplier ;
    rdfs:range xsd:integer .

d:supplies a owl:ObjectProperty ;
    rdfs:comment "Supplier sells this part." ;
    rdfs:domain d:Supplier ;
    rdfs:range d:Part .

d:Organization a owl:Class ;
    rdfs:comment "A company." .

d:Part a owl:Class ;
    rdfs:comment "A component." .

d:Supplier a owl:Class ;
    rdfs:comment "A company that sells parts." ;
    rdfs:subClassOf d:Organization .
```

> **What you just saw:** Valid Turtle, in the same building blocks as the ontology experiment, produced without any LLM.
Note one modeling weakness the code happily accepted: `leadTimeDays` sits on `Supplier`, so a supplier has *one* lead time for *all* its parts.
That's the reason for `SupplyAgreement` (the ontology experiment, decision 1). Code guarantees syntax, not good design: that's still your judgment.

### Concept 7 — Shape vs meaning

The schema guarantees the **shape** of the answer: every class has a name, every property a domain and range, every datatype is one of five.
It can't guarantee **internal consistency**, because whether `range: "Component"` is valid depends on *other* parts of the answer (is there a class `Component`?).
JSON Schema can't express "this string must be one of the names in that other list".

So code checks what the schema can't. `dangling_references()` checks **referential integrity**: every name *used* (parent, domain, range, a term in a CQ answer) must be *defined*.
Let's break the toy draft on purpose:

```python
from myontograph.drafting import dangling_references

broken = toy.model_copy(deep=True)
broken.object_properties[0].range = "Component"          # used, but never defined as a class
broken.classes[1].parent = "Company"                       # same mistake for a parent

print("toy draft:    ", dangling_references(toy) or "no problems")
print("broken draft: ", dangling_references(broken))
```

```text
toy draft:     no problems
broken draft:  ["class Supplier: parent 'Company' is not defined", "supplies: range 'Component' is not defined"]
```

> **What you just saw:** Both mistakes pass the schema (they're just strings) and are caught by code. This is the pattern for the whole project:
**the LLM proposes, code verifies**. The validation experiment grows this into full validation of extracted facts.

### Concept 8 — Ontology alignment (matching)

**Alignment** means finding which terms in two ontologies correspond. It's a classic problem in data integration (merging two companies' data models is the same task).
There are two broad approaches:

| | Lexical matching | Semantic matching |
|---|---|---|
| Compares | names (spelling) | meaning: descriptions, domain/range, position in the hierarchy |
| `shipsFrom` vs `shipmentOrigin` | ✗ no match | ✓ equivalent |
| Done by | `exact_overlap()` (Step 9) | `align()`, a second Claude call (Step 10) |

A match isn't just yes/no. `align()` uses relation types that mirror the standard SKOS mapping vocabulary:

| `align()` relation | Meaning | SKOS equivalent |
|---|---|---|
| `equivalent` | same meaning | `skos:exactMatch` |
| `draft_is_broader` | draft term is more general (`Location` vs `Place`) | `skos:broadMatch` |
| `draft_is_narrower` | draft term is more specific (`Location` vs `City`) | `skos:narrowMatch` |
| `related` | connected but not the same (`operates` vs `operatedBy`) | `skos:relatedMatch` |
| `none` | nothing similar | (no mapping) |

Note that matching is itself done with structured output (an `Alignment` form with an `enum` for the relation), so Concepts 3 and 7 apply here too.

### Concept 9 — Evaluating a draft

There's no single score for an ontology. `summarize()` (Step 11) looks from several sides:
* **Coverage** (like *recall*): how many of *our* terms does the draft have a match for?
* **Extras** (the opposite of *precision*): how many draft terms have no counterpart in ours? Extras aren't wrong, but each one is scope you must justify.
* **CQ coverage**: does the design answer the questions? Here it's only **Claude's claim** (`question_coverage`): it names the terms, our code checks the terms exist,
  but nobody has run a query yet. A claim becomes proof only in the question-answering experiment.

Comparing drafts made from different inputs (story only, questions only, both) while changing nothing else is an **ablation**: it tells you what each input contributes.

### Concept 10 — Non-determinism and caching

Ask an LLM the same thing twice and the answer can differ (other names, one class more or less). Two consequences:
* **Reproducibility**: `draft_ontology()` and `align()` save each answer in `data/drafts/` and reuse it. The notebook then gives the same results every run, costs nothing,
  and the drafts can be versioned in git like any other artifact. `force=True` asks again.
* **Don't over-read one answer**: one draft is one sample. Conclusions like "questions set the scope" are worth trusting only if they hold across runs (see the exercises at the end).

Now, the steps, where each concept is used on the real inputs.

---
## Step 1 — Read the inputs we will give Claude

| | |
|---|---|
| **What** | Load the two input files: a short story describing Acme Bikes' supply chain, and the list of competency questions. |
| **Who** | 🧑 You wrote both files (in a real project: a domain expert). 🐍 Python just reads them. |
| **Why** | The LLM can only model what it is told about. These two files are *everything* it will know about our domain. |
| **In → Out** | `data/domain/*.md` → `story` (text) and `questions` (list of 8) |

```python
from myontograph.drafting import load_inputs

story, questions = load_inputs()

print("=== THE STORY ===")
print(story)
print("=== THE COMPETENCY QUESTIONS ===")
for i, q in enumerate(questions, 1):
    print(f"CQ{i}. {q}")
```

```text
=== THE STORY ===
# Acme Bikes — supply chain overview (fictional)

Acme Bikes is a manufacturer of electric bicycles. Its flagship product, the E-Bike X1 (SKU EB-X1),
is assembled at the Acme plant in Lyon, France. A second, smaller plant in Porto, Portugal builds
the City C2 commuter bike. Finished bikes are stored at Acme's central warehouse in Mâcon, France,
before they are picked up by Velo Distribution, a distributor that sells them to bike shops across
Western Europe.

Each E-Bike X1 is built from a battery pack (BP-500), an aluminium frame (FR-AL7) and a hub motor
(HM-250). The battery pack itself is assembled from forty Li-ion cells of type 21700 (CL-21700)
and a battery management board (BMS-12). The City C2 uses the same hub motor and frame but a
smaller battery pack (BP-300) built from the same 21700 cells.

Parts come from several suppliers. VoltCells Ltd, based in Wrocław, Poland, is the only source
of the 21700 cells; under its supply agreement with Acme the lead time is 21 days. Ferro Frames
in Brescia, Italy supplies the aluminium frames with a lead time of 35 days, and since 2025 a
second frame supplier, Alu Tech in Valencia, Spain, also supplies FR-AL7 frames with a lead time
of 28 days. Hub motors come from DriveCo in Shenzhen, China with a 60-day lead time, and the
BMS boards from Circuitra in Tallinn, Estonia with 14 days. VoltCells holds an ISO 9001 quality
certification; DriveCo's certification expired last year.

VoltCells operates its own warehouse in Wrocław, which stores cells ready for shipping. Goods are
moved by freight carriers such as Rhône Freight. For example, shipment SH-1042 left the VoltCells
warehouse in Wrocław on 3 March 2026 carrying 20,000 CL-21700 cells to the Acme plant in Lyon and
is currently in transit. Shipment SH-1043 carried 500 FR-AL7 frames from Ferro Frames' plant in
Brescia to Lyon and was delivered on 10 March 2026. The Lyon plant also keeps a small buffer
stock of cells on site.

=== THE COMPETENCY QUESTIONS ===
CQ1. Which suppliers provide parts used, directly or indirectly, in the E-Bike X1?
CQ2. Which products are at risk if VoltCells stops delivering?
CQ3. What is the lead time of each part in the E-Bike X1, and which is the longest?
CQ4. Which parts have only one supplier (single-source risk)?
CQ5. Which warehouses store Li-ion cells, and in which city are they?
CQ6. Which shipments are in transit to the Lyon plant, and what do they carry?
CQ7. Which facilities does Acme Bikes operate, and in which countries?
CQ8. Which shipments left a facility in Poland in March 2026?
```

> **What you just saw:** Two different kinds of input.
**The story** describes the world: companies, parts, plants, shipments. It also mentions things we *didn't* model
in the ontology experiment (a distributor, a freight carrier, certifications, "forty cells per pack").
**The questions** describe the *purpose*: what users will ask the graph. Notice they never mention certifications or distributors.
We'll see that these two inputs pull the design in different directions.

---
## Step 2 — Look at the form Claude must fill in

| | |
|---|---|
| **What** | Show the structure (schema) that Claude's answer must follow: a list of classes, a list of relationships, a list of attributes... |
| **Who** | 🐍 We defined it in Python (`OntologyDraft` in `src/myontograph/drafting.py`). The API enforces it on 🤖 Claude. |
| **Why** | If we let Claude write OWL text freely, it could make syntax errors or invent keywords. With a form, the answer is always well-formed, and our code writes the OWL. |
| **In → Out** | Python class → the form Claude will receive |

```python
from myontograph.drafting import OntologyDraft, DraftClass, DraftObjectProperty, DraftDatatypeProperty, QuestionCoverage

def show_form(model, indent=""):
    print(f"{indent}{model.__name__}")
    for name, field in model.model_fields.items():
        desc = f"   # {field.description}" if field.description else ""
        print(f"{indent}   • {name}: {field.annotation}{desc}".replace("myontograph.drafting.", "").replace("typing.", "")
              .replace("<class '", "").replace("'>", ""))

for m in (OntologyDraft, DraftClass, DraftObjectProperty, DraftDatatypeProperty, QuestionCoverage):
    show_form(m); print()
```

```text
OntologyDraft
   • classes: list[DraftClass]
   • object_properties: list[DraftObjectProperty]
   • datatype_properties: list[DraftDatatypeProperty]
   • question_coverage: list[QuestionCoverage]   # One entry per competency question; empty list if no questions were given
   • design_notes: str   # Short notes on key modeling choices and trade-offs

DraftClass
   • name: str   # UpperCamelCase class name, singular, e.g. 'Supplier'
   • parent: str | None   # Name of the single parent class defined in this draft, or null
   • description: str

DraftObjectProperty
   • name: str   # lowerCamelCase verb phrase, e.g. 'supplies'
   • domain: str   # Class name the relationship starts from
   • range: str   # Class name the relationship points to
   • transitive: bool
   • functional: bool   # True if each subject can have at most one value
   • description: str

DraftDatatypeProperty
   • name: str   # lowerCamelCase attribute name, e.g. 'leadTimeDays'
   • domain: str   # Class name the attribute belongs to
   • datatype: Literal['string', 'integer', 'decimal', 'date', 'boolean']
   • description: str

QuestionCoverage
   • question: str
   • terms_used: list[str]   # Names of classes/properties from this draft needed to answer it
   • answerable: bool
```

> **What you just saw:** The answer is a form with 5 sections: `classes`, `object_properties` (relationships), `datatype_properties` (attributes),
`question_coverage` (Claude says which terms answer each question) and `design_notes` (Claude explains its choices).
**Notice what is *missing*:** there is no field for disjoint classes, inverse properties or property chains.
So Claude *cannot* propose those, however good its idea. **Whoever designs the form decides what the LLM is allowed to say.**

---
## Step 3 — Look at the exact prompt sent to Claude

| | |
|---|---|
| **What** | Print the two parts of the message: the *system prompt* (Claude's role and rules) and the *user message* (the task plus our inputs). |
| **Who** | 🐍 Python assembles it (`build_prompt()`), from the files in Step 1. |
| **Why** | To understand an LLM's answer you must know exactly what it saw. Nothing else goes in, and **our hand-built ontology is NOT included**: this is a blind test. |
| **In → Out** | story + questions → one prompt text |

```python
from myontograph.drafting import SYSTEM, build_prompt

print("=== SYSTEM PROMPT (Claude's role and ground rules) ===")
print(SYSTEM)
print("\n=== USER MESSAGE for the 'both' variant (first 600 + last 900 characters) ===")
prompt = build_prompt("both")
print(prompt[:600], "\n   [... rest of the story ...]\n", prompt[-900:])
```

```text
=== SYSTEM PROMPT (Claude's role and ground rules) ===
You are an experienced ontology engineer. You design small, clean OWL ontologies.
Principles:
- Model only what the inputs need. Prefer fewer, well-chosen terms over many.
- Classes are types of things (UpperCamelCase, singular). Do not create classes for individual things
  (e.g. a specific company or product) - those are data, not schema.
- Each class has at most one parent, and the parent must be a class in your draft.
- Every property's domain and range must be classes in your draft.
- If a relationship needs its own attributes (e.g. a value that depends on two things), model it as a class.

=== USER MESSAGE for the 'both' variant (first 600 + last 900 characters) ===
Design an OWL ontology for this domain.

<domain_description>
# Acme Bikes — supply chain overview (fictional)

Acme Bikes is a manufacturer of electric bicycles. Its flagship product, the E-Bike X1 (SKU EB-X1),
is assembled at the Acme plant in Lyon, France. A second, smaller plant in Porto, Portugal builds
the City C2 commuter bike. Finished bikes are stored at Acme's central warehouse in Mâcon, France,
before they are picked up by Velo Distribution, a distributor that sells them to bike shops across
Western Europe.

Each E-Bike X1 is built from a battery pack (BP-500), an aluminium frame (F 
   [... rest of the story ...]
 currently in transit. Shipment SH-1043 carried 500 FR-AL7 frames from Ferro Frames' plant in
Brescia to Lyon and was delivered on 10 March 2026. The Lyon plant also keeps a small buffer
stock of cells on site.

</domain_description>

The ontology must make these competency questions answerable:
<competency_questions>
1. Which suppliers provide parts used, directly or indirectly, in the E-Bike X1?
2. Which products are at risk if VoltCells stops delivering?
3. What is the lead time of each part in the E-Bike X1, and which is the longest?
4. Which parts have only one supplier (single-source risk)?
5. Which warehouses store Li-ion cells, and in which city are they?
6. Which shipments are in transit to the Lyon plant, and what do they carry?
7. Which facilities does Acme Bikes operate, and in which countries?
8. Which shipments left a facility in Poland in March 2026?
</competency_questions>
```

> **What you just saw:** The system prompt sets the role ("ontology engineer") and a few modeling principles, e.g. *"companies are data, not classes"*
and *"if a relationship needs its own attributes, make it a class"*. The user message wraps our inputs in tags
(`<domain_description>`, `<competency_questions>`) so Claude can tell instructions from data.

---
## Step 4 — Ask Claude for a draft

| | |
|---|---|
| **What** | Send the prompt and receive Claude's filled-in form. |
| **Who** | 🤖 Claude designs the ontology. 🐍 `llm.parse()` sends the request and checks the answer against the form. |
| **Why** | This is the LLM's actual design work: reading the domain and choosing classes, relationships and attributes. |
| **In → Out** | prompt → `OntologyDraft` object (also saved as `data/drafts/draft_both.json`) |

```python
from myontograph.drafting import draft_ontology

draft = draft_ontology("both")      # cached; use force=True to ask Claude again

print(f"Claude proposed {len(draft.classes)} classes, {len(draft.object_properties)} relationships, "
      f"{len(draft.datatype_properties)} attributes.\n")
print("A sample of the raw answer (first 3 entries of each list):\n")
print(draft.model_dump_json(indent=2, include={
    "classes": {0, 1, 2}, "object_properties": {0, 1, 2}, "datatype_properties": {0, 1, 2}}))
```

```text
Claude proposed 16 classes, 16 relationships, 16 attributes.

A sample of the raw answer (first 3 entries of each list):

{
  "classes": [
    {
      "name": "Organization",
      "parent": null,
      "description": "A company or other legal entity taking part in the supply chain."
    },
    {
      "name": "Manufacturer",
      "parent": "Organization",
      "description": "An organization that builds finished products."
    },
    {
      "name": "Supplier",
      "parent": "Organization",
      "description": "An organization that supplies parts under supply agreements."
    }
  ],
  "object_properties": [
    {
      "name": "hasComponent",
      "domain": "Item",
      "range": "Part",
      "transitive": true,
      "functional": false,
      "description": "The item is built (directly, or indirectly via transitivity) from the part."
    },
    {
      "name": "agreementSupplier",
      "domain": "SupplyAgreement",
      "range": "Supplier",
      "transitive": false,
      "functional": true,
      "description": "The supplier bound by the agreement."
    },
    {
      "name": "agreementBuyer",
      "domain": "SupplyAgreement",
      "range": "Organization",
      "transitive": false,
      "functional": true,
      "description": "The organization buying under the agreement."
    }
  ],
  "datatype_properties": [
    {
      "name": "organizationName",
      "domain": "Organization",
      "datatype": "string",
      "description": "Name of the organization."
    },
    {
      "name": "facilityName",
      "domain": "Facility",
      "datatype": "string",
      "description": "Name of the facility."
    },
    {
      "name": "cityName",
      "domain": "City",
      "datatype": "string",
      "description": "Name of the city."
    }
  ]
}
```

> **What you just saw:** This is Claude's raw answer: plain data, exactly in the shape of the form. Each class has a name, a parent and a description;
each relationship has a `domain` (where it starts) and `range` (where it points), plus two yes/no flags (`transitive`, `functional`).
At this point it is **just JSON**, not yet an ontology.

---
## Step 5 — Convert Claude's answer into OWL

| | |
|---|---|
| **What** | Turn the JSON into OWL triples and save it as a Turtle file, the same format as our hand-built `supply_chain.ttl`. |
| **Who** | 🐍 Python only (`draft_to_graph()`, `save_turtle()`). No LLM involved. |
| **Why** | The rest of our tools (loader, reasoner, Neo4j mapping) speak OWL. Code does the conversion, so the syntax is always correct. |
| **In → Out** | `OntologyDraft` → `data/drafts/draft_both.ttl` |

```python
from myontograph.drafting import save_turtle

path = save_turtle(draft, "both")
turtle = path.read_text(encoding="utf-8")
print(f"Wrote {path.name} ({len(turtle.splitlines())} lines). Two entries from it:\n")
blocks = turtle.split("\n\n")
for b in blocks:
    if b.startswith("d:SupplyAgreement a") or b.startswith("d:agreementPart a"):
        print(b, "\n")
```

```text
Wrote draft_both.ttl (231 lines). Two entries from it:

d:agreementPart a owl:FunctionalProperty,
        owl:ObjectProperty ;
    rdfs:comment "The part covered by the agreement." ;
    rdfs:domain d:SupplyAgreement ;
    rdfs:range d:Part . 

d:SupplyAgreement a owl:Class ;
    rdfs:comment "Agreement under which a supplier supplies a specific part to a buyer, carrying agreement-specific attributes such as lead time." . 
```

> **What you just saw:** The same building blocks as Ontology experiment: `a owl:Class`, `rdfs:subClassOf`, `rdfs:domain`, `rdfs:range`, `owl:FunctionalProperty`.
The `d:` prefix marks these as *draft* terms, so they can't be confused with our official `sc:` terms.

---
## Step 6 — Check the draft for internal mistakes

| | |
|---|---|
| **What** | Verify that every name Claude *uses* (as a parent, domain, range, or in a question answer) is a name it actually *defined*. |
| **Who** | 🐍 Python (`dangling_references()`). |
| **Why** | The form guarantees the *shape* of the answer, not its *meaning*. Claude could write `range: "Component"` without ever defining a `Component` class. Never trust LLM output without a check in code. |
| **In → Out** | draft → list of problems (hopefully empty) |

```python
from myontograph.drafting import dangling_references

problems = dangling_references(draft)
print("Problems found:", problems if problems else "none, every referenced name is defined")
```

```text
Problems found: none, every referenced name is defined
```

> **What you just saw:** No dangling references this time, but the check stays: the next run might differ. This pattern, where the **LLM proposes and code verifies**,
returns in every later experiment.

---
## Step 7 — Look at the draft as an ontology

| | |
|---|---|
| **What** | Load the Turtle file with the **same loader we used in the ontology experiment**, and print its class tree and relationships. |
| **Who** | 🐍 Python (`load_ontology()`, reused from the ontology experiment). |
| **Why** | Once converted to OWL, an LLM-made ontology is just another ontology. Our tools treat it exactly like the hand-built one. |
| **In → Out** | `draft_both.ttl` → class tree + relationship list |

```python
from myontograph.ontology import load_ontology, print_class_tree
from myontograph.drafting import DRAFT_DIR

draft_onto = load_ontology(DRAFT_DIR / "draft_both.ttl")
print("CLASS TREE")
print_class_tree(draft_onto)
print("\nRELATIONSHIPS   (start)-[name]->(end)")
for p in sorted(draft_onto.object_properties, key=lambda p: p.name):
    print(f"  ({p.domain})-[{p.name}]->({p.range})  {', '.join(p.characteristics)}")
```

```text
CLASS TREE
Certification
City
Country
Facility
    └─ Plant
    └─ Warehouse
Item
    └─ Part
    └─ Product
Organization
    └─ Carrier
    └─ Distributor
    └─ Manufacturer
    └─ Supplier
Shipment
SupplyAgreement

RELATIONSHIPS   (start)-[name]->(end)
  (SupplyAgreement)-[agreementBuyer]->(Organization)  Functional
  (SupplyAgreement)-[agreementPart]->(Part)  Functional
  (SupplyAgreement)-[agreementSupplier]->(Supplier)  Functional
  (Shipment)-[carriedBy]->(Carrier)  
  (Shipment)-[carriesItem]->(Item)  Functional
  (City)-[cityInCountry]->(Country)  Functional
  (Distributor)-[distributes]->(Product)  
  (Facility)-[facilityLocatedIn]->(City)  Functional
  (Item)-[hasComponent]->(Part)  Transitive
  (Organization)-[holdsCertification]->(Certification)  
  (Facility)-[operatedBy]->(Organization)  Functional
  (Organization)-[organizationBasedIn]->(City)  
  (Plant)-[producesItem]->(Item)  
  (Shipment)-[shipmentDestination]->(Facility)  Functional
  (Shipment)-[shipmentOrigin]->(Facility)  Functional
  (Facility)-[storesItem]->(Item)  
```

> **What you just saw:** Compare it with our hand-built tree. Familiar: `Organization > Supplier / Manufacturer`, `Item > Part / Product`,
`Facility > Plant / Warehouse`, and **a `SupplyAgreement` class, the same design you chose in decision 1**.
New: `City` and `Country` instead of `Location`, plus `Carrier`, `Distributor` and `Certification` (from the story).
Also note `carriesItem` is *Functional*: a shipment carries one kind of item. We'll come back to that.

---
## Step 8 — Repeat with different inputs (the experiment)

| | |
|---|---|
| **What** | Ask Claude two more times: once with **only the story**, once with **only the questions**. |
| **Who** | 🤖 Claude (2 more drafts). 🐍 Python repeats steps 5 and 6 for each. |
| **Why** | To learn *what each input contributes*. This is why we chose "both" in decision 3. Now we can see it. |
| **In → Out** | 3 variants → 3 drafts |

```python
VARIANTS = ["story", "questions", "both"]
drafts = {v: draft_ontology(v) for v in VARIANTS}
for v in VARIANTS:
    save_turtle(drafts[v], v)

for v in VARIANTS:
    d = drafts[v]
    print(f"=== {v.upper()}: {len(d.classes)} classes, {len(d.object_properties)} relationships, "
          f"{len(d.datatype_properties)} attributes   (problems: {len(dangling_references(d))})")
    print("   classes:", ", ".join(c.name for c in d.classes), "\n")
```

```text
=== STORY: 17 classes, 18 relationships, 17 attributes   (problems: 0)
   classes: Organization, Manufacturer, Supplier, Distributor, Retailer, FreightCarrier, Location, Facility, Plant, Warehouse, Product, FinishedProduct, Component, BillOfMaterialsLine, SupplyAgreement, Certification, Shipment 

=== QUESTIONS: 12 classes, 10 relationships, 8 attributes   (problems: 0)
   classes: Company, Supplier, Item, Product, Part, SupplyOffer, Facility, Warehouse, Plant, City, Country, Shipment 

=== BOTH: 16 classes, 16 relationships, 16 attributes   (problems: 0)
   classes: Organization, Manufacturer, Supplier, Distributor, Carrier, Facility, Plant, Warehouse, City, Country, Item, Product, Part, SupplyAgreement, Certification, Shipment 
```

> **What you just saw:** **Story only** → the biggest design. Without questions, everything mentioned seems important: `Retailer`, `FreightCarrier`,
`Certification`, `BillOfMaterialsLine` (for "forty cells per pack").
**Questions only** → the smallest, most focused design. It contains only what the 8 questions need (it even drops things like `sku`).
It also normalized locations into `City` → `Country` because two questions ask about cities and countries.
**Both** → the question-driven core plus some context from the story.
**Lesson: the competency questions control the *scope*. The story adds *richness*.**

---
## Step 9 — Compare names with our ontology, and see why that fails

| | |
|---|---|
| **What** | Count how many term names in each draft are *exactly* the same as in our hand-built ontology. |
| **Who** | 🐍 Python (`exact_overlap()`). |
| **Why** | The obvious way to compare two ontologies is by name. We try it first to see its limits. |
| **In → Out** | draft + our ontology → number of identical names |

```python
from myontograph.drafting import exact_overlap

from myontograph.ontology import V01_DIR
reference = load_ontology(V01_DIR / "supply_chain.ttl")   # our hand-built ontology, version 0.1 (31 terms)
for v in VARIANTS:
    same = exact_overlap(drafts[v], reference)
    print(f"{v:<10} {len(same):>2} identical names: {', '.join(sorted(same))}")

print("\nSame meaning, different name, missed by exact matching:")
for ours, theirs in [("shipsFrom", "shipmentOrigin"), ("carries", "carriesItem"), ("name", "organizationName"), ("operates", "operatedBy")]:
    print(f"   our '{ours}'  vs  draft '{theirs}'")
```

```text
story      15 identical names: Facility, Location, Manufacturer, Organization, Plant, Product, Shipment, Supplier, SupplyAgreement, Warehouse, hasComponent, leadTimeDays, locatedIn, sku, stores
questions  13 identical names: Country, Facility, Item, Part, Plant, Product, Shipment, Supplier, Warehouse, hasComponent, leadTimeDays, locatedIn, stores
both       15 identical names: Country, Facility, Item, Manufacturer, Organization, Part, Plant, Product, Shipment, Supplier, SupplyAgreement, Warehouse, hasComponent, leadTimeDays, sku

Same meaning, different name, missed by exact matching:
   our 'shipsFrom'  vs  draft 'shipmentOrigin'
   our 'carries'  vs  draft 'carriesItem'
   our 'name'  vs  draft 'organizationName'
   our 'operates'  vs  draft 'operatedBy'
```

> **What you just saw:** Only about half of the names match exactly, yet many others clearly *mean* the same thing. Exact matching
makes the drafts look worse than they are. We need to compare **meanings**, which is a language task, so we hand it to the LLM.

---
## Step 10 — Let Claude match terms by meaning (alignment)

| | |
|---|---|
| **What** | For each of our 31 terms, a second Claude call finds the closest draft term and labels the relationship between them. |
| **Who** | 🤖 Claude (one call per draft, `align()`). 🐍 Python builds the prompt and prints the result. |
| **Why** | Ontology matching is a classic, hard problem; LLMs are good at it because it's about meaning. (In real projects this is also how you merge two companies' data models.) |
| **In → Out** | our terms + draft terms → one match per term |

```python
from myontograph.drafting import align

alignments = {v: align(drafts[v], reference, v) for v in VARIANTS}

legend = {"equivalent": "=  same meaning", "draft_is_broader": "⊃  draft's term is more general",
          "draft_is_narrower": "⊂  draft's term is more specific", "related": "~  related, not the same",
          "none": "✗  nothing similar"}
print("Legend:", *legend.values(), sep="\n   ")
print("\nOUR TERM          DRAFT ('both')        NOTE")
for m in sorted(alignments["both"].matches, key=lambda m: (m.relation == "equivalent", m.reference_term)):
    print(f"  {m.reference_term:<16}{legend[m.relation][0]} {m.draft_term or '-':<22}{m.note}")
```

```text
Legend:
   =  same meaning
   ⊃  draft's term is more general
   ⊂  draft's term is more specific
   ~  related, not the same
   ✗  nothing similar

OUR TERM          DRAFT ('both')        NOTE
  Location        ⊂ City                  Draft models location as City (with Country), a more specific notion.
  country         ~ cityInCountry         Draft reifies country as a class linked from City rather than a literal on Location.
  hasAgreement    ~ agreementSupplier     Inverse direction: draft links agreement to supplier.
  locatedIn       ⊂ facilityLocatedIn     Draft range is City rather than general Location.
  manufactures    ~ producesItem          Draft relates Plant to Item rather than Manufacturer to Product.
  name            ⊂ organizationName      Draft splits generic name into per-class name properties.
  operates        ~ operatedBy            Inverse direction of the same relation.
  stores          ⊃ storesItem            Draft domain is any Facility, not only Warehouse.
  suppliedBy      ~ agreementSupplier     Draft links agreements to suppliers; reference property has unspecified domain/range.
  supplies        ✗ -                     Draft only captures supply indirectly via SupplyAgreement.
  Facility        = Facility              
  Item            = Item                  
  Manufacturer    = Manufacturer          
  Organization    = Organization          
  Part            = Part                  
  Plant           = Plant                 
  Product         = Product               
  Shipment        = Shipment              
  Supplier        = Supplier              
  SupplyAgreement = SupplyAgreement       
  Warehouse       = Warehouse             
  carries         = carriesItem           
  coversPart      = agreementPart         
  hasComponent    = hasComponent          
  leadTimeDays    = leadTimeDays          
  quantity        = carriedQuantity       
  shipDate        = departureDate         
  shipsFrom       = shipmentOrigin        
  shipsTo         = shipmentDestination   
  sku             = sku                   
  status          = shipmentStatus        
```

> **What you just saw:** Most of our terms have an equivalent (`=`) in the draft even when the name differs (`shipsFrom = shipmentOrigin`).
The interesting rows are at the top:
`operates ~ operatedBy` (**same link, opposite direction**), `Location ⊂ City` (draft is more specific),
and `supplies ✗` (the draft has no direct supplier→part link: it only goes through `SupplyAgreement`, because the form had
no way to express our property-chain shortcut; see Step 2).

---
## Step 11 — Compare all three variants in one table

| | |
|---|---|
| **What** | Put the numbers for the three drafts side by side. |
| **Who** | 🐍 Python (`summarize()`). |
| **Why** | To see the effect of each input at a glance. |
| **In → Out** | 3 drafts + 3 alignments → one table |

**How to read each row:**

| Row | Meaning |
|---|---|
| classes / object props / datatype props | Size of the draft (types of things / relationships / attributes) |
| exact name matches | Draft terms whose name is identical to one of ours (Step 9) |
| reference terms covered (by meaning) | How many of our 31 terms the draft has an equivalent, broader or narrower match for (Step 10) |
| draft terms not in reference | Ideas the draft has that we don't, e.g. `Certification` |
| questions claimed answerable | **Claude's own claim** that its design answers each question (not yet proven!) |
| dangling references | Names used but never defined (Step 6) |

```python
from myontograph.drafting import summarize

rows = {v: summarize(drafts[v], reference, alignments[v]) for v in VARIANTS}
print(f"{'':<40}" + "".join(f"{v:>12}" for v in VARIANTS))
print("-" * 76)
for metric in rows["both"]:
    print(f"{metric:<40}" + "".join(f"{str(rows[v][metric]):>12}" for v in VARIANTS))
```

```text
                                               story   questions        both
----------------------------------------------------------------------------
classes                                           17          12          16
object props                                      18          10          16
datatype props                                    17           8          16
exact name matches                                15          13          15
reference terms covered (by meaning)           26/31       22/31       25/31
draft terms not in reference                      23           5          19
questions claimed answerable                     n/a         8/8         8/8
dangling references                                0           0           0
```

> **What you just saw:** Story-only covers the most of our terms but also adds the most extras (23). Questions-only adds almost nothing extra (5)
but misses more of our terms. Both lands in between. There's no "winner": **it's a trade-off between focus and completeness**,
and *you* choose what the graph is for.

---
## Step 12 — Check the competency-question coverage

| | |
|---|---|
| **What** | Show, for each question, which draft terms Claude says are needed to answer it. |
| **Who** | 🤖 Claude made the claim (in Step 4). 🐍 Python verified the named terms exist (Step 6). |
| **Why** | This is how we judge whether an ontology is *fit for purpose*. But it's only a claim: the real proof is running queries on real data (the question-answering experiment). |
| **In → Out** | draft → per-question list of terms |

```python
for qc in drafts["both"].question_coverage:
    print(f"{'✓' if qc.answerable else '✗'} {qc.question}")
    print(f"     needs: {', '.join(qc.terms_used)}")
```

```text
✓ Which suppliers provide parts used, directly or indirectly, in the E-Bike X1?
     needs: Product, hasComponent, SupplyAgreement, agreementPart, agreementSupplier, Supplier, sku
✓ Which products are at risk if VoltCells stops delivering?
     needs: Supplier, organizationName, agreementSupplier, agreementPart, SupplyAgreement, hasComponent, Product
✓ What is the lead time of each part in the E-Bike X1, and which is the longest?
     needs: hasComponent, SupplyAgreement, agreementPart, leadTimeDays, Part
✓ Which parts have only one supplier (single-source risk)?
     needs: Part, SupplyAgreement, agreementPart, agreementSupplier
✓ Which warehouses store Li-ion cells, and in which city are they?
     needs: Warehouse, storesItem, itemCategory, facilityLocatedIn, cityName
✓ Which shipments are in transit to the Lyon plant, and what do they carry?
     needs: Shipment, shipmentStatus, shipmentDestination, Plant, carriesItem, carriedQuantity
✓ Which facilities does Acme Bikes operate, and in which countries?
     needs: Facility, operatedBy, facilityLocatedIn, cityInCountry, Country, countryName
✓ Which shipments left a facility in Poland in March 2026?
     needs: Shipment, shipmentOrigin, facilityLocatedIn, cityInCountry, countryName, departureDate
```

> **What you just saw:** Read CQ8 (*shipments that left a facility in Poland*): the path is `Shipment → shipmentOrigin → Facility → facilityLocatedIn → City
→ cityInCountry → Country`. That's a walk through the graph. In our hand-built ontology, country is just a text attribute on
`Location`, so the same question would need text matching. That's a concrete reason to consider the draft's `City → Country` design.

---
## What this experiment taught us

| What we saw | Step | Lesson |
|---|---|---|
| Claude fills a form; our code writes the OWL | 2, 5 | Structured output gives reliable *syntax*. The form also limits what the LLM can propose. |
| We checked the references in code | 6 | **LLM proposes, code verifies.** This pattern returns in every experiment. |
| All drafts invented a `SupplyAgreement`-like class | 7, 8 | Confirms decision 1. LLMs know standard modeling patterns. |
| Questions-only = focused, story-only = broad | 8, 11 | **Competency questions set the scope.** |
| Exact names matched only about half | 9 | Ontologies are compared by meaning, a task LLMs do well. |
| `operates` vs `operatedBy`, `name` vs `organizationName` | 10 | Many choices are *conventions*. We need a naming style guide. |
| Claude says "8/8 answerable" | 12 | A claim, not proof. Real queries will test it (the question-answering experiment). |
| The draft gives a shipment one item + quantity | 7 | **It exposed a flaw in our ontology** (see decision a below). |

**The big picture:** the LLM is a fast, knowledgeable *proposer and reviewer*. 🧑 **You** stay the decision maker,
because only you know what the graph is for.

---
## 🎯 Key takeaways: patterns to reuse

The table above is *what happened*. These are the lessons to carry into your own projects.

**1. The LLM proposes; code verifies.**
* **Do:** after every LLM call, run deterministic checks before using the result (here: `dangling_references()`).
* **Why:** structured output guarantees the *shape* of an answer, never its *consistency*. A range of `"Component"` with no `Component` class passes every schema.
* **Watch out:** "it worked on this run" proves nothing about the next one. Keep the check even when it finds nothing (Step 6).

**2. The LLM fills a form; code writes the formal syntax.**
* **Do:** never let an LLM write OWL, SQL DDL, Cypher schema or any strict format directly. Have it fill a typed structure (Pydantic → JSON Schema), and generate the syntax in code.
* **Why:** the LLM is good at *meaning* (what to model), code is good at *form* (valid output every time). The JSON in between can be cached, diffed and checked.
* **Watch out:** **the form is also a ceiling.** Anything without a field can't be proposed (no property chains here, so `supplies` was missing in Step 10). Design the form deliberately.

**3. Competency questions set the scope; context adds richness.**
* **Do:** write the questions the graph must answer *before* designing the ontology, and give the LLM both the questions and the domain description.
* **Why:** Step 8: story-only drafts were broad (certifications, carriers, BOM lines nobody asked about); questions-only drafts were focused but thin.
* **Rule of thumb:** *to add a term, first add a question that needs it.* No question, no term.

**4. Compare models by meaning, not by spelling.**
* **Do:** when comparing or merging two schemas, match terms with an LLM and typed match relations (equivalent / broader / narrower / related), and review the non-equivalent ones.
* **Why:** exact names matched only about half the terms (Step 9), yet most had a clear equivalent (`shipsFrom` = `shipmentOrigin`).
* **Watch out:** the interesting findings are in the *non-equivalent* rows: opposite direction (`operates` vs `operatedBy`), different granularity (`Location` vs `City`).

**5. Treat LLM output as a proposal for a human decision, and version the result.**
* **Do:** use the draft as a reviewer would: look for what it found that you missed (here: the shipment quantity flaw), decide explicitly, and record changes in a changelog and a new ontology version.
* **Why:** the LLM doesn't know what the graph is *for*; you do. It's a fast, knowledgeable proposer, not the owner.
* **Watch out:** a "claim" isn't proof. "8/8 questions answerable" (Step 12) is only tested when real queries run (the question-answering experiment).

**6. Save every LLM answer as an artifact.**
* **Do:** cache answers to files (`data/drafts/`), reuse them by default, and re-ask only on purpose (`force=True`).
* **Why:** LLM answers vary between runs. Saved answers make results reproducible, free to re-run, and reviewable in git.

> **In one line:** use the LLM where judgment about *meaning* is needed, wrap it in a typed form, check it with code, and keep a human as the decision maker.

---
## 🧭 Decisions taken

What was merged from the LLM drafts into the official ontology. The result is **v0.2** (see `ontology/CHANGELOG.md`).

| # | Proposal | Choice | Why |
|---|---|---|---|
| a | Shipment quantity: a shipment `carries` many items but has one `quantity` | **Merged:** a shipment carries one item type (`carries` becomes functional) | The draft exposed the flaw: with several items, nobody knows which item the quantity belongs to |
| b | `City` → `Country` instead of `Location` with a country text | **Merged** | CQ7 and CQ8 become graph walks instead of text matching |
| c | `Distributor`, `Carrier` | Not added | No competency question needs them |
| d | `Certification` | Not added | Same: no question needs it |
| e | Bill-of-materials lines with quantities | Not added | It would break the simple transitive `hasComponent` |
| f | Naming style (`operates` vs `operatedBy`, `name` vs `organizationName`) | Keep ours: generic `name`, active verbs | One consistent convention, written down as a style guide |

The rule behind them: **only add what a question needs; to add something, first add the question.**
