import type { SQLiteDatabase } from 'expo-sqlite';

export type Product = { id: number; name: string; price: number; stock: number; min: number; category_id: number | null; supplier_id: number | null; category: string | null; supplier: string | null };
export type Named = { id: number; name: string; phone: string | null };
export type Movement = { id: number; name: string; qty: number; note: string; at: string };

export async function migrate(db: SQLiteDatabase) {
  await db.execAsync(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
  CREATE TABLE IF NOT EXISTS categories(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, phone TEXT);
  CREATE TABLE IF NOT EXISTS suppliers(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, phone TEXT);
  CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY, name TEXT NOT NULL, price INTEGER NOT NULL CHECK(price>=0),
    stock INTEGER NOT NULL DEFAULT 0 CHECK(stock>=0), min INTEGER NOT NULL DEFAULT 0 CHECK(min>=0),
    category_id INTEGER REFERENCES categories ON DELETE SET NULL, supplier_id INTEGER REFERENCES suppliers ON DELETE SET NULL);
  CREATE TABLE IF NOT EXISTS movements(id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products,
    qty INTEGER NOT NULL CHECK(qty<>0), note TEXT NOT NULL DEFAULT '', at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
  CREATE INDEX IF NOT EXISTS movements_at ON movements(at);
  CREATE TRIGGER IF NOT EXISTS apply_movement AFTER INSERT ON movements
    BEGIN UPDATE products SET stock=stock+NEW.qty WHERE id=NEW.product_id; END;`);
}

export async function load(db: SQLiteDatabase) {
  const [products, categories, suppliers, movements] = await Promise.all([
    db.getAllAsync<Product>(`SELECT p.*, c.name category, s.name supplier FROM products p
      LEFT JOIN categories c ON c.id=p.category_id LEFT JOIN suppliers s ON s.id=p.supplier_id ORDER BY p.name`),
    db.getAllAsync<Named>('SELECT * FROM categories ORDER BY name'),
    db.getAllAsync<Named>('SELECT * FROM suppliers ORDER BY name'),
    db.getAllAsync<Movement>(`SELECT m.id, p.name, m.qty, m.note, datetime(m.at,'localtime') at FROM movements m
      JOIN products p ON p.id=m.product_id ORDER BY m.id DESC LIMIT 200`),
  ]);
  return { products, categories, suppliers, movements };
}
export type Data = Awaited<ReturnType<typeof load>>;
