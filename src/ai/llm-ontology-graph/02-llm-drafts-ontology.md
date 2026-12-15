---
title: "Module 2 — Let the LLM design an ontology"
layout: layouts/piece.njk
section: ai
group: LLMs, Ontologies and Knowledge Graphs
sectionLabel: AI
order: 2
permalink: /ai/llm-ontology-graph/02-llm-drafts-ontology/
date: 2026-12-15
excerpt: "We ask Claude to design a supply-chain ontology **without showing it ours**, then compare its design with the one we built by hand in Module 1."
---

> 💻 **Code for this module:** [the notebook](https://github.com/nuneskris/learnLLMOntoGraph/blob/main/notebooks/02_llm_drafts_ontology.ipynb) · [`drafting.py`](https://github.com/nuneskris/learnLLMOntoGraph/blob/main/src/ontograph/drafting.py) · [`llm.py`](https://github.com/nuneskris/learnLLMOntoGraph/blob/main/src/ontograph/llm.py) · [all helper code](https://github.com/nuneskris/learnLLMOntoGraph/tree/main/src/ontograph) · [the full project on GitHub](https://github.com/nuneskris/learnLLMOntoGraph)

### In one sentence
We ask Claude to design a supply-chain ontology **without showing it ours**, then compare its design with the one we built by hand in Module 1.

### Why are we doing this?
Building an ontology by hand is slow and needs an expert. LLMs know a lot about modeling. Can one do the first draft?
Even if the answer is "partly", seeing *what it gets right and wrong* teaches us where the LLM belongs in the pipeline.

### Where we are in the project
```
 Module 1          ► Module 2 ◄           Module 3            Module 4         Module 5          Module 6
 Hand-built   →   LLM drafts an    →   LLM extracts    →   Validate    →   Load into   →   Ask questions
 ontology         ontology             facts from text     the facts       Neo4j           in plain English
 (done)           (THIS NOTEBOOK)
```

### Who does what (icons used in every step)
| Icon | Actor | Role in this notebook |
|---|---|---|
| 🧑 | **You** (the human) | Wrote the competency questions; decides what to keep from the LLM's ideas |
| 🐍 | **Python code** (our code in `src/ontograph/`) | Prepares prompts, converts the answer to OWL, checks and compares |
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

> 📌 **Ontology version:** we compare against **v0.1** (the Module 1 ontology, frozen in `ontology/versions/v0.1/`). The changes merged after this module are listed in `ontology/CHANGELOG.md`.
>
> 💰 Claude's answers are saved in `data/drafts/`. Running this notebook again costs nothing. To ask Claude again, pass `force=True`.

---
## Step 1 — Read the inputs we will give Claude

| | |
|---|---|
| **What** | Load the two input files: a short story describing Acme Bikes' supply chain, and the list of competency questions. |
| **Who** | 🧑 You wrote both files (in a real project: a domain expert). 🐍 Python just reads them. |
| **Why** | The LLM can only model what it is told about. These two files are *everything* it will know about our domain. |
| **In → Out** | `data/domain/*.md` → `story` (text) and `questions` (list of 8) |

```python
from ontograph.drafting import load_inputs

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
in Module 1 (a distributor, a freight carrier, certifications, "forty cells per pack").
**The questions** describe the *purpose*: what users will ask the graph. Notice they never mention certifications or distributors.
We'll see that these two inputs pull the design in different directions.

---
## Step 2 — Look at the form Claude must fill in

| | |
|---|---|
| **What** | Show the structure (schema) that Claude's answer must follow: a list of classes, a list of relationships, a list of attributes... |
| **Who** | 🐍 We defined it in Python (`OntologyDraft` in `src/ontograph/drafting.py`). The API enforces it on 🤖 Claude. |
| **Why** | If we let Claude write OWL text freely, it could make syntax errors or invent keywords. With a form, the answer is always well-formed, and our code writes the OWL. |
| **In → Out** | Python class → the form Claude will receive |

```python
from ontograph.drafting import OntologyDraft, DraftClass, DraftObjectProperty, DraftDatatypeProperty, QuestionCoverage

def show_form(model, indent=""):
    print(f"{indent}{model.__name__}")
    for name, field in model.model_fields.items():
        desc = f"   # {field.description}" if field.description else ""
        print(f"{indent}   • {name}: {field.annotation}{desc}".replace("ontograph.drafting.", "").replace("typing.", "")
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
| **Why** | To understand an LLM's answer you must know exactly what it saw. Nothing else goes in, and **our Module 1 ontology is NOT included**: this is a blind test. |
| **In → Out** | story + questions → one prompt text |

```python
from ontograph.drafting import SYSTEM, build_prompt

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
from ontograph.drafting import draft_ontology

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
from ontograph.drafting import save_turtle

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

> **What you just saw:** The same building blocks as Module 1: `a owl:Class`, `rdfs:subClassOf`, `rdfs:domain`, `rdfs:range`, `owl:FunctionalProperty`.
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
from ontograph.drafting import dangling_references

problems = dangling_references(draft)
print("Problems found:", problems if problems else "none, every referenced name is defined")
```

```text
Problems found: none, every referenced name is defined
```

> **What you just saw:** No dangling references this time, but the check stays: the next run might differ. This pattern, where the **LLM proposes and code verifies**,
returns in every later module.

---
## Step 7 — Look at the draft as an ontology

| | |
|---|---|
| **What** | Load the Turtle file with the **same loader we used in Module 1**, and print its class tree and relationships. |
| **Who** | 🐍 Python (`load_ontology()`, reused from Module 1). |
| **Why** | Once converted to OWL, an LLM-made ontology is just another ontology. Our tools treat it exactly like the hand-built one. |
| **In → Out** | `draft_both.ttl` → class tree + relationship list |

```python
from ontograph.ontology import load_ontology, print_class_tree
from ontograph.drafting import DRAFT_DIR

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

> **What you just saw:** Compare it with Module 1's tree. Familiar: `Organization > Supplier / Manufacturer`, `Item > Part / Product`,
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
| **What** | Count how many term names in each draft are *exactly* the same as in our Module 1 ontology. |
| **Who** | 🐍 Python (`exact_overlap()`). |
| **Why** | The obvious way to compare two ontologies is by name. We try it first to see its limits. |
| **In → Out** | draft + our ontology → number of identical names |

```python
from ontograph.drafting import exact_overlap

from ontograph.ontology import V01_DIR
reference = load_ontology(V01_DIR / "supply_chain.ttl")   # our Module 1 ontology, version 0.1 (31 terms)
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
from ontograph.drafting import align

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
from ontograph.drafting import summarize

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
| **Why** | This is how we judge whether an ontology is *fit for purpose*. But it's only a claim: the real proof is running queries on real data (Module 6). |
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
→ cityInCountry → Country`. That's a walk through the graph. In our Module 1 ontology, country is just a text attribute on
`Location`, so the same question would need text matching. That's a concrete reason to consider the draft's `City → Country` design.

---
## What this module taught us

| What we saw | Step | Lesson |
|---|---|---|
| Claude fills a form; our code writes the OWL | 2, 5 | Structured output gives reliable *syntax*. The form also limits what the LLM can propose. |
| We checked the references in code | 6 | **LLM proposes, code verifies.** This pattern returns in every module. |
| All drafts invented a `SupplyAgreement`-like class | 7, 8 | Confirms decision 1. LLMs know standard modeling patterns. |
| Questions-only = focused, story-only = broad | 8, 11 | **Competency questions set the scope.** |
| Exact names matched only about half | 9 | Ontologies are compared by meaning, a task LLMs do well. |
| `operates` vs `operatedBy`, `name` vs `organizationName` | 10 | Many choices are *conventions*. We need a naming style guide. |
| Claude says "8/8 answerable" | 12 | A claim, not proof. Real queries will test it (Module 6). |
| The draft gives a shipment one item + quantity | 7 | **It exposed a flaw in our ontology** (see decision a below). |

**The big picture:** the LLM is a fast, knowledgeable *proposer and reviewer*. 🧑 **You** stay the decision maker,
because only you know what the graph is for.

---
## 🧭 Your decision: what do we merge into the official ontology?
**Who:** 🧑 you. **Why:** the draft is only a suggestion, and `ontology/supply_chain.ttl` stays the single source of truth.

| # | Proposal | Where you saw it | Recommendation |
|---|---|---|---|
| a | **Fix shipment quantity.** In our ontology a shipment `carries` *many* items but has *one* `quantity`. Which item does the quantity belong to? | Step 7 | **Yes.** Make a shipment carry one item type (simplest). The alternative is a `ShipmentLine` class for mixed loads. |
| b | **`City` → `Country`** instead of `Location` with a country text field | Steps 8, 12 | **Yes.** CQ7 and CQ8 become graph walks instead of text matching. |
| c | `Distributor`, `Carrier` | Step 7 | **No.** No question needs them. |
| d | `Certification` | Step 7 | **No**, unless you add a question that needs it. |
| e | Bill-of-materials lines with quantities | Step 8 | **No.** It breaks the simple transitive `hasComponent`. |
| f | Naming style | Step 10 | **Keep ours**: generic `name`, active verbs (`operates`), written down as a style guide. |

A simple rule behind these: **only add what a question needs; to add something, first add the question.**

## ✍️ Optional exercises
* Run `draft_ontology("both", force=True)` and repeat Steps 4–7. Does Claude make the same choices twice?
* Add a 9th question to `data/domain/competency_questions.md`, e.g. *"Which suppliers have an expired certification?"*, then run `draft_ontology("questions", force=True)`. Does `Certification` appear now?
