import React from 'react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import StatusMessage from '../components/StatusMessage.jsx';
import { useCart } from '../context/CartContext.jsx';
import { api } from '../services/api.js';
import { describeOrderError } from '../utils/orderErrors.js';

export default function CheckoutPage() {
  const { cart, total, clearCart } = useCart();
  const { user, checking } = useAuth();
  // Contact details start from the signed-in profile; the customer may change them for delivery.
  const [form, setForm] = useState({ customerName: user?.name ?? '', email: user?.email ?? '', address: '' });
  const [submitting, setSubmitting] = useState(false);

  // After a page refresh the profile arrives after the first render; fill only empty fields.
  useEffect(() => {
    if (user) setForm((current) => ({ ...current, customerName: current.customerName || user.name, email: current.email || user.email }));
  }, [user]);
  const [error, setError] = useState('');
  const [order, setOrder] = useState(null);

  function updateField(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  async function submitOrder(event) {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const created = await api.createOrder({
        ...form,
        items: cart.map((item) => ({ productId: item.productId, quantity: item.quantity }))
      });
      setOrder(created);
      clearCart();
    } catch (caught) {
      setError(describeOrderError(caught));
    } finally {
      setSubmitting(false);
    }
  }

  if (order) return (
    <section className="success-card">
      <p className="eyebrow">ORDER RECEIVED</p>
      <h1>Thank you, {order.customerName}!</h1>
      <p>Your simulated order number is <strong>#{order.id}</strong>.</p>
      <p>Total: <strong>₱{Number(order.total).toLocaleString('en-PH', { minimumFractionDigits: 2 })}</strong></p>
      <div className="button-row">
        <Link className="button" to={`/orders/${order.id}`}>View order</Link>
        <Link className="button secondary" to="/">Continue shopping</Link>
      </div>
    </section>
  );

  if (cart.length === 0) return <section><div className="empty-state"><h1>Your cart is empty</h1><Link className="button" to="/">Browse products</Link></div></section>;

  if (checking) return <section><StatusMessage>Checking your sign-in…</StatusMessage></section>;
  if (!user) return (
    <section><div className="empty-state">
      <p className="eyebrow">SIMULATED CHECKOUT</p>
      <h1>Sign in to place your order</h1>
      <p>Your cart is kept while you sign in. Orders are saved to your account so only you can view them.</p>
      <Link className="button" to="/login?next=/checkout">Sign in or create an account</Link>
    </div></section>
  );

  return (
    <section className="checkout-layout">
      <form onSubmit={submitOrder}>
        <p className="eyebrow">SIMULATED CHECKOUT</p><h1>Delivery information</h1>
        <StatusMessage type="error">{error}</StatusMessage>
        <label>Full name<input name="customerName" value={form.customerName} onChange={updateField} minLength="2" maxLength="80" required /></label>
        <label>Email address<input name="email" type="email" value={form.email} onChange={updateField} required /></label>
        <label>Delivery address<textarea name="address" value={form.address} onChange={updateField} minLength="10" maxLength="300" required /></label>
        <button disabled={submitting}>{submitting ? 'Submitting order…' : 'Place simulated order'}</button>
      </form>
      <aside className="summary">
        <h2>Order summary</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '1rem' }}>
          {cart.map((item) => (
            <div key={item.productId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <p style={{ margin: 0, fontWeight: 'bold' }}>{item.name}</p>
                <small style={{ color: '#666' }}>
                  {item.quantity} × ₱{item.price.toLocaleString('en-PH')}
                </small>
              </div>
              <strong>₱{(item.price * item.quantity).toLocaleString('en-PH')}</strong>
            </div>
          ))}
        </div>
        <hr style={{ margin: '1rem 0', borderColor: '#eee' }} />
        <p className="summary-total"><span>Total</span><strong>₱{total.toLocaleString('en-PH')}</strong></p>
        <small>No actual payment will be collected.</small>
      </aside>
    </section>
  );
}