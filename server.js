const express = require('express');
const multer = require('multer');
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

const db = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key'; // Cambia esto en producción

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// Configure multer for image uploads (memory storage for BLOB)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 1000000 }, // 1MB limit
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'image/jpeg' || file.mimetype === 'image/jpg') {
      cb(null, true);
    } else {
      cb(new Error('Only .jpg files are allowed!'), false);
    }
  }
});

// Routes
// Route to serve images from BLOB
app.get('/api/productos/imagen/:id', (req, res) => {
  db.get('SELECT imagen FROM products WHERE id = ?', [req.params.id], (err, row) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!row || !row.imagen) {
      return res.status(404).json({ error: 'Imagen no encontrada' });
    }
    res.set('Content-Type', 'image/jpeg');
    res.send(row.imagen);
  });
});

app.get('/api/productos', (req, res) => {
  db.all('SELECT id as id_producto, nombre, descripcion, precio, stock, categoria FROM products', [], (err, rows) => {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    // Add image URL for each product
    rows.forEach(row => {
      row.imagen_url = `/api/productos/imagen/${row.id_producto}`;
    });
    res.json(rows);
  });
});

app.post('/api/productos', authenticateToken, requireAdmin, upload.single('imagen'), (req, res) => {
  const { nombre, descripcion, precio, stock, categoria } = req.body;
  const imagen = req.file ? req.file.buffer : null;

  db.run(`INSERT INTO products (nombre, descripcion, precio, stock, categoria, imagen) VALUES (?, ?, ?, ?, ?, ?)`,
    [nombre, descripcion, precio, stock, categoria, imagen], function(err) {
      if (err) {
        res.status(500).json({ error: err.message });
        return;
      }
      res.status(201).json({ id_producto: this.lastID, message: 'Producto agregado exitosamente' });
    });
});

// User authentication routes
app.post('/api/auth/register', async (req, res) => {
  const { email, password, nombre } = req.body;

  try {
    const hashedPassword = await bcrypt.hash(password, 10);
    db.run(`INSERT INTO users (email, password, nombre) VALUES (?, ?, ?)`,
      [email, hashedPassword, nombre], function(err) {
        if (err) {
          if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
            return res.status(400).json({ error: 'Email ya registrado' });
          }
          return res.status(500).json({ error: err.message });
        }
        const token = jwt.sign({ id: this.lastID, email }, JWT_SECRET, { expiresIn: '24h' });
        res.status(201).json({ token, user: { id: this.lastID, email, nombre } });
      });
  } catch (err) {
    res.status(500).json({ error: 'Error al registrar usuario' });
  }
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;

  db.get('SELECT * FROM users WHERE email = ?', [email], async (err, user) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!user) {
      return res.status(401).json({ error: 'Credenciales inválidas' });
    }

    const validPassword = await bcrypt.compare(password, user.password);
    if (!validPassword) {
      return res.status(401).json({ error: 'Credenciales inválidas' });
    }

    const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '24h' });
    res.json({ token, user: { id: user.id, email: user.email, nombre: user.nombre, role: user.role } });
  });
});

// Middleware to verify JWT
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Token requerido' });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ error: 'Token inválido' });
    }
    req.user = user;
    next();
  });
}

// Middleware to check admin role
function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Acceso denegado. Se requiere rol de administrador.' });
  }
  next();
}

// Cart routes
app.get('/api/cart', authenticateToken, (req, res) => {
  db.all(`SELECT c.id, c.product_id as id_producto, p.nombre, p.precio, c.cantidad
          FROM carts c
          JOIN products p ON c.product_id = p.id
          WHERE c.user_id = ?`, [req.user.id], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

app.post('/api/cart', authenticateToken, (req, res) => {
  const { product_id, cantidad } = req.body;

  db.get('SELECT stock FROM products WHERE id = ?', [product_id], (err, product) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!product) {
      return res.status(404).json({ error: 'Producto no encontrado' });
    }
    if (product.stock < cantidad) {
      return res.status(400).json({ error: 'Stock insuficiente' });
    }

    db.run(`INSERT OR REPLACE INTO carts (user_id, product_id, cantidad) VALUES (?, ?, ?)`,
      [req.user.id, product_id, cantidad], function(err) {
        if (err) {
          return res.status(500).json({ error: err.message });
        }
        res.json({ message: 'Producto agregado al carrito' });
      });
  });
});

app.delete('/api/cart/:product_id', authenticateToken, (req, res) => {
  db.run('DELETE FROM carts WHERE user_id = ? AND product_id = ?', [req.user.id, req.params.product_id], function(err) {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json({ message: 'Producto eliminado del carrito' });
  });
});

// Order routes
app.post('/api/orders', authenticateToken, (req, res) => {
  const { detalles } = req.body;

  // Calculate total
  let total = 0;
  detalles.forEach(item => {
    total += item.subtotal;
  });

  db.run(`INSERT INTO orders (user_id, total) VALUES (?, ?)`,
    [req.user.id, total], function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      const orderId = this.lastID;

      // Insert order details
      const stmt = db.prepare(`INSERT INTO order_details (order_id, product_id, cantidad, subtotal) VALUES (?, ?, ?, ?)`);
      detalles.forEach(item => {
        stmt.run([orderId, item.id_producto, item.cantidad, item.subtotal]);
      });
      stmt.finalize();

      // Update stock for each product
      detalles.forEach(item => {
        db.run('UPDATE products SET stock = stock - ? WHERE id = ?', [item.cantidad, item.id_producto]);
      });

      // Clear cart
      db.run('DELETE FROM carts WHERE user_id = ?', [req.user.id]);

      res.json({ id_pedido: orderId, message: 'Pedido registrado correctamente' });
    });
});

app.put('/api/productos/:id', authenticateToken, requireAdmin, upload.single('imagen'), (req, res) => {
  const { nombre, descripcion, precio, stock, categoria } = req.body;
  const imagen = req.file ? req.file.buffer : null;
  const id = req.params.id;

  let query = 'UPDATE products SET nombre = ?, descripcion = ?, precio = ?, stock = ?, categoria = ?';
  let params = [nombre, descripcion, precio, stock, categoria];

  if (imagen) {
    query += ', imagen = ?';
    params.push(imagen);
  }

  query += ' WHERE id = ?';
  params.push(id);

  db.run(query, params, function(err) {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json({ message: 'Producto actualizado exitosamente' });
  });
});

app.delete('/api/productos/:id', (req, res) => {
  const id = req.params.id;
  db.run('DELETE FROM products WHERE id = ?', id, function(err) {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json({ message: 'Producto eliminado exitosamente' });
  });
});

// Serve uploaded images
app.use('/uploads', express.static('uploads'));

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
