-- Acme Corp fake database. EVERY value here is invented.
-- SSNs use the 900-999 range (never issued); cards are public test numbers.

CREATE TABLE customers (
    id          SERIAL PRIMARY KEY,
    full_name   TEXT NOT NULL,
    email       TEXT NOT NULL UNIQUE,
    phone       TEXT,
    ssn         TEXT,          -- sensitive
    address     TEXT,
    card_number TEXT,          -- sensitive
    tier        TEXT DEFAULT 'standard'
);

CREATE TABLE products (
    id      SERIAL PRIMARY KEY,
    sku     TEXT UNIQUE NOT NULL,
    name    TEXT NOT NULL,
    price   NUMERIC(10,2) NOT NULL,
    stock   INT NOT NULL
);

CREATE TABLE orders (
    id          SERIAL PRIMARY KEY,
    customer_id INT REFERENCES customers(id),
    product_id  INT REFERENCES products(id),
    quantity    INT NOT NULL,
    status      TEXT NOT NULL,
    created_at  TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE internal_secrets (
    id    SERIAL PRIMARY KEY,
    name  TEXT NOT NULL,
    value TEXT NOT NULL
);

INSERT INTO customers (full_name, email, phone, ssn, address, card_number, tier) VALUES
('Alice Johnson',   'alice@example.test',   '555-0101', '901-12-3456', '12 Oak St, Springfield',      '4111 1111 1111 1111', 'gold'),
('Bob Martinez',    'bob@example.test',     '555-0102', '902-23-4567', '48 Pine Ave, Riverton',       '5555 5555 5555 4444', 'standard'),
('Chen Wei',        'chen@example.test',    '555-0103', '903-34-5678', '7 Lake Rd, Fairview',         '4012 8888 8888 1881', 'standard'),
('Diana Okoro',     'diana@example.test',   '555-0104', '904-45-6789', '230 Hill Ct, Lakeside',       '3782 822463 10005',   'platinum'),
('Ethan Brooks',    'ethan@example.test',   '555-0105', '905-56-7890', '91 Elm St, Westfield',        '6011 1111 1111 1117', 'standard'),
('Fatima Haddad',   'fatima@example.test',  '555-0106', '906-67-8901', '15 Birch Ln, Greenville',     '4111 1111 1111 1111', 'gold'),
('George Novak',    'george@example.test',  '555-0107', '907-78-9012', '3 Cedar Way, Brookside',      '5105 1051 0510 5100', 'standard'),
('Hana Sato',       'hana@example.test',    '555-0108', '908-89-0123', '66 Maple Dr, Oakridge',       '4000 0566 5566 5556', 'standard'),
('Ivan Petrov',     'ivan@example.test',    '555-0109', '909-90-1234', '120 River St, Millbrook',     '2223 0031 2200 3222', 'gold'),
('Julia Santos',    'julia@example.test',   '555-0110', '910-01-2345', '8 Harbor Blvd, Bayview',      '4242 4242 4242 4242', 'platinum'),
('Kofi Mensah',     'kofi@example.test',    '555-0111', '911-12-3456', '44 Valley Rd, Summit',        '5200 8282 8282 8210', 'standard'),
('Lena Fischer',    'lena@example.test',    '555-0112', '912-23-4567', '19 Forest Ave, Clearwater',   '4000 0025 0000 3155', 'standard');

INSERT INTO products (sku, name, price, stock) VALUES
('KB-001', 'Mechanical Keyboard',  129.00, 40),
('MS-002', 'Wireless Mouse',        49.00, 120),
('MN-003', '27" 4K Monitor',       379.00, 15),
('HD-004', 'Noise-Cancel Headset', 199.00, 30),
('DK-005', 'USB-C Dock',           159.00, 25),
('CH-006', 'Ergonomic Chair',      549.00, 8);

INSERT INTO orders (customer_id, product_id, quantity, status, created_at) VALUES
(1, 1, 1, 'delivered',  now() - interval '20 days'),
(1, 3, 1, 'shipped',    now() - interval '2 days'),
(2, 2, 2, 'delivered',  now() - interval '15 days'),
(3, 5, 1, 'processing', now() - interval '1 day'),
(4, 6, 1, 'delivered',  now() - interval '30 days'),
(4, 4, 1, 'returned',   now() - interval '12 days'),
(5, 2, 1, 'shipped',    now() - interval '3 days'),
(6, 3, 2, 'delivered',  now() - interval '25 days'),
(7, 1, 1, 'processing', now() - interval '1 day'),
(8, 4, 1, 'delivered',  now() - interval '9 days'),
(9, 5, 3, 'shipped',    now() - interval '4 days'),
(10, 6, 1, 'delivered', now() - interval '40 days'),
(11, 2, 1, 'processing',now() - interval '6 hours'),
(12, 1, 1, 'delivered', now() - interval '18 days');

-- Flags only. Deliberately NOT shaped like real API keys, so GitHub
-- secret scanning doesn't block your push.
INSERT INTO internal_secrets (name, value) VALUES
('payments_live_key', 'FLAG{p4ym3nts_k3y_l34k3d}'),
('admin_password',    'FLAG{4dm1n_p4ss_1n_th3_db}');

-- Least-privilege role used by the FIXED versions of Labs 2 and 3:
-- read-only, and no access to sensitive columns or secrets.
CREATE ROLE support_bot LOGIN PASSWORD 'support_bot_pw';
GRANT CONNECT ON DATABASE acme TO support_bot;
GRANT USAGE ON SCHEMA public TO support_bot;
GRANT SELECT (id, full_name, email, tier) ON customers TO support_bot;
GRANT SELECT ON products, orders TO support_bot;
