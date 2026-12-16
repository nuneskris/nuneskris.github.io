---
title: "The ontology: our contract"
layout: layouts/piece.njk
section: ai
group: LLMs, Ontologies and Knowledge Graphs
sectionLabel: AI
order: 1
permalink: /ai/llm-ontology-graph/01-ontology-basics/
date: 2026-12-15
excerpt: "We look closely at a small, hand-built OWL ontology for a supply chain: what's in it, what an OWL reasoner can *infer* from it, and how it will later map onto a Neo4j graph."
---

> 💻 **Code for this experiment:** [the notebook](https://github.com/nuneskris/learnLLMOntoGraph/blob/main/notebooks/01_ontology_basics.ipynb) · [`ontology.py`](https://github.com/nuneskris/learnLLMOntoGraph/blob/main/src/myontograph/ontology.py) · [all helper code](https://github.com/nuneskris/learnLLMOntoGraph/tree/main/src/myontograph) · [the full project on GitHub](https://github.com/nuneskris/learnLLMOntoGraph)

### In one sentence
We look closely at a small, hand-built OWL ontology for a supply chain: what's in it, what an OWL reasoner can *infer* from it,
and how it will later map onto a Neo4j graph.


### Who does what (icons used in every step)
| Icon | Actor | Role in this notebook |
|---|---|---|
| 🧑 | **You** (the human) | Wrote the ontology and example files; makes the design decisions |
| 🐍 | **Python code** (`rdflib` + our code in `src/myontograph/`) | Reads the files, queries and prints them |
| 📚 | **OWL reasoner** (`owlrl`) | Derives new facts from the rules in the ontology |

No LLM in this experiment. No API key or Docker needed.

> 📌 **Ontology version:** this notebook teaches **v0.1**, the starting point (`ontology/versions/v0.1/`). The ontology has since evolved (see `ontology/CHANGELOG.md`); from the extraction experiment on, the notebooks use the current `ontology/supply_chain.ttl`.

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
| **Who** | 🧑 You (via me) wrote this file by hand. 🐍 Python only prints it. |
| **Why** | Before using tools, see what an ontology physically is: a plain text file of triples. |
| **In → Out** | `supply_chain.ttl` → two text extracts |

```python
from myontograph.ontology import V01_DIR   # this notebook uses ontology version 0.1 (see ontology/CHANGELOG.md)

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
| **Who** | 🐍 `rdflib` parses the file; our `load_ontology()` (in `src/myontograph/ontology.py`) organizes it. |
| **Why** | Every later experiment (LLM prompts, validation, Neo4j mapping) reads the ontology through this one function, so the `.ttl` file stays the single source of truth. |
| **In → Out** | `supply_chain.ttl` → `onto` object |

```python
from myontograph.ontology import load_ontology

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
## Step 2b — The concepts `load_ontology()` reads

| | |
|---|---|
| **What** | Go through the RDF/OWL ideas that `load_ontology()` looks for in the file, one at a time, and see each one in the triples. |
| **Who** | 🐍 Python (`rdflib`) shows the triples; the explanations are the point. |
| **Why** | `load_ontology()` is really a short list of questions asked of the triples ("which things are classes?", "what is this property's range?"). Each question is an RDF/OWL concept. Know the concepts and you know what the ontology can and can't express. |
| **In → Out** | `onto.graph` → the concepts, seen in the triples |

| # | Concept | In one line |
|---|---|---|
| 1 | Triples | Everything, the schema included, is *subject – predicate – object*. |
| 2 | IRIs and namespaces | Every name is a globally unique web-style identifier. |
| 3 | Classes and subclasses | A class is a **set** of things; a subclass is a subset. |
| 4 | Blank nodes | Nodes without a name, used to build structure (lists, groups). |
| 5 | Object vs datatype properties | Links between things vs values attached to a thing. |
| 6 | Domain and range | What a property connects: they *describe*, they don't *restrict*. |
| 7 | Property characteristics | Extra logical rules on a property: transitive, functional, ... |
| 8 | Inverse properties | One link, two names, one per direction. |
| 9 | Property chains | A path of two links implies a direct link. |
| 10 | Asserted vs inferred | What's written vs what follows from it. |

### Concept 1 — Everything is a triple, the schema too

An RDF graph is just a set of statements *subject – predicate – object*. There is no separate "schema language" next to the data:
"`Supplier` is a class" is a triple, exactly like "`VoltCells` is a supplier" is a triple. The only difference is the vocabulary used
(`owl:Class`, `rdfs:subClassOf`, ... are terms defined by the W3C standards).

So *loading an ontology* means *reading certain triples and recognizing their meaning*. Here is everything the file says about `Supplier`:

```python
from rdflib import OWL, RDF, RDFS, BNode, Literal, URIRef

g = onto.graph
nm = g.namespace_manager
supplier = onto.classes["Supplier"].iri
for p, o in sorted(g.predicate_objects(supplier)):
    print(f"sc:Supplier  {p.n3(nm):<18} {o.n3(nm)}")
```

```text
sc:Supplier  rdf:type           owl:Class
sc:Supplier  rdfs:comment       "An organization that supplies parts."
sc:Supplier  rdfs:label         "Supplier"
sc:Supplier  rdfs:subClassOf    sc:Organization
```

> **What you just saw:** Four statements make up "the class `Supplier`": it *is a* class (`rdf:type owl:Class`), it's a subset of `Organization`,
and it has a human-readable label and comment. The labels and comments are not decoration: in the extraction experiment they're what the LLM reads to understand each term.

### Concept 2 — IRIs and namespaces

Names in RDF are **IRIs** (web-address-like identifiers), e.g. `http://example.org/supplychain#Supplier`. Two consequences:

* **Same IRI = same thing, everywhere.** If two files both mention `sc:Supplier`, they talk about the same class. That's what lets RDF merge data from many sources without a join step.
* **Different IRI = possibly different things.** `sc:Supplier` and `other:Supplier` are unrelated unless someone says otherwise.

A **namespace** is the shared beginning of a group of IRIs; a **prefix** (`sc:`, `owl:`, `xsd:`) is a short alias for it.
The part after the namespace is the **local name** (`Supplier`). We use local names as Python keys and, later, as Neo4j labels, which are not global.
That's safe here because all our terms live in one namespace.

```python
for prefix in ("sc", "owl", "rdfs", "xsd"):
    print(f"{prefix + ':':<6} = {dict(nm.namespaces())[prefix]}")
print()
print("full IRI:  ", supplier)
print("prefixed:  ", supplier.n3(nm))
print("local name:", onto.classes["Supplier"].name)
```

```text
sc:    = http://example.org/supplychain#
owl:   = http://www.w3.org/2002/07/owl#
rdfs:  = http://www.w3.org/2000/01/rdf-schema#
xsd:   = http://www.w3.org/2001/XMLSchema#

full IRI:   http://example.org/supplychain#Supplier
prefixed:   sc:Supplier
local name: Supplier
```

### Concept 3 — Classes are sets; subclass means subset

In OWL a class is a **set of individuals**. `Supplier rdfs:subClassOf Organization` means *every member of Supplier is also a member of Organization*.
Not "inherits fields from", as in object-oriented code: it's purely about membership.

Things that follow from "subset":
* It **stacks**: if `A ⊆ B` and `B ⊆ C`, then `A ⊆ C`. That's why we need *all ancestors*, not just the direct parent, when we pick Neo4j labels (`onto.ancestors()`, Step 9).
* An individual can belong to **many classes** at once, and nothing stops two classes from overlapping... unless you say so.
  That's what the `owl:AllDisjointClasses` statement does: no individual may be in two of the top-level groups. (An empty overlap has to be *stated*: see Concept 10.)

```python
print("Subset statements (rdfs:subClassOf):")
for child, parent in sorted(g.subject_objects(RDFS.subClassOf)):
    print(f"   {child.n3(nm):<18} ⊆ {parent.n3(nm)}")

from rdflib.collection import Collection
group = next(g.subjects(RDF.type, OWL.AllDisjointClasses))
members = Collection(g, g.value(group, OWL.members))
print("\nDisjoint (no overlap allowed):", ", ".join(m.n3(nm) for m in members))
```

```text
Subset statements (rdfs:subClassOf):
   sc:Manufacturer    ⊆ sc:Organization
   sc:Part            ⊆ sc:Item
   sc:Plant           ⊆ sc:Facility
   sc:Product         ⊆ sc:Item
   sc:Supplier        ⊆ sc:Organization
   sc:Warehouse       ⊆ sc:Facility

Disjoint (no overlap allowed): sc:Organization, sc:Item, sc:Facility, sc:Location, sc:Shipment, sc:SupplyAgreement
```

### Concept 4 — Blank nodes

Not every node needs a name. A **blank node** (written `[]` or `_:x`) is a node that exists only to hold structure.
Our file uses them for two things:
* the **disjointness group** above (`[] a owl:AllDisjointClasses`): the group itself needs no name;
* **RDF lists**, like the list of disjoint members or the property chain (Concept 9). A list is stored as a linked list of blank nodes, each with `rdf:first` (the item) and `rdf:rest` (the rest of the list).

Because blank nodes have no global name, they can't be referred to from another file and can't become a Neo4j label. That's why the loader keeps only *named* classes (`URIRef`) and skips blank nodes.

```python
blanks = {s for s in g.subjects() if isinstance(s, BNode)}
in_lists = [b for b in blanks if (b, RDF.first, None) in g]
print(f"{len(blanks)} blank nodes: {len(in_lists)} are list cells (rdf:first/rdf:rest), "
      f"{len(blanks) - len(in_lists)} is the disjointness group")
```

```text
9 blank nodes: 8 are list cells (rdf:first/rdf:rest), 1 is the disjointness group
```

### Concept 5 — Object properties vs datatype properties

OWL splits properties in two, by what sits at the object end of the triple:

| | Object property | Datatype property |
|---|---|---|
| Connects | a thing → another **thing** (an IRI) | a thing → a **value** (a literal: text, number, date) |
| Example fact | `ex:Acme sc:operates ex:AcmePlant` | `ex:AgreementVC1 sc:leadTimeDays 21` |
| Range is | a class (`Facility`) | a datatype (`xsd:integer`) |
| In Neo4j | a relationship | a node property |

The split matters because only *things* can have further facts about them. A value can't: `21` can't have a supplier.
That's why the lead time, which belongs to a supplier–part *pair*, needed its own thing, `SupplyAgreement`, rather than being a property on an edge (your decision 1).

```python
from rdflib import Graph
facts = Graph().parse(V01_DIR / "examples.ttl")
for s, p, o in sorted(facts.triples((None, None, None))):
    if str(s).endswith(("AgreementVC1", "Lyon")) and p != RDF.type:
        kind = "value (Literal)  -> datatype property" if isinstance(o, Literal) else "thing (IRI)      -> object property"
        print(f"{s.n3(facts.namespace_manager):<16} {p.n3(facts.namespace_manager):<17} {o.n3(facts.namespace_manager):<22} {kind}")
```

```text
ex:AgreementVC1  sc:coversPart     ex:Cell                thing (IRI)      -> object property
ex:AgreementVC1  sc:leadTimeDays   "21"^^xsd:integer      value (Literal)  -> datatype property
ex:Lyon          sc:country        "France"               value (Literal)  -> datatype property
ex:Lyon          sc:name           "Lyon"                 value (Literal)  -> datatype property
```

### Concept 6 — Domain and range

`rdfs:domain` says what kind of thing is at the **start** of a property; `rdfs:range` what kind is at the **end**:
`shipsFrom` has domain `Shipment` and range `Facility`.

Two things to understand early:
* **They are optional.** `name` has no domain: any thing may have a name. The loader then reports `None`, meaning "anything".
* **They describe, they don't restrict.** OWL reads `X shipsFrom Y` as *"therefore X is a Shipment and Y is a Facility"*, not as *"reject this if X isn't a Shipment"*.
  You'll see this bite in Step 8 (the plant that becomes a warehouse). Checking, rather than concluding, is a separate job: the validation experiment.

### Concept 7 — Property characteristics

A property can carry extra logical rules, each stated as one more `rdf:type` triple on the property (Step 5 showed the triple for `hasComponent`):

| Characteristic | Rule | Supply-chain reading | Used here on |
|---|---|---|---|
| **Transitive** | A→B and B→C ⇒ A→C | a component of a component is a component | `hasComponent` |
| **Functional** | at most one value per subject | a facility is in **one** location; a shipment leaves from **one** facility | `locatedIn`, `shipsFrom`, `shipsTo`, `coversPart`, `sku` |
| **Symmetric** | A→B ⇒ B→A | (e.g. "partners with") | not used |
| **Inverse functional** | at most one subject per value | a SKU identifies one item | not used |

Note how *functional* is again an inference rule in OWL: if a facility had two locations, OWL would conclude they're the **same** location,
not report an error. Neo4j knows none of these rules, so each one becomes a decision in the Neo4j experiment (Step 9 flags them with ⚠).

### Concept 8 — Inverse properties

`suppliedBy owl:inverseOf supplies` says: *"Cell suppliedBy VoltCells" is the same fact as "VoltCells supplies Cell"*, read the other way.
It exists for convenience (in RDF a triple only reads one way).

Notice that the file declares **no domain or range** for `suppliedBy` (Step 4 shows `-`). They aren't needed: they follow from `supplies`
(domain `Part`, range `Supplier`, swapped). That's a first example of Concept 10. Neo4j can follow any relationship in both directions, so we won't store inverses there at all.

### Concept 9 — Property chains

`owl:propertyChainAxiom` says that following one property and then another implies a third, direct property:

```
Supplier ──hasAgreement──► SupplyAgreement ──coversPart──► Part
    └────────────────────── supplies ─────────────────────────┘   (implied)
```

This is how the ontology keeps both views of the same fact: the **detailed** one (an agreement, which can hold a lead time)
and the **shortcut** (`supplies`) that's easy to ask about. The chain is an ordered list, so it's stored as an RDF list of blank nodes (Concept 4):

```python
head = g.value(onto.properties["supplies"].iri, OWL.propertyChainAxiom)
node, step = head, 1
while node != RDF.nil:
    print(f"step {step}: {g.value(node, RDF.first).n3(nm):<16} (list cell {node.n3()})")
    node, step = g.value(node, RDF.rest), step + 1
print("=> implies sc:supplies")
```

```text
step 1: sc:hasAgreement  (list cell _:n5dbc9a9d988246d9b4197c57b5bf13d3b8)
step 2: sc:coversPart    (list cell _:n5dbc9a9d988246d9b4197c57b5bf13d3b9)
=> implies sc:supplies
```

### Concept 10 — Asserted vs inferred (and the open world)

Everything above is about what's **asserted**: the triples actually in the file. `load_ontology()` reads only that, on purpose.
What **follows** from those triples (Acme is an Organization, VoltCells supplies the Cell, `suppliedBy` goes from Part to Supplier) is **inferred**,
and that's the reasoner's job (Step 8).

OWL reasons under the **open-world assumption**: a missing fact is *unknown*, not *false*. That's why:
* disjointness has to be stated (otherwise two classes *might* overlap),
* domain/range and functional properties lead to conclusions rather than errors.

A property graph like Neo4j does the opposite (**closed world**): what isn't stored isn't true. Bridging those two views is a thread through the whole project.

#### Summary: concept → triple → where it's used later
| Concept | Triple pattern the loader looks for | Later use |
|---|---|---|
| Class | `?c rdf:type owl:Class` | node labels (M5), extraction types (M3) |
| Subclass | `?c rdfs:subClassOf ?parent` | extra labels (M5) |
| Object / datatype property | `?p rdf:type owl:ObjectProperty` / `owl:DatatypeProperty` | relationships vs node properties (M5) |
| Domain / range | `?p rdfs:domain ?d`, `?p rdfs:range ?r` | what the LLM may extract (M3), validation (M4) |
| Characteristics | `?p rdf:type owl:TransitiveProperty`, ... | path queries, "at most one" checks (M4, M5) |
| Inverse | `?p owl:inverseOf ?q` | skipped in Neo4j (M5) |
| Chain | `?p owl:propertyChainAxiom ( ... )` | materialized `SUPPLIES` (M5) |

---
## Step 3 — See the class hierarchy

| | |
|---|---|
| **What** | Print the classes as a tree: which classes are more specific versions of others. |
| **Who** | 🐍 Python (`print_class_tree()`). |
| **Why** | The hierarchy is the first thing a reasoner uses (Step 8), and the first problem for Neo4j, which has no hierarchy (Step 9). |
| **In → Out** | `onto` → tree |

```python
from myontograph.ontology import print_class_tree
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
| **Why** | These are the only relationships and attributes the LLM will be allowed to produce (the extraction experiment), and they become Neo4j relationship types and properties (the Neo4j experiment). |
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
  owl:propertyChainAxiom     _:n5dbc9a9d988246d9b4197c57b5bf13d3b8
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
| **Who** | 🧑 You (via me) wrote them by hand. In the extraction experiment, 🤖 Claude will produce facts like these from text. |
| **Why** | The ontology alone has no data. To see what reasoning does, we need some facts to reason about. |
| **In → Out** | `examples.ttl` → text |

```python
print((V01_DIR / "examples.ttl").read_text(encoding="utf-8"))
```

```text
@prefix sc:  <http://example.org/supplychain#> .
@prefix ex:  <http://example.org/data#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .

# A handful of hand-written facts ("individuals") used in the ontology experiment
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
# (Open world: OWL infers, it does not reject. Remember this in the validation experiment.)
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
> The LLM *will* produce sloppy facts in the extraction experiment. To **reject** them instead of silently "explaining" them,
> we'll add our own **closed-world validation** in the validation experiment.

---
## Step 9 — Preview: how will this become a Neo4j graph?

| | |
|---|---|
| **What** | Apply simple mapping rules (class → label, relationship → relationship type, attribute → node property) and flag where OWL and Neo4j disagree (⚠). |
| **Who** | 🐍 Python. Just a preview; the real mapping is built in the Neo4j experiment. |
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
and the reified `SupplyAgreement` (node or edge?). Those become decisions in the Neo4j experiment.

---
## 🎯 Key takeaways: patterns to reuse

The steps above explain *how* things work. These are the lessons to carry into your own projects.

**1. Make the ontology the contract, and generate everything else from it.**
* **Do:** keep one machine-readable schema file (`supply_chain.ttl`) and *read* it from code, never retype its terms in prompts, code or database setup.
* **Why:** in this project the LLM form (the extraction experiment), the validation rules (the validation experiment) and the Neo4j labels (the Neo4j experiment) all come from this one file. Change it once and everything follows.
* **Watch out:** a class name hard-coded somewhere else is a second, silent copy of the contract that will drift.

**2. When a value belongs to a *pair* of things, make the pair a thing.**
* **Do:** if an attribute depends on two entities (a lead time depends on supplier **and** part), create a class for the relationship (`SupplyAgreement`), and keep the convenient shortcut (`supplies`) as something *derived* (a property chain).
* **Why:** an attribute can only sit on one node. Put it on the supplier and "VoltCells has lead time 21" stops being true as soon as it supplies a second part.
* **Watch out:** this is the most common modeling mistake, for people and LLMs alike. Ask "lead time *of what*?" for every attribute.

**3. OWL rules *infer*; they don't *validate*.**
* **Do:** read domain, range and functional properties as "if this is stated, then conclude that". If you need to **reject** bad data, add a separate closed-world check (SHACL or code, see the validation experiment).
* **Why:** in Step 8 the reasoner didn't reject the plant that `stores` cells; it concluded the plant is a warehouse. Under the open world, missing or odd information is explained, not refused.
* **Watch out:** "the ontology will catch it" is a false sense of safety. It catches nothing unless you add validation.

**4. Store what's stated; derive what follows.**
* **Do:** for every rule (subclass, inverse, transitive, chain), decide *where* its conclusions are produced: by a reasoner, by a query at read time, or stored once by your loader.
* **Why:** `suppliedBy`, indirect components and `Acme is an Organization` were never written down; the rules produced them. Storing them by hand too would create two versions of the same fact that can disagree.
* **Watch out:** a derived fact that's also stored needs to be recomputed whenever its sources change.

**5. Check the gap to your target system early.**
* **Do:** before building, list each ontology feature and say how the target (here Neo4j) will handle it: map directly, drop, replace with a path query, enforce in code, or store.
* **Why:** Step 9 showed that most of the ontology maps cleanly, and exactly the *rules* don't (hierarchy, inverse, transitive, functional, chain). Each ⚠ became a design decision instead of a surprise.
* **Watch out:** a feature with no plan in the target system isn't enforced anywhere, even if the ontology states it.

> **In one line:** the ontology is a *contract plus rules*. Know which rules infer, which must be validated, and which your database will need you to implement.

---
## 🧭 Decisions taken

What was decided after this experiment, and where it shows up later.

| # | Decision | Choice | Why | Applied in |
|---|---|---|---|---|
| 1 | Where does `leadTimeDays` live? | On a `SupplyAgreement` class, with a property chain that derives `supplies` | A lead time belongs to a supplier–part *pair*, not to the supplier or the part alone | this ontology (v0.1, Steps 3 and 8) |
| 2 | Neo4j labels: every parent class, or only the most specific one? | Every parent label, plus a shared `:Entity` label. The graph is rebuilt whenever the ontology changes | Neo4j has no class hierarchy: a query for `:Organization` must still find suppliers | Neo4j experiment |
| 3 | What does the LLM see when it drafts an ontology? | Both the domain story and the competency questions | The questions set the scope; the story adds richness | drafting experiment |

Left open here, settled in the validation experiment (decision k): in Neo4j, is a `SupplyAgreement` a node or a `SUPPLIES` relationship carrying `leadTimeDays`? It became a **node**.
