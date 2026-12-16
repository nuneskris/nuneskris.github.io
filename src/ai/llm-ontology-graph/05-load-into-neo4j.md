---
title: "Load the validated facts into Neo4j"
layout: layouts/piece.njk
section: ai
group: LLMs, Ontologies and Knowledge Graphs
sectionLabel: AI
order: 5
permalink: /ai/llm-ontology-graph/05-load-into-neo4j/
date: 2026-12-15
excerpt: "We turn the validated RDF facts from the validation experiment into a **Neo4j property graph**, using mapping rules that are **generated from the ontology**, and then ask the graph some of our competency questions in Cypher."
---

> 💻 **Code for this experiment:** [the notebook](https://github.com/nuneskris/learnLLMOntoGraph/blob/main/notebooks/05_load_into_neo4j.ipynb) · [`graphdb.py`](https://github.com/nuneskris/learnLLMOntoGraph/blob/main/src/myontograph/graphdb.py) · [all helper code](https://github.com/nuneskris/learnLLMOntoGraph/tree/main/src/myontograph) · [the full project on GitHub](https://github.com/nuneskris/learnLLMOntoGraph)

### In one sentence
We turn the validated RDF facts from the validation experiment into a **Neo4j property graph**, using mapping rules that are **generated from
the ontology**, and then ask the graph some of our competency questions in Cypher.

### Why are we doing this?
RDF triples are great for *meaning* (ontology, reasoning, validation). A property graph is great for *using* the data:
fast multi-hop queries, a readable query language (Cypher), visual exploration, and, in the question-answering experiment, an LLM that writes queries.
The hard part is the **translation between the two models**, and that's where most of our earlier decisions pay off.

### Where we are in the project
```
 Hand-built  →  LLM drafts  →   LLM extracts →  Validate    →    Load into      →    Ask questions
 ontology       ontology        facts           the facts        Neo4j               in plain English
 (done)         (done)          (done)          (done)           (THIS NOTEBOOK)
```

### Who does what
| Icon | Actor | Role in this notebook |
|---|---|---|
| 🧑 | **You** | Made the mapping decisions (2, k, l, m, n); explore the graph in the browser |
| 🐍 | **Python code** (`src/myontograph/graphdb.py`) | Generates the mapping and the Cypher from the ontology; converts and sends the data |
| 🗄️ | **Neo4j** (running in Docker) | Stores the graph and answers Cypher queries |

No LLM in this experiment. It's pure translation.

### Words you'll meet
| Term | Meaning here |
|---|---|
| **Property graph** | Neo4j's model: **nodes** and **relationships**, both of which can carry **properties** (key–value pairs). |
| **Label** | A tag on a node, like `:Supplier`. A node can have several. Our OWL classes become labels. |
| **Relationship type** | The name of an edge, like `:SUPPLIES`. Our OWL object properties become relationship types. |
| **Cypher** | Neo4j's query language. Patterns are drawn in ASCII: `(a:Supplier)-[:SUPPLIES]->(p:Part)`. |
| **`MERGE`** | "Create if it doesn't exist yet". Makes loading safe to repeat. |
| **Constraint** | A rule Neo4j enforces, e.g. *"no two `:Entity` nodes with the same `id`"*. |
| **Materialize** | Store a derived fact physically (vs. computing it each time it's queried). |

> 📌 **Ontology version:** v0.3 (current). **Decisions applied in this experiment:** labels = class + all ancestors + `:Entity` (2);
> `SupplyAgreement` stays a node (k); `SUPPLIES` is materialized, indirect components are computed by path queries (l);
> provenance stored as properties (m); only validated data is loaded (n).
>
> 🐳 **Needs Neo4j running:** `docker compose up -d` in the project folder. Browser UI: http://localhost:7474 (user `neo4j`, password from `.env`).

---
## Before we start — the concepts behind `graphdb.py`

| | |
|---|---|
| **What** | The ideas that `src/myontograph/graphdb.py` is built on, one at a time, each with the step where you'll see it in action. |
| **Who** | 🐍 Small offline examples. Neo4j isn't needed for this section. |
| **Why** | The steps below show the load. These concepts explain *why the translation looks the way it does*: what each model can express, and where each OWL rule ends up when there's no reasoner. |
| **In → Out** | the concepts → small examples |

| # | Concept | In one line | Seen in |
|---|---|---|---|
| 1 | Two graph models | RDF is a set of triples with global names; a property graph has nodes and relationships that carry properties. | Steps 2, 3 |
| 2 | The database doesn't know the rules | Neo4j enforces only the constraints you declare; the ontology's rules must be applied before or during the load. | Steps 4, 8 |
| 3 | Flattening the hierarchy into labels | No subclasses in Neo4j, so each node carries every ancestor's label. | Steps 2, 8 |
| 4 | Where each OWL rule goes | Every rule is either materialized at load, computed at query time, dropped, or checked before loading. | Steps 2, 7, 9 |
| 5 | Node or relationship? | A relationship with its own data and versions becomes a node. | Steps 3, 10 |
| 6 | Provenance in a property graph | Properties can't carry metadata, so provenance needs companion properties (or nodes). | Steps 3, 11 |
| 7 | Generated, safe, repeatable loading | Cypher is generated from the ontology, names are checked, and every load rebuilds the same graph. | Steps 4–6 |
| 8 | Queries that know about time | `validFrom` only helps when the query applies the "in force on date X" rule. | Step 10 |

### Concept 1 — Two graph models

Both are "graphs", but they're built differently:

| | RDF (our ontology and validated facts) | Property graph (Neo4j) |
|---|---|---|
| Unit | a triple: subject – predicate – object | a node or a relationship, each with key–value properties |
| Names | global IRIs (`ex:voltcells`) | internal ids; we add our own `id` property |
| An attribute | one more triple, with a literal as object | a property *on* the node |
| Types | any number of `rdf:type` triples | any number of **labels** |
| Data about a link | not directly: needs reification or RDF-star | relationships can have properties |
| Data about a *value* | possible (reification, RDF-star) | not possible: properties can't have properties |
| Duplicate statements | impossible: a graph is a *set* of triples | possible: two identical relationships are two relationships (hence `MERGE`) |
| Schema | the ontology (rules with meaning) | optional; a few constraints at most |

So the load is a **translation between models**, not a copy. Here is one entity in both forms:

```python
from rdflib import Graph
from myontograph import graphdb as gdb
from myontograph.ontology import load_ontology
from myontograph.extraction import EX

onto = load_ontology()            # v0.3
g_valid = Graph().parse(gdb.VALIDATED_DIR / "graph.ttl")
print("AS RDF TRIPLES (one per fact):")
for p, o in sorted(g_valid.predicate_objects(EX["lyon"])):
    print(f"   ex:lyon  {p.n3(g_valid.namespace_manager):<14} {o.n3(g_valid.namespace_manager)}")

nodes_demo, rels_demo = gdb.load_validated(onto)
lyon = next(n for n in nodes_demo if n["id"] == "lyon")
print("\nAS A PROPERTY-GRAPH NODE (one object, labels + properties):")
print(f"   labels: :{':'.join(gdb.mapping(onto)['labels'][lyon['class']])}   properties: {lyon['props']}")
print("   relationships:", [f"-[:{r['type']}]->({r['to']})" for r in rels_demo if r["from"] == "lyon"])
```

```text
AS RDF TRIPLES (one per fact):
   ex:lyon  sc:inCountry   ex:france
   ex:lyon  sc:name        "Lyon"^^xsd:string
   ex:lyon  rdf:type       sc:City

AS A PROPERTY-GRAPH NODE (one object, labels + properties):
   labels: :Entity:City   properties: {'name': 'Lyon', 'sources': ['story']}
   relationships: ['-[:IN_COUNTRY]->(france)']
```

> **What you just saw:** In RDF, Lyon is a handful of separate statements (its type, its name, the country it's in). In Neo4j the type becomes labels,
the literal values become properties of one node, and only the links to other things (`IN_COUNTRY`) stay as edges.

### Concept 2 — The database doesn't know the rules

Neo4j is **schema-optional**: it accepts any label, relationship or property, and enforces only the **constraints** you declare
(here just one: `id` is unique among `:Entity` nodes). It has no idea that `shipsTo` must point to a Facility, that `status` has one value,
or that a Supplier is an Organization.

That's why the order of the whole project matters:

```
ontology rules ──► SHACL validation (validation experiment) ──► only valid facts ──► Neo4j (stores, doesn't check)
```

The rules are applied *before* the data enters the database. Anything loaded later by another route skips them, so the load is the only way in (decision n).

### Concept 3 — Flattening the hierarchy into labels

OWL says `Supplier ⊆ Organization`, and a reasoner concludes that every supplier is an organization. Neo4j has no subclasses, so the hierarchy is
**materialized into labels**: each node gets its own class, every ancestor class, and a shared `:Entity` label (decision 2).
Then `MATCH (o:Organization)` finds suppliers too, without any reasoning at query time.

The price: the labels are a *copy* of the hierarchy. Change the hierarchy in the ontology and the labels in the database are stale.
That's why the graph is always **rebuilt** from the ontology, never patched (Concept 7).

### Concept 4 — Where each OWL rule goes

Without a reasoner, every OWL rule must find a new home. There are four options, and this project uses all of them:

| OWL rule | Option | Here | Why this option |
|---|---|---|---|
| subclass | **materialize** at load | ancestor labels | cheap, and every query benefits |
| property chain (`supplies`) | **materialize** at load | `SUPPLIES` relationships with `derived=true`, `via`, `rule` | many questions need it; computing it once is simpler for queries |
| transitive (`hasComponent`) | **compute** at query time | `-[:HAS_COMPONENT*1..]->` | storing every indirect link would multiply edges; Neo4j paths are fast |
| inverse (`suppliedBy`) | **drop** | traverse `SUPPLIES` backwards | a relationship can be followed in both directions |
| domain, range, functional, disjoint | **check before** loading | SHACL (validation experiment) | the database can't enforce them |

**Materialize vs compute** is the central trade-off:

| | Materialize (store the result) | Compute (derive when asked) |
|---|---|---|
| Queries | simpler and faster | longer, do more work |
| When the sources change | must be recomputed, or it's stale | always current |
| Explaining the result | must store *why* (`via`, `rule`) | the query itself is the explanation |

`derived_cypher()` "compiles" a property chain into one Cypher statement. It works for chains of any length, not only our two-step one:

```python
print(gdb.derived_cypher("indirectlySupplies", ["hasAgreement", "coversPart", "hasComponent"]))
```

```text
MATCH (x)-[:HAS_AGREEMENT]->(n1)-[:COVERS_PART]->(n2)-[:HAS_COMPONENT]->(y)
WITH x, y, collect(DISTINCT n1.id) AS via
MERGE (x)-[r:INDIRECTLY_SUPPLIES]->(y)
SET r.derived = true, r.via = via, r.rule = 'hasAgreement o coversPart o hasComponent'
RETURN count(r) AS created
```

> **What you just saw:** A hypothetical three-step chain becomes a three-hop `MATCH` that creates the shortcut and records the rule and the path it came from.
This is **reasoning done by a query**: the same rule as in OWL, run once by a different engine.

### Concept 5 — Node or relationship?

A property graph *can* put data on a relationship: `(VoltCells)-[:SUPPLIES {leadTimeDays: 21}]->(Cell)`. So why is `SupplyAgreement` a node (decision k)?

| Need | Relationship with properties | Node |
|---|---|---|
| attributes (lead time) | ✓ | ✓ |
| several versions of the same supplier–part link (`validFrom`) | awkward: parallel relationships, told apart only by their properties | ✓ one node per version |
| links *from* the link (provenance, a contract document, a buyer) | ✗ relationships can't point to relationships | ✓ |
| matches the ontology | ✗ the ontology has a class | ✓ one class = one node |

Rule of thumb: **if a relationship needs its own identity, history, or links of its own, make it a node** (the same modeling move as in the ontology experiment, takeaway 2).

### Concept 6 — Provenance in a property graph

In RDF, provenance was kept *per fact* in a side index. In Neo4j:
* a **relationship** can carry it directly: `sources` and `evidence` lists on `HAS_AGREEMENT`, `STORES`, ...;
* a **node property** can't: there's no way to say "this `leadTimeDays` value came from this quote". So each attribute gets a **companion property**, `evidence_leadTimeDays`.

The alternative is a `Document` node linked to everything it mentions (decision m, option 2). It's better for questions about the documents themselves
("what did the email tell us?"), at the cost of more nodes and longer queries.

### Concept 7 — Generated, safe, repeatable loading

Four practices make the load trustworthy:

| Practice | How | Why |
|---|---|---|
| **Generated** | node, relationship and derived-fact Cypher is built from the ontology | a new class or property needs no code change |
| **Batched** | `UNWIND $rows` sends all rows of one class in one request | one round trip instead of one per node |
| **Idempotent** | `MERGE` on the unique `id`, plus a uniqueness constraint | running the same load twice gives the same graph, never duplicates |
| **Rebuilt** | every load starts from an empty database | the graph always matches documents + ontology + decisions |

One safety detail. Values travel as **parameters** (`$rows`), which Neo4j never interprets as code. But labels and relationship types **can't** be parameters,
so they're pasted into the Cypher text. `_safe()` therefore accepts only plain names, so a malicious or malformed class name can't change the query:

```python
for name in ("Supplier", "HAS_COMPONENT", "Supplier) DETACH DELETE (n"):
    try:
        gdb._safe(name)
        print(f"accepted: {name}")
    except ValueError as e:
        print(f"refused:  {e}")
```

```text
accepted: Supplier
accepted: HAS_COMPONENT
refused:  unsafe label/type name: 'Supplier) DETACH DELETE (n'
```

> **What you just saw:** Ordinary names pass; a "name" that would smuggle a `DETACH DELETE` into the statement is refused before any Cypher is built.
The names come from our own ontology, so this is a guard against mistakes as much as attacks. Any value pasted into query text needs one.

### Concept 8 — Queries that know about time

`validFrom` turns "the lead time" into "the lead time **on a given date**". That's a small version of **temporal data modeling**:
facts have a period in which they're true. The data alone doesn't answer the question; the query must apply the rule:

> *an agreement is in force on date X if it has no `validFrom`, or its `validFrom` ≤ X; among those, the most recent one wins.*

Step 10 shows the same graph giving 21 days in March and 28 days in April. The rule lives in the **query**, so every query writer must know it,
including an LLM that writes queries (the question-answering experiment). That's why the rule was later added to the ontology's comment for `validFrom`.

Now, the steps, where each concept is applied to the validated graph.

---
## Step 1 — Connect to Neo4j

| | |
|---|---|
| **What** | Open a connection to the Neo4j database running in Docker, and print its version. |
| **Who** | 🐍 Python (official `neo4j` driver) → 🗄️ Neo4j. |
| **Why** | Everything after this writes to or reads from this database. |
| **In → Out** | `.env` settings → `driver` (a connection) |

```python
from myontograph import graphdb as gdb
from myontograph.ontology import load_ontology

onto = load_ontology()            # v0.3
driver = gdb.connect()            # reads NEO4J_URI / USER / PASSWORD from .env
print(gdb.run(driver, "CALL dbms.components() YIELD name, versions RETURN name, versions"))
```

```text
[{'name': 'Neo4j Kernel', 'versions': ['5.26.34']}]
```

> **What you just saw:** We're connected to Neo4j 5. `gdb.run(driver, cypher)` is our small helper: send a Cypher query, get rows back as Python dicts.

---
## Step 2 — Generate the mapping rules from the ontology

| | |
|---|---|
| **What** | Compute, for every ontology term, what it becomes in Neo4j: which labels each class gets, which relationship type each property becomes, and which attributes are single values or lists. |
| **Who** | 🐍 Python (`mapping()`), entirely from the ontology. Nothing is written per class by hand. |
| **Why** | This is the OWL → property graph translation from the ontology experiment's preview, now made real with your decisions. |
| **In → Out** | `onto` → mapping tables |

```python
m = gdb.mapping(onto)

print("CLASS → NODE LABELS (decision 2: + all ancestors + :Entity)")
for cls, labels in m["labels"].items():
    print(f"   {cls:<16} → :{':'.join(labels)}")
print("\nOBJECT PROPERTY → RELATIONSHIP TYPE")
for p, t in sorted(m["relationships"].items()):
    extra = f"   (derived from {' → '.join(m['derived'][p])}, decision l)" if p in m["derived"] else ""
    print(f"   {p:<14} → :{t}{extra}")
for p, why in m["skipped"].items():
    print(f"   {p:<14} → (none: {why}; Neo4j can follow any relationship backwards)")
print("\nDATATYPE PROPERTY → NODE PROPERTY")
for p, kind in sorted(m["properties"].items()):
    print(f"   {p:<14} → {kind}")
```

```text
CLASS → NODE LABELS (decision 2: + all ancestors + :Entity)
   City             → :Entity:City
   Country          → :Entity:Country
   Facility         → :Entity:Facility
   Item             → :Entity:Item
   Manufacturer     → :Entity:Manufacturer:Organization
   Organization     → :Entity:Organization
   Part             → :Entity:Part:Item
   Plant            → :Entity:Plant:Facility
   Product          → :Entity:Product:Item
   Shipment         → :Entity:Shipment
   Supplier         → :Entity:Supplier:Organization
   SupplyAgreement  → :Entity:SupplyAgreement
   Warehouse        → :Entity:Warehouse:Facility

OBJECT PROPERTY → RELATIONSHIP TYPE
   carries        → :CARRIES
   coversPart     → :COVERS_PART
   hasAgreement   → :HAS_AGREEMENT
   hasComponent   → :HAS_COMPONENT
   inCountry      → :IN_COUNTRY
   locatedIn      → :LOCATED_IN
   manufactures   → :MANUFACTURES
   operates       → :OPERATES
   shipsFrom      → :SHIPS_FROM
   shipsTo        → :SHIPS_TO
   stores         → :STORES
   supplies       → :SUPPLIES   (derived from hasAgreement → coversPart, decision l)
   suppliedBy     → (none: inverse of supplies; Neo4j can follow any relationship backwards)

DATATYPE PROPERTY → NODE PROPERTY
   leadTimeDays   → single value
   name           → one display name + `aliases` list
   quantity       → single value
   shipDate       → single value
   sku            → single value
   status         → single value
   validFrom      → single value
```

> **What you just saw:** Three translation rules carry most of the weight:
**(1) Hierarchy → extra labels.** Neo4j has no "subclass", so a Supplier node also gets `:Organization` and `:Entity`. Then
`MATCH (o:Organization)` finds suppliers too.
**(2) Inverse properties disappear.** `suppliedBy` is just `SUPPLIES` read backwards: `(part)<-[:SUPPLIES]-(supplier)`.
**(3) Functional → single value**, everything else → a list. One exception we chose: `name` becomes one display name plus an
`aliases` list (VoltCells has two names), so queries can simply say `{name: '…'}`.

---
## Step 3 — Read the validated data and prepare it

| | |
|---|---|
| **What** | Read the graph and provenance saved by the validation experiment, and convert them into node rows and relationship rows, attaching each fact's sources and evidence. |
| **Who** | 🐍 Python (`load_validated()` → `to_rows()`). |
| **Why** | Decision n: only data that passed validation is loaded. Decision m: provenance travels with the data, as properties. |
| **In → Out** | `data/validated/graph.ttl` + `provenance.json` → node rows + relationship rows |

```python
import json
nodes, rels = gdb.load_validated(onto)
print(f"{len(nodes)} nodes and {len(rels)} relationships to load\n")

print("One node row:")
print(json.dumps(next(n for n in nodes if n["id"] == "ag_voltcells_cells_2026_04"), indent=2, default=str))
print("\nOne relationship row:")
print(json.dumps(next(r for r in rels if r["type"] == "STORES" and "plant" in r["from"]), indent=2))
```

```text
47 nodes and 58 relationships to load

One node row:
{
  "id": "ag_voltcells_cells_2026_04",
  "class": "SupplyAgreement",
  "props": {
    "leadTimeDays": 28,
    "evidence_leadTimeDays": [
      "increases from 21 to 28 days"
    ],
    "name": "VoltCells 21700 cell supply agreement (from 1 April 2026)",
    "validFrom": "2026-04-01",
    "evidence_validFrom": [
      "effective 1 April 2026"
    ],
    "sources": [
      "email"
    ]
  }
}

One relationship row:
{
  "from": "acme_lyon_plant",
  "to": "cl_21700",
  "type": "STORES",
  "sources": [
    "story"
  ],
  "evidence": [
    "The Lyon plant also keeps a small buffer stock of cells on site."
  ]
}
```

> **What you just saw:** A node row has an `id`, its ontology `class`, and `props`: the attributes (`leadTimeDays`, `validFrom` as a real date), the
**evidence** for each attribute (`evidence_leadTimeDays`) and the **sources** (which documents mentioned it).
A relationship row has its two ends, its type and, again, `sources` and `evidence`.
Why `evidence_leadTimeDays` and not "evidence *on* the property"? **Neo4j properties can't have properties of their own**, so
per-attribute provenance needs a companion property. One more small model mismatch.

---
## Step 4 — Start from an empty database

| | |
|---|---|
| **What** | Delete everything, then create a uniqueness rule: no two `:Entity` nodes may share an `id`. |
| **Who** | 🐍 Python sends two Cypher statements; 🗄️ Neo4j enforces the rule from now on. |
| **Why** | Decision 2: the graph is **rebuildable** from documents + ontology, so we never patch it, we rebuild it. The constraint also makes lookups by `id` fast. |
| **In → Out** | any old graph → empty graph + constraint |

```python
gdb.reset(driver)
print(gdb.run(driver, "MATCH (n) RETURN count(n) AS nodes"))
print(gdb.run(driver, "SHOW CONSTRAINTS YIELD name, labelsOrTypes, properties"))
```

```text
[{'nodes': 0}]
[{'name': 'entity_id', 'labelsOrTypes': ['Entity'], 'properties': ['id']}]
```

> **What you just saw:** Zero nodes, and the `entity_id` constraint is in place. Every load gives the same graph from the same inputs, which is what you want while the ontology is still changing.

---
## Step 5 — Write the nodes

| | |
|---|---|
| **What** | For each class, send one Cypher statement that creates all nodes of that class with their labels and properties. |
| **Who** | 🐍 Python generates the Cypher (`node_cypher()`) and sends it; 🗄️ Neo4j writes. |
| **Why** | Labels can't be query parameters in Cypher, so the code builds the statement text from the ontology's class names (checked to be plain words). |
| **In → Out** | node rows → nodes in Neo4j |

```python
print("Generated Cypher for the Supplier class:\n")
print(gdb.node_cypher(m["labels"]["Supplier"]), "\n")

written = gdb.write_nodes(driver, nodes, onto)
print("Nodes written per class:", written)
```

```text
Generated Cypher for the Supplier class:

UNWIND $rows AS row
MERGE (n:Entity {id: row.id})
SET n:Supplier:Organization, n += row.props 

Nodes written per class: {'City': 9, 'Country': 7, 'Manufacturer': 1, 'Organization': 2, 'Part': 6, 'Plant': 3, 'Product': 2, 'Shipment': 3, 'Supplier': 5, 'SupplyAgreement': 6, 'Warehouse': 3}
```

> **What you just saw:** `UNWIND $rows` loops over all rows in one request; `MERGE ... {id: row.id}` creates the node only if that id doesn't exist yet;
`SET n:Supplier:Organization` adds the labels; `n += row.props` copies the properties. One statement per class, 11 classes.

---
## Step 6 — Write the relationships

| | |
|---|---|
| **What** | For each relationship type, connect the nodes and store `sources` and `evidence` on the relationship. |
| **Who** | 🐍 Python (`rel_cypher()`); 🗄️ Neo4j writes. |
| **Why** | Relationships are where the graph's value lies: "which supplier → which part → which product" are all relationship hops. |
| **In → Out** | relationship rows → relationships in Neo4j |

```python
print("Generated Cypher for STORES:\n")
print(gdb.rel_cypher("STORES"), "\n")

written = gdb.write_relationships(driver, rels)
print("Relationships written per type:", written)
```

```text
Generated Cypher for STORES:

UNWIND $rows AS row
MATCH (a:Entity {id: row.from}), (b:Entity {id: row.to})
MERGE (a)-[r:STORES]->(b)
SET r.sources = row.sources, r.evidence = row.evidence 

Relationships written per type: {'CARRIES': 3, 'COVERS_PART': 6, 'HAS_AGREEMENT': 6, 'HAS_COMPONENT': 9, 'IN_COUNTRY': 9, 'LOCATED_IN': 6, 'MANUFACTURES': 2, 'OPERATES': 6, 'SHIPS_FROM': 3, 'SHIPS_TO': 3, 'STORES': 5}
```

> **What you just saw:** Eleven relationship types, all from the ontology. Notice there's no `SUPPLIES` yet: it was never extracted (the extraction experiment left derived
facts out on purpose). We create it next, from the ontology's property chain.

---
## Step 7 — Create the derived `SUPPLIES` relationships

| | |
|---|---|
| **What** | Turn the OWL property chain *(hasAgreement then coversPart ⇒ supplies)* into a Cypher statement and run it. |
| **Who** | 🐍 Python generates Cypher from `owl:propertyChainAxiom` (`derived_cypher()`); 🗄️ Neo4j computes and stores the result. |
| **Why** | Decision l: store `SUPPLIES` because most questions want "who supplies what" without walking through agreements. In OWL a reasoner did this (the ontology experiment); here we do it once, at load time. |
| **In → Out** | agreements in the graph → `SUPPLIES` shortcuts, each marked `derived` and pointing to the agreement(s) behind it |

```python
print("Cypher generated from the ontology's property chain:\n")
print(gdb.derived_cypher("supplies", onto.properties["supplies"].chain), "\n")
print("Created:", gdb.write_derived(driver, onto))

for r in gdb.run(driver, "MATCH (s)-[r:SUPPLIES]->(p) RETURN s.name AS supplier, p.name AS part, r.via AS via ORDER BY supplier"):
    print(f"   {r['supplier']:<22} SUPPLIES {r['part']:<34} via {r['via']}")
```

```text
Cypher generated from the ontology's property chain:

MATCH (x)-[:HAS_AGREEMENT]->(n1)-[:COVERS_PART]->(y)
WITH x, y, collect(DISTINCT n1.id) AS via
MERGE (x)-[r:SUPPLIES]->(y)
SET r.derived = true, r.via = via, r.rule = 'hasAgreement o coversPart'
RETURN count(r) AS created 

Created: {'SUPPLIES': 5}
   Alu Tech               SUPPLIES aluminium frame FR-AL7             via ['ag_alutech_frames']
   Circuitra              SUPPLIES battery management board BMS-12    via ['ag_circuitra_bms']
   DriveCo                SUPPLIES hub motor HM-250                   via ['ag_driveco_motors']
   Ferro Frames           SUPPLIES aluminium frame FR-AL7             via ['ag_ferro_frames']
   VoltCells Sp. z o.o.   SUPPLIES Li-ion cell 21700                  via ['ag_voltcells_cells', 'ag_voltcells_cells_2026_04']
```

> **What you just saw:** Five `SUPPLIES` relationships. VoltCells' one points **via two agreements** (the 21-day one and the 2026-04 version):
one fact, two reasons. Each derived relationship records the rule and the agreements it came from, so it's still explainable.
**This is "reasoning", done by a query instead of an OWL reasoner**: same rule, different engine.

---
## Step 8 — Check the load

| | |
|---|---|
| **What** | Count nodes per label, and compare with what we sent. |
| **Who** | 🗄️ Neo4j answers; 🐍 Python compares. |
| **Why** | Never trust a load without checking it. And this is where decision 2 (ancestor labels) becomes visible. |
| **In → Out** | Neo4j → label counts |

```python
total = gdb.run(driver, "MATCH (n) RETURN count(n) AS n")[0]["n"]
print(f"Nodes in Neo4j: {total}   (sent: {len(nodes)})\n")
for r in gdb.run(driver, "MATCH (n) UNWIND labels(n) AS label RETURN label, count(*) AS nodes ORDER BY label"):
    print(f"   :{r['label']:<16} {r['nodes']}")
```

```text
Nodes in Neo4j: 47   (sent: 47)

   :City             9
   :Country          7
   :Entity           47
   :Facility         6
   :Item             8
   :Manufacturer     1
   :Organization     8
   :Part             6
   :Plant            3
   :Product          2
   :Shipment         3
   :Supplier         5
   :SupplyAgreement  6
   :Warehouse        3
```

> **What you just saw:** Counts match. Look at the **parent labels**: `:Organization` has 8 nodes (1 manufacturer + 5 suppliers + 2 plain organizations),
`:Facility` 6 (plants + warehouses), `:Item` 8 (parts + products), `:Entity` 47 (everything). Those nodes were *never* given those classes
in the data; the ontology's hierarchy put them there.

---
## Step 9 — Ask competency questions in Cypher

| | |
|---|---|
| **What** | Answer four of our eight competency questions with hand-written Cypher queries. |
| **Who** | 🧑 Queries written by hand. 🗄️ Neo4j runs them. |
| **Why** | This proves the graph can answer what it was built for, and gives us **reference queries**: in the question-answering experiment, Claude will write queries itself, and we'll compare its answers with these. |
| **In → Out** | question → Cypher → rows |

```python
def ask(title, cypher, **params):
    print(f"── {title}\n{cypher}\n")
    for row in gdb.run(driver, cypher, **params):
        print("   ", {k: str(v) for k, v in row.items()})
    print()

ask("CQ1: Which suppliers provide parts used, directly or indirectly, in the E-Bike X1?",
"""MATCH (prod:Product {name: 'E-Bike X1'})-[:HAS_COMPONENT*1..]->(part:Part)<-[:SUPPLIES]-(s:Supplier)
RETURN s.name AS supplier, collect(DISTINCT part.name) AS parts ORDER BY supplier""")

ask("CQ4: Which parts have only one supplier?",
"""MATCH (part:Part)<-[:SUPPLIES]-(s:Supplier)
WITH part, collect(s.name) AS suppliers WHERE size(suppliers) = 1
RETURN part.name AS part, suppliers[0] AS onlySupplier ORDER BY part""")

ask("CQ8: Which shipments left a facility in Poland in March 2026?",
"""MATCH (sh:Shipment)-[:SHIPS_FROM]->(f:Facility)-[:LOCATED_IN]->(:City)-[:IN_COUNTRY]->(:Country {name: 'Poland'})
WHERE date('2026-03-01') <= sh.shipDate < date('2026-04-01')
RETURN sh.name AS shipment, f.name AS from, sh.shipDate AS shipped, sh.status AS status""")
```

```text
── CQ1: Which suppliers provide parts used, directly or indirectly, in the E-Bike X1?
MATCH (prod:Product {name: 'E-Bike X1'})-[:HAS_COMPONENT*1..]->(part:Part)<-[:SUPPLIES]-(s:Supplier)
RETURN s.name AS supplier, collect(DISTINCT part.name) AS parts ORDER BY supplier

    {'supplier': 'Alu Tech', 'parts': "['aluminium frame FR-AL7']"}
    {'supplier': 'Circuitra', 'parts': "['battery management board BMS-12']"}
    {'supplier': 'DriveCo', 'parts': "['hub motor HM-250']"}
    {'supplier': 'Ferro Frames', 'parts': "['aluminium frame FR-AL7']"}
    {'supplier': 'VoltCells Sp. z o.o.', 'parts': "['Li-ion cell 21700']"}

── CQ4: Which parts have only one supplier?
MATCH (part:Part)<-[:SUPPLIES]-(s:Supplier)
WITH part, collect(s.name) AS suppliers WHERE size(suppliers) = 1
RETURN part.name AS part, suppliers[0] AS onlySupplier ORDER BY part

    {'part': 'Li-ion cell 21700', 'onlySupplier': 'VoltCells Sp. z o.o.'}
    {'part': 'battery management board BMS-12', 'onlySupplier': 'Circuitra'}
    {'part': 'hub motor HM-250', 'onlySupplier': 'DriveCo'}

── CQ8: Which shipments left a facility in Poland in March 2026?
MATCH (sh:Shipment)-[:SHIPS_FROM]->(f:Facility)-[:LOCATED_IN]->(:City)-[:IN_COUNTRY]->(:Country {name: 'Poland'})
WHERE date('2026-03-01') <= sh.shipDate < date('2026-04-01')
RETURN sh.name AS shipment, f.name AS from, sh.shipDate AS shipped, sh.status AS status

    {'shipment': 'SH-1042', 'from': 'VoltCells warehouse in Wrocław', 'shipped': '2026-03-03', 'status': 'delayed'}
    {'shipment': 'SH-1051', 'from': 'VoltCells warehouse in Poznań', 'shipped': '2026-03-18', 'status': 'None'}
```

> **What you just saw:** Each query shows an earlier decision at work:
**CQ1** `-[:HAS_COMPONENT*1..]->` follows the bill of materials any number of levels deep (transitivity, computed at query time, decision l), and uses the derived `SUPPLIES`.
**CQ4** is a simple count over `SUPPLIES`: cells, BMS boards and hub motors are single-sourced; frames have two suppliers.
**CQ8** walks Facility → City → Country, possible because of the `City`→`Country` change (decision b). In v0.1 this would have been text matching.
SH-1051's status is empty: the email never stated it. The graph honestly says "unknown" instead of guessing.

---
## Step 10 — A question that depends on the date (CQ3)

| | |
|---|---|
| **What** | Ask for the lead time of each part in the E-Bike X1, as of two different dates. |
| **Who** | 🗄️ Neo4j, with the date passed as a parameter. |
| **Why** | Decision h (`validFrom` agreement versions) only pays off if queries use it. This query picks, per part and supplier, the agreement that is in force on the given day. |
| **In → Out** | question + date → lead times valid on that date |

```python
cq3 = """MATCH (prod:Product {name: 'E-Bike X1'})-[:HAS_COMPONENT*1..]->(part:Part)
      <-[:COVERS_PART]-(a:SupplyAgreement)<-[:HAS_AGREEMENT]-(s:Supplier)
WHERE a.validFrom IS NULL OR a.validFrom <= date($today)          // agreements already in force
WITH part, s, a ORDER BY coalesce(a.validFrom, date('1900-01-01')) DESC
WITH part, s, collect(a)[0] AS current                             // the most recent one per part+supplier
RETURN part.name AS part, s.name AS supplier, current.leadTimeDays AS leadTimeDays
ORDER BY leadTimeDays DESC"""
for today in ("2026-03-25", "2026-04-15"):
    ask(f"CQ3 as of {today}", cq3, today=today)
```

```text
── CQ3 as of 2026-03-25
MATCH (prod:Product {name: 'E-Bike X1'})-[:HAS_COMPONENT*1..]->(part:Part)
      <-[:COVERS_PART]-(a:SupplyAgreement)<-[:HAS_AGREEMENT]-(s:Supplier)
WHERE a.validFrom IS NULL OR a.validFrom <= date($today)          // agreements already in force
WITH part, s, a ORDER BY coalesce(a.validFrom, date('1900-01-01')) DESC
WITH part, s, collect(a)[0] AS current                             // the most recent one per part+supplier
RETURN part.name AS part, s.name AS supplier, current.leadTimeDays AS leadTimeDays
ORDER BY leadTimeDays DESC

    {'part': 'hub motor HM-250', 'supplier': 'DriveCo', 'leadTimeDays': '60'}
    {'part': 'aluminium frame FR-AL7', 'supplier': 'Ferro Frames', 'leadTimeDays': '35'}
    {'part': 'aluminium frame FR-AL7', 'supplier': 'Alu Tech', 'leadTimeDays': '28'}
    {'part': 'Li-ion cell 21700', 'supplier': 'VoltCells Sp. z o.o.', 'leadTimeDays': '21'}
    {'part': 'battery management board BMS-12', 'supplier': 'Circuitra', 'leadTimeDays': '14'}

── CQ3 as of 2026-04-15
MATCH (prod:Product {name: 'E-Bike X1'})-[:HAS_COMPONENT*1..]->(part:Part)
      <-[:COVERS_PART]-(a:SupplyAgreement)<-[:HAS_AGREEMENT]-(s:Supplier)
WHERE a.validFrom IS NULL OR a.validFrom <= date($today)          // agreements already in force
WITH part, s, a ORDER BY coalesce(a.validFrom, date('1900-01-01')) DESC
WITH part, s, collect(a)[0] AS current                             // the most recent one per part+supplier
RETURN part.name AS part, s.name AS supplier, current.leadTimeDays AS leadTimeDays
ORDER BY leadTimeDays DESC

    {'part': 'hub motor HM-250', 'supplier': 'DriveCo', 'leadTimeDays': '60'}
    {'part': 'aluminium frame FR-AL7', 'supplier': 'Ferro Frames', 'leadTimeDays': '35'}
    {'part': 'Li-ion cell 21700', 'supplier': 'VoltCells Sp. z o.o.', 'leadTimeDays': '28'}
    {'part': 'aluminium frame FR-AL7', 'supplier': 'Alu Tech', 'leadTimeDays': '28'}
    {'part': 'battery management board BMS-12', 'supplier': 'Circuitra', 'leadTimeDays': '14'}
```

> **What you just saw:** Before 1 April the cells take **21** days; after, **28**. Same graph, different answer depending on the date, which is exactly the
behaviour Claude asked for in the validation experiment (*"the graph needs a time-bounded value"*). The longest lead time (the hub motor, 60 days)
doesn't change. Note the query has to know the rule *"no validFrom = valid since the beginning"*. That rule lives in the query, not the
data: worth remembering for the question-answering experiment, where Claude writes the queries.

---
## Step 11 — Provenance: where did a fact come from?

| | |
|---|---|
| **What** | Ask the graph for the evidence behind the cell lead times, and behind a derived `SUPPLIES` relationship. |
| **Who** | 🗄️ Neo4j. |
| **Why** | Decision m: every fact can be traced back to a document and a quote, even inside the graph database. |
| **In → Out** | question → facts + sources + quotes |

```python
ask("Where do the cell lead times come from?",
"""MATCH (a:SupplyAgreement)-[:COVERS_PART]->(:Part {id: 'cl_21700'})
RETURN a.id AS agreement, a.leadTimeDays AS days, a.validFrom AS validFrom,
       a.sources AS documents, a.evidence_leadTimeDays AS evidence""")

ask("Why does the graph say VoltCells supplies the cells? (derived fact → agreements → evidence)",
"""MATCH (s:Supplier {id: 'voltcells'})-[d:SUPPLIES]->(p:Part)
UNWIND d.via AS agreementId
MATCH (s)-[h:HAS_AGREEMENT]->(a:SupplyAgreement {id: agreementId})
RETURN d.rule AS derivedBy, agreementId, h.sources AS documents, h.evidence AS evidence""")
```

```text
── Where do the cell lead times come from?
MATCH (a:SupplyAgreement)-[:COVERS_PART]->(:Part {id: 'cl_21700'})
RETURN a.id AS agreement, a.leadTimeDays AS days, a.validFrom AS validFrom,
       a.sources AS documents, a.evidence_leadTimeDays AS evidence

    {'agreement': 'ag_voltcells_cells_2026_04', 'days': '28', 'validFrom': '2026-04-01', 'documents': "['email']", 'evidence': "['increases from 21 to 28 days']"}
    {'agreement': 'ag_voltcells_cells', 'days': '21', 'validFrom': 'None', 'documents': "['email', 'story']", 'evidence': "['the lead time is 21 days', 'increases from 21 to 28 days']"}

── Why does the graph say VoltCells supplies the cells? (derived fact → agreements → evidence)
MATCH (s:Supplier {id: 'voltcells'})-[d:SUPPLIES]->(p:Part)
UNWIND d.via AS agreementId
MATCH (s)-[h:HAS_AGREEMENT]->(a:SupplyAgreement {id: agreementId})
RETURN d.rule AS derivedBy, agreementId, h.sources AS documents, h.evidence AS evidence

    {'derivedBy': 'hasAgreement o coversPart', 'agreementId': 'ag_voltcells_cells', 'documents': "['email', 'story']", 'evidence': "['under its supply agreement with Acme the lead time is 21 days', 'our supply agreement for 21700 cells']"}
    {'derivedBy': 'hasAgreement o coversPart', 'agreementId': 'ag_voltcells_cells_2026_04', 'documents': "['email']", 'evidence': "['the lead time under our supply agreement for 21700 cells increases from 21 to 28 days']"}
```

> **What you just saw:** Every number can be explained: *21 days* comes from the story (*"the lead time is 21 days"*), *28 days from 1 April* from the email.
And even the **derived** `SUPPLIES` relationship can be explained: rule → agreements → the documents and quotes behind each agreement.
This traceability is what makes LLM-built graphs trustworthy.

---
## Step 12 — See it (optional, in your browser)

| | |
|---|---|
| **What** | Look at the graph visually in Neo4j Browser. |
| **Who** | 🧑 You. |
| **Why** | Seeing the graph builds intuition that tables can't. |

1. Open **http://localhost:7474**. Log in with user `neo4j` and the password from `.env` (default `ontograph123`).
2. Paste this query and press ▶:

```cypher
MATCH p = (:Product {name: 'E-Bike X1'})-[:HAS_COMPONENT*1..]->(:Part)<-[:COVERS_PART]-(:SupplyAgreement)<-[:HAS_AGREEMENT]-(:Supplier)
RETURN p
```
You'll see the bike, its parts (two levels deep), the agreements, and the suppliers behind them.

3. Click a node to see its properties (`sources`, `evidence_…`, `validFrom`). Try `MATCH (n:Organization) RETURN n` to see the hierarchy labels in action.

---
## What this experiment taught us

| What we saw | Step | Lesson |
|---|---|---|
| Labels, types and properties generated from OWL | 2, 5, 6 | The ontology drives the database schema too. One contract, from extraction to storage. |
| Ancestor labels make `:Organization` find suppliers | 8 | Neo4j has no hierarchy, so we copy it into labels (decision 2). |
| Per-attribute evidence needs `evidence_<attr>` | 3 | Property graphs can't attach metadata to a property: a small model mismatch. |
| `SUPPLIES` created from the property chain | 7 | OWL reasoning can be "compiled" into a query and run once at load time. |
| Path query `*1..` for indirect components | 9 | Transitivity is computed when queried, not stored. |
| City → Country walk | 9 | Modeling choices (decision b) decide what's easy to ask. |
| Lead time depends on the date | 10 | `validFrom` works, **but only if the query applies the rule**. |
| Every fact traceable to a quote | 11 | Provenance survives the move to Neo4j. |

---
## 🎯 Key takeaways: patterns to reuse

The table above is *what happened*. These are the lessons to carry into your own projects.

**1. Generate the database mapping from the ontology.**
* **Do:** derive labels, relationship types, property kinds and derived-fact queries from the ontology in code, never per class by hand.
* **Why:** the same `.ttl` already drives extraction and validation; with the mapping generated too, one change to the ontology flows all the way to the database (Steps 2, 5–7).
* **Watch out:** anything pasted into query text (labels, types) must be checked: only plain names (Concept 7).

**2. Give every ontology rule an explicit home.**
* **Do:** for each rule decide: materialize at load, compute at query time, drop, or check before loading (Concept 4). Write the decision down.
* **Why:** the database ignores rules it doesn't know. A rule with no home is silently lost.
* **Watch out:** materialized facts go stale when their sources change. Store *why* they exist (`via`, `rule`) and rebuild instead of patching.

**3. The database stores; it doesn't check. Validate before loading.**
* **Do:** put validation in front of the only route into the database; declare the few constraints the database can enforce (uniqueness).
* **Why:** Neo4j accepted any label or value we would have sent. Only validated data went in (decision n).

**4. Promote a relationship to a node when it needs identity, history or links of its own.**
* **Do:** model agreements, contracts, versions and events as nodes; keep simple links as relationships.
* **Why:** `SupplyAgreement` versions with `validFrom`, and their provenance, would be awkward or impossible on a relationship (Concept 5).

**5. Make loads idempotent and rebuild from source.**
* **Do:** `MERGE` on a unique id, a uniqueness constraint, batched `UNWIND`, and a full rebuild from documents + ontology + decisions. Check the counts after loading (Step 8).
* **Why:** the same inputs always give the same graph, which is what you want while the ontology is still changing.

**6. Rules that live in queries must be shared with every query writer.**
* **Do:** write rules like "in force on date X" into the ontology (comments) as well as into hand-written queries.
* **Why:** the time-aware answer only works if the query applies the rule (Step 10). An LLM writing queries can only follow a rule it's told about.

> **In one line:** the ontology drives the database too. Decide where each rule lives, validate before loading, and rebuild instead of patching.

---
## 🧭 Decisions taken

How questions in plain English are answered. All five are applied in the question-answering experiment.

| # | Question | Choice | Why |
|---|---|---|---|
| o | **What does Claude know about the graph?** | A schema description **generated from the ontology** (labels, relationship directions, properties and their meanings), plus example values | Only the ontology knows *meanings* and rules such as "no `validFrom` = always valid" (Step 10) |
| p | **Safety** | **Read-only**, with two locks: a keyword check that rejects write queries, and a read transaction | An LLM must never be able to modify or delete the graph |
| q | **How do we know it works?** | **Evaluate** on all 8 competency questions against the hand-written reference queries (Step 9) | Turns "seems to work" into a score |
| r | **The answer** | Claude writes a short answer from the rows, **citing sources** | Plain English, and still traceable to the documents |
| s | **When a query fails** | Send the error back to Claude for **one retry** | A common, cheap fix |
