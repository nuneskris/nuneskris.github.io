---
title: "Module 4 — Validate the facts before they enter the graph"
layout: layouts/piece.njk
section: ai
group: LLMs, Ontologies and Knowledge Graphs
sectionLabel: AI
order: 4
permalink: /ai/llm-ontology-graph/04-validation/
date: 2026-12-15
excerpt: "We check every extracted fact against rules generated from the ontology, **reject** what doesn't fit, trace conflicts back to the document that caused them, and resolve them (Claude proposes, you decide)."
---

> 💻 **Code for this module:** [the notebook](https://github.com/nuneskris/learnLLMOntoGraph/blob/main/notebooks/04_validation.ipynb) · [`validation.py`](https://github.com/nuneskris/learnLLMOntoGraph/blob/main/src/ontograph/validation.py) · [all helper code](https://github.com/nuneskris/learnLLMOntoGraph/tree/main/src/ontograph) · [the full project on GitHub](https://github.com/nuneskris/learnLLMOntoGraph)

### In one sentence
We check every extracted fact against rules generated from the ontology, **reject** what doesn't fit, trace conflicts
back to the document that caused them, and resolve them (Claude proposes, you decide).

### Why are we doing this?
Two problems from earlier modules:
* **Module 1:** a sloppy fact (*a plant `stores` cells*) did **not** cause an error. The OWL reasoner concluded *"so the plant
  must be a warehouse"*. OWL is built to **infer**, not to **reject**.
* **Module 3:** two documents disagreed (lead time 21 vs 28 days; shipment *in transit* vs *delayed*), and nothing stopped
  both values from entering the graph.

An LLM *will* make mistakes, so we need a gate that says **no**. That gate is **validation**.

### Where we are in the project
```
 Module 1          Module 2          Module 3          ► Module 4 ◄         Module 5          Module 6
 Hand-built   →   LLM drafts an  →   LLM extracts  →    Validate      →   Load into   →   Ask questions
 ontology         ontology           facts             the facts          Neo4j           in plain English
 (done)           (done)             (done)            (THIS NOTEBOOK)
```

### Who does what
| Icon | Actor | Role in this notebook |
|---|---|---|
| 🧑 | **You** | Wrote the test file of bad facts; make the final call on conflicts |
| 🐍 | **Python code** (`src/ontograph/validation.py`) | Generates the validation rules from the ontology; tracks which document said what |
| 📏 | **SHACL validator** (`pyshacl`) | Checks the data against the rules and reports every violation |
| 🤖 | **Claude** | Re-extracts the documents; proposes how to resolve conflicts |

### Words you'll meet
| Term | Meaning here |
|---|---|
| **Open world** (OWL) | "What isn't stated may still be true." Missing or odd facts are *explained* by inferring more facts. |
| **Closed world** (validation) | "The data must follow the rules as written." Anything that doesn't fit is an *error*. |
| **SHACL** | *Shapes Constraint Language*, the W3C standard for validating RDF data (closed world). OWL's partner. |
| **Shape** | One SHACL rule, e.g. *"anything with `shipsTo` must point to a Facility"*. |
| **Violation** | A fact (or set of facts) that breaks a shape. |
| **Provenance** | Where a fact came from: which document, and the quote. |
| **Conflict** | Two values for something that may have only one (e.g. two statuses for one shipment). |

> 📌 **Ontology version:** this module introduces **v0.3**, the current `ontology/supply_chain.ttl`, with the provisional
> decisions g, h, j from Module 3. See `ontology/CHANGELOG.md`.
>
> 💰 Claude's answers are cached in `data/extracted/` and `data/validated/`. Re-running costs nothing.

---
## Step 1 — Load ontology v0.3 and see what changed

| | |
|---|---|
| **What** | Load the current ontology and print the v0.3 changelog. |
| **Who** | 🐍 Python. |
| **Why** | Three changes made for *this* module: agreements get a `validFrom` date (decision h), any facility may store items (decision j), and single-value attributes are marked *functional* so validation can catch conflicts (decision g). |
| **In → Out** | `supply_chain.ttl` → `onto` |

```python
from ontograph.ontology import load_ontology, ONTOLOGY_DIR

onto = load_ontology()        # current version = v0.3
changelog = (ONTOLOGY_DIR / "CHANGELOG.md").read_text(encoding="utf-8")
print("## v0.3" + changelog.split("## v0.3")[1].split("## v0.2")[0])
```

```text
## v0.3 (Module 3 decisions g, h, j, provisional: user to confirm)
- **Added** `validFrom` (date) on `SupplyAgreement`. Agreements are versioned: when terms change, a *new*
  agreement is created with its own `validFrom`, and the old one is kept. *Why:* the email changes the cell lead time
  from 21 to 28 days "effective 1 April 2026". Both values are true, at different times. (decision h)
- **Changed** `stores` domain from `Warehouse` to `Facility`. *Why:* the story says the Lyon plant keeps buffer
  stock; the strict domain made the extractor drop a true fact. (decision j)
- **Changed** `leadTimeDays`, `quantity`, `shipDate`, `status` (and new `validFrom`) to functional (one value each).
  *Why:* lets validation (Module 4) detect conflicting values. `name` stays multi-valued: things have aliases
  ("VoltCells Ltd" / "VoltCells Sp. z o.o."). (decision g)

Frozen copy of v0.2: `ontology/versions/v0.2/` (used by notebook 03).
```

> **What you just saw:** Note the last change: `leadTimeDays`, `quantity`, `shipDate`, `status` are now **functional** (one value each). In OWL
that's a modeling statement; in the next step it becomes a **check**. `name` stays multi-valued on purpose: things have aliases.

---
## Step 2 — Generate validation rules (SHACL shapes) from the ontology

| | |
|---|---|
| **What** | Turn each OWL statement into a SHACL rule: domain → "the subject must be a …", range → "the value must be a …", functional → "at most one value", disjoint → "can't be both". |
| **Who** | 🐍 Python (`shapes_from_ontology()`). |
| **Why** | We don't hand-write rules: they're **derived from the ontology**, so the `.ttl` file stays the single source of truth. Change the ontology and the rules change with it. |
| **In → Out** | `onto` → shapes graph |

```python
from collections import Counter
from ontograph.validation import shapes_from_ontology, SH

shapes = shapes_from_ontology(onto)
rules = Counter(str(s).split("#")[-1].split("-")[-1] for s in shapes.subjects(predicate=None, object=SH.NodeShape))
print("Rules generated:", dict(rules), "\n")

ttl = shapes.serialize(format="turtle")
for block in ttl.split("\n\n"):
    if block.startswith(("shape:shipsTo-range ", "shape:shipsTo-range-path", "shape:status-max1-path", "shape:manufactures-domain")):
        print(block, "\n")
```

```text
Rules generated: {'domain': 17, 'range': 11, 'max1': 12, 'datatype': 7, 'disjoint': 7} 

shape:manufactures-domain a sh:NodeShape ;
    sh:class sc:Manufacturer ;
    sh:message "only a Manufacturer may have 'manufactures'" ;
    sh:targetSubjectsOf sc:manufactures . 

shape:shipsTo-range a sh:NodeShape ;
    sh:property shape:shipsTo-range-path ;
    sh:targetSubjectsOf sc:shipsTo . 

shape:shipsTo-range-path sh:class sc:Facility ;
    sh:message "'shipsTo' must point to a Facility" ;
    sh:path sc:shipsTo . 

shape:status-max1-path sh:maxCount 1 ;
    sh:message "'status' may have only one value" ;
    sh:path sc:status .
```

> **What you just saw:** About 40 small rules (`domain`, `range`, `datatype`, `max1`, `disjoint`). Each one targets the things that use a property
(`sh:targetSubjectsOf sc:shipsTo`) and states a constraint (`sh:class sc:Facility`, `sh:maxCount 1`) with a readable message.
**Same information as the OWL ontology, read as a check instead of an inference rule.**

---
## Step 3 — Look at a test file of deliberately bad facts

| | |
|---|---|
| **What** | Print `data/validation/bad_facts.ttl`: six typical LLM extraction mistakes, plus some correct facts. |
| **Who** | 🧑 Written by hand, as a test for the validator. |
| **Why** | Before trusting a validator on real data, prove it catches known errors. It's a test suite for our rules. |
| **In → Out** | file → text |

```python
from ontograph.ontology import PROJECT_ROOT
from rdflib import Graph

bad_path = PROJECT_ROOT / "data" / "validation" / "bad_facts.ttl"
print(bad_path.read_text(encoding="utf-8"))
bad = Graph().parse(bad_path)
```

```text
@prefix sc:  <http://example.org/supplychain#> .
@prefix ex:  <http://example.org/data#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .

# A test file for the validator: each block imitates a typical LLM extraction mistake.
# Every fact uses valid ontology NAMES (structured output guarantees that much);
# the errors are in how the names are COMBINED. That's what validation must catch.

# Background entities (all correct)
ex:voltcells   a sc:Supplier ; sc:name "VoltCells Ltd" .
ex:ebike_x1    a sc:Product  ; sc:name "E-Bike X1" .
ex:cl_21700    a sc:Part     ; sc:name "Li-ion cell 21700" .
ex:fr_al7      a sc:Part     ; sc:name "aluminium frame FR-AL7" .
ex:wroclaw_wh  a sc:Warehouse ; sc:name "VoltCells warehouse Wrocław" .
ex:sh_9001     a sc:Shipment ; sc:name "SH-9001" .
ex:sh_9001     sc:shipsFrom ex:wroclaw_wh .            # correct fact: should pass

# Mistake 1 - role confusion: a Supplier "manufactures" (only a Manufacturer may)
ex:voltcells   sc:manufactures ex:ebike_x1 .

# Mistake 2 - "shipped to Lyon": points at the city instead of a facility
ex:lyon        a sc:City ; sc:name "Lyon" .
ex:sh_9001     sc:shipsTo ex:lyon .

# Mistake 3 - a shipment carrying two item types (v0.2+: one item type per shipment)
ex:sh_9001     sc:carries ex:cl_21700 , ex:fr_al7 .

# Mistake 4 - a number written as words
ex:sh_9001     sc:quantity "about five hundred" .

# Mistake 5 - an entity typed as two disjoint classes ("Lyon" as a city AND a company)
ex:lyon        a sc:Organization .

# Mistake 6 - two documents disagree: two statuses for one shipment
ex:sh_9001     sc:status "delivered"^^xsd:string , "in transit"^^xsd:string .
```

> **What you just saw:** Every mistake uses **valid ontology names**: structured output in Module 3 guarantees that much. The errors are in how the
names are **combined**: a supplier that "manufactures", a shipment sent to a *city*, two items in one shipment, a number written
in words, Lyon typed as a company, two statuses.

---
## Step 4 — Validate the bad facts

| | |
|---|---|
| **What** | Run the SHACL validator on the test file with all our rules. |
| **Who** | 📏 `pyshacl` validates. 🐍 Python prints the report. |
| **Why** | This is the gate: every violation would be stopped before reaching Neo4j. |
| **In → Out** | bad facts + shapes (+ ontology, for the class hierarchy) → violation report |

```python
from ontograph.validation import validate, print_violations

conforms, violations = validate(bad, onto, shapes)          # inference="none" = pure closed world
print(f"Valid? {conforms}   ({len(violations)} violations)\n")
print_violations(violations)
```

```text
Valid? False   (7 violations)

  ✗ [disjoint classes] lyon  →  a City cannot also be an Organization / an Item / a Facility / a Country / a Shipment / a SupplyAgreement
  ✗ [disjoint classes] lyon  →  an Organization cannot also be an Item / a Facility / a City / a Country / a Shipment / a SupplyAgreement
  ✗ [too many values ] sh_9001.carries  →  'carries' may have only one value
  ✗ [too many values ] sh_9001.status  →  'status' may have only one value
  ✗ [wrong datatype  ] sh_9001.quantity = about five hundred  →  'quantity' must be an integer
  ✗ [wrong type      ] sh_9001.shipsTo = lyon  →  'shipsTo' must point to a Facility
  ✗ [wrong type      ] voltcells  →  only a Manufacturer may have 'manufactures'
```

> **What you just saw:** All six mistakes are caught (Lyon appears twice, once from each side of the disjointness rule):

| Mistake in the file | Caught as |
|---|---|
| 1. Supplier `manufactures` | **wrong type**: only a Manufacturer may have 'manufactures' |
| 2. Shipped to a city | **wrong type**: 'shipsTo' must point to a Facility |
| 3. Two items in one shipment | **too many values** on `carries` |
| 4. "about five hundred" | **wrong datatype**: must be an integer |
| 5. Lyon is a City *and* an Organization | **disjoint classes** |
| 6. Two statuses | **too many values** on `status` |

And the correct fact (`sh_9001 shipsFrom wroclaw_wh`) passed. The validator uses the **class hierarchy** from the ontology:
a `Warehouse` counts as the required `Facility`.

---
## Step 5 — The open-world trap: validate *after* inference

| | |
|---|---|
| **What** | Run the same validation again, but first let RDFS inference add facts (as OWL tools normally do). |
| **Who** | 📏 `pyshacl` with `inference="rdfs"`. 🐍 Python shows which facts the inference added. |
| **Why** | To see, concretely, why validation must run on the data **as extracted**, before any reasoning, and why Module 1's OWL reasoner could never have been our safety net. |
| **In → Out** | bad facts → inferred facts → validation report |

```python
import owlrl
from ontograph.extraction import EX
from ontograph.validation import a as article   # "a Supplier" / "an Item"
from rdflib import RDF

conforms2, violations2 = validate(bad, onto, shapes, inference="rdfs")
before = {(v["entity"], v["message"]) for v in violations}
after = {(v["entity"], v["message"]) for v in violations2}
print("Errors that DISAPPEARED with inference:")
for e, m in sorted(before - after):
    print(f"   ✗→✓  {e}: {m}")
print("Errors that APPEARED with inference:")
for e, m in sorted(after - before):
    print(f"   +    {e}: {m}")

# why? look at the types the inference invented
g = Graph(); [g.add(t) for t in bad]; [g.add(t) for t in onto.graph]
types_before = set(g.triples((None, RDF.type, None)))
owlrl.DeductiveClosure(owlrl.RDFS_Semantics).expand(g)
print("\nTypes invented by inference:")
for s, _, o in sorted(set(g.triples((None, RDF.type, None))) - types_before):
    if str(s).startswith(str(EX)) and str(o).startswith("http://example.org/supplychain#"):
        print(f"   {str(s).split('#')[-1]} is now also {article(str(o).split('#')[-1])}")
```

```text
Errors that DISAPPEARED with inference:
   ✗→✓  sh_9001: 'shipsTo' must point to a Facility
   ✗→✓  voltcells: only a Manufacturer may have 'manufactures'
Errors that APPEARED with inference:
   +    lyon: a Facility cannot also be an Organization / an Item / a City / a Country / a Shipment / a SupplyAgreement

Types invented by inference:
   cl_21700 is now also an Item
   ebike_x1 is now also an Item
   fr_al7 is now also an Item
   lyon is now also a Facility
   voltcells is now also a Manufacturer
   voltcells is now also an Organization
   wroclaw_wh is now also a Facility
```

> **What you just saw:** **Two real errors vanished.** Inference read *"VoltCells manufactures something"* and concluded *"so VoltCells is a Manufacturer"*,
and read *"shipped to Lyon"* and concluded *"so Lyon is a Facility"*. The data now "conforms", and the mistakes are hidden.
(The second inference even created a *new* disjointness error for Lyon: a symptom, but not the original problem.)
This is exactly Module 1's *plant-becomes-a-warehouse* effect. **Rule: validate first, reason later.**

---
## Step 6 — Validate the real output of Module 3

| | |
|---|---|
| **What** | Validate the merged graph from Module 3 (story + email, extracted with ontology v0.2). |
| **Who** | 📏 `pyshacl`. |
| **Why** | Now real LLM output, not a test file. |
| **In → Out** | `data/extracted/merged.ttl` → violation report |

```python
merged_v02 = Graph().parse(PROJECT_ROOT / "data" / "extracted" / "merged.ttl")
conforms, violations = validate(merged_v02, onto, shapes)
print(f"{len(merged_v02)} triples.  Valid? {conforms}\n")
print_violations(violations)
```

```text
168 triples.  Valid? False

  ✗ [too many values ] agr_voltcells_cells.leadTimeDays  →  'leadTimeDays' may have only one value
  ✗ [too many values ] sh_1042.status  →  'status' may have only one value
```

> **What you just saw:** Claude's extraction made **no type or datatype mistakes**: Module 3's enums plus a clear ontology work well.
What's left are the two **conflicts** from Module 3, now caught automatically because `leadTimeDays` and `status` are functional
in v0.3. The validator tells us *what* is wrong, but not *why*, or which value to trust. For that we need provenance.

---
## Step 7 — Provenance: which document said what?

| | |
|---|---|
| **What** | Build an index from every fact to the document(s) and quote(s) it came from, and attach it to each conflict. |
| **Who** | 🐍 Python (`provenance_index()`, `conflicts()`), using the evidence quotes Claude gave in Module 3. |
| **Why** | To resolve a conflict you need to know *who* said each value, *when*, and *in which words*. That's why we asked for evidence quotes. |
| **In → Out** | extractions + violations → conflicts with sources |

```python
from ontograph.ontology import V02_DIR
from ontograph.extraction import extract
from ontograph.validation import provenance_index, conflicts, DOCUMENTS

onto_v02 = load_ontology(V02_DIR / "supply_chain.ttl")
module3 = {"story": extract("", onto_v02, "story"), "email": extract("", onto_v02, "email_with_known")}  # cached
prov = provenance_index(module3, onto_v02)
conflict_list = conflicts(merged_v02, violations, prov)

print("Documents:", *[f"{d}: {m['kind']} (date: {m['date'] or 'unknown'})" for d, m in DOCUMENTS.items()], sep="\n   ")
for c in conflict_list:
    print(f"\nCONFLICT  {c['entity']}.{c['property']}")
    for v in c["values"]:
        for s in v["sources"]:
            print(f"   {v['value']!r:<14} from {s['document']:<6} \"{s['evidence']}\"")
```

```text
Documents:
   story: company overview, undated (date: unknown)
   email: email from the supplier VoltCells (date: 2026-03-20)

CONFLICT  agr_voltcells_cells.leadTimeDays
   '21'           from story  "the lead time is 21 days"
   '28'           from email  "increases from 21 to 28 days, effective 1 April 2026"

CONFLICT  sh_1042.status
   'delayed'      from email  "Its status is now "delayed""
   'in transit'   from story  "is currently in transit"
```

> **What you just saw:** Each conflicting value is now traceable to its document and the exact words. The two conflicts are **different in nature**:
the status is a *newer observation* of a changing state; the lead time is a *scheduled change* (*"effective 1 April"*), where both
values are true, at different times.

---
## Step 8 — Claude proposes resolutions

| | |
|---|---|
| **What** | Send each conflict, with its sources, quotes and document dates, to Claude and ask for a proposal: which value to keep and why, or 'needs a human'. |
| **Who** | 🤖 Claude proposes (`propose_resolutions()`). 🧑 You decide (Step 11). |
| **Why** | Judging evidence in context ("'now delayed' in a dated email supersedes an undated overview") is a language task, so the LLM is useful here. The decision stays with a human. |
| **In → Out** | conflicts with provenance → proposals |

```python
from ontograph.validation import propose_resolutions, RESOLVE_SYSTEM

print("Instructions given to Claude:\n" + RESOLVE_SYSTEM + "\n")
proposals = propose_resolutions(conflict_list, "module3")
for p in proposals.proposals:
    verdict = "NEEDS A HUMAN" if p.needs_human else f"keep {p.keep_value!r}"
    print(f"{p.entity}.{p.property}: {verdict}\n   {p.reasoning}\n")
```

```text
Instructions given to Claude:
You help maintain a supply-chain knowledge graph. Several documents gave different values for a
property that may have only one value. For each conflict, propose which value to keep, using the evidence quotes and
what is known about each document (type, date). Prefer the most recent, most specific source. If the values are
both true at different times, or the evidence is insufficient, set keep_value to null and needs_human to true.

agr_voltcells_cells.leadTimeDays: NEEDS A HUMAN
   The email (2026-03-20) says the lead time rises from 21 to 28 days effective 1 April 2026, so both values are true at different times. The graph likely needs a time-bounded value rather than a single one.

sh_1042.status: keep 'delayed'
   The dated supplier email (2026-03-20) says the status is 'now' delayed, which supersedes the undated overview's 'in transit'.
```

> **What you just saw:** Claude gets it right in both cases. **Status:** keep *delayed*, because the dated email says "now". **Lead time:** it refuses to pick one,
because *"both values are true at different times; the graph likely needs a time-bounded value."* That is a **modeling problem, not a
data problem**: no choice of value is correct, because the ontology can't express time. That's why v0.3 adds `validFrom` (decision h).
Next step: fix it at the source.

---
## Step 9 — Fix it at the source: re-extract with ontology v0.3

| | |
|---|---|
| **What** | Extract both documents again, now with ontology v0.3 (which has `validFrom` and the note that agreements are never edited, only replaced). |
| **Who** | 🤖 Claude re-extracts (`extract()` with the v0.3 ontology). 🐍 Same code as Module 3, nothing changed but the ontology. |
| **Why** | A better ontology prevents conflicts instead of resolving them afterwards. It also tests decision j: will the Lyon plant's buffer stock be extracted now? |
| **In → Out** | 2 documents + ontology v0.3 → 2 new extractions |

```python
from ontograph.extraction import read_document, entity_list, to_graph, merge

story3 = extract(read_document("supply_chain_story.md"), onto, "story_v03")
email3 = extract(read_document("email_voltcells_update.md"), onto, "email_v03", known_entities=entity_list(story3))

print("Supply agreements for the 21700 cells (story + email):")
for r in (story3, email3):
    for a in r.attributes:
        if a.subject.startswith("ag_voltcells") and a.property in ("leadTimeDays", "validFrom"):
            print(f"   {a.subject:<28} {a.property:<13} = {a.value:<11} \"{a.evidence}\"")
print("\nDoes any plant store anything now?")
for r in story3.relations:
    if r.predicate == "stores" and "plant" in r.subject:
        print(f"   ({r.subject}) -stores-> ({r.object})   \"{r.evidence}\"")
```

```text
Supply agreements for the 21700 cells (story + email):
   ag_voltcells_cells           leadTimeDays  = 21          "the lead time is 21 days"
   ag_voltcells_cells           leadTimeDays  = 21          "increases from 21 to 28 days"
   ag_voltcells_cells_2026_04   leadTimeDays  = 28          "increases from 21 to 28 days"
   ag_voltcells_cells_2026_04   validFrom     = 2026-04-01  "effective 1 April 2026"

Does any plant store anything now?
   (acme_lyon_plant) -stores-> (cl_21700)   "The Lyon plant also keeps a small buffer stock of cells on site."
```

> **What you just saw:** **Decision h works:** Claude did not overwrite the old agreement. It created a **second agreement**, `ag_voltcells_cells_2026_04`,
with 28 days and `validFrom = 2026-04-01`, and kept the 21-day one. History preserved, no conflict.
**Decision j works:** the Lyon plant's buffer stock is now extracted. It was silently dropped in Module 3.
(Ids differ slightly from Module 3, e.g. `ag_` vs `agr_`: each extraction run chooses its own ids, which is why the graph is *rebuilt* from scratch, not patched.)

---
## Step 10 — Validate the new graph

| | |
|---|---|
| **What** | Merge the two new extractions and validate again. |
| **Who** | 🐍 merge, 📏 validate. |
| **Why** | Check that the ontology fix removed the lead-time conflict, and see what is left. |
| **In → Out** | 2 graphs → merged graph → violation report |

```python
g_story3, p1 = to_graph(story3, onto)
g_email3, p2 = to_graph(email3, onto)
merged_v03 = merge([g_story3, g_email3])
conforms, violations = validate(merged_v03, onto, shapes)
print(f"{len(merged_v03)} triples. Mechanical problems: {p1 + p2 or 'none'}.  Valid? {conforms}\n")
print_violations(violations)
```

```text
176 triples. Mechanical problems: none.  Valid? False

  ✗ [too many values ] sh_1042.status  →  'status' may have only one value
```

> **What you just saw:** Only the shipment status remains. That's a genuine **changing state**, not a modeling gap, so a human decision (or a policy such as
*"newest dated source wins"*) is the right tool.

