import sqlite3
import os
import json
import random
from datetime import datetime, timedelta
import pandas as pd
from backend.app.config import settings
from backend.app.models.connection import ConnectionConfig, EnvironmentEnum
from backend.app.database.meta_db import save_connection, list_connections

def init_demo_environment():
    settings.DEMO_DIR.mkdir(parents=True, exist_ok=True)
    demo_db_path = settings.DEMO_DB_PATH
    
    # 1. Create SQLite Demo DB if not exists or empty
    conn = sqlite3.connect(demo_db_path)
    cursor = conn.cursor()

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS customers (
            customer_id INTEGER PRIMARY KEY AUTOINCREMENT,
            first_name TEXT NOT NULL,
            last_name TEXT NOT NULL,
            email TEXT UNIQUE,
            phone TEXT,
            city TEXT,
            country TEXT,
            status TEXT DEFAULT 'ACTIVE',
            created_at TEXT NOT NULL
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS products (
            product_id INTEGER PRIMARY KEY AUTOINCREMENT,
            sku TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            category TEXT NOT NULL,
            unit_price REAL NOT NULL,
            stock_quantity INTEGER NOT NULL,
            supplier TEXT
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS orders (
            order_id INTEGER PRIMARY KEY AUTOINCREMENT,
            customer_id INTEGER NOT NULL,
            order_date TEXT NOT NULL,
            status TEXT NOT NULL,
            total_amount REAL NOT NULL,
            shipping_address TEXT,
            FOREIGN KEY (customer_id) REFERENCES customers (customer_id)
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS order_items (
            item_id INTEGER PRIMARY KEY AUTOINCREMENT,
            order_id INTEGER NOT NULL,
            product_id INTEGER NOT NULL,
            quantity INTEGER NOT NULL,
            unit_price REAL NOT NULL,
            FOREIGN KEY (order_id) REFERENCES orders (order_id),
            FOREIGN KEY (product_id) REFERENCES products (product_id)
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS employees (
            employee_id INTEGER PRIMARY KEY AUTOINCREMENT,
            full_name TEXT NOT NULL,
            email TEXT NOT NULL,
            department TEXT NOT NULL,
            salary REAL NOT NULL,
            hire_date TEXT NOT NULL
        )
    """)

    cursor.execute("SELECT count(*) FROM customers")
    if cursor.fetchone()[0] == 0:
        # Populate demo data
        first_names = ["James", "Emma", "Lucas", "Sophie", "Liam", "Olivia", "Noah", "Chloe", "William", "Zoe", "Alex", "Elena", "Gabriel", "Sarah", "Thomas"]
        last_names = ["Smith", "Dupont", "Martin", "Bernard", "Petit", "Robert", "Richard", "Durand", "Moreau", "Laurent", "Simon", "Michel", "Lefebvre", "Leroy", "Roux"]
        cities = [("Paris", "France"), ("Lyon", "France"), ("Marseille", "France"), ("Brussels", "Belgium"), ("Geneva", "Switzerland"), ("Montreal", "Canada"), ("London", "UK"), ("New York", "USA")]
        categories = ["Electronics", "Appliances", "Accessories", "Furniture", "Office Supplies"]

        # Insert 100 customers
        cust_ids = []
        for i in range(1, 101):
            fn = random.choice(first_names)
            ln = random.choice(last_names)
            city, country = random.choice(cities)
            email = f"{fn.lower()}.{ln.lower()}{i}@example.com"
            phone = f"+33 {random.randint(600000000, 799999999)}"
            status = random.choice(["ACTIVE", "ACTIVE", "ACTIVE", "INACTIVE", "VIP"])
            created_at = (datetime.now() - timedelta(days=random.randint(10, 500))).strftime("%Y-%m-%d %H:%M:%S")
            cursor.execute("""
                INSERT INTO customers (first_name, last_name, email, phone, city, country, status, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """, (fn, ln, email, phone, city, country, status, created_at))
            cust_ids.append(cursor.lastrowid)

        # Insert 30 products
        prod_ids = []
        product_templates = [
            ("Dell XPS 15", "Electronics", 1899.99, "Dell Direct"),
            ("MacBook Pro M3", "Electronics", 2499.00, "Apple Enterprise"),
            ("Logitech MX Master 3S", "Accessories", 99.90, "Logitech EMEA"),
            ("Ergonomic Standing Desk", "Furniture", 550.00, "FlexiSpot"),
            ("Herman Miller Aeron Chair", "Furniture", 1250.00, "Herman Miller"),
            ("Sony WH-1000XM5", "Electronics", 349.99, "Sony Corp"),
            ("LG 34-inch Ultrawide", "Electronics", 699.00, "LG Electronics"),
            ("Mechanical Keyboard K2", "Accessories", 89.00, "Keychron"),
            ("Nespresso Vertuo Pop", "Appliances", 119.00, "Nespresso"),
            ("USB-C Quad Dock 100W", "Accessories", 159.50, "CalDigit")
        ]
        for idx, (pname, cat, price, supp) in enumerate(product_templates):
            sku = f"SKU-2027-{idx+1:04d}"
            stock = random.randint(15, 300)
            cursor.execute("""
                INSERT INTO products (sku, name, category, unit_price, stock_quantity, supplier)
                VALUES (?, ?, ?, ?, ?, ?)
            """, (sku, pname, cat, price, stock, supp))
            prod_ids.append(cursor.lastrowid)

        # Insert 150 orders & order_items
        for i in range(1, 151):
            cid = random.choice(cust_ids)
            odate = (datetime.now() - timedelta(days=random.randint(1, 180))).strftime("%Y-%m-%d %H:%M:%S")
            ostatus = random.choice(["COMPLETED", "COMPLETED", "PROCESSING", "SHIPPED", "CANCELLED"])
            total_amt = 0.0
            cursor.execute("""
                INSERT INTO orders (customer_id, order_date, status, total_amount, shipping_address)
                VALUES (?, ?, ?, ?, ?)
            """, (cid, odate, ostatus, 0.0, f"{random.randint(1, 99)} Boulevard Saint-Germain"))
            order_id = cursor.lastrowid

            # 1 to 4 items per order
            num_items = random.randint(1, 4)
            for _ in range(num_items):
                pid = random.choice(prod_ids)
                qty = random.randint(1, 3)
                cursor.execute("SELECT unit_price FROM products WHERE product_id = ?", (pid,))
                u_price = cursor.fetchone()[0]
                item_total = u_price * qty
                total_amt += item_total
                cursor.execute("""
                    INSERT INTO order_items (order_id, product_id, quantity, unit_price)
                    VALUES (?, ?, ?, ?)
                """, (order_id, pid, qty, u_price))

            cursor.execute("UPDATE orders SET total_amount = ? WHERE order_id = ?", (round(total_amt, 2), order_id))

        # Insert 20 employees
        departments = ["Data Engineering", "BI & Analytics", "Sales", "Customer Success", "Product Management"]
        for i in range(1, 21):
            fn = random.choice(first_names)
            ln = random.choice(last_names)
            dept = random.choice(departments)
            sal = random.randint(45000, 95000)
            hdate = (datetime.now() - timedelta(days=random.randint(60, 1200))).strftime("%Y-%m-%d")
            cursor.execute("""
                INSERT INTO employees (full_name, email, department, salary, hire_date)
                VALUES (?, ?, ?, ?, ?)
            """, (f"{fn} {ln}", f"{fn.lower()}.{ln.lower()}@company.internal", dept, sal, hdate))

        conn.commit()
    conn.close()

    # 2. Generate CSV sample file
    csv_path = settings.DEMO_DIR / "marketing_leads.csv"
    if not csv_path.exists():
        leads_data = [
            {"lead_id": 1001, "company": "NexCorp", "contact_name": "Alice Vane", "email": "alice@nexcorp.io", "score": 88, "country": "France", "budget": 25000},
            {"lead_id": 1002, "company": "BioGenix", "contact_name": "Marc Dubreuil", "email": "m.dubreuil@biogenix.fr", "score": 94, "country": "France", "budget": 50000},
            {"lead_id": 1003, "company": "QuantumFlow", "contact_name": "David Miller", "email": "dmiller@quantum.co", "score": 72, "country": "UK", "budget": 18000},
            {"lead_id": 1004, "company": "Aura Retail", "contact_name": "Sarah Connor", "email": "sarah@auraretail.com", "score": 65, "country": "USA", "budget": 12000},
            {"lead_id": 1005, "company": "Alpine Tech", "contact_name": "Jean Favre", "email": "jean.favre@alpinetek.ch", "score": 91, "country": "Switzerland", "budget": 45000},
        ]
        pd.DataFrame(leads_data).to_csv(csv_path, index=False)

    # 3. Generate Excel sample file with 2 sheets
    excel_path = settings.DEMO_DIR / "inventory_q4.xlsx"
    if not excel_path.exists():
        with pd.ExcelWriter(excel_path, engine="openpyxl") as writer:
            sheet1_df = pd.DataFrame([
                {"warehouse_id": "WH-PARIS-01", "sku": "SKU-2027-0001", "aisle": "A12", "available_units": 45, "reorder_point": 20},
                {"warehouse_id": "WH-PARIS-01", "sku": "SKU-2027-0002", "aisle": "B04", "available_units": 18, "reorder_point": 25},
                {"warehouse_id": "WH-LYON-02", "sku": "SKU-2027-0003", "aisle": "C10", "available_units": 120, "reorder_point": 50},
                {"warehouse_id": "WH-LYON-02", "sku": "SKU-2027-0004", "aisle": "D01", "available_units": 30, "reorder_point": 15},
            ])
            sheet1_df.to_excel(writer, sheet_name="Stock Levels", index=False)
            sheet2_df = pd.DataFrame([
                {"warehouse_id": "WH-PARIS-01", "city": "Paris", "manager": "Henri Lambert", "capacity_sqm": 4500},
                {"warehouse_id": "WH-LYON-02", "city": "Lyon", "manager": "Claire Fontaine", "capacity_sqm": 7200},
            ])
            sheet2_df.to_excel(writer, sheet_name="Warehouse Directory", index=False)

    # 4. Generate JSON sample file
    json_path = settings.DEMO_DIR / "partner_events.json"
    if not json_path.exists():
        events_data = [
            {"event_id": "EVT-901", "source": "API_GATEWAY", "event_type": "USER_SIGNUP", "payload": {"user_id": 402, "tier": "PRO"}, "timestamp": "2026-11-20T08:14:22Z"},
            {"event_id": "EVT-902", "source": "PAYMENT_SERVICE", "event_type": "CHECKOUT_COMPLETED", "payload": {"order_id": 142, "amount": 349.99}, "timestamp": "2026-11-20T08:15:05Z"},
            {"event_id": "EVT-903", "source": "WAREHOUSE", "event_type": "SHIPMENT_DISPATCHED", "payload": {"tracking_no": "FR-98234-X"}, "timestamp": "2026-11-20T09:00:10Z"},
        ]
        with open(json_path, "w", encoding="utf-8") as f:
            json.dump(events_data, f, indent=2)

    # 5. Generate TXT sample file (delimited log dataset)
    txt_path = settings.DEMO_DIR / "server_access.txt"
    if not txt_path.exists():
        txt_content = (
            "timestamp\tip_address\tendpoint\tstatus_code\tresponse_time_ms\n"
            "2026-11-24 10:15:22\t192.168.1.45\t/api/v1/auth\t200\t14.2\n"
            "2026-11-24 10:15:25\t192.168.1.88\t/api/v1/data\t200\t89.5\n"
            "2026-11-24 10:15:28\t10.0.0.12\t/api/v1/checkout\t500\t340.1\n"
            "2026-11-24 10:15:30\t192.168.1.102\t/api/v1/products\t200\t22.0\n"
            "2026-11-24 10:15:35\t10.0.0.99\t/api/v1/customers\t404\t8.4\n"
        )
        with open(txt_path, "w", encoding="utf-8") as f:
            f.write(txt_content)

    # 6. Register Demo Connections if metadata DB is fresh
    existing_conns = list_connections()
    demo_conn_names = {c.name for c in existing_conns}

    if "Demo SQLite Database" not in demo_conn_names:
        save_connection(ConnectionConfig(
            id="demo-sqlite-store",
            name="Demo SQLite Database",
            environment=EnvironmentEnum.LOCAL,
            connector_type="sqlite",
            file_path=str(demo_db_path.resolve()),
            database="dataflow_demo.db"
        ))

    if "Marketing Leads (CSV)" not in demo_conn_names:
        save_connection(ConnectionConfig(
            id="demo-csv-leads",
            name="Marketing Leads (CSV)",
            environment=EnvironmentEnum.LOCAL,
            connector_type="csv",
            file_path=str(csv_path.resolve())
        ))

    if "Inventory Q4 (Excel)" not in demo_conn_names:
        save_connection(ConnectionConfig(
            id="demo-xlsx-inventory",
            name="Inventory Q4 (Excel)",
            environment=EnvironmentEnum.LOCAL,
            connector_type="xlsx",
            file_path=str(excel_path.resolve())
        ))

    if "Partner Events (JSON)" not in demo_conn_names:
        save_connection(ConnectionConfig(
            id="demo-json-events",
            name="Partner Events (JSON)",
            environment=EnvironmentEnum.LOCAL,
            connector_type="json",
            file_path=str(json_path.resolve())
        ))

    if "Server Access (TXT)" not in demo_conn_names:
        save_connection(ConnectionConfig(
            id="demo-txt-logs",
            name="Server Access (TXT)",
            environment=EnvironmentEnum.LOCAL,
            connector_type="txt",
            file_path=str(txt_path.resolve())
        ))
