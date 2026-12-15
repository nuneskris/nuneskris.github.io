---
title: "Module 1 — The ontology: our contract"
layout: layouts/piece.njk
section: ai
group: LLMs, Ontologies and Knowledge Graphs
sectionLabel: AI
order: 1
permalink: /ai/llm-ontology-graph/01-ontology-basics/
date: 2026-12-15
excerpt: "We look closely at a small, hand-built OWL ontology for a supply chain: what's in it, what an OWL reasoner can *infer* from it, and how it will later map onto a Neo4j graph."
---

> 💻 **Code for this module:** [the notebook](https://github.com/nuneskris/learnLLMOntoGraph/blob/main/notebooks/01_ontology_basics.ipynb) · [`ontology.py`](https://github.com/nuneskris/learnLLMOntoGraph/blob/main/src/ontograph/ontology.py) · [all helper code](https://github.com/nuneskris/learnLLMOntoGraph/tree/main/src/ontograph) · [the full project on GitHub](https://github.com/nuneskris/learnLLMOntoGraph)

### In one sentence
We look closely at a small, hand-built OWL ontology for a supply chain: what's in it, what an OWL reasoner can *infer* from it,
and how it will later map onto a Neo4j graph.

### Why start here?
Everything in this project revolves around the ontology:
* the **LLM** will be told *"only produce facts that fit this ontology"* (Modules 3–4),
* the **graph database** will be shaped by it (Module 5),
* and **questions** will be translated into queries using it (Module 6).

So before an LLM or a database is involved, we need to understand what the ontology says and what it gives us.

### Where we are in the project
```
 ► Module 1 ◄        Module 2          Module 3            Module 4         Module 5          Module 6
 Hand-built    →   LLM drafts an  →   LLM extracts    →   Validate    →   Load into   →   Ask questions
 ontology          ontology           facts from text     the facts       Neo4j           in plain English
 (THIS NOTEBOOK)
```

### Who does what (icons used in every step)
| Icon | Actor | Role in this notebook |
|---|---|---|
| 🧑 | **You** (the human) | Wrote the ontology and example files; makes the design decisions |
| 🐍 | **Python code** (`rdflib` + our code in `src/ontograph/`) | Reads the files, queries and prints them |
| 📚 | **OWL reasoner** (`owlrl`) | Derives new facts from the rules in the ontology |

No LLM in this module. No API key or Docker needed.

> 📌 **Ontology version:** this notebook teaches **v0.1**, the starting point (`ontology/versions/v0.1/`). The ontology has since evolved (see `ontology/CHANGELOG.md`); Module 3 onward uses the current `ontology/supply_chain.ttl`.

### Words you'll meet
| Term | Meaning here |
|---|---|
| **Triple** | The basic unit of RDF/OWL: *subject – predicate – object*, e.g. `VoltCells – supplies – Cell`. An ontology file is just a set of triples. |
| **Class** | A type of thing, e.g. `Supplier`. Becomes a node *label* in Neo4j. |
| **Subclass** | A more specific type: every `Supplier` is also an `Organization`. |
| **Object property** | A relationship between two things, e.g. `supplies`. Becomes a *relationship type* in Neo4j. |
| **Datatype property** | An attribute with a value, e.g. `leadTimeDays = 21`. Becomes a node *property* in Neo4j. |
| **Domain / range** | Which class a relationship starts from / points to: `supplies` goes from `Supplier` to `Part`. |
| **Turtle (.ttl)** | A text format for writing triples. |
| **SPARQL** | The query language for triples (like SQL, for RDF). |
| **Reasoner** | A program that applies the ontology's rules to derive facts nobody wrote down. |
| **Individual** | A concrete thing (VoltCells, the Lyon plant), as opposed to a class (Supplier, Plant). |

---
## Step 1 — Peek at the raw ontology file

| | |
|---|---|
| **What** | Print two short extracts of `ontology/versions/v0.1/supply_chain.ttl`, the file that *is* our ontology. |
| **Who** | 🧑 Written by hand. 🐍 Python only prints it. |
| **Why** | Before using tools, see what an ontology physically is: a plain text file of triples. |
| **In → Out** | `supply_chain.ttl` → two text extracts |

```python
from ontograph.ontology import V01_DIR   # this notebook uses ontology version 0.1 (see ontology/CHANGELOG.md)

text = (V01_DIR / "supply_chain.ttl").read_text(encoding="utf-8")
for start in ("sc:Supplier a owl:Class", "sc:hasComponent a owl:ObjectProperty"):
    i = text.index(start)
    print(text[i:text.index("\n\n", i)], "\n")
```

```text
sc:Supplier a owl:Class ;
    rdfs:subClassOf sc:Organization ;
    rdfs:label "Supplier" ;
    rdfs:comment "An organization that supplies parts." . 

sc:hasComponent a owl:ObjectProperty , owl:TransitiveProperty ;
    rdfs:label "has component" ;
    rdfs:domain sc:Item ;
    rdfs:range  sc:Part ;
    rdfs:comment "Bill of materials. Transitive: if A has B and B has C, then A has C." .
```

> **What you just saw:** How to read Turtle:
`sc:Supplier a owl:Class` means *"Supplier is a class"* (`a` is short for *is of type*).
`;` means *"same subject, next statement"*, so `rdfs:subClassOf sc:Organization` says *"Supplier is a subclass of Organization"*.
`.` ends the subject.
The second block says `hasComponent` is a relationship from `Item` to `Part`, and it's **transitive** (explained in Step 8).

---
## Step 2 — Load the ontology into Python

| | |
|---|---|
| **What** | Parse the file into an in-memory set of triples, then organize them into Python objects (classes, properties). |
| **Who** | 🐍 `rdflib` parses the file; our `load_ontology()` (in `src/ontograph/ontology.py`) organizes it. |
| **Why** | Every later module (LLM prompts, validation, Neo4j mapping) reads the ontology through this one function, so the `.ttl` file stays the single source of truth. |
| **In → Out** | `supply_chain.ttl` → `onto` object |

```python
from ontograph.ontology import load_ontology

onto = load_ontology(V01_DIR / "supply_chain.ttl")
print(f"{len(onto.graph)} triples in the file")
print(f"{len(onto.classes)} classes, {len(onto.object_properties)} relationships (object properties), "
      f"{len(onto.datatype_properties)} attributes (datatype properties)")
```

```text
152 triples in the file
12 classes, 12 relationships (object properties), 7 attributes (datatype properties)
```

> **What you just saw:** The whole ontology is about 150 triples. `onto` is our Python view of it: `onto.classes`, `onto.properties`, and the raw triples
in `onto.graph`. We'll use all three.

---
## Step 3 — See the class hierarchy

| | |
|---|---|
| **What** | Print the classes as a tree: which classes are more specific versions of others. |
| **Who** | 🐍 Python (`print_class_tree()`). |
| **Why** | The hierarchy is the first thing a reasoner uses (Step 8), and the first problem for Neo4j, which has no hierarchy (Step 9). |
| **In → Out** | `onto` → tree |

```python
from ontograph.ontology import print_class_tree
print_class_tree(onto)
```

```text
Facility
    └─ Plant
    └─ Warehouse
Item
    └─ Part
    └─ Product
Location
Organization
    └─ Manufacturer
    └─ Supplier
Shipment
SupplyAgreement
```

> **What you just saw:** Five top-level groups (`Organization`, `Item`, `Facility`, `Location`, `Shipment`) plus `SupplyAgreement` (your decision 1).
Indented classes are subclasses: a `Manufacturer` *is an* `Organization`, a `Part` *is an* `Item`.
The ontology also declares the top-level groups **disjoint**: nothing can be both an `Organization` and an `Item`.

---
## Step 4 — See the relationships and attributes

| | |
|---|---|
| **What** | List every property with its domain (start), range (end) and special characteristics. |
| **Who** | 🐍 Python. |
| **Why** | These are the only relationships and attributes the LLM will be allowed to produce (Module 3), and they become Neo4j relationship types and properties (Module 5). |
| **In → Out** | `onto` → two tables |

```python
def show(props):
    print(f"{'property':<16}{'domain (from)':<17}{'range (to)':<17}characteristics")
    print("-" * 80)
    for p in sorted(props, key=lambda p: p.name):
        extra = p.characteristics + ([f"inverseOf {p.inverse_of}"] if p.inverse_of else [])
        extra += [f"chain {' ∘ '.join(p.chain)}"] if p.chain else []
        print(f"{p.name:<16}{p.domain or '-':<17}{p.range or '-':<17}{', '.join(extra)}")

print("RELATIONSHIPS (object properties)"); show(onto.object_properties)
print("\nATTRIBUTES (datatype properties)"); show(onto.datatype_properties)
```

```text
RELATIONSHIPS (object properties)
property        domain (from)    range (to)       characteristics
--------------------------------------------------------------------------------
carries         Shipment         Item             
coversPart      SupplyAgreement  Part             Functional
hasAgreement    Supplier         SupplyAgreement  
hasComponent    Item             Part             Transitive
locatedIn       Facility         Location         Functional
manufactures    Manufacturer     Product          
operates        Organization     Facility         
shipsFrom       Shipment         Facility         Functional
shipsTo         Shipment         Facility         Functional
stores          Warehouse        Item             
suppliedBy      -                -                inverseOf supplies
supplies        Supplier         Part             chain hasAgreement ∘ coversPart

ATTRIBUTES (datatype properties)
property        domain (from)    range (to)       characteristics
--------------------------------------------------------------------------------
country         Location         string           
leadTimeDays    SupplyAgreement  integer          
name            -                string           
quantity        Shipment         integer          
shipDate        Shipment         date             
sku             Item             string           Functional
status          Shipment         string
```

> **What you just saw:** Read a row like a sentence: *"a `Shipment` `shipsFrom` a `Facility`"*.
The last column holds rules:
**Transitive** (`hasComponent`): if A has B and B has C, then A has C.
**Functional** (`locatedIn`, `shipsFrom`, ...): at most one value. A facility is in one location.
**inverseOf** (`suppliedBy`): the same link read backwards.
**chain** (`supplies`): *hasAgreement followed by coversPart* implies *supplies*.
Attributes have a data type as range (`integer`, `date`, ...) instead of a class.

---
## Step 5 — Where do those characteristics come from?

| | |
|---|---|
| **What** | Print the raw triples stored about two properties. |
| **Who** | 🐍 Python (`rdflib`). |
| **Why** | To show there's no magic: "Transitive" is just one more triple, and our loader looks for it. |
| **In → Out** | `onto.graph` → raw triples |

```python
nm = onto.graph.namespace_manager
for prop in ("hasComponent", "supplies"):
    print(f"--- every triple whose subject is sc:{prop}")
    for p, o in sorted(onto.graph.predicate_objects(onto.properties[prop].iri)):
        print(f"  {p.n3(nm):<26} {o.n3(nm)}")
```

```text
--- every triple whose subject is sc:hasComponent
  rdf:type                   owl:ObjectProperty
  rdf:type                   owl:TransitiveProperty
  rdfs:comment               "Bill of materials. Transitive: if A has B and B has C, then A has C."
  rdfs:domain                sc:Item
  rdfs:label                 "has component"
  rdfs:range                 sc:Part
--- every triple whose subject is sc:supplies
  rdf:type                   owl:ObjectProperty
  rdfs:comment               "A supplier provides a part. Derived from SupplyAgreement via a property chain, or stated directly."
  rdfs:domain                sc:Supplier
  rdfs:label                 "supplies"
  rdfs:range                 sc:Part
  owl:propertyChainAxiom     _:ncc23c9d140a5424bb4e326e230d3b44bb8
```

> **What you just saw:** `hasComponent` has **two** `rdf:type` triples: `owl:ObjectProperty` *and* `owl:TransitiveProperty`. That second one is the whole
"Transitive" characteristic. `load_ontology()` simply checks: *is the triple `(property, rdf:type, owl:TransitiveProperty)` present?*
For `supplies`, the chain is stored as `owl:propertyChainAxiom` pointing at `_:...`, a *blank node* that starts an RDF list
(`hasAgreement`, `coversPart`); the loader unrolls that list.

---
## Step 6 — Ask the ontology a question with SPARQL

| | |
|---|---|
| **What** | Query: *which relationships can point at a `Part`?*, including relationships that point at `Item` (since every Part is an Item). |
| **Who** | 🐍 Python runs a SPARQL query over the triples. |
| **Why** | The schema is data too, so we can query it. Later we'll feed answers like this to the LLM as context ("here's what you may say about Parts"). |
| **In → Out** | SPARQL query → list of relationships |

```python
q = '''
PREFIX sc:   <http://example.org/supplychain#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
SELECT ?prop ?domain ?range WHERE {
    ?prop rdfs:range ?range .               # a property and what it points to...
    sc:Part rdfs:subClassOf* ?range .       # ...where Part is that class, or a subclass of it
    OPTIONAL { ?prop rdfs:domain ?domain }
}
ORDER BY ?prop
'''
short = lambda t: str(t).split("#")[-1] if t else "?"
for row in onto.graph.query(q):
    print(f"({short(row.domain)}) -[{short(row.prop)}]-> ({short(row.range)})")
```

```text
(Shipment) -[carries]-> (Item)
(SupplyAgreement) -[coversPart]-> (Part)
(Item) -[hasComponent]-> (Part)
(Warehouse) -[stores]-> (Item)
(Supplier) -[supplies]-> (Part)
```

> **What you just saw:** Five relationships can end at a Part. Two of them (`carries`, `stores`) point at `Item`; they match because
`rdfs:subClassOf*` walks up the hierarchy (`*` = "zero or more steps"). This is a small taste of *using the hierarchy* in queries.

---
## Step 7 — Look at some example facts

| | |
|---|---|
| **What** | Print `ontology/versions/v0.1/examples.ttl`: a few concrete facts (individuals) about Acme Bikes, written using the ontology's vocabulary. |
| **Who** | 🧑 Written by hand. In Module 3, 🤖 Claude will produce facts like these from text. |
| **Why** | The ontology alone has no data. To see what reasoning does, we need some facts to reason about. |
| **In → Out** | `examples.ttl` → text |

```python
print((V01_DIR / "examples.ttl").read_text(encoding="utf-8"))
```

```text
@prefix sc:  <http://example.org/supplychain#> .
@prefix ex:  <http://example.org/data#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .

# A handful of hand-written facts ("individuals") used in Module 1
# to see what an OWL reasoner adds. Notice how little is stated:
# no ex:Acme a sc:Organization, no suppliedBy, no indirect components.

ex:Acme        a sc:Manufacturer ; sc:name "Acme Bikes" ;
               sc:manufactures ex:EBike ;
               sc:operates ex:AcmePlant .

# Note: we do NOT state "VoltCells supplies Cell". We state the agreement,
# and the property chain lets the reasoner derive the shortcut.
ex:VoltCells   a sc:Supplier ; sc:name "VoltCells Ltd" ;
               sc:hasAgreement ex:AgreementVC1 .
ex:AgreementVC1 a sc:SupplyAgreement ; sc:coversPart ex:Cell ; sc:leadTimeDays 21 .

ex:EBike       a sc:Product ; sc:name "E-Bike X1" ; sc:sku "EB-X1" ;
               sc:hasComponent ex:BatteryPack .
ex:BatteryPack a sc:Part ; sc:name "Battery Pack 500Wh" ; sc:sku "BP-500" ;
               sc:hasComponent ex:Cell .
ex:Cell        a sc:Part ; sc:name "Li-ion Cell 21700" ; sc:sku "CL-21700" .

ex:AcmePlant   a sc:Plant ; sc:name "Acme Plant Lyon" ; sc:locatedIn ex:Lyon .
ex:Lyon        a sc:Location ; sc:name "Lyon" ; sc:country "France" .

# A deliberately sloppy fact: 'stores' has domain Warehouse,
# so a reasoner will *infer* that AcmePlant is a Warehouse too.
# (Open world: OWL infers, it does not reject. Remember this in Module 4.)
ex:AcmePlant   sc:stores ex:Cell .
```

> **What you just saw:** Notice what is **not** written down: that Acme is an `Organization`, that VoltCells `supplies` the Cell, or that the E-Bike contains
the Cell. Also notice the deliberately **sloppy** last fact: the Lyon *plant* `stores` cells, but `stores` is defined for *warehouses*.

---
## Step 8 — Let the reasoner infer new facts

| | |
|---|---|
| **What** | Load ontology + example facts together, run an OWL reasoner, and print the facts it *added* about our individuals. |
| **Who** | 📚 The `owlrl` reasoner applies the ontology's rules. 🐍 Python compares before and after. |
| **Why** | This shows what the OWL rules (subclass, inverse, transitive, chain, domain) actually *do*, which is exactly what we must replicate or replace when we move to Neo4j. |
| **In → Out** | ontology + facts → facts + inferred facts |

```python
import owlrl
from rdflib import Graph, Namespace

EX = Namespace("http://example.org/data#")
SC = Namespace("http://example.org/supplychain#")

g = Graph()
g.parse(V01_DIR / "supply_chain.ttl")
g.parse(V01_DIR / "examples.ttl")
before = set(g)

owlrl.DeductiveClosure(owlrl.OWLRL_Semantics).expand(g)   # <- the reasoner runs here
new = set(g) - before
print(f"triples before: {len(before)}   after: {len(g)}   (+{len(new)}, mostly bookkeeping about the schema itself)\n")

short = lambda t: str(t).split("#")[-1]
# keep only new facts about our individuals; skip trivial "X sameAs X"
interesting = sorted(
    (short(s), short(p), short(o)) for s, p, o in new
    if str(s).startswith(str(EX)) and (str(o).startswith(str(SC)) or str(o).startswith(str(EX))) and s != o
)
print("NEW FACTS ABOUT OUR DATA:")
for s, p, o in interesting:
    print(f"  {s:<12} {p:<14} {o}")
```

```text
triples before: 180   after: 569   (+389, mostly bookkeeping about the schema itself)

NEW FACTS ABOUT OUR DATA:
  Acme         type           Organization
  AcmePlant    type           Facility
  AcmePlant    type           Warehouse
  BatteryPack  type           Item
  Cell         suppliedBy     VoltCells
  Cell         type           Item
  EBike        hasComponent   Cell
  EBike        type           Item
  VoltCells    supplies       Cell
  VoltCells    type           Organization
```

> **What you just saw:** each new fact comes from one rule in the ontology:
>
> | Inferred fact | Rule that produced it | What it means for us |
> |---|---|---|
> | `Acme type Organization` | `Manufacturer` is a subclass of `Organization` | Neo4j can't infer this. We must add both labels ourselves (your decision 2). |
> | `VoltCells supplies Cell` | property chain: `hasAgreement` then `coversPart` ⇒ `supplies` | The detailed form (agreement + lead time) and the shortcut stay consistent. |
> | `Cell suppliedBy VoltCells` | `suppliedBy` is the inverse of `supplies` | Neo4j doesn't need this: it can follow any edge backwards. |
> | `EBike hasComponent Cell` | `hasComponent` is transitive | Neo4j stores only direct links; we'll find indirect ones with a path query. |
> | `AcmePlant type Warehouse` ⚠️ | `stores` has domain `Warehouse` | **The important one.** OWL didn't reject the sloppy fact. It concluded the plant must be a warehouse. |
>
> **Why the last row matters:** in OWL, domain and range are *inference rules*, not *validation rules* (this is called the
> **open-world assumption**: OWL assumes missing information exists somewhere, rather than treating it as an error).
> The LLM *will* produce sloppy facts in Module 3. To **reject** them instead of silently "explaining" them,
> we'll add our own **closed-world validation** in Module 4.

---
## Step 9 — Preview: how will this become a Neo4j graph?

| | |
|---|---|
| **What** | Apply simple mapping rules (class → label, relationship → relationship type, attribute → node property) and flag where OWL and Neo4j disagree (⚠). |
| **Who** | 🐍 Python. Just a preview; the real mapping is built in Module 5. |
| **Why** | To spot the mismatches early. Each ⚠ is a design decision for later. |
| **In → Out** | `onto` → planned labels, relationship types, properties |

```python
import re

def rel_type(name):   # Neo4j convention: hasComponent -> HAS_COMPONENT
    return re.sub(r"([a-z])([A-Z])", r"\1_\2", name).upper()

print("NODE LABELS (decision 2: every node also gets its parent labels + :Entity)")
for c in sorted(onto.classes):
    note = "  ⚠ a relationship turned into a thing: node, or SUPPLIES edge with properties?" if c == "SupplyAgreement" else ""
    print(f"  {c:<16} -> :Entity:" + ":".join([c] + onto.ancestors(c)) + note)

print("\nRELATIONSHIP TYPES")
for p in sorted(onto.object_properties, key=lambda p: p.name):
    if p.inverse_of:
        print(f"  {p.name:<16}⚠ skipped: inverse of {p.inverse_of}; Neo4j can follow edges both ways")
        continue
    notes = []
    if p.chain:
        notes.append(f"⚠ derivable from {' -> '.join(p.chain)}: store it, or compute it?")
    if "Transitive" in p.characteristics:
        notes.append("⚠ transitive: query with a path pattern, don't store every indirect link")
    if "Functional" in p.characteristics:
        notes.append("⚠ 'at most one': Neo4j won't enforce it, our code must")
    print(f"  (:{p.domain})-[:{rel_type(p.name)}]->(:{p.range})  " + "  ".join(notes))

print("\nNODE PROPERTIES")
for p in sorted(onto.datatype_properties, key=lambda p: p.name):
    print(f"  :{p.domain or '(any)':<16} .{p.name} : {p.range}")
```

```text
NODE LABELS (decision 2: every node also gets its parent labels + :Entity)
  Facility         -> :Entity:Facility
  Item             -> :Entity:Item
  Location         -> :Entity:Location
  Manufacturer     -> :Entity:Manufacturer:Organization
  Organization     -> :Entity:Organization
  Part             -> :Entity:Part:Item
  Plant            -> :Entity:Plant:Facility
  Product          -> :Entity:Product:Item
  Shipment         -> :Entity:Shipment
  Supplier         -> :Entity:Supplier:Organization
  SupplyAgreement  -> :Entity:SupplyAgreement  ⚠ a relationship turned into a thing: node, or SUPPLIES edge with properties?
  Warehouse        -> :Entity:Warehouse:Facility

RELATIONSHIP TYPES
  (:Shipment)-[:CARRIES]->(:Item)  
  (:SupplyAgreement)-[:COVERS_PART]->(:Part)  ⚠ 'at most one': Neo4j won't enforce it, our code must
  (:Supplier)-[:HAS_AGREEMENT]->(:SupplyAgreement)  
  (:Item)-[:HAS_COMPONENT]->(:Part)  ⚠ transitive: query with a path pattern, don't store every indirect link
  (:Facility)-[:LOCATED_IN]->(:Location)  ⚠ 'at most one': Neo4j won't enforce it, our code must
  (:Manufacturer)-[:MANUFACTURES]->(:Product)  
  (:Organization)-[:OPERATES]->(:Facility)  
  (:Shipment)-[:SHIPS_FROM]->(:Facility)  ⚠ 'at most one': Neo4j won't enforce it, our code must
  (:Shipment)-[:SHIPS_TO]->(:Facility)  ⚠ 'at most one': Neo4j won't enforce it, our code must
  (:Warehouse)-[:STORES]->(:Item)  
  suppliedBy      ⚠ skipped: inverse of supplies; Neo4j can follow edges both ways
  (:Supplier)-[:SUPPLIES]->(:Part)  ⚠ derivable from hasAgreement -> coversPart: store it, or compute it?

NODE PROPERTIES
  :Location         .country : string
  :SupplyAgreement  .leadTimeDays : integer
  :(any)            .name : string
  :Shipment         .quantity : integer
  :Shipment         .shipDate : date
  :Item             .sku : string
  :Shipment         .status : string
```

> **What you just saw:** Most of the ontology maps cleanly. The ⚠ lines are where OWL has a *rule* that Neo4j doesn't understand:
inverses (not needed), transitivity (use path queries), "at most one" (enforce in code), the property chain (store or compute?),
and the reified `SupplyAgreement` (node or edge?). Those become decisions in Module 5.

---
## 🧭 Decisions made after this module
**Who:** 🧑 you.

| # | Question | Your decision |
|---|---|---|
| 1 | Where does `leadTimeDays` live? | **Model it properly**: a `SupplyAgreement` class, plus a property chain that derives `supplies` |
| 2 | In Neo4j: all parent labels, or only the most specific one? | **All parent labels + a shared `:Entity` label** (the common practice); the graph is rebuilt when the ontology changes |
| 3 | What does the LLM see when drafting an ontology (Module 2)? | **Both** the domain story and the competency questions |

Still open (Module 5): is a `SupplyAgreement` a **node**, or folded into a `SUPPLIES` relationship carrying `leadTimeDays`?

## ✍️ Optional exercises
* Add a `Distributor` class (subclass of `Organization`) to `supply_chain.ttl` and re-run Step 3.
* In `examples.ttl`, also make `ex:Lyon` an `sc:Organization` (breaking the disjointness rule). Re-run Step 8. Does the reasoner complain?
* Write a SPARQL query listing the classes that have no subclasses.