---
## Step 11 — You decide, then check that the graph is valid

| | |
|---|---|
| **What** | Write down the decision for the remaining conflict, apply it, validate once more, and save the clean graph plus its provenance. |
| **Who** | 🧑 **You** decide (the `decisions` dictionary). 🐍 Python applies it. 📏 confirms. |
| **Why** | Only validated data should go into Neo4j (Module 5). Writing the decision as data, not as an ad-hoc edit, keeps an audit trail. |
| **In → Out** | merged graph + decisions → `data/validated/graph.ttl` + `provenance.json` |

```python
import json
from ontograph.validation import apply_decisions, VALIDATED_DIR

# 🧑 Human decisions: (entity, property) -> value to keep.
# Here we accept Claude's Step 8 proposal for the status. Edit this line to decide differently.
decisions = {("sh_1042", "status"): "delayed"}

final = apply_decisions(merged_v03, decisions)
conforms, violations = validate(final, onto, shapes)
print(f"Valid? {conforms}")
print_violations(violations)

VALIDATED_DIR.mkdir(parents=True, exist_ok=True)
final.serialize(VALIDATED_DIR / "graph.ttl", format="turtle")
prov3 = provenance_index({"story": story3, "email": email3}, onto)
records = [{"entity": e, "property": p, "value": v, "sources": s} for (e, p, v), s in prov3.items()]
(VALIDATED_DIR / "provenance.json").write_text(json.dumps(records, indent=1, ensure_ascii=False), encoding="utf-8")
(VALIDATED_DIR / "decisions.json").write_text(json.dumps([{"entity": e, "property": p, "keep": v} for (e, p), v in decisions.items()], indent=1), encoding="utf-8")
print(f"\nSaved {len(final)} validated triples, {len(records)} provenance records, {len(decisions)} decision(s) to data/validated/")
```

