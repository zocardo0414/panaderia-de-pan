// Function to generate electronic invoice
function generateInvoice(orderId, user, detalles, total, res) {
  const invoiceNumber = `INV-${Date.now()}-${orderId}`;
  const customerData = JSON.stringify({
    id: user.id,
    email: user.email,
    nombre: user.nombre
  });
  const items = JSON.stringify(detalles);

  db.run(`INSERT INTO invoices (order_id, invoice_number, customer_data, items, total) VALUES (?, ?, ?, ?, ?)`,
    [orderId, invoiceNumber, customerData, items, total], function(err) {
      if (err) {
        console.error('Error generating invoice:', err);
        return res.status(500).json({ error: 'Error generando factura' });
      }
      res.json({ id_pedido: orderId, message: 'Pedido registrado correctamente', invoice_number: invoiceNumber });
    });
}
