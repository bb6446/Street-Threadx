import React, { useState, useEffect, useMemo } from 'react';
import { Order } from '../types';
import { OrderTimeline } from './OrderTimeline';
import { LiveGpsTrackerCard } from './LiveGpsTrackerCard';
import { OrderStatusHistoryTimeline } from './OrderStatusHistoryTimeline';
import { useTheme } from '../hooks/useTheme';
import { doc, onSnapshot } from 'firebase/firestore';
import { db, auth } from '../firebase';

interface OrderTrackingProps {
  onNavigateBack: () => void;
  onOpenSmartPreview?: (order: Order) => void;
  orders?: Order[];
  quickTrackRequest?: { id: string; seq: number } | null;
}

export const OrderTracking: React.FC<OrderTrackingProps> = ({
  onNavigateBack,
  onOpenSmartPreview,
  orders = [],
  quickTrackRequest
}) => {
  const { isDark } = useTheme();
  const [orderIdInput, setOrderIdInput] = useState('');
  const [activeTrackId, setActiveTrackId] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorParam, setErrorParam] = useState('');
  const [order, setOrder] = useState<Order | null>(null);
  const [isSummaryView, setIsSummaryView] = useState(false);

  // Active shipments from customer/store orders for one-click tracking
  const quickTrackOrders = useMemo(() => {
    const active = orders.filter(
      o => o.status !== 'CANCELLED'
    );
    return active.slice(0, 4);
  }, [orders]);

  // Read from hash on initialization and on hashchange
  useEffect(() => {
    const parseHash = () => {
      const hash = window.location.hash;
      let id = '';
      if (hash.startsWith('#track=')) {
        const query = hash.slice('#track='.length);
        id = decodeURIComponent(query.split('&')[0]);
        if (query.includes('view=summary')) {
          setIsSummaryView(true);
        }
      } else if (hash.startsWith('#summary=')) {
        id = decodeURIComponent(hash.slice('#summary='.length).split('&')[0]);
        setIsSummaryView(true);
      }
      if (id) {
        setOrderIdInput(id);
        setActiveTrackId(id);
      }
    };
    parseHash();
    window.addEventListener('hashchange', parseHash);
    return () => window.removeEventListener('hashchange', parseHash);
  }, []);

  useEffect(() => {
    if (!quickTrackRequest?.id) return;
    const cleanId = quickTrackRequest.id.replace(/^#/, '').trim();
    if (!cleanId) return;
    setIsSummaryView(false);
    setOrderIdInput(cleanId);
    setActiveTrackId(cleanId);
  }, [quickTrackRequest]);

  // Subscribe to real-time order updates from Firestore when activeTrackId changes
  useEffect(() => {
    if (!activeTrackId) return;

    setLoading(true);
    setErrorParam('');
    setOrder(null);

    const targetId = activeTrackId.trim();
    const orderRef = doc(db, 'orders', targetId);

    const unsubscribe = onSnapshot(
      orderRef,
      (docSnap) => {
        if (docSnap.exists()) {
          setOrder({ id: docSnap.id, ...docSnap.data() } as Order);
          setErrorParam('');
        } else {
          setOrder(null);
          setErrorParam('Order not found. Please check your order ID.');
        }
        setLoading(false);
      },
      (err) => {
        const errInfo = {
          error: err instanceof Error ? err.message : String(err),
          operationType: 'get',
          path: `orders/${targetId}`,
          authInfo: {
            userId: auth.currentUser?.uid || null,
            email: auth.currentUser?.email || null
          }
        };
        console.error('Firestore tracking subscription error:', JSON.stringify(errInfo));
        setErrorParam('Failed to establish real-time connection with Firestore.');
        setLoading(false);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [activeTrackId]);

  const selectOrderToTrack = (id: string) => {
    const cleanId = id.trim();
    if (!cleanId) return;
    setOrderIdInput(cleanId);
    const targetHash = isSummaryView
      ? `track=${encodeURIComponent(cleanId)}&view=summary`
      : `track=${encodeURIComponent(cleanId)}`;
    window.location.hash = targetHash;
    setActiveTrackId(cleanId);
  };

  const handleTrackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    selectOrderToTrack(orderIdInput);
  };

  return (
    <div className="min-h-screen bg-white dark:bg-slate-950 text-zinc-900 dark:text-zinc-100 animate-in fade-in duration-500">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
        <button
          type="button"
          onClick={onNavigateBack}
          className="group flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-zinc-700 dark:text-[#4da6ff] mb-8 hover:text-zinc-900 dark:hover:text-blue-400 transition-colors cursor-pointer"
        >
          <svg
            className="w-4 h-4 transform group-hover:-translate-x-1 transition-transform"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M10 19l-7-7m0 0l7-7m-7 7h18"
            />
          </svg>
          <span>Back to Store</span>
        </button>

        <div className="mb-8">
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight mb-2 text-zinc-900 dark:text-white">
            Track Order &amp; Live GPS
          </h1>
          <p className="text-zinc-600 dark:text-slate-400 text-sm max-w-2xl">
            Enter your Order ID to monitor real-time courier GPS coordinates, route progress, and verified delivery checkpoints.
          </p>
        </div>

        <form onSubmit={handleTrackSubmit} className="space-y-4 mb-10">
          <div>
            <label
              htmlFor="track-order-id-input"
              className="block text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-slate-400 mb-2"
            >
              Order ID
            </label>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                id="track-order-id-input"
                type="text"
                value={orderIdInput}
                onChange={(e) => setOrderIdInput(e.target.value)}
                placeholder="e.g. ORD-X34B9 or 2"
                className="flex-1 px-4 py-3 bg-zinc-50 dark:bg-slate-900 border border-zinc-300 dark:border-slate-800 text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-slate-500 text-sm focus:outline-none focus:border-zinc-900 dark:focus:border-[#0055ff] transition-colors font-mono"
              />
              <button
                type="submit"
                disabled={loading || !orderIdInput.trim()}
                className="px-8 py-3 bg-[#111111] dark:bg-[#0055ff] text-white text-xs font-semibold uppercase tracking-widest hover:bg-zinc-800 dark:hover:bg-blue-600 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {loading ? 'Locating...' : 'Track Shipment'}
              </button>
            </div>
            {errorParam && <p className="text-rose-600 dark:text-rose-400 text-xs mt-2">{errorParam}</p>}
          </div>

          {quickTrackOrders.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
              <span className="text-zinc-500 dark:text-slate-500 font-medium">Quick Track:</span>
              {quickTrackOrders.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectOrderToTrack(item.id)}
                  className={`px-2.5 py-1 border font-mono text-xs transition-colors cursor-pointer whitespace-nowrap ${
                    activeTrackId === item.id
                      ? 'border-zinc-900 dark:border-[#0055ff] bg-[#FAEDEB] dark:bg-[#0055ff]/15 text-zinc-900 dark:text-white font-semibold'
                      : 'border-zinc-200 dark:border-slate-800 bg-zinc-50 dark:bg-slate-900 text-zinc-700 dark:text-slate-300 hover:border-zinc-900 dark:hover:border-slate-700'
                  }`}
                >
                  #{item.id} · {item.status}
                </button>
              ))}
            </div>
          )}
        </form>

        {order && (
          <div className="border border-zinc-200 dark:border-slate-800 bg-zinc-50/40 dark:bg-slate-900/40 p-5 sm:p-7 animate-in slide-in-from-bottom-4 duration-300">
            {/* View Mode Switcher */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between bg-white dark:bg-slate-950 border border-zinc-200 dark:border-slate-800 p-2.5 mb-6 gap-2">
              <span className="text-xs font-mono text-zinc-500 dark:text-slate-400 px-1">
                Tracking Presentation
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setIsSummaryView(true);
                    window.location.hash = `track=${encodeURIComponent(order.id)}&view=summary`;
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    isSummaryView
                      ? 'bg-[#111111] dark:bg-[#0055ff] text-white'
                      : 'text-zinc-500 dark:text-slate-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-slate-900'
                  }`}
                  data-testid="toggle-simplified-summary"
                >
                  Simplified Summary
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsSummaryView(false);
                    window.location.hash = `track=${encodeURIComponent(order.id)}`;
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    !isSummaryView
                      ? 'bg-[#111111] dark:bg-[#0055ff] text-white'
                      : 'text-zinc-500 dark:text-slate-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-slate-900'
                  }`}
                  data-testid="toggle-full-timeline"
                >
                  Detailed Timeline
                </button>
              </div>
            </div>

            {/* Order Header Summary */}
            <div className="flex flex-wrap items-center justify-between gap-4 mb-6 border-b border-zinc-200 dark:border-slate-800 pb-6">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-slate-400 mb-1">
                  Order ID
                </div>
                <div className="text-xl font-bold tracking-tight text-zinc-900 dark:text-white font-mono">
                  {order.id}
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-slate-400 mb-1">
                  Shipment Status
                </div>
                <div
                  className={`text-xs font-bold uppercase px-3 py-1 inline-block ${
                    order.status === 'DELIVERED'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30'
                      : order.status === 'SHIPPED'
                        ? 'bg-blue-500/15 text-blue-700 dark:text-blue-400 border border-blue-500/30'
                        : order.status === 'CANCELLED'
                          ? 'bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-500/30'
                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30'
                  }`}
                >
                  {order.status}
                </div>
              </div>
            </div>

            {/* Real-Time Mock GPS Location Module for Active Shipments */}
            <LiveGpsTrackerCard order={order} />

            {/* Comprehensive Order Status History Timeline */}
            <OrderStatusHistoryTimeline order={order} />

            {isSummaryView ? (
              <div className="space-y-6 mb-6">
                <div className="p-4 border border-zinc-200 dark:border-slate-800 bg-white dark:bg-slate-950 font-mono space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-zinc-900 dark:text-[#4da6ff] font-semibold">
                      Carrier Dispatch Summary
                    </span>
                    <span className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                      {order.carrierLiveStatus
                        ? `Live: ${order.carrierLiveStatus}`
                        : 'Verified Carrier Scan'}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-zinc-900 dark:text-white">
                    Destination:{' '}
                    <span className="text-zinc-600 dark:text-slate-300 font-normal">
                      {order.carrierCurrentLocation ||
                        order.shippingAddress ||
                        'Dhaka Central Hub'}
                    </span>
                  </div>
                  {order.trackingNumber && (
                    <div className="text-xs text-zinc-500 dark:text-slate-400">
                      Tracking ID:{' '}
                      <span className="text-zinc-900 dark:text-[#4da6ff] font-bold">
                        {order.trackingNumber}
                      </span>
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-3 text-xs pt-3 border-t border-zinc-200 dark:border-slate-800 text-zinc-600 dark:text-slate-300">
                    <div>
                      <span className="text-zinc-500 dark:text-slate-500 block uppercase text-[11px]">
                        Carrier Gateway
                      </span>
                      <strong className="text-zinc-900 dark:text-white">
                        {order.trackingProvider ||
                          order.carrierData?.carrierName ||
                          'Steadfast Courier'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-zinc-500 dark:text-slate-500 block uppercase text-[11px]">
                        Estimated Arrival
                      </span>
                      <strong className="text-emerald-600 dark:text-emerald-400">
                        {order.carrierEta ||
                          (order.status === 'DELIVERED' ? 'Delivered' : 'Active Transit')}
                      </strong>
                    </div>
                  </div>
                </div>

                <OrderTimeline
                  status={order.status}
                  isDarkMode={isDark}
                  orderId={order.id}
                  customerEmail={order.customerEmail}
                  customerName={order.customerName}
                  statusHistory={order.statusHistory}
                />
              </div>
            ) : (
              <OrderTimeline
                status={order.status}
                isDarkMode={isDark}
                orderId={order.id}
                customerEmail={order.customerEmail}
                customerName={order.customerName}
                statusHistory={order.statusHistory}
              />
            )}

            <div className="mt-8 pt-6 border-t border-zinc-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-slate-400 mb-1">
                  Order Date
                </div>
                <div className="font-medium text-zinc-900 dark:text-slate-200">{order.date}</div>
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-slate-400 mb-1">
                  Total Amount
                </div>
                <div className="font-bold text-zinc-900 dark:text-[#4da6ff] font-mono tabular-nums">
                  ৳{order.total.toLocaleString()}
                </div>
              </div>
            </div>

            {onOpenSmartPreview && (
              <div className="mt-8 pt-4 border-t border-zinc-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => onOpenSmartPreview(order)}
                  className="w-full bg-[#111111] dark:bg-[#0055ff] text-white text-xs font-semibold uppercase tracking-widest py-4 hover:bg-zinc-800 dark:hover:bg-blue-600 transition-colors cursor-pointer"
                >
                  View Complete Smart Invoice
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

