---
title: "Module 3 — The LLM extracts facts, guided by the ontology"
layout: layouts/piece.njk
section: ai
group: LLMs, Ontologies and Knowledge Graphs
sectionLabel: AI
order: 3
permalink: /ai/llm-ontology-graph/03-ontology-guided-extraction/
date: 2026-12-15
excerpt: "We give Claude a document plus our ontology, and it returns **facts** (who supplies what, which shipment goes where) using **only** the ontology's vocabulary. Then we turn those facts into triples."
---

> 💻 **Code for this module:** [the notebook](https://github.com/nuneskris/learnLLMOntoGraph/blob/main/notebooks/03_ontology_guided_extraction.ipynb) · [`extraction.py`](https://github.com/nuneskris/learnLLMOntoGraph/blob/main/src/ontograph/extraction.py) · [all helper code](https://github.com/nuneskris/learnLLMOntoGraph/tree/main/src/ontograph) · [the full project on GitHub](https://github.com/nuneskris/learnLLMOntoGraph)

### In one sentence
We give Claude a document plus our ontology, and it returns **facts** (who supplies what, which shipment goes where) using
**only** the ontology's vocabulary. Then we turn those facts into triples.

### Why are we doing this?
This is the step that **builds the knowledge graph from text**. Without the ontology, an LLM would invent its own labels
(`provides`, `supplier_of`, `vendor`...) and every document would produce a differently shaped graph. **The ontology is what
makes facts from different documents fit together.**

### Where we are in the project
```
 Module 1          Module 2         ► Module 3 ◄          Module 4         Module 5          Module 6
 Hand-built   →   LLM drafts an  →   LLM extracts    →   Validate    →   Load into   →   Ask questions
 ontology         ontology           facts from text     the facts       Neo4j           in plain English
 (done)           (done)             (THIS NOTEBOOK)
```

### Who does what
| Icon | Actor | Role in this notebook |
|---|---|---|
| 🧑 | **You** | Own the ontology; decide how to handle conflicts and duplicates (decision point at the end) |
| 🐍 | **Python code** (`src/ontograph/extraction.py`) | Builds the form and prompt *from the ontology*, converts answers to triples, checks them, merges documents |
| 🤖 | **Claude** | Reads each document and extracts facts |

### Words you'll meet
| Term | Meaning here |
|---|---|
| **Extraction** | Turning free text into structured facts. |
| **Entity** | One real-world thing found in the text (VoltCells, the Lyon plant, shipment SH-1042). In OWL terms an *individual*; in Neo4j, a *node*. |
| **Fact** | A relation between two entities (`SH-1042 shipsTo Lyon plant`) or an attribute value (`SH-1042 quantity 20000`). |
| **Evidence** | The exact quote from the document that supports a fact. It lets a human check any fact in seconds. |
| **Enum** | A field that may only take values from a fixed list, e.g. `predicate` must be one of our 11 relation names. |
| **Entity resolution** | Deciding that two mentions are the same thing ("VoltCells Ltd" = "VoltCells Sp. z o.o."). |
| **Base fact vs derived fact** | Base: stated in the text. Derived: computable from base facts (e.g. `supplies`, via the property chain). |

> 📌 **Ontology version:** this module uses **v0.2**, the current `ontology/supply_chain.ttl`. v0.2 includes the
> *provisional* Module 2 merges (`City`→`Country`, single-item shipments). If you decide differently on those,
> we edit the ontology and re-run; the code adapts automatically.
>
> 💰 Claude's answers are saved in `data/extracted/`. Re-running costs nothing; pass `force=True` to ask again.

---
## Step 1 — Load the current ontology (v0.2)

| | |
|---|---|
| **What** | Load `ontology/supply_chain.ttl` and print what changed since Module 1. |
| **Who** | 🐍 Python (same `load_ontology()` as before). |
| **Why** | The extraction will be generated from this file, so we need to know exactly what's in it. |
| **In → Out** | `supply_chain.ttl` → `onto` |

```python
from ontograph.ontology import load_ontology, print_class_tree, ONTOLOGY_DIR

onto = load_ontology()           # no path = the current version
changelog = (ONTOLOGY_DIR / "CHANGELOG.md").read_text(encoding="utf-8")
print(changelog.split("## v0.1")[0])
print("CLASS TREE (v0.2)")
print_class_tree(onto)
```

```text
# Ontology changelog

`ontology/supply_chain.ttl` is always the **current** version. Older versions are frozen in `ontology/versions/`
so the notebooks that teach them stay reproducible.

## v0.2 (Module 2 merge, provisional: user to confirm)
Merged from the LLM drafts in Module 2:
- **Removed** `Location` and the `country` text attribute.
- **Added** `City` and `Country` classes, and `inCountry` (City → Country, functional).
  `locatedIn` now points to `City`. *Why:* CQ7/CQ8 ("facilities in which countries", "shipments from Poland") become graph walks instead of text matching.
- **Changed** `carries` to functional: a shipment carries one item type. *Why:* v0.1 let a shipment carry many items
  but have one `quantity`, so it was ambiguous which item the quantity belonged to. The flaw was found by the LLM draft.

Not merged (no competency question needs them): Distributor, Carrier, Certification, bill-of-materials lines.
Naming style kept: generic `name`, active verbs (`operates`, not `operatedBy`).


CLASS TREE (v0.2)
City
Country
Facility
    └─ Plant
    └─ Warehouse
Item
    └─ Part
    └─ Product
Organization
    └─ Manufacturer
    └─ Supplier
Shipment
SupplyAgreement
```

> **What you just saw:** `Location` is gone, replaced by `City` and `Country`, and `carries` is now single-valued. Everything else is as in Module 1.

---
## Step 2 — Decide which ontology terms Claude may use

| | |
|---|---|
| **What** | From the ontology, pick the classes, relations and attributes the extractor is allowed to use, and list the ones we leave out. |
| **Who** | 🐍 Python (`extraction_vocabulary()`), following a rule we chose. |
| **Why** | **Rule: extract only base facts.** `supplies` can be *computed* from agreements (property chain), and `suppliedBy` is just `supplies` backwards. If the LLM also produced them, they could contradict the base facts. |
| **In → Out** | `onto` → allowed terms + excluded terms with reasons |

```python
from ontograph.extraction import extraction_vocabulary

vocab = extraction_vocabulary(onto)
print("Classes Claude may use:   ", ", ".join(vocab["classes"]))
print("Relations Claude may use: ", ", ".join(vocab["relations"]))
print("Attributes Claude may use:", ", ".join(vocab["attributes"]))
print("\nLeft out on purpose:")
for name, reason in vocab["excluded"].items():
    print(f"   {name:<12} {reason}")
```

```text
Classes Claude may use:    City, Country, Facility, Item, Manufacturer, Organization, Part, Plant, Product, Shipment, Supplier, SupplyAgreement, Warehouse
Relations Claude may use:  carries, coversPart, hasAgreement, hasComponent, inCountry, locatedIn, manufactures, operates, shipsFrom, shipsTo, stores
Attributes Claude may use: leadTimeDays, name, quantity, shipDate, sku, status

Left out on purpose:
   suppliedBy   inverse of 'supplies' (computed, not extracted)
   supplies     derived from hasAgreement -> coversPart (computed, not extracted)
```

> **What you just saw:** Claude may use 13 classes, 11 relations and 6 attributes. Two relations are held back because they are **derived**:
the system computes them, the LLM doesn't guess them. General principle: **let the LLM do what only an LLM can (read text);
let code and reasoners do what can be computed.**

---
## Step 3 — Generate the extraction form from the ontology

| | |
|---|---|
| **What** | Build the Pydantic form (schema) Claude must fill in. The allowed class, relation and attribute names come straight from Step 2. |
| **Who** | 🐍 Python (`build_schema()` uses `pydantic.create_model`, so the form is built at runtime, not typed by hand). |
| **Why** | In Module 2 the form was fixed. Here it is **generated from the ontology**: add a class to the `.ttl` file and the form accepts it on the next run. The ontology really is the contract. |
| **In → Out** | allowed terms → form with 3 lists: entities, relations, attributes |

```python
from ontograph.extraction import build_schema

Extraction = build_schema(onto)
schema = Extraction.model_json_schema()
for part in ("Entity", "Relation", "Attribute"):
    print(part)
    for field, spec in schema["$defs"][part]["properties"].items():
        allowed = f"   ← one of {len(spec['enum'])}: {', '.join(spec['enum'])}" if "enum" in spec else ""
        print(f"   • {field}: {spec.get('description', '')}{allowed}")
    print()
```

```text
Entity
   • id: Short snake_case id, unique within this extraction, e.g. 'voltcells'
   • name: The entity's name as a person would say it
   • type: The MOST SPECIFIC ontology class that fits   ← one of 13: City, Country, Facility, Item, Manufacturer, Organization, Part, Plant, Product, Shipment, Supplier, SupplyAgreement, Warehouse

Relation
   • subject: id of the subject entity
   • predicate: Ontology relation   ← one of 11: carries, coversPart, hasAgreement, hasComponent, inCountry, locatedIn, manufactures, operates, shipsFrom, shipsTo, stores
   • object: id of the object entity
   • evidence: Short verbatim quote from the text that states this fact

Attribute
   • subject: id of the entity
   • property: Ontology attribute   ← one of 6: leadTimeDays, name, quantity, shipDate, sku, status
   • value: Normalized value: integers as plain digits (20000), dates as YYYY-MM-DD
   • evidence: Short verbatim quote from the text that states this fact
```

> **What you just saw:** Three lists to fill: **entities** (id, name, type), **relations** (subject, predicate, object, evidence) and **attributes**
(subject, property, value, evidence). `type`, `predicate` and `property` are **enums**: the API will not let Claude answer
with a name outside the ontology. So Claude *can't* write `vendorOf` or `Distributor`.
It *can* still put a valid relation between the wrong kinds of things (e.g. a Plant that `stores` something). Catching
that is Module 4's job.

---
## Step 4 — Generate the prompt from the ontology

| | |
|---|---|
| **What** | Render the ontology as readable text (with each term's description from the `.ttl` comments) and wrap it, with the document, into the prompt. |
| **Who** | 🐍 Python (`describe_ontology()`, `build_prompt()`). |
| **Why** | The form (Step 3) tells Claude *which names* exist; the prompt tells it *what they mean*. The `rdfs:comment` texts we wrote in the ontology now double as instructions for the LLM. |
| **In → Out** | `onto` → ontology description + rules → prompt |

```python
from ontograph.extraction import SYSTEM, describe_ontology

print("=== SYSTEM PROMPT ===")
print(SYSTEM)
print("\n=== ONTOLOGY AS CLAUDE SEES IT (inside <ontology> tags) ===")
print(describe_ontology(onto))
```

```text
=== SYSTEM PROMPT ===
You extract facts from documents into a knowledge graph that follows a fixed ontology.
Rules:
- Use only the classes, relations and attributes of the ontology below. Never invent new ones.
- Create one entity for each real-world thing the text mentions that fits an ontology class.
- Type each entity with the most specific class the text supports.
- Extract only facts the text states or directly implies. Do not guess or add outside knowledge.
- Every relation and attribute needs an evidence quote copied from the text.
- If the text contains no fact for some part of the ontology, simply extract nothing for it.

=== ONTOLOGY AS CLAUDE SEES IT (inside <ontology> tags) ===
CLASSES (indented = subclass of the line above):
- City: A city where facilities are located.
- Country: A country. A node of its own, so 'everything in Poland' is a graph walk, not text matching.
- Facility: A physical site operated by an organization.
  - Plant: A facility where things are produced.
  - Warehouse: A facility where items are stored.
- Item: Any physical thing that moves through the supply chain.
  - Part: A component or raw material used to build something else.
  - Product: A finished good sold to customers.
- Organization: Any company participating in the supply chain.
  - Manufacturer: An organization that manufactures finished products.
  - Supplier: An organization that supplies parts.
- Shipment: A movement of items from one facility to another.
- SupplyAgreement: Terms under which one supplier provides one part (lead time, ...). A relationship promoted to a class.

RELATIONS (subject class -> object class):
- carries: Shipment -> Item [at most one per subject]. Functional (v0.2): a shipment carries exactly one item type, so its quantity is unambiguous.
- coversPart: SupplyAgreement -> Part [at most one per subject]. Functional: one agreement is about exactly one part.
- hasAgreement: Supplier -> SupplyAgreement.
- hasComponent: Item -> Part. Bill of materials. Transitive: if A has B and B has C, then A has C.
- inCountry: City -> Country [at most one per subject]. Functional: a city is in exactly one country.
- locatedIn: Facility -> City [at most one per subject]. Functional: a facility is in exactly one city.
- manufactures: Manufacturer -> Product.
- operates: Organization -> Facility.
- shipsFrom: Shipment -> Facility [at most one per subject].
- shipsTo: Shipment -> Facility [at most one per subject].
- stores: Warehouse -> Item.

ATTRIBUTES (on class, datatype):
- leadTimeDays (on SupplyAgreement, integer). Days from order to delivery under this agreement. Lives on the agreement, i.e. on the (supplier, part) pair.
- name (on any class, string). Human-readable name. No domain: anything may have a name.
- quantity (on Shipment, integer). Number of units of the (single) item the shipment carries.
- shipDate (on Shipment, date).
- sku (on Item, string).
- status (on Shipment, string).
```

> **What you just saw:** This is everything Claude knows about our model. Notice two things:
**(1)** we never explain *how* to model a supply agreement. The only hint is the description of `SupplyAgreement`
(*"terms under which one supplier provides one part"*). We'll see if that's enough.
**(2)** "[at most one per subject]" tells Claude about functional properties in plain words.

---
## Step 5 — Extract facts from the story

| | |
|---|---|
| **What** | Send the story plus the ontology to Claude and receive the filled-in form. |
| **Who** | 🤖 Claude reads and extracts. 🐍 `llm.parse()` enforces the form. |
| **Why** | The core of the module: from unstructured text to structured facts. |
| **In → Out** | story + ontology → extraction (saved as `data/extracted/story.json`) |

```python
from ontograph.extraction import read_document, extract

story_text = read_document("supply_chain_story.md")
story = extract(story_text, onto, "story")          # cached; force=True asks Claude again

print(f"{len(story.entities)} entities, {len(story.relations)} relations, {len(story.attributes)} attributes\n")
print(f"{'id':<28}{'type':<17}name")
for e in sorted(story.entities, key=lambda e: (e.type, e.id)):
    print(f"{e.id:<28}{e.type:<17}{e.name}")
```

```text
43 entities, 48 relations, 17 attributes

id                          type             name
brescia                     City             Brescia
lyon                        City             Lyon
macon                       City             Mâcon
porto                       City             Porto
shenzhen                    City             Shenzhen
tallinn                     City             Tallinn
valencia                    City             Valencia
wroclaw                     City             Wrocław
china                       Country          China
estonia                     Country          Estonia
france                      Country          France
italy                       Country          Italy
poland                      Country          Poland
portugal                    Country          Portugal
spain                       Country          Spain
acme_bikes                  Manufacturer     Acme Bikes
rhone_freight               Organization     Rhône Freight
velo_distribution           Organization     Velo Distribution
bms_12                      Part             battery management board BMS-12
bp_300                      Part             battery pack BP-300
bp_500                      Part             battery pack BP-500
cl_21700                    Part             Li-ion cell 21700
fr_al7                      Part             aluminium frame FR-AL7
hm_250                      Part             hub motor HM-250
acme_lyon_plant             Plant            Acme plant in Lyon
acme_porto_plant            Plant            Acme plant in Porto
ferro_brescia_plant         Plant            Ferro Frames plant in Brescia
city_c2                     Product          City C2
ebike_x1                    Product          E-Bike X1
sh_1042                     Shipment         SH-1042
sh_1043                     Shipment         SH-1043
alu_tech                    Supplier         Alu Tech
circuitra                   Supplier         Circuitra
driveco                     Supplier         DriveCo
ferro_frames                Supplier         Ferro Frames
voltcells                   Supplier         VoltCells Ltd
agr_alutech_frames          SupplyAgreement  Alu Tech FR-AL7 supply agreement
agr_circuitra_bms           SupplyAgreement  Circuitra BMS supply agreement
agr_driveco_motors          SupplyAgreement  DriveCo hub motor supply agreement
agr_ferro_frames            SupplyAgreement  Ferro Frames FR-AL7 supply agreement
agr_voltcells_cells         SupplyAgreement  VoltCells 21700 cell supply agreement
acme_macon_warehouse        Warehouse        Acme central warehouse in Mâcon
voltcells_wroclaw_warehouse Warehouse        VoltCells warehouse in Wrocław
```

> **What you just saw:** Every company, plant, warehouse, city, country, part, shipment, and **five `SupplyAgreement` entities**, one per supplier–part pair,
exactly the pattern from decision 1, worked out from the ontology description alone.
Look at `velo_distribution` and `rhone_freight`: typed as plain **`Organization`**. The story calls them a distributor and a carrier,
but our ontology has no such classes, so Claude correctly fell back to the closest more general class.

---
## Step 6 — Read the facts and their evidence

| | |
|---|---|
| **What** | Print each extracted relation and attribute with the quote that supports it. |
| **Who** | 🐍 Python prints. 🧑 You can spot-check any fact against the story. |
| **Why** | Evidence makes LLM output **auditable**: a reviewer doesn't have to re-read the whole document, just the quote. |
| **In → Out** | extraction → readable fact list |

```python
print("RELATIONS")
for r in story.relations:
    print(f"  ({r.subject}) -{r.predicate}-> ({r.object})\n        \"{r.evidence}\"")
print("\nATTRIBUTES")
for a in story.attributes:
    print(f"  {a.subject}.{a.property} = {a.value}      \"{a.evidence}\"")
```

```text
RELATIONS
  (acme_bikes) -manufactures-> (ebike_x1)
        "Its flagship product, the E-Bike X1 (SKU EB-X1),"
  (acme_bikes) -manufactures-> (city_c2)
        "A second, smaller plant in Porto, Portugal builds the City C2 commuter bike."
  (acme_bikes) -operates-> (acme_lyon_plant)
        "is assembled at the Acme plant in Lyon, France"
  (acme_bikes) -operates-> (acme_porto_plant)
        "A second, smaller plant in Porto, Portugal"
  (acme_bikes) -operates-> (acme_macon_warehouse)
        "Acme's central warehouse in Mâcon, France"
  (acme_lyon_plant) -locatedIn-> (lyon)
        "the Acme plant in Lyon, France"
  (acme_porto_plant) -locatedIn-> (porto)
        "smaller plant in Porto, Portugal"
  (acme_macon_warehouse) -locatedIn-> (macon)
        "central warehouse in Mâcon, France"
  (lyon) -inCountry-> (france)
        "Lyon, France"
  (porto) -inCountry-> (portugal)
        "Porto, Portugal"
  (macon) -inCountry-> (france)
        "Mâcon, France"
  (wroclaw) -inCountry-> (poland)
        "Wrocław, Poland"
  (brescia) -inCountry-> (italy)
        "Brescia, Italy"
  (valencia) -inCountry-> (spain)
        "Valencia, Spain"
  (shenzhen) -inCountry-> (china)
        "Shenzhen, China"
  (tallinn) -inCountry-> (estonia)
        "Tallinn, Estonia"
  (acme_macon_warehouse) -stores-> (ebike_x1)
        "Finished bikes are stored at Acme's central warehouse in Mâcon"
  (acme_macon_warehouse) -stores-> (city_c2)
        "Finished bikes are stored at Acme's central warehouse in Mâcon"
  (ebike_x1) -hasComponent-> (bp_500)
        "Each E-Bike X1 is built from a battery pack (BP-500)"
  (ebike_x1) -hasComponent-> (fr_al7)
        "an aluminium frame (FR-AL7)"
  (ebike_x1) -hasComponent-> (hm_250)
        "and a hub motor (HM-250)"
  (bp_500) -hasComponent-> (cl_21700)
        "The battery pack itself is assembled from forty Li-ion cells of type 21700 (CL-21700)"
  (bp_500) -hasComponent-> (bms_12)
        "and a battery management board (BMS-12)"
  (city_c2) -hasComponent-> (hm_250)
        "The City C2 uses the same hub motor and frame"
  (city_c2) -hasComponent-> (fr_al7)
        "The City C2 uses the same hub motor and frame"
  (city_c2) -hasComponent-> (bp_300)
        "a smaller battery pack (BP-300)"
  (bp_300) -hasComponent-> (cl_21700)
        "smaller battery pack (BP-300) built from the same 21700 cells"
  (voltcells) -hasAgreement-> (agr_voltcells_cells)
        "under its supply agreement with Acme the lead time is 21 days"
  (agr_voltcells_cells) -coversPart-> (cl_21700)
        "is the only source of the 21700 cells; under its supply agreement"
  (ferro_frames) -hasAgreement-> (agr_ferro_frames)
        "Ferro Frames in Brescia, Italy supplies the aluminium frames with a lead time of 35 days"
  (agr_ferro_frames) -coversPart-> (fr_al7)
        "supplies the aluminium frames with a lead time of 35 days"
  (alu_tech) -hasAgreement-> (agr_alutech_frames)
        "Alu Tech in Valencia, Spain, also supplies FR-AL7 frames with a lead time of 28 days"
  (agr_alutech_frames) -coversPart-> (fr_al7)
        "also supplies FR-AL7 frames with a lead time of 28 days"
  (driveco) -hasAgreement-> (agr_driveco_motors)
        "Hub motors come from DriveCo in Shenzhen, China with a 60-day lead time"
  (agr_driveco_motors) -coversPart-> (hm_250)
        "Hub motors come from DriveCo"
  (circuitra) -hasAgreement-> (agr_circuitra_bms)
        "the BMS boards from Circuitra in Tallinn, Estonia with 14 days"
  (agr_circuitra_bms) -coversPart-> (bms_12)
        "the BMS boards from Circuitra"
  (voltcells) -operates-> (voltcells_wroclaw_warehouse)
        "VoltCells operates its own warehouse in Wrocław"
  (voltcells_wroclaw_warehouse) -locatedIn-> (wroclaw)
        "its own warehouse in Wrocław"
  (voltcells_wroclaw_warehouse) -stores-> (cl_21700)
        "which stores cells ready for shipping"
  (ferro_frames) -operates-> (ferro_brescia_plant)
        "Ferro Frames' plant in Brescia"
  (ferro_brescia_plant) -locatedIn-> (brescia)
        "Ferro Frames' plant in Brescia"
  (sh_1042) -shipsFrom-> (voltcells_wroclaw_warehouse)
        "shipment SH-1042 left the VoltCells warehouse in Wrocław"
  (sh_1042) -shipsTo-> (acme_lyon_plant)
        "to the Acme plant in Lyon"
  (sh_1042) -carries-> (cl_21700)
        "carrying 20,000 CL-21700 cells"
  (sh_1043) -carries-> (fr_al7)
        "Shipment SH-1043 carried 500 FR-AL7 frames"
  (sh_1043) -shipsFrom-> (ferro_brescia_plant)
        "from Ferro Frames' plant in Brescia"
  (sh_1043) -shipsTo-> (acme_lyon_plant)
        "from Ferro Frames' plant in Brescia to Lyon"

ATTRIBUTES
  ebike_x1.sku = EB-X1      "E-Bike X1 (SKU EB-X1)"
  bp_500.sku = BP-500      "a battery pack (BP-500)"
  fr_al7.sku = FR-AL7      "an aluminium frame (FR-AL7)"
  hm_250.sku = HM-250      "a hub motor (HM-250)"
  cl_21700.sku = CL-21700      "Li-ion cells of type 21700 (CL-21700)"
  bms_12.sku = BMS-12      "a battery management board (BMS-12)"
  bp_300.sku = BP-300      "a smaller battery pack (BP-300)"
  agr_voltcells_cells.leadTimeDays = 21      "the lead time is 21 days"
  agr_ferro_frames.leadTimeDays = 35      "with a lead time of 35 days"
  agr_alutech_frames.leadTimeDays = 28      "with a lead time of 28 days"
  agr_driveco_motors.leadTimeDays = 60      "with a 60-day lead time"
  agr_circuitra_bms.leadTimeDays = 14      "Circuitra in Tallinn, Estonia with 14 days"
  sh_1042.shipDate = 2026-03-03      "on 3 March 2026"
  sh_1042.quantity = 20000      "carrying 20,000 CL-21700 cells"
  sh_1042.status = in transit      "is currently in transit"
  sh_1043.quantity = 500      "carried 500 FR-AL7 frames"
  sh_1043.status = delivered      "was delivered on 10 March 2026"
```

> **What you just saw:** Check a few: `bp_500 -hasComponent-> cl_21700` ("assembled from forty Li-ion cells"), `agr_alutech_frames.leadTimeDays = 28`.
Values were normalized as the form asked (`20,000` → `20000`, `3 March 2026` → `2026-03-03`).
Also notice what Claude **did not** extract (next step).

---
## Step 7 — What was *not* extracted, and why

| | |
|---|---|
| **What** | Compare the story with the extraction and list information that didn't make it into the facts. |
| **Who** | 🧑 a human review (done here for you). |
| **Why** | An ontology limits what can be *said*. It's important to know what you are losing. |
| **In → Out** | story vs extraction → list of gaps |

| In the story | Extracted? | Reason |
|---|---|---|
| "Velo Distribution, a **distributor** that sells them to bike shops" | Only as a plain `Organization`, no relations | No `Distributor` class or `distributes` relation (decision c) |
| "moved by freight **carriers** such as Rhône Freight" | Only as a plain `Organization` | No `Carrier` class (decision c) |
| "assembled from **forty** Li-ion cells" | The component link yes, the *40* no | No bill-of-materials quantity (decision e) |
| "VoltCells holds an **ISO 9001** certification; DriveCo's expired" | No | No `Certification` (decision d) |
| SH-1043 "was **delivered on 10 March** 2026" | Status yes, date no | Only `shipDate` exists, no delivery date |
| "The **Lyon plant** also keeps a small buffer stock of cells" | **No** | `stores` is only allowed for `Warehouse`. Claude respected the ontology and dropped a *true* fact. |
| "VoltCells Ltd, **based in** Wrocław" | No | No "headquartered in" relation; only *facilities* have a location |

The last-but-one row is worth pausing on. In **Module 1** a Plant that `stores` made the OWL reasoner conclude
*"so the plant is a Warehouse"*. Here the LLM went the other way and **didn't record the fact at all**. Both happen because our ontology
says only warehouses store things. Maybe *the ontology* is wrong (the Module 2 draft had `storesItem` on any `Facility`).

---
## Step 8 — Convert the extraction into triples

| | |
|---|---|
| **What** | Turn entities, relations and attributes into RDF triples, converting each value to the attribute's data type, and report mechanical problems. |
| **Who** | 🐍 Python (`to_graph()`). |
| **Why** | Triples are the format the reasoner, the validator (Module 4) and the Neo4j loader (Module 5) understand. Type conversion is also a first check: `"twenty thousand"` would fail as an integer. |
| **In → Out** | extraction → RDF graph + problem list → `data/extracted/story.ttl` |

```python
from ontograph.extraction import to_graph, EXTRACT_DIR

g_story, problems = to_graph(story, onto)
g_story.serialize(EXTRACT_DIR / "story.ttl", format="turtle")
print(f"{len(g_story)} triples   mechanical problems: {problems or 'none'}\n")

ttl = g_story.serialize(format="turtle")
for block in ttl.split("\n\n"):
    if block.startswith(("ex:agr_voltcells_cells", "ex:sh_1042")):
        print(block, "\n")
```

```text
151 triples   mechanical problems: none

ex:sh_1042 a sc:Shipment ;
    sc:carries ex:cl_21700 ;
    sc:name "SH-1042"^^xsd:string ;
    sc:quantity 20000 ;
    sc:shipDate "2026-03-03"^^xsd:date ;
    sc:shipsFrom ex:voltcells_wroclaw_warehouse ;
    sc:shipsTo ex:acme_lyon_plant ;
    sc:status "in transit"^^xsd:string . 

ex:agr_voltcells_cells a sc:SupplyAgreement ;
    sc:coversPart ex:cl_21700 ;
    sc:leadTimeDays 21 ;
    sc:name "VoltCells 21700 cell supply agreement"^^xsd:string .
```

> **What you just saw:** Every fact is now a triple in the same `sc:` vocabulary as the ontology. `ex:` marks **data** (individuals), `sc:` marks
**schema** (ontology terms). Note `"20000"^^xsd:integer`: a real typed number, not text. No mechanical problems: every id
Claude referenced was defined, and every value converted cleanly.

---
## Step 9 — A second document: an email from VoltCells

| | |
|---|---|
| **What** | Read a short email from the supplier with news: a delayed shipment, a new warehouse, a changed lead time. |
| **Who** | 🧑 Written for this exercise. 🐍 Python reads it. |
| **Why** | Real knowledge graphs grow from many documents. A second document brings the two hardest problems: **the same thing under different names**, and **facts that contradict each other**. |
| **In → Out** | `email_voltcells_update.md` → text |

```python
email_text = read_document("email_voltcells_update.md")
print(email_text)
```

```text
From: logistics@voltcells.example
To: purchasing@acmebikes.example
Date: 20 March 2026
Subject: SH-1042 delay, new Poznań warehouse, updated lead time

Dear Acme purchasing team,

A quick update from VoltCells Sp. z o.o.

1. Shipment SH-1042 (20,000 x 21700 cells for your Lyon plant) is held at the German border for a
   customs check. Its status is now "delayed"; we expect release within a week.

2. We have opened a second warehouse in Poznań, Poland. It already stores 21700 cells, and from now on
   it will serve your Porto plant. The first shipment from Poznań, SH-1051, left on 18 March 2026 with
   15,000 cells bound for Porto.

3. Due to raw-material shortages, the lead time under our supply agreement for 21700 cells increases
   from 21 to 28 days, effective 1 April 2026.

Kind regards,
VoltCells logistics
```

> **What you just saw:** Same world, different wording: "VoltCells **Sp. z o.o.**" (the story said "VoltCells **Ltd**"), "**21700 cells**" (the story said
"Li-ion cells of type 21700 (CL-21700)"), "your Lyon plant". And two updates that **contradict** the story:
SH-1042 is now *delayed* (story: *in transit*), and the lead time goes *from 21 to 28 days, effective 1 April*.

---
## Step 10 — Extract the email on its own, and see the duplicates

| | |
|---|---|
| **What** | Extract the email exactly like the story, then look for entities that are probably the same as story entities but got a different id. |
| **Who** | 🤖 Claude extracts. 🐍 Python flags likely duplicates (`likely_duplicates()`: compatible types + a shared distinctive word). |
| **Why** | If two ids denote one thing, the graph splits it in two. Queries would then miss facts: the Lyon plant's shipments would hang off a second, disconnected Lyon-plant node. |
| **In → Out** | email → extraction → list of suspected duplicates |

```python
from ontograph.extraction import entity_list, likely_duplicates

email_alone = extract(email_text, onto, "email_alone")
story_entities = entity_list(story)

print("Same id in both documents (merge automatically):")
same = sorted({e["id"] for e in entity_list(email_alone)} & {e["id"] for e in story_entities})
print("   ", ", ".join(same))
print("\nProbably the same thing, but DIFFERENT ids (would become duplicate nodes):")
for k, n in likely_duplicates(story_entities, entity_list(email_alone), onto):
    print(f"   story: {k['id']:<22}({k['type']:<15})  email: {n['id']:<18}({n['type']})")
```

```text
Same id in both documents (merge automatically):
    lyon, poland, porto, sh_1042, voltcells

Probably the same thing, but DIFFERENT ids (would become duplicate nodes):
   story: acme_bikes            (Manufacturer   )  email: acme              (Organization)
   story: cl_21700              (Part           )  email: cells_21700       (Part)
   story: acme_lyon_plant       (Plant          )  email: lyon_plant        (Plant)
   story: acme_porto_plant      (Plant          )  email: porto_plant       (Plant)
   story: agr_voltcells_cells   (SupplyAgreement)  email: agreement_21700   (SupplyAgreement)
```

> **What you just saw:** Some ids matched by luck (`voltcells`, `sh_1042`, `poland`). Five did not: `acme` vs `acme_bikes`, `cells_21700` vs `cl_21700`,
two plants, and the supply agreement. Notice `acme` was typed **`Organization`** from the email (which never says Acme
manufactures anything) but **`Manufacturer`** from the story. The check still paired them, because it uses the **class hierarchy**:
an `Organization` *may* be a `Manufacturer`.

---
## Step 11 — Extract the email again, telling Claude what already exists

| | |
|---|---|
| **What** | Re-run the extraction, this time adding the list of known entities (from the story) to the prompt, with the instruction to reuse their ids. |
| **Who** | 🐍 Python adds a `<known_entities>` section to the prompt. 🤖 Claude does the matching while it reads. |
| **Why** | The simplest fix for duplicates: let the LLM resolve names in context. It understands that "21700 cells" and "Li-ion cell 21700 (CL-21700)" are the same part. |
| **In → Out** | email + known entities → extraction with reused ids |

```python
email = extract(email_text, onto, "email_with_known", known_entities=story_entities)

known_ids = {e["id"] for e in story_entities}
print("Reused existing ids:", ", ".join(sorted(e.id for e in email.entities if e.id in known_ids)))
print("New entities:       ", ", ".join(sorted(e.id for e in email.entities if e.id not in known_ids)))
print("\nStill flagged by the heuristic:")
for k, n in likely_duplicates(story_entities, entity_list(email), onto):
    print(f"   story: {k['id']:<28} email: {n['id']}")
```

```text
Reused existing ids: acme_lyon_plant, acme_porto_plant, agr_voltcells_cells, cl_21700, poland, sh_1042, voltcells
New entities:        poznan, sh_1051, voltcells_poznan_warehouse

Still flagged by the heuristic:
   story: voltcells_wroclaw_warehouse  email: voltcells_poznan_warehouse
```

> **What you just saw:** Now `cl_21700`, `acme_lyon_plant`, `acme_porto_plant` and `agr_voltcells_cells` are reused, and only genuinely new things got new ids
(`poznan`, the Poznań warehouse, shipment `sh_1051`). One pair is still flagged: the **Wrocław** and **Poznań** warehouses share the word
"voltcells". That's a **false positive**: they really are two warehouses. Cheap heuristics are good at *raising* suspicion but bad at
*deciding*; a human (or an LLM judge) has to confirm.

---
## Step 12 — Merge both documents, and find the conflicts

| | |
|---|---|
| **What** | Combine the story's triples and the email's triples into one graph, then list every attribute that now has more than one value. |
| **Who** | 🐍 Python (`merge()`, `multi_valued()`). |
| **Why** | Merging is where the documents disagree. A graph that silently holds "lead time 21" **and** "lead time 28" for the same agreement will give inconsistent answers. |
| **In → Out** | 2 graphs → 1 merged graph (`data/extracted/merged.ttl`) + list of conflicts |

```python
from ontograph.extraction import merge, multi_valued

g_email, problems = to_graph(email, onto)
g_email.serialize(EXTRACT_DIR / "email.ttl", format="turtle")
merged = merge([g_story, g_email])
merged.serialize(EXTRACT_DIR / "merged.ttl", format="turtle")
print(f"story: {len(g_story)} triples + email: {len(g_email)} triples -> merged: {len(merged)} triples "
      f"(overlap: {len(g_story) + len(g_email) - len(merged)})\n")

print("CONFLICTS (same entity, same attribute, different values):")
for (subject, attribute), values in multi_valued(merged).items():
    print(f"   {subject}.{attribute}: {values}")

ev = {a.subject + "." + a.property: a.evidence for a in email.attributes}
print("\nThe email's evidence for the new values:")
for key in ("agr_voltcells_cells.leadTimeDays", "sh_1042.status"):
    print(f"   {key}: \"{ev[key]}\"")
```

```text
story: 151 triples + email: 36 triples -> merged: 168 triples (overlap: 19)

CONFLICTS (same entity, same attribute, different values):
   sh_1042.status: ['delayed', 'in transit']
   agr_voltcells_cells.leadTimeDays: ['21', '28']

The email's evidence for the new values:
   agr_voltcells_cells.leadTimeDays: "increases from 21 to 28 days, effective 1 April 2026"
   sh_1042.status: "Its status is now "delayed""
```

> **What you just saw:** Two conflicts, and they are different in nature:
**Status** (`in transit` → `delayed`) is a *newer observation of a changing state*: the latest one is probably right.
**Lead time** (`21` → `28`) is a *change with an effective date* ("effective 1 April 2026"): both are true, at different times.
Our ontology has no way to say *when* a fact holds, so Claude just wrote `28`, and the date was lost.
**The graph can't tell which value to believe. That's a design decision (below) and the starting point of Module 4.**

---
## What this module taught us

| What we saw | Step | Lesson |
|---|---|---|
| Form and prompt are **generated from the ontology** | 3, 4 | The ontology is the single contract: change the `.ttl`, the LLM's vocabulary follows. |
| Derived relations (`supplies`, `suppliedBy`) are not extracted | 2 | LLM reads text; code and reasoners compute. Don't ask the LLM for what can be derived. |
| Claude built the `SupplyAgreement` pattern from a one-line description | 5 | Good `rdfs:comment`s are prompt engineering. |
| Distributor / carrier fell back to `Organization`; 40 cells, certification, delivery date dropped | 5, 7 | The ontology limits what can be *said*. Gaps are invisible unless you look. |
| Lyon plant's buffer stock not extracted | 7 | A too-strict domain (`stores` → `Warehouse`) loses true facts. |
| Every fact carries a quote | 6 | Evidence makes LLM output auditable. |
| Enums block invented names, but not wrong combinations | 3 | Structured output ≠ correct facts. Validation is still needed (Module 4). |
| Separate extractions created duplicates; known-entity hints fixed them | 10, 11 | **Entity resolution** is unavoidable when merging documents. |
| The heuristic flagged two different warehouses | 11 | Matching rules suggest; something smarter must decide. |
| Lead time 21 vs 28, status in transit vs delayed | 12 | Documents conflict. Facts have **time** and **source**, and the ontology doesn't model either yet. |

---
## 🧭 Your decisions

**Still pending from Module 2:** please confirm (or change) the provisional v0.2 merges: (a) single-item shipments, (b) `City`→`Country`,
(c–e) not adding Distributor/Carrier/Certification/BOM lines, (f) keep our naming style.

**New decisions from this module:**

| # | Question | Options | Recommendation |
|---|---|---|---|
| g | **Conflicting facts:** what happens when documents disagree? | (1) latest document wins, overwriting; (2) keep every value with its **source document and date**, and decide at query time; (3) flag conflicts for human review | **(2) + (3):** record provenance for every fact, and let Module 4's validation flag conflicts. "Latest wins" silently loses history. |
| h | **Facts that change over time** (lead time 21 → 28 from 1 April) | (1) ignore time, keep the latest value; (2) add a `validFrom` date to `SupplyAgreement` (a new agreement version per change); (3) general time-stamping of every fact | **(2)**: small and targeted, and it answers "what is the lead time *today*?" correctly |
| i | **Entity resolution** at scale | (1) pass all known entities to the extractor (what we did); (2) separate resolution step after extraction; (3) hybrid: pass only *candidate* matches found by search | **(1)** for this project. Note that (3) is what production systems do once there are thousands of entities |
| j | **`stores` only for Warehouses?** The Lyon plant keeps buffer stock | (1) keep the strict domain; (2) widen `stores` to any `Facility` | **(2)**: the story says plants hold stock; the strict rule loses true facts |


## ✍️ Optional exercises
* Add a `Distributor` class to `ontology/supply_chain.ttl`, then run `extract(story_text, onto, "story_v2", force=True)` and compare. Does Velo Distribution get the new type?
* Remove the `rdfs:comment` from `SupplyAgreement` and re-extract. Does Claude still build agreements correctly?
* In Step 10, call `likely_duplicates` with a stricter rule. Can you avoid the warehouse false positive without missing `acme`?
