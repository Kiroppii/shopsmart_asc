import React from 'react';
import { useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import StatusMessage from '../components/StatusMessage.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';

const peso = (value) => `₱${Number(value).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`;

export default function OrderPage() {
  const { orderId } = useParams();
  const { user, checking } = useAuth();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return;
    setOrder(null); setError('');
    api.getOrder(orderId).then(setOrder).catch((caught) => setError(caught.message));
  }, [orderId, user]);

  if (checking) return <section><StatusMessage>Checking your sign-in…</StatusMessage></section>;
  if (!user) return <Navigate to={`/login?next=/orders/${encodeURIComponent(orderId)}`} replace />;
  if (error) return <section><StatusMessage type="error">{error}</StatusMessage><Link to="/account">Back to my orders</Link></section>;
  if (!order) return <section><StatusMessage>Loading order…</StatusMessage></section>;

  return (
    <section className="success-card order-details">
      <p className="eyebrow">SIMULATED ORDER #{order.id} • {order.status}</p>
      <h1>Order for {order.customerName}</h1>
      <p>Placed {new Date(order.createdAt).toLocaleString('en-PH')}</p>
      <ul className="order-items">
        {order.items.map((item) => (
          <li key={item.id}>
            <span>{item.product?.emoji} {item.product?.name ?? `Product #${item.productId}`} × {item.quantity}</span>
            <strong>{peso(item.unitPrice * item.quantity)}</strong>
          </li>
        ))}
      </ul>
      <p className="summary-total"><span>Total</span> <strong>{peso(order.total)}</strong></p>
      <Link className="button" to="/account">Back to my orders</Link>
    </section>
  );
}
