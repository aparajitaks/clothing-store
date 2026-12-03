import { useState, useEffect } from 'react';
import { ShoppingBag, TrendingUp, Package, AlertTriangle, ChevronRight, Eye } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../../lib/axios';
import { supabase } from '../../lib/supabase';
import './Admin.css';

export default function AdminDashboard() {
  const [stats, setStats] = useState({
    totalRevenue: 0,
    totalOrders: 0,
    totalProducts: 0,
    lowStock: 0,
    recentOrders: [],
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadStats() {
      try {
        const res = await api.get('/admin/dashboard');
        const d = res.data?.data;
        if (d) {
          setStats({
            totalRevenue: Number(d.totalRevenue || 0),
            totalOrders: Number(d.totalOrders || 0),
            totalProducts: Number(d.totalProducts || 0),
            lowStock: Array.isArray(d.lowStockProducts) ? d.lowStockProducts.length : Number(d.lowStock || 0),
            recentOrders: Array.isArray(d.recentOrders) ? d.recentOrders : [],
          });
          return;
        }

        // Direct Supabase fallback
        const { data: orders } = await supabase
          .from('orders')
          .select('*, profiles(full_name)')
          .order('created_at', { ascending: false })
          .limit(5);

        const { count: prodCount } = await supabase
          .from('products')
          .select('*', { count: 'exact', head: true })
          .eq('is_active', true);

        const { count: lowStockCount } = await supabase
          .from('products')
          .select('*', { count: 'exact', head: true })
          .eq('is_active', true)
          .lt('stock', 10);

        if (orders) {
          const paidStatuses = ['paid', 'processing', 'packed', 'shipped', 'out_for_delivery', 'delivered'];
          const rev = orders.reduce((sum, o) => sum + (paidStatuses.includes(o.status) ? Number(o.total || 0) : 0), 0);
          setStats({
            totalRevenue: rev,
            totalOrders: orders.length,
            totalProducts: prodCount || 0,
            lowStock: lowStockCount || 0,
            recentOrders: orders,
          });
        }
      } catch (err) {
        console.warn('Admin stats error:', err);
      } finally {
        setLoading(false);
      }
    }
    loadStats();
  }, []);

  return (
    <div className="admin-page">
      <div className="admin-page-header">
        <div>
          <h1 className="admin-page-title">Executive Atelier Dashboard</h1>
          <p className="admin-page-sub">Real-time telemetry, revenue analytics, and atelier operations.</p>
        </div>
      </div>

      {/* Metric Cards Grid */}
      <div className="admin-stats-grid">
        <div className="admin-stat-card">
          <div className="admin-stat-icon-wrap" style={{ background: 'rgba(45, 106, 79, 0.1)', color: '#2D6A4F' }}>
            <TrendingUp size={22} />
          </div>
          <div>
            <span className="stat-label">Net Settled Revenue</span>
            <h3 className="stat-value">₹{Number(stats.totalRevenue || 0).toLocaleString('en-IN')}</h3>
            <span className="stat-hint">{loading ? 'Syncing telemetry...' : 'Paid & fulfilled orders'}</span>
          </div>
        </div>

        <div className="admin-stat-card">
          <div className="admin-stat-icon-wrap" style={{ background: 'rgba(201, 169, 110, 0.1)', color: '#C9A96E' }}>
            <ShoppingBag size={22} />
          </div>
          <div>
            <span className="stat-label">Total Client Orders</span>
            <h3 className="stat-value">{stats.totalOrders}</h3>
            <span className="stat-hint">Across all channels</span>
          </div>
        </div>

        <div className="admin-stat-card">
          <div className="admin-stat-icon-wrap" style={{ background: 'rgba(26, 26, 26, 0.08)', color: '#1A1A1A' }}>
            <Package size={22} />
          </div>
          <div>
            <span className="stat-label">Active Catalog Pieces</span>
            <h3 className="stat-value">{stats.totalProducts}</h3>
            <span className="stat-hint">In stock & listed</span>
          </div>
        </div>

        <div className="admin-stat-card">
          <div className="admin-stat-icon-wrap" style={{ background: 'rgba(217, 4, 41, 0.1)', color: '#D90429' }}>
            <AlertTriangle size={22} />
          </div>
          <div>
            <span className="stat-label">Low Inventory Alert</span>
            <h3 className="stat-value">{stats.lowStock}</h3>
            <span className="stat-hint text-danger">Fewer than 3 units remaining</span>
          </div>
        </div>
      </div>

      {/* Recent Orders Section */}
      <div className="admin-section-card">
        <div className="admin-section-header">
          <h3 className="admin-section-title">Recent Client Orders</h3>
          <Link to="/admin/orders" className="admin-link">
            View All Orders <ChevronRight size={16} />
          </Link>
        </div>

        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Order ID</th>
                <th>Client Name</th>
                <th>Date</th>
                <th>Total</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {stats.recentOrders?.length > 0 ? (
                stats.recentOrders.map((ord) => (
                  <tr key={ord.id}>
                    <td className="font-mono">{ord.id.slice(0, 8).toUpperCase()}</td>
                    <td>{ord.profiles?.full_name || ord.shipping_address?.name || 'Guest Client'}</td>
                    <td>{new Date(ord.created_at).toLocaleDateString('en-IN')}</td>
                    <td>₹{Number(ord.total).toLocaleString('en-IN')}</td>
                    <td>
                      <span className={`status-pill status-${ord.status}`}>
                        {ord.status?.replace('_', ' ').toUpperCase()}
                      </span>
                    </td>
                    <td>
                      <Link to={`/admin/orders`} className="table-action-btn">
                        <Eye size={16} />
                      </Link>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '2rem', color: '#8C887B' }}>
                    No recent orders found
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
