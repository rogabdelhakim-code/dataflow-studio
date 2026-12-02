# DataFlow Studio — Enterprise ETL & Data Integration Platform

DataFlow Studio is a professional, production-quality ETL and data integration workstation inspired by Talend, Pentaho (Kettle), and modern data engineering platforms.

---

## Quick Start on Windows

### 1. Launch Application (Single Command)
Double-click or run:
```cmd
start.bat
```
This script:
- Verifies your Python and Node environments
- Serves the compiled React + TypeScript frontend and FastAPI engine on `http://localhost:8000`
- Automatically opens your default web browser

### 2. Development Mode (Live Hot-Reload)
To run frontend and backend in live reload mode:
```cmd
dev.bat
```
- Backend runs on `http://127.0.0.1:8000`
- Vite frontend runs on `http://localhost:5173` (proxied to backend)

### 3. Stop Application
```cmd
stop.bat
```

### 4. Run Automated Test Suite
```cmd
test.bat
```

---

## Core Capabilities Implemented

### 1. Architecture & Security
- **Backend:** Python + FastAPI async REST API & WebSockets.
- **Frontend:** React 18 + TypeScript + Vite + Lucide Icons + Tailwind CSS.
- **Metadata Storage:** SQLite repository (`data/metadata/dataflow_meta.db`).
- **Security Vault:** Passwords and OpenRouter API keys are encrypted at rest with AES-256 (GCM mode) and masked across UI logs.
- **Internationalization:** Full bilingual support in English and French (`en.json` & `fr.json`).

### 2. Connectors & Diagnostics
- **Pluggable Architecture:** `BaseConnector` interface with multi-step diagnostics:
  - DNS / Host Resolution
  - TCP Socket & Port Reachability
  - Database Engine Handshake
  - Authentication Verification
  - Schema Catalog Inspection
  - Human-readable Troubleshooting Advisor
- **Supported Formats:**
  - SQL: SQLite, PostgreSQL, MySQL / MariaDB
  - NoSQL: MongoDB
  - Files: CSV, TSV, TXT, Excel (.xlsx multi-sheet), JSON

### 3. Built-In Demo Environment (Zero Configuration)
The system immediately initializes a local demo SQLite database (`data/demo/dataflow_demo.db`) containing:
- `customers` (100 rows with names, emails, addresses, statuses)
- `products` (SKUs, categories, pricing, stock levels)
- `orders` (150 orders with customer foreign keys and order dates)
- `order_items` (Order line items linking orders and products)
- `employees` (Department salaries and hire dates)
- Sample files: `marketing_leads.csv`, `inventory_q4.xlsx` (2 sheets), and `partner_events.json`

### 4. Database & Schema Explorer
- Interactive table tree browser with instant search
- Paged virtualized data grid (50 rows/page, column sorting, text filtering)
- Column profiler: null ratios, unique counts, min/max/avg, sample values, and Data Quality Score
- Visual ER diagram displaying foreign key relationships

### 5. Visual ETL Designer
- Node workflow: Source Node -> Transform Steps -> Target Node
- Transformations supported:
  - `select_columns`: Select specific columns
  - `rename_columns`: Map old names to new names (e.g. `customer_id` -> `client_id`)
  - `filter_rows`: Filter on equals, not equals, contains, is_not_null
  - `deduplicate`: Drop duplicates on column subsets
  - `calculate_column`: Concatenate, uppercase, lowercase
- Execution Modes:
  - **Preview:** Evaluates first $N$ sample rows side-by-side (Before vs. After)
  - **Dry Run:** Analyzes volume, expected output, and duplicate risks with 0 database changes
  - **Execute:** Full chunked streaming execution with live progress

### 6. SQL Studio & Safety Guard
- Multi-dialect SQL editor
- AST / Token analyzer intercepting dangerous operations (`DROP`, `DELETE`, `TRUNCATE`, `ALTER`, `UPDATE`)
- Requires explicit user checkbox confirmation before executing destructive SQL
- Execution timer and CSV export

### 7. OpenRouter AI Copilot
- Zero hard-coded credentials: Enter your key in Settings -> OpenRouter
- Dynamic model retrieval (DeepSeek, Claude 3.5 Sonnet, GPT-4o, Gemini Flash)
- **Privacy Shield:** Transmits only table and column schema names by default; never transmits raw database records
- Context-aware assistance: Explain Table, Suggest Column Mappings, Convert SQL Dialects, Normalization analysis.
