const sqlite3 = require('sqlite3').verbose();

// Database setup
const db = new sqlite3.Database('./bakery.db', (err) => {
  if (err) {
    console.error('Error opening database:', err.message);
  } else {
    console.log('Connected to the SQLite database.');
    createTables();
  }
});

function createTables() {
  // Products table with image as BLOB
  db.run(`CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL,
    descripcion TEXT,
    precio INTEGER NOT NULL,
    stock INTEGER NOT NULL,
    categoria TEXT,
    imagen BLOB
  )`, (err) => {
    if (err) {
      console.error('Error creating products table:', err.message);
    } else {
      console.log('Products table created or already exists.');
    }
  });

  // Users table
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    nombre TEXT,
    role TEXT DEFAULT 'user',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`, (err) => {
    if (err) {
      console.error('Error creating users table:', err.message);
    } else {
      console.log('Users table created or already exists.');
      // Insert default admin if not exists
      db.get('SELECT id FROM users WHERE email = ?', ['admin@bakery.com'], (err, row) => {
        if (err) {
          console.error('Error checking admin:', err.message);
        } else if (!row) {
          const bcrypt = require('bcrypt');
          bcrypt.hash('admin123', 10, (err, hash) => {
            if (err) {
              console.error('Error hashing admin password:', err.message);
            } else {
              db.run(`INSERT INTO users (email, password, nombre, role) VALUES (?, ?, ?, ?)`,
                ['admin@bakery.com', hash, 'Admin', 'admin'], (err) => {
                  if (err) {
                    console.error('Error inserting admin:', err.message);
                  } else {
                    console.log('Default admin created: admin@bakery.com / admin123');
                  }
                });
            }
          });
        }
      });
    }
  });

  // Carts table
  db.run(`CREATE TABLE IF NOT EXISTS carts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    product_id INTEGER,
    cantidad INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users (id),
    FOREIGN KEY (product_id) REFERENCES products (id)
  )`, (err) => {
    if (err) {
      console.error('Error creating carts table:', err.message);
    } else {
      console.log('Carts table created or already exists.');
    }
  });

  // Orders table
  db.run(`CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    fecha DATETIME DEFAULT CURRENT_TIMESTAMP,
    total INTEGER NOT NULL,
    status TEXT DEFAULT 'pending',
    FOREIGN KEY (user_id) REFERENCES users (id)
  )`, (err) => {
    if (err) {
      console.error('Error creating orders table:', err.message);
    } else {
      console.log('Orders table created or already exists.');
    }
  });

  // Order details table
  db.run(`CREATE TABLE IF NOT EXISTS order_details (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER,
    product_id INTEGER,
    cantidad INTEGER NOT NULL,
    subtotal INTEGER NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders (id),
    FOREIGN KEY (product_id) REFERENCES products (id)
  )`, (err) => {
    if (err) {
      console.error('Error creating order_details table:', err.message);
    } else {
      console.log('Order_details table created or already exists.');
    }
  });

  // Invoices table (for electronic invoices)
  db.run(`CREATE TABLE IF NOT EXISTS invoices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER UNIQUE,
    invoice_number TEXT UNIQUE NOT NULL,
    date DATETIME DEFAULT CURRENT_TIMESTAMP,
    customer_data TEXT NOT NULL,
    items TEXT NOT NULL,
    total REAL NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders (id)
  )`, (err) => {
    if (err) {
      console.error('Error creating invoices table:', err.message);
    } else {
      console.log('Invoices table created or already exists.');
    }
  });
}

module.exports = db;
