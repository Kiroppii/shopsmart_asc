import React from 'react';
import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import StatusMessage from '../components/StatusMessage.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';

const peso = (value) => `₱${Number(value).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`;

export default function AccountPage() {
  const { user, checking, logout } = useAuth();
  const [orders, setOrders] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return;
    api.getMyOrders().then((data) => setOrders(data.orders)).catch((caught) => setError(caught.message));
  }, [user]);

  if (checking) return <section><StatusMessage>Checking your sign-in…</StatusMessage></section>;
  if (!user) return <Navigate to="/login?next=/account" replace />;

  return (
    <section>
      <div className="page-heading account-heading">
        <div><p className="eyebrow">MY ACCOUNT</p><h1>{user.name}</h1><p>{user.email}</p></div>
        <button className="secondary-button" onClick={logout}>Sign out</button>
      </div>
      <h2>My simulated orders</h2>
      <StatusMessage type="error">{error}</StatusMessage>
      {!orders && !error && <StatusMessage>Loading orders…</StatusMessage>}
      {orders?.length === 0 && <div className="empty-state"><p>You have no orders yet.</p><Link className="button" to="/">Browse products</Link></div>}
      {orders?.length > 0 && (
        <div className="order-list">
          {orders.map((order) => (
            <Link className="order-row" key={order.id} to={`/orders/${order.id}`}>
              <strong>Order #{order.id}</strong>
              <span>{new Date(order.createdAt).toLocaleString('en-PH')}</span>
              <span>{order.items.reduce((sum, item) => sum + item.quantity, 0)} item(s)</span>
              <strong>{peso(order.total)}</strong>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
