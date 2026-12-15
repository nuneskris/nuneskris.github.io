---
title: What is unified data
layout: layouts/piece.njk
section: foundation
group: Data strategy
sectionLabel: Foundation
permalink: /foundation/1-1-1UnifiedData/
excerpt: "A single, coherent, and consistent view of the data across the organization <br/><img src='/images/portfolio/UnfiedDataMain.png'>"
redirect_from:
  - /portfolio/1-1-1UnifiedData
  - /portfolio/1-1-1UnifiedData/
---
<img width="612" alt="image" src="/images/portfolio/UnfiedDataMain.png">

We require to ask questions which requires a single answer which is framed by combining parts of the answer from multiple business functions or departments of an organization. Unified Data is the organization's ability to be able to consolidate meaning of the what parts of the answer and integrate all the parts of the answer from various relevant sources. 

This happens by deploying a system of people, process and tools for integrating and consolidating data from various sources and systems within an organization to create a single, coherent, and consistent view of the data. The goal of unified data is to ensure that all relevant data is accessible, accurate, and consistent across different departments and applications, facilitating better decision-making, improved operational efficiency, and enhanced data analytics.

# Main Considerations of Unified Data
By ***integrating*** and ***consolidating*** data from various sources, organizations can achieve a comprehensive and accurate view of their data, leading to improved decision-making, enhanced analytics, and greater operational efficiency.

## [Integrated Data](https://nuneskris.github.io/foundation/1-1-2IntegratedData/)
Integrated data refers to the process of combining data from multiple business functions to provide a comprehensive view of the business rather than an isolated view of a single business function. We build applications to support functionality within specific business functions. Data is generated within these applications and is typically managed and owned by these applications, with limited regard to how the data can be integrated with data from other systems.

Integrating data has been the major driver in data and analytics systems, as they strive to combine data from disparate sources, such as databases, applications, and external systems. We use integration tools and techniques such as ETL (Extract, Transform, Load) processes, data warehousing, and data lakes to achieve this integration. This is explored further in this seperate [article](https://nuneskris.github.io/foundation/1-1-2IntegratedData/).

### Unfied Data Example Scenario
Imagine a retail company that has separate systems for sales, inventory, customer relationship management (CRM), and finance. Each system stores data independently, leading to inconsistencies and difficulties in gaining a holistic view of the business.

<img width="612" alt="image" src="/images/portfolio/IntegrateDataScenario.png">

## Consolidated Data

<img width="612" alt="image" src="/images/portfolio/UnifiedData.png">

Consolidated data typically involves integrating data related to a specific entity or dataset from multiple sources into a single, comprehensive dataset. The goal is to aggregate data to provide a unified view for reporting, analysis, or decision-making purposes. The aggregation of data is related to a particular entity (e.g., customer, product, financial transaction) is collected from various source systems. Example: Collecting customer data from the CRM, sales database, and customer support system. 

A key step towards this goal is standardization of data to ensure consistency in format, definitions, and values. Example: Ensuring that customer IDs, names, and contact details follow a uniform format across all sources.

### Consolidated Data Example Scenario
* Entity: Customer Data
* Source Systems:
  * RM System: Stores customer contact details and interaction history.
  * Sales System: Records purchase transactions and sales metrics.
  * Support System: Tracks customer support tickets and service interactions.
* Result:
  *  A consolidated customer dataset that includes contact information, purchase history, and support interactions, providing a 360-degree view of the customer.

#### Difference of Consolidated data with Unified Data:
There is much confusion here. I like to use the below to differentiate between unified and consolidated data.

While consolidated data focuses on integrating specific data entities from multiple sources, unified data takes a broader approach. Unified data aims to create a consistent and coherent data environment across the entire organization, involving comprehensive data integration, standardization, and governance across all business functions and systems.

# Questions we can ask
By unifying this data, the company can achieve the following:
* Single Customer View: Combine customer information from the sales and CRM systems to get a complete profile of John Doe, including his purchase history and interactions.
* Integrated Product Data: Merge product information from the sales and inventory systems to monitor stock levels and sales performance.
* Consolidated Financial Data: Integrate financial transactions with sales data to analyze revenue and customer spending patterns.

# Related Pages
* [https://nuneskris.github.io/foundation/1-1-2IntegratedData/](https://nuneskris.github.io/foundation/1-1-2IntegratedData/)