```text
Valid? True
  ✓ no violations

Saved 175 validated triples, 83 provenance records, 1 decision(s) to data/validated/
```

> **What you just saw:** The graph is **valid**: every fact passes every rule derived from the ontology, every fact can be traced to a document and a quote,
and the one human decision is recorded. This is what Module 5 will load into Neo4j.

---
## What this module taught us

| What we saw | Step | Lesson |
|---|---|---|
| Rules generated from the ontology | 2 | One source of truth: OWL describes, SHACL checks, both from the same `.ttl`. |
| All six planted mistakes caught | 4 | Closed-world validation *rejects* what OWL would *explain away*. |
| Inference before validation hid two errors | 5 | **Validate first, reason later.** This is the core difference between OWL and SHACL. |
| Real LLM output: no type errors, only conflicts | 6 | Enums + a clear ontology prevent most errors. Conflicts come from the *world*, not the LLM. |
| Every value traced to a document and quote | 7 | Provenance turns "which is right?" into an answerable question. |
| Claude flagged the lead time as "time-bounded" | 8 | The LLM can spot modeling gaps, not just data errors. |
| `validFrom` turned a conflict into history | 9 | Fix the ontology and conflicts disappear at the source. |
| A human decision, stored as data | 11 | Audit trail: who decided what, and why. |

**The pattern across Modules 3–4:** 🤖 LLM extracts → 📏 rules check → 🧑 human decides what rules can't. The ontology is the contract behind all three.

---
## 🧭 Your decisions

**Please confirm (or change) the provisional ontology decisions:**
* **a–f** (Module 2 → v0.2): single-item shipments, `City`→`Country`, nothing else added, keep naming style
* **g, h, j** (Module 3 → v0.3): provenance + flag conflicts; `validFrom` agreement versions; any facility may store items
* **i:** keep passing known entities to the extractor

**New decisions for Module 5 (loading into Neo4j):**

| # | Question | Options | Recommendation |
|---|---|---|---|
| k | **`SupplyAgreement` in Neo4j** | (1) a node: `(Supplier)-[:HAS_AGREEMENT]->(SupplyAgreement)-[:COVERS_PART]->(Part)`; (2) a relationship with properties: `(Supplier)-[:SUPPLIES {leadTimeDays, validFrom}]->(Part)` | **(1) node**: now that agreements have versions, two agreements for the same pair are natural as nodes. Simpler to query from both ends. |
| l | **Derived facts:** store `SUPPLIES` (from agreements) and indirect components, or compute when queried? | (1) store both; (2) compute both; (3) store `SUPPLIES`, compute indirect components with a path query | **(3)**: `SUPPLIES` is cheap and makes questions simpler; indirect components are exactly what Neo4j path queries (`-[:HAS_COMPONENT*]->`) do well |
| m | **Provenance in Neo4j** | (1) properties on nodes/relationships (`sources`, `evidence`); (2) `Document` nodes linked to what they mention | **(1)** for now: simple, and every fact keeps its quote. (2) is better if you want to ask "what did this email tell us?" |
| n | **Validation gate** | (1) strict: load only if valid; (2) load everything, mark invalid facts | **(1) strict**: the graph only ever contains validated facts |


## ✍️ Optional exercises
* Add a seventh mistake to `bad_facts.ttl`, e.g. a `Shipment` with `locatedIn`. Which rule catches it?
* In Step 11, change the decision to keep `"in transit"`. Still valid? (Yes: validation checks *consistency*, not *truth*. Only provenance and judgment check truth.)
* Remove `owl:FunctionalProperty` from `status` in the ontology and re-run Step 10. What happens to the conflict?
